import { fireEvent, render, screen, within } from '@testing-library/react';
import { AgentRecommendationPanel } from '@/components/referrals/agent-recommendation-panel';
import { RoutingComparison, RoutingPreview } from '@/components/referrals/routing-preview';
import { emptyRecommendationResponse } from '@/lib/recommendations/agent-recommendation-response';
import { AHA_ROUTING_VERSION } from '@/lib/routing-preview/scoring';

const originalFetch = global.fetch;
const requests: { testNote?: string; testZip?: string }[] = [];

beforeEach(() => {
  requests.length = 0;
  global.fetch = jest.fn(async (_url, init) => {
    const body = JSON.parse(String(init?.body));
    requests.push(body);
    const zips = body.testZip ? [body.testZip] : ['80013', '80014'];
    const noteMatch = body.testNote
      ? { points: 4, topics: ['Condo'], dealTopics: ['Condo'] }
      : { points: 0, topics: [], dealTopics: [] };
    const geography = {
      reason: '2 buyer closings in ' + zips[0], points: 12,
      sources: '1 from Referrio · 1 from screenshots · 1 duplicate excluded · Latest Nov 2026',
    };
    return {
      ok: true,
      json: async () => ({
        needs: { side: 'buy', cities: ['Aurora'], zips, price: 450000, loan: 'FHA', noteTopics: [], noteCities: [] },
        candidates: [{
          id: 'a', name: 'Avery Example', score: 50, bonus: 12 + noteMatch.points, hasProfile: false, noteMatch,
          baseScore: 37.5, breakdown: { overall: 15, mc: 7.5, contract: 7.5, workload: 7.5 },
          previewScore: 49.5 + noteMatch.points, geography, matches: [], context: ['1 comparable transaction'], checks: [], travel: [],
        }],
        poolSize: 1, originalId: 'a', suggestedId: 'a', imported: 'Looking in Aurora', originalEmail: true,
      }),
    } as Response;
  });
});

afterEach(() => { global.fetch = originalFetch; });

function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

it('compares previous v1 and active model scores without saving edits to the referral', async () => {
  render(<RoutingPreview referralId="r1" />);
  click('Compare AHA routing');
  await screen.findByText('Search ZIPs · 80013, 80014');
  expect(screen.getByRole('dialog')).toHaveTextContent(/previous v1 model.*active 100-point model. Test edits are never saved/);
  expect(screen.getByText('2 buyer closings in 80013')).toBeVisible();
  expect(screen.getByText(/1 from Referrio · 1 from screenshots · 1 duplicate excluded/)).toBeVisible();
  expect(screen.getByText('Previous v1 score 50.0')).toBeVisible();
  expect(screen.getByText('49.5').parentElement).toHaveTextContent(/Active model score\s*49.5 \/ 100/);
  const candidate = within(screen.getByText('Both models').closest('section')!);
  expect(candidate.getByText('Geography').parentElement).toHaveTextContent('12 / 15');
  expect(candidate.getByText('MC note match').parentElement).toHaveTextContent('0 / 10');
  expect(screen.getByText('Performance & workload').parentElement).toHaveTextContent('37.5 / 75');
  fireEvent.click(screen.getByText('Performance & workload'));
  expect(candidate.getByText('Overall close rate').parentElement).toHaveTextContent('15.0 / 30');
  for (const label of ['Close rate with this MC', 'Under contract conversion', 'Workload']) {
    expect(candidate.getByText(label).parentElement).toHaveTextContent('7.5 / 15');
  }
  expect(screen.getByText('Related deals · no extra points')).toBeVisible();
  expect(screen.queryByLabelText('Try a ZIP')).toBeNull();
  expect(requests).toEqual([{}]);
});

