// /api/metaLeadWebhook: Meta Instant Form leads -> design_leads.
// The Graph API call goes through the event's `fetch`, which is stubbed here.

import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../setup/testDb';
import { resetDatabase } from '../helpers/fixtures';

process.env.META_APP_SECRET = 'test-app-secret';
process.env.META_WEBHOOK_VERIFY_TOKEN = 'test-verify-token';
process.env.META_PAGE_ACCESS_TOKEN = 'test-page-token';

const { GET, POST } = await import('../../src/routes/api/metaLeadWebhook/+server');

const GRAPH_LEAD = {
	id: '1234567890',
	created_time: '2026-12-17T10:00:00+0000',
	form_id: '555',
	ad_id: '777',
	campaign_id: '999',
	field_data: [
		{ name: 'which_best_describes_you?', values: ['Owner_/_Director_of_a_solar_EPC'] },
		{ name: 'projects_commissioned_in_the_last_12_months', values: ['6 – 20'] },
		{ name: 'typical_project_size', values: ['50 – 250 kWp'] },
		{ name: 'full_name', values: ['Priya Sharma'] },
		{ name: 'phone_number', values: ['+919876543210'] },
		{ name: 'company_name', values: ['Sun EPC Pvt Ltd'] },
		{ name: 'state', values: ['Maharashtra'] }
	]
};

function webhookRequest(body: unknown, secret = 'test-app-secret'): Request {
	const raw = JSON.stringify(body);
	const sig = 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');
	return new Request('http://localhost/api/metaLeadWebhook', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': sig },
		body: raw
	});
}

const payload = (id = GRAPH_LEAD.id) => ({
	object: 'page',
	entry: [{ id: 'page', changes: [{ field: 'leadgen', value: { leadgen_id: id, form_id: '555' } }] }]
});

function graphFetch(lead = GRAPH_LEAD) {
	const calls: string[] = [];
	const fn = (async (url: string) => {
		calls.push(String(url));
		return new Response(JSON.stringify(lead), { status: 200 });
	}) as unknown as typeof fetch & { calls: string[] };
	fn.calls = calls;
	return fn;
}

beforeEach(async () => {
	await resetDatabase();
});

describe('GET /api/metaLeadWebhook', () => {
	it('echoes the challenge for the right verify token', async () => {
		const url = new URL(
			'http://localhost/api/metaLeadWebhook?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=42'
		);
		const res = await GET({ url } as any);
		expect(res.status).toBe(200);
		expect(await res.text()).toBe('42');
	});

	it('rejects a wrong verify token', async () => {
		const url = new URL(
			'http://localhost/api/metaLeadWebhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42'
		);
		expect((await GET({ url } as any)).status).toBe(403);
	});
});

