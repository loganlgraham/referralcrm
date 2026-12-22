import { NextRequest, NextResponse } from 'next/server';
import { connectMongo } from '@/lib/mongoose';
import { Referral } from '@/models/referral';
import { Agent } from '@/models/agent';
import { LenderMC } from '@/models/lender';
import { Payment } from '@/models/payment';
import Papa from 'papaparse';
import { getCurrentSession } from '@/lib/auth';
import { IMPORT_ENTITY_CONFIG, isImportEntity } from '@/constants/imports';
import { importPhone } from '@/lib/import-values';
import { normalizePhoneNumber } from '@/utils/phone-utils';

const mappingMap = {
  Referral,
  Agent,
  'Mortgage Consultant': LenderMC,
  Deal: Payment
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await getCurrentSession();
  if (!session) {
    return new NextResponse('Unauthorized', { status: 401 });
  }
  if (!['admin', 'manager'].includes(session.user.role)) {
    return new NextResponse('Forbidden', { status: 403 });
  }
  const formData = await request.formData();
  const file = formData.get('file');
  const label = String(formData.get('entity') || 'Referral');
  const entity = label === 'LenderMC' ? 'Mortgage Consultant' : label === 'Payment' ? 'Deal' : label;
  if (!isImportEntity(entity)) return NextResponse.json({ error: 'Unknown entity' }, { status: 400 });
  const fields: readonly string[] = IMPORT_ENTITY_CONFIG[entity].fields;
  let mapping: [string, string][];
  try {
    const input: Record<string, string> = JSON.parse(String(formData.get('mapping') || '{}'));
    mapping = Object.entries(input).filter(([, field]) => Boolean(field));
    if (!mapping.length || mapping.some(([, field]) => !fields.includes(field))) throw new Error();
  } catch {
    return NextResponse.json({ error: 'Check the column matches before importing.' }, { status: 400 });
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'File missing' }, { status: 400 });
  }

  const text = await file.text();
  const parsed = Papa.parse<Record<string, string>>(text, { header: true });
  const rows = parsed.data.filter((row) => Object.keys(row).some((key) => row[key]));

  if (!rows.length || mapping.some(([header]) => !parsed.meta.fields?.includes(header))) {
    return NextResponse.json({ error: 'Check the file and its column names.' }, { status: 400 });
  }

  // Apply the approved mapping to the uploaded values. Never save model-generated rows.
  const docs = rows.map((row) => {
    const mapped: Record<string, unknown> = {};
    for (const [source, target] of mapping) {
      const value = row[source]?.trim();
      if (!value) continue;
      if (target === 'statesLicensed' || target === 'zipCoverage') {
        mapped[target] = value.split(/[,;|\s]+/).filter(Boolean);
      } else {
        mapped[target] = target === 'phone' || target === 'borrowerPhone' ? importPhone(value) : value;
      }
    }
    if (entity === 'Referral') {
      const { borrowerName: name, borrowerEmail: email, borrowerPhone: phone, ...rest } = mapped;
      const phoneDigits = normalizePhoneNumber(typeof phone === 'string' ? phone : null);
      // The wizard imports one status. Only assign it to a side when the file identifies one.
      if (rest.clientType === 'Seller') {
        rest.dealSide = 'sell';
        if (rest.status) rest.sellStatus = rest.status;
      } else if (rest.clientType === 'Buyer' && rest.status) {
        rest.buyStatus = rest.status;
      }
      return { ...rest, borrower: { name, email, phone, phoneDigits } };
    }
    return mapped;
  });

  const Model = mappingMap[entity];
  await connectMongo();
  let imported: number;
  try {
    const inserted = await Model.insertMany(docs, { ordered: false });
    imported = inserted.length;
  } catch (error) {
    const count = (error as { result?: { insertedCount?: number } })?.result?.insertedCount;
    if (typeof count !== 'number') {
      return NextResponse.json({ error: 'Could not confirm the import. Check the records before retrying.' }, { status: 500 });
    }
    imported = count;
  }
  return NextResponse.json({ imported, skipped: docs.length - imported });
}
