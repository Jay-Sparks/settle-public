import type { ScenarioCardModel } from '@debtwise/core';

/** Scenario row for comparison (mirrors engine metrics; `timeSaved` = months vs baseline). */
export type ScenarioResult = {
  name: string;
  payoffDate: string;
  totalInterest: number;
  monthsToPayoff: number;
  monthlyPayment?: number;
  timeSaved: number;
  interestSaved: number;
};

export type StrategyContext = {
  scenarios: ScenarioResult[];
  baseline: ScenarioResult;
};

export type ScenarioKind = 'overpay' | 'roundups' | 'roundups-plus-overpay';

export type ScenarioResultWithKind = ScenarioResult & {
  id: string;
  kind: ScenarioKind;
};

export type StrategySummaryInputs = {
  extraMonthly: number;
  roundupsMonthly?: number;
  /** When fixed overpayments begin (for copy). */
  overpaymentStartLabel: string;
};

export type StrategySummaryPayload = {
  headline: string;
  body: string;
  tradeOffs: string[];
  highlighted: ScenarioResultWithKind;
};

function kindFromScenarioId(id: string): ScenarioKind {
  if (id === 'roundups') return 'roundups';
  if (id === 'roundups-plus-overpay') return 'roundups-plus-overpay';
  return 'overpay';
}

/** Map engine card model to the summary scenario shape (baseline excluded by caller). */
export function scenarioCardToResult(
  model: ScenarioCardModel
): ScenarioResultWithKind {
  const m = model.metrics;
  return {
    id: model.id,
    kind: kindFromScenarioId(model.id),
    name: model.title,
    payoffDate: m.payoffDate,
    totalInterest: m.totalInterest,
    monthsToPayoff: m.monthsToPayoff,
    monthlyPayment: m.monthlyPayment,
    timeSaved: m.timeSavedMonths,
    interestSaved: m.interestSaved,
  };
}

/**
 * Pick one non-baseline scenario to surface in the summary layer.
 * Primary: highest interestSaved. Tie-break: highest timeSaved (months), then id.
 */
export function selectHighlightedScenario(
  scenarios: ScenarioResultWithKind[]
): ScenarioResultWithKind | null {
  if (scenarios.length === 0) return null;
  const sorted = [...scenarios].sort((a, b) => {
    if (b.interestSaved !== a.interestSaved)
      return b.interestSaved - a.interestSaved;
    if (b.timeSaved !== a.timeSaved) return b.timeSaved - a.timeSaved;
    return a.id.localeCompare(b.id);
  });
  return sorted[0];
}

function pickHeadline(
  highlighted: ScenarioResultWithKind,
  baseline: ScenarioResult,
  alternatives: ScenarioResultWithKind[]
): string {
  const minMonths = Math.min(...alternatives.map((a) => a.monthsToPayoff));
  const countMin = alternatives.filter(
    (a) => a.monthsToPayoff === minMonths
  ).length;
  if (
    highlighted.monthsToPayoff === minMonths &&
    countMin === 1 &&
    minMonths < baseline.monthsToPayoff
  ) {
    return 'This could lead to the fastest payoff in this model';
  }

  return 'This option could reduce your interest the most in this model';
}

function actionPhrase(
  kind: ScenarioKind,
  inputs: StrategySummaryInputs
): string {
  const ex = Math.round(inputs.extraMonthly);
  const ru = Math.round(inputs.roundupsMonthly ?? 0);
  const start = inputs.overpaymentStartLabel;
  if (kind === 'roundups') {
    if (ru > 0) return `using roundups (~£${ru}/month)`;
    return 'using roundups';
  }
  if (kind === 'roundups-plus-overpay') {
    if (ru > 0 && ex > 0) {
      return `using roundups (~£${ru}/month) and overpaying £${ex}/month from ${start}`;
    }
    if (ru > 0) return `using roundups (~£${ru}/month) with extra payments`;
    if (ex > 0) return `overpaying £${ex}/month from ${start}`;
    return 'roundups plus overpayments';
  }
  if (kind === 'overpay') {
    if (ex > 0) return `overpaying £${ex}/month from ${start}`;
    return 'adding extra monthly payments';
  }
  return 'this path';
}

/**
 * Short headline + supporting line (non-directive; illustrative copy).
 */
export function generateSummary(
  scenario: ScenarioResultWithKind,
  baseline: ScenarioResult,
  alternatives: ScenarioResultWithKind[],
  inputs: StrategySummaryInputs
): { headline: string; body: string } {
  const headline = pickHeadline(scenario, baseline, alternatives);
  const action = actionPhrase(scenario.kind, inputs);

  const ts = Math.round(scenario.timeSaved);
  const is = Math.round(scenario.interestSaved);

  let body: string;
  if (is > 0 && ts > 0) {
    body = `Based on your inputs, ${action} could help you finish about ${ts} month${ts === 1 ? '' : 's'} sooner and save about £${is} in interest compared to your current plan (in this model).`;
  } else if (is > 0 && ts <= 0) {
    body = `Based on your inputs, ${action} could save about £${is} in interest compared to your current plan (in this model).`;
  } else if (is <= 0 && ts > 0) {
    body = `Based on your inputs, ${action} could help you finish about ${ts} month${ts === 1 ? '' : 's'} sooner in this model, with a different interest total than your current plan.`;
  } else {
    body = `Based on your inputs, ${action} may change payoff timing and interest compared to your current plan in this model — see the figures below.`;
  }

  return { headline, body };
}

export function tradeOffBullets(kind: ScenarioKind): string[] {
  switch (kind) {
    case 'roundups':
      return ['Passive contribution from spending — no extra budget needed'];
    case 'roundups-plus-overpay':
      return ['Combines effortless roundups with intentional overpayments'];
    case 'overpay':
      return ['Requires consistent extra monthly payments in this model'];
    default:
      return [];
  }
}

/**
 * Full summary: highlighted scenario + headline + body + trade-offs.
 */
export function buildStrategySummary(
  baselineModel: ScenarioCardModel,
  alternativeModels: ScenarioCardModel[],
  inputs: StrategySummaryInputs
): StrategySummaryPayload | null {
  const baseline = scenarioCardToResult(baselineModel);
  const alternatives = alternativeModels.map(scenarioCardToResult);

  const highlighted = selectHighlightedScenario(alternatives);
  if (!highlighted) return null;

  const { headline, body } = generateSummary(
    highlighted,
    baseline,
    alternatives,
    inputs
  );

  return {
    headline,
    body,
    tradeOffs: tradeOffBullets(highlighted.kind),
    highlighted,
  };
}
