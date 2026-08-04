# Koll på läget?

A Progressive Web App (PWA) for shared real-time counting and checklists. Create a workspace, add categories, and let everyone update together from their own device. The app UI is in Swedish.

## What it does

- **Two modes**: counter (increment/decrement with +/−) or checklist (tick off items with progress %). The mode is chosen at creation and **cannot be changed afterwards**
- Sign in with **email + password**, with Google, or try as a guest without an account
- Create named workspaces, invite members by email or a shareable invite link
- Invite flow: existing users added immediately; new users get a pending invite processed on first sign-in
- Per-workspace color avatar (deterministic from ID) for quick visual identification
- Change history: every action logged with timestamp, user, and optional comment; exportable as Excel
- "Last changed by" shown under each category and on each workspace list card
- Drag-to-reorder categories directly from the main view (edit mode)
- **Group checklist items under rubrik headings** — tap to collapse, each shows its own `3/7` progress
- **Label each item** with a short free-text tag: a person who need not have the app, a shop, a day, a room. Colour is derived from the name, so nobody picks one. Per-label progress under the list, and tapping a row filters to it. Each list names the concept itself — "Ansvarig", "Butik", "Dag"
- **Hide completed items** plus a sticky progress strip, on checklists with 5 or more items
- **Compact view** for long checklists — tighter rows, no "last changed by" line
- Reset individual categories or all at once; resets are written to the change history
- Duplicate a workspace (same structure, zeroed values)
- Archive workspaces instead of deleting; restore or permanently delete from the archived section
- Admin role: owner can promote members to co-admin
- Public share link: anyone with the link can view without signing in
- Workspace notes: shown on the list card and inside the view; included in exports
- Export as PNG image or Excel (.xlsx) with full change history
- Offline indicator banner when the device loses connectivity
- Skeleton loaders while Firestore data loads
- Haptic feedback on counter/checkbox interactions (Android)
- Install as a PWA on iPhone or Android — checks for a new version on launch and whenever the app is brought back to the foreground, then offers to update

---

## Tech stack

### Frontend

| What | Why |
|------|-----|
| **Angular 19** | Framework — standalone components, lazy-loaded routes |
| **Angular Material 19** | UI components (toolbar, buttons, dialogs, forms) — azure-blue theme |
| **Chart.js** | Horizontal bar chart for visualizing counts |
| **Angular Service Worker** | PWA support — offline caching, installable on mobile |

### Backend / Cloud

| What | Why |
|------|-----|
| **Firebase Auth** | Email + password (primary), Google Sign-in, anonymous guest sign-in |
| **Cloud Firestore** | Real-time database — all changes sync instantly across devices |
| **EmailJS** | Sends invite emails from the client |

### Hosting & CI/CD

| What | Why |
|------|-----|
| **GitHub** (`durbacken/counter`) | Source control |
| **Vercel** | Sole host — deploys automatically on every push to `main` |

---

## Architecture

```
src/
  app/
    components/
      login/              # Sign-in screen (email/password, Google, guest)
      workspace-list/     # Home screen — list, create, archive workspaces
      new-workspace/      # Create flow — name, notes, mode (mode is locked after this)
      main/               # Workspace view — counter/checkbox, edit, export
      admin/              # Settings — categories, members, invite, feature flags
      owner/              # App-level admin at /owner — all users and their activity
      join/               # Invite-link landing page (/join/:id/:token)
      chart/              # Chart.js horizontal bar chart component
      about-dialog/       # About / credits dialog
      about-page/         # Full about page (linked from dialog)
      change-history/     # Per-category change log accordion
      comment-dialog/     # Optional comment prompt after each change
      confirm-dialog/     # Reusable confirmation dialog
      share-dialog/       # Invite members + invite-link management
      tip-dialog/         # "Tipsa om appen" — share the app itself
      workspace-view/     # Public read-only view (no sign-in required)
      install-banner/     # PWA install prompt (iOS instructions / Android native)
      footer/             # Shared footer component
    guards/
      auth.guard.ts       # Redirects unauthenticated users to /login
    models/
      counter.model.ts    # Workspace, Category, UserProfile, ChangeEvent + listItems()
    services/
      auth.service.ts     # Firebase Auth — sign in, sign out, current user stream
      workspace.service.ts # Firestore CRUD — workspaces, categories, members, invite
      dev-auth.service.ts      # Dev-mode stand-in — see Local development
      dev-workspace.service.ts # Dev-mode stand-in — localStorage, no Firestore
  environments/
    environment.ts        # Firebase config (dev)
    environment.prod.ts   # Firebase config (prod) — swapped in at build time
    version.ts            # Generated at build time by scripts/set-version.mjs (gitignored)
```

### Routes

| Route | Guard | Purpose |
|-------|-------|---------|
| `/login` | — | Sign-in |
| `/` | auth | Workspace list |
| `/new/:mode` | auth | Create a workspace |
| `/workspace/:id` | auth | Counter / checklist view |
| `/workspace/:id/admin` | auth | Settings (owner + co-admins; others redirected) |
| `/view/:id` | — | Public read-only view (only when `isPublic`) |
| `/join/:id/:token` | — | Invite link; redirects via `/login` if needed |
| `/owner` | auth | App-level admin (owner emails only) |
| `/about` | — | About page |

