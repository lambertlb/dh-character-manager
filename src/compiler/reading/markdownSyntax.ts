/** Decode only after Markdown syntax/delimiters have been recognized. */
export function decodeSourceText(text: string): string {
  return text.replace(/\\([\\`*_\[\]<>|#>+\-.])/gu, '$1');
}
export function tableCells(line: string): string[] {
  if (!/(?:^|[^\\])(?:\\\\)*\|$/u.test(line)) throw new Error('Missing table closing delimiter');
  const cells: string[] = []; let pending = ''; let escaped = false;
  for (const character of line.slice(1, -1)) {
    if (character === '|' && !escaped) { cells.push(decodeSourceText(pending.trim())); pending = ''; }
    else pending += character;
    escaped = character === '\\' && !escaped;
  }
  cells.push(decodeSourceText(pending.trim())); return cells;
}
export async function* sourceLines(chunks: AsyncIterable<string>): AsyncIterable<{ text: string; line: number }> {
  let pending = ''; let line = 0;
  for await (const chunk of chunks) {
    pending += chunk;
    let end = pending.indexOf('\n');
    while (end >= 0) {
      yield { text: pending.slice(0, end), line: ++line };
      pending = pending.slice(end + 1); end = pending.indexOf('\n');
    }
  }
  if (pending) throw new Error('Normalized source requires a final newline');
}
