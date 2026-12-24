# Maroju family tree

The descendants of Somanna of Regulavalasa, as the family remembers them: every person's story, sayings, memories, work and links, in English or Telugu.

**Open it: https://ssmaroju.github.io/Maroju-Family-Tree/**

Anyone with the link can read the tree, search it, trace one person's line back to the founder, and print the tree, fan or register on any paper size. Reading needs no account.

## Adding to the tree

Family members who are collaborators on this repository can add people and details straight from the page. Each save becomes a commit in their name.

1. **Get access.** You need a GitHub account. Ask the owner to add you under *Settings → Collaborators* on this repository, then accept the invitation GitHub emails you.
2. **Make a token.** Open [github.com/settings/tokens/new?scopes=public_repo](https://github.com/settings/tokens/new?scopes=public_repo&description=Maroju%20family%20tree), tick **public_repo**, choose an expiry (a year is sensible), press *Generate token* and copy it. It starts with `ghp_`.
   Fine-grained tokens do not yet work for collaborators on someone else's repository, so use this classic kind. The owner can use a fine-grained token limited to this repository, with *Contents: Read and write*.
3. **Sign in on the page.** Press the sliders button (Settings), go to *The record*, paste the token and press *Sign in*. The token stays in that browser only. *Sign out* removes it.
4. **Add.** Open anyone's page to add a saying or a memory, press *Edit* for dates, work, accomplishments, a short CV, links and a photograph, or *Add a child*, *a husband or wife*, *a brother or sister*. Others see your change within a minute or two.
5. **Undo.** On a person's page, *See changes* lists every save with *Undo this change*.

If two people save the same person at the same moment, the second is told and nothing is overwritten.

## Where the record lives

| File | What it holds |
| --- | --- |
| `app/data.js` | The record as first written down: 127 people. Each person's `id` never changes. |
| `app/data/changes.json` | Everything added or corrected since, one entry per person, keyed by `id`. A field set to `null` clears what `data.js` says. |
| `app/data/history.json` | One line per save: who, when, what it was before and after. The newest 400 are kept here; every older one is still in the git history. |
| `app/photos/` | Photographs, shrunk to 1100 pixels. |

These are plain JSON files. They can be corrected directly on GitHub too, and the page picks the change up.

**Everything in this repository is public**, including the names, sayings, memories and photographs people add. Keep that in mind before adding something private.

## For the owner

- **Publishing.** `.github/workflows/pages.yml` publishes the `app/` folder to GitHub Pages on every push to `main`, including each save made from the page. Under *Settings → Pages*, the source must be *GitHub Actions*.
- **Editors.** Add or remove people under *Settings → Collaborators*. Removing someone stops their saving at once.
- **Look and wording.** `app/config.js` holds the title, languages, colour themes, line styles, print defaults and the repository the page saves to.
- **Backups.** The git history is the backup. *Settings → The record → Download everyone (JSON)* on the page exports the whole tree as one file.
- **Running it locally.** `cd app && python3 -m http.server 8000`, then open http://localhost:8000. Signing in there saves to the real record.
- **The earlier version.** The React app in `src/`, `public/` and `build/` is no longer published. Its data lives on in `app/data.js`.
