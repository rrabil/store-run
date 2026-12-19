/* Tests for functions/recipe-reader.js. Run: node test/read-recipe.test.js (from functions/) */
"use strict";
const R = require("../recipe-reader");

const results = [];
const pending = [];
function eq(name, actual, expected) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  results.push({ name, ok: a === e, detail: a === e ? "" : "expected " + e + " but got " + a });
}
function throws(name, fn) {
  try { fn(); results.push({ name, ok: false, detail: "did not throw" }); }
  catch (e) { results.push({ name, ok: true }); }
}

const page = `<html><head><title>Best Shakshuka | Site</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
 {"@type":"WebPage","name":"x"},
 {"@type":["Recipe","NewsArticle"],"name":"Easy Shakshuka &amp; Feta","description":"<p>Eggs in sauce.</p>",
  "image":[{"@type":"ImageObject","url":"https://img.example.com/a.jpg"}],
  "recipeIngredient":["2 (14.5 oz) cans diced tomatoes","&frac12; tsp cumin","  8 large eggs  "]}]}
</script></head><body><p>Hello</p></body></html>`;
const r = R.recipeFromHtml(page);
eq("recipe data: name", r.name, "Easy Shakshuka & Feta");
eq("recipe data: description stripped of tags", r.description, "Eggs in sauce.");
eq("recipe data: ingredients cleaned", r.ingredients, ["2 (14.5 oz) cans diced tomatoes", "\u00bd tsp cumin", "8 large eggs"]);
eq("recipe data: image", r.image, "https://img.example.com/a.jpg");
eq("no recipe data", R.recipeFromHtml("<html><script type='application/ld+json'>{broken</script></html>"), null);

const pin = `<meta property="og:image" content="https://i.pinimg.com/x.jpg">
<meta property="og:see_also" content="https://www.pinterest.com/other/">
<script>{"link":"https:\\/\\/www.example.com\\/recipes\\/chili\\/","foo":1}</script>`;
eq("pin: source link found, Pinterest links skipped", R.pinSource(pin), "https://www.example.com/recipes/chili/");
eq("pin: image", R.pinImage(pin), "https://i.pinimg.com/x.jpg");
eq("pin: no source", R.pinSource('<meta property="og:image" content="https://i.pinimg.com/x.jpg">'), "");
eq("is pinterest", [R.isPinterest("https://www.pinterest.com/pin/1/"), R.isPinterest("https://pin.it/abc"), R.isPinterest("https://example.com")], [true, true, false]);

eq("page text drops scripts", R.pageText("<p>One</p><script>var x=1</script><li>Two</li>").replace(/\s+/g, " ").trim(), "One Two");
eq("page title", R.pageTitle("<title>Chili &amp; Rice</title>"), "Chili & Rice");

eq("url ok", R.checkUrl(" https://example.com/a "), "https://example.com/a");
throws("url: not http", () => R.checkUrl("javascript:alert(1)"));
throws("url: file", () => R.checkUrl("file:///etc/passwd"));
throws("url: localhost", () => R.checkUrl("http://localhost:8080/"));
throws("url: private ip", () => R.checkUrl("http://192.168.1.5/"));
throws("url: metadata ip", () => R.checkUrl("http://169.254.169.254/"));
throws("url: ipv6 loopback", () => R.checkUrl("http://[::1]/"));
eq("private ip check", [R.isPrivateIp("10.1.2.3"), R.isPrivateIp("8.8.8.8"), R.isPrivateIp("::ffff:127.0.0.1"), R.isPrivateIp("2606:4700::1")], [true, false, true, false]);

throws("url: mapped ipv6 loopback", () => R.checkUrl("http://[::ffff:127.0.0.1]/"));
throws("url: mapped ipv6 metadata", () => R.checkUrl("http://[::ffff:a9fe:a9fe]/"));
throws("url: hex ipv4", () => R.checkUrl("http://0x7f000001/"));
eq("tricky private forms", ["::ffff:7f00:1", "64:ff9b::7f00:1", "fec0::1", "febf::1", "::7f00:1", "239.1.1.1", "100.64.0.1"].map(R.isPrivateIp),
  [true, true, true, true, true, true, true]);
eq("public addresses allowed", ["142.250.1.1", "172.32.0.1", "2606:4700::1111"].map(R.isPrivateIp), [false, false, false]);
let thrown = null;
try { R.checkUrl("ftp://x"); } catch (e) { thrown = e; }
eq("url errors are marked safe to show", !!(thrown && thrown.userFacing), true);

/* the connection-time lookup refuses names that resolve to private addresses */
const { safeLookup } = require("../index.js")._test;
pending.push(new Promise((done) => safeLookup("localhost", {}, (err) => {
  eq("lookup: localhost refused at connect time", err && err.code, "EPRIVATE");
  done();
})));

Promise.all(pending).then(() => {
const failed = results.filter((x) => !x.ok);
console.log(results.map((x) => (x.ok ? "PASS " : "FAIL ") + x.name + (x.detail ? "\n    " + x.detail : "")).join("\n"));
console.log("\n" + (results.length - failed.length) + " passed, " + failed.length + " failed");
process.exit(failed.length ? 1 : 0);
});
