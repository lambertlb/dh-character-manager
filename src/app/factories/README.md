# Canonical object factories

This directory is the approved production location for canonical persisted-object
factories when an object cannot safely be created by its owning manager command.

Current Phase 3 boundary:

- Character documents are created and imported through `CharacterManager`.
- Domain slices are created or mutated through their owner manager commands and
  stored through `ICharacterStorageManager`.
- No standalone persisted-object factory is currently required. Add one here
  only when an owner command is not the safe creation boundary.
