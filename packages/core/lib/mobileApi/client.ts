import type { SuggestedBankPayment } from '../debt/paymentSignals';
import type { CreditCardBalanceKind, OverpaymentEffect } from '../../types/debt';
import type { RoundupTransactionLine } from '../roundups/transactionRoundups';

export type { SuggestedBankPayment, OverpaymentEffect };

export interface StartOpenBankingRequest {
  userId: string;
}

export interface StartOpenBankingResponse {
  authUrl: string;
}

export interface CandidateDebt {
  id: string;
  name: string;
  balance: number;
  apr: number;
  minimumPayment: number;
  type: 'loan' | 'credit_card' | 'bnpl';
  remainingTermMonths?: number;
  providerName?: string;
  productName?: string;
  /** ISO 8601; present on saved portfolio responses when derived from the payment ledger */
  lastPaymentAt?: string;
  interestFreeUntil?: string;
  promotionalApr?: number;
  standardApr?: number;
  overpaymentAllowed?: boolean;
  overpaymentEffect?: OverpaymentEffect;
  overpaymentFeePercent?: number;
  earlyRepaymentCharge?: number;
  balanceTransferFeePercent?: number;
  minimumPaymentPercent?: number;
  balanceTransferPromoMonths?: number;
  /** Alias for {@link balanceTransferPromoMonths} when present in API responses. */
  balanceTransferDurationMonths?: number;
  /** How the card balance is mainly made up (affects 0% modelling). */
  creditCardBalanceKind?: CreditCardBalanceKind;
  /**
   * True if the user reports they are currently behind on payments on this
   * debt (one or more missed payments). When true, the UI should suppress
   * refinance/consolidation prompts, promote free debt-advice signposting,
   * and avoid any upbeat "on track" framing. This is self-declared — Settle
   * does not infer arrears from bank data.
   */
  isInArrears?: boolean;
}

/** Metadata for monthly open-banking cache (TrueLayer calls are throttled server-side). */
export interface OpenBankingSyncInfo {
  lastSyncedAt: string;
  refreshed: boolean;
  nextRefreshAfter: string;
}

export interface GetCandidatesResponse {
  /** Debts detected from cached/synced bank data that are not already in the portfolio. */
  candidates: CandidateDebt[];
  /** Outbound transactions that likely match existing portfolio debts (same snapshot). */
  suggestedPayments?: SuggestedBankPayment[];
  openBanking?: OpenBankingSyncInfo;
}

export interface GetRoundupEstimateResponse {
  estimatedMonthly: number;
}

/** Highest effective-APR debt with balance — same target as “apply roundups”. */
export interface RoundupTargetDebt {
  id: string;
  name: string;
  /** Bank or product label for display. */
  providerLabel: string | null;
  /** Effective APR % used for ordering (strategy-aligned). */
  aprPercent: number;
}

export interface GetRoundupSummaryResponse {
  hasBankTransactions: boolean;
  /** True when this user has stored open-banking tokens (bank linked). */
  openBankingConnected: boolean;
  /** Debt roundups apply toward (avalanche / highest effective APR). */
  roundupTargetDebt: RoundupTargetDebt | null;
  estimatedMonthly: number;
  currentMonthGrossRoundups: number;
  roundupBalance: number;
  totalRoundupsAppliedAllTime: number;
  totalRoundupsAppliedThisMonth: number;
  recent: RoundupTransactionLine[];
  /** One-shot when the server matched a bank payment to your apply intent (Phase 2). */
  roundupApplyCelebration?: { amount: number } | null;
  /** Phase 3 — “Did you apply?” until dismissed or confirmed. */
  roundupApplyDidYouApply?: { intentId: string; amount: number } | null;
  /** One-shot when a pending apply intent expired after 7 days. */
  roundupApplyExpiredNotice?: { amount: number } | null;
  /** Refetch portfolio after this summary (auto-apply just ran). */
  roundupApplyNeedsPortfolioRefresh?: boolean;
  /** Reserved roundup apply in progress (single intent at a time). */
  pendingRoundupApply?: {
    intentId: string;
    amount: number;
    debtId: string;
    createdAt: string;
  } | null;
}

