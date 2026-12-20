/** What the project form accepts as a photo of the water source. Read by the form and the route. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** The same for an electricity bill. */
export const BILL_TYPES = [...PHOTO_TYPES, 'application/pdf'];

/** Vercel refuses a request body over 4.5 MB. The form makes photos smaller before sending. */
export const MAX_BILL_BYTES = 4 * 1024 * 1024;
