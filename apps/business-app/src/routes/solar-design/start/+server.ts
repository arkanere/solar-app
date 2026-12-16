/**
 * /solar-design/start — the two-step form behind every "Start your project"
 * button on /solar-design. Served as plain HTML, the same way as that page.
 * Submits to POST /api/submitDesignLead.
 */
import { env } from '$env/dynamic/public';
import page from './page.html?raw';
import type { RequestHandler } from './$types';

const html = page.replace('%POSTHOG_KEY%', env.PUBLIC_POSTHOG_KEY ?? '');

export const GET: RequestHandler = () =>
	new Response(html, {
		headers: {
			'content-type': 'text/html; charset=utf-8',
			'cache-control': 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800'
		}
	});
