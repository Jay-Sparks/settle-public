import assert from 'node:assert/strict';
import test from 'node:test';

import { calculatePayoff } from '../dist/lib/calculations/calculatePayoff.js';
import { calculateRepaymentPlan } from '../dist/lib/calculations/strategy.js';

const asOfDate = new Date('2026-08-29T12:00:00.000Z');

const sarahDebts = [
  {
    id: 'sarah-cc-barclays',
    name: 'Barclaycard',
    balance: 3200,
    apr: 0,
    minimumPayment: 32,
    type: 'credit_card',
    interestFreeUntil: '2026-08-31T12:00:00.000Z',
    promotionalApr: 0,
    standardApr: 22.9,
    overpaymentAllowed: true,
    creditCardBalanceKind: 'balance_transfer',
  },
  {
    id: 'sarah-cc-natwest',
    name: 'Reward card',
    balance: 3100,
    apr: 19.9,
    minimumPayment: 62,
    type: 'credit_card',
    overpaymentAllowed: true,
    creditCardBalanceKind: 'spending',
  },
  {
    id: 'sarah-cc-hsbc',
    name: 'HSBC card',
    balance: 2100,
    apr: 18,
    minimumPayment: 42,
    type: 'credit_card',
    overpaymentAllowed: true,
    creditCardBalanceKind: 'spending',
  },
];

const marcusDebts = [
  {
    id: 'marcus-cc-capital',
    name: 'Credit card (~98% of limit)',
    balance: 4850,
    apr: 29.9,
    minimumPayment: 125,
    type: 'credit_card',
    overpaymentAllowed: true,
    creditCardBalanceKind: 'spending',
  },
  {
    id: 'marcus-loan-provi',
    name: 'Provident loan',
    balance: 3100,
    apr: 15.2,
    minimumPayment: 98,
    type: 'loan',
    remainingTermMonths: 42,
    overpaymentAllowed: true,
    overpaymentEffect: 'reduce_payment',
    isInArrears: true,
  },
];

const benchmarkOptions = {
  asOfDate,
  strategyGoal: 'reduce_time',
  assumeBalanceTransfers: false,
  creditCardMinimumMode: 'interest_plus_percentage_with_floor',
};

test('minimum-only benchmark lets the existing promo expire without transfers', () => {
  const plan = calculateRepaymentPlan(
    { debts: sarahDebts, extraMonthlyPayment: 0, strategy: 'avalanche' },
    benchmarkOptions
  );

  assert.ok(plan.length > 0 && plan.length < 600);
  assert.equal(plan.flatMap((month) => month.events ?? []).length, 0);
  assert.equal(plan.at(-1).payments.reduce((sum, row) => sum + row.remainingBalance, 0), 0);
  assert.ok(plan[1].payments[0].interestPaid > 0, 'revert APR applies after promo expiry');
});

test('minimum-only benchmark preserves entered payments as floors and reaches payoff', () => {
  const result = calculatePayoff(sarahDebts, 0, benchmarkOptions);

  assert.equal(result.monthsToPayoff, 163);
  assert.equal(result.totalInterest, 8814);
  assert.equal(result.veryLongRepaymentPeriod, undefined);
  assert.equal(result.timeline.at(-1).totalBalance, 0);

  const plan = calculateRepaymentPlan(
    { debts: sarahDebts, extraMonthlyPayment: 0, strategy: 'avalanche' },
    benchmarkOptions
  );
  for (const month of plan.slice(0, -1)) {
    for (const payment of month.payments) {
      if (payment.remainingBalance > 0.01) {
        const entered = sarahDebts.find((debt) => debt.id === payment.debtId).minimumPayment;
        assert.ok(payment.payment + 0.001 >= entered);
      }
    }
  }
});

test("Sarah's existing £150 strategy result is unchanged", () => {
  const result = calculatePayoff(sarahDebts, 150, {
    asOfDate,
    strategyGoal: 'reduce_time',
  });

  assert.equal(result.monthsToPayoff, 43);
  assert.equal(result.totalInterest, 1574.9);
  assert.equal(result.timeline.at(-1).totalBalance, 0);
});

test("Marcus's existing strategy path retains fixed-payment behaviour", () => {
  const existing = calculatePayoff(marcusDebts, 0, {
    asOfDate,
    strategyGoal: 'reduce_time',
  });
  const explicitExistingMode = calculatePayoff(marcusDebts, 0, {
    asOfDate,
    strategyGoal: 'reduce_time',
    creditCardMinimumMode: 'fixed',
  });

  assert.deepEqual(existing, explicitExistingMode);
});

test('explicit transfer modelling remains available outside the benchmark', () => {
  const plan = calculateRepaymentPlan(
    { debts: sarahDebts, extraMonthlyPayment: 0, strategy: 'avalanche' },
    { asOfDate, strategyGoal: 'reduce_time', assumeBalanceTransfers: true }
  );

  assert.ok(plan.some((month) => (month.events ?? []).some((event) => event.type === 'balance_transfer')));
});
