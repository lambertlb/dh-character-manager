import { sha256 } from '@noble/hashes/sha2.js';
import type { SourceDigest } from './types.ts';

export function sha256Hex(bytes: Uint8Array): string {
  return Array.from(sha256(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Exact operative text bound to its owning record, independent of source filenames. */
export function assertSourceTextFingerprint(context: string, text: string, expected: string): void {
  const bytes = new TextEncoder().encode(JSON.stringify([context, text.replace(/\s+/gu, ' ').trim()]));
  if (sha256Hex(bytes) !== expected) throw new Error(`${context}: rules fingerprint mismatch`);
}

export function createSourceDigest(): SourceDigest {
  return Object.freeze({
    async sha256(bytes: Uint8Array): Promise<string> {
      return sha256Hex(bytes);
    },
  });
}
