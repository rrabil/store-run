/* Store Run server helper: readRecipe reads a recipe from photos or a web link.
 *
 * Called from the app's Add recipe screen (js/sync.js -> readRecipe). Only signed-in
 * people on the ALLOWED_EMAILS list may call it. The AI key stays here, never in the app.
 *
 * Input:  { photos: [{ mimeType, data(base64) }, ...] }   or   { url: "https://..." }
 * Output: { name, description, ingredients: ["2 cups flour", ...], sourceUrl, how }
 *   The app splits each ingredient line itself, the same way it handles pasted text.
 */
"use strict";

const dns = require("node:dns");
const { fetch, Agent } = require("undici");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret, defineString, defineList } = require("firebase-functions/params");
const { GoogleGenAI } = require("@google/genai");
const R = require("./recipe-reader");

const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");
const ALLOWED_EMAILS = defineList("ALLOWED_EMAILS");
const GEMINI_MODEL = defineString("GEMINI_MODEL", { default: "gemini-3.8-flash" });

const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const MAX_PAGE_BYTES = 3 * 1024 * 1024;
const UA = "Mozilla/5.0 (compatible; StoreRunRecipeReader/1.0)";

const SCHEMA = {
  type: "object",
  properties: {
    found: { type: "boolean", description: "true if a recipe or ingredient list is visible" },
    name: { type: "string", description: "The recipe's title, or a short plain name for the dish if none is shown" },
    description: { type: "string", description: "One short sentence describing the dish, or empty" },
    ingredients: {
      type: "array",
      description: "Every ingredient line, exactly as written (amount, unit, item, notes), in order. Section headings such as 'For the sauce:' as their own line ending with a colon.",
      items: { type: "string" }
    }
  },
  required: ["found", "name", "description", "ingredients"]
};

const PHOTO_PROMPT = "These photos show a recipe (a cookbook page, recipe card, screenshot or handwritten note). " +
  "Read the recipe's title and its ingredient list. Copy each ingredient line as written, including amounts and units; " +
  "fix obvious misreadings, but don't invent ingredients that aren't shown. Leave out the method steps. " +
  "If there is no recipe or ingredient list, set found to false.";

const PAGE_PROMPT = "This is the text of a recipe web page. Find the recipe's title and its ingredient list. " +
  "Copy each ingredient line as written. Leave out the method steps, comments and ads. " +
  "If the page has no recipe, set found to false.\n\nPAGE TEXT:\n";

function fail(code, msg) { throw new HttpsError(code, msg); }

function checkCaller(req) {
  const t = req.auth && req.auth.token;
  if (!t) fail("unauthenticated", "Sign in to read recipes from photos and links.");
  const allowed = ALLOWED_EMAILS.value().map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!t.email_verified || !allowed.includes(String(t.email || "").toLowerCase())) {
    fail("permission-denied", "This Google account isn't allowed to use the recipe reader.");
  }
}

async function ask(parts) {
  const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
  const res = await ai.models.generateContent({
    model: GEMINI_MODEL.value(),
    contents: [{ role: "user", parts }],
    config: { responseMimeType: "application/json", responseJsonSchema: SCHEMA }
  });
  let out;
  try { out = JSON.parse(res.text || ""); } catch (e) { fail("internal", "The recipe reader gave an answer it couldn't use. Try again."); }
  if (!out || !out.found || !Array.isArray(out.ingredients) || !out.ingredients.length) {
    fail("failed-precondition", "Couldn't find a recipe there. Try a clearer photo, or paste the ingredients.");
  }
  return {
    name: String(out.name || "").slice(0, 120),
    description: String(out.description || "").slice(0, 300),
    ingredients: out.ingredients.map((s) => String(s).trim()).filter(Boolean).slice(0, 80)
  };
}

/* Every connection looks the name up here and refuses private addresses, so the address that
   was checked is the one that gets used (no second lookup a tricky DNS server could change). */
