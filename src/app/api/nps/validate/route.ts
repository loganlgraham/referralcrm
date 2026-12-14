import { NextRequest, NextResponse } from 'next/server';
import { connectMongo } from '@/lib/mongoose';
import { publicQuestions, type Invitation } from '@/lib/server/survey-response';
import { NPSToken } from '@/models/nps-token';
import { Agent } from '@/models/agent';

export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get('token');
  if (!token || token.length > 128)
    return NextResponse.json({ error: 'Invalid link' }, { status: 400 });
  await connectMongo();
  const invite = await NPSToken.findOne({ token }).lean<Invitation | null>();
  const invalid = () =>
    NextResponse.json(
      { valid: false, error: 'Invalid survey link' },
      { status: 404 },
    );
  if (!invite) return invalid();
  if (invite.submitted)
    return NextResponse.json({
      valid: false,
      error: 'Survey already submitted',
      submitted: true,
    });
  if (invite.expiresAt <= new Date())
    return NextResponse.json({
      valid: false,
      error: 'Survey link has expired',
      expired: true,
    });

  if (invite.type === 'survey') {
    const questions = publicQuestions(invite);
    if (!questions) return invalid();
    return NextResponse.json(
      { valid: true, type: 'survey', ...questions },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const agent =
    invite.type === 'agent' && invite.targetId
      ? await Agent.findById(invite.targetId)
          .select('name')
          .lean<{ name?: string } | null>()
      : null;
  return NextResponse.json({
    valid: true,
    type: invite.type,
    recipientName: invite.recipientName,
    agentName: agent?.name,
  });
}
