import { addDays, differenceInCalendarDays } from 'date-fns';
import { formatInTimeZone, utcToZonedTime } from 'date-fns-tz';
import { z } from 'zod';

import { operationalClosingDay } from '@/lib/closing-day';
import { REPORT_TIME_ZONE as TIME_ZONE, resolveReportDateRange } from '@/lib/dashboard-report-config';
import { escapeHtml } from '@/lib/email-templates/escape';
import {
  EMAIL_COLORS as colors,
  EMAIL_FONT_STACK,
  EMAIL_FOOTER_DEFAULT,
  EMAIL_ICON_PATH,
  EMAIL_WORDMARK_PATH,
} from '@/lib/email-templates/tokens';
import { reportPhone, type McReportEmailInput, type McReportReferral } from '@/lib/mc-referral-report';
import { summarizeMcUpdates } from '@/lib/server/mc-referral-report-notes';
import { formatNumber } from '@/utils/formatters';

const hostedBrand = {
  icon: `https://referrio.app${EMAIL_ICON_PATH}`,
  wordmark: `https://referrio.app${EMAIL_WORDMARK_PATH}`
};
const headings = {
  daily: 'Your daily referral update',
  weekly: 'Your weekly referral update',
  monthly: 'Your monthly referral update',
  'one-time': 'Your referral update',
};
const table = '<table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%"';
const sectionTitle = 'margin:0;font-size:20px;line-height:27px;font-weight:600;letter-spacing:-.42px';
const caption = 'color:#58697d;font-size:13px;line-height:20px';
const divider = `1px solid ${colors.border}`;
const mobile = `
@media only screen and (max-width:600px){
  .pad{padding:0!important;background:white!important}
  .shell{border:0!important;border-radius:0!important;box-shadow:none!important}
  .content{padding:0 18px!important}
  .stamp{font-size:12px!important;line-height:16px!important}
  .stamp span,.email{display:block!important}
  h1{font-size:24px!important}
  .email-separator{display:none!important}
  .stat span{font-size:12px!important;line-height:16px!important;padding:0 4px!important}
  .stat strong{font-size:22px!important;line-height:26px!important}
  .compact,.compact tbody,.compact tr,.compact td{display:block!important;width:100%!important}
  .compact .buyer{padding:12px 0 4px!important;font-size:15px!important}
  .compact .agent{border:0!important;padding:0 0 12px!important}
  .month-header{padding:0 12px 15px!important}
  .month-header h2{font-size:16px!important}
}
@media only screen and (max-width:360px){
  .content{padding:0 12px!important}
  .stamp{font-size:11px!important}
  h1{font-size:22px!important}
}`;

function dateLabel(value: Date, now: Date) {
  const sameYear = formatInTimeZone(value, TIME_ZONE, 'yyyy') === formatInTimeZone(now, TIME_ZONE, 'yyyy');
  return formatInTimeZone(value, TIME_ZONE, sameYear ? 'MMM d' : 'MMM d, yyyy');
}

function displayName(value: string, fallback: string) {
  const name = value.trim().replace(/\s+/g, ' ');
  return name && !/[:@]|\b[\w-]+\.[a-z]{2,}\b/i.test(name) ? name : fallback;
}

function contactLine(row: McReportReferral, role: 'buyer' | 'agent') {
  const compact = !row.changed;
  const contact = role === 'buyer' ? { phone: row.borrowerPhone, email: row.borrowerEmail } : row.agent;
  if (!contact) return { text: 'Agent not assigned', html: 'Agent not assigned' };
  const agent = role === 'agent' && row.agent ? displayName(row.agent.name, 'Name unavailable') : '';
  const phone = reportPhone(contact.phone);
  const email = z.string().trim().email().safeParse(contact.email);
  const address = email.success ? email.data : '';
  if (!agent && !phone && !address) return { text: '', html: '' };
  const separator = '<span style="color:#8696a9;padding:0 6px">·</span>';
  const showEmailSeparator = !compact && Boolean(agent || phone);
  const details = [phone, address].filter(Boolean).join(' · ');
  return {
    text: agent ? [`Agent ${agent}`, details].filter(Boolean).join(' · ') : `Buyer ${details}`,
    html: [
      agent ? `Agent <strong style="color:#26374d;font-weight:600">${escapeHtml(agent)}</strong>` : compact ? '' : 'Buyer ',
      phone && `${agent ? separator : ''}<span style="white-space:nowrap">${phone}</span>`,
      address && showEmailSeparator ? `<span class="email-separator">${separator}</span>` : '',
      address && `<span${showEmailSeparator ? ' class="email"' : ''} style="${compact ? 'display:block;' : ''}word-break:break-word;overflow-wrap:anywhere">${escapeHtml(address)}</span>`,
    ].join(''),
  };
}

