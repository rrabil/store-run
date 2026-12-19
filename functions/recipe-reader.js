/* Store Run recipe reader: the parts that don't need the network or the AI, so they can
 * be tested on their own (test/read-recipe.test.js).
 *
 *   recipeFromHtml(html, url) -> { name, description, ingredients[], image } from the
 *     recipe data most recipe sites embed in their pages, or null.
 *   pinSource(html)           -> the recipe site a Pinterest pin points at, or "".
 *   pinImage(html)            -> the pin's picture, or "".
 *   pageText(html)            -> the page's visible text, for the AI when there's no recipe data.
 *   checkUrl(url)             -> a safe http(s) URL, or throws.
 */
"use strict";

const net = require("node:net");

function decodeEntities(s) {
  return String(s || "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&frac12;/g, "\u00bd").replace(/&frac14;/g, "\u00bc").replace(/&frac34;/g, "\u00be")
    .replace(/&amp;/g, "&");
}

function clean(s) {
  return decodeEntities(String(s || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function typeIs(node, name) {
  const t = node && node["@type"];
  return Array.isArray(t) ? t.includes(name) : t === name;
}

/* Every object in a JSON-LD blob, through @graph, arrays and nesting. */
function walk(node, out) {
  if (Array.isArray(node)) { node.forEach((n) => walk(n, out)); return out; }
  if (node && typeof node === "object") {
    out.push(node);
    Object.keys(node).forEach((k) => { if (node[k] && typeof node[k] === "object") walk(node[k], out); });
  }
  return out;
}

function jsonLdBlocks(html) {
  const out = [];
  const re = /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    try { out.push(JSON.parse(m[1].trim())); } catch (e) { /* skip a broken block */ }
  }
  return out;
}

function firstImage(img) {
  if (!img) return "";
  if (typeof img === "string") return img;
  if (Array.isArray(img)) return firstImage(img[0]);
  return img.url || img.contentUrl || "";
}

function recipeFromHtml(html) {
  for (const block of jsonLdBlocks(html)) {
    const r = walk(block, []).find((n) => typeIs(n, "Recipe"));
    if (!r) continue;
    const ings = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : r.ingredients || [])
      .map(clean).filter(Boolean);
    if (!ings.length) continue;
    return {
      name: clean(r.name),
      description: clean(r.description).slice(0, 300),
      ingredients: ings,
      image: firstImage(r.image)
    };
  }
  return null;
}

function meta(html, prop) {
  const re = new RegExp('<meta[^>]+(?:property|name)=["\']' + prop.replace(/[.:]/g, "\\$&") + '["\'][^>]*>', "i");
  const tag = (html.match(re) || [])[0];
  if (!tag) return "";
  return decodeEntities((tag.match(/content=["']([^"']*)["']/i) || [])[1] || "");
}

function isPinterest(url) {
  try { return /(^|\.)pinterest\.[a-z.]+$|^pin\.it$/i.test(new URL(url).hostname); } catch (e) { return false; }
}

/* The outside recipe site a pin links to. */
function pinSource(html) {
  const candidates = [meta(html, "og:see_also"), meta(html, "pinterestapp:source")];
  for (const block of jsonLdBlocks(html)) {
    walk(block, []).forEach((n) => { if (n.url) candidates.push(n.url); if (n.sameAs) candidates.push(n.sameAs); });
  }
  const re = /"(?:link|source_url|tracked_link)"\s*:\s*"(https?:[^"]+)"/g;
  let m;
  while ((m = re.exec(html))) candidates.push(m[1].replace(/\\\//g, "/").replace(/\\u0026/g, "&"));
  return candidates.map(String).find((u) => /^https?:\/\//i.test(u) && !isPinterest(u) && !/pinimg\.com/i.test(u)) || "";
}

function pinImage(html) {
  return meta(html, "og:image");
}

function pageText(html) {
  return clean(String(html || "")
    .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|li|div|h\d|tr)>/gi, "\n"))
    .slice(0, 30000);
}

function pageTitle(html) {
  return meta(html, "og:title") || clean((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
}

/* Only public http(s) addresses: no local network, no other schemes. */
/* Addresses a public recipe page can never live at: loopback, private networks, link-local
   (cloud metadata), carrier NAT, multicast, and IPv6 forms that wrap an IPv4 address. */
const BLOCKED4 = new net.BlockList();
const BLOCKED6 = new net.BlockList(); /* kept apart: Node matches IPv4 checks against ::ffff: rules */
[["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]]
  .forEach(([a, p]) => BLOCKED4.addSubnet(a, p, "ipv4"));
[["::", 96], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64], ["2001:db8::", 32],
  ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8]]
  .forEach(([a, p]) => BLOCKED6.addSubnet(a, p, "ipv6"));

function isPrivateIp(ip) {
  const v = String(ip || "").replace(/^\[|\]$/g, "").toLowerCase();
  if (net.isIPv4(v)) return BLOCKED4.check(v, "ipv4");
  if (net.isIPv6(v)) return BLOCKED6.check(v, "ipv6");
  return true; /* not an address at all: refuse */
}

/* An error whose message is safe and useful to show the person. */
function userError(msg) {
  const e = new Error(msg);
  e.userFacing = true;
  return e;
}

function checkUrl(url) {
  let u;
  try { u = new URL(String(url).trim()); } catch (e) { throw userError("That doesn't look like a web link."); }
  if (!/^https?:$/.test(u.protocol)) throw userError("Only web links (http or https) can be read.");
  if (u.username || u.password) throw userError("Links with a username or password can't be read.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || /\.(local|internal)$/i.test(host) || (net.isIP(host) && isPrivateIp(host))) {
    throw userError("That link points to a private address.");
  }
  return u.toString();
}

module.exports = { recipeFromHtml, pinSource, pinImage, pageText, pageTitle, isPinterest, checkUrl, isPrivateIp, userError };