export interface ApplyRoundupBalanceResponse {
  intentId: string;
  reservedAmount: number;
  summary: GetRoundupSummaryResponse;
}

export interface ConfirmRoundupApplyIntentResponse {
  appliedAmount: number;
  debts: CandidateDebt[];
  dashboard: PortfolioDashboardStats;
  summary: GetRoundupSummaryResponse;
}

export interface DismissRoundupApplyPromptResponse {
  summary: GetRoundupSummaryResponse;
}

export type RoundupData = {
  estimatedMonthly: number;
  enabled: boolean;
};

/** Balance-weighted average APR across debts; interest estimate uses current APR per debt. */
export interface PortfolioDashboardStats {
  totalDebtOutstanding: number;
  totalMinimumMonthly: number;
  averageAprPercent: number;
  debtCount: number;
  /**
   * Rough cumulative estimate: each recorded payment × (that debt’s current APR ÷ 12 ÷ 100).
   * Treats ledger entries as principal that would otherwise accrue ~one month of interest at that rate.
   */
  interestSavedEstimate: number;
}

export interface GetPortfolioResponse {
  debts: CandidateDebt[];
  dashboard: PortfolioDashboardStats;
}

/** Observed Open Banking behaviour — never triggered by in-app simulations alone */
export interface GetObservedProgressResponse {
  observed: boolean;
  bannerTitle: string | null;
  bannerSubtitle: string | null;
  bannerKey: string | null;
  monthsImproved: number;
  surplusDetected: number | null;
  overpaymentDetected: boolean;
}

export type MonthlyProgressInsightKind =
  | 'ahead'
  | 'surplus'
  | 'risk'
  | 'steady';

export interface MonthlyContributionsSummary {
  roundupsAppliedThisMonth: number;
  extraOverpaymentsThisMonth: number;
  /** Payments recorded as spare cash toward debt this calendar month. */
  spareCashUsedThisMonth: number;
  totalExtraPayments: number;
  estimatedInterestAvoided: number;
  averageAprPercentUsed: number;
}

/** Safe spare cash from bank window (cached server-side ~3 days). */
export interface SpareCashEstimateBlock {
  showFeature: boolean;
  safeAmount: number | null;
  rawSpareCash: number;
  confidence: 'high' | 'medium' | 'low';
  headlineMessage: string;
  caption: string;
  computedAt: string;
  nextRecomputeAfter: string;
  /**
   * Monthly figures scaled from the same Open Banking window as the spare-cash
   * estimate (income inflows vs non-debt outflows). Exposed so other surfaces
   * (e.g. Smart Refinance prefills) can show them **explicitly** — never as
   * hidden truth.
   */
  monthlyIncomeEstimate?: number;
  monthlySpendEstimate?: number;
}

export interface GetMonthlyProgressSummaryResponse {
  available: boolean;
  observedBankData: boolean;
  monthLabel: string;
  monthsDeltaVsPriorMonth: number;
  debtReductionVsPrior: number | null;
  currentTotalDebt: number;
  priorTotalDebt: number | null;
  overpaymentDetected: boolean;
  overpaymentTotalAmount: number;
  surplusDetected: number | null;
  debtPaymentsInWindow: number;
  /**
   * Number of days of observed Open Banking data that went into
   * `debtPaymentsInWindow`. Used by passive-arrears detection to avoid
   * firing before we have a stable enough sample (≥21 days) — without this
   * gate, irregular-income users would be flagged on new connections.
   */
  observedBankDataWindowDays?: number;
  estimatedInterestMonthly: number;
  insightKind: MonthlyProgressInsightKind;
  hasComparablePriorMonth: boolean;
  contributionsThisMonth: MonthlyContributionsSummary;
  /** Null when no bank data or estimate not computed. */
  spareCashEstimate: SpareCashEstimateBlock | null;
}

export interface SavePortfolioRequest {
  debts: CandidateDebt[];
}

export interface RecordDebtPaymentRequest {
  debtId: string;
  amount: number;
  paidAt?: string;
  paymentSource?: 'manual' | 'roundup' | 'spare_cash';
}

