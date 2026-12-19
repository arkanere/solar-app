import { timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';

/**
 * Shared-secret guard for privileged server-to-server endpoints.
 *
 * generateUserMagicLink must not be callable by anonymous clients (it returns a
 * working sign-in URL).
 */

export const INTERNAL_SECRET_HEADER = 'x-internal-secret';

function safeEqual(a: string, b: string): boolean {
	const ab = Buffer.from(a);
	const bb = Buffer.from(b);
	return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** True when the request carries the correct internal secret. */
export function hasInternalSecret(request: Request): boolean {
	const secret = env.INTERNAL_API_SECRET;
	if (!secret) return false; // misconfigured → fail closed
	const provided = request.headers.get(INTERNAL_SECRET_HEADER);
	return provided != null && safeEqual(provided, secret);
}
