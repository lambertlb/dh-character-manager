function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, nestedValue) => {
    if (!nestedValue || typeof nestedValue !== 'object' || Array.isArray(nestedValue)) {
      return nestedValue;
    }

    return Object.fromEntries(
      Object.entries(nestedValue as Record<string, unknown>)
        .sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey)),
    );
  });
}

export function stableStructuralEqual(left: unknown, right: unknown): boolean {
  return stableStringify(left) === stableStringify(right);
}
