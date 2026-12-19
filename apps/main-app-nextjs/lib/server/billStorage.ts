/**
 * Electricity bills in Cloudinary, stored as user-app stores them
 * (apps/user-app/src/lib/server/billStorage.ts): same folder, and
 * `authenticated`, so a bill cannot be opened without a signed URL.
 *
 * Two signed calls, so this uses the REST API and not the Cloudinary package.
 */
import { createHash } from 'node:crypto';
import { CLOUD } from '@/lib/directory/cloudinary';

async function call(action: 'upload' | 'destroy', params: Record<string, string>, file?: File) {
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!key || !secret) throw new Error('CLOUDINARY_API_KEY or CLOUDINARY_API_SECRET is not set');

  const signed: Record<string, string> = {
    ...params,
    timestamp: String(Math.floor(Date.now() / 1000)),
    type: 'authenticated'
  };
  const toSign = Object.keys(signed)
    .sort()
    .map((name) => `${name}=${signed[name]}`)
    .join('&');

  const body = new FormData();
  for (const [name, value] of Object.entries(signed)) body.set(name, value);
  body.set('api_key', key);
  body.set('signature', createHash('sha1').update(toSign + secret).digest('hex'));
  if (file) body.set('file', file);

  // `image` covers PDFs too.
  const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD}/image/${action}`, {
    method: 'POST',
    body
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`Cloudinary ${action}: ${result?.error?.message}`);
  return result;
}

export async function uploadBill(file: File) {
  const result = await call('upload', { folder: 'electricity-bills' }, file);
  return {
    billUrl: result.secure_url as string,
    billCloudinaryPublicId: result.public_id as string,
    billFormat: result.format as string
  };
}

/** Best effort: never throws. */
export async function deleteBill(publicId: string): Promise<void> {
  try {
    await call('destroy', { public_id: publicId });
  } catch (error) {
    console.error('Error deleting a bill:', error);
  }
}
