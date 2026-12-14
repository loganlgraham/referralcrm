import { escapeHtml } from '@/lib/email-templates/escape';
import { renderEmailHtml, renderEmailText } from '@/lib/email-templates/layout';
import { emailButton, emailParagraph } from '@/lib/email-templates/primitives';

export function renderPaymentSentEmail(data: {
  agentName: string;
  borrowerName: string;
  formattedAmount: string;
  referralLink?: string | null;
}): { html: string; text: string } {
  const html = renderEmailHtml({
    preheader: `${data.agentName} sent a referral payment`,
    heading: 'Referral payment sent',
    bodyHtml: [
      emailParagraph(
        `${escapeHtml(data.agentName)} marked the referral fee as <strong>Payment Sent</strong> for ${escapeHtml(data.borrowerName)}.`
      ),
      emailParagraph(`Amount: <strong>${escapeHtml(data.formattedAmount)}</strong>`),
      data.referralLink ? emailButton(data.referralLink, 'View referral details') : '',
    ].join(''),
  });
  const text = renderEmailText(
    [
      `${data.agentName} marked the referral fee as Payment Sent for ${data.borrowerName}.`,
      `Amount: ${data.formattedAmount}.`,
      data.referralLink ? `View the referral: ${data.referralLink}` : '',
    ]
      .filter(Boolean)
      .join('\n')
  );
  return { html, text };
}
