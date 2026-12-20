/* Tests for scripts/build-brand.js: the app's name, colors and icons all come from brand/.
 *
 * Run in a terminal:   node tests/brand.test.js
 */
"use strict";
var fs = require("fs");
var path = require("path");
var Brand = require("../scripts/build-brand.js");

var ROOT = path.join(__dirname, "..");
var results = [];
function check(name, cond, detail){ results.push({ name: name, ok: !!cond, detail: cond ? "" : (detail || "") }); }

var b = Brand.loadBrand(ROOT);

/* The checked-in files match brand/brand.json */
var manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8"));
check("manifest name matches brand.json", manifest.name === b.name, manifest.name);
check("manifest short_name matches brand.json", manifest.short_name === b.shortName, manifest.short_name);
check("manifest theme color matches brand.json", manifest.theme_color === b.themeColor, manifest.theme_color);
check("manifest is exactly what the script writes", fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8") === Brand.renderManifest(b),
  "run: node scripts/build-brand.js");

var html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
check("index.html is exactly what the script writes", Brand.stampHtml(html, b) === html, "run: node scripts/build-brand.js");
check("index.html title is the brand name", html.indexOf("<title>" + b.name + "</title>") !== -1);
check("head tags are inside <head>", html.indexOf("<!-- /brand:head -->") < html.indexOf("</head>") &&
  html.indexOf('rel="manifest"') < html.indexOf("</head>"));

/* Every icon the manifest and page point at exists */
manifest.icons.forEach(function(ic){
  check("manifest icon exists: " + ic.src, fs.existsSync(path.join(ROOT, ic.src)));
});
Brand.PNGS.forEach(function(p){ check("icon file exists: " + p[0], fs.existsSync(path.join(ROOT, p[0]))); });
["icons/favicon.svg", "icons/logo.svg"].forEach(function(f){ check("icon file exists: " + f, fs.existsSync(path.join(ROOT, f))); });

/* stampHtml swaps names without touching anything else */
var sample = "<head>\n<!-- brand:head -->\n<title>Old</title>\n<!-- /brand:head -->\n</head>\n" +
  '<h1 data-brand="name">Old</h1><p>Keep <span class="x" data-brand="name">Old</span> here</p>';
var other = { name: "Pantry & Co", shortName: "Pantry", description: "d", themeColor: "#123456", backgroundColor: "#fff", icon: "i", iconSmall: "s" };
var out = Brand.stampHtml(sample, other);
check("new name lands in the title, escaped", out.indexOf("<title>Pantry &amp; Co</title>") !== -1, out);
check("old title is gone", out.indexOf("<title>Old</title>") === -1, out);
check("every data-brand element is renamed", (out.match(/>Pantry &amp; Co</g) || []).length === 3, out);
check("surrounding text is kept", out.indexOf("<p>Keep ") !== -1 && out.indexOf(" here</p>") !== -1, out);
check("stamping twice gives the same result", Brand.stampHtml(out, other) === out);
var threw = false;
try { Brand.stampHtml("<html></html>", other); } catch(e){ threw = true; }
check("a page with no brand block is an error, not a silent skip", threw);

var failed = results.filter(function(r){ return !r.ok; });
results.forEach(function(r){ console.log((r.ok ? "ok   " : "FAIL ") + r.name + (r.ok ? "" : "  -> " + r.detail)); });
console.log("\n" + (results.length - failed.length) + "/" + results.length + " passed");
if(failed.length) process.exit(1);
