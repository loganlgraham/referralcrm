/** Builds an Outlook web compose link, including CC through its mailto handler. */
export function buildOutlookComposeUrl(
  to: string,
  options?: { cc?: string; subject?: string }
): string {
  const headers: string[] = [];
  if (options?.cc?.trim()) headers.push(`cc=${encodeURIComponent(options.cc.trim())}`);
  if (options?.subject) headers.push(`subject=${encodeURIComponent(options.subject)}`);

  const mailtoUri = `mailto:${encodeURIComponent(to.trim())}${headers.length ? `?${headers.join('&')}` : ''}`;
  return `https://outlook.office.com/mail/deeplink/compose?mailtouri=${encodeURIComponent(mailtoUri)}`;
}