export interface DebtLedgerPayment {
  id: string;
  debtId: string;
  amount: number;
  paidAt: string;
  createdAt: string;
  paymentSource?: 'manual' | 'roundup' | 'spare_cash';
}

export interface RecordDebtPaymentResponse {
  payment: DebtLedgerPayment;
  debts: CandidateDebt[];
  dashboard: PortfolioDashboardStats;
}

export interface ListDebtPaymentsResponse {
  payments: DebtLedgerPayment[];
}

export interface UpdatePortfolioDebtRequest {
  debtId: string;
  name?: string;
  balance?: number;
  apr?: number;
  minimumPayment?: number;
  type?: 'loan' | 'credit_card' | 'bnpl';
  remainingTermMonths?: number | null;
  providerName?: string | null;
  productName?: string | null;
  interestFreeUntil?: string | null;
  promotionalApr?: number | null;
  standardApr?: number | null;
  overpaymentAllowed?: boolean | null;
  overpaymentEffect?: OverpaymentEffect | null;
  overpaymentFeePercent?: number | null;
  earlyRepaymentCharge?: number | null;
  balanceTransferFeePercent?: number | null;
  minimumPaymentPercent?: number | null;
  balanceTransferPromoMonths?: number | null;
  creditCardBalanceKind?: CreditCardBalanceKind | null;
  isInArrears?: boolean | null;
}

/**
 * Refinance checkpoint — server-persisted copy of the user's active Smart
 * Refinance "closed-loop" state. See apps/mobile refinanceCheckpointStore for
 * the local shape; this server DTO is a superset that adds createdAt.
 */
export interface RefinanceChecklistStateDto {
  confirmedFees?: boolean;
  confirmedCreditLimit?: boolean;
  confirmedAffordability?: boolean;
  transferredBalance?: boolean;
  setStandingOrder?: boolean;
}

/**
 * Refinance retrospective outcome taxonomy.
 *
 *   'better'        — real outcome beat the model.
 *   'as_expected'   — real outcome matched the model.
 *   'worse'         — real outcome was worse (suppresses future promotion
 *                     for the full retention window).
 *   'declined'      — user applied but was declined by the lender. Treated
 *                     as a lightweight suppression signal: we shouldn't
 *                     repeatedly push Smart Refinance at someone who has
 *                     just been turned down.
 *   'did_not_apply' — user chose not to apply after all (supersedes the
 *                     legacy "skipped" ambiguity). Retrospective rolls off
 *                     on the retention schedule and no suppression is
 *                     applied — they may try again later.
 *   'skipped'       — LEGACY. Kept for backward compatibility with existing
 *                     persisted records. New UI paths never write this; we
 *                     treat it as equivalent to 'did_not_apply' at read time.
 */
export type RefinanceOutcomeRatingDto =
  | 'better'
  | 'as_expected'
  | 'worse'
  | 'declined'
  | 'did_not_apply'
  | 'skipped';

export interface RefinanceOutcomeDto {
  rating: RefinanceOutcomeRatingDto;
  capturedAt: number;
}

export interface RefinanceCheckpointDto {
  debtId: string;
  transferAmount: number;
  monthlyTarget: number;
  promoEndDate: string;
  createdAt: number;
  checklist?: RefinanceChecklistStateDto;
  debtLabel?: string;
  expectedInterestSaved?: number;
  outcome?: RefinanceOutcomeDto;
}

export interface GetRefinanceCheckpointResponse {
  checkpoint: RefinanceCheckpointDto | null;
}

export interface PutRefinanceCheckpointRequest {
  checkpoint: RefinanceCheckpointDto;
}

export interface PutRefinanceCheckpointResponse {
  checkpoint: RefinanceCheckpointDto;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  /** Present when returned from /auth/me or /auth/login after verification. */
  emailVerified?: boolean;
}

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
  expiresAt: string;
}

