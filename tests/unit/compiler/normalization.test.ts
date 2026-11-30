import test from 'node:test';
import assert from 'node:assert/strict';

import { createSourceNormalizer } from '../../../src/compiler/normalization/normalizeSource.ts';
import type { SourceInterpretationDriver } from '../../../src/compiler/driver/SourceInterpretationDriver.ts';
import type { ExtractedPage, PdfTextExtractor } from '../../../src/compiler/normalization/types.ts';

const bytes = new Uint8Array([37, 80, 68, 70]);
const driver: SourceInterpretationDriver = {
  schemaVersion: 2, rulesVersion: '2.0',
  sources: [
    { id: 'rules', role: 'rules', developmentPath: 'unused.pdf' },
    { id: 'sheets', role: 'characterSheets', developmentPath: 'unused.pdf' },
  ],
  parser: {
    rulesSourceId: 'rules',
    topLevelHeadings: { transformations: 'TRANSFORMATIONS', equipment: 'EQUIPMENT' },
    recordSets: [{ key: 'weapons', source: 'rules', region: 'equipment',
      locator: 'weaponTableRows', idRule: 'nameSlug', emits: 'weapons',
      headers: ['Name', 'Trait', 'Feature'] },
    { key: 'tieredWeapons', source: 'rules', region: 'equipment',
      locator: 'weaponTableRows', idRule: 'nameSlug', emits: 'weapons',
      headers: ['Name', 'Trait', 'Range', 'Damage', 'Burden', 'Feature'] },
    { key: 'wheelchairs', source: 'rules', region: 'equipment',
      locator: 'wheelchairTableRows', idRule: 'nameSlug', emits: 'weapons',
      headers: ['Name', 'Tier', 'Trait', 'Range', 'Damage', 'Burden', 'Feature'] },
    { key: 'armor', source: 'rules', region: 'equipment',
      locator: 'armorTableRows', idRule: 'nameSlug', emits: 'armor',
      headers: ['Name', 'Thresholds', 'Score', 'Feature'] },
    { key: 'loot', source: 'rules', region: 'equipment', locator: 'lootTableRows',
      idRule: 'nameSlug', emits: 'items', header: 'ROLL Loot description' },
    { key: 'advancement', source: 'sheets', region: 'wholeDocument',
      locator: 'advancementTierRows', idRule: 'tierNumber', emits: 'advancement.tiers',
      checklistMarker: 'Choose two options from the list below' }],
  },
  identity: { slugRule: 'source name slug', reviewedIds: [], joinKey: 'collection + parent + id',
    rules: {} },
};

function item(text: string, x: number, y: number, width = text.length * 4, size = 10) {
  return { text, transform: [size, 0, 0, size, x, y] as const,
    width, height: size, direction: 'ltr' as const };
}

function page(pageNumber: number, items: ExtractedPage['items'], width = 600, height = 800): ExtractedPage {
  return { pageNumber, width, height, items };
}

function fake(pages: readonly ExtractedPage[], events: string[] = []): PdfTextExtractor {
  return { async *extract() {
    try {
      for (const entry of pages) { events.push(`pull:${entry.pageNumber}`); yield entry; }
    } finally { events.push('closed'); }
  } };
}

async function output(extractor: PdfTextExtractor, sourceId = 'rules'): Promise<string> {
  let markdown = '';
  for await (const chunk of createSourceNormalizer(extractor, driver).normalize({ sourceId, bytes })) {
    markdown += chunk;
  }
  return markdown;
}

