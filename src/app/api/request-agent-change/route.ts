import { escapeHtml } from '@/lib/email-templates/escape';
import { renderEmailHtml } from '@/lib/email-templates/layout';
import { emailParagraph } from '@/lib/email-templates/primitives';
import { EMAIL_COLORS, EMAIL_RADIUS } from '@/lib/email-templates/tokens';
import { connectMongo } from '@/lib/mongoose';
import {
  REASSIGNMENT_PATH,
  verifyReassignmentToken,
} from '@/lib/server/duplicate-reassignment-link';
import { requestAgentChange } from '@/lib/server/inbound-duplicates';

function page(heading: string, message: string, status = 200, token?: string) {
  const form = token
    ? `
    <form method="post" action="${REASSIGNMENT_PATH}">
      <input type="hidden" name="token" value="${escapeHtml(token)}">
      <button name="confirm" value="yes" type="submit"
        style="cursor:pointer;border:0;border-radius:${EMAIL_RADIUS.sm};padding:12px 22px;margin:0 0 20px;
        font:inherit;font-weight:600;color:${EMAIL_COLORS.primaryForeground};background:${EMAIL_COLORS.primary};">
        Notify the referral team
      </button>
    </form>`
    : '';
  return new Response(
    renderEmailHtml({
      heading,
      bodyHtml: emailParagraph(escapeHtml(message)) + form,
      assetOrigin: '',
      footerNote: 'Referrio',
    }),
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    },
  );
}

function unavailable() {
  return page(
    'This link is no longer available',
    'Please contact the referral team directly for help with this borrower.',
    410,
  );
}

// Mail clients may open links automatically. Only a confirmed POST sends the request.
export function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token');
  if (!token || !verifyReassignmentToken(token)) return unavailable();
  return page(
    'Confirm the borrower’s request',
    'Please confirm the borrower wants a new agent. The referral team will follow up. Sending this request won’t change the assignment or create another referral.',
    200,
    token,
  );
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const token = form?.get('token');
  if (typeof token !== 'string' || form?.get('confirm') !== 'yes') return unavailable();
  const reviewId = verifyReassignmentToken(token);
  if (!reviewId) return unavailable();
  try {
    await connectMongo();
    const result = await requestAgentChange(reviewId);
    if (result === 'unavailable') return unavailable();
    return page(
      result === 'already_requested' ? 'Request already received' : 'Request sent',
      'The referral team has your request. You can close this page.',
    );
  } catch {
    return page(
      'We couldn’t confirm your request',
      'Please try again or contact the referral team directly.',
      503,
      token,
    );
  }
}
