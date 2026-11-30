import { assertSourceTextFingerprint } from '../normalization/sourceDigest';
import type { PackStanceRecord, PackStanceRuntimeRule } from '../contracts/model';
import type { ReconstructedPackRecord } from '../contracts/records';
import type { DeepReadonly, StaticCharacterScalarKey } from '../../app/types';
import { CharacterScalarDefinition as Scalar } from '../../app/scalars/scalarDefinitions.generated.ts';
import { nameSlug } from './recordIdentity';

function fixed(targets: readonly StaticCharacterScalarKey[], operation: 'add' | 'subtract', value: number): PackStanceRuntimeRule {
  return { kind: 'fixed', effects: targets.map(target => ({ type: 'modifier', target, operation, amount: { kind: 'fixed', value } })) };
}

// Fingerprints bind normalized imported text to its reviewed structural identity.
// Revised formulations require review; display text is always retained from import.
const STANCE_REFERENCE_ID = 'martial-stances';
const STANCE_REFERENCE_FINGERPRINT = '7a6b2f8b8e8c05e8c9d81512a93f1d266d2ee6efab8b900c32ded8e4b702e862';
const FLOW_CARD_ID = 'subclass-martial-artist-mastery-limit-breaker-flow-state';
const FLOW_CARD_FINGERPRINT = '36e1d4e5d444acce28f2027dd1e2a5efbb4f1aa8d73a269e3a0cdaccf8cb2b3b';
const STANCE_RUNTIME_RULES: ReadonlyMap<string, PackStanceRuntimeRule> = new Map([
  ['martial-stances:favored', { kind: 'trait_damage' }],
  ['martial-stances:reliable', fixed([Scalar.COMBAT_ATTACK_ROLL.key], 'add', 1)],
  ['martial-stances:aggressive', fixed([Scalar.COMBAT_EVASION.key], 'subtract', 1)],
  ['martial-stances:anchored', fixed([Scalar.COMBAT_MAJOR_DAMAGE_THRESHOLD.key, Scalar.COMBAT_SEVERE_DAMAGE_THRESHOLD.key], 'add', 2)],
]);

export function readStanceFlowStateCardId(subclassId: string, rows: readonly DeepReadonly<ReconstructedPackRecord>[]): string | undefined {
  if (subclassId !== 'martial-artist') return undefined;
  const subclass = rows.find(row => row.collection === 'subclasses' && row.record.id === subclassId);
  if (subclass?.collection !== 'subclasses') return undefined;
  const matches = rows.flatMap(row => row.collection === 'cards' && row.record.cardType === 'subclass'
    && row.record.id === FLOW_CARD_ID && row.record.subclassId === subclassId
    && subclass.record.upgradeCardIds.includes(row.record.id) ? [row.record] : []);
  if (matches.length !== 1) throw new Error(`${subclassId}: ${matches.length ? 'ambiguous' : 'missing'} Flow State upgrade.`);
  assertSourceTextFingerprint(subclassId + ':' + FLOW_CARD_ID, matches[0].text, FLOW_CARD_FINGERPRINT);
  return matches[0].id;
}

export function readStanceReference(sectionId: string, text: string): PackStanceRecord[] | undefined {
  if (sectionId === STANCE_REFERENCE_ID) assertSourceTextFingerprint(sectionId, text, STANCE_REFERENCE_FINGERPRINT);
  const lines = text.split('\n');
  const marker = lines.indexOf('STANCE FEATURES');
  if (marker === -1) return undefined;

  const stances: PackStanceRecord[] = [];
  let tier = 0;
  let heading: string | undefined;
  let body: string[] = [];
  const save = () => {
    if (heading === undefined) return;
    const rule = body.join('\n').trim();
    if (!rule) throw new Error('Missing stance rule text');
    const runtime = sectionId === STANCE_REFERENCE_ID ? STANCE_RUNTIME_RULES.get(sectionId + ':' + nameSlug(heading)) : undefined;
    stances.push({ id: sectionId + ':' + nameSlug(heading), name: heading, tier, text: rule, ...(runtime ? { runtime } : {}) });
    heading = undefined;
    body = [];
  };

  for (const line of lines.slice(marker + 1)) {
    const tierHeading = /^TIER ([1-4])$/u.exec(line);
    if (tierHeading) {
      save();
      if (Number(tierHeading[1]) !== tier + 1) throw new Error('Invalid stance tier order');
      tier += 1;
    } else if (tier) {
      if (/^[\p{L}][\p{L}'’ -]+:$/u.test(line)) {
        save();
        heading = line.slice(0, -1);
      } else {
        body.push(line);
      }
    }
  }
  save();
  if (new Set(stances.map(stance => stance.id)).size !== 16
    || [1, 2, 3, 4].some(value => stances.filter(stance => stance.tier === value).length !== 4)) {
    throw new Error('Expected 16 unique stances across four tiers');
  }
  return stances;
}
