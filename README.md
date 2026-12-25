# Maroju family tree

The descendants of Somanna of Regulavalasa, as the family remembers them: every person's story, sayings, memories, work and links, in English or Telugu.

**Open it: https://maroju-family-tree.web.app/**

Anyone with the link can read the tree, search it, trace one person's line back to the founder, and print the tree, fan or register on any paper size. Reading needs no account.

## Adding to the tree

Family members whose email address is on the editors list can add people and details straight from the page. Changes show up live for everyone right away.

1. **Get access.** Share your email address with the owner so they can add it under *Settings → The record → Who can edit*.
2. **Sign in on the page.** Press the sliders button (*Settings*), go to *The record*, and choose **Sign in with Google** (or enter your email address and press **Email me a sign-in link**). No GitHub account or tokens are needed.
3. **Add.** Open anyone's page to add a saying or a memory, press *Edit* for dates, work, accomplishments, a short CV, links and a photograph, or *Add a child*, *a husband or wife*, *a brother or sister*.
4. **Undo.** On a person's page, *See changes* lists every save with *Undo this change*.

## Where the record lives

| Location | What it holds |
| --- | --- |
| `app/data.js` | The starting record as first written down: 127 people. Each person's `id` never changes. |
| Firestore `people` | Everything added or corrected since, one document per person, keyed by `id`. A field set to `null` clears what `data.js` says. |
| Firestore `history` | One document per save: who, when, what it was before and after, so any edit can be undone. |
| Firestore `photos` | Portrait photographs shrunk to fit neatly inside Firestore on the free plan (no Cloud Storage billing card needed). |
| Firestore `editors` | The private list of family email addresses allowed to edit (`firestore.rules` blocks non-admins from listing emails). |

## For the owner

- **Hosting.** Deployed to Firebase Hosting (`https://maroju-family-tree.web.app`) from the `app/` folder via `npx -y firebase-tools@latest deploy --only hosting`. Because hosting and saving run on Firebase, this GitHub repository can be kept private whenever you like.
- **Editors.** Sign in on the site with the owner Google account (`ssmaroju@gmail.com`), open *Settings → The record → Who can edit*, and add or remove family email addresses at any time. Removing someone stops their editing immediately.
- **Security rules.** `firestore.rules` enforces server-side that only verified signed-in emails on the editors list (plus the owner) can write to `people`, `history` or `photos`, and only admins can list or modify `editors`. Deploy rule updates with `npx -y firebase-tools@latest deploy --only firestore:rules`.
- **Look and wording.** `app/config.js` holds the title, languages, colour themes, line styles, print defaults and Firebase web configuration.
- **Backups.** *Settings → The record → Download everyone (JSON)* on the page exports the entire tree with all edits applied as a single JSON file.
- **Running it locally.** `cd app && python3 -m http.server 8000` (or `npx -y firebase-tools@latest serve --only hosting`), then open `http://localhost:8000` (or `http://localhost:5000`).
- **The earlier version.** The React app in `src/`, `public/` and `build/` is no longer published. Its data lives on in `app/data.js`.
