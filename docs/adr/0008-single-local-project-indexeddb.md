# One local project in IndexedDB, `.airjam` bundles for sharing

There's no backend and no project list: a single project autosaves to IndexedDB, and moving work around is done with `.airjam` zip bundles (project JSON + imported originals; built-in kits by id). Opening a bundle replaces the current project, so it prompts to export first. Gesture settings, one-hand mode, focus and training wheels are global preferences, not per project.
