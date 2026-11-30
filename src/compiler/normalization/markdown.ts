export const normalizationFormatVersion = 2;
export function escapeSource(text: string): string {
  return text.replace(/\\/gu, '\\\\')
    .replace(/[`*_\[\]<>|#>]/gu, '\\$&')
    .replace(/^([+-])(?=\s)/u, '\\$1')
    .replace(/^(\d+)\.(?=\s)/u, '$1\\.');
}

export function escapeTableHeaderLabel(text: string): string {
  return text === '@pages' ? '\\@pages' : escapeSource(text);
}

export function sourceBlock(text: string, prefix = ''): string {
  return `${prefix}${text}\n\n`;
}

export function tableRow(cells: readonly string[]): string {
  return `| ${cells.map(escapeSource).join(' | ')} |\n`;
}
