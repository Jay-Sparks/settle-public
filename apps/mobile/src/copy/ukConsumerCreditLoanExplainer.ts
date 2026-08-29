/**
 * Plain-language context for regulated UK consumer credit loans (Consumer Credit Act 1974
 * and early-settlement regulations). Product copy only — not legal advice.
 */

/** Intro for "At a glance" on loan/BNPL detail (read-only + edit). */
export const AT_A_GLANCE_INTRO =
  'Illustration only — use your loan agreement and any letters from your lender for official amounts.\n\n' +
  'Under UK consumer credit rules, if you repay early your lender must tell you the amount to settle the agreement. ' +
  'Any rebate of charges you have not yet incurred is calculated using the methods set out in law ' +
  '(for many agreements an actuarial formula; some older loans use the Rule of 78). ' +
  'That statutory calculation is not the same as adding up “future interest” row by row in a simple schedule.\n\n' +
  'Figures below come from a straightforward month-by-month model using the balance, APR and payment you entered. ' +
  '“Total interest (this model)” is the sum of interest in that illustration if you pay until the balance clears — ' +
  'it will often differ from the rebate or saving shown on your lender’s settlement information.';

/** Intro for repayment schedule chart (loan/BNPL). */
export const REPAYMENT_SCHEDULE_INTRO =
  'Planning illustration from your balance, APR, minimum payment and remaining term. ' +
  'It does not replace your lender’s early settlement figure or the rebate rules under UK consumer credit law. ' +
  'How long the balance takes to clear here is sensitive to the APR you enter.\n\n' +
  'If you entered a minimum, each month uses that amount until the balance clears (the last payment may be smaller). ' +
  'With no minimum, we use the level instalment for the remaining term.';
