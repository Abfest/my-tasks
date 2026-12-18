# TaskFlow v1.6.1 — Full Notebook deployment

This package is a complete static TaskFlow deployment based on the most recent saved source package available in this workspace (Sprint 1.5.24, November 17, 2026). The exact current production GitHub revision was not available. Compare this baseline to your deployed source before replacing it; preserve any newer production changes.

## Files

- index.html — full existing TaskFlow application with Notebook code embedded. No separate JS file is needed.
- oauth-callback.html — original Google Calendar OAuth callback, unchanged.
- RELEASE_NOTES.md — this document.

## Install

1. Back up production source (create a Git branch or tag) and use the existing TaskFlow backup function.
2. Extract this ZIP.
3. On a new GitHub branch, upload the extracted files at the same location as the current TaskFlow index.html and oauth-callback.html. Retain any additional configuration or unrelated project files.
4. Do not upload a second Notebook script or add a script tag if you used the separate module earlier. This package already includes Notebook.
5. Commit the changes and allow Vercel to build a preview deployment. Review UAT before merging into the production branch.
6. Existing Vercel project settings and production origin remain unchanged.

## Included

- Notebook tab within the existing TaskFlow navigation.
- Quick note on Home.
- Custom notebooks, rich text, checklists, note search, pinning, trash and restore.
- Focus mode, responsive layout, dark mode.
- Note export and merge import.
- Open the existing Add Task dialog with note title and text; confirmation/save required. Tasks may use existing Firebase/cloud storage.
- Original app functions and task/calendar storage schema preserved; known Home quick navigation indices corrected.
- No sample notes are seeded in this deployment.

## Storage and limitations

Notes are stored in localStorage using a separate key (tf160_notebook), not the existing Firebase workspace document. Notes do not automatically sync across browsers/devices. Export notes separately from the existing TaskFlow backup. The private hosted demo has isolated data and does not automatically transfer.

Do not use the deployment preview for private or production records before reviewing access control. Existing TaskFlow Firebase integration is retained from the baseline, so a preview using a live backend can read/write the existing workspace. Do not save test tasks or calendar events on a preview connected to production; isolate its backend or use a network-disabled test environment.

Attachments, secure cross-device Notebook sync, direct project linking, and note-to-calendar event creation remain future work.

## Validation

- JavaScript syntax checks passed for all three script blocks.
- Embedded notebook module is byte-for-byte equivalent (ignoring enclosing whitespace) to the smoke-tested add-on.
- Structural smoke test passed: original navigation DOM order, original navigation handler, no initial data writes, duplicate module protection, and Home quick capture installation.
- Browser UAT, production source comparison, and production cloud sync validation remain outstanding.
- The live Vercel application has not been changed.
