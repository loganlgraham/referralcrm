import { execFile } from 'node:child_process';
import { z } from 'zod';
import { transactionDraft, transactionFromColumns } from '@/lib/server/routing-transaction';
import { isSurveySandbox } from '@/lib/server/survey-sandbox';

const observations = z.array(z.object({ text: z.string(), x: z.number(), y: z.number() }));
type Line = z.infer<typeof observations>[number];

// Local lab only. Read the transaction table by header position, so an agent
// appearing on the opposite side cannot be credited with this transaction.
export function labTransactions(lines: Line[], agentName: string) {
  const rows = lines.filter(line => /^(Buying|Selling|Listing)$/i.test(line.text.trim())).sort((a, b) => a.y - b.y);
  const headers = lines.filter(line => line.y < rows[0]?.y).map(line => ({
    label: line.text.toLowerCase().replace(/[^a-z]/g, ''), x: line.x,
  }));
  const records = rows.map((row, index) => {
    // Never borrow a neighboring row's date, agent or loan officer.
    const height = Math.min(0.022, (row.y - (rows[index - 1]?.y ?? 0)) / 2, ((rows[index + 1]?.y ?? 1) - row.y) / 2);
    return transactionFromColumns((...labels) => {
      if (labels.includes('side')) return row.text.trim();
      const column = headers.find(header => labels.includes(header.label));
      if (!column) return '';
      const cells = lines.filter(line => Math.abs(line.y - row.y) < height && Math.abs(line.x - column.x) < 0.027);
      if (labels.includes('address') && cells.length === 2) {
        return cells.sort((a, b) => a.y - b.y).map(cell => cell.text.trim()).join(' ');
      }
      return cells.length === 1 ? cells[0].text.trim() : '';
    });
  });
  const draft = transactionDraft({ rows: records }, agentName, 'screenshot');
  draft.warnings.unshift('Read locally on this Mac. Check addresses, prices, dates and loan officers before approval.');
  return draft;
}

export async function analyzeLabScreenshot(image: Buffer, name: string) {
  const unavailable = { facts: [], warnings: ['Local screenshot recognition is unavailable. Enter the transaction manually.'] };
  if (!isSurveySandbox() || process.platform !== 'darwin' || !process.env.ROUTING_LAB_OCR) return unavailable;
  try {
    const cmd = process.env.ROUTING_LAB_OCR;
    const output = await new Promise<string>((resolve, reject) => {
      const proc = execFile(cmd, [], { timeout: 60000, env: { NODE_ENV: process.env.NODE_ENV, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR } },
        (error, stdout) => error ? reject(error) : resolve(stdout));
      proc.stdin?.on('error', reject).end(image);
    });
    return labTransactions(observations.parse(JSON.parse(output)), name);
  } catch {
    return unavailable;
  }
}
