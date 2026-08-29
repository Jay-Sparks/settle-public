export type DebtType = 'loan' | 'credit_card' | 'bnpl';

/**
 * What the card balance mainly consists of — affects how we treat promotional / 0% windows.
 * Default modelling uses `unknown` (blended assumption).
 */
export type CreditCardBalanceKind =
  | 'balance_transfer'
  | 'spending'
  | 'cash_transfer'
  | 'unknown';

/** How extra payments affect a loan/BNPL in our simplified model (ignored for credit cards). */
export type OverpaymentEffect = 'reduce_term' | 'reduce_payment' | 'mixed';

export interface Debt {
  id: string;
  name: string;
  balance: number;
  apr: number;
  minimumPayment: number;
  type: DebtType;
  remainingTermMonths?: number;
  /** ISO date — while today is before this, use promotionalApr / 0% logic in the engine */
  interestFreeUntil?: string;
  /** APR during promotional period (often 0) */
  promotionalApr?: number;
  /** APR after promotional period ends */
  standardApr?: number;
  /** When false, strategy engine does not allocate extra payments here */
  overpaymentAllowed?: boolean;
  /**
   * Loan/BNPL only: how overpayments apply. Default `reduce_term`.
   * Credit cards always behave like full principal reduction.
   */
  overpaymentEffect?: OverpaymentEffect;
  /** Portion of overpayment lost to lender fees (e.g. 2 = 2%) */
  overpaymentFeePercent?: number;
  /** Simplified: noted in copy only; not applied month-by-month in the MVP engine */
  earlyRepaymentCharge?: number;
  /**
   * Credit card: fee % applied when the model simulates a balance transfer after an unsustainable revert.
   * Default 4.99 in the engine if omitted.
   */
  balanceTransferFeePercent?: number;
  /**
   * Credit card: minimum payment as % of balance after a simulated balance transfer.
   * Default 1 in the engine if omitted.
   */
  minimumPaymentPercent?: number;
  /** Months of 0% after a simulated transfer (default 18). */
  balanceTransferPromoMonths?: number;
  /**
   * Same meaning as {@link balanceTransferPromoMonths}; prefer this in new code.
   * If both are set, this wins. Persisted as `balanceTransferPromoMonths` in the API.
   */
  balanceTransferDurationMonths?: number;
  /**
   * Credit card only: whether the balance is mainly from a transfer, spending, etc.
   * Omitted or `unknown` uses a blended interest assumption during promos.
   */
  creditCardBalanceKind?: CreditCardBalanceKind;
  /**
   * Self-declared: user reports being behind on payments on this debt.
   * Engine ignores this; the mobile app uses it to switch into an
   * arrears-aware UX that suppresses refinance/consolidation prompts and
   * promotes free debt-advice signposting.
   */
  isInArrears?: boolean;
}

export type DebtStrategy = 'avalanche' | 'snowball';

export interface DebtPortfolio {
  debts: Debt[];
  extraMonthlyPayment: number;
  strategy: DebtStrategy;
}
