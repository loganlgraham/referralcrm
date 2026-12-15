import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Enter a valid date.');

const deal = z.object({
  source: z.enum(['admin', 'screenshot']),
  kind: z.literal('deal'),
  side: z.enum(['buy', 'sell']),
  city: z.string().trim().min(1).max(80).regex(/^[\p{L} .’'-]+$/u),
  zip: z.string().trim().regex(/^(?:\d{5})?$/),
  address: z.string().trim().max(240).optional(),
  state: z.string().trim().toUpperCase().regex(/^(?:[A-Z]{2})?$/).optional(),
  loanOfficer: z.string().trim().max(120).optional(),
  // An explicit null keeps an admin's decision to leave an officer unlinked.
  mcId: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional(),
  propertyType: z.string().trim().max(80).optional(),
  date: day,
  price: z.number().int().positive().max(999999999),
  loan: z.string().trim().max(40),
}).strict();

function matchingZip(fact: { address?: string; zip: string }) {
  const zip = fact.address?.match(/\b(\d{5})(?:-\d{4})?$/)?.[1];
  return !zip || !fact.zip || zip === fact.zip;
}

// A screenshot may need a side chosen in review. A saved deal always requires one.
export const pendingDealSchema = deal.extend({ source: z.literal('screenshot'), side: z.null() }).refine(matchingZip);
export type PendingDeal = z.infer<typeof pendingDealSchema>;
export type ScreenshotReview = {
  agentWarnings?: Record<string, string>;
  pendingDeals?: PendingDeal[];
};

export const routingFactSchema = z.union([
  z.object({
    source: z.enum(['admin', 'bio', 'screenshot']),
    kind: z.enum(['strength', 'caution', 'travel', 'coverage']),
    side: z.enum(['buy', 'sell', 'both']),
    detail: z.string().trim().min(1).max(500),
  }).strict(),
  deal.refine(matchingZip, 'Check the ZIP against the property address.'),
]);

export type RoutingFact = z.infer<typeof routingFactSchema>;

export function routingFactKey(fact: RoutingFact): string {
  const parts = fact.kind === 'deal'
    ? [fact.side, fact.date, fact.zip || fact.city, fact.price,
       fact.address?.replace(/\b\d{5}(?:-\d{4})?$/, '').replace(/[^\p{L}\d]/gu, '') || '']
    : [fact.source, fact.kind, fact.side, fact.detail];
  return JSON.stringify(parts).toLowerCase().replace(/\s+/g, ' ');
}
