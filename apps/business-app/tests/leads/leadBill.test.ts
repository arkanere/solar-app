// The electricity bill shows the customer's name, address and consumer number.
// Only an installer who claimed the lead may open it, and an unclaimed lead must
// not send the installer's browser anything that leads to it.

import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../setup/testDb';
import { createBranch, createBusiness, createLead, resetDatabase } from '../helpers/fixtures';
import { createCookies, createSessionCookies } from '../helpers/request';

const { GET } = await import('../../src/routes/api/leadBill/+server');
const { load: crmLoad } = await import(
	'../../src/routes/(layout-1)/[business_slug]/crm/+page.server'
);

const business = { slug: 'claimer', businessname: 'Claimer' };
let businessId: number;
let originalId: number;
let claimedId: number;

/** The status, and where a redirect goes. */
async function open(leadId: unknown, session: { id: number; slug: string; businessname: string } | null) {
	try {
		await GET({
			url: new URL(`http://localhost/api/leadBill?lead_id=${leadId}`),
			cookies: session ? createSessionCookies(session) : createCookies()
		} as any);
	} catch (thrown) {
		return thrown as { status: number; location?: string };
	}
	throw new Error('GET must redirect or refuse');
}

async function crmLeads() {
	const data = await crmLoad({
		params: { business_slug: business.slug },
		parent: async () => ({
			business_session: { businessSlug: business.slug, businessId },
			country: 'in'
		})
	} as any);
	return (data as { leads: Record<string, unknown>[] }).leads;
}

beforeEach(async () => {
	await resetDatabase();
	businessId = await createBusiness(business);
	originalId = await createLead({ category: 1 });
	await pool.query(
		`UPDATE leaddata SET bill_cloudinary_public_id = 'electricity-bills/abc', bill_format = 'jpg',
		 bill_url = 'https://example.test/signed' WHERE id = $1`,
		[originalId]
	);
	claimedId = await createLead({ category: 2, businessId, originalId });
});

describe('GET /api/leadBill', () => {
	it('gives the installer who claimed the lead a link that expires', async () => {
		const result = await open(claimedId, { id: businessId, ...business });
		expect(result.status).toBe(302);

		const link = new URL(result.location!);
		expect(link.pathname).toMatch(/\/image\/download$/);
		expect(link.searchParams.get('public_id')).toBe('electricity-bills/abc');
		expect(link.searchParams.get('type')).toBe('authenticated');
		const seconds = Number(link.searchParams.get('expires_at')) - Date.now() / 1000;
		expect(seconds).toBeGreaterThan(0);
		expect(seconds).toBeLessThanOrEqual(600);
	});

	it('works when a branch holds the claimed lead', async () => {
		const branchId = await createBusiness({ slug: 'claimer-branch' });
		await createBranch(businessId, branchId);
		const id = await createLead({ category: 2, businessId: branchId, originalId });
		expect((await open(id, { id: businessId, ...business })).status).toBe(302);
	});

	it('refuses everyone else', async () => {
		const otherId = await createBusiness({ slug: 'other' });
		const other = { id: otherId, slug: 'other', businessname: 'Other' };
		const me = { id: businessId, ...business };

		expect((await open(claimedId, null)).status).toBe(401);
		expect((await open(claimedId, other)).status).toBe(404);
		expect((await open(originalId, me)).status).toBe(404);
		expect((await open('abc', me)).status).toBe(404);
	});

	it('is a 404 when the lead has no bill', async () => {
		const id = await createLead({ category: 2, businessId, originalId: await createLead() });
		expect((await open(id, { id: businessId, ...business })).status).toBe(404);
	});
});

describe('CRM', () => {
	it('says a claimed lead has a bill', async () => {
		const lead = (await crmLeads()).find((l) => l.id === claimedId);
		expect(lead?.has_bill).toBe(true);
		expect(lead?.has_water_photo).toBe(false);
	});

	it('says a claimed pump lead has a photo of the water source, not a bill', async () => {
		await pool.query(`UPDATE leaddata SET property_type = 'pump' WHERE id = $1`, [originalId]);
		const lead = (await crmLeads()).find((l) => l.id === claimedId);
		expect(lead?.has_bill).toBe(false);
		expect(lead?.has_water_photo).toBe(true);
	});

	it('does not list an available lead that admin marked inactive', async () => {
		const active = await createLead({ category: 1 });
		const inactive = await createLead({ category: 1, status: false });
		const ids = (await crmLeads()).map((l) => l.id);
		expect(ids).toContain(active);
		expect(ids).not.toContain(inactive);
	});

	it('sends no bill and no thank-you page key for an unclaimed lead', async () => {
		const id = await createLead({ category: 1 });
		const lead = (await crmLeads()).find((l) => l.id === id);
		expect(lead).toBeDefined();
		expect(Object.keys(lead!).filter((key) => /bill|photo|reference/.test(key))).toEqual([]);
	});
});
