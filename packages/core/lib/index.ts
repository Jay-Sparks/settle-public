export {
  suggestPaymentsFromTransactions,
  type SuggestedBankPayment,
} from './debt/paymentSignals';
export {
  estimateRoundupsFromTransactions,
  estimateRoundupsFromOpenBankingSpending,
  DEFAULT_ROUNDUP_ESTIMATE,
  ROUNDUP_ESTIMATE_WINDOW_DAYS,
} from './roundups/estimate';
export {
  spareChangeRoundupForTransaction,
  calendarMonthKeyFromIsoTimestamp,
  currentUtcMonthKey,
  sumOutboundRoundupsForMonth,
  recentRoundupLinesFromTransactions,
  type RoundupTransactionLine,
} from './roundups/transactionRoundups';

export {
  mergeOnboardingDebtsForHandoff,
  type OnboardingDebtCheckpointPayload,
} from './onboardingDebtHandoff';
export type {
  MobileApiClient,
  StartOpenBankingRequest,
  CandidateDebt,
  OpenBankingSyncInfo,
  GetCandidatesResponse,
  GetRoundupEstimateResponse,
  GetRoundupSummaryResponse,
  RoundupTargetDebt,
  ApplyRoundupBalanceResponse,
  ConfirmRoundupApplyIntentResponse,
  DismissRoundupApplyPromptResponse,
  RoundupData,
  GetPortfolioResponse,
  GetObservedProgressResponse,
  GetMonthlyProgressSummaryResponse,
  SpareCashEstimateBlock,
  MonthlyContributionsSummary,
  MonthlyProgressInsightKind,
  PortfolioDashboardStats,
  SavePortfolioRequest,
  RecordDebtPaymentRequest,
  DebtLedgerPayment,
  RecordDebtPaymentResponse,
  ListDebtPaymentsResponse,
  UpdatePortfolioDebtRequest,
  AuthUser,
  AuthSessionResponse,
  RegisterRequest,
  RegisterResult,
  RegisterPendingVerification,
  LoginRequest,
  RefinanceChecklistStateDto,
  RefinanceOutcomeDto,
  RefinanceOutcomeRatingDto,
  RefinanceCheckpointDto,
  GetRefinanceCheckpointResponse,
  PutRefinanceCheckpointRequest,
  PutRefinanceCheckpointResponse,
} from './mobileApi/client';

/**
 * Apply-intent expiry — surfaced to clients so the Roundups screen can render
 * a "expires in X days" countdown for an in-flight intent. Must match the
 * server-side constant in apps/api/roundupIntentStore.ts (PHASE4_EXPIRE_MS).
 */
export const ROUNDUP_APPLY_INTENT_EXPIRY_DAYS = 7;

