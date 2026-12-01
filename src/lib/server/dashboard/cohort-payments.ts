type ReferralReference = { _id?: { toString(): string } | null };
type PaymentWithReferral = { referral?: ReferralReference | null };

/**
 * A referral cohort owns all of its deals, even when the closing agent belongs
 * to a different channel. Eligibility and date windows are applied by callers.
 * Preserve separate deals; this helper only selects the denominator's cohort.
 */
export function selectReferralCohortPayments<Payment extends PaymentWithReferral>(
  payments: readonly Payment[],
  referrals: readonly ReferralReference[]
): Payment[] {
  const referralIds = new Set(referrals.flatMap((referral) => referral._id ? [referral._id.toString()] : []));
  return payments.filter((payment) => {
    const referralId = payment.referral?._id;
    return referralId != null && referralIds.has(referralId.toString());
  });
}
