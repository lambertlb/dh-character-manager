import { CharacterScalarDefinition } from '../../app/scalars/scalarDefinitions.generated.ts';
import type { PackFeatureActionRecord } from '../../app/types';
import { assertSourceTextFingerprint } from '../normalization/sourceDigest';

/** Scoped reviewed lifecycle; rules text is supplied by the imported feature action. */
export function readAdvancingActionDie(text: string, ownerId: string): PackFeatureActionRecord['advancingDie'] {
  if (ownerId !== 'guardian-unstoppable:unstoppable') return;
  assertSourceTextFingerprint(ownerId, text, '21d11bfea0c02f9f35b28caf91d4aa351ed60f39d77d93223f2e7b838800734b');
  return { target: CharacterScalarDefinition.COMBAT_DAMAGE.key,
    dieSizesByLevel: [{ level: 1, dieSize: 4 }, { level: 5, dieSize: 6 }] };
}
