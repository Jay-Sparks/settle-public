import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuditRecord } from '@debtwise/core';

const KEY = 'strategy:lastAudit:v1';

let lastInMemory: AuditRecord | null = null;

export async function saveStrategyAudit(record: AuditRecord): Promise<void> {
  lastInMemory = record;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    // Best-effort for MVP.
  }
}

export async function loadStrategyAudit(): Promise<AuditRecord | null> {
  if (lastInMemory) return lastInMemory;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuditRecord;
    lastInMemory = parsed;
    return parsed;
  } catch {
    return null;
  }
}

export function getStrategyAuditInMemory(): AuditRecord | null {
  return lastInMemory;
}

