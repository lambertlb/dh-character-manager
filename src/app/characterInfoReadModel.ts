import type {
  AppManagers,
  ClassPackReadModelClass,
  ClassPackReadModelSubclass,
  HeritagePackReadModelAncestry,
  HeritagePackReadModelCommunity,
  HeritagePackReadModelFeature,
  CharacterInfoClassReferenceReadModel,
  CharacterInfoHeritageReadModel,
  CharacterInfoIdentityReadModel,
  CharacterInfoReadModel,
} from './types';

type CharacterInfoOwners = Pick<
  AppManagers,
  | 'characterManager'
  | 'classManager'
  | 'heritageManager'
  | 'levelingManager'
  | 'notesManager'
  | 'packManager'
>;

function readOptionalText(value: string | undefined): string | null {
  const text = value?.trim() ?? '';
  return text || null;
}

function findSelectedClass(
  owners: CharacterInfoOwners,
): ClassPackReadModelClass | null {
  const classId = owners.classManager.getSnapshot().primary.classId;
  return classId
    ? owners.packManager.getClassPackReadModel().classes.find((entry) => entry.id === classId) ?? null
    : null;
}

function findSelectedSubclass(
  selectedClass: ClassPackReadModelClass | null,
  owners: CharacterInfoOwners,
): ClassPackReadModelSubclass | null {
  const subclassId = owners.classManager.getSnapshot().primary.subclassId;
  return subclassId
    ? selectedClass?.subclasses.find((entry) => entry.id === subclassId) ?? null
    : null;
}

function findSelectedAncestries(owners: CharacterInfoOwners): HeritagePackReadModelAncestry[] {
  const selectedIds = new Set(owners.heritageManager.getSelectedAncestryIds());
  return owners.packManager.getHeritagePackReadModel().ancestries
    .filter((entry) => selectedIds.has(entry.id));
}

function findSelectedCommunity(owners: CharacterInfoOwners): HeritagePackReadModelCommunity | null {
  const communityId = owners.heritageManager.getSelectedCommunityId();
  return communityId
    ? owners.packManager.getHeritagePackReadModel().communities.find((entry) => entry.id === communityId) ?? null
    : null;
}

function findSelectedAncestryFeatures(
  owners: CharacterInfoOwners,
  ancestries: HeritagePackReadModelAncestry[],
): HeritagePackReadModelFeature[] {
  const selectedIds = new Set(owners.heritageManager.getSnapshot().selectedAncestryFeatureIds);
  return ancestries.flatMap((ancestry) => ancestry.features)
    .filter((feature) => selectedIds.has(feature.id));
}

function createIdentityReadModel(
  owners: CharacterInfoOwners,
  primaryProfileId: string,
  selectedClass: ClassPackReadModelClass | null,
  selectedSubclass: ClassPackReadModelSubclass | null,
  ancestries: HeritagePackReadModelAncestry[],
  community: HeritagePackReadModelCommunity | null,
): CharacterInfoIdentityReadModel {
  return {
    name: owners.characterManager.getSnapshot().document.metadata.name,
    portrait: owners.notesManager.getNotes(primaryProfileId).portrait,
    level: owners.levelingManager.getSnapshot().level,
    className: selectedClass?.name ?? null,
    subclassName: selectedSubclass?.name ?? null,
    ancestryNames: ancestries.map((entry) => entry.name),
    communityName: community?.name ?? null,
  };
}

function createHeritageReadModel(
  owners: CharacterInfoOwners,
  ancestries: HeritagePackReadModelAncestry[],
  community: HeritagePackReadModelCommunity | null,
): CharacterInfoHeritageReadModel {
  return {
    ancestries,
    community,
    selectedAncestryFeatures: findSelectedAncestryFeatures(owners, ancestries),
    communityFeature: community?.feature ?? null,
    transformation: owners.packManager.getHeritagePackReadModel().transformations?.find(
      (entry) => entry.id === owners.heritageManager.getSnapshot().transformationId,
    ) ?? null,
  };
}

function createClassReferenceReadModel(
  selectedClass: ClassPackReadModelClass | null,
  selectedSubclass: ClassPackReadModelSubclass | null,
): CharacterInfoClassReferenceReadModel {
  return {
    classDescription: readOptionalText(selectedClass?.description),
    classOverviewText: readOptionalText(selectedClass?.overviewText),
    subclassDescription: readOptionalText(selectedSubclass?.description),
    subclassFoundationFeatureText: readOptionalText(selectedSubclass?.foundationFeatureText),
    classFeatures: selectedClass?.features.filter((feature) => feature.kind === 'feature') ?? [],
  };
}

export function createCharacterInfoReadModel(owners: CharacterInfoOwners): CharacterInfoReadModel {
  const profiles = owners.characterManager.getPlayState().profiles;
  const primaryProfileId = profiles.find((profile) => profile.kind === 'character')?.id;
  if (!primaryProfileId) throw new Error('Character Info requires a primary character profile.');
  const notes = owners.notesManager.getNotes(primaryProfileId);
  const selectedClass = findSelectedClass(owners);
  const selectedSubclass = findSelectedSubclass(selectedClass, owners);
  const ancestries = findSelectedAncestries(owners);
  const community = findSelectedCommunity(owners);

  return {
    character: createIdentityReadModel(owners, primaryProfileId, selectedClass, selectedSubclass, ancestries, community),
    description: readOptionalText(notes.description),
    heritage: createHeritageReadModel(owners, ancestries, community),
    classReference: createClassReferenceReadModel(selectedClass, selectedSubclass),
  };
}
