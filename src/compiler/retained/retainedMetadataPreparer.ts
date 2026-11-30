import type {
  RetainedMetadataPreparer, PrepareRetainedMetadataInput, CheckRetainedMetadataInput,
  RetainedDisplayPlanOwner,
} from '../contracts/retained';
import type { SourceInterpretationDriver } from '../driver/SourceInterpretationDriver';
import type { SourceDigest } from '../normalization/types';
import type { RecordReconstructionResult } from '../contracts/records';
import { projectRetainedMetadata, parseRetainedBytes, retainedBytes, validateRetainedSourceOwner, validateRetainedCanonicalTarget, validateRetainedDisplayOwner } from './retainedMetadataValidation';
import { retainedFingerprint, retainedSourceText } from './retainedFingerprint';
import { sourcePartKey } from '../reconstruction/recordIdentity';
import { boundText, readReviewedLiteral } from '../merging/metadataBindings';
import { stableStructuralEqual } from '../../app/managers/structuralEquality';

function bytesEqual(left: Uint8Array, right: Uint8Array): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}
function originalDisplayCopy(
  owner: RetainedDisplayPlanOwner, destination: string, value: string,
  reconstruction: RecordReconstructionResult,
): string {
  if (owner.fingerprintRecipe !== 'original-circle-list-prefixes') return value;
  const paths = ['runtimeActions[id=unstoppable].sourceText', 'runtimeActions[id=ranger-s-focus].sourceText'];
  if (!paths.includes(destination)) return value;
  const parts = reconstruction.sourceParts.get(sourcePartKey(owner.source))!;
  if (value !== parts.text) throw new Error('Invalid original action display owner');
  return retainedSourceText(parts, owner);
}
function compareDisplays(
  owner: RetainedDisplayPlanOwner, original: ReadonlyMap<string, string>,
  reconstruction: RecordReconstructionResult, driver: SourceInterpretationDriver,
): void {
  const row = { sourceId: owner.source.sourceId, recordSet: owner.source.recordSet,
    recordId: owner.source.localId!, target: owner.target, sourceBindings: owner.sourceBindings };
  for (const binding of owner.sourceBindings) {
    validateRetainedDisplayOwner(binding, owner, reconstruction, driver);
    const value = binding.source ? boundText(binding, reconstruction) : readReviewedLiteral(binding, row, reconstruction, driver);
    if (originalDisplayCopy(owner, binding.destination, value, reconstruction) !== original.get(binding.destination)) {
      throw new Error('Retained display differs from original');
    }
  }
}
async function verifySource(
  input: PrepareRetainedMetadataInput, projection: Awaited<ReturnType<typeof projectRetainedMetadata>>,
  digest: SourceDigest, driver: SourceInterpretationDriver,
): Promise<void> {
  for (const [index, supplied] of projection.result.metadata.owners.entries()) {
    const owner = projection.plan.find(plan => stableStructuralEqual(plan.target, supplied.target))!;
    const parts = validateRetainedSourceOwner(owner, input.reconstruction, driver);
    validateRetainedCanonicalTarget(owner, supplied, input.reconstruction);
    const hash = await retainedFingerprint(parts, owner, digest);
    if (hash !== supplied.sourceFingerprint) throw new Error('Retained source fingerprint mismatch');
    compareDisplays(owner, projection.displays[index], input.reconstruction, driver);
  }
}

export function createRetainedMetadataPreparer(
  driver: SourceInterpretationDriver, digest: SourceDigest, implementationSha256: string,
): RetainedMetadataPreparer {
  if (!/^[a-f0-9]{64}$/u.test(implementationSha256)) throw new Error('Invalid trusted implementation digest');
  const configured = structuredClone(driver);
  return Object.freeze({
    async prepare(input: PrepareRetainedMetadataInput) {
      const projection = await projectRetainedMetadata(input, configured, digest, implementationSha256);
      await verifySource(input, projection, digest, configured);
      return projection.result;
    },
    async check(input: CheckRetainedMetadataInput): Promise<void> {
      const { result } = await projectRetainedMetadata(input, configured, digest, implementationSha256);
      parseRetainedBytes(input.preparedMetadataBytes);
      parseRetainedBytes(input.releaseInventoryBytes);
      if (!bytesEqual(input.preparedMetadataBytes, retainedBytes(result.metadata))
        || !bytesEqual(input.releaseInventoryBytes, retainedBytes(result.inventory))) {
        throw new Error('Stale retained build input; run npm run prepare:retained');
      }
    },
  });
}
