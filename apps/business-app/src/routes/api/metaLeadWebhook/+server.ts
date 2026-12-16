// Meta Lead Ads webhook. Subscribed on the Meta app for the Page's `leadgen` field.
// GET  — Meta's one-time subscription check (hub.challenge).
// POST — a new Instant Form lead: fetch it from the Graph API and save it to design_leads.
//
// Env: META_WEBHOOK_VERIFY_TOKEN, META_APP_SECRET, META_PAGE_ACCESS_TOKEN.
import { db } from '$lib/server/db';
import { env } from '$env/dynamic/private';
import { designLeads } from '@solar/db/schema';
import { eq, like, or } from 'drizzle-orm';
import { fetchLead, leadgenIds, mapLead, verifySignature } from '$lib/server/metaLeads';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url }) => {
	const token = env.META_WEBHOOK_VERIFY_TOKEN;
	if (
		token &&
		url.searchParams.get('hub.mode') === 'subscribe' &&
		url.searchParams.get('hub.verify_token') === token
	) {
		return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
	}
	return new Response('Forbidden', { status: 403 });
};

export const POST: RequestHandler = async ({ request, fetch }) => {
	const raw = await request.text();
	if (!verifySignature(raw, request.headers.get('x-hub-signature-256'), env.META_APP_SECRET ?? '')) {
		return new Response('Invalid signature', { status: 401 });
	}

	let payload: unknown;
	try {
		payload = JSON.parse(raw);
	} catch {
		return new Response('Invalid JSON', { status: 400 });
	}

	const token = env.META_PAGE_ACCESS_TOKEN;
	if (!token) {
		console.error('metaLeadWebhook: META_PAGE_ACCESS_TOKEN is not set');
		return new Response('Not configured', { status: 500 });
	}

	try {
		for (const id of leadgenIds(payload)) {
			// Meta retries on non-2xx, so the same lead can arrive twice.
			const existing = await db
				.select({ id: designLeads.id })
				.from(designLeads)
				.where(
					or(
						eq(designLeads.urlParams, `leadgen_id=${id}`),
						like(designLeads.urlParams, `leadgen_id=${id}&%`)
					)
				)
				.limit(1);
			if (existing.length) continue;

			const lead = await fetchLead(id, token, fetch);
			await db.insert(designLeads).values(mapLead(lead));
		}
	} catch (error) {
		// 500 makes Meta retry later; the duplicate check above keeps that safe.
		console.error('metaLeadWebhook: failed to save lead', error);
		return new Response('Failed', { status: 500 });
	}

	return new Response('OK', { status: 200 });
};
