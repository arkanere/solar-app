import { error, redirect, type RequestHandler } from '@sveltejs/kit';
import { v2 as cloudinary } from 'cloudinary';
import { CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } from '$env/static/private';
import { PUBLIC_CLOUDINARY_CLOUD_NAME } from '$env/static/public';
import { SessionManager } from '$lib/auth/business';
import { db } from '$lib/server/db';
import { businessProfiles, leaddata } from '@solar/db/schema';
import { and, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

const LINK_SECONDS = 10 * 60;

/**
 * Opens the customer's electricity bill, or a pump customer's photo of the water
 * source, for an installer who claimed the lead.
 *
 * `lead_id` is the claimed copy. The bill is on the original lead, so it goes
 * when the retention purge deletes that lead. Anything else is a 404: an
 * unclaimed lead, another business's lead, or a lead with no bill.
 */
export const GET: RequestHandler = async ({ url, cookies }) => {
	const sessionResult = SessionManager.validateSession(cookies);
	if (!sessionResult.success) error(401, 'Please log in');

	const leadId = Number(url.searchParams.get('lead_id'));
	if (!Number.isSafeInteger(leadId) || leadId <= 0) error(404, 'Bill not found');

	const original = alias(leaddata, 'original');
	const [bill] = await db
		.select({ publicId: original.billCloudinaryPublicId, format: original.billFormat })
		.from(leaddata)
		.innerJoin(original, eq(original.id, leaddata.originalId))
		.innerJoin(businessProfiles, eq(businessProfiles.businessId, leaddata.businessId))
		.where(
			and(
				eq(leaddata.id, leadId),
				eq(leaddata.category, 2),
				eq(leaddata.isvisible, true),
				// The business itself and its branches.
				eq(businessProfiles.accountBusinessId, sessionResult.session.businessId)
			)
		)
		.limit(1);
	if (!bill?.publicId) error(404, 'Bill not found');

	cloudinary.config({
		cloud_name: PUBLIC_CLOUDINARY_CLOUD_NAME,
		api_key: CLOUDINARY_API_KEY,
		api_secret: CLOUDINARY_API_SECRET,
		secure: true
	});
	// Not cloudinary.url(): a signed delivery URL does not expire, this one does.
	const link = cloudinary.utils.private_download_url(bill.publicId, bill.format ?? '', {
		resource_type: 'image',
		type: 'authenticated',
		expires_at: Math.floor(Date.now() / 1000) + LINK_SECONDS
	});
	redirect(302, link);
};
