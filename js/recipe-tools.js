/* Store Run recipe tools: the pure logic behind adding and editing recipes in the app.
 *
 *   parseLine("2 (14.5 oz) cans diced tomatoes, drained")
 *     -> { quantity:2, quantityMax:null, unit:"can", name:"Diced tomatoes (14.5 oz)", note:"drained", raw:"..." }
 *   parseText(block)            -> one parsed line per ingredient, with recipe headings as groups
 *   applyEdits(recipes, edits)  -> the library's recipes with in-app additions, edits and deletions laid over
 *   findDuplicate(...)          -> an existing recipe with the same name, alias or source link
 *
 * No page access, no network: runs in the browser and in Node (tests/recipe-tools.test.js).
 * Plain ES5 to match index.html.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.StoreRunRecipes = factory(); }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* The category for recipes with no main protein (or where it doesn't apply). */
  var OTHER = "Other";

  /* Suggested tags. Recipes may also carry tags already in the library. */
  var TAGS = ["weeknight", "slow cooker", "make-ahead", "kid-friendly", "freezer"];

  /* Sections whose items are usually in the pantry already: flagged "check pantry". */
  var PANTRY_SECTIONS = { "SPICES & SEASONINGS": 1, "OILS, SAUCES & CONDIMENTS": 1, "BAKING": 1 };

  /* Written unit -> the unit the library uses. */
  var UNITS = {
    tsp: "tsp", tsps: "tsp", teaspoon: "tsp", teaspoons: "tsp",
    tbsp: "tbsp", tbsps: "tbsp", tbs: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp",
    cup: "cup", cups: "cup", c: "cup",
    oz: "oz", ounce: "oz", ounces: "oz",
    lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
    g: "g", gram: "g", grams: "g", kg: "kg", ml: "ml", l: "l", liter: "l", liters: "l",
    clove: "clove", cloves: "clove", can: "can", cans: "can", jar: "jar", jars: "jar",
    box: "box", boxes: "box", pack: "pack", packs: "pack", package: "package", packages: "package",
    packet: "packet", packets: "packet", bunch: "bunch", bunches: "bunch", head: "head", heads: "head",
    sprig: "sprig", sprigs: "sprig", pinch: "pinch", pinches: "pinch", handful: "handful", handfuls: "handful",
    loaf: "loaf", loaves: "loaf", carton: "carton", cartons: "carton", container: "container", containers: "container",
    stalk: "stalk", stalks: "stalk", slice: "slice", slices: "slice", inch: "inch", inches: "inch"
  };

  var FRACTIONS = { "\u00bd": "1/2", "\u2153": "1/3", "\u2154": "2/3", "\u00bc": "1/4", "\u00be": "3/4",
    "\u215b": "1/8", "\u215c": "3/8", "\u215d": "5/8", "\u215e": "7/8", "\u2155": "1/5", "\u2159": "1/6" };

  var NUM = "(\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d+(?:\\.\\d+)?|\\.\\d+)";
  var QTY_RE = new RegExp("^" + NUM + "(?:\\s*(?:-|\u2013|to)\\s*" + NUM + ")?\\s*");

  function toNumber(s) {
    s = String(s).trim();
    var m = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
    if (m) return +m[1] + (+m[2]) / (+m[3]);
    m = s.match(/^(\d+)\/(\d+)$/);
    if (m) return +m[2] ? (+m[1]) / (+m[2]) : NaN;
    return parseFloat(s);
  }

  function round3(n) { return Math.round(n * 1000) / 1000; }

  function capital(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  function cleanLine(text) {
    var s = String(text == null ? "" : text);
    Object.keys(FRACTIONS).forEach(function (f) {
      s = s.split(f).join(" " + FRACTIONS[f]);
    });
    return s
      .replace(/^\s*(?:[-*\u2022\u25aa\u25cf\u2610\u2611\u25a2\u25cb]|\d+[.)](?=\s))\s*/, "")  // bullets, checkboxes, "1."
      .replace(/(\d)\s+(\d+\/\d+)/, "$1 $2")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* One ingredient line -> { quantity, quantityMax, unit, name, note, raw }. */
  function parseLine(text) {
    var raw = String(text == null ? "" : text).trim();
    var s = cleanLine(raw);
    var out = { quantity: null, quantityMax: null, unit: null, name: "", note: "", optional: false, raw: raw };
    var m = s.match(QTY_RE);
    if (m) {
      var a = toNumber(m[1]), b = m[2] ? toNumber(m[2]) : null;
      if (a > 0) {
        out.quantity = round3(a);
        if (b && b > a) out.quantityMax = round3(b);
        s = s.slice(m[0].length);
      }
    }
    /* "2 (14.5 oz) cans tomatoes": a size in brackets right after the number */
    var size = "";
    var sm = s.match(/^\(([^)]*)\)\s*/);
    if (sm && out.quantity != null) { size = sm[1].trim(); s = s.slice(sm[0].length); }
    /* "1 14-ounce can coconut milk": a size before the unit */
    var pre = s.match(/^(\d+(?:\.\d+)?)[- ](ounce|oz|pound|lb|gram|g)\b\.?\s*/i);
    if (pre && out.quantity != null && !size) { size = pre[1] + " " + (UNITS[pre[2].toLowerCase()] || pre[2]); s = s.slice(pre[0].length); }
    var um = s.match(/^([a-zA-Z]+)\.?(?=\s|$|\()\s*/);
    if (um && out.quantity != null) {
      var w = um[1], u = w === "T" ? "tbsp" : w === "t" ? "tsp" : UNITS[w.toLowerCase()];
      /* a lone "c" or "l" is only a unit when something follows it */
      if (u && !((w.toLowerCase() === "c" || w.toLowerCase() === "l") && !s.slice(um[0].length))) {
        out.unit = u;
        s = s.slice(um[0].length);
        /* "1 cup (240 ml) broth", "2 cans (14.5 oz each) tomatoes" */
        var after = s.match(/^\(([^)]*)\)\s*/);
        if (after) { if (!size) size = after[1].replace(/\s+each$/i, "").trim(); s = s.slice(after[0].length); }
      }
    }
    if (out.quantity == null) {
      /* "Juice of 1 lime", "Pinch of salt" */
      var jm = s.match(/^(juice|zest) of (\d+(?:\.\d+)?) (.+)$/i);
      if (jm) { out.quantity = +jm[2]; out.note = jm[1].toLowerCase(); s = jm[3]; }
      var pm = s.match(/^(a )?(pinch|dash|handful) of (.+)$/i);
      if (pm) { s = pm[3]; out.note = "a " + pm[2].toLowerCase(); }
    }
    s = s.replace(/^of\s+/i, "");
    if (/\(optional\)/i.test(s) || /^optional:?\s/i.test(s)) {
      out.optional = true;
      s = s.replace(/\(optional\)/ig, "").replace(/^optional:?\s*/i, "").trim();
    }
    var comma = s.indexOf(",");
    if (comma > 0) { out.note = s.slice(comma + 1).trim(); s = s.slice(0, comma); }
    s = s.replace(/\s+(to taste|for garnish|to garnish|for serving|optional)$/i, function (w) {
      out.note = out.note ? w.trim() + "; " + out.note : w.trim();
      return "";
    });
    /* size words describe the item, not what to buy: keep them in the note so names merge */
    var sw = s.match(/^(small|medium|large|extra[- ]large|jumbo)\s+(.+)$/i);
    if (sw) { out.note = out.note ? sw[1].toLowerCase() + "; " + out.note : sw[1].toLowerCase(); s = sw[2]; }
    out.name = capital(s.trim()) + (size ? " (" + size + ")" : "");
    return out;
  }

  /* A pasted block -> parsed lines. "Sauce:" style lines become the group for what follows. */
  function parseText(block) {
    var group = "", out = [], stop = false;
    String(block || "").split(/\r?\n/).forEach(function (line) {
      var t = cleanLine(line);
      if (!t || stop) return;
      /* a pasted page: the method starts here, so no more ingredients */
      if (/^(instructions|directions|method|steps|preparation|how to make( it)?)\b:?$/i.test(t)) { stop = true; return; }
      if (/:$/.test(t) && t.length < 40 && !/\d/.test(t)) { group = capital(t.replace(/:$/, "").trim()); return; }
      if (/^(ingredients|for the .*|to make the .*|to serve)$/i.test(t)) { group = /^ingredients$/i.test(t) ? "" : capital(t); return; }
      var p = parseLine(line);
      if (!p.name) return;
      p.group = group;
      out.push(p);
    });
    return out;
  }

  /* Text read from a photo of a recipe page -> { name, text }: the ingredient lines only (as
     text for the person to check), and the title when one is easy to spot. Photo text is
     messy, so this only trims what is clearly not an ingredient. */
  /* a heading on its own line ("Method", "Directions:"), not "Preparation time: 10 min" */
  var METHOD_HEAD = /^(instructions|directions|method|steps|preparation|procedure|how to make( it)?)\s*:?$/i;
  var NOT_ING = /^(serves|servings|makes|yield|prep|cook|total|active|time|ready in|calories|per serving|page)\b|^notes?\s*:?$/i;
  function fromScannedText(raw) {
    var lines = String(raw || "").split(/\r?\n/).map(function (l) {
      return l
        .replace(/^\s*[«»°·•*©®]\s*/, "")              // bullets the reader turns into symbols
        .replace(/^\s*[eo]\s+(?=[\d\u00bc-\u00be\u2150-\u215e])/, "")  // ...or into "e"/"o"
        .replace(/(^|\s)[lI|](?=\/\d)/g, "$11")          // "l/2" -> "1/2"
        .replace(/\s+/g, " ").trim();
    }).filter(function (l) { return /[a-z]/i.test(l); });
    /* a line the reader wrapped: "1 (28 oz) can tomatoes," + "preferably San Marzano" */
    lines = lines.reduce(function (out, l) {
      var prev = out[out.length - 1];
      if (prev && (/(,| and| or)$/i.test(prev) || /^\(/.test(l))) out[out.length - 1] = prev + " " + l;
      else out.push(l);
      return out;
    }, []);
    var start = -1, end = lines.length, i;
    for (i = 0; i < lines.length; i++) if (/^ingredients\b/i.test(lines[i])) { start = i; break; }
    for (i = start + 1; i < lines.length; i++) if (METHOD_HEAD.test(lines[i])) { end = i; break; }
    var name = "";
    if (start > 0) {
      for (i = 0; i < start && !name; i++) {
        var t = lines[i];
        if (t.length >= 3 && t.length <= 60 && !/^\d/.test(t) && !NOT_ING.test(t) && !METHOD_HEAD.test(t) && !/\.$/.test(t) && /[a-z]{3}/i.test(t)) name = capital(t.toLowerCase() === t || t.toUpperCase() === t ? t.toLowerCase() : t);
      }
    }
    var keep = lines.slice(start + 1, end).filter(function (t) {
      if (NOT_ING.test(t)) return false;
      if (t.length > 90) return false;                                  // a sentence of the method
      if (/\.$/.test(t) && t.split(" ").length > 10) return false;
      if (/^\d+$/.test(t)) return false;                                // a page number
      return true;
    });
    return { name: name, text: keep.join("\n") };
  }

  /* "https://site.com/recipes/easy-shakshuka-with-feta/" -> "Easy shakshuka with feta" */
  function nameFromUrl(url) {
    var path;
    try { path = new URL(url).pathname; } catch (e) { return ""; }
    var parts = path.split("/").filter(function (p) { return p && !/^\d+$/.test(p); });
    var last = parts.length ? parts[parts.length - 1] : "";
    last = decodeURIComponent(last).replace(/\.(html?|php|aspx?)$/i, "").replace(/[-_]+/g, " ").trim();
    last = last.replace(/^\d+\s+/, "");   // "1017256-french-onion-soup"
    if (!last || /^(recipe|recipes|pin|index)$/i.test(last) || /^\d+$/.test(last.replace(/\s/g, ""))) return "";
    return capital(last.toLowerCase());
  }

  function slug(name) {
    return String(name || "").toLowerCase()
      .replace(/['\u2019]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "recipe";
  }

  /* A recipe id not already in use. */
  function newId(name, recipes) {
    var used = {};
    (recipes || []).forEach(function (r) { used[r.id] = true; });
    var base = slug(name), id = base, n = 2;
    while (used[id]) id = base + "-" + (n++);
    return id;
  }

  function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }

  function normUrl(u) {
    return String(u || "").trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/+$/, "");
  }

  /* An existing recipe (other than exceptId) with the same name, alias or source link. */
  function findDuplicate(recipes, name, url, exceptId) {
    var n = norm(name), u = normUrl(url);
    for (var i = 0; i < (recipes || []).length; i++) {
      var r = recipes[i];
      if (r.id === exceptId) continue;
      if (n && (norm(r.name) === n || (r.aliases || []).some(function (a) { return norm(a) === n; }))) return r;
      if (u && r.sourceUrl && normUrl(r.sourceUrl) === u) return r;
    }
    return null;
  }

  /* The store the library most often uses for a section, else the first store. */
  function storeForSection(recipes, section, storeOrder) {
    var count = {};
    (recipes || []).forEach(function (r) {
      (r.ingredients || []).forEach(function (g) {
        if (g.section === section && g.store) count[g.store] = (count[g.store] || 0) + 1;
      });
    });
    var best = null;
    Object.keys(count).forEach(function (s) {
      if (!storeOrder || storeOrder.indexOf(s) !== -1) {
        if (best === null || count[s] > count[best]) best = s;
      }
    });
    return best || (storeOrder && storeOrder[0]) || "";
  }

  var PROTEINS = [
    ["Chicken", /\bchicken\b/], ["Turkey", /\bturkey\b/],
    ["Beef & lamb", /\b(beef|steak|chuck|brisket|lamb|sirloin|short ribs?)\b/],
    ["Pork", /\b(pork|bacon|ham|sausage|chorizo|prosciutto|pancetta)\b/],
    ["Fish & seafood", /\b(fish|salmon|tuna|cod|tilapia|shrimp|prawns?|scallops?|crab|halibut|mahi|trout|seafood)\b/]
  ];

  /* A first guess at the main protein from the ingredient names, or "" to let the cook pick. */
  function guessCategory(names, categories) {
    var best = "", bestN = 0;
    PROTEINS.forEach(function (p) {
      if (categories && categories.indexOf(p[0]) === -1) return;
      /* broth and stock flavour a dish; they don't make it a chicken dish */
      var n = (names || []).filter(function (nm) {
        var t = String(nm).toLowerCase();
        return p[1].test(t) && !/\b(broth|stock|bouillon|base|fat|drippings)\b/.test(t);
      }).length;
      if (n > bestN) { best = p[0]; bestN = n; }
    });
    return best;
  }

  /* What someone typed in the Unit box -> the library's unit ("Cups" -> "cup"), or null. */
  function normalizeUnit(text) {
    var t = String(text || "").trim().replace(/\.$/, "");
    if (!t) return null;
    if (t === "T") return "tbsp";
    if (t === "t") return "tsp";
    return UNITS[t.toLowerCase()] || t.toLowerCase();
  }

  /* A parsed line -> a library ingredient. suggest(name) gives the section. */
  function toIngredient(p, opts) {
    opts = opts || {};
    var section = opts.section || (opts.suggest ? opts.suggest(p.name) : "OTHER") || "OTHER";
    return {
      name: p.name,
      quantity: p.quantity,
      quantityMax: p.quantityMax,
      unit: p.unit,
      scales: p.quantity != null,
      store: opts.store || storeForSection(opts.recipes, section, opts.storeOrder),
      section: section,
      flag: !!PANTRY_SECTIONS[section],
      optional: !!p.optional,
      onHand: false,
      note: p.note || "",
      group: p.group || "",
      raw: p.raw || ""
    };
  }

  /* "3", "3-4", "1/2", "1 1/2" -> {quantity, quantityMax}; "" -> nulls. */
  function parseAmount(text) {
    var t = cleanLine(text);
    if (!t) return { quantity: null, quantityMax: null, ok: true };
    var m = t.match(new RegExp("^" + NUM + "(?:\\s*(?:-|\u2013|to)\\s*" + NUM + ")?$"));
    if (!m) return { quantity: null, quantityMax: null, ok: false };
    var a = toNumber(m[1]), b = m[2] ? toNumber(m[2]) : null;
    if (!(a > 0)) return { quantity: null, quantityMax: null, ok: false };
    return { quantity: round3(a), quantityMax: b && b > a ? round3(b) : null, ok: true };
  }

  function fmt(n) {
    var whole = Math.floor(n + 1e-9), frac = n - whole;
    if (frac < 0.02) return String(whole);
    var dens = [2, 3, 4, 8];
    for (var i = 0; i < dens.length; i++) {
      for (var k = 1; k < dens[i]; k++) {
        if (Math.abs(frac - k / dens[i]) < 0.02) return (whole ? whole + " " : "") + k + "/" + dens[i];
      }
    }
    return String(round3(n));
  }

  /* {quantity, quantityMax} -> "3-4", "1 1/2", "" */
  function formatAmount(g) {
    if (g.quantity == null) return "";
    return fmt(g.quantity) + (g.quantityMax != null ? "-" + fmt(g.quantityMax) : "");
  }

  /* Lay in-app edits over the library's recipes.
   * edits: { id: recipe } where a recipe with deleted:true removes that id.
   * Edited recipes replace the original in place; new ones are added at the end. */
  function applyEdits(recipes, edits) {
    edits = edits || {};
    var seen = {}, out = [];
    (recipes || []).forEach(function (r) {
      seen[r.id] = true;
      var e = edits.hasOwnProperty(r.id) ? edits[r.id] : null;
      if (e && e.deleted) return;
      out.push(e || r);
    });
    Object.keys(edits).forEach(function (id) {
      var e = edits[id];
      if (!seen[id] && e && !e.deleted) out.push(e);
    });
    return out;
  }

  /* Recipes grouped by category, categories in library order (Other last), names A to Z. */
  function groupByCategory(recipes, categories) {
    var cats = (categories || []).filter(function (c) { return c !== OTHER; });
    (recipes || []).forEach(function (r) {
      if (r.category !== OTHER && cats.indexOf(r.category) === -1) cats.push(r.category);
    });
    cats.push(OTHER);
    return cats.map(function (c) {
      return {
        category: c,
        recipes: recipes.filter(function (r) { return r.category === c; })
          .sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }); })
      };
    }).filter(function (g) { return g.recipes.length; });
  }

  /* The categories list for an exported recipes.json: the library's, plus Other and any in use. */
  function categoriesFor(recipes, categories) {
    var out = (categories || []).slice();
    (recipes || []).forEach(function (r) { if (r.category && out.indexOf(r.category) === -1) out.push(r.category); });
    if (out.indexOf(OTHER) === -1) out.push(OTHER);
    return out;
  }

  return {
    OTHER: OTHER,
    TAGS: TAGS,
    parseLine: parseLine,
    parseText: parseText,
    parseAmount: parseAmount,
    formatAmount: formatAmount,
    nameFromUrl: nameFromUrl,
    fromScannedText: fromScannedText,
    newId: newId,
    findDuplicate: findDuplicate,
    storeForSection: storeForSection,
    guessCategory: guessCategory,
    normalizeUnit: normalizeUnit,
    toIngredient: toIngredient,
    applyEdits: applyEdits,
    groupByCategory: groupByCategory,
    categoriesFor: categoriesFor
  };
});
