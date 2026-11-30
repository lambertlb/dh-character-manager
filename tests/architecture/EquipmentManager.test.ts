import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

test('EquipmentManager requires its eligibility, derived, and enhancement owners at construction', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/EquipmentManager.ts'), 'utf8');
  const options = source.match(/interface EquipmentManagerOptions \{([\s\S]*?)\n\}/)?.[1] ?? '';

  assert.notEqual(options, '');
  assert.match(options, /derivedDataManager: IDerivedDataManager;/);
  assert.match(options, /enhancementManager: IEnhancementManager;/);
  assert.match(options, /classManager: Pick<IClassManager, 'getSnapshot'>;/);
  assert.match(options, /levelingManager: Pick<ILevelingManager, 'getCurrentTier'>;/);
  assert.match(options, /packManager: Pick<IPackManager, 'getClassPackReadModel'>;/);
  assert.doesNotMatch(options, /(?:classManager|derivedDataManager|enhancementManager|levelingManager|packManager)\?:/);
  assert.match(source, /readonly #derivedDataManager: IDerivedDataManager;/);
  assert.match(source, /readonly #enhancementManager: IEnhancementManager;/);
  assert.match(source, /this\.#derivedDataManager = derivedDataManager;/);
  assert.match(source, /this\.#enhancementManager = enhancementManager;/);
  assert.match(source, /this\.#classManager = classManager;/);
  assert.match(source, /this\.#levelingManager = levelingManager;/);
  assert.match(source, /this\.#packManager = packManager;/);
});

test('EquipmentManager has no silent missing-owner behavior', () => {
  const source = readFileSync(join(ROOT, 'src/app/managers/EquipmentManager.ts'), 'utf8');

  assert.doesNotMatch(source, /if \(!this\.#(?:classManager|derivedDataManager|enhancementManager|levelingManager|packManager)\)/);
  assert.doesNotMatch(source, /this\.#(?:classManager|derivedDataManager|enhancementManager|levelingManager|packManager)\?\./);
  assert.doesNotMatch(source, /this\.#(?:classManager|derivedDataManager|enhancementManager|levelingManager|packManager)\s*\?\?/);
  assert.doesNotMatch(
    source,
    /this\.#(?:classManager|derivedDataManager|enhancementManager|levelingManager|packManager)\s*(?:&&|\?)\s*this\.#(?:classManager|derivedDataManager|enhancementManager|levelingManager|packManager)/,
  );
});