export interface RegisterRequest {
  email: string;
  /** Omit or empty for email-first onboarding — password is chosen in-app after verification. */
  password?: string;
  displayName?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/** Registration succeeded but the user must verify email before signing in. */
export type RegisterPendingVerification = {
  pendingVerification: true;
  email: string;
};

export type RegisterResult = AuthSessionResponse | RegisterPendingVerification;

export class MobileApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'MobileApiError';
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, MobileApiError.prototype);
  }
}

function parseJsonBody(text: string): unknown {
  if (!text.trim()) return null;
  return JSON.parse(text) as unknown;
}

type FetchLikeResponse = {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
};

type FetchLike = (input: string, init?: unknown) => Promise<FetchLikeResponse>;

function getFetch(fetchImpl?: FetchLike): FetchLike {
  const f = fetchImpl ?? (globalThis as any).fetch;
  if (!f) {
    throw new Error('No fetch implementation available');
  }
  return f as FetchLike;
}

function throwNetworkFailure(baseUrl: string, err: unknown): never {
  if (err instanceof MobileApiError) throw err;
  if (!(err instanceof Error)) {
    throw new Error(String(err));
  }
  const detail = err.message;
  const d = detail.toLowerCase();
  const looksTimeout =
    err.name === 'AbortError' ||
    d.includes('timeout') ||
    d.includes('timed out') ||
    d.includes('aborted');
  const looksUnreachable =
    d === 'network request failed' ||
    d === 'failed to fetch' ||
    d.includes('network request failed');

  if (looksTimeout) {
    throw new MobileApiError(
      `The request timed out before the API finished responding. That often happens when the server is still ` +
        `talking to your SMTP provider. Try again in a moment, or check API logs for [email]. ` +
        `If this keeps happening, confirm the app points at ${baseUrl}. (${detail})`,
      0
    );
  }
  if (looksUnreachable) {
    throw new MobileApiError(
      `Cannot reach the API at ${baseUrl}. Set EXPO_PUBLIC_API_URL at build time to your deployed API ` +
        `(same origin as AUTH_EMAIL_BASE_URL / PUBLIC_API_URL). (${detail})`,
      0
    );
  }
  throw err;
}

export class MobileApiClient {
  private readonly baseUrl: string;
  private accessToken: string | null = null;

  constructor(baseUrl: string, private readonly fetchImpl?: FetchLike) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  /** Attach Bearer token to debt and open-banking requests. */
  setAccessToken(token: string | null): void {
    this.accessToken = token?.trim() ? token.trim() : null;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  private authHeaders(): Record<string, string> {
    if (!this.accessToken) return {};
    return { Authorization: `Bearer ${this.accessToken}` };
  }

  async register(body: RegisterRequest): Promise<RegisterResult> {
    const fetchFn = getFetch(this.fetchImpl);
    let res: FetchLikeResponse;
    try {
      res = await fetchFn(`${this.baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      throwNetworkFailure(this.baseUrl, e);
    }
    const text = await res.text().catch(() => '');
    let data: unknown;
    try {
      data = parseJsonBody(text);
    } catch {
      throw new MobileApiError(
        `register failed (${res.status}): invalid JSON`,
        res.status
      );
    }
    if (!res.ok) {
      const err =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error?: unknown }).error ?? 'register failed')
          : `register failed (${res.status})`;
      const code =
        data && typeof data === 'object' && typeof (data as { code?: unknown }).code === 'string'
          ? (data as { code: string }).code
          : undefined;
      throw new MobileApiError(err, res.status, code);
    }
    if (
      data &&
      typeof data === 'object' &&
      (data as { pendingVerification?: boolean }).pendingVerification === true
    ) {
      const email = String((data as { email?: unknown }).email ?? '');
      return { pendingVerification: true, email };
    }
    return data as AuthSessionResponse;
  }

  async login(body: LoginRequest): Promise<AuthSessionResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    let res: FetchLikeResponse;
    try {
      res = await fetchFn(`${this.baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      throwNetworkFailure(this.baseUrl, e);
    }
    const text = await res.text().catch(() => '');
    let data: unknown;
    try {
      data = parseJsonBody(text);
    } catch {
      throw new MobileApiError(
        `login failed (${res.status}): invalid JSON`,
        res.status
      );
    }
    if (!res.ok) {
      const err =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error?: unknown }).error ?? 'login failed')
          : `login failed (${res.status})`;
      const code =
        data && typeof data === 'object' && typeof (data as { code?: unknown }).code === 'string'
          ? (data as { code: string }).code
          : undefined;
      throw new MobileApiError(err, res.status, code);
    }
    return data as AuthSessionResponse;
  }

