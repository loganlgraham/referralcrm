import { extractFubMcTag, extractLegacyFubMcTag } from '@/lib/fub/mc-tag';

describe('saved email intake MC tag', () => {
  it('preserves the original token from either importer header', () => {
    expect(extractLegacyFubMcTag('MC: Chris Leo (source: ChristopherL)\r\n\r\nNotes')).toBe('ChristopherL');
    expect(extractLegacyFubMcTag('MC: JasonCr\n\nCall after five')).toBe('JasonCr');
  });

  it.each([
    undefined, 'Source: JasonR', 'MC: Jason Roe', 'MC: Jason Roe (detected in email body)',
    'MC: Jason Roe (source: JasonR, ChrisL)', 'Notes\nMC: JasonR', 'MC: JasonR and ChrisL',
  ])('does not infer a token from %p', notes => {
    expect(extractLegacyFubMcTag(notes)).toBeNull();
  });
});

describe('original intake MC acronym tag', () => {
  it.each(['JasonR', 'KarimL', 'ChristopherL', 'JasonCr', 'NebiyuA'])('preserves %s exactly instead of applying consultant aliases', (token) => {
    expect(extractFubMcTag({ source: `  ${token}  ` })).toBe(token);
    expect(extractFubMcTag({ Source: token })).toBe(token);
  });

  it('normalizes field labels while leaving the original token unchanged', () => {
    expect(extractFubMcTag({ ' M.C.: ': 'JasonCr', Source: 'KarimL' })).toBe('JasonCr');
    expect(extractFubMcTag({ ' SOURCE: ': 'NebiyuA' })).toBe('NebiyuA');
  });

  it('uses an explicit nonempty MC value before Source regardless of field order', () => {
    expect(extractFubMcTag({ Source: 'JasonR', MC: 'KarimL' })).toBe('KarimL');
    expect(extractFubMcTag({ mc: 'KarimL', source: 'JasonR' })).toBe('KarimL');
    expect(extractFubMcTag({ mc: '  ', source: 'JasonR' })).toBe('JasonR');
  });

  it('does not replace an invalid explicit MC value with a possibly unrelated Source', () => {
    expect(extractFubMcTag({ mc: 'Jason Roe', source: 'KarimL' })).toBeNull();
  });

  it('never uses marketing attribution fields for the MC tag', () => {
    expect(extractFubMcTag({ Source: 'JasonR', 'So: (Source)': 'Google Search' })).toBe('JasonR');
    for (const label of ['sosource', 'So: (Source)', 'referralsource', 'leadsource', 'referrioSource']) {
      expect(extractFubMcTag({ [label]: 'KarimL' })).toBeNull();
    }
  });

  it.each(['MC', 'Lender', 'Jason Roe', 'Google Search', 'GoogleSearch', 'jasonr', 'JASONR', 'JasonR, KarimL', 'JasonR\nNotes: Call', 'JasonR123'])('rejects non-acronym value %s', (source) => {
    expect(extractFubMcTag({ source })).toBeNull();
  });

  it('rejects conflicting duplicate normalized labels and accepts exact duplicates', () => {
    expect(extractFubMcTag({ Source: 'JasonR', source: 'KarimL' })).toBeNull();
    expect(extractFubMcTag({ MC: 'JasonR', 'M.C.': 'KarimL', source: 'JasonR' })).toBeNull();
    expect(extractFubMcTag({ Source: ' JasonR ', source: 'JasonR' })).toBe('JasonR');
    expect(extractFubMcTag({ Source: 'JasonR', source: ' ' })).toBe('JasonR');
  });

  it('requires an acronym with a first name of 2 to 40 letters and a one or two letter suffix', () => {
    expect(extractFubMcTag({ source: 'AlR' })).toBe('AlR');
    expect(extractFubMcTag({ source: 'AR' })).toBeNull();
    expect(extractFubMcTag({ source: `A${'l'.repeat(39)}R` })).toBe(`A${'l'.repeat(39)}R`);
    expect(extractFubMcTag({ source: `A${'l'.repeat(40)}R` })).toBeNull();
  });

  it('returns no tag when the original intake has no usable MC field', () => {
    expect(extractFubMcTag({})).toBeNull();
    expect(extractFubMcTag({ source: ' ', mc: '' })).toBeNull();
  });
});