### Data model (Firestore)

```
/users/{uid}
  email, displayName, photoURL

/workspaces/{workspaceId}
  title, ownerId, mode ('counter'|'checkbox')
  members: string[]               // uids
  memberEmails: { uid: email }    // cached for display
  admins?: string[]               // uids with co-admin rights
  categories: [{ id, name, count, checked?, isSection?, label? }]
  notes?: string
  archived?: boolean
  isPublic?: boolean
  inviteToken?: string            // grants membership to anyone with the link
  labelName?: string              // what Category.label is called in this list
  enableHistory?: boolean
  enableComments?: boolean
  lastActivityAt?: Timestamp      // stamped on every logChange
  lastActivityBy?: string         // email of last actor

  /changes/{changeId}             // subcollection
    categoryId, categoryName, changeType, previousValue, newValue
    userId, userEmail, timestamp, comment?
```

Increment/decrement/toggle use **Firestore transactions** to prevent lost updates under concurrent edits.

The `changes` subcollection is an append-only log: members may create entries and edit only the `comment` field of their own, and nobody can delete except the workspace owner.

#### Grouping (`isSection`)

A checklist group is not a separate entity. A rubrik is a row in the same ordered `categories` array with `isSection: true`, and the group is everything between it and the next section row. Consequence: **anything that counts items must filter section rows out first**, via `listItems()` in `counter.model.ts`. That covers progress %, "x av y klara", chart bars, workspace-list meta, `/owner` counts and the PNG export.

#### Labels (`label` + `labelName`)

`Category.label` is deliberately free text, not a member reference — the person responsible often does not use the app at all, and the same field equally holds a shop or a weekday. `Workspace.labelName` decides what the concept is *called* in that list, defaulting to "Etikett".

Two things follow that are easy to break:

- **Colour is derived, never chosen** (`paletteColor()` hashes the name). So a colour is always decoration on top of readable text, never the only carrier of meaning. Don't add a colour picker.
- **All copy uses the singular form** — "Per butik", "Utan dag". A user-supplied word cannot be inflected into Swedish plural correctly, so the wording is written never to need it.

Free text can fragment the per-label counts, so grouping compares via `normalizeLabel()` (case- and whitespace-insensitive) while display keeps the spelling that was typed. The dialog offers names already in use before the text field for the same reason.

A label filter **overrides collapsed rubriker but respects hide-checked**: a collapsed rubrik is structural convenience, while hide-checked is an explicit setting that shows as active in the strip. Only one label per item, on purpose.

---

## Local development

### Prerequisites

- Node.js 20+
- Access to the corporate Nexus npm registry (local `.npmrc` — not committed to git)

### Install and run

```bash
npm install
npm start
```

App runs at `http://localhost:4200`.

### ⚠️ Dev mode does not touch Firebase

In `isDevMode()`, `app.config.ts` swaps `AuthService` → `DevAuthService` and `WorkspaceService` → `DevWorkspaceService` through Angular DI:

- `DevAuthService` emits a hardcoded user immediately — no sign-in
- `DevWorkspaceService` keeps everything in `localStorage` under `dev_workspaces` / `dev_changes`

So `npm start` needs no emulator, no network, and cannot touch production data. **The flip side: local runs never exercise Firestore at all.** A green `npm start` and a green `npm run build` prove nothing about Firestore wiring — an SDK or rules problem will only show up in a deployed build. This is exactly how a duplicate-Firestore-SDK bug reached production once (see the lockfile section below).

`firebase.json`, `.firebaserc` and `firestore.rules` exist in the repo root; only `firestore.rules` is used, as the source of truth for the deployed rules.

### Build for production

```bash
npm run build
```

Output goes to `dist/counter/browser/`. The script runs `scripts/set-version.mjs` first, which writes the gitignored `src/environments/version.ts` from the git commit count and short SHA, shown in the about dialog as `build <count> · <sha>`.

Note that hosts do a **shallow clone**, so the commit count is not a stable sequence there — the build number can jump around, and has gone *down* between deploys. Only the SHA next to it is trustworthy for identifying a build.

### Build budgets

`angular.json` sets `anyComponentStyle` to warn at 14 kB and error at 24 kB. A component stylesheet crossing the error threshold **fails the deploy** — this has happened. The `initial` bundle budget (warn 1 MB) is deliberately left where it is as a load-performance nudge, so that warning firing is expected and not a regression.

`npx ng lint` currently reports a standing set of pre-existing errors (mostly `no-explicit-any` and empty blocks). Check that the count has not grown rather than expecting zero.

---

## Deployment

Vercel builds and deploys automatically on every push to `main`. Live at **https://counter-durbacken.vercel.app**.

| Setting | Value |
|---------|-------|
| Build command | `npm run build` |
| Output directory | `dist/counter/browser` |
| Config | `vercel.json` |

