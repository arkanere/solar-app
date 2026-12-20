// A non-exclusive lead that a business had already claimed kept showing up on
// the dashboard and in the CRM with a "Claim Now (Free)" button, next to the
// claimed copy of itself — and the claimed copy was rendered twice.
//
// Both came from a rule that gave a lead to the installer whose page it was
// sent from. Installer pages have no lead form now, so the rule is gone: the
// source page in `urlparams` must not decide who sees a lead. The leads here
// keep an installer-page source to prove that.
//
// These call the load directly, as pageCountry.test.ts does; the `parent()`
// stub stands in for [business_slug]/+layout.server.ts.

import { beforeEach, describe, expect, it } from 'vitest';
import { createBusiness, createLead, resetDatabase } from '../helpers/fixtures';

const { load: crmLoad } = await import(
	'../../src/routes/(layout-1)/[business_slug]/crm/+page.server'
);

function context(business_slug: string, businessId: number) {
	return {
		params: { business_slug },
		parent: async () => ({
			business_session: { businessSlug: business_slug, businessId },
			country: 'in'
		})
	} as any;
}

describe('a claimed lead is listed once and cannot be claimed again', () => {
	const slug = 'hardoi-installer';
	let businessId: number;
	let originalId: number;
	let claimedId: number;

	beforeEach(async () => {
		await resetDatabase();

		businessId = await createBusiness({
			slug,
			district: 'Hardoi',
			state: 'Uttar Pradesh',
			city: 'Hardoi'
		});

		// Submitted from this business's own installer page.
		originalId = await createLead({
			name: 'Shiv Kumar',
			category: 1,
			district: 'Hardoi',
			state: 'Uttar Pradesh',
			claimCount: 1,
			urlparams: `/in/installer/${slug}`
		});

		// The copy api/claimLead writes: category 2, owned by the claiming
		// business, pointing back at the original, same urlparams.
		claimedId = await createLead({
			name: 'Shiv Kumar',
			category: 2,
			district: 'Hardoi',
			state: 'Uttar Pradesh',
			businessId,
			originalId,
			urlparams: `/in/installer/${slug}`
		});
	});

	it('does not re-offer the claimed original in the CRM', async () => {
		const data = await crmLoad(context(slug, businessId));
		const ids = (data.leads ?? []).map((lead) => lead.id);

		expect(ids).not.toContain(originalId);
		expect(ids.filter((id) => id === claimedId)).toHaveLength(1);
	});

	it('still lists an unclaimed lead from the same page exactly once', async () => {
		const unclaimedId = await createLead({
			category: 1,
			district: 'Hardoi',
			state: 'Uttar Pradesh',
			urlparams: `/in/installer/${slug}`
		});

		const data = await crmLoad(context(slug, businessId));
		const ids = (data.leads ?? []).map((lead) => lead.id);

		expect(ids.filter((id) => id === unclaimedId)).toHaveLength(1);
		// Listed like any other lead, so the contact details stay masked.
		expect(data.leads?.find((lead) => lead.id === unclaimedId)?.phone).toContain('*');
	});

	it('does not show a lead that admin has not listed, whatever its source page', async () => {
		const unlistedId = await createLead({
			category: null,
			district: 'Hardoi',
			state: 'Uttar Pradesh',
			urlparams: `/in/installer/${slug}`
		});

		const data = await crmLoad(context(slug, businessId));
		const ids = (data.leads ?? []).map((lead) => lead.id);

		expect(ids).not.toContain(unlistedId);
	});
});
