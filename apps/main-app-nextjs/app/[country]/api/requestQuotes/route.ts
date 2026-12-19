/**
 * POST /in/api/requestQuotes — adds the location to a saved project and sends
 * the "Confirm my request" email.
 *
 * `passed: true` means passed so far: the customer must still confirm by email.
 * When false, `reasons` completes "We have not sent it to installers, because
 * ..." and no email is sent.
 */
import { LEAD_TEST_REASONS, parseBody, requestQuotesSchema } from '@solar/validation';
import { requestQuotes } from '@/lib/server/projects';
import { rateLimitByIp } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ country: string }> }
) {
  if ((await params).country !== 'in') {
    return Response.json({ success: false, error: 'Not available' }, { status: 404 });
  }

  const limited = await rateLimitByIp(request, 'requestQuotes', 20);
  if (limited) return limited;

  const parsed = await parseBody(request, requestQuotesSchema);
  if (!parsed.ok) {
    return Response.json(
      { success: false, error: parsed.error, fields: parsed.fields },
      { status: 400 }
    );
  }

  try {
    const result = await requestQuotes(parsed.data);
    if (!result) {
      return Response.json({ success: false, error: 'Request not found' }, { status: 404 });
    }
    return Response.json({
      success: true,
      passed: result.failures.length === 0,
      reasons: result.failures.map((failure) => LEAD_TEST_REASONS[failure])
    });
  } catch (error) {
    console.error('Error requesting quotes:', error);
    return Response.json(
      { success: false, error: 'We could not send your request. Please try again.' },
      { status: 500 }
    );
  }
}
