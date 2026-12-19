/**
 * Rate limit by IP, in the shared `rate_limits` table so it holds across
 * serverless instances. Same statement as business-app's `RateLimiter`.
 *
 * If the table cannot be reached the request is allowed: this slows down spam,
 * it does not protect anything private.
 */
import { sql } from 'drizzle-orm';
import { rateLimits } from '@solar/db/schema';
import { db } from '@/lib/server/db';

const WINDOW_SECONDS = 60 * 60;

/**
 * Counts this request and returns a 429 when the IP is over `maxPerHour`.
 * Mobile networks share one IP between many customers, so keep the limit loose.
 */
export async function rateLimitByIp(
  request: Request,
  route: string,
  maxPerHour: number
): Promise<Response | null> {
  // Vercel sets this header itself and drops any value the client sends.
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const freshReset = sql`now() + make_interval(secs => ${WINDOW_SECONDS})`;

  try {
    const [row] = await db
      .insert(rateLimits)
      .values({ identifier: `${route}:${ip}`, count: 1, resetTime: freshReset })
      .onConflictDoUpdate({
        target: rateLimits.identifier,
        set: {
          count: sql`CASE WHEN ${rateLimits.resetTime} <= now() THEN 1 ELSE ${rateLimits.count} + 1 END`,
          resetTime: sql`CASE WHEN ${rateLimits.resetTime} <= now() THEN ${freshReset} ELSE ${rateLimits.resetTime} END`
        }
      })
      .returning({ count: rateLimits.count });

    if (row!.count <= maxPerHour) return null;
  } catch (error) {
    console.error('Rate limit check failed, allowing the request:', error);
    return null;
  }

  return Response.json(
    { success: false, error: 'Too many requests. Please try again in an hour.' },
    { status: 429 }
  );
}
