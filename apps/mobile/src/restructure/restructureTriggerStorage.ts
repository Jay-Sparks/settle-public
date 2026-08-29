import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RestructureTriggerId } from '@debtwise/core';

const DASHBOARD_VISITS_KEY = '@settle/dashboardVisitCount';
const COOLDOWN_KEY = '@settle/restructureTriggerCooldowns';

export async function getDashboardVisitCount(): Promise<number> {
  const raw = await AsyncStorage.getItem(DASHBOARD_VISITS_KEY);
  const n = raw ? parseInt(raw, 10) : 0;
  return Number.isFinite(n) ? n : 0;
}

/** Each time the user focuses the dashboard tab — second focus onward allows prompts. */
export async function incrementDashboardVisitCount(): Promise<number> {
  const prev = await getDashboardVisitCount();
  const next = prev + 1;
  await AsyncStorage.setItem(DASHBOARD_VISITS_KEY, String(next));
  return next;
}

export async function readRestructureTriggerCooldowns(): Promise<
  Partial<Record<RestructureTriggerId, number>>
> {
  const raw = await AsyncStorage.getItem(COOLDOWN_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Partial<Record<RestructureTriggerId, number>>;
  } catch {
    return {};
  }
}

export async function recordRestructureTriggerCooldown(
  id: RestructureTriggerId,
  at: number = Date.now()
): Promise<void> {
  const cur = await readRestructureTriggerCooldowns();
  cur[id] = at;
  await AsyncStorage.setItem(COOLDOWN_KEY, JSON.stringify(cur));
}
