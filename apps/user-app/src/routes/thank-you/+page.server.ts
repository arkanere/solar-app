export const prerender = false;
import { and, eq, sql } from 'drizzle-orm';
import { schema } from '@solar/db';
import { db } from '$lib/server/db';
import { getSignedBillUrl } from '$lib/server/billStorage';
import type { PageServerLoad } from './$types';

/** The lead, in the camelCase shape the page renders. */
interface CustomerDetails {
	id: number;
	name: string | null;
	phone: string | null;
	pinCode: string | null;
	type: string | null;
	comment: string | null;
	email: string | null;
	district: string | null;
	submittedAt: Date | null;
	billUrl: string | null;
	billFormat: string | null;
	/**
	 * True when the inquiry came in from an installer's own page, so exactly one
	 * installer is shown. Derived the same way sendLeadSubmissionConfirmation
	 * derives it for the confirmation email — keep the two in step.
	 */
	isExclusiveLead: boolean;
	/**
	 * Where a main-app project form lead stands. Null for every other lead:
	 * those go to installers with no tests and no email confirmation.
	 */
	projectStatus: 'not_sent' | 'confirm_email' | 'confirmed' | null;
}

const EXCLUSIVE_LEAD_URL = /\/(?:solar-panel-installer|installer)\//;

/** The installer columns the page's card list renders. */
interface Installer {
	businessname: string;
	address: string | null;
	phonenumber: string | null;
}

// `created_at` is a `mode: 'string'` timestamp the driver returns as a Date;
// restating that is what keeps CustomerDetails' contract honest. It renders as
// the bare column, so the SQL is unchanged. The id needs no restatement since
// 066 — this reads leaddata.id, which is the primary key and NOT NULL, where
// leads.source_id was nullable in the schema.
const LEAD_SELECTION = {
	id: schema.leaddata.id,
	name: schema.leaddata.name,
	phone: schema.leaddata.phone,
	pin_code: schema.leaddata.postalCode,
	type: schema.leaddata.type,
	comment: schema.leaddata.comment,
	email: schema.leaddata.email,
	district: schema.leaddata.level2,
	urlparams: schema.leaddata.urlparams,
	created_at: sql<Date | null>`${schema.leaddata.createdAt}`,
	isvisible: schema.leaddata.isvisible,
	bill_cloudinary_public_id: schema.leaddata.billCloudinaryPublicId,
	bill_format: schema.leaddata.billFormat,
	property_type: schema.leaddata.propertyType,
	quote_requested_at: schema.leaddata.quoteRequestedAt,
	email_confirmed_at: schema.leaddata.emailConfirmedAt,
	passed_tests: schema.leaddata.passedTests
};

// Same reasoning as sendLeadSubmissionConfirmation's copy: `businessname` is
// nullable, but Installer declares it non-null and the page renders it unguarded.
const INSTALLER_SELECTION = {
	businessname: sql<string>`${schema.businessProfiles.businessname}`,
	address: schema.businessProfiles.address,
	phonenumber: schema.businessProfiles.phonenumber
};

export const load: PageServerLoad = async ({ url }) => {
	const pincode = url.searchParams.get('pincode');
	const referenceUuid = url.searchParams.get('ref');

	let customerDetails: CustomerDetails | null = null;
	let installers: Installer[] = [];

	// Look up lead details if ref is provided
	if (referenceUuid) {
		try {
			const rows = await db
				.select(LEAD_SELECTION)
				.from(schema.leaddata)
				.where(
					and(
						eq(schema.leaddata.countryCode, 'in'),
						eq(schema.leaddata.referenceUuid, referenceUuid)
					)
				)
				.limit(1);

			if (rows.length > 0 && rows[0].isvisible) {
				const lead = rows[0];
				customerDetails = {
					id: lead.id,
					name: lead.name,
					phone: lead.phone,
					pinCode: lead.pin_code,
					type: lead.type,
					comment: lead.comment,
					email: lead.email,
					district: lead.district,
					submittedAt: lead.created_at,
					billUrl: getSignedBillUrl(lead.bill_cloudinary_public_id, lead.bill_format),
					billFormat: lead.bill_format,
					isExclusiveLead: EXCLUSIVE_LEAD_URL.test(lead.urlparams ?? ''),
					projectStatus: !lead.property_type
						? null
						: lead.passed_tests === false || !lead.quote_requested_at
							? 'not_sent'
							: lead.email_confirmed_at
								? 'confirmed'
								: 'confirm_email'
				};
			}
		} catch (err) {
			console.error('Error fetching lead details:', err);
		}
	}

	// Look up businesses by pincode (or fall back to lead's district)
	const lookupPincode = pincode || customerDetails?.pinCode;

	if (lookupPincode) {
		try {
			const districtRows = await db
				.select({ district: schema.pincodeMapping.district })
				.from(schema.pincodeMapping)
				.where(eq(schema.pincodeMapping.pincode, lookupPincode))
				.limit(1);

			if (districtRows.length > 0) {
				const district = districtRows[0].district;
				installers = await db
					.select(INSTALLER_SELECTION)
					.from(schema.businessProfiles)
					// 079: country lives on the account now, reached through
					// account_business_id.
					.innerJoin(
						schema.businessAccounts,
						eq(schema.businessAccounts.sourceId, schema.businessProfiles.accountBusinessId)
					)
					.where(
						and(
							eq(schema.businessAccounts.countryCode, 'in'),
							// `sql` escape hatches: case-insensitive district compare, and
							// DESC NULLS LAST (Postgres defaults DESC to NULLS FIRST).
							sql`LOWER(${schema.businessProfiles.level2}) = LOWER(${district})`,
							eq(schema.businessProfiles.isvisible, true)
						)
					)
					.orderBy(sql`${schema.businessProfiles.rscore} DESC NULLS LAST`)
					.limit(5);
			}
		} catch {
			// ignore
		}
	}

	return { customerDetails, installers, referenceUuid };
};
