import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// The page is gone. Sign-in links already sent with ?next=paid-services still
// land here, so pass them on to the public design page.
export const GET: RequestHandler = () => redirect(302, '/solar-design');
