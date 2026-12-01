import { moveReportSection } from '@/lib/report-section-order';

describe('report section order', () => {
  const sections = ['closeRate', 'contracts', 'overduePayments', 'upcomingClosings'];

  it('moves sections both directions without losing their identity or changing the source list', () => {
    expect(moveReportSection(sections, 'upcomingClosings', 0)).toEqual(['upcomingClosings', 'closeRate', 'contracts', 'overduePayments']);
    expect(moveReportSection(sections, 'closeRate', 2)).toEqual(['contracts', 'overduePayments', 'closeRate', 'upcomingClosings']);
    expect(sections).toEqual(['closeRate', 'contracts', 'overduePayments', 'upcomingClosings']);
  });

  it('keeps valid order at list edges and ignores sections that are no longer included', () => {
    expect(moveReportSection(sections, 'contracts', -20)).toEqual(['contracts', 'closeRate', 'overduePayments', 'upcomingClosings']);
    expect(moveReportSection(sections, 'contracts', 20)).toEqual(['closeRate', 'overduePayments', 'upcomingClosings', 'contracts']);
    expect(moveReportSection(sections, 'missing', 0)).toEqual(sections);
    expect(moveReportSection([], 'closeRate', 0)).toEqual([]);
  });
});
