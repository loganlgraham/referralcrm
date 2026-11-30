import { NextRequest, NextResponse } from 'next/server';

import { connectMongo } from '@/lib/mongoose';
import { requireAdmin } from '@/lib/auth';
import { isTransactionalEmailConfigured, sendTransactionalEmail } from '@/lib/email';
import { getAppOrigin } from '@/lib/server/app-origin';
import { buildDashboardReport } from '@/lib/server/dashboard-report';
import { dashboardReportConfigSchema } from '@/lib/dashboard-report-config';
import { reportDeliverySchema } from '@/lib/server/dashboard-report-request';

export async function POST(request: NextRequest): Promise<NextResponse> {
  const payload: unknown = await request.json().catch(() => null);
  const config = dashboardReportConfigSchema.safeParse(payload);
  const delivery = reportDeliverySchema.safeParse(payload);
  if (!config.success) return new NextResponse(config.error.issues[0].message, { status: 400 });
  if (!delivery.success) return new NextResponse(delivery.error.issues[0].message, { status: 400 });
  const { recipients, attachCsv } = delivery.data;
  const { reportName } = config.data;

  await connectMongo();

  try {
    await requireAdmin();
  } catch (err) {
    const { status = 401, message = 'Unauthorized' } = err as { status?: number; message?: string };
    return new NextResponse(message, { status });
  }

  if (!isTransactionalEmailConfigured()) {
    return new NextResponse('Email is not configured for this environment.', { status: 503 });
  }

  let report;
  try {
    report = await buildDashboardReport({
      ...config.data,
      origin: getAppOrigin(request),
      auth: { kind: 'cookie', cookie: request.headers.get('cookie') ?? '' }
    });
  } catch (err) {
    console.error('Failed to build dashboard report', err);
    return new NextResponse('Unable to build dashboard report.', { status: 500 });
  }

  const delivered = await sendTransactionalEmail({
    to: recipients,
    subject: `${reportName} (${report.windowLabel})`,
    html: report.html,
    text: report.text,
    attachments: attachCsv
      ? [
          {
            filename: `${slugify(reportName)}-${new Date().toISOString().slice(0, 10)}.csv`,
            content: Buffer.from(report.csv, 'utf8')
          }
        ]
      : undefined
  });

  if (!delivered) {
    return new NextResponse('Unable to send dashboard report email.', { status: 500 });
  }

  return NextResponse.json({ success: true, recipients, sections: report.sections.length });
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'dashboard-report';
}
