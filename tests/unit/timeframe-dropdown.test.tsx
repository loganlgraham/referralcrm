import { fireEvent, render, screen } from '@testing-library/react';
import { TimeframeDropdown } from '@/components/dashboard/timeframe-controls';

function setup() {
  const onCustomRangeSelect = jest.fn();
  const onPresetSelect = jest.fn();
  const dropdown = (month: string) => (
    <TimeframeDropdown
      timeframe="custom"
      rangeLabel="Selected dates"
      customRange={{ start: month + '-10', end: month + '-15' }}
      maxDate="2026-12-31"
      onPresetSelect={onPresetSelect}
      onCustomRangeSelect={onCustomRangeSelect}
    />
  );
  const view = render(dropdown('2026-11'));
  const toggle = screen.getByRole('button', { name: 'Timeframe: Selected dates' });
  fireEvent.click(toggle);
  return { toggle, onCustomRangeSelect, onPresetSelect, setMonth: (month: string) => view.rerender(dropdown(month)) };
}

it('discards unfinished dates and reopens on the saved month after dismissal', () => {
  const { toggle, onCustomRangeSelect, onPresetSelect } = setup();
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  expect(screen.getByText('October 2026')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '12' }));
  expect(screen.getByText(/Choose an end date/)).toBeVisible();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(toggle);
  expect(screen.getByText('November 2026')).toBeVisible();
  expect(screen.queryByText(/Choose an end date/)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Today' }));
  expect(onPresetSelect).toHaveBeenCalledWith('day');
  expect(onCustomRangeSelect).not.toHaveBeenCalled();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

it('starts a fresh selection when the saved range changes while open', () => {
  const { toggle, onCustomRangeSelect, setMonth } = setup();
  fireEvent.click(screen.getByRole('button', { name: '11' }));
  setMonth('2026-12');
  expect(screen.getByText('December 2026')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '20' }));
  expect(onCustomRangeSelect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '14' }));
  expect(onCustomRangeSelect).toHaveBeenCalledWith({ start: '2026-12-14', end: '2026-12-20' });
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});
