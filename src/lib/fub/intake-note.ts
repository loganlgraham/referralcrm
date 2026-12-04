const sendGridOpenUrl = /^https?:\/\/(?:[a-z0-9-]+\.)*sendgrid\.net\/wf\/open(?:[?#]|$)/i;

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  };
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (!name.startsWith('#')) return named[name.toLowerCase()] ?? entity;
    const code = name[1].toLowerCase() === 'x'
      ? Number.parseInt(name.slice(2), 16)
      : Number.parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      ? String.fromCodePoint(code)
      : entity;
  });
}

function attribute(tag: string, name: string): string {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag);
  return decodeEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? '');
}

function stripForwardedHeaders(body: string): string {
  const lines = body.split('\n');
  const result: string[] = [];
  const header = /^(From|To|Cc|Bcc|Sent|Date|Subject|Reply-To):\s*/i;
  for (let index = 0; index < lines.length; index += 1) {
    if (!header.test(lines[index].trim())) {
      result.push(lines[index]);
      continue;
    }
    let end = index;
    const names = new Set<string>();
    while (end < lines.length) {
      const match = header.exec(lines[end].trim());
      if (match) names.add(match[1].toLowerCase());
      // Email clients may fold long recipient lists onto another line.
      else if (!/^\s+\S/.test(lines[end]) || !lines[end].includes('@')) break;
      end += 1;
    }
    const isHeaderBlock = names.has('from') && names.size >= 3
      && (names.has('to') || names.has('subject'));
    if (isHeaderBlock) {
      if (/^\s*(?:-+\s*(?:forwarded message|original message)\s*-+|begin forwarded message:)\s*$/i.test(result.at(-1) ?? '')) {
        result.pop();
      }
      index = end - 1;
    } else {
      result.push(lines[index]);
    }
  }
  return result.join('\n');
}

/** Plain-text intake content for FUB, without transport headers or open pixels. */
export function cleanFubIntakeBody(value: string): string {
  const body = decodeEntities(value)
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<(script|style|head)(?=[\s/>])[^>]*>[^]*?<\/\1\s*>/gi, '')
    .replace(/<img(?=[\s/>])[^>]*>/gi, (tag) => sendGridOpenUrl.test(attribute(tag, 'src')) ? '' : attribute(tag, 'alt'))
    .replace(/<a(?=[\s/>])([^>]*)>([^]*?)<\/a\s*>/gi, (_match, attrs: string, label: string) => {
      const href = attribute(attrs, 'href');
      if (sendGridOpenUrl.test(href)) return '';
      const text = label.replace(/<\/?[a-z][a-z0-9-]*(?=[\s/>])[^>]*>/gi, '').trim();
      return /^https?:\/\//i.test(href) && href !== text ? `${text}${text ? ' ' : ''}(${href})` : text;
    })
    .replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h[1-6]|table|ul|ol)>/gi, '\n')
    .replace(/<\/(?:td|th)>/gi, ' ')
    .replace(/<\/?(?:html|body|p|div|span|table|thead|tbody|tfoot|tr|td|th|ul|ol|li|h[1-6]|b|strong|i|em|u|font|blockquote|pre|hr)(?=[\s/>])[^>]*>/gi, '')
    .replace(/\[https?:\/\/(?:[a-z0-9-]+\.)*sendgrid\.net\/wf\/open(?:\?[^\]]*)?\]/gi, '')
    .replace(/https?:\/\/(?:[a-z0-9-]+\.)*sendgrid\.net\/wf\/open(?=[?#\s<>"'\]]|$)(?:[?#][^\s<>"'\]]*)?/gi, '');

  return stripForwardedHeaders(body)
    .split('\n')
    .map((line) => line.replace(/[\t\u00a0 ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
