import { fubBuyerStage } from '@/lib/fub/buyer-stage';
import { mapDealStatusToReferralStatus } from '@/lib/server/referral-deal-status-mapper';
import { DEAL_STATUS_VALUES } from '@/constants/deals';

it.each([
  ['New Lead', 'Lead'],
  ['Paired', 'Lead'],
  ['In Communication', 'Spoke with Customer'],
  ['Active Lead', 'Showing Homes'],
  ['Showing Homes', 'Showing Homes'],
  ['Under Contract', 'Under Contract'],
  ['Closed', 'Closed'],
  ['Lost', 'Nurture'],
  ['Terminated', 'Nurture'],
])('maps a purchase in %s to %s even when the sale has closed', (buyStatus, stage) => {
  expect(fubBuyerStage({ clientType: 'Both', buyStatus, dealSide: 'sell', status: 'Closed' })).toBe(stage);
  expect(fubBuyerStage({ clientType: 'Buyer', status: buyStatus })).toBe(stage);
  expect(fubBuyerStage({ clientType: 'Seller', buyStatus, dealSide: 'buy' })).toBeNull();
});

it.each(DEAL_STATUS_VALUES)('uses the purchase milestone for %s', deal => {
  const expected = deal === 'terminated' ? 'Nurture'
    : ['closed', 'payment_sent', 'paid'].includes(deal) ? 'Closed' : 'Under Contract';
  expect(fubBuyerStage({ clientType: 'Both', buyStatus: mapDealStatusToReferralStatus(deal) })).toBe(expected);
});

it('never guesses from an ambiguous or unrecognized status', () => {
  expect(fubBuyerStage({ clientType: 'Both', status: 'Closed' })).toBeNull();
  expect(fubBuyerStage({ clientType: 'Both', status: 'Closed', buyStatus: 'Unknown' })).toBeNull();
  expect(fubBuyerStage({ dealSide: 'sell', status: 'Closed' })).toBeNull();
  expect(fubBuyerStage({ clientType: 'Buyer', dealSide: 'sell', buyStatus: 'Paired', buyContactAttempted: true })).toBe('Attempted Contact');
  expect(fubBuyerStage({ clientType: 'Buyer', buyStatus: 'In Communication', buyContactAttempted: true })).toBe('Spoke with Customer');
});

it('reserves Trash for a duplicate or invalid purchase, never a sale or stale reason', () => {
  const loss = { buyStatus: 'Lost', lostReason: 'duplicate_or_invalid' };
  expect(fubBuyerStage({ ...loss, clientType: 'Buyer' })).toBe('Trash');
  expect(fubBuyerStage({ ...loss, clientType: 'Buyer', buyLostReason: null })).toBe('Nurture');
  expect(fubBuyerStage({ ...loss, clientType: 'Both' })).toBe('Nurture');
  expect(fubBuyerStage({ ...loss, clientType: 'Both', buyLostReason: 'never_connected' })).toBe('Nurture');
  expect(fubBuyerStage({ clientType: 'Both', buyStatus: 'Lost', buyLostReason: 'duplicate_or_invalid' })).toBe('Trash');
});