function safeLookup(hostname, options, cb) {
  dns.lookup(hostname, { all: true }, (err, addrs) => {
    if (err || !addrs || !addrs.length) return cb(err || new Error("no address"));
    if (addrs.some((a) => R.isPrivateIp(a.address))) {
      return cb(Object.assign(R.userError("That link points to a private address."), { code: "EPRIVATE" }));
    }
    if (options && options.all) return cb(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
}
const AGENT = new Agent({ connect: { lookup: safeLookup, timeout: 10000 } });

/* Read a response body, stopping as soon as it passes the size limit. */
async function readCapped(res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_PAGE_BYTES) {
      res.body.destroy();
      fail("invalid-argument", "That page is too big to read.");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/* Fetch a public page, following redirects one hop at a time so each hop is checked. */
async function fetchPublic(url, accept) {
  let current = R.checkUrl(url);
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(current, {
      dispatcher: AGENT,
      redirect: "manual",
      headers: { "user-agent": UA, accept: accept || "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(15000)
    }).catch((e) => {
      if (e && e.cause && e.cause.code === "EPRIVATE") fail("invalid-argument", "That link points to a private address.");
      fail("unavailable", "Couldn't reach that website.");
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      if (res.body) res.body.destroy();
      current = R.checkUrl(new URL(res.headers.get("location"), current).toString());
      continue;
    }
    if (!res.ok) fail("unavailable", "That website said no (" + res.status + "). Paste the ingredients instead.");
    if (Number(res.headers.get("content-length") || 0) > MAX_PAGE_BYTES) fail("invalid-argument", "That page is too big to read.");
    const body = await readCapped(res);
    return { url: current, body, type: res.headers.get("content-type") || "" };
  }
  fail("unavailable", "That link redirects too many times.");
}

async function fromPage(url) {
  const page = await fetchPublic(url);
  const html = page.body.toString("utf8");
  if (R.isPinterest(page.url)) {
    const src = R.pinSource(html);
    if (src) {
      const r = await fromPage(src).catch(() => null);
      if (r) return Object.assign(r, { how: "pinterest" });
    }
    const img = R.pinImage(html);
    if (img) {
      const pic = await fetchPublic(img, "image/*");
      const r = await ask([
        { inlineData: { mimeType: (pic.type.split(";")[0] || "image/jpeg"), data: pic.body.toString("base64") } },
        { text: PHOTO_PROMPT }
      ]);
      return Object.assign(r, { sourceUrl: page.url, how: "pinterest-image" });
    }
    fail("failed-precondition", "That pin doesn't link to a recipe. Open the pin, then share the recipe's own page.");
  }
  const found = R.recipeFromHtml(html);
  if (found) return Object.assign(found, { sourceUrl: page.url, how: "page-data" });
  const text = R.pageText(html);
  if (text.length < 200) fail("failed-precondition", "Couldn't read a recipe from that page. Paste the ingredients instead.");
  const r = await ask([{ text: PAGE_PROMPT + "Title: " + R.pageTitle(html) + "\n" + text }]);
  return Object.assign(r, { sourceUrl: page.url, how: "page-text" });
}

async function fromPhotos(photos) {
  if (!Array.isArray(photos) || !photos.length) fail("invalid-argument", "Add a photo first.");
  if (photos.length > MAX_PHOTOS) fail("invalid-argument", "Up to " + MAX_PHOTOS + " photos at a time.");
  const parts = photos.map((p) => {
    const mimeType = String(p && p.mimeType || "");
    const data = String(p && p.data || "");
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(mimeType)) fail("invalid-argument", "Photos must be JPEG, PNG, WebP or HEIC.");
    if (data.length * 0.75 > MAX_PHOTO_BYTES) fail("invalid-argument", "That photo is too big. Try a screenshot of it instead.");
    return { inlineData: { mimeType, data } };
  });
  parts.push({ text: PHOTO_PROMPT });
  const r = await ask(parts);
  return Object.assign(r, { sourceUrl: "", how: "photo" });
}

exports.readRecipe = onCall(
  { region: "us-east1", secrets: [GEMINI_API_KEY], timeoutSeconds: 60, memory: "512MiB", maxInstances: 3 },
  async (req) => {
    checkCaller(req);
    const d = req.data || {};
    try {
      return d.url ? await fromPage(String(d.url)) : await fromPhotos(d.photos);
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      if (e && e.userFacing) fail("invalid-argument", e.message);
      console.error("readRecipe failed", e);
      fail("internal", "Couldn't read that recipe. Try again, or paste the ingredients.");
    }
  }
);
exports._test = { safeLookup };
