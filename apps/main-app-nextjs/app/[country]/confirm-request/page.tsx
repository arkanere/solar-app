/**
 * `/in/confirm-request?token=…` — reached only from the "Confirm my request"
 * email. India only.
 *
 * Opening the link changes nothing; the button does. Email scanners open links
 * on their own and must not confirm a request. The button is a server action,
 * so it also works without JavaScript.
 */
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PageShell, Section, Stack } from '@/components/layout';
import { getCountry } from '@/lib/countries';
import { pageMetadata } from '@/lib/metadata';
import { confirmRequest, getLeadForConfirm } from '@/lib/server/projects';

/** Shows one customer's own request. Never cached. */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  ...pageMetadata({
    title: 'Confirm your request',
    description: 'Confirm your solar quote request.',
    path: '/in/confirm-request',
    locale: getCountry('in').locale,
    imageAlt: 'Solar Vipani'
  }),
  robots: { index: false, follow: false }
};

async function confirm(formData: FormData) {
  'use server';
  const token = String(formData.get('token') ?? '');
  await confirmRequest(token);
  redirect(`/in/confirm-request?token=${encodeURIComponent(token)}`);
}

export default async function Page({
  params,
  searchParams
}: {
  params: Promise<{ country: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  if ((await params).country !== 'in') notFound();

  const { token } = await searchParams;
  const lead = typeof token === 'string' ? await getLeadForConfirm(token) : null;

  return (
    <PageShell>
      <Section width="narrow">
        <Stack gap="md">
          {!lead ? (
            <>
              <h1 className="text-2xl leading-tight">This link does not work</h1>
              <p className="text-ink-muted">
                Please open the link in our email again, or write to{' '}
                <a href="mailto:admin@solarvipani.com" className="text-action">
                  admin@solarvipani.com
                </a>
                .
              </p>
            </>
          ) : lead.emailConfirmedAt ? (
            <div role="status">
              <h1 className="text-2xl leading-tight">Your request is confirmed</h1>
              <p className="mt-md text-ink-muted">
                Our team reviews it and shares it with installers. There is nothing more to do now.
              </p>
            </div>
          ) : (
            <>
              <h1 className="text-2xl leading-tight">Confirm your request</h1>
              <p className="text-ink-muted">{lead.comment}</p>
              <form action={confirm}>
                <input type="hidden" name="token" value={token} className="ph-no-capture" />
                <button type="submit" className="btn btn-primary">
                  Confirm my request
                </button>
              </form>
            </>
          )}
        </Stack>
      </Section>
    </PageShell>
  );
}