it('applies only valid ZIPs in the lab and preserves the note source when refreshing or clearing', async () => {
  render(<RoutingComparison referralId="r1" allowTestZip />);
  const field = await screen.findByLabelText('Try a ZIP');
  fireEvent.change(field, { target: { value: '801a' } });
  expect(screen.getByRole('button', { name: 'Apply ZIP' })).toBeDisabled();
  expect(requests).toEqual([{}]);
  fireEvent.change(field, { target: { value: '80214' } });
  click('Apply ZIP');
  await screen.findByText('2 buyer closings in 80214');
  expect(screen.getByText('Test ZIP · 80214')).toBeVisible();
  expect(requests.at(-1)).toEqual({ testZip: '80214' });
  click('Without note');
  await screen.findByText('Same suggested agent');
  expect(requests.at(-1)).toEqual({ testZip: '80214', testNote: '' });
  click('Try a note');
  fireEvent.change(await screen.findByLabelText('Test MC note'), { target: { value: 'Wants a condo' } });
  await screen.findByText('Choose Compare agents to test this note.');
  click('Compare agents');
  await screen.findByText('Same suggested agent');
  const candidate = within(screen.getByText('Both models').closest('section')!);
  expect(candidate.getByText('MC note match').parentElement).toHaveTextContent('4 / 10');
  expect(candidate.getByText('Geography').parentElement).toHaveTextContent('12 / 15');
  expect(screen.getByText('53.5').parentElement).toHaveTextContent(/Active model score\s*53.5 \/ 100/);
  expect(screen.getByText('Previous v1 score 50.0')).toBeVisible();
  click('Refresh');
  await screen.findByText('Same suggested agent');
  expect(requests.at(-1)).toEqual({ testZip: '80214', testNote: 'Wants a condo' });
  click('Clear');
  await screen.findByText('2 buyer closings in 80013');
  expect(requests.at(-1)).toEqual({ testNote: 'Wants a condo' });
});

function showSuggestion(state: 'no_candidates' | 'ready') {
  const body = {
    ...emptyRecommendationResponse(state, AHA_ROUTING_VERSION),
    recommendations: state === 'ready' ? [{
      agentId: 'id1', name: 'Avery Example', score: 62.5, reasons: ['2 buyer closings in 80013'],
      evidenceStrength: 'Moderate', unknownLossReasons: 0,
    }] : [],
  };
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => body } as Response));
  render(<AgentRecommendationPanel referralId="r1" mcId="mc" zips={['80013']} canPersistAssignment />);
}

it('shows the active AHA model in the suggestion panel even without legacy baselines', async () => {
  showSuggestion('ready');
  expect(await screen.findByRole('button', { name: 'Use Avery Example' })).toBeEnabled();
  fireEvent.click(screen.getByText('Why this suggestion'));
  expect(screen.getByText('2 buyer closings in 80013')).toBeVisible();
  fireEvent.click(screen.getByText('How this was calculated'));
  expect(screen.getByText('62.5').parentElement).toHaveTextContent('62.5 / 100');
  expect(screen.getByText(/5 finished Referrio referrals/)).toHaveTextContent(/verified Follow Up Boss.*60%/);
  for (const [name, points] of [
    ['Overall close rate', '30'], ['Close rate with this MC', '15'], ['Under contract conversion', '15'],
    ['Workload', '15'], ['Geography', '15'], ['MC note match', '10'],
  ]) {
    expect(screen.getByText(name).parentElement).toHaveTextContent(points);
  }
  expect(screen.getByText(/Each need counts once, up to 10 points/)).toBeVisible();
  expect(screen.getByText(/Equal scores keep the previous v1 routing order/)).toBeVisible();
  expect(screen.queryByText(/financed with AFC|ZIP success is neutral/)).toBeNull();
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

it('explains when an AHA email needs manual assignment', async () => {
  showSuggestion('no_candidates');
  expect(await screen.findByText(/verified Follow Up Boss link.*Choose an agent manually/)).toBeVisible();
  expect(screen.queryByText(/Out-of-state agents need/)).toBeNull();
});
