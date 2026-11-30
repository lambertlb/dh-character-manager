import type { CapturedSourceParts } from '../contracts/source';
import type { RetainedReleaseOwner,RetainedFingerprintRecipe } from '../contracts/retained';
import type { SourceDigest } from '../normalization/types';

function assertPrefixPosition(parts: CapturedSourceParts, offset: number, prior: number): void {
  if (!Number.isInteger(offset) || offset <= prior || offset >= parts.text.length) {
    throw new Error('Invalid original list prefix offsets');
  }
  if (parts.text.slice(offset, offset + 2) !== '• ' || (offset > 0 && parts.text[offset - 1] !== ' ')) {
    throw new Error('Invalid original list prefix position');
  }
}

function originalPrefixText(parts: CapturedSourceParts): string {
  const offsets = parts.unorderedListPrefixOffsets;
  if (!offsets?.length) throw new Error('Missing original list prefix facts');
  let prior = -1;
  const chunks: string[] = [];
  for (const offset of offsets) {
    assertPrefixPosition(parts, offset, prior);
    chunks.push(parts.text.slice(prior + 1, offset), '◦');
    prior = offset;
  }
  return chunks.join('') + parts.text.slice(prior + 1);
}

export function retainedSourceText(parts: CapturedSourceParts, owner: RetainedReleaseOwner): string {
  return owner.fingerprintRecipe === 'original-circle-list-prefixes' ? originalPrefixText(parts) : parts.text;
}

export async function retainedFingerprint(
  parts: CapturedSourceParts, owner: RetainedReleaseOwner, digest: SourceDigest,
): Promise<string> {
  return 'sha256:' + await retainedPartFingerprint(parts,owner.fingerprintRecipe,digest);
}
export async function retainedPartFingerprint(parts:CapturedSourceParts,recipe:RetainedFingerprintRecipe,digest:SourceDigest):Promise<string> {
  const text=recipe==='original-circle-list-prefixes'?originalPrefixText(parts):parts.text;
  return canonicalSourceFingerprint(text,digest);
}
export async function canonicalSourceFingerprint(text:string,digest:SourceDigest):Promise<string> {
  const hash=await digest.sha256(new TextEncoder().encode(text.normalize('NFKC').replace(/\s+/gu,' ').trim()));
  if(typeof hash!=='string'||!/^[a-f0-9]{64}$/u.test(hash))throw Error('Invalid retained source digest');
  return hash;
}
