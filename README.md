# Provender

The live app is at https://getprovender.app/. It was first called Store Run, so some names in
the code still say that (see [Name and icons](#name-and-icons)).

A weekly grocery list app. Pick your meals, review the list it builds, then send it to a
shopping list that you tick off in the store.

The app is plain HTML, CSS and JavaScript: `index.html`, plus helper scripts in `js/`. It works on
its own in one browser. To share lists between people and devices, you can connect it to a free
Firebase project (see [Shared weekly lists](#shared-weekly-lists-optional)).

## Running it locally

Opening `index.html` directly (`file://`) won't load the sample data, because the browser
blocks `fetch()` on local files. Serve the folder instead:

```
python -m http.server 8420
```

Then open http://localhost:8420/. Or just double-click `start-server.bat` — it starts the
server in the background and opens your browser to it. No terminal or Claude Code needed,
so this works from a plain claude.ai chat too: ask it for this week's list there, save what
it gives you, double-click the launcher, and import.

### Faster: the `weekly-list` skill

In a Claude Code session with this repo open, invoke `/weekly-list` (or just ask to start
this week's list). It checks whether the server's already up and starts it if not, asks
what's being cooked, builds the week's JSON from `/private`, and hands back the exact
`?list=` URL to open — see `.claude/skills/weekly-list/SKILL.md`.

## How it works

- **The weekly list** is built in the app from your recipes and staples. You can also load one
  from a JSON file with **Import list** (data model below). **Export list** saves the current
  list as JSON.
- **Edits autosave** in the browser, so a refresh never loses your work. When you're signed in,
  they also sync to your other devices. When you're signed out, they stay in this browser, so
  export the list if you want a copy elsewhere.
- **Send to shopping list** adds the items you kept to the list you shop from (next section).
- **Copy for Keep** is optional. It formats only the items you've kept (checked) into the plain-text format
  Google Keep expects, store by store. There's a whole-list copy button and a per-store copy
  button next to each store heading (Keep has choked on very long single pastes before).

## The shopping list

One standing list you shop from, grouped by store in aisle order. Add anything on any day,
tick items off as you shop (with Undo), and send the week's Review list into it. When you're
signed in it's shared live with your household and shows who got what; signed out it stays in
this browser. Tap **I'll go** on a store to split the trip. Press and hold an item to drag it
into the order you shop (remembered for next time) or onto another store. **Edit list** in the
menu removes items or reorders them with arrows. **+ Add a store** (in the store picker, the
menu, or at the bottom of the list) adds one of your own. **Copy for Google Keep** in the menu still
makes a Keep-ready copy.

## Install on a phone or computer

The app is a PWA: open https://getprovender.app/ in Chrome or Safari and use **Install
app** / **Add to Home Screen**. It then opens full-screen and keeps working offline.

## Shared weekly lists (optional)

Each week is its own list. With Firebase set up (one-time, see [SETUP-SYNC.md](SETUP-SYNC.md)),
you and a second person sign in with Google, see your own recipe library (uploaded once from
`private/data/`), build the week's list from any device, and it syncs live. Without it, the app
behaves exactly as before. Code: `js/sync.js` (Firebase), `js/firebase-config.js` (your project
config), `firestore.rules` (who may read/write).

## The flow

1. **Home** has three actions: **Shopping list** (the list you shop from), **Recipes**
   (browse, add and edit your recipes) and **Meal plan** (build this week's list).
2. **Meals** is the recipe picker: tap recipes, and halve or double a batch.
3. **Staples** lists what you buy most weeks, ticked. Untick what you don't need this week, and
   answer the few questions that change (is it an "on" week for the every-other-week bread, is
   the seasonal item in season). Add, edit or remove staples here too.
4. **Review** is the editable list. **Send to shopping list** adds what you kept to the
   shopping list; Copy for Keep is still there too. Staples are folded into one line at the
   top; they're still on the list. **Make staples** turns items you pick into staples.

### Staples are never listed twice

- If a recipe needs something that is already a ticked staple, the list has the staple only, with
  the staple's own amount and a note such as "also for Tacos (2)". Raise the amount if you need more.
- If the staple is unticked this week (or it's an off week, or out of season), the recipe's
  ingredient goes on the Review list as usual.
- Names match by what the item is, ignoring word order, plurals, the store, and words such as
  organic, large, non-fat and low-fat. "Frozen blueberries" and "Blueberries" stay separate.

Staples changed in the app are saved the same way as recipes (see below), as
`library/staple-<id>` or in this browser. **Download my staples** (Staples step) saves the full
`staples.json`.

The list is built by `js/list-engine.js` from the recipe library. By default the app loads
the fictional starter library in `data/library/`, and labels it "Sample recipes". To use
your own recipes (kept in the gitignored `private/data/`), open the app from the local
server with `?library=private/data`, for example `http://localhost:8420/?library=private/data`.
The format is explained in [data/library/README.md](data/library/README.md).

## Adding and editing recipes

Open **Recipes** from the home screen to see every recipe, grouped by main protein (with
**Other** for recipes that have none) and A to Z within each group. Tap one to edit it.

**+ Add recipe** is on the home screen, on the Recipes page, and in the meal picker (as
**+ New recipe**, and as **Add "…" as a new recipe** when a search finds nothing). Paste a
link and/or the ingredient list; the app splits each line into amount, unit and item, picks
an aisle with the same auto-suggest as the list, picks the store your library usually uses
for that aisle, and flags pantry aisles (spices, oils and sauces, baking) as "check pantry".
You check it all on the next screen, then save. From the meal picker, **Save and add to
this week** also ticks the new recipe.

**Take a photo** opens the camera; the link under it picks up to 4 saved photos or screenshots. Either way the app reads the
photo's text right on the phone, for free, and puts the ingredient lines in the paste box to
check before **Next**. It works best on printed pages and screenshots; the first use downloads
the reader (about 7 MB, from the jsDelivr CDN, pinned to one version), after which the browser
keeps it. A link is saved with the recipe.

An optional AI reader also reads handwriting and fills in recipes straight from links (recipe
sites and Pinterest pins). It costs a little per use and needs a one-time setup: see
[SETUP-READER.md](SETUP-READER.md). It lives in `functions/` and is deployed to Firebase, not
to GitHub Pages, and is switched on with `STORERUN_AI_READER` in `js/firebase-config.js`.

Where added and edited recipes are saved:

- **Signed in, with your recipes uploaded:** each one is a Firestore document
  `library/recipe-<id>`, laid over the uploaded `recipes.json` (same id replaces it), so both
  phones see it straight away. The existing `library/` rule covers these; no rules change.
- **Otherwise:** in this browser's localStorage (`storerun_recipeEdits:<library folder>`).

**Download my recipes** (bottom of the Recipes page) saves the full, merged `recipes.json`,
in the format in [data/library/README.md](data/library/README.md). Save it over
`private/data/recipes.json` to keep the files on your computer up to date. The parsing logic
is in `js/recipe-tools.js`.

## Aisle auto-suggest

When you add an item, the app picks its aisle/section from the name as you type ("bananas"
goes to PRODUCE, "milk" to DAIRY & EGGS). If it can't tell, it picks OTHER. Change it if it's
wrong: when you save, the app remembers your pick for that item name (in this browser's
localStorage, key `storerun_aisleMemory`) and suggests it next time. The keyword list lives
in `js/aisle-suggest.js`.

With shared lists set up and signed in, corrections also sync: they're saved to the
Firestore document `library/aisleMemory`, so what you teach the app on one device shows up
on the other (and for the second person). Corrections made while signed out are sent up the
next time you sign in. No Firestore rules change is needed; `library/` is already covered.

Tests: `node tests/engine.test.js`, `node tests/aisle-suggest.test.js`,
`node tests/recipe-tools.test.js`, `node tests/shopping-list.test.js` and
`node tests/brand.test.js`, or open
`tests/index.html` from the local server.
Data check: `python scripts/check_data.py`.

## Opening this week's list fast

Add `?list=<path>` to the URL and the app fetches that JSON on load instead of waiting for
an Import click — e.g. `http://localhost:8420/?list=private/weeks/2026-10-09.json`. It also
saves what it loads to localStorage, so a plain refresh afterward keeps showing it. This is
the fast path for a weekly Claude session: Claude writes the week file, hands you the exact
URL, you open it and start reviewing.

## Data model

Each week is:
```json
{
  "week": "Week of Sept 28, 2026",
  "recipeNotes": [ { "title": "Recipe name", "text": "scaling/substitution note" } ],
  "items": [
    { "id": "it01", "name": "Chuck roast", "qty": "3.5-4 lbs", "note": "for shawarma",
      "store": "Lidl", "section": "MEAT & SEAFOOD", "flag": false, "include": true, "staple": false }
  ]
}
```

- `store` is one of: Lidl, Trader Joe's, Aldi, H Mart, Giant / Safeway (shopping order).
- `section` is the aisle/category label; the app ships with a default list and lets you add
  your own from the item editor (remembered in localStorage).
- `flag` is the "check pantry" marker.
- `include` is whether the item is still on the list — `false` items stay visible, struck
  through, but aren't sent to the shopping list or copied to Keep.
- `staple` (optional) marks a staple: Review folds it into the staples line instead of listing it
  under its store. It is still sent to the shopping list and copied to Keep.

## /data — public

Generic, household-agnostic reference material: aisle layouts, the Keep paste format, and
the fake sample week the app loads by default. See [data/README.md](data/README.md). This
is the only data folder in version control — safe for a public repo.

## /private — gitignored, not in version control

The real recipe library, staples list, store routing, and the original seed handoff files
(prototype HTML, the grocery-list skill, Richard's rules) — all household-specific, kept out
of git entirely. `CLAUDE.md` explains how a Claude session uses `/private` to build each
week's JSON. If you're cloning this repo fresh, `/private` won't exist until you create it.

## Deployment

Deploys to GitHub Pages via `.github/workflows/deploy-pages.yml` on every push to `main`.
The app is published at the site root; a separate Jekyll-built docs site (see below) is
published alongside it at `/docs/`.

One-time setup (not scriptable without an authenticated `gh`): in the repo's **Settings →
Pages**, set **Build and deployment → Source** to **GitHub Actions**. After that, every push
to `main` redeploys automatically — check the **Actions** tab for status and the deployed
URL.

The live address, `getprovender.app`, is set in two places: the **Custom domain** box on that same
Pages screen, and the domain's DNS records, which point to GitHub. If the address ever changes, also
add the new one to Firebase's authorized domains (see [SETUP-SYNC.md](SETUP-SYNC.md)), or sign-in
will fail.

## /docs — documentation site (Jekyll)

A separate Jekyll site, independent of the app, for longer-form documentation. It has a
home page and the release notes — add Markdown pages with front matter as needed and
the workflow builds and publishes them on the next push, at https://getprovender.app/docs/.

- `docs/_config.yml` — Jekyll config (uses the `minima` theme).
- `docs/Gemfile` — pins the Jekyll/theme gem versions the workflow installs.
- `docs/index.md` — the docs site's home page.
- `docs/release-notes.md` — what changed in the app, for readers.
- `docs/assets/main.scss` — the theme's styles, plus the image frame's colors.
- `docs/_plugins/image_frame.rb` and `docs/assets/image-frame/` — the image frame (see below).

To add a picture, put the file in `docs/images/` and give it its own paragraph, with a
description in the square brackets:
```
![The shopping list, with two items ticked off](images/shopping-list.png)
```
The page then shows the picture in a frame with its description, a button that opens a larger
view, and a button that copies a link to it. A picture with no description gets no frame. To
leave the frame off one picture, add `{: data-imf="off" }` right after the closing parenthesis.
To turn frames off everywhere, set `image_frames: false` in `docs/_config.yml`. The frame comes
from the [Docs That Work Kit](https://github.com/rrabil/docs-that-work-kit/blob/main/image-frame/README.md);
to update it, copy the kit's two `image-frame` files over the ones in `docs/assets/image-frame/`.

To preview locally, you need Ruby and Bundler installed:
```
cd docs
bundle install
bundle exec jekyll serve
```
Then open http://localhost:4000/.

## Changelog and release notes

- `CHANGELOG.md` lists every change. `docs/release-notes.md` is the short version for readers.
- A weekly job (`.github/workflows/release-notes.yml`) updates both and opens a pull request to
  review. Nothing is published until it's merged. Settings are in `release-notes.yml`.
- In each pull request description, add a `Release note:` line with one sentence for readers, or
  `Release note: none`.
- The shared steps live in the [Docs That Work Kit](https://github.com/rrabil/docs-that-work-kit/blob/main/docs/release-notes-how-it-works.md).
  The job needs a repository secret named `CLAUDE_CODE_OAUTH_TOKEN` to write the release notes.

## License

© 2026 Richard Rabil. All rights reserved.

This code is shared publicly for viewing only. No permission is granted to copy, modify,
distribute, or run it.

## Name and icons

Everything about the brand lives in `brand/`, so a future rename or new icon is a change in
one place:

- `brand/brand.json`: the name, short name (shown under the home-screen icon), tagline,
  description and the two colors the phone uses around the app.
- `brand/icon.svg`: the app icon (home screen, install prompt, logo on the home page).
- `brand/icon-small.svg`: a simpler version for browser tabs, which show it at 16 to 32 px.

After changing any of them, run `node scripts/build-brand.js`. It rewrites
`manifest.webmanifest`, the marked block at the top of `index.html`, every element marked
`data-brand="name"`, and the files in `icons/`. Drawing the PNG icons needs Playwright; a
Claude Code cloud session has it. `node scripts/build-brand.js --check` (and
`node tests/brand.test.js`) report anything that has drifted out of step with `brand/`.

On purpose, the old name stays in a few places nobody sees: the
`storerun_*` localStorage keys (renaming them would lose saved lists) and code names such as
`StoreRunSync`.

A phone that installed the app earlier keeps the old icon and name until it's removed from
the home screen and installed again.

