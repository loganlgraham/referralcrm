import { escapeHtml } from '@/lib/email-templates/escape';
import { renderEmailHtml, renderEmailText } from '@/lib/email-templates/layout';
import { emailButton, emailParagraph } from '@/lib/email-templates/primitives';
import { getReferralAppBaseUrl } from '@/lib/referral-links';
import type { surveyInvitation } from '@/lib/survey-invitations';

// Copies go out separately. They must never contain the respondent's one-use link.
export function renderSurveyInvitation(
  invitation: ReturnType<typeof surveyInvitation>,
  surveyUrl: string | null,
) {
  const subject = surveyUrl ? invitation.subject : `Copy of survey invitation — ${invitation.subject}`;
  const footer = surveyUrl
    ? 'This private link expires in 30 days.'
    : 'This is a courtesy copy. Only the original recipient receives a survey link.';
  const client = invitation.role === 'client';
  const paragraphs = invitation.body.split(/\n\s*\n/);
  return {
    subject,
    html: renderEmailHtml({
      heading: subject,
      assetOrigin: getReferralAppBaseUrl(),
      showBrandHeader: !client,
      footerNote: client ? footer : undefined,
      bodyHtml: [
        ...paragraphs.map((text) => emailParagraph(escapeHtml(text).replace(/\n/g, '<br>'), { size: client ? 16 : 14 })),
        surveyUrl ? emailButton(surveyUrl, 'Share feedback') : '',
        client ? '' : emailParagraph(footer, { muted: true }),
      ].join(''),
    }),
    text: renderEmailText([
      ...paragraphs,
      surveyUrl ? `Share feedback: ${surveyUrl}` : '',
      client ? '' : footer,
    ].filter(Boolean).join('\n\n'), client ? footer : undefined),
  };
}
