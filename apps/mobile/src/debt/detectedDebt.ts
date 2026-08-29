/**
 * Shared helpers for debt-amount text input.
 *
 * The broader `DetectedDebt` / `SmartAddDebtFlow` scaffolding used to live in
 * this module — it was deleted as part of the onboarding redesign (bank-scan
 * review now reuses `OnboardingDebtsListScreen`). Other screens (consolidation
 * estimates, debt detail edits, balance-kind prompts) still need this input
 * sanitiser, which is why the file remains.
 */
export function sanitiseMoneyInput(text: string): string {
  let cleaned = text.replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  if (firstDot !== -1) {
    cleaned =
      cleaned.slice(0, firstDot + 1) +
      cleaned.slice(firstDot + 1).replace(/\./g, '');
  }
  return cleaned;
}
