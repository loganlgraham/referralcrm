import { cleanFubIntakeBody } from '@/lib/fub/intake-note';

describe('FUB intake email body cleanup', () => {
  const pixel = 'https://u13972016.ct.sendgrid.net/wf/open?upn=u001.abc-2Fdef-3D';

  it('removes bracketed and plain open trackers and tidies spacing', () => {
    expect(cleanFubIntakeBody(` First Name: Taylor\r\nLast Name: Client \r\n\r\n\r\n [${pixel}] \r\n\r\n${pixel}\r\n`))
      .toBe('First Name: Taylor\nLast Name: Client');
  });

  it('converts embedded HTML breaks and entities while retaining body labels and useful links', () => {
    expect(cleanFubIntakeBody(`First Name:&nbsp;Taylor<br>Notes: Tom &amp; Jo &mdash; looking &#x26; ready</p><div>Source: JasonR</div><a href="https://example.com/listing?id=1&amp;view=2">Listing</a><img src="${pixel}" width="1" height="1">`))
      .toBe('First Name: Taylor\nNotes: Tom & Jo — looking & ready\nSource: JasonR\nListing (https://example.com/listing?id=1&view=2)');
  });

  it('removes tracking anchors and email styling but preserves visible image descriptions', () => {
    expect(cleanFubIntakeBody(`<html><head><style>div { color: red; }</style></head><body><p>Phone: 303-555-0100</p><a href="${pixel}">[${pixel}]</a><img alt="Property exterior" src="https://example.com/photo.jpg"></body></html>`))
      .toBe('Phone: 303-555-0100\nProperty exterior');
  });

  it('removes forwarded header blocks, including wrapped recipients, without removing body labels', () => {
    expect(cleanFubIntakeBody('---------- Forwarded message ---------\nFrom: intake@example.test\nTo: import@example.test\nCc: first@example.test,\n  second@example.test\nDate: Friday\nSubject: Add Contact\n\nFirst Name: Taylor\nSource: JasonR\nNotes: Call Friday'))
      .toBe('First Name: Taylor\nSource: JasonR\nNotes: Call Friday');
  });

  it('preserves isolated header-like business labels, email addresses, and non-pixel SendGrid links', () => {
    const body = 'Notes: Traveling\nFrom: Denver\nTo: Aurora\nContact: Taylor <taylor@example.test>\nhttps://u13972016.ct.sendgrid.net/ls/click?upn=listing';
    expect(cleanFubIntakeBody(body)).toBe(body);
  });

  it('keeps at most one blank line between body paragraphs', () => {
    expect(cleanFubIntakeBody('Notes: Ready to buy\n \n\n\nPreferred area: Denver\n\nNext step: Call'))
      .toBe('Notes: Ready to buy\n\nPreferred area: Denver\n\nNext step: Call');
  });

  it.each(['p', 'em', 'li', 'img', 'a', 'head', 'script', 'style'])('preserves plain and encoded angle-bracket addresses with the %s local part', (localPart) => {
    const address = `${localPart}@example.test`;
    expect(cleanFubIntakeBody(`Contact: Pat <${address}>\nBackup: Pat &lt;${address}&gt;`))
      .toBe(`Contact: Pat <${address}>\nBackup: Pat <${address}>`);
    expect(cleanFubIntakeBody(`<a href="mailto:${address}"><strong>Pat</strong> &lt;${address}&gt;</a>`))
      .toBe(`Pat <${address}>`);
  });
});
