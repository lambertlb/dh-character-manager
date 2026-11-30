import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

test('build-view breakdown contracts expose scalar contributions only', () => {
  const directory = mkdtempSync(join(tmpdir(), 'dhcm-build-breakdown-contract-'));
  const probe = join(directory, 'build-breakdown-contract-probe.ts');
  const root = process.cwd();

  writeFileSync(probe, `
    import type {
      ExperienceModifierBreakdown,
      PersistedEnhancementContribution,
      PersistedMulticlassSlotContribution,
      TraitBreakdown,
    } from '${join(root, 'src/app/types.ts')}';

    declare const trait: TraitBreakdown;
    declare const experience: ExperienceModifierBreakdown;
    const traitContributions: PersistedEnhancementContribution[] = trait.contributions;
    const levelingContributions: PersistedEnhancementContribution[] = trait.levelingContributions;
    const externalContributions: PersistedEnhancementContribution[] = trait.externalContributions;
    const experienceContributions: PersistedEnhancementContribution[] = experience.contributions;

    const marker: PersistedMulticlassSlotContribution = {
      id: 'multiclass',
      sourceKind: 'leveling',
      sourceId: 'multiclass',
      profileId: 'primary',
      kind: 'multiclass-slot',
      value: 1,
      duration: 'until_removed',
    };

    // @ts-expect-error non-scalar multiclass markers are not trait breakdown entries
    trait.contributions.push(marker);
    // @ts-expect-error non-scalar multiclass markers are not Experience breakdown entries
    experience.contributions.push(marker);

    void traitContributions;
    void levelingContributions;
    void externalContributions;
    void experienceContributions;
  `);

  try {
    const result = spawnSync(
      './node_modules/.bin/tsc',
      [
        '--noEmit',
        '--strict',
        '--allowImportingTsExtensions',
        '--moduleResolution',
        'bundler',
        '--module',
        'ESNext',
        '--target',
        'ES2022',
        '--lib',
        'ES2022,DOM',
        probe,
      ],
      { cwd: root, encoding: 'utf8' },
    );

    assert.equal(result.status, 0, result.stderr || result.stdout);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
