/**
 * The India project form: save the request with the bill, then confirm by email.
 *
 * Nothing here sets `category`. Admin lists a lead by hand; the server only
 * records whether it passed the tests (`passesLeadTests`).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { leaddata } from '@solar/db/schema';
import {
  passesLeadTests,
  type LeadTestFailure,
  type RequestQuotesInput
} from '@solar/validation';
import { BASE_URL } from '@/lib/directory/structuredData';
import { deleteBill, uploadBill } from '@/lib/server/billStorage';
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
const PAYMENT_LABELS = {
  full_cost: 'pays the full cost',
  subsidy_applied: 'has applied for subsidy',
  subsidy_not_applied: 'wants subsidy, not applied yet'
};
const TIME_LABELS = {
  within_1_month: 'within 1 month',
  '1_to_3_months': 'in 1–3 months',
  later: 'after 3 months',
  not_sure: 'install time not sure'
};

/** One line for `comment`, which is what installers and admin already read. */
export function projectSummary(data: RequestQuotesInput): string {
  const parts: string[] = [TYPE_LABELS[data.property_type]];

  if (data.property_type === 'pump') {
    parts.push(data.pump_hp === 'not_sure' ? 'HP not sure' : `${data.pump_hp} HP`);
    if (data.water_source) parts.push(WATER_LABELS[data.water_source]);
    if (data.borewell_depth_ft) parts.push(`${data.borewell_depth_ft} ft deep`);
    parts.push(data.farm_has_grid ? 'farm has electricity' : 'no electricity at the farm');
    parts.push(PAYMENT_LABELS[data.pump_payment]);
  } else {
    parts.push(`${data.system_kw} kW`, `bill ₹${data.monthly_bill.toLocaleString('en-IN')}`);
    if (data.property_type === 'flat') {
      parts.push(data.has_roof_permission ? 'can use the roof' : 'no roof permission');
    }
  }

  parts.push(OWNERSHIP_LABELS[data.ownership], TIME_LABELS[data.install_when]);
  return parts.join(', ');
}

/**
 * Saves the request and the bill (for a pump, the photo of the water source, in
 * the same columns), and sends the confirm email when the lead
 * passes every test except the email one. A lead that already fails gets no
 * email: there is nothing to confirm. Returns the failures.
 *
 * If the save or the email fails, the lead and the bill are deleted again, so
 * the customer can press the button a second time without a second lead.
 */
export async function requestQuotes(
  data: RequestQuotesInput,
  billFile: File
): Promise<LeadTestFailure[]> {
  const isPump = data.property_type === 'pump';
  const bill = await uploadBill(billFile);

  const answers = {
    propertyType: data.property_type,
    ownership: data.ownership,
    installWhen: data.install_when,
    hasRoofPermission: data.property_type === 'flat' ? data.has_roof_permission : null,
    monthlyBill: isPump ? null : data.monthly_bill,
    systemKw: isPump ? null : String(data.system_kw),
    pumpHp: isPump ? data.pump_hp : null,
    waterSource: isPump ? data.water_source : null,
    borewellDepthFt: isPump ? data.borewell_depth_ft : null,
    farmHasGrid: isPump ? data.farm_has_grid : null,
    pumpPayment: isPump ? data.pump_payment : null,
    latitude: data.latitude,
    longitude: data.longitude,
    siteAddress: data.maps_link,
    ...bill
  };
  const failures = passesLeadTests({
    ...answers,
    phone: data.phone,
    emailConfirmedAt: null
  }).failures.filter((failure) => failure !== 'email');

  const summary = projectSummary(data);
  let leadId: number | null = null;
  try {
    const lead = await insertLead('in', {
      name: data.name,
      phone: data.phone,
      postalCode: data.postalCode,
      type: TYPE_LABELS[data.property_type],
      comment: summary,
      urlParams: data.urlParam,
      email: data.email,
      marketingConsent: data.marketing_consent,
      answers: {
        ...answers,
        quoteRequestedAt: new Date().toISOString(),
        // Null until the customer confirms by email.
        passedTests: failures.length > 0 ? false : null
      }
    });
    leadId = lead.sourceId;

    if (failures.length === 0) {
      await sendConfirmRequestEmail({
        name: data.name,
        email: data.email,
        summary,
        confirmUrl: `${BASE_URL}/in/confirm-request?token=${confirmToken(leadId)}`
      });
    }
  } catch (error) {
    if (leadId !== null) await db.delete(leaddata).where(eq(leaddata.id, leadId));
    await deleteBill(bill.billCloudinaryPublicId);
    throw error;
  }
  return failures;
}

/**
 * `{lead id}.{signature}`. It goes only in the email, so holding one proves the
 * customer can read that inbox. `reference_uuid` cannot do this job because it is
 * also the key to the customer's thank-you page.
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
