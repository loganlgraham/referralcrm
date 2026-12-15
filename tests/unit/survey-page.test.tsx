import { fireEvent, render, screen, within } from '@testing-library/react';
import SurveyPage, { metadata } from '@/app/nps/survey/page';

const originalFetch = global.fetch;
const mockFetch = jest.fn();

beforeEach(() => {
  mockFetch.mockReset();
  global.fetch = mockFetch;
});

afterEach(() => {
  global.fetch = originalFetch;
});

function expectNeutralPage() {
  expect(metadata.title).toBe('Share your feedback');
  expect(screen.getByRole('main')).not.toHaveTextContent(/referrio/i);
  expect(screen.queryByRole('img', { name: /referrio/i })).toBeNull();
}

it('keeps the whole client survey unbranded from loading to confirmation', async () => {
  mockFetch.mockResolvedValueOnce({
    json: async () => ({
      valid: true,
      type: 'survey',
      recipientRole: 'client',
      outcome: 'closed',
      agentName: 'Jane Hill',
      mcName: 'Max Chen',
    }),
  });
  render(<SurveyPage searchParams={{ token: 'demo' }} />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading your survey');
  expectNeutralPage();

  const agent = await screen.findByRole('group', { name: /Jane Hill/ });
  const mc = screen.getByRole('group', { name: /Max Chen/ });
  expectNeutralPage();
  expect(agent).toHaveAccessibleDescription(
    /0, Not at all likely.*10, Extremely likely/,
  );
  fireEvent.click(within(agent).getByRole('radio', { name: '10' }));
  fireEvent.click(
    within(mc).getByRole('radio', { name: /didn’t work closely/ }),
  );
  const comment = screen.getByRole('textbox', { name: /your experience/ });
  expect(comment).toHaveAccessibleDescription(/paperwork/);
  fireEvent.change(comment, { target: { value: 'Fewer forms would help.' } });
  mockFetch.mockResolvedValueOnce({ ok: true });
  fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));

  await screen.findByText('Your response has been recorded.');
  expectNeutralPage();
  expect(JSON.parse(mockFetch.mock.calls[1][1].body)).toEqual({
    token: 'demo',
    agentScore: 10,
    mcScore: null,
    feedback: 'Fewer forms would help.',
  });
});

it('guides someone without a link back to the invitation', () => {
  render(<SurveyPage searchParams={{}} />);
  expectNeutralPage();
  expect(screen.getByRole('status')).toHaveTextContent(
    /link in your invitation/,
  );
  expect(mockFetch).not.toHaveBeenCalled();
});

it('keeps the expired-link message unbranded', async () => {
  mockFetch.mockResolvedValueOnce({
    json: async () => ({ valid: false, error: 'Survey link has expired' }),
  });
  render(<SurveyPage searchParams={{ token: 'expired' }} />);
  await screen.findByText('Survey link has expired');
  expectNeutralPage();
});

async function openSurvey(questions: object) {
  mockFetch.mockResolvedValueOnce({
    json: async () => ({
      valid: true,
      type: 'survey',
      recipientRole: 'client',
      outcome: 'closed',
      ...questions,
    }),
  });
  render(<SurveyPage searchParams={{ token: 'survey' }} />);
  return screen.findByRole('button', { name: 'Submit feedback' });
}

async function submitSurvey() {
  mockFetch.mockResolvedValueOnce({ ok: true });
  fireEvent.click(screen.getByRole('button', { name: 'Submit feedback' }));
  await screen.findByText('Your response has been recorded.');
  return JSON.parse(mockFetch.mock.calls[1][1].body);
}

function selectAnswer(question: RegExp, answer: string | RegExp) {
  const group = screen.getByRole('group', { name: question });
  fireEvent.click(within(group).getByRole('radio', { name: answer }));
}

const bothAgents = {
  agentName: 'Taylor Park',
  agentSide: 'buy',
  otherAgentName: 'Alex Kim',
  otherAgentSide: 'sell',
};

