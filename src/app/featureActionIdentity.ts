export interface SubsystemTrainingSourceIdentity {
  profileId: string;
  moduleId: string;
  optionId: string;
  boxId: string;
}

export function createSubsystemTrainingSourceId(identity: SubsystemTrainingSourceIdentity): string {
  return `selection:${[identity.profileId, identity.moduleId, identity.optionId, identity.boxId]
    .map((value) => encodeURIComponent(value))
    .join(':')}`;
}