test('stream emits versioned source identity, clean Markdown, repaired prose and completion after empty page', async () => {
  const markdown = await output(fake([
    page(1, [item('TRANSFORMATIONS', 30, 750, 130, 14), item('DEMIGOD', 30, 720, 80, 12),
      item('TRANSFORMATION FEATURES', 35, 705, 200, 11),
      item('Gifted:', 30, 690, 40, 11), item('T o transform ﬁelds /period.tab', 80, 690)]),
    page(2, []),
  ]));
  assert.match(markdown, /^# rules\n> source: rules\n> role: rules\n> driver-rules: 2\.0\n> format: 2\n> normalization: 5\n> sha256: [a-f0-9]{64}\n\n/u);
  assert.match(markdown, /## TRANSFORMATIONS/u);
  assert.match(markdown, /### DEMIGOD/u);
  assert.match(markdown, /#### TRANSFORMATION FEATURES/u);
  assert.match(markdown, /##### Gifted:/u);
  assert.match(markdown, /To transform fields\./u);
  assert.match(markdown, /> complete: 2\n$/u);
});

test('two-column prose can continue left to right while a right panel heading starts a separate block', async () => {
  const left = Array.from({ length: 8 }, (_, index) => item(`left prose line ${index}`, 30, 150 - index * 14));
  const right = Array.from({ length: 8 }, (_, index) => item(`right prose line ${index}`, 297, 750 - index * 14));
  const joined = await output(fake([page(1, [...left, ...right])]));
  assert.match(joined, /left prose line 7 right prose line 0/u);
  const separate = await output(fake([page(1, [...left,
    item('NEW PANEL', 297, 760, 95, 12), ...right])]));
  assert.match(separate, /### NEW PANEL/u);
  assert.doesNotMatch(separate, /left prose line 7 right prose line 0/u);
});

test('normalizer demands pages lazily and closes extractor when consumer returns early', async () => {
  for (const length of [2, 500]) {
    const events: string[] = [];
    const pages = Array.from({ length }, (_, index) => page(index + 1,
      [item(`Page ${index + 1} text`, 30, 700)]));
    const stream = createSourceNormalizer(fake(pages, events), driver).normalize({ sourceId: 'rules', bytes });
    const iterator = stream[Symbol.asyncIterator]();
    const header = await iterator.next();
    assert.match(header.value ?? '', /# rules/u);
    assert.deepEqual(events, []);
    await iterator.next();
    assert.deepEqual(events, ['pull:1']);
    await iterator.return?.();
    assert.deepEqual(events, ['pull:1', 'closed']);
  }
});

test('source text escapes Markdown controls reversibly without swallowing unknown glyph tokens', async () => {
  const sourceText = 'A \\ path | with *stars* [brackets] # and /unknown.tab';
  const markdown = await output(fake([page(1, [
    item(sourceText, 30, 700),
  ])]));
  const escaped = markdown.split('\n').find((line) => line.startsWith('A '));
  assert.ok(escaped);
  assert.equal(escaped.replace(/\\(.)/gu, '$1'), sourceText);
});

test('reviewed PDF font glyphs repair digits and arrows while unknown PUA remains visible', async () => {
  const markdown = await output(fake([page(1, [
    item('Digits \uE53F \uE541 \uE542 \uE543 \uE544 \uE545 \uE546 \uE547 \uE548 \uE549', 30, 700),
    item('Level 1 \uF0E0 Tier 1 unknown \uE540', 30, 680),
  ])]));
  assert.match(markdown, /Digits 0 1 2 3 4 5 6 7 8 9/u);
  assert.match(markdown, /Level 1 → Tier 1 unknown \uE540/u);
});

test('negative numeric source values keep their sign while explicit hyphen bullets remain lists', async () => {
  const markdown = await output(fake([page(1, [
    item('−1 for an easier or shorter fight', 30, 700),
    item('−2 if you add another adversary', 30, 680),
    item('- Actual bullet', 30, 650),
  ])]));
  assert.match(markdown, /\n-1 for an easier or shorter fight\n/u);
  assert.match(markdown, /\n-2 if you add another adversary\n/u);
  assert.match(markdown, /\n- Actual bullet\n/u);
  assert.doesNotMatch(markdown, /\n- 1 for an easier/u);
});

test('paragraph and list continuation across pages reaches final flush', async () => {
  const markdown = await output(fake([
    page(1, [item('The story begins', 30, 34), item('• first part', 30, 18)]),
    page(2, [item('and continues here.', 30, 770), item('then ends.', 30, 760)]),
  ]));
  assert.match(markdown, /- first part and continues here\. then ends\./u);
  assert.match(markdown, /The story begins/u);
  assert.match(markdown, /> complete: 2\n$/u);
});

test('table cells and wraps survive repeated headers and a row crossing pages', async () => {
  const header = [item('Name', 30, 710), item('Trait', 180, 710), item('Feature', 330, 710)];
  const markdown = await output(fake([
    page(1, [item('EQUIPMENT', 30, 760, 110, 14), ...header,
      item('Arcane Blade', 30, 690), item('Finesse', 180, 690)]),
    page(2, [...header.map((entry) => ({ ...entry, transform: [10, 0, 0, 10, entry.transform[4], 760] as const })),
      item('Return: it flies back', 330, 740), item('when thrown.', 330, 728),
      item('Second Blade', 30, 700), item('Instinct', 180, 700), item('Sharp', 330, 700)]),
  ]));
  assert.match(markdown, /\| Name \| Trait \| Feature \|/u);
  assert.equal((markdown.match(/\| Name \| Trait \| Feature \|/gu) ?? []).length, 1);
  assert.match(markdown, /\| Name \| Trait \| Feature \|\n\| --- \| --- \| --- \|\n\| Arcane Blade/u);
  assert.match(markdown, /\| Arcane Blade \| Finesse \| Return: it flies back when thrown\. \|/u);
  assert.match(markdown, /\| Second Blade \| Instinct \| Sharp \|/u);
});

test('sheet tier panels remain distinct and ordered without table geometry in output', async () => {
  const markdown = await output(fake([page(1, [
    item('BRAWLER', 30, 750, 85, 14),
    item('Tier 2: LEVELS 2-4', 45, 550), item('Tier 3: LEVELS 5-7', 245, 550),
    item('Tier 4: LEVELS 8-10', 445, 550),
    item('Gain a bonus', 45, 530), item('Gain another', 245, 530), item('Gain more', 445, 530),
    item('Choose two options', 45, 500), item('Choose two options', 245, 500),
    item('Choose two options', 445, 500),
    item('□ Increase a trait', 45, 480), item('□ Gain a card', 245, 480),
    item('□ Improve your Combo Die', 445, 480),
  ])]), 'sheets');
  const tier2 = markdown.indexOf('Tier 2: LEVELS 2-4');
  const tier3 = markdown.indexOf('Tier 3: LEVELS 5-7');
  const tier4 = markdown.indexOf('Tier 4: LEVELS 8-10');
  assert.ok(tier2 >= 0 && tier2 < tier3 && tier3 < tier4);
  assert.ok(tier2 < markdown.indexOf('Gain a bonus') && markdown.indexOf('Gain a bonus') < tier3);
  assert.ok(tier3 < markdown.indexOf('Gain another') && markdown.indexOf('Gain another') < tier4);
  assert.ok(tier4 < markdown.indexOf('Gain more'));
  assert.ok(markdown.indexOf('Increase a trait') < tier3);
  assert.ok(tier4 < markdown.indexOf('Improve your Combo Die'));
  assert.match(markdown, /- Increase a trait/u);
  assert.match(markdown, /- Improve your Combo Die/u);
  assert.doesNotMatch(markdown, /\| @pages \|/u);
});

test('wrapped table Name stays in its row; empty optional cell and later section survive', async () => {
  const markdown = await output(fake([page(1, [
    item('EQUIPMENT', 30, 760, 110, 14),
    item('Name', 30, 720), item('Trait', 180, 720), item('Feature', 330, 720),
    item('Enchanted', 30, 700), item('Finesse', 180, 700),
    item('Chakram', 30, 686), item('Return: flies back', 330, 686),
    item('Second Blade', 30, 660), item('Instinct', 180, 660),
    item('AFTER EQUIPMENT', 30, 610, 150, 14),
    item('This prose must survive.', 30, 585),
  ])]));
  assert.match(markdown, /\| Enchanted Chakram \| Finesse \| Return: flies back \|/u);
  assert.match(markdown, /\| Second Blade \| Instinct \|  \|/u);
  assert.match(markdown, /\| Second Blade \| Instinct \|  \|\n\n### AFTER EQUIPMENT/u);
  assert.match(markdown, /AFTER EQUIPMENT/u);
  assert.match(markdown, /This prose must survive\./u);
});

test('parallel loot headers keep their own rows and descriptions', async () => {
  const markdown = await output(fake([page(1, [
    item('LOOT', 30, 760, 100, 14),
    item('ROLL', 30, 720), item('Loot', 80, 720), item('description', 130, 720),
    item('ROLL', 330, 720), item('Loot', 380, 720), item('description', 430, 720),
    item('1-2', 30, 690), item('Rope', 80, 690), item('A coil of rope', 130, 690),
    item('3-4', 330, 690), item('Torch', 380, 690), item('A bright torch', 430, 690),
  ])]));
  assert.equal((markdown.match(/\| ROLL \| Loot \| description \|/gu) ?? []).length, 2);
  assert.match(markdown, /\| 1-2 \| Rope \| A coil of rope \|/u);
  assert.match(markdown, /\| 3-4 \| Torch \| A bright torch \|/u);
  assert.doesNotMatch(markdown, /Rope.*Torch/u);
});

test('left table rows and adjacent right prose both survive without borrowing each other', async () => {
  const markdown = await output(fake([page(1, [
    item('ROLL', 63, 724), item('LOOT', 98, 724), item('description', 163, 724),
    item('52', 70, 707), item('Magic-User’s', 96, 707),
    item('Malison', 96, 697), item('A captured spell', 161, 707),
    item('can be released.', 161, 697),
    item('GOLD', 305, 721, 55, 12),
    item('Gold measures wealth.', 305, 704),
    item('A handful is the smallest unit.', 305, 693),
  ])]));
  assert.match(markdown, /\| 52 \| Magic-User's Malison \| A captured spell can be released\. \|/u);
  assert.match(markdown, /### GOLD/u);
  assert.match(markdown, /Gold measures wealth/u);
  assert.match(markdown, /A handful is the smallest unit/u);
  assert.doesNotMatch(markdown, /\|[^\n]*Gold measures wealth/u);
});

test('tiered damage remains inside weapon cells rather than becoming headings', async () => {
  const markdown = await output(fake([page(1, [
    item('Name', 77, 638), item('Trait', 137, 638), item('Range', 191, 638),
    item('Damage', 243, 638), item('Burden', 316, 638), item('Feature', 382, 638),
    item('Revolver', 75, 621), item('Finesse', 136, 621), item('Far', 189, 621),
    item('Tier 1: d8+1 phy', 241, 621), item('Tier 2: d8+4 phy', 241, 611),
    item('Tier 3: d8+7 phy', 241, 601), item('Tier 4: d8+10 phy', 241, 591),
    item('One-Handed', 315, 621), item('Six Shot:', 380, 621),
    item('Place 6 Ammo tokens.', 411, 621),
    item('Rifle', 75, 577), item('Agility', 136, 577), item('Very Far', 189, 577),
    item('Tier 1: d8+2 phy', 241, 577), item('Two-Handed', 315, 577),
  ])]));
  assert.match(markdown, /\| Revolver \| Finesse \| Far \| Tier 1: d8\+1 phy Tier 2: d8\+4 phy Tier 3: d8\+7 phy Tier 4: d8\+10 phy \| One-Handed \| Six Shot: Place 6 Ammo tokens\. \|/u);
  assert.match(markdown, /\| Rifle \| Agility \| Very Far \| Tier 1: d8\+2 phy/u);
  assert.doesNotMatch(markdown, /^#### Tier [1-4]:/mu);
});

test('wrapped armor headers form one table with tiered thresholds and scores', async () => {
  const markdown = await output(fake([page(1, [
    item('Armor', 71, 284, 70, 12),
    item('Name', 77, 254), item('Base', 188, 263), item('Thresholds', 188, 254),
    item('Base', 261, 263), item('Score', 261, 254), item('Feature', 306, 254),
    item('Coffinwood Armor', 75, 240), item('Tier 1: 4/10', 186, 240),
    item('Tier 2: 6/15', 186, 230), item('Tier 3: 8/22', 186, 220),
    item('Tier 4: 10/31', 186, 210),
    item('Tier 1: 3', 259, 240), item('Tier 2: 4', 259, 230),
    item('Tier 3: 5', 259, 220), item('Tier 4: 6', 259, 210),
    item('Splintering:', 304, 240), item('Gain a bonus.', 344, 240),
  ])]));
  assert.match(markdown, /\| Name \| Base Thresholds \| Base Score \| Feature \|/u);
  assert.match(markdown, /\| Coffinwood Armor \| Tier 1: 4\/10 Tier 2: 6\/15 Tier 3: 8\/22 Tier 4: 10\/31 \| Tier 1: 3 Tier 2: 4 Tier 3: 5 Tier 4: 6 \| Splintering: Gain a bonus\. \|/u);
});

test('captions before later tables do not attach to prior rows and wrapped labels retain prefixes', async () => {
  const markdown = await output(fake([page(1, [
    item('Primary Weapons', 71, 680),
    item('Name', 77, 659), item('Trait', 137, 659), item('Range', 191, 659),
    item('Damage', 243, 659), item('Burden', 316, 659), item('Feature', 382, 659),
    item('Crossbow', 75, 640), item('Finesse', 136, 640), item('Far', 189, 640),
    item('Tier 1: d6 phy', 241, 640), item('Two-Handed', 315, 640), item('Quick', 380, 640),
    item('Secondary Weapons', 71, 602),
    item('Name', 77, 581), item('Trait', 137, 581), item('Range', 191, 581),
    item('Damage', 243, 581), item('Burden', 316, 581), item('Feature', 382, 581),
    item('Stake', 75, 562), item('Strength', 136, 562), item('Melee', 189, 562),
    item('Tier 1: d8 phy', 241, 562), item('One-Handed', 315, 562), item('Paired', 380, 562),
    item('Armor', 71, 520),
    item('Name', 77, 490), item('Base', 188, 499), item('Thresholds', 188, 490),
    item('Base', 261, 499), item('Score', 261, 490), item('Feature', 306, 490),
    item('Coffinwood Armor', 75, 476), item('Tier 1: 4/10', 186, 476),
    item('Tier 1: 3', 259, 476), item('Splintering', 304, 476),
  ])]));
  assert.match(markdown, /Primary Weapons/u);
  assert.match(markdown, /\| Crossbow \| Finesse \| Far \| Tier 1: d6 phy \| Two-Handed \| Quick \|/u);
  assert.match(markdown, /\nSecondary Weapons\n/u);
  assert.match(markdown, /\| Stake \| Strength \| Melee \| Tier 1: d8 phy \| One-Handed \| Paired \|/u);
  assert.match(markdown, /\nArmor\n/u);
  assert.match(markdown, /\| Name \| Base Thresholds \| Base Score \| Feature \|/u);
  assert.doesNotMatch(markdown, /\| Crossbow [^\n]*Secondary Weapons/u);
  assert.doesNotMatch(markdown, /\| Stake [^\n]*\bArmor\b/u);
});

test('offset wrapped armor label and table rows continue on next page without a repeated header', async () => {
  const markdown = await output(fake([
    page(1, [item('Name', 62, 469), item('Base', 193, 478), item('Thresholds', 174, 469),
      item('Base', 252, 478), item('Score', 248, 469), item('Feature', 292, 469),
      item('Mage Robes', 61, 455), item('4 / 10', 194, 455), item('2', 261, 455),
      item('Enchanted', 290, 455)]),
    page(2, [item('Stormthread Habit', 75, 725), item('9 / 20', 208, 725),
      item('4', 275, 725), item('Absorbing', 304, 725)]),
  ]));
  assert.match(markdown, /\| Name \| Base Thresholds \| Base Score \| Feature \|/u);
  assert.match(markdown, /\| Mage Robes \| 4 \/ 10 \| 2 \| Enchanted \|/u);
  assert.match(markdown, /\| Stormthread Habit \| 9 \/ 20 \| 4 \| Absorbing \|/u);
  assert.equal((markdown.match(/\| Name \| Base Thresholds \| Base Score \| Feature \|/gu) ?? []).length, 1);
});

test('wide paragraph after last table row ends the table before standalone consumable prose', async () => {
  const markdown = await output(fake([
    page(1, [
      item('Name', 77, 430), item('Trait', 137, 430), item('Range', 191, 430),
      item('Damage', 243, 430), item('Burden', 316, 430), item('Feature', 382, 430),
      item('Small Revolver', 75, 368, 55), item('Finesse', 136, 368), item('Far', 189, 368),
      item('Tier 1: d6 phy', 241, 368), item('One-Handed', 315, 368),
      item('Quick Shot:', 380, 368), item('Spend 2 Hope.', 420, 368),
      item('You can also make the following consumable available in a western-themed campaign:',
        71, 309, 430),
      item('Dynamite:', 82, 293), item('(Consumable)', 125, 293),
      item('You can light this dynamite and toss it within Close range.', 178, 293, 370),
      item('Targets must make a Reaction Roll.', 82, 282, 260),
    ]),
    page(2, [item('ADJACENT SEGMENTS', 305, 722, 190, 14),
      item('A colossus has adjacent segments.', 305, 707)]),
  ]));
  assert.match(markdown, /\| Small Revolver \| Finesse \| Far \| Tier 1: d6 phy \| One-Handed \| Quick Shot: Spend 2 Hope\. \|/u);
  assert.match(markdown, /\nYou can also make the following consumable available/u);
  assert.match(markdown, /Dynamite:/u);
  assert.match(markdown, /ADJACENT SEGMENTS/u);
  assert.doesNotMatch(markdown, /\| Dynamite:/u);
  assert.doesNotMatch(markdown, /\| Small Revolver[^\n]*consumable/u);
});

test('full-width model intro separates adjacent seven-column tables', async () => {
  const header = (y: number) => [item('Name', 77, y), item('Tier', 145, y),
    item('Trait', 179, y), item('Range', 230, y), item('Damage', 278, y),
    item('Burden', 335, y), item('Feature', 398, y)];
  const markdown = await output(fake([page(1, [
    ...header(620), item('Heavy-Frame Wheelchair', 75, 571, 75),
    item('4', 143, 571), item('Strength', 177, 571), item('Melee', 229, 571),
    item('d12+12 phy', 276, 571), item('Two-Handed', 333, 571), item('Heavy', 397, 571),
    item('Arcane Frame Models', 71, 524, 105),
    item('These wheelchairs have frames attuned to character magic.', 71, 508, 480),
    ...header(465), item('Arcane-Frame Wheelchair', 75, 449, 75),
    item('1', 143, 449), item('Spellcast', 177, 449), item('Far', 229, 449),
    item('d6 mag', 276, 449), item('One-Handed', 333, 449), item('Reliable', 397, 449),
  ])]));
  assert.match(markdown, /\| Heavy-Frame Wheelchair \| 4 \| Strength \| Melee \| d12\+12 phy \| Two-Handed \| Heavy \|/u);
  assert.match(markdown, /\nArcane Frame Models\n/u);
  assert.match(markdown, /These wheelchairs have frames attuned/u);
  assert.match(markdown, /\| Arcane-Frame Wheelchair \| 1 \| Spellcast \| Far \| d6 mag \| One-Handed \| Reliable \|/u);
  assert.doesNotMatch(markdown, /\| Heavy-Frame Wheelchair[^\n]*Arcane Frame Models/u);
});

test('a preceding loot table does not absorb next-page rarity prose before new table', async () => {
  const markdown = await output(fake([
    page(1, [item('ROLL', 78, 700), item('LOOT', 113, 700), item('description', 181, 700),
      item('60', 85, 680), item('Augur Relic', 111, 680), item('Reveal a clue.', 179, 680)]),
    page(2, [item('CONSUMABLES', 57, 725, 135, 11),
      item('Consumables can be used once.', 57, 708, 430),
      item('•', 62, 653), item('Common (1d12):', 71, 653),
      item('Found at a camp.', 71, 642),
      item('Found in a shop.', 71, 631),
      item('•', 311, 653), item('Rare (3d12):', 319, 653),
      item('Kept under lock and key.', 319, 642),
      item('Offered as a reward.', 319, 631),
      item('Core Set Consumables', 57, 562, 110),
      item('The table includes consumables.', 65, 545, 290),
      item('ROLL', 63, 517), item('LOOT', 98, 517), item('description', 163, 517),
      item('01', 70, 500), item('Stride Potion', 96, 500), item('Gain Agility.', 161, 500)]),
  ]));
  assert.match(markdown, /\| 60 \| Augur Relic \| Reveal a clue\. \|/u);
  assert.match(markdown, /### CONSUMABLES/u);
  assert.match(markdown, /Consumables can be used once/u);
  assert.match(markdown, /Common \(1d12\):/u);
  assert.match(markdown, /Rare \(3d12\):/u);
  assert.ok(markdown.indexOf('Rare (3d12):') < markdown.indexOf('Core Set Consumables'));
  assert.match(markdown, /\n- Rare \(3d12\):/u);
  assert.match(markdown, /Core Set Consumables/u);
  assert.match(markdown, /\| 01 \| Stride Potion \| Gain Agility\. \|/u);
  assert.doesNotMatch(markdown, /\| (?:• |Common|Found|Core Set|The table)/u);
});

test('mixed page orders full-width intro, both prose columns, bottom intro, then table', async () => {
  const left = Array.from({ length: 8 }, (_, index) => item(
    index === 1 ? 'descriptions such as the following:' : `left movement line ${index}`,
    57, 680 - index * 11, 180));
  const right = Array.from({ length: 8 }, (_, index) => item(`right evasion line ${index}`,
    305, 680 - index * 11, 180));
  const markdown = await output(fake([page(1, [
    item('A full-width introduction to wheelchairs.', 57, 730, 490),
    item('ACTION AND MOVEMENT', 57, 700, 180, 12),
    ...left,
    item('EVASION', 305, 700, 120, 12),
    ...right,
    item('Light Frame Models', 71, 430, 110),
    item('These wheelchairs use a full-width introductory paragraph.', 71, 414, 480),
    item('Name', 77, 380), item('Tier', 145, 380), item('Trait', 179, 380),
    item('Range', 230, 380), item('Damage', 278, 380),
    item('Burden', 335, 380), item('Feature', 398, 380),
    item('Light-Frame Wheelchair', 75, 360), item('1', 143, 360),
    item('Agility', 177, 360), item('Melee', 229, 360),
    item('d6 phy', 276, 360), item('One-Handed', 333, 360), item('Quick', 397, 360),
  ])]));
  const positions = [
    'A full-width introduction', 'ACTION AND MOVEMENT', 'left movement line 7',
    'EVASION', 'right evasion line 7', 'Light Frame Models',
    'These wheelchairs use a full-width', '| Name | Tier |',
  ].map((token) => markdown.indexOf(token));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.match(markdown, /left movement line 0 descriptions such as the following:/u);
  assert.doesNotMatch(markdown, /##### descriptions such as the following:/u);
  assert.match(markdown, /\| Light-Frame Wheelchair \| 1 \| Agility/u);
});

test('a prior-page table closes before a new page heading and prose', async () => {
  const markdown = await output(fake([
    page(1, [item('Name', 30, 710), item('Trait', 180, 710), item('Feature', 330, 710),
      item('Blade', 30, 690), item('Finesse', 180, 690), item('Sharp', 330, 690)]),
    page(2, [item('CONSUMABLES', 30, 725, 130, 14),
      item('Consumables can be used once.', 30, 708),
      item('Choose from the table below.', 30, 690),
      item('Name', 30, 400), item('Trait', 180, 400), item('Feature', 330, 400),
      item('Tonic', 30, 380), item('Instinct', 180, 380), item('Refresh', 330, 380)]),
  ]));
  assert.match(markdown, /\| Blade \| Finesse \| Sharp \|\n\n### CONSUMABLES/u);
  assert.match(markdown, /Consumables can be used once/u);
  assert.match(markdown, /Choose from the table below/u);
  assert.match(markdown, /\| Tonic \| Instinct \| Refresh \|/u);
  assert.doesNotMatch(markdown, /\|[^\n]*Consumables can be used once/u);
});

test('format 2 omits generated page markers but preserves literal source marker text', async () => {
  const localDriver: SourceInterpretationDriver = { ...driver,
    parser: { ...driver.parser, recordSets: [{ key: 'literal', source: 'rules', region: 'wholeDocument',
      locator: 'genericTable', idRule: 'nameSlug', emits: 'items', headers: ['Name', '@pages'] }] } };
  let markdown = '';
  for await (const chunk of createSourceNormalizer(fake([page(1, [
    item('Name', 30, 700), item('@pages', 180, 700),
    item('Literal row', 30, 680), item('source value', 180, 680),
    item('pages: literal source prose', 30, 640),
  ]), page(2, [item('AFTER TABLE', 30, 730, 130, 14),
    item('> pages: literal source paragraph', 30, 700)])]), localDriver)
    .normalize({ sourceId: 'rules', bytes })) markdown += chunk;
  assert.match(markdown, /> format: 2\n/u);
  assert.match(markdown, /\| Name \| \\@pages \|\n\| --- \| --- \|\n\| Literal row \| source value \|/u);
  assert.match(markdown, /pages: literal source prose/u);
  assert.match(markdown, /\\> pages: literal source paragraph/u);
  assert.doesNotMatch(markdown, /(?:^|\n)\s*> pages:/u);
  assert.doesNotMatch(markdown, /\| @pages \|/u);
});

test('source checklist cue and ordered markers retain list structure and notice once', async () => {
  const markdown = await output(fake([
    page(1, [item('Daggerheart © Darrington Press 2026', 18, 11),
      item('Tier 2: LEVELS 2-4', 45, 650),
      item('Choose two options from the list below', 45, 620),
      item('Gain a card.', 55, 600), item('Improve your Combo Die.', 55, 580),
      item('1. First numbered step', 45, 550), item('• Nested substep', 70, 536)]),
    page(2, [item('Daggerheart © Darrington Press 2026', 18, 11)]),
  ]), 'sheets');
  assert.equal((markdown.match(/Daggerheart © Darrington Press 2026/gu) ?? []).length, 1);
  assert.match(markdown, /- Gain a card\./u);
  assert.match(markdown, /- Improve your Combo Die\./u);
  assert.match(markdown, /1\. First numbered step/u);
  assert.match(markdown, /  - Nested substep/u);
});

test('unknown source, bad page order, extraction failure and incomplete row never emit completion', async () => {
  const tracker: string[] = [];
  const normalizer = createSourceNormalizer(fake([page(1, [])], tracker), driver);
  await assert.rejects(async () => {
    for await (const _ of normalizer.normalize({ sourceId: 'missing', bytes })) { /* consume */ }
  }, /unknown source/iu);
  assert.deepEqual(tracker, []);
  await assert.rejects(output(fake([page(2, [])])), /page order/iu);
  await assert.rejects(output({ async *extract() { throw new Error('broken PDF'); } }), /broken PDF/u);
  await assert.rejects(output(fake([page(1, [
    item('Name', 30, 700), item('Trait', 180, 700), item('Feature', 330, 700),
    item('Incomplete Blade', 30, 680),
  ])])), /Incomplete row in rules.*Name\/Trait\/Feature.*pages 1/iu);
});

test('inline word and styled damage term retain their leading prose column across the midpoint', async () => {
  for (const ending of ['to', 'd8+1']) {
    const left = Array.from({ length: 8 }, (_, index) =>
      item(`left context line ${index}`, 30, 740 - index * 14));
    const right = Array.from({ length: 8 }, (_, index) =>
      item(`right context line ${index}`, 320, 740 - index * 14));
    const markdown = await output(fake([page(1, [...left,
      item('The source clause continues', 30, 600, 248),
      item(' ', 278, 600, 4), item(ending, 284, 600, 20),
      item('', 30, 589, 0), item('inside its original paragraph.', 30, 589),
      item('', 320, 740, 0), ...right])]));
    assert.match(markdown, new RegExp(`The source clause continues ${ending.replace('+', '\\+')} inside its original paragraph\\.`));
    assert.doesNotMatch(markdown, new RegExp(`right context line 7 ${ending.replace('+', '\\+')}`));
  }
});

test('inline whitespace inherits column membership before subsequent fragments are ordered', async () => {
  const left = Array.from({ length: 8 }, (_, index) => item(`left context line ${index}`, 30, 740 - index * 14));
  const right = Array.from({ length: 8 }, (_, index) => item(`right context line ${index}`, 320, 740 - index * 14));
  const markdown = await output(fake([page(1, [...left,
    item('Inline continuation', 30, 600, 248), item(' ', 278, 600, 4),
    item('word', 284, 600, 16), item(' ', 300, 600, 3), item('tail.', 304, 600, 18),
    item('', 320, 740, 0), ...right])]));
  assert.match(markdown, /Inline continuation word tail\./u);
});

test('real same-baseline columns stay distinct after an extracted run break', async () => {
  const left = Array.from({ length: 8 }, (_, index) => item(`left context line ${index}`, 30, 740 - index * 14));
  const right = Array.from({ length: 8 }, (_, index) => item(`right context line ${index}`, 300, 740 - index * 14));
  const markdown = await output(fake([page(1, [...left,
    item('Left paragraph ends here.', 30, 600, 256),
    item('', 300, 600, 0), item('RIGHT COLUMN', 300, 600, 120, 12),
    item('', 300, 740, 0), ...right])]));
  assert.match(markdown, /Left paragraph ends here\.\n\n/u);
  assert.match(markdown, /### RIGHT COLUMN/u);
  assert.doesNotMatch(markdown, /Left paragraph ends here\. RIGHT COLUMN/u);
});

test('hollow-circle source bullets become unordered lists with intact body and order', async () => {
  const markdown = await output(fake([page(1, [
    item('◦ First benefit remains exact.', 30, 700),
    item('◦ Second benefit remains exact.', 30, 680),
    item('A circle ◦ inside prose remains literal.', 30, 650),
  ])]));
  assert.match(markdown, /- First benefit remains exact\.\n\n- Second benefit remains exact\./u);
  assert.match(markdown, /A circle ◦ inside prose remains literal\./u);
});

test('same-baseline prose columns separated by a genuine gutter remain distinct without a run reset', async () => {
  const left = Array.from({ length: 8 }, (_, index) => item(`left context line ${index}`, 30, 740 - index * 14));
  const right = Array.from({ length: 8 }, (_, index) => item(`right context line ${index}`, 320, 740 - index * 14));
  const markdown = await output(fake([page(1, [...left,
    item('Left paragraph ends here.', 30, 600, 240),
    item('RIGHT COLUMN', 320, 600, 120, 12), ...right])]));
  assert.match(markdown, /Left paragraph ends here\.\n\n/u);
  assert.match(markdown, /### RIGHT COLUMN/u);
  assert.doesNotMatch(markdown, /Left paragraph ends here\. RIGHT COLUMN/u);
});

test('contiguous source fragments join directly while explicit whitespace and real word gaps remain', async () => {
  const markdown = await output(fake([page(1, [
    item('Threshold 13/3', 30, 700, 56), item('1', 85.9997, 700, 4, 11),
    item('contin', 30, 670, 24), item('uous.', 54, 670, 20, 11),
    item('Explicit', 30, 640, 32), item(' ', 62, 640, 0), item('space.', 62, 640, 24),
    item('Real', 30, 610, 16), item('gap.', 49, 610, 16),
  ])]));
  assert.match(markdown, /Threshold 13\/31/u);
  assert.match(markdown, /continuous\./u);
  assert.match(markdown, /Explicit space\./u);
  assert.match(markdown, /Real gap\./u);
});

const sheetDriver = { ...driver, parser: { ...driver.parser, sheetLayouts: [
  { pageHeading: 'CHARACTER GUIDE', groups: [
    { headings: ['SUGGESTED TRAITS', 'INVENTORY', 'CHARACTER DESCRIPTION'] },
    { headings: ['BACKGROUND QUESTIONS', 'CONNECTIONS'] },
    { headings: ['TIER 2', 'TIER 3', 'TIER 4'] },
  ] },
  { pageHeading: 'BEASTFORM', groups: [{ tierPattern: 'TIER <number>', columnCount: 3 }] },
] } };

async function sheetOutput(items: ExtractedPage['items'], selected = sheetDriver, sourceId = 'sheets') {
  let markdown = '';
  for await (const chunk of createSourceNormalizer(fake([page(1, items)]), selected).normalize({ sourceId, bytes })) markdown += chunk;
  return markdown;
}

test('selected guide layout preserves complete paragraphs within independently ordered 3/2/3 bands', async () => {
  const rows = [item('Character guide', 30, 770)];
  for (const [headings, y] of [
    [['SUGGESTED TRAITS', 'INVENTORY', 'CHARACTER DESCRIPTION'], 730],
    [['BACKGROUND QUESTIONS', 'CONNECTIONS'], 570],
    [['Tier 2:', 'Tier 3:', 'TIER 4:'], 340],
  ] as const) {
    for (const [index, heading] of headings.entries()) {
      const x = 30 + index * 190;
      rows.push(item(heading, x, y, 100, 11),
        item(`Band ${y} panel ${index} begins`, x, y - 20, 130),
        item(`and stays with its own continuation ${index}.`, x, y - 30, 140));
    }
  }
  const markdown = await sheetOutput(rows);
  let previous = -1;
  for (const [y, count] of [[730, 3], [570, 2], [340, 3]]) {
    for (let index = 0; index < count; index++) {
      const sentence = `Band ${y} panel ${index} begins and stays with its own continuation ${index}.`;
      const position = markdown.indexOf(sentence);
      assert.ok(position > previous, sentence); previous = position;
    }
  }
});

test('external tier bands keep three complete prose columns and crossing inline fragments', async () => {
  const rows = [item('beastform', 30, 770)];
  for (const [tier, y] of [[1, 740], [2, 450]]) {
    rows.push(item(`TIER ${tier}`, 250, y, 50, 12));
    for (let index = 0; index < 3; index++) {
      const x = 30 + index * 190;
      rows.push(item(`Form ${tier} column ${index} starts`, x, y - 30, 140),
        item(' and', x + 140, y - 30, 18),
        item(`continues in column ${index}.`, x, y - 40, 140));
    }
  }
  const markdown = await sheetOutput(rows);
  let previous = -1;
  for (const tier of [1, 2]) for (let index = 0; index < 3; index++) {
    const text = `Form ${tier} column ${index} starts and continues in column ${index}.`;
    const position = markdown.indexOf(text); assert.ok(position > previous, text); previous = position;
  }
});

test('selected sheet layouts reject partial, duplicate, reversed, unaligned and multiple cues before completion', async () => {
  const valid = [item('SUGGESTED TRAITS', 30, 700), item('INVENTORY', 220, 700), item('CHARACTER DESCRIPTION', 410, 700)];
  for (const markers of [valid.slice(0, 2), [...valid, valid[1]],
    [valid[1], { ...valid[0], transform: [10, 0, 0, 10, 410, 700] as const }, { ...valid[2], transform: [10, 0, 0, 10, 30, 700] as const }],
    [valid[0], valid[1], item('CHARACTER DESCRIPTION', 410, 680)]]) {
    await assert.rejects(sheetOutput([item('Character guide', 30, 770), ...markers]), /sheet|layout|group/iu);
  }
  await assert.rejects(sheetOutput([item('Character guide', 30, 770), item('beastform', 30, 750)]), /sheet|layout/iu);
});

test('sheet layout selection leaves ordinary pages, absent groups and rules-role matching text available', async () => {
  assert.match(await sheetOutput([item('INVENTORY', 30, 700), item('Ordinary source body.', 30, 680)]), /Ordinary source body\./u);
  assert.match(await sheetOutput([item('Character guide', 30, 770), item('No layout groups on this page.', 30, 700)]), /No layout groups/u);
  assert.match(await sheetOutput([item('Character guide', 30, 770), item('INVENTORY', 30, 700)], sheetDriver, 'rules'), /INVENTORY/u);
});

test('sheet cue failures reject crossed band order and incomplete or duplicate external tier panels', async () => {
  await assert.rejects(sheetOutput([item('Character guide', 30, 770),
    item('SUGGESTED TRAITS', 30, 600), item('INVENTORY', 220, 600), item('CHARACTER DESCRIPTION', 410, 600),
    item('BACKGROUND QUESTIONS', 30, 700), item('CONNECTIONS', 320, 700),
  ]), /Reversed sheet layout bands/u);
  await assert.rejects(sheetOutput([item('beastform', 30, 770),
    item('TIER 1', 250, 740), item('Only one body column.', 30, 700),
  ]), /Incomplete sheet tier columns/u);
  await assert.rejects(sheetOutput([item('beastform', 30, 770),
    item('TIER 1', 250, 740), item('TIER 1', 250, 450),
  ]), /Duplicate sheet tier band/u);
  const invalid = { ...sheetDriver, parser: { ...sheetDriver.parser, sheetLayouts: [
    { pageHeading: 'BEASTFORM', groups: [{ tierPattern: 'TIER <number>', columnCount: 0 }] },
  ] } };
  await assert.rejects(sheetOutput([item('beastform', 30, 770)], invalid), /Invalid sheet column count/u);
});

test('selected guide header keeps a paragraph whole around a nearby title using its source gutter', async () => {
  const markdown = await sheetOutput([
    item('The introduction opens with source words', 250, 778, 230),
    item('TITLE', 30, 770, 60, 18),
    item('and continues as the same paragraph.', 280, 766, 220),
    item('Character guide', 30, 756, 120),
    item('SUGGESTED TRAITS', 30, 730, 100), item('INVENTORY', 220, 730, 100),
    item('CHARACTER DESCRIPTION', 410, 730, 100),
  ]);
  assert.match(markdown, /The introduction opens with source words and continues as the same paragraph\./u);
  assert.ok(markdown.indexOf('TITLE') < markdown.indexOf('The introduction'));
});

test('selected header gutter rejects ambiguous, overlapping and vertically separate panels while no gutter falls back', async () => {
  const groups = [item('SUGGESTED TRAITS', 30, 600), item('INVENTORY', 220, 600), item('CHARACTER DESCRIPTION', 410, 600)];
  for (const header of [
    [item('Character guide', 30, 770), item('TITLE', 30, 760), item('Middle one', 180, 770), item('Middle two', 180, 760), item('Right one', 330, 770), item('Right two', 330, 760)],
    [item('Character guide', 30, 770, 300), item('TITLE', 30, 760), item('Right one', 250, 770), item('Right two', 250, 760)],
    [item('Character guide', 30, 770), item('TITLE', 30, 760), item('Right one', 250, 700), item('Right two', 250, 690)],
  ]) await assert.rejects(sheetOutput([...header, ...groups]), /header|gutter/iu);
  assert.match(await sheetOutput([item('Character guide', 30, 770), item('TITLE', 30, 750),
    item('One paragraph', 30, 720), item('continuation.', 30, 710), ...groups]), /One paragraph continuation\./u);
});

test('wide source whitespace gutters preserve separate layout cues and complete question panels', async () => {
  const markdown = await sheetOutput([
    item('Character guide', 30, 770),
    item('SUGGESTED TRAITS', 30, 730), item('INVENTORY', 220, 730), item('CHARACTER DESCRIPTION', 410, 730),
    item('BACKGROUND QUESTIONS', 30, 570, 120), item(' ', 150, 570, 190), item('CONNECTIONS', 340, 570),
    item('First question starts', 30, 550), item('and remains complete.', 30, 540),
    item('Second question starts', 340, 550), item('and stays separate.', 340, 540),
  ]);
  assert.doesNotMatch(markdown, /BACKGROUND QUESTIONS CONNECTIONS/u);
  assert.match(markdown, /First question starts and remains complete\./u);
  assert.match(markdown, /Second question starts and stays separate\./u);
});

test('verified centered header wraps join without relaxing ordinary body or larger paragraph gaps', async () => {
  const group = [item('SUGGESTED TRAITS', 30, 730), item('INVENTORY', 220, 730), item('CHARACTER DESCRIPTION', 410, 730)];
  const left = [item('TITLE', 30, 775, 60, 18), item('Character guide', 30, 759, 120)];
  const first = item('Centered introduction opens', 220, 778, 300);
  const second = item('and finishes here.', 330, 766, 80);
  assert.match(await sheetOutput([...left, first, second, ...group]), /Centered introduction opens and finishes here\./u);
  assert.doesNotMatch(await sheetOutput([...left, first, { ...second, transform: [9, 0, 0, 9, 330, 766] as const }, ...group]), /opens and finishes/u);
  assert.doesNotMatch(await sheetOutput([...left, first, { ...second, transform: [10, 0, 0, 10, 330, 764] as const }, ...group]), /opens and finishes/u);
  assert.doesNotMatch(await sheetOutput([first, second]), /opens and finishes/u);
  for (const label of ['HEADING:', '- List entry', 'Named Feature: body']) {
    const source = await sheetOutput([...left, { ...first, text: label }, second, ...group]);
    assert.doesNotMatch(source, new RegExp(`${label.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')} and finishes`));
  }
});

const chartDriver:SourceInterpretationDriver={...driver,parser:{...driver.parser,recordSets:[...driver.parser.recordSets,{key:'chart',locator:'namedFeature',idRule:'nameSlug',emits:'classFeatures',headers:['Roll','Effect']},{key:'phase',locator:'stageFeatureHeadings',idRule:'subclassStageCard',emits:'cards',headers:['Roll','Phase','Effect']}]}};
async function chartOutput(items:ExtractedPage['items'],sourceId='rules'):Promise<string>{let result='';for await(const chunk of createSourceNormalizer(fake([page(1,items)]),chartDriver).normalize({sourceId,bytes}))result+=chunk;return result;}
const centeredChart=[item('Roll',330,710,18,9),item('Effect',370,710,30,9),item('1–3',333,679,12,9),item('First effect begins',370,685,80,9),item('and ends here.',370,674,60,9),item('4–5',333,648,12,9),item('Second effect.',370,648,70,9),item('6',337,617,4,9),item('Third effect begins',370,623,80,9),item('and ends here.',370,612,60,9),item('NEXT SECTION',330,590,90,12),item('After the chart.',330,570,70,9)];
test('numeric chart pairs centered labels to complete unequal cell paragraphs and preserves following heading',async()=>{const out=await chartOutput(centeredChart);assert.match(out,/\| 1-3 \| First effect begins and ends here\. \|/u);assert.match(out,/\| 4-5 \| Second effect\. \|/u);assert.match(out,/\| 6 \| Third effect begins and ends here\. \|/u);assert.match(out,/NEXT SECTION/u);assert.match(out,/After the chart\./u);});
test('numeric chart preserves complete Phase column, inline font fragments and trailing prose outside rows',async()=>{const out=await chartOutput([item('Roll',30,710,18,9),item('Phase',60,710,24,9),item('Effect',130,710,30,9),item('1',33,685,4,9),item('New',60,685,16,9),item('Spend a Hope',130,685,51,9),item(' to negate damage.',181,685,75,9),item('2',30,665,4,9),item('–',34,665,4,9),item('3',38,665,4,9),item('Waxing',60,665,27,9),item('+',130,665,4,9),item('2',134,665,4,9),item(' to damage.',138,665,50,9),item('Following prose.',30,638,70,9),item('It stays outside.',30,627,70,9)]);assert.match(out,/\| Roll \| Phase \| Effect \|/u);assert.match(out,/\| 1 \| New \| Spend a Hope to negate damage\. \|/u);assert.match(out,/\| 2-3 \| Waxing \| \+2 to damage\. \|/u);assert.doesNotMatch(out,/\| Following/u);assert.match(out,/Following prose\. It stays outside\./u);});
test('numeric chart uses source font pitch for small sheet cells and keeps adjacent foreign runs',async()=>{const small=centeredChart.map(i=>({...i,transform:[8,0,0,8,i.transform[4]-310,400+(i.transform[5]-710)*0.8]as const,height:8}));const out=await chartOutput([...small,item('Foreign worksheet text',285,380,90,8),item('NAME',290,350,25,6)],'sheets');assert.match(out,/First effect begins and ends here/u);assert.match(out,/Foreign worksheet text/u);assert.match(out,/NAME/u);});
test('numeric chart rejects missing and ambiguous keys rather than shifting effect text',async()=>{await assert.rejects(chartOutput(centeredChart.filter(i=>i.text!=='1–3')),/key|chart|row/i);await assert.rejects(chartOutput([...centeredChart,item('2',334,677,4,9)]),/key|chart|row/i);});

test('C8C1 normalizer delegates exact bytes to its injected digest before pulling pages', async () => {
  const seen: Uint8Array[] = [];
  const events: string[] = [];
  const digest = { async sha256(value: Uint8Array) { seen.push(value); return 'b'.repeat(64); } };
  const stream = createSourceNormalizer(fake([page(1, [])], events), driver, digest)
    .normalize({ sourceId: 'rules', bytes });
  const first = await stream[Symbol.asyncIterator]().next();
  assert.match(first.value!, new RegExp('sha256: ' + 'b'.repeat(64)));
  assert.deepEqual(seen, [bytes]);
  assert.deepEqual(events, []);
  await stream.return?.();
});

test('C8C1 invalid or rejecting digest yields no usable source header', async () => {
  for (const digest of [
    { async sha256() { return 'BAD'; } },
    { async sha256() { return new String('a'.repeat(64)) as never; } },
    { async sha256() { throw Error('digest failed'); } },
  ]) {
    const events: string[] = [];
    const stream = createSourceNormalizer(fake([page(1, [])], events), driver, digest)
      .normalize({ sourceId: 'rules', bytes });
    await assert.rejects(stream[Symbol.asyncIterator]().next(), /digest/i);
    assert.deepEqual(events, []);
  }
});


test('C8C1 portable digest matches byte/subarray vectors without WebCrypto and preserves input', async () => {
  const { createSourceDigest, sha256Hex } = await import('../../../src/compiler/normalization/sourceDigest.ts');
  const digest = createSourceDigest();
  const binary = new Uint8Array([99, 97, 98, 99, 88]);
  const before = binary.slice();
  assert.equal(sha256Hex(new Uint8Array()), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(await digest.sha256(new Uint8Array()), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(await digest.sha256(binary.subarray(1, 4)), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.deepEqual(binary, before);
  assert.equal(await digest.sha256(new TextEncoder().encode('😀')), 'f0443a342c5ef54783a111b51ba56c938e474c32324d90c3a60c9c8e3a37e2d9');
  assert.equal(await digest.sha256(new Uint8Array([0, 255, 1])), '47ffa3ea45a70b8a41c2c0825df323c00a8b7a01c1ea06083cc41dddcc001123');
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    assert.equal(await digest.sha256(new TextEncoder().encode('abc')), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'crypto', descriptor);
    else delete (globalThis as { crypto?: unknown }).crypto;
  }
});

test('configured PDF pin rejects mismatched bytes before header or extraction', async () => {
  let extracted = false;
  const pinned = { ...driver, sources: driver.sources.map(source => ({ ...source, pdfSha256: 'a'.repeat(64) })) };
  const normalizer = createSourceNormalizer({ async *extract() { extracted = true; } }, pinned,
    { async sha256() { return 'b'.repeat(64); } });
  await assert.rejects(async () => Array.fromAsync(normalizer.normalize({ sourceId: 'rules', bytes })), /pin/i);
  assert.equal(extracted, false);
});

test('normalizer extracts the private verified byte snapshot despite caller mutation during digest and header suspension', async () => {
  const caller = new Uint8Array([1, 2, 3]);
  let hashed: Uint8Array | undefined;
  let extracted: number[] | undefined;
  const normalizer = createSourceNormalizer({ async *extract(value) {
    extracted = [...value];
    yield page(1, []);
  } }, driver, { async sha256(value) {
    hashed = value;
    caller[0] = 9;
    return 'a'.repeat(64);
  } });
  const iterator = normalizer.normalize({ sourceId: 'rules', bytes: caller })[Symbol.asyncIterator]();
  await iterator.next();
  caller[1] = 8;
  await Array.fromAsync({ [Symbol.asyncIterator]: () => iterator });
  assert.notEqual(hashed, caller);
  assert.deepEqual(extracted, [1, 2, 3]);
  assert.deepEqual([...caller], [9, 8, 3]);
});

test('aborted normalization never starts extraction and closes suspended extraction on later abort', async () => {
  const abort = new AbortController();
  abort.abort();
  let pulls = 0;
  const normalizer = createSourceNormalizer({ async *extract() { pulls++; yield page(1, []); } }, driver);
  await assert.rejects(async () => Array.fromAsync(normalizer.normalize({ sourceId:'rules',bytes,signal:abort.signal })), { name:'AbortError' });
  assert.equal(pulls,0);
  const later = new AbortController();
  const events:string[]=[];
  const iterator=createSourceNormalizer(fake([page(1,[]),page(2,[])],events),driver).normalize({sourceId:'rules',bytes,signal:later.signal})[Symbol.asyncIterator]();
  await iterator.next();later.abort();
  await assert.rejects(iterator.next(),{name:'AbortError'});
  assert.deepEqual(events,[]);
});

test('source-free document normalizer recognizes structural rules and worksheet data at unfamiliar identities',async()=>{
  const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
  const {readFileSync}=await import('node:fs');
  const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
  const pages=[page(1,[item('EQUIPMENT',20,740,100,16),item('PRIMARY WEAPON TABLES',20,700,200,14),
    ...['Name','Trait','Range','Damage','Burden','Feature'].map((text,i)=>item(text,20+i*85,650,65)),
    ...['Unseen Blade','Agility','Melee','d6 phy','One-Handed',''].map((text,i)=>item(text,20+i*85,620,65))])];
  const events:string[]=[];const normalize=createSourceDocumentNormalizer(fake(pages,events),profiles,{async sha256(){return 'b'.repeat(64);}});
  const document=await normalize.normalizeDocument({sourceId:'new-runtime-id',bytes:new Uint8Array([7])});
  assert.equal(document.format,'daggerheart-rules-v2');assert.equal(document.sourceId,'new-runtime-id');
  assert.equal(document.pdfSha256,'b'.repeat(64));assert.match(document.markdown,/> format: 3/);assert.match(document.markdown,/Unseen Blade/);
  assert.deepEqual(events,['pull:1','closed']);
  const sheet=page(1,['name','heritage','strength','agility','finesse','instinct','presence','knowledge','evasion','armor','hope','stress'].map((s,i)=>item(s,20,740-i*25)));
  const result=await createSourceDocumentNormalizer(fake([sheet]),profiles,{async sha256(){return 'c'.repeat(64);}}).normalizeDocument({sourceId:'unfamiliar-sheet',bytes});
  assert.equal(result.format,'daggerheart-character-sheets-v2');
});

test('source-free normalization rejects ambiguous unsupported malformed and cancelled documents without trusting names',async()=>{
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const digest={async sha256(){return 'd'.repeat(64);}};
 for(const pages of [[],[page(1,[item('SRD.pdf',20,700),item('unstructured prose',20,650)])],
  [page(2,[item('EQUIPMENT',20,700)])],
  [page(1,[item('EQUIPMENT',20,740),item('PRIMARY WEAPON TABLES',20,700),item('Name',20,650),item('Trait',110,650),item('Range',200,650),item('Damage',290,650),item('Burden',380,650),item('Feature',470,650)]),
   page(2,['name','heritage','strength','agility','finesse','instinct','presence','knowledge','evasion','armor','hope','stress'].map((s,i)=>item(s,20,740-i*25)))]] ){
   const events:string[]=[];await assert.rejects(createSourceDocumentNormalizer(fake(pages,events),profiles,digest).normalizeDocument({sourceId:'looks-like-SRD.pdf',bytes}));assert.ok(events.includes('closed'));
 }
 const normalizer=createSourceDocumentNormalizer(fake([]),profiles,digest);
 await assert.rejects(normalizer.normalizeDocument({sourceId:'runtime',bytes:new Uint8Array()}),/bytes/);
 const abort=new AbortController();abort.abort();await assert.rejects(normalizer.normalizeDocument({sourceId:'runtime',bytes,signal:abort.signal}),{name:'AbortError'});
 for(const mutate of [(d:any)=>d.schemaVersion=2,(d:any)=>d.sources=[],(d:any)=>d.profiles.push(d.profiles[0]),(d:any)=>d.profiles[0].recordSets.push(d.profiles[0].recordSets[0]),(d:any)=>d.profiles[0].recordSets[0].source='rules',(d:any)=>d.profiles[0].role='characterSheets']){
   const invalid=structuredClone(profiles);mutate(invalid);assert.throws(()=>createSourceDocumentNormalizer(fake([]),invalid,digest),/profile|format|driver/i);
 }
});

test('source-free profile retains every inherited supported route including equipment-layout grammar',async()=>{
 const {readFileSync}=await import('node:fs');
 const current=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const original=JSON.parse(readFileSync('docs/srd-interpretation-manifest.json','utf8'));
 const routes=current.profiles.flatMap((profile:any)=>profile.recordSets.map((route:any)=>route.key));
 assert.deepEqual([...routes].sort(),original.parser.recordSets.map((route:any)=>route.key).sort());
 assert.equal(routes.length,44);
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const incomplete=structuredClone(current);incomplete.profiles[0].recordSets=incomplete.profiles[0].recordSets.filter((r:any)=>r.key!=='weapons');
 assert.throws(()=>createSourceDocumentNormalizer(fake([]),incomplete),/profile|grammar/);
});

test('document normalization snapshots runtime identity before an awaited digest without freezing caller input',async()=>{
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const caller={sourceId:'original-runtime',bytes:new Uint8Array([1,2])};let extracted:Uint8Array|undefined;
 const sheet=page(1,['name','heritage','strength','agility','finesse','instinct','presence','knowledge','evasion','armor','hope','stress'].map((s,i)=>item(s,20,740-i*25)));
 const normalizer=createSourceDocumentNormalizer({async *extract(value){extracted=value;yield sheet;}},profiles,{async sha256(){caller.sourceId='changed-runtime';caller.bytes[0]=9;return 'e'.repeat(64);}});
 const document=await normalizer.normalizeDocument(caller);
 assert.equal(document.sourceId,'original-runtime');assert.match(document.markdown,/^# original-runtime\n/);assert.deepEqual([...extracted!],[1,2]);
 assert.equal(Object.isFrozen(caller),false);assert.equal(caller.sourceId,'changed-runtime');
});

test('supported prose-only rules section is recognized without any equipment table or named core file',async()=>{
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const marker=profiles.profiles[0].recordSets.find((r:any)=>r.key==='communities').marker;
 const document=await createSourceDocumentNormalizer(fake([page(1,[item('COMMUNITIES',20,740,130,16),item('NEW VILLAGE',20,700,120,14),item(marker,20,660,140,12),item('Local Knowledge: The source describes this feature.',20,620)])]),profiles,{async sha256(){return 'f'.repeat(64);}}).normalizeDocument({sourceId:'supplement-without-equipment',bytes});
 assert.equal(document.format,'daggerheart-rules-v2');assert.match(document.markdown,/Local Knowledge/);
});

test('source-free factory rejects unknown policy fields even when undefined rather than JSON-dropping them',async()=>{
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 profiles.extra=undefined;
 assert.throws(()=>createSourceDocumentNormalizer(fake([]),profiles),/profile|format|driver/);
});

test('C3A2 normalization distinguishes unsupported format from invalid extraction with source diagnostics',async()=>{
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const digest={async sha256(){return 'a'.repeat(64);}};
 for(const [pages,code]of [[[page(1,[item('Unstructured prose',20,700)])],'unsupported-format'],[[page(2,[])],'invalid-content']] as const){
  await assert.rejects(createSourceDocumentNormalizer(fake(pages),profiles,digest).normalizeDocument({sourceId:'runtime',bytes}),(e:any)=>e.code===code&&e.sourceId==='runtime'&&e.stage==='normalize');
 }
});

test('C3A2 standalone option grammar establishes a rules contribution without a class wrapper',async()=>{
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const digest={async sha256(){return 'a'.repeat(64);}};
 const pages=[page(1,[item('NEW SHAPES',20,740,140,16),item('Choose a shape.',20,710),item('TIER 1',20,680,80,14),item('CLEVER CREATURE',20,650,140,12),item('(Fox, Newt, etc.)',20,625),item('Complete source option.',20,600)])];
 const document=await createSourceDocumentNormalizer(fake(pages),profiles,digest).normalizeDocument({sourceId:'standalone',bytes});
 assert.equal(document.format,'daggerheart-rules-v2');assert.match(document.markdown,/Choose a shape\./);
 await assert.rejects(createSourceDocumentNormalizer(fake([page(1,[item('NEW SHAPES',20,740,140,16),item('TIER 1',20,680,80,14)])]),profiles,digest).normalizeDocument({sourceId:'near-match',bytes}),(e:any)=>e.code==='unsupported-format');
});

test('C3A2 shared external-option structure stays inside an established worksheet document family',async()=>{
 const {createSourceDocumentNormalizer}=await import('../../../src/compiler/normalization/normalizeSource');
 const {readFileSync}=await import('node:fs');const profiles=JSON.parse(readFileSync('docs/compiler-format-profiles.json','utf8'));
 const sheet=page(1,['name','heritage','strength','agility','finesse','instinct','presence','knowledge','evasion','armor','hope','stress'].map((s,i)=>item(s,20,740-i*25)));
 const option=page(2,[item('NEW SHAPES',20,740,140,16),item('TIER 1',20,680,80,14),item('CLEVER CREATURE',20,650,140,12),item('(Fox, Newt, etc.)',20,625),item('Complete source option.',20,600)]);
 const result=await createSourceDocumentNormalizer(fake([sheet,option]),profiles,{async sha256(){return 'a'.repeat(64);}}).normalizeDocument({sourceId:'sheet-continuation',bytes});
 assert.equal(result.format,'daggerheart-character-sheets-v2');assert.match(result.markdown,/Complete source option\./);
});

test('contextual source fingerprint accepts whitespace normalization and rejects changed owner or rule', async () => {
 const { assertSourceTextFingerprint }=await import('../../../src/compiler/normalization/sourceDigest.ts');
 const { createHash }=await import('node:crypto');
 const hash=createHash('sha256').update(JSON.stringify(['synthetic-owner','An original synthetic rule.'])).digest('hex');
 assert.doesNotThrow(()=>assertSourceTextFingerprint('synthetic-owner','  An original\n synthetic rule. ',hash));
 assert.throws(()=>assertSourceTextFingerprint('another-owner','An original synthetic rule.',hash),/another-owner.*fingerprint/);
 assert.throws(()=>assertSourceTextFingerprint('synthetic-owner','An original revised rule.',hash),/synthetic-owner.*fingerprint/);
});
