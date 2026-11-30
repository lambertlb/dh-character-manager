import type { AppView } from './types';

export const APP_VIEWS: AppView[] = [
  {
    id: 'settings',
    label: 'Settings',
    title: 'Settings',
    description: 'Configure app behavior, packs, imports, exports, and character file actions.',
  },
  {
    id: 'leveling',
    label: 'Leveling',
    title: 'Leveling',
    description: 'Track level state, advancement choices, and advancement history.',
    placeholderPurpose: 'This screen will guide level progression, advancement picks, and level-based validation.',
  },
  {
    id: 'class-subclass',
    label: 'Class / Subclass',
    title: 'Class / Subclass',
    description: 'Choose and review your class identity, subclass, and class features.',
    placeholderPurpose: 'This screen will collect class selections, subclass choices, and class feature details.',
  },
  {
    id: 'ancestry-community',
    label: 'Ancestry / Community',
    title: 'Ancestry / Community',
    description: 'Manage ancestry, community, and related starting choices.',
    placeholderPurpose: 'This screen will capture ancestry, community, and related starting options.',
  },
  {
    id: 'traits',
    label: 'Traits',
    title: 'Traits',
    description: 'Assign traits and review validation or future guidance.',
    placeholderPurpose: 'This screen will assign trait values and explain any trait-based guidance or validation.',
  },
  {
    id: 'equipment',
    label: 'Equipment',
    title: 'Equipment',
    description: 'Review weapons, armor, inventory, and equipped loadout.',
    placeholderPurpose: 'This screen will manage inventory, equipment choices, and equipped loadout details.',
  },
  {
    id: 'domains-cards',
    label: 'Domains / Cards',
    title: 'Domains / Cards',
    description: 'Browse domains, cards, and future card selection workflows.',
    placeholderPurpose: 'This screen will show available domains, cards, and future card selection workflows.',
  },
  {
    id: 'experiences',
    label: 'Experiences',
    title: 'Experiences',
    description: 'Track character-authored Experiences and related advancement requests.',
    placeholderPurpose: 'This screen will manage starting Experiences and Experience-related leveling requests.',
  },
  {
    id: 'custom-content',
    label: 'Custom Content',
    title: 'Custom Content',
    description: 'Define custom weapons, armor, items, and effects that do not come from the active pack.',
    placeholderPurpose: 'This screen will manage character-owned custom equipment and enhancement-shaped effects.',
  },
  {
    id: 'notes-background',
    label: 'Notes / Background',
    title: 'Notes / Background',
    description: 'Capture session highlights, reminders, and character background.',
    placeholderPurpose: 'This screen will hold session highlights, reminders, and character background details.',
  },
  {
    id: 'summary-sheet',
    label: 'Summary / Sheet',
    title: 'Summary / Sheet',
    description: 'Show the assembled character sheet and play-focused summary.',
    placeholderPurpose: 'This screen will present the assembled character sheet and play-focused summary.',
  },
  {
    id: 'class-features',
    label: 'Companion',
    title: 'Companion',
    description: 'Review attached profiles and linked class feature rules.',
  },
];

export const DEFAULT_VIEW_ID = APP_VIEWS[0]?.id ?? 'settings';
