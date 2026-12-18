# TaskFlow v1.8.0 - Unified Google sign-in (UAT)
Replace only the existing root index.html. Keep all other repository files.
Existing Firestore owner-only rules must remain published. Do not revert to public permissions.
The entrance requires the authorized Google account and the first verified task document snapshot before displaying the workspace. This is intentionally online-first. Local browser data still exists in localStorage; this is not encrypted device storage. Use a trusted personal browser profile.
The Notebook uses the same Firebase Auth instance. Its old login/sign-out buttons are hidden, and the main header has Sign out. The Notebook empty-state error text is reset on load. Existing Firebase document and Notebook record paths are unchanged.
Before deployment, keep independent backups. Test owner login, denied second account, existing task count, Notebook read/write and cross-device update. Never edit existing tasks until verified. Live Firebase and mobile tests still required. Existing task sync uses a single document with last-write-wins behavior.
