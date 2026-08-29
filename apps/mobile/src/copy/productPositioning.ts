/**
 * Product positioning copy: scenarios and visualisation only; commercial relationships.
 * Not legal classification — compliance review required for customer-facing terms.
 */

/** Short line for secondary screens (Debts / roundups module, footers). */
export const SCENARIOS_NOT_ADVICE_SHORT =
  'Illustrative scenarios only — not financial advice.';

/** Strategy tab — complements existing “Compare scenarios” intro. */
export const STRATEGY_POSITIONING_LEDE =
  'Settle shows what could happen if you change how you pay — using numbers you enter. It does not tell you what you should do.';

/** Consolidation screen — top disclaimer. */
export const CONSOLIDATION_SCENARIO_INTRO =
  'This page is a what-if illustration. A real consolidation or refinance product depends on eligibility, credit checks, and the lender’s terms. Settle does not lend money.';

/** Profile / legal-adjacent — how we may earn revenue. */
export const COMMISSION_DISCLOSURE =
  'If you choose to explore loans or restructuring through partner links, those providers may pay Settle a commission when you take out a product. That does not change the rate you get from the provider. Partners shown here are examples for demonstration.';

/**
 * Short, point-of-selection version of the commission disclosure. Shown
 * directly next to any CTA that leads a user toward picking a specific
 * product (Smart Refinance "I applied", restructure previews, partner
 * links), so they see it at the moment the decision is made — not buried
 * in Profile.
 */
export const COMMISSION_DISCLOSURE_SHORT =
  'Heads up — if you take out a product through a partner link here, Settle may earn a commission. It does not change the rate the provider gives you.';

/** Profile — no advice reminder. */
export const NO_ADVICE_PRODUCT_STATEMENT =
  'Settle helps you visualise repayment scenarios. We do not provide regulated advice or recommend a particular product.';

/** Debt restructure preview cards (dashboard v1). */
export const RESTRUCTURE_V1_DISCLAIMERS = [
  'Estimates based on typical market rates.',
  'Actual offers may vary.',
] as const;

/** Strategy tab — points users to illustrative restructure scenarios below the fold. */
export const STRATEGY_RESTRUCTURE_SCENARIOS_HELPER =
  'Restructure ideas (balance transfer, consolidation, lower-rate refinance) appear as scenario cards below — compare timing, payments, and interest in this model only.';

/** Eligibility caveat for Smart Refinance and any 0% BT surface. */
export const BT_ELIGIBILITY_CAVEAT =
  'A real 0% balance transfer depends on a credit check, the card issuer’s limit, and the terms they offer. The amounts here are illustrative — they are not an offer, and they are not a credit limit Settle can provide.';

/** Surplus framing — affordability-first prefix. */
export const AFFORDABILITY_PREFIX =
  'If you can comfortably afford it after priority bills (rent or mortgage, council tax, utilities, food, childcare) and keeping a small buffer';

/**
 * UK free debt-help signposting. Surfaced wherever the app flags risk, stress
 * scenarios, or when users are about to take on further credit.
 */
export const DEBT_HELP_INTRO =
  'Worried about repayments? Free, impartial, confidential help from UK non-profits:';

export const DEBT_HELP_LINKS: ReadonlyArray<{ label: string; url: string }> = [
  { label: 'MoneyHelper', url: 'https://www.moneyhelper.org.uk/' },
  { label: 'StepChange', url: 'https://www.stepchange.org/' },
  { label: 'National Debtline', url: 'https://www.nationaldebtline.org/' },
  { label: 'Citizens Advice', url: 'https://www.citizensadvice.org.uk/debt-and-money/' },
] as const;

/**
 * Passive, always-on nudge shown on the onboarding debts-list screen even
 * when no row has been flagged as in arrears. Gives vulnerable users an entry
 * point to free help before they self-declare.
 */
export const DEBT_HELP_PASSIVE_PROMPT =
  'Struggling to meet minimums? Free, impartial help from UK non-profits is always an option.';

/**
 * Legal links surfaced in the pre-auth onboarding flow. URLs are intentionally
 * centralised so they can be updated in a single place at launch without
 * touching screens. Replace at go-live with the live production URLs.
 */
export const LEGAL_LINKS: ReadonlyArray<{ label: string; url: string }> = [
  { label: 'Privacy', url: 'https://settle.money/privacy' },
  { label: 'Terms', url: 'https://settle.money/terms' },
] as const;

/**
 * Open Banking provider disclosure. Shown directly adjacent to any surface
 * where the user is asked to connect / link their bank, so consent is given
 * with the counterparty visible rather than buried in a settings screen.
 */
export const OPEN_BANKING_PROVIDER_DISCLOSURE =
  'Powered by TrueLayer, FCA-authorised for Account Information Services. Read-only — no payments, no money moved.';

/** Arrears-safe alternative to “Keep spending — we'll build this up automatically”. */
export const ROUNDUPS_IDLE_NEUTRAL =
  "Roundups build from spending on linked accounts. If money is tight, focus on minimums first — you can turn roundups off any time.";

/**
 * Rubric for the confidence chip shown on scenario cards. Kept short enough
 * for a tap-to-reveal tooltip; longer form lives in the “Why” modal.
 */
export const CONFIDENCE_RUBRIC = {
  summary:
    'Confidence reflects how stable this comparison is likely to be given what we know today.',
  bullets: [
    'High — calculated from balances, APRs, and minimums you have entered; assumptions are small.',
    'Medium — uses industry averages for fees or promotional lengths because some inputs are missing.',
    'Low — relies on several assumptions (e.g. eligibility, future offers). Treat as directional.',
  ],
} as const;
