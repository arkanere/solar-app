/**
 * The "Confirm my request" email for the India project form.
 *
 * Sent to the customer only. The other confirmation emails copy admin, but a
 * confirm link in a second inbox would no longer prove who clicked it.
 */
import { sendEmail } from '@/lib/server/email';
import { LINK_COLOUR, escapeHtml } from '@/lib/server/leadConfirmation';
import { mintUserMagicLink } from '@/lib/server/magicLink';

export async function sendConfirmRequestEmail({
  name,
  email,
  summary,
  confirmUrl
}: {
  name: string;
  email: string;
  summary: string;
  confirmUrl: string;
}): Promise<void> {
  // This also creates the customer's account, as the old lead email does.
  let dashboardUrl = '';
  try {
    dashboardUrl = await mintUserMagicLink('in', { email, name });
  } catch (error) {
    console.error('Error generating magic link:', error);
  }

  const message = `
            <p>Dear ${escapeHtml(name)},</p>
            <p>You asked for solar quotes on Solar Vipani. Please confirm your request. We share it with installers only after you confirm.</p>
            <p><a href="${confirmUrl}" style="color: ${LINK_COLOUR}; font-size: 18px; font-weight: bold;">Confirm my request</a></p>
            <p><strong>Your request:</strong> ${escapeHtml(summary)}</p>
            <p>If you did not ask for this, ignore this email.</p>
            ${
              dashboardUrl
                ? `<p>You can also <a href="${dashboardUrl}" style="color: ${LINK_COLOUR};">open your dashboard</a> to follow your request.</p>`
                : ''
            }
            <p>Best Regards,<br><strong>Solar Vipani Team</strong></p>
        `;

  const result = await sendEmail(email, 'Confirm your solar quote request', message, {
    isHtml: true
  });
  if (!result.success) throw new Error(result.error);
}
