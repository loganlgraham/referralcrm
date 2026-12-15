import { createHmac, timingSafeEqual } from 'crypto';
import { getReferralAppBaseUrl } from '@/lib/referral-links';

const LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
export const REASSIGNMENT_PATH = '/api/request-agent-change';

function signature(payload: string) {
  const secret = process.env.CONTACT_ACTION_SECRET || process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) return null;
  return createHmac('sha256', secret).update(`inbound-reassignment:${payload}`).digest('hex');
}

export function buildReassignmentLink(reviewId: string): string {
  const payload = `${reviewId}.${Date.now() + LIFETIME_MS}`;
  const mac = signature(payload);
  if (!mac) throw new Error('Agent reassignment link signing is not configured.');
  return `${getReferralAppBaseUrl()}${REASSIGNMENT_PATH}?token=${payload}.${mac}`;
}

export function verifyReassignmentToken(token: string): string | null {
  const match = /^([a-f\d]{24})\.(\d{13})\.([a-f\d]{64})$/.exec(token);
  if (!match) return null;
  const [, reviewId, expires, supplied] = match;
  if (Date.now() >= Number(expires)) return null;
  const expected = signature(`${reviewId}.${expires}`);
  const encoder = new TextEncoder();
  if (!expected || !timingSafeEqual(encoder.encode(expected), encoder.encode(supplied)))
    return null;
  return reviewId;
}
