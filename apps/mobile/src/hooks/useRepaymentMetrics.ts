import { useEffect, useState } from 'react';
import type {
  CandidateDebt,
  DebtPortfolio,
  StrategyGoal,
} from '@debtwise/core';
import { calculateRepaymentPlan } from '@debtwise/core';

function addMonths(start: Date, months: number): Date {
  const date = new Date(start);
  const originalDay = date.getDate();
  date.setMonth(date.getMonth() + months);
  if (date.getDate() < originalDay) {
    date.setDate(0);
  }
  return date;
}

export function useRepaymentMetrics(
  confirmedDebts: CandidateDebt[],
  extraMonthly = 0,
  strategyGoal?: StrategyGoal,
  roundupsMonthly = 0,
  spareCashMonthly = 0
) {
  const [loading, setLoading] = useState(true);
  const [totalInterest, setTotalInterest] = useState<number | null>(null);
  const [monthsToDebtFree, setMonthsToDebtFree] = useState<number | null>(null);
  const [debtFreeDate, setDebtFreeDate] = useState<Date | null>(null);
  const [totalDebt, setTotalDebt] = useState<number | null>(null);

  useEffect(() => {
    const start = new Date();

    if (!confirmedDebts.length) {
      setTotalInterest(0);
      setMonthsToDebtFree(0);
      setDebtFreeDate(start);
      setTotalDebt(0);
      setLoading(false);
      return;
    }

    const ru = Math.max(0, roundupsMonthly);
    const spare = Math.max(0, spareCashMonthly);
    const portfolio: DebtPortfolio = {
      strategy: 'avalanche',
      extraMonthlyPayment: extraMonthly + ru + spare,
      debts: confirmedDebts.map((d) => ({
        id: d.id,
        name: d.name,
        balance: d.balance,
        apr: d.apr,
        minimumPayment: d.minimumPayment,
        type: d.type,
        remainingTermMonths: d.remainingTermMonths,
        interestFreeUntil: d.interestFreeUntil,
        promotionalApr: d.promotionalApr,
        standardApr: d.standardApr,
        overpaymentAllowed: d.overpaymentAllowed,
        overpaymentEffect: d.overpaymentEffect,
        overpaymentFeePercent: d.overpaymentFeePercent,
        earlyRepaymentCharge: d.earlyRepaymentCharge,
        balanceTransferFeePercent: d.balanceTransferFeePercent,
        minimumPaymentPercent: d.minimumPaymentPercent,
        balanceTransferPromoMonths: d.balanceTransferPromoMonths,
        creditCardBalanceKind: d.creditCardBalanceKind,
      })),
    };

    const plan = calculateRepaymentPlan(portfolio, {
      strategyGoal,
    });

    if (plan.length === 0) {
      setTotalInterest(0);
      setMonthsToDebtFree(0);
      setDebtFreeDate(start);
      setTotalDebt(
        confirmedDebts.reduce((sum, d) => sum + Math.max(d.balance, 0), 0)
      );
      setLoading(false);
      return;
    }

    const totalInterestPaid = plan.reduce((sum, month) => {
      const monthInterest = month.payments.reduce(
        (inner, payment) => inner + payment.interestPaid,
        0
      );
      return sum + monthInterest;
    }, 0);

    const lastMonthNumber = plan[plan.length - 1].month;
    const months = lastMonthNumber;
    const dfDate = addMonths(start, months - 1);

    setTotalInterest(totalInterestPaid);
    setMonthsToDebtFree(months);
    setDebtFreeDate(dfDate);
    setTotalDebt(
      confirmedDebts.reduce((sum, d) => sum + Math.max(d.balance, 0), 0)
    );
    setLoading(false);
  }, [confirmedDebts, extraMonthly, strategyGoal, roundupsMonthly, spareCashMonthly]);

  return {
    loading,
    totalInterest,
    monthsToDebtFree,
    debtFreeDate,
    totalDebt,
  };
}
