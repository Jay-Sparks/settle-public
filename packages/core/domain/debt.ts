import type { Debt } from '../types/debt';

export interface LinkedDebt extends Debt {
  userId: string;
  bankAccountId?: string;
  bankConnectionId?: string;
  providerName?: string;
  productName?: string;
}

