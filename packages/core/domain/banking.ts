export type BankProvider = 'truelayer';

export interface BankConnection {
  id: string;
  userId: string;
  provider: BankProvider;
  /**
   * Provider-specific identifier for the consent/item.
   * If not available, store a stable synthetic id.
   */
  providerItemId: string;
  accessToken: string;
  refreshToken: string;
  createdAt: Date;
  updatedAt: Date;
}

export type BankAccountType =
  | 'current'
  | 'savings'
  | 'credit_card'
  | 'loan'
  | 'overdraft'
  | 'other';

export interface BankAccount {
  /** Provider account id */
  id: string;
  bankConnectionId: string;
  provider: BankProvider;
  institutionId: string;
  name: string;
  type: BankAccountType;
  currency: string;
  /**
   * Current outstanding debt as a positive number.
   * For non-debt accounts this is typically 0.
   */
  currentBalance: number;
  creditLimit?: number | null;
  raw: unknown;
}

export interface BankTransaction {
  id: string;
  bankAccountId: string;
  provider: BankProvider;
  /** ISO timestamp */
  timestamp: string;
  description: string;
  merchantName?: string | null;
  /**
   * Signed amount. Convention: negative = outflow, positive = inflow.
   * Keep provider convention if consistent; normalise before using.
   */
  amount: number;
  currency: string;
  category?: string | null;
  raw: unknown;
}

