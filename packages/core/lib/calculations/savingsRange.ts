/**
 * Unified savings-range derivation.
 *
 * Consumer Duty asymmetry review flagged that the app was presenting
 * three-bucket savings ranges (best / realistic / stress) derived two
 * different ways in two different places:
 *   - SmartRefinance: derived from three modelled lifecycle scenarios.
 *   - OptimisationSummary opportunity card: derived by multiplying a single
 *     modelled `interestSaved` by a 0.7 constant. This was not defensible.
 *
 * This module is the single entry point for any surface that wants to show
 * "how much could I save?" in user-facing copy. It will not manufacture a
 * range from a single point estimate — callers must either supply three
 * modelled scenarios (genuine range), a single modelled value (point
 * estimate, never dressed as a range), or nothing (unavailable).
 */

export type SavingsRangeSource = 'lifecycle' | 'point' | 'unavailable';

export type SavingsRangeBucket = {
  value: number;
  label: string;
};

export type SavingsRangeResult =
  | {
      kind: 'range';
      best: SavingsRangeBucket;
      realistic: SavingsRangeBucket;
      stress: SavingsRangeBucket;
      source: 'lifecycle';
      /** Per-surface note on what assumptions the range was computed under. */
      footnote: string;
    }
  | {
      kind: 'point';
      value: number;
      /** Short caveat required when showing a single number without a range. */
      caveat: string;
      source: 'point';
    }
  | {
      kind: 'unavailable';
      /** Copy to show in place of a number (empty state). */
      message: string;
      source: 'unavailable';
    };

/** Input with three modelled scenario outcomes (SmartRefinance). */
export type LifecycleRangeInput = {
  kind: 'lifecycleScenarios';
  scenarios: Array<{ name: string; savings: number }>;
  footnote?: string;
};

/** Input with a single modelled savings value (OptimisationSummary opportunity). */
export type PointRangeInput = {
  kind: 'pointEstimate';
  interestSavedVsMinimums: number;
  /** Non-fabricated. If unknown, leave undefined and we render as point only. */
  monthsSavedVsMinimums?: number;
  caveat?: string;
};

/** Explicit unavailable signal (e.g. scenarios absent or input too noisy). */
export type UnavailableRangeInput = {
  kind: 'unavailable';
  message?: string;
};

export type SavingsRangeInput =
  | LifecycleRangeInput
  | PointRangeInput
  | UnavailableRangeInput;

const DEFAULT_LIFECYCLE_FOOTNOTE =
  'Modelled under three ways things could play out for this option.';
const DEFAULT_POINT_CAVEAT =
  'This is a single modelled figure — actual savings depend on whether you qualify and stick to the plan.';
const DEFAULT_UNAVAILABLE =
  'Not enough data to model savings for this option yet.';

function clampNonNegative(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n;
}

/**
 * Canonical mapping from SmartRefinance lifecycle scenario names to the three
 * user-facing buckets. Order matters: by name, not by array index, because
 * the engine may re-order scenarios in the future.
 */
function mapLifecycleScenarios(
  scenarios: Array<{ name: string; savings: number }>
): { ideal: number; once: number; multiple: number } | null {
  const byName = new Map<string, number>();
  for (const s of scenarios) {
    byName.set(s.name, s.savings);
  }
  const ideal = byName.get('ideal');
  const once = byName.get('rollover_once');
  const multiple = byName.get('rollover_multiple');
  if (
    ideal == null ||
    once == null ||
    multiple == null ||
    !Number.isFinite(ideal) ||
    !Number.isFinite(once) ||
    !Number.isFinite(multiple)
  ) {
    return null;
  }
  return { ideal, once, multiple };
}

export function deriveSavingsRange(input: SavingsRangeInput): SavingsRangeResult {
  if (input.kind === 'unavailable') {
    return {
      kind: 'unavailable',
      message: input.message ?? DEFAULT_UNAVAILABLE,
      source: 'unavailable',
    };
  }

  if (input.kind === 'lifecycleScenarios') {
    const mapped = mapLifecycleScenarios(input.scenarios);
    if (!mapped) {
      return {
        kind: 'unavailable',
        message: DEFAULT_UNAVAILABLE,
        source: 'unavailable',
      };
    }
    return {
      kind: 'range',
      best: { value: clampNonNegative(mapped.ideal), label: 'Best case' },
      realistic: {
        value: clampNonNegative(mapped.once),
        label: 'Realistic',
      },
      stress: {
        value: clampNonNegative(mapped.multiple),
        label: 'Stress case',
      },
      source: 'lifecycle',
      footnote: input.footnote ?? DEFAULT_LIFECYCLE_FOOTNOTE,
    };
  }

  // kind === 'pointEstimate' — deliberately does NOT fabricate a range.
  const v = clampNonNegative(input.interestSavedVsMinimums);
  if (v < 1) {
    return {
      kind: 'unavailable',
      message: DEFAULT_UNAVAILABLE,
      source: 'unavailable',
    };
  }
  return {
    kind: 'point',
    value: v,
    caveat: input.caveat ?? DEFAULT_POINT_CAVEAT,
    source: 'point',
  };
}
