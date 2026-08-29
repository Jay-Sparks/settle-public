import React, { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type {
  CandidateDebt,
  MobileApiClient,
  PortfolioDashboardStats,
} from '@debtwise/core';
import { OnboardingDebtsListScreen } from './onboarding/OnboardingDebtsListScreen';

type Props = {
  userId: string;
  apiClient: MobileApiClient;
  /** Current portfolio — new rows are merged in by id. */
  portfolioDebts: CandidateDebt[];
  onClose: () => void;
  onSaved: (
    debts: CandidateDebt[],
    dashboard: PortfolioDashboardStats
  ) => void | Promise<void>;
};

/**
 * Authenticated add-debt flow: same row model as onboarding, writes via
 * {@link MobileApiClient.savePortfolio} (full replace with merged list).
 */
export function AddDebtScreen({
  userId,
  apiClient,
  portfolioDebts,
  onClose,
  onSaved,
}: Props): React.ReactElement {
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);

  const handleContinue = useCallback(
    (newDebts: CandidateDebt[], _pendingOpenBanking: boolean) => {
      if (saveLock.current) return;
      saveLock.current = true;
      setSaving(true);
      void (async () => {
        try {
          const byId = new Map<string, CandidateDebt>();
          for (const d of portfolioDebts) {
            byId.set(d.id, d);
          }
          for (const d of newDebts) {
            byId.set(d.id, d);
          }
          const merged = Array.from(byId.values());
          const res = await apiClient.savePortfolio(userId, { debts: merged });
          await onSaved(res.debts, res.dashboard);
        } catch (e) {
          const msg =
            e instanceof Error ? e.message : 'Could not save your portfolio.';
          Alert.alert('Could not save', msg);
        } finally {
          saveLock.current = false;
          setSaving(false);
        }
      })();
    },
    [apiClient, onSaved, portfolioDebts, userId]
  );

  return (
    <OnboardingDebtsListScreen
      initialDebts={[]}
      showOpenBankingInvite={false}
      title="Add a debt"
      subtitle="Use the same details you’d put on a statement — balance, APR, and minimum payment."
      continueLabel={saving ? 'Saving…' : 'Save to portfolio'}
      onBack={onClose}
      onContinue={handleContinue}
      backLabel="← Cancel"
    />
  );
}