function stats(values: [string, number][], dark = false) {
  const cells = values.map(([label, count], i) => `
    <td class="stat" align="center" valign="top" width="33%" style="${i ? 'border-left:1px solid ' + (dark ? '#415065' : '#d7dfeb') : ''}">
      <strong style="display:block;font-size:${dark ? 23 : 25}px;line-height:29px;font-weight:600;margin-bottom:3px;color:${dark ? '#fff' : colors.foreground}">${formatNumber(count)}</strong>
      <span style="display:block;font-size:13px;line-height:18px;font-weight:500;color:${dark ? '#d9e1eb' : colors.foregroundMuted}">${escapeHtml(label)}</span>
    </td>`).join('');
  return {
    text: values.map(([label, count]) => `${formatNumber(count)} ${label.toLowerCase()}`).join(' · '),
    html: `${table} style="table-layout:fixed"><tr>${cells}</tr></table>`,
  };
}

function renderReferral(
  row: McReportReferral,
  now: Date,
  recap: { summary: string; request?: string } | undefined,
  index: number,
) {
  const name = displayName(row.borrower, 'Buyer');
  const updated = row.updatedAt ? dateLabel(row.updatedAt, now) : '';
  const closingDay = operationalClosingDay(row.closingDate);
  const closing = closingDay ? 'Closing ' + dateLabel(new Date(closingDay + 'T12:00:00Z'), now) : '';
  const buyer = contactLine(row, 'buyer');
  const agent = contactLine(row, 'agent');
  const text = [
    name,
    [row.stage, closing, updated && 'Updated ' + updated].filter(Boolean).join(' · '),
    recap?.summary,
    recap?.request,
    buyer.text,
    agent.text,
  ].filter(Boolean).join('\n');
  const contactStyle = 'font-size:13px;line-height:20px;color:#4f5c6d';
  const buyerContact = buyer.html ? `<div style="${contactStyle}">${buyer.html}</div>` : '';
  if (!row.changed) {
    const border = index ? 'border-top:' + divider + ';' : '';
    const details = [row.stage, updated, closing].filter(Boolean).join(' · ');
    return { text, html: `
      <tr>
        <td class="buyer" width="44%" valign="top" style="${border}padding:12px 0;font-size:14px;line-height:21px">
          <strong style="font-weight:600">${escapeHtml(name)}</strong>
          <div style="${caption}">${escapeHtml(details)}</div>
          ${buyerContact}
        </td>
        <td class="agent" valign="top" style="${border}padding:12px 0 12px 8px;${contactStyle}">${agent.html}</td>
      </tr>` };
  }
  const tag = row.closingDate || row.stage === 'Under Contract'
    ? `color:${colors.successOnSoft};background:${colors.successSoft}`
    : `color:${colors.infoOnSoft};background:${colors.infoSoft}`;
  const request = recap?.request && escapeHtml(recap.request).replace(/\$[\d,]+(?:\.\d+)?/g, '<strong>$&</strong>');
  return { text, html: `
    <div style="padding:${index ? 19 : 16}px 0 20px;border-bottom:${divider}">
      ${table}><tr>
        <td><h3 style="margin:0;font-weight:600;font-size:17px;line-height:23px;letter-spacing:-.22px">${escapeHtml(name)}</h3></td>
        <td align="right" valign="top" style="${caption};white-space:nowrap;padding:2px 0 0 6px;font-weight:500">${updated}</td>
      </tr></table>
      <div style="margin:6px 0 10px;font-size:13px;line-height:20px">
        <span style="${tag};display:inline-block;font-size:12px;font-weight:600;padding:1px 8px;border-radius:6px">${escapeHtml(row.stage)}</span>
        ${closing ? `<span style="color:#43526a;margin-left:8px;font-weight:500">${closing}</span>` : ''}
      </div>
      ${recap ? `<p style="margin:0 0 10px;color:#354459;font-size:15px;line-height:22px">${escapeHtml(recap.summary)}</p>` : ''}
      ${request ? `<div style="background:#fff8e8;color:#634009;padding:9px 12px;font-size:14px;line-height:20px;border-radius:7px;margin-bottom:12px">${request}</div>` : ''}
      ${buyerContact}
      <div style="${contactStyle}">${agent.html}</div>
    </div>` };
}

