/**
 * POST /in/api/startProject — saves the project form's answers as a lead.
 *
 * India only. Sends no email: the customer has only asked for an estimate here.
 * `/in/api/requestQuotes` is the next step and needs the returned reference.
 *
 * The same phone number again is saved as a new row. Admin shows it as a
 * duplicate.
 */
import { parseBody, startProjectSchema } from '@solar/validation';
import { startProject } from '@/lib/server/projects';
import { rateLimitByIp } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ country: string }> }
) {
  if ((await params).country !== 'in') {
    return Response.json({ success: false, error: 'Not available' }, { status: 404 });
  }

  const limited = await rateLimitByIp(request, 'startProject', 20);
  if (limited) return limited;

  const parsed = await parseBody(request, startProjectSchema);
  if (!parsed.ok) {
    return Response.json(
      { success: false, error: parsed.error, fields: parsed.fields },
      { status: 400 }
    );
  }

  try {
    return Response.json({ success: true, reference_uuid: await startProject(parsed.data) });
  } catch (error) {
    console.error('Error saving project:', error);
    return Response.json({ success: false, error: 'Failed to save your details' }, { status: 500 });
  }
}
