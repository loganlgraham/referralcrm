import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { MortgageCalculator } from '@/components/mortgage/mortgage-calculator';
import {
  clearStoredCalculatorState,
  loadAffordabilityState,
  loadCalculatorState,
  saveAffordabilityState,
  saveCalculatorState,
} from '@/components/mortgage/calculator-state';

beforeEach(() => {
  jest.useFakeTimers();
  saveCalculatorState({
    inputs: { purchasePrice: 345000, loanType: 'fha' },
    scenarios: [{ id: 'saved', name: 'Saved purchase', inputs: { purchasePrice: 390000 } }],
  });
  saveAffordabilityState({ incomeValue: 7200, backEndCapPercent: 39 });
});

afterEach(() => {
  clearStoredCalculatorState();
  window.history.replaceState({}, '', '/');
  jest.useRealTimers();
});

it('hydrates server defaults with saved loan terms, borrower limits and scenarios', () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.innerHTML = renderToString(<MortgageCalculator />);
  expect(screen.getByLabelText(/Purchase price/)).toHaveValue('500,000');
  render(<MortgageCalculator />, { container, hydrate: true });
  expect(screen.getByLabelText(/Purchase price/)).toHaveValue('345,000');
  expect(screen.getByRole('combobox', { name: /Loan program/ })).toHaveValue('fha');
  fireEvent.click(screen.getByRole('tab', { name: 'Affordability' }));
  expect(screen.getByLabelText(/Gross income/)).toHaveValue('7,200');
  expect(screen.getByLabelText(/Total debt cap/)).toHaveValue('39');
  fireEvent.click(screen.getByRole('tab', { name: /Scenarios/ }));
  expect(screen.getByText('Saved purchase')).toBeVisible();
  act(() => jest.advanceTimersByTime(400));
  expect(loadCalculatorState().inputs.purchasePrice).toBe(345000);
  expect(loadAffordabilityState()?.backEndCapPercent).toBe(39);
});

it('prefers the share link, preserves edits across tabs and resets both panels', () => {
  window.history.replaceState({}, '', '/?tab=affordability&type=va&price=450000&income=9100&beCap=45');
  render(<MortgageCalculator />);
  expect(screen.getByRole('tab', { name: 'Affordability' })).toHaveAttribute('aria-selected', 'true');
  const income = screen.getByLabelText(/Gross income/);
  expect(income).toHaveValue('9,100');
  expect(screen.getByLabelText(/Total debt cap/)).toHaveValue('45');
  fireEvent.change(income, { target: { value: '10500.' } });
  expect(income).toHaveValue('10500.');
  fireEvent.blur(income);
  expect(income).toHaveValue('10,500');
  fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }));
  expect(screen.getByLabelText(/Purchase price/)).toHaveValue('450,000');
  expect(screen.getByRole('combobox', { name: /Loan program/ })).toHaveValue('va');
  fireEvent.click(screen.getByRole('tab', { name: 'Affordability' }));
  expect(screen.getByLabelText(/Gross income/)).toHaveValue('10,500');
  act(() => jest.advanceTimersByTime(400));
  expect(loadAffordabilityState()?.incomeValue).toBe(10500);

  fireEvent.click(screen.getByRole('button', { name: 'Reset everything to defaults' }));
  expect(window.location.search).toBe('');
  expect(screen.getByLabelText(/Purchase price/)).toHaveValue('500,000');
  expect(loadCalculatorState().scenarios).toEqual([]);
  fireEvent.click(screen.getByRole('tab', { name: 'Affordability' }));
  expect(screen.getByLabelText(/Gross income/)).toHaveValue('8,000');
});
