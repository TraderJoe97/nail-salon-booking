/**
 * Pricing, Deposit, Promo/Loyalty, and No-Show Refund Ledger Engine (ZAR cents).
 */

export interface PricingPolicy {
  depositType: "PERCENT" | "FLAT";
  depositValue: number; // percent (0-100) or cents if FLAT
  nonRefundableAmountCents: number;
  loyaltyVisitsRequired: number;
  loyaltyDiscountPercent: number;
}

export interface PromoInput {
  discountType: "PERCENT" | "FLAT";
  discountValue: number;
  minSpendCents: number;
}

export interface PriceBreakdown {
  subtotalCents: number;
  discountCents: number;
  discountLabel: string | null;
  totalCents: number;
  depositRequiredCents: number;
  nonRefundableCents: number;
  balanceAtSalonIfDepositCents: number;
  totalDurationMinutes: number;
}

export function formatZar(cents: number): string {
  const rands = cents / 100;
  return `R${rands.toLocaleString("en-ZA", {
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function calculateBookingPrice(params: {
  baseServicePriceCents: number;
  baseServiceDurationMinutes: number;
  addons: Array<{ priceCents: number; durationMinutes: number }>;
  policy: PricingPolicy;
  promo?: PromoInput | null;
  clientCompletedVisits?: number;
}): PriceBreakdown {
  const addonsPrice = params.addons.reduce((sum, a) => sum + a.priceCents, 0);
  const addonsDuration = params.addons.reduce((sum, a) => sum + a.durationMinutes, 0);
  const subtotalCents = params.baseServicePriceCents + addonsPrice;
  const totalDurationMinutes = params.baseServiceDurationMinutes + addonsDuration;

  let discountCents = 0;
  let discountLabel: string | null = null;

  // Check promo code discount
  if (params.promo && subtotalCents >= params.promo.minSpendCents) {
    if (params.promo.discountType === "PERCENT") {
      discountCents = Math.round((subtotalCents * params.promo.discountValue) / 100);
      discountLabel = `${params.promo.discountValue}% promo`;
    } else {
      discountCents = Math.min(subtotalCents, params.promo.discountValue);
      discountLabel = `${formatZar(discountCents)} promo`;
    }
  }

  // Check loyalty milestone (e.g. every 5th visit = after 4 completed visits)
  const completed = params.clientCompletedVisits ?? 0;
  if (
    params.policy.loyaltyVisitsRequired > 0 &&
    params.policy.loyaltyDiscountPercent > 0 &&
    (completed + 1) % params.policy.loyaltyVisitsRequired === 0
  ) {
    const loyaltyDiscount = Math.round(
      (subtotalCents * params.policy.loyaltyDiscountPercent) / 100
    );
    if (loyaltyDiscount > discountCents) {
      discountCents = loyaltyDiscount;
      discountLabel = `Loyalty reward (${params.policy.loyaltyDiscountPercent}% off visit #${completed + 1})`;
    }
  }

  const totalCents = Math.max(0, subtotalCents - discountCents);

  // Deposit calculation
  let depositRequiredCents =
    params.policy.depositType === "PERCENT"
      ? Math.round((totalCents * params.policy.depositValue) / 100)
      : params.policy.depositValue;

  depositRequiredCents = Math.min(totalCents, Math.max(0, depositRequiredCents));

  // Non-refundable portion can never exceed total booking price
  const nonRefundableCents = Math.min(
    totalCents,
    Math.max(0, params.policy.nonRefundableAmountCents)
  );

  return {
    subtotalCents,
    discountCents,
    discountLabel,
    totalCents,
    depositRequiredCents,
    nonRefundableCents,
    balanceAtSalonIfDepositCents: Math.max(0, totalCents - depositRequiredCents),
    totalDurationMinutes,
  };
}

/**
 * Calculates refund/forfeiture on cancellation or no-show.
 * - Outside cutoff (>24h): full paid amount is eligible for credit/refund.
 * - Inside cutoff (<24h) or NO_SHOW: `nonRefundableCents` is forfeited;
 *   any overpayment above `nonRefundableCents` (e.g. client paid full amount upfront)
 *   is recorded as `refundDueCents` for admin settlement.
 */
export function calculateCancellationLedger(params: {
  amountPaidCents: number;
  nonRefundableCents: number;
  isWithinCutoffOrNoShow: boolean;
}): { forfeitedCents: number; refundDueCents: number } {
  if (params.amountPaidCents <= 0) {
    return { forfeitedCents: 0, refundDueCents: 0 };
  }
  if (!params.isWithinCutoffOrNoShow) {
    return {
      forfeitedCents: 0,
      refundDueCents: params.amountPaidCents,
    };
  }
  const forfeitedCents = Math.min(params.amountPaidCents, params.nonRefundableCents);
  const refundDueCents = Math.max(0, params.amountPaidCents - forfeitedCents);
  return { forfeitedCents, refundDueCents };
}
