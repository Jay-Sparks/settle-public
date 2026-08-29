import type { DebtPortfolio } from '../../types/debt';
import { calculateRepaymentPlan, type RepaymentPlan } from './strategy';

export const exampleAvalanchePortfolio: DebtPortfolio = {
  strategy: 'avalanche',
  extraMonthlyPayment: 150,
  debts: [
    {
      id: 'credit-card',
      name: 'Credit Card',
      balance: 4000,
      apr: 22,
      minimumPayment: 120,
      type: 'credit_card',
    },
    {
      id: 'personal-loan',
      name: 'Personal Loan',
      balance: 12000,
      apr: 7,
      minimumPayment: 300,
      type: 'loan',
    },
  ],
};

function addMonths(start: Date, months: number): Date {
  const date = new Date(start);
  const originalDay = date.getDate();

  date.setMonth(date.getMonth() + months);

  // Handle month-end edge cases (e.g. Jan 31 + 1 month → Feb 28)
  if (date.getDate() < originalDay) {
    date.setDate(0);
  }

  return date;
}

export interface TestScenarioResult {
  repaymentPlan: RepaymentPlan;
  totalInterestPaid: number;
  monthsToDebtFree: number;
  debtFreeDate: Date;
}

export function runAvalancheTestScenario(
  startDate: Date = new Date()
): TestScenarioResult {
  const plan = calculateRepaymentPlan(exampleAvalanchePortfolio);

  if (plan.length === 0) {
    return {
      repaymentPlan: plan,
      totalInterestPaid: 0,
      monthsToDebtFree: 0,
      debtFreeDate: startDate,
    };
  }

  const totalInterestPaid = plan.reduce((sum, month) => {
    const monthInterest = month.payments.reduce(
      (inner, payment) => inner + payment.interestPaid,
      0
    );
    return sum + monthInterest;
  }, 0);

  const lastMonthNumber = plan[plan.length - 1].month;
  const monthsToDebtFree = lastMonthNumber;
  const debtFreeDate = addMonths(startDate, monthsToDebtFree - 1);

  return {
    repaymentPlan: plan,
    totalInterestPaid,
    monthsToDebtFree,
    debtFreeDate,
  };
}

