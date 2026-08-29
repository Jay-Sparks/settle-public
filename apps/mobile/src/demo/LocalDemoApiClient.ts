import {
  type CandidateDebt,
  type GetMonthlyProgressSummaryResponse,
  type GetObservedProgressResponse,
  type GetPortfolioResponse,
  type GetRoundupSummaryResponse,
  type PortfolioDashboardStats,
  type UpdatePortfolioDebtRequest,
} from '@debtwise/core';
import { deriveLocalDashboard } from '../utils/deriveLocalDashboard';

type PortfolioListener = (
  debts: CandidateDebt[],
  dashboard: PortfolioDashboardStats
) => void;

/**
 * API-shaped, in-memory adapter for the public demo. Every network-capable
 * method used by the retained product screens is overridden locally.
 */
export class LocalDemoApiClient {
  private debts: CandidateDebt[];

  constructor(initialDebts: CandidateDebt[], private readonly onChange: PortfolioListener) {
    this.debts = clone(initialDebts);
  }

  replaceDebts(debts: CandidateDebt[]): void {
    this.debts = clone(debts);
  }

  private result(): GetPortfolioResponse {
    return { debts: clone(this.debts), dashboard: deriveLocalDashboard(this.debts) };
  }

  private publish(): GetPortfolioResponse {
    const result = this.result();
    this.onChange(result.debts, result.dashboard);
    return result;
  }

  async getPortfolioIfExists(): Promise<GetPortfolioResponse> {
    return this.result();
  }

  async getPortfolio(): Promise<GetPortfolioResponse> {
    return this.result();
  }

  async savePortfolio(
    _userId: string,
    body: { debts: CandidateDebt[] }
  ): Promise<GetPortfolioResponse> {
    this.debts = clone(body.debts);
    return this.publish();
  }

  async updatePortfolioDebt(
    _userId: string,
    patch: UpdatePortfolioDebtRequest
  ): Promise<GetPortfolioResponse> {
    this.debts = this.debts.map((debt) =>
      debt.id === patch.debtId ? applyPatch(debt, patch) : debt
    );
    return this.publish();
  }

  async commitSpareCashToPlan(): Promise<{ ok: boolean }> {
    return { ok: true };
  }

  async getRoundupSummary(): Promise<GetRoundupSummaryResponse> {
    return {
      hasBankTransactions: false,
      openBankingConnected: false,
      roundupTargetDebt: null,
      estimatedMonthly: 15,
      currentMonthGrossRoundups: 0,
      roundupBalance: 0,
      totalRoundupsAppliedAllTime: 0,
      totalRoundupsAppliedThisMonth: 0,
      recent: [],
    };
  }

  async getObservedProgress(): Promise<GetObservedProgressResponse> {
    return {
      observed: false,
      bannerTitle: null,
      bannerSubtitle: null,
      bannerKey: null,
      monthsImproved: 0,
      surplusDetected: null,
      overpaymentDetected: false,
    };
  }

  async getMonthlyProgressSummary(): Promise<GetMonthlyProgressSummaryResponse> {
    return {
      available: false,
      observedBankData: false,
      monthLabel: '',
      monthsDeltaVsPriorMonth: 0,
      debtReductionVsPrior: null,
      currentTotalDebt: this.debts.reduce((sum, d) => sum + d.balance, 0),
      priorTotalDebt: null,
      overpaymentDetected: false,
      overpaymentTotalAmount: 0,
      surplusDetected: null,
      debtPaymentsInWindow: 0,
      estimatedInterestMonthly: 0,
      insightKind: 'steady',
      hasComparablePriorMonth: false,
      contributionsThisMonth: {
        roundupsAppliedThisMonth: 0,
        extraOverpaymentsThisMonth: 0,
        spareCashUsedThisMonth: 0,
        totalExtraPayments: 0,
        estimatedInterestAvoided: 0,
        averageAprPercentUsed: 0,
      },
      spareCashEstimate: null,
    };
  }

  async getRefinanceCheckpoint(): Promise<{ checkpoint: null }> {
    return { checkpoint: null };
  }
}

function clone(debts: readonly CandidateDebt[]): CandidateDebt[] {
  return JSON.parse(JSON.stringify(debts)) as CandidateDebt[];
}

function applyPatch(
  debt: CandidateDebt,
  patch: UpdatePortfolioDebtRequest
): CandidateDebt {
  const next: CandidateDebt = { ...debt };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'debtId') continue;
    const record = next as unknown as Record<string, unknown>;
    if (value === null) delete record[key];
    else if (value !== undefined) record[key] = value;
  }
  return next;
}