export {
  calculateRepaymentPlan,
  collectRepaymentPlanNotes,
  dominantOverpaymentStrategyNote,
  effectiveAprForDebt,
  overpaymentTermFraction,
  REPAYMENT_SIMULATION_MAX_MONTHS,
  type RepaymentPlan,
  type RepaymentMonth,
  type DebtPaymentBreakdown,
  type RepaymentPlanOptions,
  type BalanceTransferSimulationEvent,
} from './calculations/strategy';
export {
  simulateCreditCardPaths,
  payoffMonthIndex,
  monthsSoonerWithAction,
  type CreditCardPathMonthlySnapshot,
  type CreditCardPathSimulationResult,
  type CreditCardPathSimInput,
} from './calculations/creditCardPathSimulation';
export {
  DEFAULT_BALANCE_TRANSFER_FEE_PERCENT,
  DEFAULT_MINIMUM_PAYMENT_PERCENT,
  DEFAULT_BALANCE_TRANSFER_PROMO_MONTHS,
  crossesInterestFreePromoEnd,
  shouldAssumeBalanceTransferAtPromoEnd,
} from './calculations/balanceTransfer';
export {
  analyzeCreditCardPromoVsPayoff,
  monthsToClearAtMinimumPaymentZeroApr,
  type CreditCardPromoPayoffAnalysis,
} from './calculations/creditCardPromo';
export {
  buildStrategyOutput,
  detectDebtEvents,
  sortDebtsForStrategyGoal,
  strategyGoalExplanation,
  scoreReduceTime,
  scoreReducePayments,
  type StrategyGoal,
  type StrategyInput,
  type StrategyOutput,
  type DebtEvent,
  type ActionInsight,
} from './calculations/strategyGoals';
export {
  calculatePayoff,
  type MonthlySnapshot,
  type PayoffResult,
  type CalculatePayoffOptions,
} from './calculations/calculatePayoff';
export {
  amortizingMonthlyPayment,
  monthsToRepayAtFixedMonthlyPayment,
  withInferredLoanRemainingTermMonths,
  buildLoanAmortizationSchedule,
  buildLoanSchedulePayingMinimumOnly,
  type AmortizationScheduleRow,
} from './calculations/amortization';
export {
  computeStrategyScenarios,
  monthsDelayBeforeOverpayment,
  totalInterestFromPlan,
  totalTransferFeesFromPlan,
  planHitSimulatedCap,
  applyInterestSanityCap,
  type ScenarioCardModel,
  type ScenarioMetrics,
  type ScenarioTimelines,
  type BalanceTransferMarker,
  type StrategyScenariosResult,
  type ComputeStrategyScenariosParams,
} from './calculations/scenarioComparison';
export {
  detectPrimaryDebtOpportunity,
  DEFAULT_OPPORTUNITY_THRESHOLDS,
  type Opportunity,
  type OpportunityDetectionThresholds,
  type DetectOpportunityInput,
} from './calculations/opportunityDetection';
export { hasAnyArrears, debtIdsInArrears } from './calculations/arrearsState';
export { deriveSavingsRange } from './calculations/savingsRange';
export type {
  SavingsRangeResult,
  SavingsRangeInput,
  LifecycleRangeInput,
  PointRangeInput,
  UnavailableRangeInput,
  SavingsRangeBucket,
  SavingsRangeSource,
} from './calculations/savingsRange';
export {
  analyzeSmartRefinance,
  recalculateSmartRefinanceTransfer,
  type SmartRefinanceInputs,
  type SmartRefinanceDebtInput,
  type SmartRefinanceResult,
  type SmartRefinanceRecommendation,
  type SmartRefinanceComparison,
  type LifecycleScenarioRow,
  type LifecycleScenarioName,
  type CreditScoreBand,
  type RiskLevel,
} from './calculations/smartRefinanceOpportunities';
export {
  evaluateRestructureTrigger,
  RESTRUCTURE_TRIGGER_PRIORITY,
  RESTRUCTURE_TRIGGER_CTA_LABEL,
  RESTRUCTURE_TRIGGER_COOLDOWN_MS,
  type RestructureTriggerId,
  type RestructureTriggerResult,
  type EvaluateRestructureTriggerInput,
  type RestructureMonthlyProgressInput,
} from './calculations/restructureTriggerEvaluation';
export {
  computeMultiScenarioStrategy,
  computeMultiScenarioStrategyWithAudit,
  computeDebtRestructurePreviews,
  RESTRUCTURE_V1_BT_FEE_PERCENT,
  RESTRUCTURE_V1_BT_PROMO_MONTHS,
  RESTRUCTURE_V1_REFINANCE_APR_FACTOR,
  type AuditRecord,
  type Decision,
  type MultiScenarioResult,
  type MultiScenarioCard,
  type ScenarioType,
  type ScenarioMetrics as MultiScenarioMetrics,
  type ComputeMultiScenarioStrategyParams,
  type ComputeMultiScenarioStrategyWithAuditResult,
  type DebtRestructurePreview,
  type DebtRestructurePreviewId,
} from './calculations/multiScenarioStrategy';
export { runAvalancheTestScenario, exampleAvalanchePortfolio } from './calculations/testScenario';
export type { TestScenarioResult } from './calculations/testScenario';

export type {
  CreditCardBalanceKind,
  Debt,
  DebtPortfolio,
  DebtStrategy,
  DebtType,
  OverpaymentEffect,
} from '../types/debt';
export type { LinkedDebt } from '../domain/debt';
export type { BankConnection, BankAccount, BankTransaction, BankAccountType, BankProvider } from '../domain/banking';
export {
  analyzeObservedBankBehaviour,
  evaluateObservedProgress,
  mapObservedDebtInputToEngineDebt,
  buildDebtStructureFingerprint,
  buildBalanceFingerprint,
} from './progress/observedProgress';
export type {
  ObservedPortfolioDebtRef,
  ObservedEngineDebtInput,
  ObservedProgressHistoryEntry,
  ObservedProgressPersistedState,
  ObservedProgressEvaluationResult,
} from './progress/observedProgress';
export {
  buildMonthlyProgressSnapshot,
} from './progress/monthlyProgressSummary';
export type {
  MonthlyProgressSnapshot,
  MonthlyProgressAnalysisInput,
} from './progress/monthlyProgressSummary';
export {
  computeSafeSpareCashEstimate,
  sumMonthlyMinimumPayments,
} from './progress/spareCashEstimate';
export type {
  SafeSpareCashEstimateResult,
  SpareCashConfidence,
} from './progress/spareCashEstimate';