  /**
   * After verifying email in a browser, call from the app so the user can open
   * the "set password" screen when deep links are unavailable.
   */
  async issueSignupCompletionToken(email: string): Promise<string> {
    const fetchFn = getFetch(this.fetchImpl);
    let res: FetchLikeResponse;
    try {
      res = await fetchFn(`${this.baseUrl}/auth/issue-signup-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
    } catch (e) {
      throwNetworkFailure(this.baseUrl, e);
    }
    const text = await res.text().catch(() => '');
    let data: unknown;
    try {
      data = parseJsonBody(text);
    } catch {
      throw new MobileApiError(
        `issue-signup-token failed (${res.status}): invalid JSON`,
        res.status
      );
    }
    if (!res.ok) {
      const err =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error?: unknown }).error ?? 'request failed')
          : `issue-signup-token failed (${res.status})`;
      throw new MobileApiError(err, res.status);
    }
    const token =
      data && typeof data === 'object' && typeof (data as { signupToken?: unknown }).signupToken === 'string'
        ? (data as { signupToken: string }).signupToken
        : '';
    if (!token) {
      throw new MobileApiError('issue-signup-token: missing signupToken', res.status);
    }
    return token;
  }

  /** Finish email-first onboarding: set password and receive a session. */
  async completeSignup(body: {
    signupToken: string;
    password: string;
  }): Promise<AuthSessionResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    let res: FetchLikeResponse;
    try {
      res = await fetchFn(`${this.baseUrl}/auth/complete-signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signupToken: body.signupToken.trim(),
          password: body.password,
        }),
      });
    } catch (e) {
      throwNetworkFailure(this.baseUrl, e);
    }
    const text = await res.text().catch(() => '');
    let data: unknown;
    try {
      data = parseJsonBody(text);
    } catch {
      throw new MobileApiError(
        `complete-signup failed (${res.status}): invalid JSON`,
        res.status
      );
    }
    if (!res.ok) {
      const err =
        data && typeof data === 'object' && 'error' in data
          ? String((data as { error?: unknown }).error ?? 'complete-signup failed')
          : `complete-signup failed (${res.status})`;
      const code =
        data && typeof data === 'object' && typeof (data as { code?: unknown }).code === 'string'
          ? (data as { code: string }).code
          : undefined;
      throw new MobileApiError(err, res.status, code);
    }
    return data as AuthSessionResponse;
  }

  async resendVerificationEmail(email: string): Promise<void> {
    const fetchFn = getFetch(this.fetchImpl);
    let res: FetchLikeResponse;
    try {
      res = await fetchFn(`${this.baseUrl}/auth/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
    } catch (e) {
      throwNetworkFailure(this.baseUrl, e);
    }
    const text = await res.text().catch(() => '');
    if (!res.ok) {
      let msg = `resend failed (${res.status})`;
      let code: string | undefined;
      try {
        const j = parseJsonBody(text) as { error?: unknown; code?: unknown };
        if (typeof j?.error === 'string') msg = j.error;
        if (typeof j?.code === 'string') code = j.code;
      } catch {
        /* ignore */
      }
      throw new MobileApiError(msg, res.status, code);
    }
  }

  async forgotPassword(email: string): Promise<void> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(`${this.baseUrl}/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim() }),
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) {
      let msg = `forgot-password failed (${res.status})`;
      try {
        const j = parseJsonBody(text) as { error?: unknown };
        if (typeof j?.error === 'string') msg = j.error;
      } catch {
        /* ignore */
      }
      throw new MobileApiError(msg, res.status);
    }
  }

  async logout(): Promise<void> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(`${this.baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        ...this.authHeaders(),
      },
    });
    if (!res.ok && res.status !== 204) {
      const text = await res.text().catch(() => '');
      throw new Error(`logout failed (${res.status}): ${text || 'no body'}`);
    }
  }

  async getMe(): Promise<{ user: AuthUser }> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(`${this.baseUrl}/auth/me`, {
      method: 'GET',
      headers: { ...this.authHeaders() },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`getMe failed (${res.status}): ${text || 'no body'}`);
    }
    return (await res.json()) as { user: AuthUser };
  }

  async updateProfile(patch: {
    displayName: string | null;
  }): Promise<{ user: AuthUser }> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(`${this.baseUrl}/auth/profile`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...this.authHeaders(),
      },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `updateProfile failed (${res.status}): ${text || 'no body'}`
      );
    }
    return (await res.json()) as { user: AuthUser };
  }

  async startOpenBanking(
    req: StartOpenBankingRequest
  ): Promise<StartOpenBankingResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(`${this.baseUrl}/open-banking/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...this.authHeaders(),
      },
      body: JSON.stringify({ userId: req.userId }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `startOpenBanking failed (${res.status}): ${text || 'no body'}`
      );
    }

    const json = (await res.json()) as StartOpenBankingResponse;
    return json;
  }

  async getCandidateDebts(userId: string): Promise<GetCandidatesResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/candidates?userId=${encodeURIComponent(userId)}`,
      { headers: { ...this.authHeaders() } }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `getCandidateDebts failed (${res.status}): ${text || 'no body'}`
      );
    }

    const json = (await res.json()) as GetCandidatesResponse;
    return json;
  }

  async savePortfolio(
    userId: string,
    body: SavePortfolioRequest
  ): Promise<GetPortfolioResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(`${this.baseUrl}/debts/portfolio`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': userId,
        ...this.authHeaders(),
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `savePortfolio failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as GetPortfolioResponse;
  }

  async getRoundupEstimate(userId: string): Promise<GetRoundupEstimateResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/roundups/estimate?userId=${encodeURIComponent(userId)}`,
      { headers: { ...this.authHeaders() } }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `getRoundupEstimate failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as GetRoundupEstimateResponse;
  }

  async getRoundupSummary(
    userId: string
  ): Promise<GetRoundupSummaryResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/roundups/summary?userId=${encodeURIComponent(userId)}`,
      { headers: { ...this.authHeaders() } }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `getRoundupSummary failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as GetRoundupSummaryResponse;
  }

  async applyRoundupBalance(
    userId: string
  ): Promise<ApplyRoundupBalanceResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/roundups/apply?userId=${encodeURIComponent(userId)}`,
      {
        method: 'POST',
        headers: { ...this.authHeaders() },
      }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `applyRoundupBalance failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as ApplyRoundupBalanceResponse;
  }

  async confirmRoundupApplyIntent(
    userId: string,
    intentId: string
  ): Promise<ConfirmRoundupApplyIntentResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/roundups/apply-intent/confirm?userId=${encodeURIComponent(userId)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.authHeaders(),
        },
        body: JSON.stringify({ intentId }),
      }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `confirmRoundupApplyIntent failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as ConfirmRoundupApplyIntentResponse;
  }

  async dismissRoundupApplyPrompt(
    userId: string,
    intentId: string
  ): Promise<DismissRoundupApplyPromptResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/roundups/apply-intent/dismiss-prompt?userId=${encodeURIComponent(userId)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.authHeaders(),
        },
        body: JSON.stringify({ intentId }),
      }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `dismissRoundupApplyPrompt failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as DismissRoundupApplyPromptResponse;
  }

  async getPortfolio(userId: string): Promise<GetPortfolioResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/portfolio?userId=${encodeURIComponent(userId)}`,
      { headers: { ...this.authHeaders() } }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `getPortfolio failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as GetPortfolioResponse;
  }

  async getObservedProgress(
    userId: string
  ): Promise<GetObservedProgressResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/observed-progress?userId=${encodeURIComponent(userId)}`,
      { headers: { ...this.authHeaders() } }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `getObservedProgress failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as GetObservedProgressResponse;
  }

  async getMonthlyProgressSummary(
    userId: string
  ): Promise<GetMonthlyProgressSummaryResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/monthly-progress-summary?userId=${encodeURIComponent(userId)}`,
      { headers: { ...this.authHeaders() } }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `getMonthlyProgressSummary failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as GetMonthlyProgressSummaryResponse;
  }

  /**
   * Returns `null` when the user has no saved portfolio (HTTP 404).
   * Throws on auth errors, server errors, or network failure — same as `getPortfolio` except 404.
   */
  async getPortfolioIfExists(
    userId: string
  ): Promise<GetPortfolioResponse | null> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/portfolio?userId=${encodeURIComponent(userId)}`,
      { headers: { ...this.authHeaders() } }
    );

    if (res.status === 404) {
      return null;
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `getPortfolio failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as GetPortfolioResponse;
  }

  async recordDebtPayment(
    userId: string,
    body: RecordDebtPaymentRequest
  ): Promise<RecordDebtPaymentResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(`${this.baseUrl}/debts/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': userId,
        ...this.authHeaders(),
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `recordDebtPayment failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as RecordDebtPaymentResponse;
  }

  async commitSpareCashToPlan(
    userId: string,
    amount: number,
    monthKey?: string
  ): Promise<{ ok: boolean }> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/spare-cash/commit?userId=${encodeURIComponent(userId)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.authHeaders(),
        },
        body: JSON.stringify(
          monthKey != null ? { amount, monthKey } : { amount }
        ),
      }
    );

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `commitSpareCashToPlan failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as { ok: boolean };
  }

  async listDebtPayments(
    userId: string,
    debtId?: string
  ): Promise<ListDebtPaymentsResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const q = new URLSearchParams({ userId });
    if (debtId) q.set('debtId', debtId);
    const res = await fetchFn(`${this.baseUrl}/debts/payments?${q}`, {
      headers: { ...this.authHeaders() },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `listDebtPayments failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as ListDebtPaymentsResponse;
  }

  async updatePortfolioDebt(
    userId: string,
    body: UpdatePortfolioDebtRequest
  ): Promise<GetPortfolioResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(`${this.baseUrl}/debts/portfolio/debt`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-User-Id': userId,
        ...this.authHeaders(),
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `updatePortfolioDebt failed (${res.status}): ${text || 'no body'}`
      );
    }

    return (await res.json()) as GetPortfolioResponse;
  }

  async getRefinanceCheckpoint(
    userId: string
  ): Promise<GetRefinanceCheckpointResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/refinance-checkpoint`,
      {
        headers: { 'X-User-Id': userId, ...this.authHeaders() },
      }
    );
    if (res.status === 404) {
      return { checkpoint: null };
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `getRefinanceCheckpoint failed (${res.status}): ${text || 'no body'}`
      );
    }
    return (await res.json()) as GetRefinanceCheckpointResponse;
  }

  async putRefinanceCheckpoint(
    userId: string,
    body: PutRefinanceCheckpointRequest
  ): Promise<PutRefinanceCheckpointResponse> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/refinance-checkpoint`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-User-Id': userId,
          ...this.authHeaders(),
        },
        body: JSON.stringify(body),
      }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `putRefinanceCheckpoint failed (${res.status}): ${text || 'no body'}`
      );
    }
    return (await res.json()) as PutRefinanceCheckpointResponse;
  }

  async deleteRefinanceCheckpoint(userId: string): Promise<void> {
    const fetchFn = getFetch(this.fetchImpl);
    const res = await fetchFn(
      `${this.baseUrl}/debts/refinance-checkpoint`,
      {
        method: 'DELETE',
        headers: { 'X-User-Id': userId, ...this.authHeaders() },
      }
    );
    if (!res.ok && res.status !== 404) {
      const text = await res.text().catch(() => '');
      throw new Error(
        `deleteRefinanceCheckpoint failed (${res.status}): ${text || 'no body'}`
      );
    }
  }
}

