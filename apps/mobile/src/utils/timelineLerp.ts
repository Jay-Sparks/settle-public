import type { MonthlySnapshot } from '@debtwise/core';

/** Sample total debt at a given month index (piecewise linear between knots). */
export function balanceAtMonth(timeline: MonthlySnapshot[], month: number): number {
  if (timeline.length === 0) return 0;
  const last = timeline[timeline.length - 1]!;
  if (month >= last.month) return last.totalBalance;
  for (let i = 0; i < timeline.length - 1; i++) {
    const a = timeline[i]!;
    const b = timeline[i + 1]!;
    if (month >= a.month && month <= b.month) {
      if (b.month === a.month) return a.totalBalance;
      const u = (month - a.month) / (b.month - a.month);
      return a.totalBalance + u * (b.totalBalance - a.totalBalance);
    }
  }
  return timeline[0]!.totalBalance;
}

export function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

/**
 * Dense month samples with lerped totalBalance for chart morphing.
 */
export function lerpTimelines(
  a: MonthlySnapshot[],
  b: MonthlySnapshot[],
  tRaw: number
): MonthlySnapshot[] {
  const t = easeOutCubic(tRaw);
  if (a.length === 0) return b;
  if (b.length === 0) return a;
  const maxM = Math.max(
    a[a.length - 1]!.month,
    b[b.length - 1]!.month,
    1
  );
  const out: MonthlySnapshot[] = [];
  const step = maxM > 120 ? 2 : 1;
  for (let m = 0; m <= maxM; m += step) {
    const v0 = balanceAtMonth(a, m);
    const v1 = balanceAtMonth(b, m);
    out.push({
      month: m,
      totalBalance: Math.round((v0 + (v1 - v0) * t) * 100) / 100,
      debts: [],
    });
  }
  if (out[out.length - 1]!.month < maxM) {
    const v0 = balanceAtMonth(a, maxM);
    const v1 = balanceAtMonth(b, maxM);
    out.push({
      month: maxM,
      totalBalance: Math.round((v0 + (v1 - v0) * t) * 100) / 100,
      debts: [],
    });
  }
  return out;
}

export function lerpNumber(a: number, b: number, tRaw: number): number {
  const t = easeOutCubic(tRaw);
  return a + (b - a) * t;
}