export async function buildMcReferralReportEmail(input: McReportEmailInput, brand = hostedBrand) {
  const { now, cadence, since, referrals, metrics } = input;
  const title = headings[cadence];
  const date = formatInTimeZone(now, TIME_ZONE, 'MMMM d, yyyy');
  const weekday = formatInTimeZone(now, TIME_ZONE, 'EEEE');
  const subject = `${title} | ${date}`;
  const first = displayName(input.mcName, '').split(' ')[0];
  const greeting = `${Number(formatInTimeZone(now, TIME_ZONE, 'H')) < 12 ? 'Good morning' : 'Hello'}${first ? ', ' + first : ''}.`;
  const today = formatInTimeZone(now, TIME_ZONE, 'yyyy-MM-dd');
  const horizon = formatInTimeZone(addDays(new Date(today + 'T12:00:00Z'), 14), TIME_ZONE, 'yyyy-MM-dd');
  const upcoming = referrals.filter(row => {
    const day = operationalClosingDay(row.closingDate);
    return day && day >= today && day <= horizon;
  });
  const recaps = await summarizeMcUpdates(input);
  const recent = referrals.filter(row => row.changed).map((row, i) => renderReferral(row, now, recaps.get(row.id), i));
  const unchanged = referrals.filter(row => !row.changed).map((row, i) => renderReferral(row, now, undefined, i));
  const weekly = cadence === 'weekly' &&
    differenceInCalendarDays(utcToZonedTime(now, TIME_ZONE), utcToZonedTime(since, TIME_ZONE)) === 7;
  const period = weekly ? 'last week' : 'since ' + dateLabel(since, now);
  const intro = referrals.length ? `${greeting} Here’s what changed for your buyers ${period}.` : `${greeting} You have no open referrals to report.`;
  const snapshot = stats([
    ['Open referrals', referrals.length],
    ['Updated ' + period, recent.length],
    ['Closing within 14 days', upcoming.length],
  ]);
  const noChanges = 'No changes ' + period;
  const monthly = cadence === 'monthly';
  const metricHeading = monthly ? 'Last month' : 'Your month so far';
  const through = monthly ? resolveReportDateRange('Last month', undefined, undefined, now).end ?? now : now;
  const month = formatInTimeZone(through, TIME_ZONE, 'MMM');
  const day = formatInTimeZone(through, TIME_ZONE, 'd');
  const monthWindow = `${month} ${day === '1' ? '1' : '1–' + day}, ${formatInTimeZone(through, TIME_ZONE, 'yyyy')}`;
  const performance = metrics && stats([
    ['New referrals', metrics.newReferrals],
    ['New contracts', metrics.newContracts],
    ['Closings', metrics.closings],
  ], true);
  const text = [
    subject, intro, snapshot.text,
    recent.length ? 'Recent activity' : '', ...recent.map(row => row.text),
    unchanged.length ? noChanges : '', ...unchanged.map(row => row.text),
    performance && `${metricHeading} · ${monthWindow}\n${performance.text}`,
    EMAIL_FOOTER_DEFAULT,
  ].filter(Boolean).join('\n\n');
  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="format-detection" content="telephone=no,email=no,address=no,date=no,url=no">
<title>${subject}</title><style>${mobile}</style>
</head><body style="margin:0;padding:0;background:${colors.background}">
${table}><tr><td class="pad" align="center" style="padding:28px 16px 34px">
  ${table} class="shell" style="max-width:620px;table-layout:fixed;background:white;border:${divider};border-radius:15px;box-shadow:0 2px 3px rgba(15,23,41,.03),0 12px 28px -18px rgba(15,23,41,.15)">
    <tr><td class="content" align="left" style="padding:0 32px;color:${colors.foreground};font-family:${EMAIL_FONT_STACK};font-size:15px;line-height:22px;overflow-wrap:anywhere">
      ${table} style="border-bottom:${divider}"><tr>
        <td style="padding:22px 0 20px;white-space:nowrap">
          <img src="${escapeHtml(brand.icon)}" width="30" height="30" alt="" style="vertical-align:middle;border:0;margin-right:11px"><img src="${escapeHtml(brand.wordmark)}" width="112" height="26" alt="Referrio" style="vertical-align:middle;border:0">
        </td>
        <td class="stamp" align="right" style="${caption};font-weight:500">${weekday}, <span style="white-space:nowrap">${date}</span></td>
      </tr></table>
      <h1 style="font-size:28px;line-height:1.2;font-weight:600;letter-spacing:-.85px;margin:24px 0 8px">${title}</h1>
      <p style="margin:0;color:${colors.foregroundMuted};line-height:23px">${escapeHtml(intro)}</p>
      <div style="background:#f4f7fb;border-radius:10px;padding:16px 0;margin:19px 0 27px">${snapshot.html}</div>
      ${recent.length ? `<h2 style="${sectionTitle}">Recent activity</h2>${recent.map(row => row.html).join('')}` : ''}
      ${unchanged.length ? `
        <h2 style="${sectionTitle};padding-top:${recent.length ? 24 : 0}px">${noChanges}</h2>
        <p style="${caption};margin:4px 0 10px">Last update shown for each buyer.</p>
        ${table} class="compact" style="table-layout:fixed">${unchanged.map(row => row.html).join('')}</table>` : ''}
      ${performance ? `
        <div style="background:#172336;color:white;padding:18px 0 20px;margin-top:15px;border-radius:10px">
          <div class="month-header" style="padding:0 20px 15px">
            ${table}><tr>
              <td><h2 style="margin:0;font-size:17px;font-weight:600;line-height:24px;color:white">${metricHeading}</h2></td>
              <td align="right" style="font-size:13px;color:#d2dbe8;white-space:nowrap">${monthWindow}</td>
            </tr></table>
          </div>
          ${performance.html}
        </div>` : ''}
      <p style="margin:0;text-align:center;color:#66758a;font-size:12px;line-height:18px;padding:20px 0 22px">${EMAIL_FOOTER_DEFAULT}</p>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
  return { subject, html, text };
}
