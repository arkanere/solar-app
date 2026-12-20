// Meta Lead Ads (Instant Form) -> design_leads.
//
// Meta calls /api/metaLeadWebhook with only a leadgen_id. We then fetch the
// lead from the Graph API with a Page access token and map its answers onto the
// same columns the /solar-design/start form fills.
import { createHmac, timingSafeEqual } from 'node:crypto';

export const GRAPH_VERSION = 'v27.0';

export interface GraphLead {
	id: string;
	created_time?: string;
	ad_id?: string;
	form_id?: string;
	campaign_id?: string;
	field_data?: Array<{ name: string; values?: string[] }>;
}

/** True if `header` (X-Hub-Signature-256) is the HMAC-SHA256 of `rawBody` with `secret`. */
export function verifySignature(rawBody: string, header: string | null, secret: string): boolean {
	if (!header?.startsWith('sha256=') || !secret) return false;
	const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest();
	const given = Buffer.from(header.slice(7), 'hex');
	return given.length === expected.length && timingSafeEqual(given, expected);
}

/** leadgen_ids from a webhook payload. Ignores anything that is not a leadgen change. */
export function leadgenIds(payload: unknown): string[] {
	const ids: string[] = [];
	const entries = (payload as { entry?: unknown[] })?.entry;
	if (!Array.isArray(entries)) return ids;
	for (const entry of entries) {
		const changes = (entry as { changes?: unknown[] })?.changes;
		if (!Array.isArray(changes)) continue;
		for (const change of changes) {
			const c = change as { field?: string; value?: { leadgen_id?: unknown } };
			const id = String(c?.value?.leadgen_id ?? '');
			if (c?.field === 'leadgen' && /^\d+$/.test(id)) ids.push(id);
		}
	}
	return ids;
}

export async function fetchLead(id: string, token: string, fetchImpl: typeof fetch): Promise<GraphLead> {
	const fields = 'id,created_time,ad_id,form_id,campaign_id,field_data';
	const url = `https://graph.facebook.com/${GRAPH_VERSION}/${id}?fields=${fields}&access_token=${encodeURIComponent(token)}`;
	const res = await fetchImpl(url);
	if (!res.ok) throw new Error(`Graph API ${res.status}: ${(await res.text()).slice(0, 300)}`);
	return (await res.json()) as GraphLead;
}

/** Meta sometimes returns multiple-choice answers with underscores for spaces. */
const clean = (v: string | undefined, max: number) =>
	(v ?? '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** Indian numbers arrive as +91XXXXXXXXXX; the web form stores 10 digits. */
export function normalisePhone(raw: string): string {
	const d = raw.replace(/\D/g, '');
	return d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
}

/** Row values for design_leads. Custom-question keys are matched loosely, since Meta derives them from the question text. */
export function mapLead(lead: GraphLead) {
	const answers = new Map<string, string>();
	for (const f of lead.field_data ?? []) {
		answers.set(f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'), f.values?.[0] ?? '');
	}
	const find = (...needles: string[]) => {
		for (const [key, value] of answers) if (needles.some((n) => key.includes(n))) return value;
		return undefined;
	};

	// The project form asks these as typed questions; both are kept in lookingFor.
	const drawings = clean(find('drawings_or_reports'), 300);
	const neededBy = clean(find('when_do_you_need'), 200);
	const projectNeed = [drawings, neededBy && `Needed: ${neededBy}`].filter(Boolean).join(' | ');

	const params = new URLSearchParams({ leadgen_id: lead.id });
	if (lead.form_id) params.set('form_id', lead.form_id);
	if (lead.ad_id) params.set('ad_id', lead.ad_id);
	if (lead.campaign_id) params.set('campaign_id', lead.campaign_id);

	return {
		name: clean(answers.get('full_name') ?? find('full_name', 'first_name'), 120),
		company: clean(find('company'), 200),
		phone: normalisePhone(answers.get('phone_number') ?? find('phone', 'whatsapp') ?? ''),
		state: clean(answers.get('state') ?? find('state'), 80),
		role: clean(find('describes', 'role', 'designation'), 60) || null,
		projectsLastYear: clean(find('projects_commissioned', 'last_12_months'), 40) || null,
		typicalSize: clean(find('project_size', 'next_project', 'want_us_to_design'), 200) || null,
		lookingFor: clean(find('looking_for'), 80) || projectNeed || null,
		currentDesigner: clean(find('your_designs'), 80) || null,
		bestCallTime: clean(find('time_to_call'), 40) || null,
		source: 'fb_form',
		urlParams: params.toString(),
		userAgent: 'meta-leadgen-webhook',
		...(lead.created_time ? { createdAt: new Date(lead.created_time).toISOString() } : {})
	};
}
