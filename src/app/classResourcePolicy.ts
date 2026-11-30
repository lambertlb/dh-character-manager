export function normalizeManualDiceCount(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const count = Math.max(0, Math.floor(value));
  return Number.isSafeInteger(count) ? count : null;
}



export const FAVOR_STARTING_BALANCE = 3;
export const FAVOR_MAXIMUM = 6;

export function normalizeFavor(value: number): number | null {
  return Number.isFinite(value) ? Math.min(FAVOR_MAXIMUM, Math.max(0, Math.floor(value))) : null;
}
