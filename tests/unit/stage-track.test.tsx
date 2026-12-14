import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { StageTrack } from '@/components/referrals/stage-track';

function renderTrack(disabled = false) {
  const onSelect = jest.fn();
  render(
    <StageTrack
      options={['New Lead', 'Paired']}
      currentStatus="New Lead"
      getLabel={(step) => step}
      isOutcome={() => false}
      disabled={disabled}
      onSelect={onSelect}
      compact
    />
  );
  const next = screen.getByRole('button', { name: 'Move to Paired' });
  function pointer(event: Event, pointerType: 'mouse' | 'touch') {
    // jsdom does not populate pointerType on synthetic pointer events.
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    fireEvent(next, event);
  }
  function tap() {
    pointer(createEvent.pointerDown(next), 'touch');
    fireEvent.click(next);
  }
  return { next, onSelect, pointer, tap };
}

it('previews a stage on the first tap and selects it only on the second tap', () => {
  const { onSelect, tap } = renderTrack();
  tap();
  expect(screen.getByText(/tap again to move here/)).toBeVisible();
  expect(onSelect).not.toHaveBeenCalled();
  tap();
  expect(onSelect).toHaveBeenCalledWith('Paired');
  expect(screen.queryByText(/tap again to move here/)).not.toBeInTheDocument();
});

it('shows a mouse hint after touch input and selects the stage on one click', () => {
  const { next, onSelect, pointer, tap } = renderTrack();
  tap();
  pointer(createEvent.pointerOver(next), 'mouse');
  expect(screen.getByText(/click to move here/)).toBeVisible();
  pointer(createEvent.pointerDown(next), 'mouse');
  fireEvent.click(next);
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith('Paired');
});

it('does not suggest or commit a move when disabled', () => {
  const { tap, onSelect } = renderTrack(true);
  tap();
  tap();
  expect(screen.queryByText(/move here/)).not.toBeInTheDocument();
  expect(onSelect).not.toHaveBeenCalled();
});