describe('POST /api/metaLeadWebhook', () => {
	it('fetches the lead and saves it to design_leads', async () => {
		const fetchImpl = graphFetch();
		const res = await POST({ request: webhookRequest(payload()), fetch: fetchImpl } as any);

		expect(res.status).toBe(200);
		expect(fetchImpl.calls[0]).toContain('/1234567890?');
		const { rows } = await pool.query(
			'SELECT name, company, phone, state, role, projects_last_year, typical_size, source, url_params FROM design_leads'
		);
		expect(rows).toEqual([
			{
				name: 'Priya Sharma',
				company: 'Sun EPC Pvt Ltd',
				phone: '9876543210',
				state: 'Maharashtra',
				role: 'Owner / Director of a solar EPC',
				projects_last_year: '6 – 20',
				typical_size: '50 – 250 kWp',
				source: 'fb_form',
				url_params: 'leadgen_id=1234567890&form_id=555&ad_id=777&campaign_id=999'
			}
		]);
	});

	it('saves the answers of the design-team form', async () => {
		const lead = {
			...GRAPH_LEAD,
			field_data: [
				{ name: 'what_are_you_looking_for?', values: ['a_design_team_for_my_projects'] },
				{ name: 'what_is_the_size_of_your_next_project?', values: ['50_–_250_kw'] },
				{ name: 'who_makes_your_designs_today?', values: ['freelancer_or_agency'] },
				{ name: 'what_is_the_best_time_to_call_you?', values: ['morning'] },
				{ name: 'full_name', values: ['Priya Sharma'] },
				{ name: 'phone_number', values: ['+919876543210'] },
				{ name: 'company_name', values: ['Sun EPC Pvt Ltd'] },
				{ name: 'state', values: ['Maharashtra'] }
			]
		};
		const res = await POST({ request: webhookRequest(payload()), fetch: graphFetch(lead) } as any);

		expect(res.status).toBe(200);
		const { rows } = await pool.query(
			`SELECT name, company, phone, state, looking_for, typical_size, current_designer,
				best_call_time, role, projects_last_year FROM design_leads`
		);
		expect(rows).toEqual([
			{
				name: 'Priya Sharma',
				company: 'Sun EPC Pvt Ltd',
				phone: '9876543210',
				state: 'Maharashtra',
				looking_for: 'a design team for my projects',
				typical_size: '50 – 250 kw',
				current_designer: 'freelancer or agency',
				best_call_time: 'morning',
				role: null,
				projects_last_year: null
			}
		]);
	});

	it('saves the typed answers of the project form', async () => {
		const lead = {
			...GRAPH_LEAD,
			field_data: [
				{
					name: 'which_project_do_you_want_us_to_design?_write_the_size_in_kw_(minimum_50_kw)_and_the_type.',
					values: ['200 kW, factory shed roof']
				},
				{
					name: 'which_drawings_or_reports_do_you_need_for_this_project?',
					values: ['SLD, structural drawings']
				},
				{ name: 'when_do_you_need_them,_and_why?', values: ['By 10 January, for CEIG approval'] },
				{ name: 'what_is_your_company_name?', values: ['Sun EPC Pvt Ltd'] },
				{ name: 'what_is_your_designation?', values: ['Project Manager'] },
				{ name: 'full_name', values: ['Priya Sharma'] },
				{ name: 'phone_number', values: ['+919876543210'] }
			]
		};
		const res = await POST({ request: webhookRequest(payload()), fetch: graphFetch(lead) } as any);

		expect(res.status).toBe(200);
		const { rows } = await pool.query(
			'SELECT name, company, phone, state, role, typical_size, looking_for FROM design_leads'
		);
		expect(rows).toEqual([
			{
				name: 'Priya Sharma',
				company: 'Sun EPC Pvt Ltd',
				phone: '9876543210',
				state: '',
				role: 'Project Manager',
				typical_size: '200 kW, factory shed roof',
				looking_for: 'SLD, structural drawings | Needed: By 10 January, for CEIG approval'
			}
		]);
	});

	it('does not save the same lead twice when Meta retries', async () => {
		await POST({ request: webhookRequest(payload()), fetch: graphFetch() } as any);
		const fetchImpl = graphFetch();
		const res = await POST({ request: webhookRequest(payload()), fetch: fetchImpl } as any);

		expect(res.status).toBe(200);
		expect(fetchImpl.calls).toHaveLength(0);
		const { rows } = await pool.query('SELECT count(*)::int AS n FROM design_leads');
		expect(rows[0].n).toBe(1);
	});

	it('rejects a bad signature without saving anything', async () => {
		const fetchImpl = graphFetch();
		const res = await POST({ request: webhookRequest(payload(), 'wrong-secret'), fetch: fetchImpl } as any);

		expect(res.status).toBe(401);
		expect(fetchImpl.calls).toHaveLength(0);
	});

	it('returns 500 when the Graph API fails, so Meta retries', async () => {
		const failing = (async () => new Response('boom', { status: 400 })) as unknown as typeof fetch;
		const res = await POST({ request: webhookRequest(payload()), fetch: failing } as any);

		expect(res.status).toBe(500);
		const { rows } = await pool.query('SELECT count(*)::int AS n FROM design_leads');
		expect(rows[0].n).toBe(0);
	});
});
