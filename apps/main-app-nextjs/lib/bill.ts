/** What the project form accepts as an electricity bill. Read by the form and the route. */
export const BILL_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

/** Vercel refuses a request body over 4.5 MB. The form makes photos smaller before sending. */
export const MAX_BILL_BYTES = 4 * 1024 * 1024;
