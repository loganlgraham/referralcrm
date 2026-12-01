import { z } from 'zod';

const recipientsSchema = z.union([z.string(), z.array(z.string())]).optional();

export const reportDeliverySchema = z.object({
  recipients: recipientsSchema,
  recipient: z.string().optional(),
  attachCsv: z.boolean().default(false)
}).transform((payload) => ({
  recipients: Array.from(new Set([
    ...(Array.isArray(payload.recipients) ? payload.recipients : (payload.recipients ?? '').split(/[,;\n]/)),
    ...(payload.recipient ? [payload.recipient] : [])
  ].map((value) => value.trim()).filter(Boolean))),
  attachCsv: payload.attachCsv
})).superRefine((payload, context) => {
  if (!payload.recipients.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Add at least one recipient email.' });
  } else if (payload.recipients.some((email) => !z.string().email().safeParse(email).success)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter valid recipient email addresses.' });
  }
});

export const reportScheduleSchema = z.object({
  name: z.string().trim().max(160).optional(),
  cadence: z.enum(['daily', 'weekly', 'monthly']),
  enabled: z.boolean().default(true)
});
