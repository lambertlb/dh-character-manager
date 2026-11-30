import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function readSource(path: string): string {
  return readFileSync(path, 'utf8');
}

test('printable sheet declares only the owner interfaces it consumes', () => {
  const source = readSource('src/app/views/characterSheetView.ts');

  assert.match(source, /export type CharacterSheetPrintOwners = Pick<\s*AppManagers,/);
  assert.match(source, /characterSheetManager\.getPrimaryReadModel\(\)/);
  assert.match(source, /domainCardsManager\.getLoadoutCards\(\)/);
  assert.match(source, /createCharacterInfoReadModel\(managers\)/);
});

test('printable and file-action consumers do not bypass owner read and persistence boundaries', () => {
  const runtimeSource = readSource('src/app/views/characterSheetView.ts');
  const settingsSource = readSource('src/app/views/settingsView.ts');
  const printSource = runtimeSource.slice(runtimeSource.indexOf('export function createCharacterSheetPrintTarget'));

  assert.doesNotMatch(
    printSource,
    /\bbaseValues\b|getBaseScalarValue|getDerivedScalarValue|getScalarBreakdown|derivedDataManager/,
  );
  assert.doesNotMatch(printSource, /document\.build|document\.runtime|contributions\.(?:filter|reduce)/);
  assert.match(settingsSource, /settingsManager\.importCharacterFromFile\(file\)/);
  assert.match(settingsSource, /settingsManager\.exportCurrentCharacter\(\)/);
  assert.doesNotMatch(settingsSource, /characterManager\.(?:importCharacterFromFile|exportCurrentCharacter)/);
});

test('print presentation excludes shared interactive info controls through the generic print boundary', () => {
  const styles = readSource('src/styles/app.css');
  const printStyles = styles.slice(styles.indexOf('@media print'));

  assert.match(
    printStyles,
    /\.runtime-sheet-print-target\s+\.app-info-control\s*\{[^}]*display:\s*none\s*!important;/s,
  );
});

test('print presentation leaves runtime resource tracks blank for paper marking', () => {
  const styles = readSource('src/styles/app.css');
  const printStyles = styles.slice(styles.indexOf('@media print'));

  assert.match(
    printStyles,
    /\.runtime-sheet-print-target\s+\.runtime-sheet-mark-filled\s*\{[^}]*background:\s*#fffdf7\s*!important;/s,
  );
  assert.match(
    printStyles,
    /\.runtime-sheet-print-target\s+\.runtime-sheet-track-summary\s+\.runtime-sheet-field-value\s*\{[^}]*display:\s*none\s*!important;/s,
  );
});
