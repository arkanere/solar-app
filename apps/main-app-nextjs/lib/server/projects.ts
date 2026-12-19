/**
 * The India project form: save the answers, request quotes, confirm by email.
 *
 * Nothing here sets `category`. Admin lists a lead by hand; the server only
 * records whether it passed the tests (`passesLeadTests`).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { leaddata } from '@solar/db/schema';
import {
  passesLeadTests,
  type LeadTestFailure,
  type RequestQuotesInput,
  type StartProjectInput
} from '@solar/validation';
import { BASE_URL } from '@/lib/directory/structuredData';
import { db } from '@/lib/server/db';
import { insertLead } from '@/lib/server/leads';
import { sendConfirmRequestEmail } from '@/lib/server/confirmRequestEmail';

const TYPE_LABELS = {
  home: 'Home',
  flat: 'Flat in a housing society',
  society: 'Housing society',
  business: 'Business',
  pump: 'Solar pump'
};
const OWNERSHIP_LABELS = { owner: 'owner', committee: 'society committee', neither: 'not the owner' };
const WATER_LABELS = {
  borewell: 'borewell',
  open_well: 'open well',
  canal_or_river: 'canal or river',
  pond: 'pond',
  other: 'other water source'
};
const TIME_LABELS = {
  within_1_month: 'within 1 month',
  '1_to_3_months': 'in 1–3 months',
  later: 'after 3 months',
  not_sure: 'install time not sure'
};

/** One line for `comment`, which is what installers and admin already read. */
export function projectSummary(data: StartProjectInput): string {
  const parts: string[] = [TYPE_LABELS[data.property_type]];

  if (data.property_type === 'pump') {
    parts.push(data.pump_hp === 'not_sure' ? 'HP not sure' : `${data.pump_hp} HP`);
    if (data.water_source) parts.push(WATER_LABELS[data.water_source]);
    if (data.borewell_depth_ft) parts.push(`${data.borewell_depth_ft} ft deep`);
    parts.push(data.farm_has_grid ? 'farm has electricity' : 'no electricity at the farm');
  } else {
    parts.push(`${data.system_kw} kW`, `bill ₹${data.monthly_bill.toLocaleString('en-IN')}`);
    if (data.property_type === 'flat') {
      parts.push(data.has_roof_permission ? 'can use the roof' : 'no roof permission');
    }
  }

  parts.push(OWNERSHIP_LABELS[data.ownership], TIME_LABELS[data.install_when]);
  return parts.join(', ');
}

export async function startProject(data: StartProjectInput): Promise<string> {
  const lead = await insertLead('in', {
    name: data.name,
    phone: data.phone,
    postalCode: data.postalCode,
    type: TYPE_LABELS[data.property_type],
    comment: projectSummary(data),
    urlParams: data.urlParam,
    email: data.email,
    marketingConsent: data.marketing_consent,
    answers: {
      propertyType: data.property_type,
      ownership: data.ownership,
      installWhen: data.install_when,
      ...(data.property_type === 'pump'
        ? {
            pumpHp: data.pump_hp,
            waterSource: data.water_source,
            borewellDepthFt: data.borewell_depth_ft,
            farmHasGrid: data.farm_has_grid
          }
        : {
            monthlyBill: data.monthly_bill,
            systemKw: String(data.system_kw),
            hasRoofPermission: data.property_type === 'flat' ? data.has_roof_permission : null
          })
    }
  });
  return lead.referenceUuid!;
}

/**
 * Saves the location and, when the lead passes every test except the email one,
 * sends the confirm email. Returns null for an unknown reference.
 *
 * A lead that already fails gets no email: there is nothing to confirm.
 * `quote_requested_at` is set only after the email is sent, so if the email
 * fails the customer can press the button again.
 */
export async function requestQuotes(
  data: RequestQuotesInput
): Promise<{ failures: LeadTestFailure[] } | null> {
  const [lead] = await db
    .select()
    .from(leaddata)
    .where(eq(leaddata.referenceUuid, data.reference_uuid))
    .limit(1);
  // No property type: the row came from another form.
  if (!lead?.propertyType || !lead.email) return null;

  // Already requested. The first answer stands, and no second email goes out.
  if (lead.quoteRequestedAt) return { failures: failuresBeforeEmail(lead) };

  const location = {
    latitude: data.latitude,
    longitude: data.longitude,
    siteAddress: data.site_address
  };
  const failures = failuresBeforeEmail({ ...lead, ...location });
  await db.update(leaddata).set(location).where(eq(leaddata.id, lead.id));

  if (failures.length === 0) {
    await sendConfirmRequestEmail({
      name: lead.name,
      email: lead.email,
      summary: lead.comment ?? '',
      confirmUrl: `${BASE_URL}/in/confirm-request?token=${confirmToken(lead.id)}`
    });
  }

  await db
    .update(leaddata)
    .set({
      quoteRequestedAt: sql`now()`,
      // Left alone otherwise: the customer may have confirmed already.
      ...(failures.length > 0 ? { passedTests: false } : {})
    })
    .where(eq(leaddata.id, lead.id));
  return { failures };
}

function failuresBeforeEmail(lead: typeof leaddata.$inferSelect): LeadTestFailure[] {
  return passesLeadTests(lead).failures.filter((failure) => failure !== 'email');
}

/**
 * `{lead id}.{signature}`. It goes only in the email, so holding one proves the
 * customer can read that inbox. `reference_uuid` cannot do this job because the
 * browser that filled in the form already has it.
 */
function sign(leadId: number): Buffer {
  const secret = process.env.INTERNAL_API_SECRET;
  if (!secret) throw new Error('INTERNAL_API_SECRET is not set');
  return createHmac('sha256', secret).update(`confirm-request:${leadId}`).digest();
}

export function confirmToken(leadId: number): string {
  return `${leadId}.${sign(leadId).toString('base64url')}`;
}

function leadIdFromToken(token: string): number | null {
  const match = /^([1-9]\d{0,9})\.([\w-]{43})$/.exec(token);
  if (!match) return null;
  const leadId = Number(match[1]);
  return timingSafeEqual(Buffer.from(match[2]!, 'base64url'), sign(leadId)) ? leadId : null;
}

/** The lead a confirm link points at, or null if the link is wrong. */
export async function getLeadForConfirm(token: string) {
  const leadId = leadIdFromToken(token);
  if (leadId === null) return null;
  const [lead] = await db.select().from(leaddata).where(eq(leaddata.id, leadId)).limit(1);
  return lead ?? null;
}

/** Records the confirmation and the test result. A second click changes nothing. */
export async function confirmRequest(token: string): Promise<void> {
  const lead = await getLeadForConfirm(token);
  if (!lead || lead.emailConfirmedAt) return;

  const emailConfirmedAt = new Date().toISOString();
  await db
    .update(leaddata)
    .set({
      emailConfirmedAt,
      passedTests: passesLeadTests({ ...lead, emailConfirmedAt }).passed
    })
    .where(eq(leaddata.id, lead.id));
}