Vercel Deployment Protection must stay **disabled** or the app is not publicly reachable.

Vercel is the only host. An older Netlify site (`durbacken-raknare.netlify.app`) used to deploy the same branch in parallel, which meant a bad commit shipped twice and could be missed on one of them; it was deleted on 2026-08-03 along with `netlify.toml`.

### Verifying a deploy landed

There is no CLI configured for either host, so check the deployed artifact directly. `ngsw.json` at the site root carries the build timestamp and the full file manifest:

```bash
curl -s "https://counter-durbacken.vercel.app/ngsw.json?cb=$RANDOM" | head -c 200
```

Two traps worth knowing: **cache-bust the request** (a stale edge copy will happily report an old build), and remember a build takes a minute or two — checking immediately after a push reports the *previous* deploy, which is easy to misread as "nothing deployed". To confirm a specific commit shipped, grep the JS chunks listed in `ngsw.json` for the short SHA, which `set-version.mjs` embeds.

### The lockfile and the Nexus registry

`.npmrc` is **not committed** — it points at the corporate Nexus registry.

`package-lock.json` **is** committed, and every `resolved` URL in it points at `registry.npmjs.org`. It has to stay that way: CI has no access to Nexus, and the internal hostname should not be published.

⚠️ **A local `npm install` rewrites those URLs back to `nexus.4cstrategies.com`.** Do not commit that. After running `npm install`, either check out the lockfile again:

```bash
git checkout -- package-lock.json
```

or, if the dependency change was intentional and must be kept, rewrite the hosts before committing:

```bash
node -e "const f='package-lock.json',s=require('fs');s.writeFileSync(f,s.readFileSync(f,'utf8').replace(/https?:\/\/nexus\.4cstrategies\.com\/repository\/[^/]+\//g,'https://registry.npmjs.org/'))"
git diff --stat package-lock.json   # sanity check
grep -c 4cstrategies package-lock.json   # must print 0
```

The rewrite is safe because `integrity` hashes are content-addressed, not host-bound — Nexus proxies byte-identical tarballs.

**Why it is committed at all:** without a lockfile every CI build re-resolved the tree, and whether npm hoisted `rxfire` to the top level or nested it under `@angular/fire` decided whether two copies of the Firestore SDK ended up in the bundle. That produced `FirebaseError: Type does not match the expected instance` in production — no workspaces listed, and opened workspaces stuck on skeleton loaders. `firebase` must stay on `^11.x` for the same reason: `@angular/fire@19` depends on `firebase: ^11.8.0`, and `rxfire@6` never supported firebase 12.

---

## Firebase setup

### Authentication

Enabled providers: **Email/Password**, **Google**, and **Anonymous** (guest mode).

Authorized domains must include every host that serves the app — currently `counter-durbacken.vercel.app`. Set in Firebase Console → Authentication → Settings → Authorized domains. Sign-in fails with an unhelpful error if a host is missing, so add a new domain before pointing traffic at it.

Google sign-in uses `signInWithPopup`. Redirect was tried and reverted — it hit cross-origin/cookie problems in the installed PWA.

### Firestore security rules

**`firestore.rules` in the repo root is the source of truth** — read it there rather than trusting a copy in this file. In summary:

- **users** — any signed-in user can read (the invite flow needs email lookup); you can only write your own profile
- **workspaces** — readable by members, by anyone if `isPublic`, by any signed-in user when an `inviteToken` is set (needed to validate the token before joining), and by the app-owner emails. Owner/admins can update anything; a plain member may only remove themselves; `isJoiningWithToken()` lets a newcomer add *only* themselves to `members`/`memberEmails`. Only the owner can delete
- **workspaces/{id}/changes** — append-only. Members create; a member may edit only the `comment` field of their own entry; only the owner can delete
- **invites** — created by owner/admins; readable and updatable by the invited email; never deletable

Rules are deployed separately from the app — pushing to `main` does **not** update them.

---

## PWA / Mobile

- **iPhone**: open in Safari → Share → "Add to Home Screen"
- **Android**: browser shows a native install prompt automatically
- The toolbar accounts for iOS safe-area insets so it is not hidden behind the status bar
- The install banner appears automatically on first visit and can be permanently dismissed

### How updates reach an installed app

`app.component.ts` calls `swUpdate.checkForUpdate()` on three triggers: at startup, on `visibilitychange` when the app becomes visible, and on a 15-minute interval as a safety net. When a new version is ready a persistent snackbar offers **Uppdatera**, which activates it and reloads.

The first two triggers exist because neither alone is enough on iOS: `interval()` does not emit until 15 minutes have passed, and iOS freezes an installed PWA the moment it is backgrounded — so a normal open-tick-close session never reached the first tick. Returning to the foreground is how a home-screen app effectively starts there.

---

## Regenerating icons

Icons are already committed. To regenerate them after editing `scripts/icon.svg`:

```bash
npm run icons
```

This uses `@resvg/resvg-js` to produce all PNG sizes and `favicon.ico`. Icons are pre-committed so this only needs to be run locally when the icon changes.
