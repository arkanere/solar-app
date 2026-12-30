// The "Verified Lead" list. An installer sees it before a claim, so the load must
// send only the text: never the customer's location or the bill.

import { beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../setup/testDb';
import { createBusiness, createLead, resetDatabase } from '../helpers/fixtures';

const { load: crmLoad } = await import(
	'../../src/routes/(layout-1)/[business_slug]/crm/+page.server'
);

const PROOF = [
	'Request confirmed by email',
	'Electricity bill uploaded',
	'Map location given to Solar Vipani',
	'Owner of the property, wants to install within 1 month'
];
let businessId: number;

async function crmLead(id: number) {
	const data = await crmLoad({
		params: { business_slug: 'claimer' },
		parent: async () => ({
			business_session: { businessSlug: 'claimer', businessId },
			country: 'in'
		})
	} as any);
	return (data as { leads: Record<string, unknown>[] }).leads.find((lead) => lead.id === id);
}

async function createPassedLead() {
	const id = await createLead({ category: 1 });
	await pool.query(
		`UPDATE leaddata SET passed_tests = true, email_confirmed_at = NOW(), property_type = 'home',
		 ownership = 'owner', install_when = 'within_1_month', latitude = 18.520431,
		 longitude = 73.856744, bill_cloudinary_public_id = 'electricity-bills/abc' WHERE id = $1`,
		[id]
	);
	return id;
}

beforeEach(async () => {
	await resetDatabase();
	businessId = await createBusiness({ slug: 'claimer', businessname: 'Claimer' });
});

describe('verified lead list', () => {
	it('shows the checks before a claim, and sends no location or bill', async () => {
		const lead = await crmLead(await createPassedLead());
		expect(lead?.proof).toEqual(PROOF);
		expect(JSON.stringify(lead)).not.toMatch(/18\.52|73\.85|electricity-bills|answers/);
	});

	it('reads the checks from the original lead after a claim', async () => {
		const originalId = await createPassedLead();
		const lead = await crmLead(await createLead({ category: 2, businessId, originalId }));
		expect(lead?.proof).toEqual(PROOF);
		expect(lead?.has_bill).toBe(true);
		expect(JSON.stringify(lead)).not.toMatch(/18\.52|73\.85|electricity-bills|answers/);
	});

	it('is empty for a lead that did not pass, or has no tests', async () => {
		const failedId = await createPassedLead();
		await pool.query('UPDATE leaddata SET passed_tests = false WHERE id = $1', [failedId]);
		expect((await crmLead(failedId))?.proof).toEqual([]);
		expect((await crmLead(await createLead({ category: 1 })))?.proof).toEqual([]);
		expect((await crmLead(await createLead({ category: 2, businessId })))?.proof).toEqual([]);
	});

	it('does not claim a bill or a map location that an older lead does not have', async () => {
		const id = await createPassedLead();
		await pool.query(
			`UPDATE leaddata SET latitude = NULL, longitude = NULL, site_address = '12 MG Road, Pune',
			 bill_cloudinary_public_id = NULL WHERE id = $1`,
			[id]
		);
		expect((await crmLead(id))?.proof).toEqual([PROOF[0], PROOF[3]]);
	});
});
