import { NextRequest, NextResponse } from 'next/server';

import { requireAdmin } from '@/lib/auth';
import { connectMongo } from '@/lib/mongoose';
import { getAppOrigin } from '@/lib/server/app-origin';
import { dashboardReportConfigSchema } from '@/lib/dashboard-report-config';
import { buildDashboardReport } from '@/lib/server/dashboard-report';

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    await requireAdmin();
  } catch (error) {
    const { status = 401, message = 'Unauthorized' } = error as { status?: number; message?: string };
    return new NextResponse(message, { status });
  }
  const payload: unknown = await request.json().catch(() => null);
  const config = dashboardReportConfigSchema.safeParse(payload);
  if (!config.success) return new NextResponse(config.error.issues[0].message, { status: 400 });

  await connectMongo();
  try {
    const report = await buildDashboardReport({
      ...config.data,
      origin: getAppOrigin(request),
      auth: { kind: 'cookie', cookie: request.headers.get('cookie') ?? '' }
    });
    return NextResponse.json({
      html: report.html,
      text: report.text,
      csv: report.csv,
      sections: report.sections,
      windowLabel: report.windowLabel
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Failed to preview dashboard report', error);
    return new NextResponse('Unable to preview dashboard report.', { status: 500 });
  }
}
