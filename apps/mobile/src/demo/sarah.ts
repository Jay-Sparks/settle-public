import type { CandidateDebt } from '@debtwise/core';

export type DemoPersonaId = 'sarah' | 'marcus';

export type DemoPersona = {
  id: DemoPersonaId;
  displayName: string;
  label: string;
  description: string;
  strategyExtraMonthly: number;
  debts: CandidateDebt[];
};

export const SARAH_DEMO: DemoPersona = {
  id: 'sarah',
  displayName: 'Sarah',
  label: 'Sarah — newer user (cards)',
  description:
    'About £8,400 across three cards, including a 0% promotional balance ending soon.',
  strategyExtraMonthly: 150,
  debts: [
    {
      id: 'sarah-cc-barclays',
      name: 'Barclaycard',
      balance: 3200,
      apr: 0,
      minimumPayment: 32,
      type: 'credit_card',
      providerName: 'Barclays',
      productName: 'Platinum',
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
      providerName: 'NatWest',
      productName: 'Credit card',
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
      providerName: 'HSBC',
      productName: 'Credit card',
      overpaymentAllowed: true,
      creditCardBalanceKind: 'spending',
    },
  ],
};

export const MARCUS_DEMO: DemoPersona = {
  id: 'marcus',
  displayName: 'Marcus',
  label: 'Marcus — at risk',
  description: 'High-cost card plus a loan marked in arrears for risk-oriented flows.',
  strategyExtraMonthly: 0,
  debts: [
    {
      id: 'marcus-cc-capital',
      name: 'Credit card (~98% of limit)',
      balance: 4850,
      apr: 29.9,
      minimumPayment: 125,
      type: 'credit_card',
      providerName: 'Capital One',
      productName: 'Classic',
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
      providerName: 'Provident',
      productName: 'Home credit',
      remainingTermMonths: 42,
      overpaymentAllowed: true,
      overpaymentEffect: 'reduce_payment',
      isInArrears: true,
    },
  ],
};

export const DEMO_PERSONAS: DemoPersona[] = [SARAH_DEMO, MARCUS_DEMO];

export function freshSarahDebts(): CandidateDebt[] {
  return JSON.parse(JSON.stringify(SARAH_DEMO.debts)) as CandidateDebt[];
}

export function freshPersonaDebts(persona: DemoPersona): CandidateDebt[] {
  return JSON.parse(JSON.stringify(persona.debts)) as CandidateDebt[];
}
