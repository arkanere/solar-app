/**
 * POST /in/api/requestQuotes — saves the project form as a lead and sends the
 * "Confirm my request" email. India only.
 *
 * Multipart: `answers` is JSON, `bill` is the electricity bill file. Without
 * the bill (not asked for pumps) or the map location, nothing is saved.
 *
 * `passed: true` means passed so far: the customer must still confirm by email.
 * When false, `reasons` completes "We have not sent it to installers, because
 * ..." and no email is sent.
 *
 * The same phone number again is saved as a new row. Admin shows it as a
 * duplicate.
 */
import { LEAD_TEST_REASONS, parse, requestQuotesSchema } from '@solar/validation';
import { BILL_TYPES, MAX_BILL_BYTES } from '@/lib/bill';
import { requestQuotes } from '@/lib/server/projects';
import { rateLimitByIp } from '@/lib/server/rateLimit';

export const dynamic = 'force-dynamic';

const refuse = (error: string, status = 400) =>
  Response.json({ success: false, error }, { status });

export async function POST(
  request: Request,
  { params }: { params: Promise<{ country: string }> }
) {
  if ((await params).country !== 'in') return refuse('Not available', 404);

  const limited = await rateLimitByIp(request, 'requestQuotes', 20);
  if (limited) return limited;

  let answers: unknown;
  let bill: FormDataEntryValue | null;
  try {
    const form = await request.formData();
    answers = JSON.parse(String(form.get('answers')));
    bill = form.get('bill');
  } catch {
    return refuse('Invalid request');
  }

  const parsed = parse(requestQuotesSchema, answers);
  if (!parsed.ok) return refuse(parsed.error);

  const needsBill = parsed.data.property_type !== 'pump';
  if (needsBill) {
    if (!(bill instanceof File) || bill.size === 0) {
      return refuse('Please add a photo of your electricity bill');
    }
    if (!BILL_TYPES.includes(bill.type)) return refuse('The bill must be a photo or a PDF');
    if (bill.size > MAX_BILL_BYTES) return refuse('The bill file must be smaller than 4 MB');
  }

  try {
    const failures = await requestQuotes(parsed.data, needsBill ? (bill as File) : null);
    return Response.json({
      success: true,
      passed: failures.length === 0,
      reasons: failures.map((failure) => LEAD_TEST_REASONS[failure])
    });
  } catch (error) {
    console.error('Error requesting quotes:', error);
    return refuse('We could not send your request. Please try again.', 500);
  }
}
