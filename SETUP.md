# TaskFlow v1.7.0 — Cloud Notebook (UAT)

This update is deliberately limited to Notebook. Existing task, project, calendar and daily planner code, storage schema, and OAuth callback remain unchanged from the existing v1.6.1 full deployment. That build's baseline is the saved Sprint 1.5.24 source; the exact current production repository revision could not be verified. Compare before replacing production.

## Required Firebase configuration (before production)

1. Open the existing Firebase project's console. Authentication > Sign-in method > enable Google. Ensure the authorized domains include your actual TaskFlow deployment domain and preview domain used in UAT. Use the same Google account on all devices. Authentication is for Notebook; the rest of TaskFlow remains on its existing storage implementation.
2. In Firestore > Rules, copy ONLY the match block in FIRESTORE_RULES_ADD_ONLY.txt into the existing match /databases/{database}/documents block. Do NOT replace the rest of the rules. Review existing broad and overlapping match rules: Firestore allows a request if ANY overlapping rule grants it, so an open wildcard can defeat the owner-only Notebook rule. Use the Firebase rules simulator or emulator to check owner read/write succeeds, unauthenticated reads/writes fail, and access from a different account to the owner's path fails. Do not store personal data until those tests pass. Do not alter existing application rules blindly.
3. Deploy the index.html and oauth-callback.html to a separate Vercel preview first. The JS is already embedded; no extra JS tag needed. Keep existing project settings. A preview pointed at the existing Firebase project shares the original tasks/calendar backend; don't modify production task data from a test preview.
4. Open Notebook. Click Sign in with Google. Wait for **Cloud synced**. Create a sample note. Wait for Cloud synced again before closing.
5. On a second device/browser, open the same deployment and sign in with the same Google account. Confirm the test note appears, edit in the other device, verify both see the change, test checklist state and moves/pins/trash/restore.
6. Use a separate test Google account and verify it cannot see or change the first account's cloud notes. Ensure the app switches to device-only local notes after sign-out and no previous account's cloud notes remain displayed.
7. Once security and UAT pass, deploy to the normal production domain.
8. To migrate old device-local notes, sign in to the new Notebook on the original device and click Copy local notes. Existing cloud IDs are preserved and conflicting IDs skipped; original local data stays intact. Do this for each device with local-only notes. Export local notes first for independent backup.

## Storage design

Firestore: taskflowNotebookUsers/{uid}/records/{recordId}; folders and notes have their own record IDs. Same-note concurrent edits are last-write-wins; editing different notes updates independent documents. Default folders appear on each account. Sign-out returns to device-only Notebook storage (localStorage tf160_notebook). Cloud notes are not automatically written into that localStorage key. The user explicitly initiates copy of local notes to the authenticated account.

Real-time snapshot listeners update the visible note list. Writes are debounced 650ms. The cloud editor shows pending changes, sync errors, retry and an acknowledged cloud-synced status. The first cloud load requires a server snapshot; there is no durable offline cloud cache or background service worker in this release. Keep the tab open until Cloud synced, use Export notes for backup, and do not rely on unsent edits surviving a browser close. Same-note editing on two devices at once is not collaborative text editing. Popup Google sign-in is the initial implementation; test actual mobile browsers before relying on it.

## Validation and status

JavaScript syntax, module installation smoke test and simulated write-queue unit test pass. Live Firebase authentication, database permissions, browser behavior and cross-device UAT have NOT been verified in this workspace. The current production deployment and database rules have not been changed.

Existing Firebase TaskFlow workspace document permissions also require separate review before storing sensitive data in existing modules.
