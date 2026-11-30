import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const BUILD_VIEW_FILES = [
  'src/app/views/levelingView.ts',
  'src/app/views/classView.ts',
  'src/app/views/heritageView.ts',
  'src/app/views/traitsView.ts',
  'src/app/views/equipmentView.ts',
  'src/app/views/domainCardsView.ts',
  'src/app/views/experiencesView.ts',
  'src/app/views/customContentView.ts',
];

function readSource(path: string): string {
  return readFileSync(path, 'utf8');
}

test('build and editing views do not use scalar storage, derived owners, or handwritten scalar addresses', () => {
  for (const path of BUILD_VIEW_FILES) {
    const source = readSource(path);
    assert.doesNotMatch(source, /\bbaseValues\b/);
    assert.doesNotMatch(source, /managers\.derivedDataManager/);
    assert.doesNotMatch(source, /['"`](?:trait|combat|resource)\.[a-z_]+['"`]/);
    assert.doesNotMatch(source, /\.contributions\.(?:filter|reduce)\(/);
  }
});

test('affected scalar views consume owner read models without legacy scalar contracts', () => {
  const traits = readSource('src/app/views/traitsView.ts');
  const experiences = readSource('src/app/views/experiencesView.ts');
  const customContent = readSource('src/app/views/customContentView.ts');

  assert.match(traits, /managers\.traitsManager\.getTraitBreakdown/);
  assert.match(experiences, /managers\.experiencesManager\.getExperienceModifierBreakdown/);
  assert.match(customContent, /managers\.customContentManager\.getCustomContent\(\)/);
  assert.doesNotMatch(customContent, /managers\.characterManager\.getCustomContent/);
  assert.doesNotMatch(
    `${traits}\n${experiences}\n${customContent}`,
    /\b(?:DerivedDataTarget|EnhancementAmount|EnhancementOperation)\b/,
  );
});

test('Custom Content target controls render owner-provided short labels and submit their underlying keys', () => {
  const source = readSource('src/app/views/customContentView.ts');
  assert.match(
    source,
    /model\.fields\.targetOptions/,
    'the view should enumerate the owner-backed generated singleton options',
  );
  assert.match(source, /commitValue\('target', value\)/);
  assert.doesNotMatch(source, /const\s+\w*TARGET\w*\s*=\s*(?:\[|\{)/);
  assert.doesNotMatch(source, /optionElement\.textContent\s*=\s*optionElement\.value/);
});