it('lets clients rate the purchase agent, listing agent and MC separately', async () => {
  const send = await openSurvey({ ...bothAgents, mcName: 'Sam Lee' });
  expect(screen.getAllByRole('group')).toHaveLength(3);
  selectAnswer(/Taylor Park, the buyer’s agent/, '9');
  selectAnswer(/Alex Kim, the listing agent/, /didn’t work closely/);
  expect(send).toBeDisabled();
  selectAnswer(/Sam Lee, the mortgage consultant/, '7');
  expect(send).toBeEnabled();
  expect(await submitSurvey()).toEqual({
    token: 'survey',
    agentScore: 9,
    otherAgentScore: null,
    mcScore: 7,
    feedback: '',
  });
});

it('lets an MC skip either agent without recording a prior willingness or requiring a follow-up', async () => {
  const send = await openSurvey({ ...bothAgents, recipientRole: 'mc' });
  expect(screen.queryByText(/Would you like/)).toBeNull();
  selectAnswer(/recommend Taylor Park/, '0');
  selectAnswer(/work with Taylor Park/, 'No');
  selectAnswer(/recommend Alex Kim/, '10');
  expect(send).toBeDisabled();
  selectAnswer(/work with Alex Kim/, 'Absolutely');
  selectAnswer(/recommend Taylor Park/, /didn’t work closely/);
  expect(screen.queryByText(/work with Taylor Park/)).toBeNull();
  expect(send).toBeEnabled();
  expect(await submitSurvey()).toEqual({
    token: 'survey',
    agentScore: null,
    otherAgentScore: 10,
    otherWillingness: 'yes',
    feedback: '',
  });
});

it('collects a peer rating from the listing agent without requiring an MC rating or intent', async () => {
  await openSurvey({
    recipientRole: 'agent',
    agentName: 'Taylor Park',
    agentSide: 'buy',
    mcName: 'Sam Lee',
  });
  selectAnswer(/recommend Taylor Park/, '8');
  selectAnswer(/recommend Sam Lee/, '9');
  selectAnswer(/introducing one of your own buyers/, 'Possibly');
  selectAnswer(/recommend Sam Lee/, /didn’t work closely/);
  expect(screen.queryByText(/introducing one of your own buyers/)).toBeNull();
  expect(await submitSurvey()).toEqual({
    token: 'survey',
    agentScore: 8,
    mcScore: null,
    feedback: '',
  });
});

it('lets a buyer’s agent skip the peer rating while preserving the separate MC intent', async () => {
  await openSurvey({
    recipientRole: 'agent',
    otherAgentName: 'Alex Kim',
    otherAgentSide: 'sell',
    mcName: 'Sam Lee',
  });
  selectAnswer(/recommend Sam Lee/, '10');
  selectAnswer(/introducing one of your own buyers/, 'Absolutely');
  selectAnswer(/recommend Alex Kim/, /didn’t work closely/);
  expect(await submitSurvey()).toEqual({
    token: 'survey',
    otherAgentScore: null,
    mcScore: 10,
    willingness: 'yes',
    feedback: '',
  });
});

it('offers optional decision feedback for a service the client considered without rating it', async () => {
  const send = await openSurvey({
    ...bothAgents,
    otherAgentNotUsed: true,
    mcName: 'Sam Lee',
    mcNotUsed: true,
  });
  expect(screen.getAllByRole('group')).toHaveLength(1);
  const listing = screen.getByRole('textbox', {
    name: /choosing an agent for your sale.*Alex Kim/,
  });
  const lender = screen.getByRole('textbox', {
    name: /choosing a lender.*Sam Lee/,
  });
  expect(lender).toHaveAttribute('maxLength', '2000');
  expect(screen.getAllByRole('checkbox')).toHaveLength(1);
  fireEvent.click(
    screen.getByRole('checkbox', { name: /little or no contact/ }),
  );
  selectAnswer(/recommend Taylor Park/, '8');
  expect(send).toBeEnabled();
  fireEvent.change(listing, { target: { value: 'I already knew an agent.' } });
  fireEvent.change(lender, { target: { value: 'Rates mattered most.' } });
  expect(await submitSurvey()).toEqual({
    token: 'survey',
    agentScore: 8,
    otherAgentLimitedContact: true,
    otherAgentFeedback: 'I already knew an agent.',
    mcFeedback: 'Rates mattered most.',
    feedback: '',
  });
});

