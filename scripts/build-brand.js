#!/usr/bin/env node
/* Apply the app's brand (name, colors, icons) everywhere it appears.

   The one place to change the brand is brand/:
     brand/brand.json      name, short name, tagline, description, colors, icon paths
     brand/icon.svg        the app icon (home screen, install prompt, home page logo)
     brand/icon-small.svg  a simplified icon for browser tabs (favicon), 16-32 px

   Then run:  node scripts/build-brand.js
   It rewrites manifest.webmanifest, the marked brand block in index.html's <head>,
   every element with data-brand="name" in index.html, and the files in icons/.
   PNG icons are drawn with Playwright's Chromium; without Playwright it still updates
   the text and SVG files and says which PNGs it skipped.

   node scripts/build-brand.js --check   changes nothing; exits 1 if anything is out of date
   (the text files only; PNGs aren't compared).

   The repository, localStorage keys (storerun_*) and code names (StoreRun*) keep the old
   name on purpose: renaming storage keys would lose saved lists. */
"use strict";
var fs = require("fs");
var path = require("path");

var ROOT = path.join(__dirname, "..");
var HEAD_START = /<!-- brand:head[^>]*-->/;
var HEAD_END = "<!-- /brand:head -->";

function loadBrand(root){
  var b = JSON.parse(fs.readFileSync(path.join(root || ROOT, "brand", "brand.json"), "utf8"));
  ["name", "shortName", "description", "themeColor", "backgroundColor", "icon", "iconSmall"].forEach(function(k){
    if(!b[k]) throw new Error("brand/brand.json is missing \"" + k + "\"");
  });
  return b;
}

function esc(s){
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function renderHead(b){
  return [
    "<title>" + esc(b.name) + "</title>",
    '<meta name="description" content="' + esc(b.description) + '">',
    '<meta name="theme-color" content="' + esc(b.themeColor) + '">',
    '<meta name="apple-mobile-web-app-title" content="' + esc(b.shortName) + '">',
    '<meta name="application-name" content="' + esc(b.shortName) + '">',
    '<link rel="icon" href="icons/favicon.svg" type="image/svg+xml">',
    '<link rel="icon" href="icons/favicon-32.png" sizes="32x32" type="image/png">',
    '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">'
  ].join("\n");
}

function renderManifest(b){
  return JSON.stringify({
    name: b.name,
    short_name: b.shortName,
    description: b.description,
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: b.backgroundColor,
    theme_color: b.themeColor,
    icons: [
      { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "icons/logo.svg", sizes: "any", type: "image/svg+xml" }
    ]
  }, null, 2) + "\n";
}

function stampHtml(html, b){
  var m = HEAD_START.exec(html);
  var end = html.indexOf(HEAD_END);
  if(!m || end < m.index) throw new Error("index.html has no <!-- brand:head --> ... <!-- /brand:head --> block");
  var startEnd = m.index + m[0].length;
  html = html.slice(0, startEnd) + "\n" + renderHead(b) + "\n" + html.slice(end);
  /* <tag ... data-brand="name" ...>text</tag>: replace the text only */
  return html.replace(/(<[a-z0-9]+\b[^>]*\bdata-brand="name"[^>]*>)[^<]*(<\/)/gi, function(_, open, close){
    return open + esc(b.name) + close;
  });
}

/* PNGs to draw: [output, source key, size in px, full-bleed square?, scale of the icon] */
var PNGS = [
  ["icons/icon-192.png", "icon", 192, false, 1],
  ["icons/icon-512.png", "icon", 512, false, 1],
  ["icons/icon-maskable-512.png", "icon", 512, true, 0.8],   /* Android crops to a circle/squircle: keep the art in the middle 80% */
  ["icons/apple-touch-icon.png", "icon", 180, true, 1],      /* iOS rounds the corners itself and dislikes transparency */
  ["icons/favicon-32.png", "iconSmall", 32, false, 1]
];

async function drawPngs(root, b){
  var pw;
  try { pw = require("playwright"); }
  catch(e){ return { skipped: PNGS.map(function(p){ return p[0]; }) }; }
  var browser = await pw.chromium.launch();
  try {
    var page = await browser.newPage({ deviceScaleFactor: 1 });
    for(var i = 0; i < PNGS.length; i++){
      var p = PNGS[i];
      var svg = fs.readFileSync(path.join(root, b[p[1]]), "utf8");
      var size = p[2], inner = Math.round(size * p[4]), off = (size - inner) / 2;
      var bg = p[3] ? b.themeColor : "transparent";
      var src = "data:image/svg+xml;base64," + Buffer.from(svg).toString("base64");
      await page.setViewportSize({ width: size, height: size });
      await page.setContent('<html><body style="margin:0;background:transparent">' +
        '<div style="width:' + size + 'px;height:' + size + 'px;background:' + bg + ';position:relative">' +
        '<img src="' + src + '" style="position:absolute;left:' + off + 'px;top:' + off + 'px;width:' + inner + 'px;height:' + inner + 'px">' +
        "</div></body></html>");
      await page.waitForFunction(function(){ var im = document.images[0]; return im && im.complete && im.naturalWidth > 0; });
      await page.screenshot({ path: path.join(root, p[0]), omitBackground: !p[3], clip: { x: 0, y: 0, width: size, height: size } });
    }
  } finally { await browser.close(); }
  return { skipped: [] };
}

function textOutputs(root, b){
  return [
    ["manifest.webmanifest", renderManifest(b)],
    ["index.html", stampHtml(fs.readFileSync(path.join(root, "index.html"), "utf8"), b)],
    ["icons/logo.svg", fs.readFileSync(path.join(root, b.icon), "utf8")],
    ["icons/favicon.svg", fs.readFileSync(path.join(root, b.iconSmall), "utf8")]
  ];
}

async function main(){
  var check = process.argv.indexOf("--check") !== -1;
  var b = loadBrand(ROOT);
  var outs = textOutputs(ROOT, b);
  if(check){
    var stale = outs.filter(function(o){
      var f = path.join(ROOT, o[0]);
      return !fs.existsSync(f) || fs.readFileSync(f, "utf8") !== o[1];
    }).map(function(o){ return o[0]; });
    if(stale.length){ console.error("Out of date with brand/: " + stale.join(", ") + "\nRun: node scripts/build-brand.js"); process.exit(1); }
    console.log("Brand files are up to date (" + b.name + ").");
    return;
  }
  outs.forEach(function(o){ fs.writeFileSync(path.join(ROOT, o[0]), o[1]); });
  var r = await drawPngs(ROOT, b);
  console.log("Applied brand \"" + b.name + "\" to manifest.webmanifest, index.html and icons/.");
  if(r.skipped.length) console.log("Playwright isn't installed, so these PNGs were NOT redrawn: " + r.skipped.join(", ") +
    "\nInstall it (npm install playwright && npx playwright install chromium) or ask Claude to run this script.");
}

if(require.main === module){
  main().catch(function(e){ console.error(e.message || e); process.exit(1); });
}

module.exports = { loadBrand: loadBrand, renderHead: renderHead, renderManifest: renderManifest, stampHtml: stampHtml, PNGS: PNGS };
