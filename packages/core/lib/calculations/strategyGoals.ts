import type { Debt } from '../../types/debt';
import {
  effectiveAprForDebt,
  monthsUntilInterestFreeEnds,
} from './effectiveApr';

const EPSILON = 0.01;

export type StrategyGoal = 'reduce_time' | 'reduce_payments';

export type StrategyInput = {
  debts: Debt[];
  extraMonthly: number;
  currentDate: string;
  goal: StrategyGoal;
};

export type DebtEvent = {
  debtId: string;
  type:
    | 'interest_free_ending'
    | 'high_interest'
    | 'overpayment_inefficient'
    | 'balance_transfer'
    | 'minimum_not_covering_interest';
  date?: string;
  message: string;
  priority: number;
};

export type ActionInsight = {
  title: string;
  description: string;
  relatedDebtId?: string;
};

export type StrategyOutput = {
  priorityOrder: string[];
  events: DebtEvent[];
  actions: ActionInsight[];
};

function debtUsesOverpaymentEffectModel(d: Debt): boolean {
  return d.type === 'loan' || d.type === 'bnpl';
}

function parseAsOf(isoDate: string): Date {
  const d = new Date(
    isoDate.length <= 10 ? `${isoDate.trim()}T12:00:00` : isoDate
  );
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function roundMonths(m: number): number {
  return Math.max(0, Math.ceil(m));
}

/**
 * Snapshot scoring for goal: become debt-free sooner (aligns with month-by-month sim).
 */
export function scoreReduceTime(d: Debt, simDate: Date): number {
  const eff = effectiveAprForDebt(d, simDate);
  let score = eff;

  const mLeft = monthsUntilInterestFreeEnds(d, simDate);
  if (mLeft != null && eff < 0.05 && mLeft > 0) {
    if (mLeft > 3) {
      score -= 5;
    } else {
      score += 28 - mLeft * 3;
    }
  }

  const fee = d.overpaymentFeePercent ?? 0;
  if (fee > 0) {
    score -= Math.min(fee * 0.15, 3);
  }

  if (debtUsesOverpaymentEffectModel(d)) {
    const e = d.overpaymentEffect ?? 'reduce_term';
    if (e === 'reduce_term') score += 3;
    else if (e === 'mixed') score += 0.5;
    else score -= 3;
  }

  return score;
}

/**
 * Snapshot scoring for goal: reduce monthly outgoings.
 */
export function scoreReducePayments(
  d: Debt,
  simDate: Date,
  totalMinimumAmongActive: number
): number {
  const denom = Math.max(totalMinimumAmongActive, EPSILON);
  const minP = Math.max(0, d.minimumPayment);
  let score = (minP / denom) * 100 + minP * 0.02;

  const mLeft = monthsUntilInterestFreeEnds(d, simDate);
  const eff = effectiveAprForDebt(d, simDate);
  if (mLeft != null && mLeft > 0 && mLeft < 6 && eff < 0.05) {
    score += 6 - mLeft;
  }

  if (debtUsesOverpaymentEffectModel(d)) {
    const e = d.overpaymentEffect ?? 'reduce_term';
    if (e === 'reduce_payment') score += 14;
    else if (e === 'mixed') score += 5;
    else score -= 1;
  }

  return score;
}

export function detectDebtEvents(
  debts: Debt[],
  currentDate: string
): DebtEvent[] {
  const asOf = parseAsOf(currentDate);
  const out: DebtEvent[] = [];

  for (const d of debts) {
    if (d.balance <= EPSILON) continue;

    if (d.interestFreeUntil) {
      const m = monthsUntilInterestFreeEnds(d, asOf);
      if (m != null && m > 0 && m < 6) {
        const mo = roundMonths(m);
        let priority = 35;
        if (m < 3) priority = 55;
        out.push({
          debtId: d.id,
          type: 'interest_free_ending',
          date: d.interestFreeUntil,
          message:
            mo <= 1
              ? `${d.name}: your interest-free period may end soon.`
              : `${d.name}: your interest-free period may end in about ${mo} months.`,
          priority,
        });
      }
    }

    if (
      d.type === 'credit_card' &&
      d.interestFreeUntil &&
      d.balance > EPSILON
    ) {
      const until = new Date(d.interestFreeUntil);
      if (!Number.isNaN(until.getTime()) && asOf.getTime() < until.getTime()) {
        const revertApr = d.standardApr ?? d.apr;
        const projectedMonthlyInterest = d.balance * (revertApr / 12 / 100);
        if (
          projectedMonthlyInterest > EPSILON &&
          d.minimumPayment + EPSILON < projectedMonthlyInterest
        ) {
          out.push({
            debtId: d.id,
            type: 'balance_transfer',
            message: `${d.name}: after the 0% period, the minimum may not cover interest in this model — a balance transfer may be one option to consider.`,
            priority: 32,
          });
        }
      }
    }

    // Unsustainable today: minimum does not cover interest at current effective APR.
    if (d.balance > EPSILON) {
      const eff = effectiveAprForDebt(d, asOf);
      const projectedMonthlyInterest = d.balance * (eff / 12 / 100);
      if (
        projectedMonthlyInterest > EPSILON &&
        d.minimumPayment + EPSILON < projectedMonthlyInterest
      ) {
        out.push({
          debtId: d.id,
          type: 'minimum_not_covering_interest',
          message: `${d.name}: your minimum payment may not cover interest — the balance could grow if nothing changes.`,
          priority: 58,
        });
      }
    }

    const eff = effectiveAprForDebt(d, asOf);
    if (eff > 20) {
      out.push({
        debtId: d.id,
        type: 'high_interest',
        message: `${d.name} has a high effective interest rate in this model.`,
        priority: 25,
      });
    }

    if (
      debtUsesOverpaymentEffectModel(d) &&
      d.overpaymentEffect === 'reduce_payment'
    ) {
      out.push({
        debtId: d.id,
        type: 'overpayment_inefficient',
        message: `${d.name}: overpayments may reduce monthly payments more than they shorten the term in this model.`,
        priority: 20,
      });
    }
  }

  return out.sort((a, b) => b.priority - a.priority);
}

function eventWeightByDebt(events: DebtEvent[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of events) {
    m.set(e.debtId, (m.get(e.debtId) ?? 0) + e.priority);
  }
  return m;
}

function priorityOrderForGoal(
  debts: Debt[],
  asOf: Date,
  goal: StrategyGoal,
  events: DebtEvent[]
): string[] {
  const active = debts.filter((d) => d.balance > EPSILON);
  const weights = eventWeightByGoal(events, goal);
  const totalMin = active.reduce((s, d) => s + Math.max(0, d.minimumPayment), 0);

  const scored = active.map((d) => {
    const base =
      goal === 'reduce_time'
        ? scoreReduceTime(d, asOf)
        : scoreReducePayments(d, asOf, totalMin);
    const w = weights.get(d.id) ?? 0;
    const combined = base + w * 0.12;
    return { id: d.id, score: combined };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.id.localeCompare(b.id);
  });

  return scored.map((s) => s.id);
}

/** Blend snapshot events into ordering (display + initial tie-break). */
function eventWeightByGoal(
  events: DebtEvent[],
  goal: StrategyGoal
): Map<string, number> {
  const raw = eventWeightByDebt(events);
  const m = new Map<string, number>();
  for (const [id, w] of raw) {
    const factor = goal === 'reduce_time' && w >= 40 ? 1.15 : 1;
    m.set(id, w * factor);
  }
  return m;
}

export function strategyGoalExplanation(goal: StrategyGoal): string {
  if (goal === 'reduce_time') {
    return 'If your goal is to become debt free sooner, high-interest balances and debts where extra payments shorten the term may matter most in this model. Ending promos are weighted more as they get closer.';
  }
  return 'If your goal is to reduce monthly payments, larger minimums and loans where overpayments mainly reduce the monthly bill may matter more in this model. Consolidation is noted when it could affect monthly outflow.';
}

type DebtWithBalance = Debt & { currentBalance: number };

export function sortDebtsForStrategyGoal<T extends DebtWithBalance>(
  debts: T[],
  simDate: Date,
  goal: StrategyGoal
): T[] {
  const active = debts.filter(
    (d) => d.currentBalance > EPSILON && d.overpaymentAllowed !== false
  );
  const totalMin = active.reduce(
    (s, d) => s + Math.max(0, d.minimumPayment),
    0
  );

  const scored = active.map((d) => {
    const debt: Debt = d;
    const score =
      goal === 'reduce_time'
        ? scoreReduceTime(debt, simDate)
        : scoreReducePayments(debt, simDate, totalMin);
    return { d, score };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.d.id.localeCompare(b.d.id);
  });

  return scored.map((x) => x.d);
}

function buildActions(
  input: StrategyInput,
  asOf: Date,
  events: DebtEvent[],
  order: string[]
): ActionInsight[] {
  const byId = new Map(input.debts.map((d) => [d.id, d]));
  const seen = new Set<string>();
  const actions: ActionInsight[] = [];

  for (const e of events) {
    if (actions.length >= 3) break;
    const key = `${e.type}:${e.debtId}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const debt = byId.get(e.debtId);
    if (!debt) continue;

    if (e.type === 'interest_free_ending') {
      const m = monthsUntilInterestFreeEnds(debt, asOf);
      const mo = m != null ? roundMonths(m) : 0;
      actions.push({
        title: 'Interest-free timing',
        description:
          mo <= 1
            ? `${debt.name}: your interest-free period could end soon — the revert rate may change costs in the model.`
            : `${debt.name}: your interest-free period could end in about ${mo} months — costs in the model may change after that.`,
        relatedDebtId: debt.id,
      });
    } else if (e.type === 'high_interest') {
      actions.push({
        title: 'High interest',
        description: `${debt.name} may carry a high effective rate in this model — extra focus here could shorten the timeline.`,
        relatedDebtId: debt.id,
      });
    } else if (e.type === 'overpayment_inefficient') {
      actions.push({
        title: 'How overpayments apply',
        description: `${debt.name}: extra payments may lower the monthly payment more than they shorten the term, based on your settings.`,
        relatedDebtId: debt.id,
      });
    } else if (e.type === 'balance_transfer') {
      actions.push({
        title: 'After the promo',
        description: `${debt.name}: the model may assume a balance transfer if the minimum wouldn’t cover interest — you can adjust fee and minimum % on the debt.`,
        relatedDebtId: debt.id,
      });
    }
  }

  if (actions.length < 3 && order.length > 0) {
    const topId = order[0];
    const top = byId.get(topId);
    if (top && !actions.some((a) => a.relatedDebtId === top.id)) {
      if (input.goal === 'reduce_time') {
        actions.push({
          title: 'Timeline',
          description: `Focusing extra on ${top.name} could have a larger effect on payoff timing in this model.`,
          relatedDebtId: top.id,
        });
      } else {
        actions.push({
          title: 'Monthly outgoings',
          description: `Paying down ${top.name} could reduce your combined minimums over time in this model.`,
          relatedDebtId: top.id,
        });
      }
    }
  }

  if (
    input.goal === 'reduce_payments' &&
    input.debts.filter((d) => d.balance > EPSILON).length >= 2 &&
    actions.length < 3
  ) {
    actions.push({
      title: 'Consolidation',
      description:
        'Combining balances may change monthly payments depending on the rate and term — the scenario below is one illustration.',
    });
  }

  return actions.slice(0, 3);
}

export function buildStrategyOutput(input: StrategyInput): StrategyOutput {
  const asOf = parseAsOf(input.currentDate);
  const events = detectDebtEvents(input.debts, input.currentDate);
  const priorityOrder = priorityOrderForGoal(
    input.debts,
    asOf,
    input.goal,
    events
  );
  const actions = buildActions(input, asOf, events, priorityOrder);
  return { priorityOrder, events, actions };
}