it('asks how the MC shaped the decision without a condition or agent contact option', async () => {
  await openSurvey({
    agentName: 'Taylor Park',
    mcName: 'Chris Lee',
    mcNotUsed: true,
  });
  expect(
    screen.getByRole('textbox', {
      name: /What mattered most to you when choosing a lender\? How did your experience with Chris Lee shape your decision\?/,
    }),
  ).toBeVisible();
  expect(screen.queryByRole('checkbox')).toBeNull();
  expect(
    screen.getByRole('group', { name: /recommend Taylor Park/ }),
  ).toBeVisible();
});

it('lets the client flag limited or no contact with a single checkbox and still rate the MC', async () => {
  const send = await openSurvey({
    agentName: 'Taylor Park',
    agentSide: 'buy',
    agentNotUsed: true,
    mcName: 'Chris Lee',
  });
  expect(
    screen.getByRole('textbox', {
      name: /choosing an agent for your purchase\? How did your experience with Taylor Park shape your decision\?/,
    }),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('checkbox', {
      name: 'I had little or no contact with this agent.',
    }),
  );
  expect(send).toBeDisabled();
  selectAnswer(/recommend Chris Lee/, '10');
  expect(await submitSurvey()).toEqual({
    token: 'survey',
    agentLimitedContact: true,
    mcScore: 10,
    feedback: '',
  });
});

it('accepts the contact checkbox alone on an agent feedback-only form and allows clearing it', async () => {
  const send = await openSurvey({
    agentName: 'Taylor Park',
    agentNotUsed: true,
  });
  const contact = screen.getByRole('checkbox');
  expect(send).toBeDisabled();
  fireEvent.click(contact);
  expect(send).toBeEnabled();
  fireEvent.click(contact);
  expect(send).toBeDisabled();
  fireEvent.click(contact);
  expect(await submitSurvey()).toEqual({
    token: 'survey',
    agentLimitedContact: true,
    feedback: '',
  });
});

it('accepts any one written response when neither the agent nor MC handled the closing', async () => {
  const send = await openSurvey({
    agentName: 'Taylor Park',
    agentNotUsed: true,
    mcName: 'Sam Lee',
    mcNotUsed: true,
  });
  expect(screen.queryAllByRole('group')).toHaveLength(0);
  expect(send).toBeDisabled();
  const comments = screen.getByRole('textbox', { name: /start to finish/ });
  fireEvent.change(comments, { target: { value: 'We moved out of state.' } });
  expect(send).toBeEnabled();
  fireEvent.change(comments, { target: { value: '' } });
  const agent = screen.getByRole('textbox', {
    name: /choosing a real estate agent.*Taylor Park/,
  });
  fireEvent.change(agent, { target: { value: '  ' } });
  expect(send).toBeDisabled();
  fireEvent.change(agent, { target: { value: 'Local expertise.' } });
  expect(await submitSurvey()).toEqual({
    token: 'survey',
    agentFeedback: 'Local expertise.',
    feedback: '',
  });
});

it('acknowledges the effort of a client whose contract fell through', async () => {
  await openSurvey({
    outcome: 'unsuccessful',
    stage: 'terminated',
    agentName: 'Taylor Park',
  });
  expect(
    screen.getByText(/We’re sorry this contract didn’t work out/),
  ).toBeVisible();
  expect(
    screen.getByText(/anything you feel comfortable sharing/),
  ).toBeVisible();
});

it('does not assume a contract existed for a lost referral', async () => {
  await openSurvey({
    outcome: 'unsuccessful',
    stage: 'lost',
    agentName: 'Taylor Park',
  });
  expect(screen.queryByText(/contract/)).toBeNull();
  expect(screen.getByText(/taking the time/)).toBeVisible();
});
