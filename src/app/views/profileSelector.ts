import type { CharacterProfile } from '../types';

interface ProfileSelectorOptions {
  profiles: readonly CharacterProfile[];
  selectedProfileId: string;
  action: string;
  getOptionText: (profile: CharacterProfile) => string;
  onChange: (profileId: string) => void;
}

export function createProfileSelector(options: ProfileSelectorOptions): HTMLElement | null {
  if (options.profiles.length < 2) return null;
  const label = document.createElement('label');
  label.className = 'profile-selector-field';
  const labelText = document.createElement('span');
  labelText.className = 'custom-content-editor-label';
  labelText.textContent = 'Profile';
  const select = document.createElement('select');
  select.className = 'custom-content-editor-input profile-selector';
  select.dataset.action = options.action;
  select.value = options.selectedProfileId;
  for (const profile of options.profiles) {
    const option = document.createElement('option');
    option.value = profile.id;
    option.textContent = options.getOptionText(profile);
    option.selected = profile.id === options.selectedProfileId;
    select.append(option);
  }
  select.addEventListener('change', () => options.onChange(select.value));
  label.append(labelText, select);
  return label;
}

export function getProfileSelectorLabel(profile: CharacterProfile): string {
  return profile.kind === 'character' ? 'Character' : (profile.label ?? profile.id);
}
