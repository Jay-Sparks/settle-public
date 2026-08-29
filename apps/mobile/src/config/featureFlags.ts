/**
 * Runtime feature flags.
 *
 * These are deliberately simple: a small set of boolean toggles resolved at
 * build time from `process.env.EXPO_PUBLIC_*` variables, with development
 * defaults that prefer the more generous (demo-visible) behaviour and
 * production defaults that prefer the stricter (hide demo content) shape.
 *
 * The first flag — `showConsolidationDemoProviders` — controls whether the
 * "Example Lender A/B/C" rows appear on the consolidation screen. Those
 * rows exist only to illustrate the eventual shape of the UI; letting them
 * ship in a production build would be a Consumer Duty issue because users
 * could reasonably believe they are real offers.
 */

function boolFromEnv(
  value: string | undefined,
  defaultIfUndefined: boolean
): boolean {
  if (value === undefined) return defaultIfUndefined;
  const normalised = value.trim().toLowerCase();
  if (normalised === '1' || normalised === 'true' || normalised === 'yes') {
    return true;
  }
  if (normalised === '0' || normalised === 'false' || normalised === 'no') {
    return false;
  }
  return defaultIfUndefined;
}

const IS_DEV =
  // __DEV__ is a React Native global, true in the Metro dev build.
  typeof __DEV__ !== 'undefined' ? (__DEV__ as boolean) : false;

const IS_STAGING =
  process.env.EXPO_PUBLIC_DEPLOYMENT_ENV?.trim().toLowerCase() === 'staging';

export const featureFlags = {
  /**
   * When true, the Consolidation screen renders illustrative "Example
   * Lender" provider rows. Default: visible in development, hidden in
   * production. Override via `EXPO_PUBLIC_SHOW_CONSOLIDATION_DEMO_PROVIDERS`.
   */
  showConsolidationDemoProviders: boolFromEnv(
    process.env.EXPO_PUBLIC_SHOW_CONSOLIDATION_DEMO_PROVIDERS,
    IS_DEV
  ),
  /**
   * Staging/TestFlight only: demo persona picker on sign-in + local bootstrap
   * for Strategy/roundups/spare. Never true when `EXPO_PUBLIC_DEPLOYMENT_ENV`
   * is not `staging` (production store builds).
   */
  showStagingPersonas: IS_STAGING,
};
