import type { BankAccount } from '../../domain/banking';
import type { LinkedDebt } from '../../domain/debt';

export function candidateDebtsFromBankAccounts(args: {
  userId: string;
  bankConnectionId: string;
  accounts: BankAccount[];
}): LinkedDebt[] {
  const { userId, bankConnectionId, accounts } = args;

  return accounts
    .filter((a) => a.type === 'credit_card' || a.type === 'loan')
    .map((a) => ({
      id: `bank-${a.id}`,
      userId,
      bankAccountId: a.id,
      bankConnectionId,
      name: a.name,
      balance: a.currentBalance,
      apr: 0, // unknown until provider exposes it or user confirms
      minimumPayment: 0, // infer later from recurring transactions, or user input
      type: a.type === 'credit_card' ? 'credit_card' : 'loan',
      remainingTermMonths: undefined,
      providerName: a.institutionId,
      productName: a.name,
    }));
}

