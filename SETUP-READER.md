# Turning on the AI recipe reader (optional, about 20 minutes)

Out of the box, **Take a photo** (and choosing saved photos) uses a free reader that runs on your phone. It handles
printed pages and screenshots well, but not handwriting, and links are only saved, not read.

The AI reader does more: it reads handwriting and messy photos, and fills in a recipe straight from
a recipe website or Pinterest pin. Your photo or link goes to a small helper program in your
Firebase project, which asks Google's Gemini AI to read it and sends back the name, description and
ingredients for you to check. It costs well under one cent per recipe.

Do this after shared lists are working (see `SETUP-SYNC.md`), because only signed-in, approved
people can use the reader.

## 1. Switch Firebase to the pay-as-you-go plan

Firebase only runs helper programs on its **Blaze** plan. You pay only for what you use, and normal
use of this app should stay at or near zero.

1. Open https://console.firebase.google.com and pick the `store-run` project.
2. Click **Upgrade** (bottom left) > **Blaze** and attach a billing account.
3. Set a budget alert so you get an email if costs ever climb: in the upgrade screen, or later in
   Google Cloud Console > **Billing > Budgets & alerts**, create a budget of $5 a month.

## 2. Get a Gemini API key

1. Open https://aistudio.google.com and sign in with the same Google account.
2. **Get API key > Create API key**, and choose the `store-run` Google Cloud project (it now has
   billing, so the key is on the paid tier, where Google does not use your photos to train its
   models).
3. Copy the key somewhere safe for the next step. Treat it like a password: never paste it into
   the app, a chat, or any file in this repo.

## 3. Install Node.js on your computer

Download the **LTS** version from https://nodejs.org and install it with the default options.

## 4. Say who may use the reader

In the `store-run` folder, copy `functions/.env.example` to a new file named `functions/.env` and
replace the two example addresses with your Gmail address and your wife's. This file is never
committed or published.

## 5. Install and turn on the reader

Open a terminal (on Windows: right-click the `store-run` folder > **Open in Terminal**) and run
these one at a time:

```
cd functions
npm install
cd ..
npx firebase-tools login
npx firebase-tools functions:secrets:set GEMINI_API_KEY
npx firebase-tools deploy --only functions
```

- `login` opens your browser so you can sign in to Google.
- `secrets:set` asks you to paste the key from step 2. It is stored inside Google Cloud, not on
  your computer or in the repo.
- `deploy` uploads the helper. It can take a few minutes the first time, and it may ask to turn on
  a few Google Cloud services; answer yes.

## 6. Switch the app over

In `js/firebase-config.js`, change `window.STORERUN_AI_READER = false;` to `true`, then commit and
push to `main` (or ask Claude to). The photo button and a new **Read link** button now use the AI
reader. To go back to the free reader, set it to `false` again.

## 7. Try it

Open the app, sign in, go to **Manage recipes > Add recipe**, and take a photo of a recipe. After a
few seconds you should land on the edit screen with the ingredients filled in.

## What it costs

Reading one recipe uses a few thousand tokens (the units AI services charge by), which works out to
well under one cent per photo or link. The helper itself fits inside Firebase's free monthly
allowance. The budget alert from step 1 is your safety net.

## Changing things later

- To use a different Gemini model, add `GEMINI_MODEL=<model name>` to `functions/.env` and run the
  deploy command again.
- To change who may use the reader, edit `functions/.env` and deploy again.
- To replace the key, run the `secrets:set` command again, then deploy.
