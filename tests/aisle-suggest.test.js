/* Tests for js/aisle-suggest.js.
 *
 * Run in a terminal:   node tests/aisle-suggest.test.js
 */
(function (root) {
  "use strict";

  var A = (typeof module === "object" && module.exports && typeof require === "function")
    ? require("../js/aisle-suggest.js") : root.StoreRunAisles;

  var results = [];
  function eq(name, actual, expected) {
    results.push({ name: name, ok: actual === expected,
      detail: actual === expected ? "" : "expected " + JSON.stringify(expected) + " but got " + JSON.stringify(actual) });
  }
  function sec(n, learned) { return A.suggest(n, learned).section; }

  /* built-in guesses */
  var cases = {
    "bananas": "PRODUCE", "Bananas": "PRODUCE", "milk": "DAIRY & EGGS", "2 lbs carrots": "PRODUCE",
    "Persian cucumbers": "PRODUCE", "eggs (dozen)": "DAIRY & EGGS", "chuck roast": "MEAT & SEAFOOD",
    "salmon fillets": "MEAT & SEAFOOD", "peanut butter": "CANNED & JARRED", "butter": "DAIRY & EGGS",
    "frozen peas": "FROZEN", "peas": "PRODUCE", "chicken broth": "CANNED & JARRED",
    "chicken thighs": "MEAT & SEAFOOD", "black pepper": "SPICES & SEASONINGS", "red bell pepper": "PRODUCE",
    "olive oil": "OILS, SAUCES & CONDIMENTS", "oat milk": "DAIRY & EGGS", "cream cheese": "DAIRY & EGGS",
    "tomatoes": "PRODUCE", "tomato paste": "CANNED & JARRED", "basmati rice": "PASTA & GRAINS",
    "rice vinegar": "OILS, SAUCES & CONDIMENTS", "paper towels": "HOUSEHOLD", "cookies": "SNACKS & NUTS",
    "berries": "PRODUCE", "bay leaves": "SPICES & SEASONINGS", "gochujang": "ASIAN PANTRY",
    "sourdough bread": "BAKERY & BREAD", "orange juice": "BEVERAGES", "flour": "BAKING",
    "garlic cloves": "PRODUCE", "nutmeg": "SPICES & SEASONINGS"
  };
  Object.keys(cases).forEach(function (n) { eq("suggests " + cases[n] + " for \"" + n + "\"", sec(n), cases[n]); });

  /* unknown -> OTHER, never MEAT */
  eq("unknown item falls back to OTHER", sec("flibbertigibbet"), "OTHER");
  eq("empty name falls back to OTHER", sec(""), "OTHER");
  eq("'rice' is not read as 'ice'", sec("rice"), "PASTA & GRAINS");
  eq("fallback source is reported", A.suggest("zzz").source, "fallback");

  /* learned corrections */
  var mem = {};
  A.remember(mem, "Dave's Killer bread", "BREAD & PACKAGED BAKERY");
  eq("a correction is used next time", sec("Dave's Killer Bread", mem), "BREAD & PACKAGED BAKERY");
  eq("source says learned", A.suggest("dave's killer bread", mem).source, "learned");
  A.remember(mem, "halloumi", "DELI & SPECIALTY");
  eq("plural/singular share a memory", sec("Halloumi", mem), "DELI & SPECIALTY");
  A.remember(mem, "wonton wrappers", "ASIAN PANTRY");
  eq("an unknown item can be taught", sec("wonton wrapper", mem), "ASIAN PANTRY");
  A.remember(mem, "halloumi", "DAIRY & EGGS");
  eq("choosing the built-in answer clears the correction", mem.hasOwnProperty(A.key("halloumi")), false);
  eq("allowed list: missing section falls back", A.suggest("bananas", null, ["DAIRY & EGGS", "OTHER"]).section, "OTHER");

  var failed = results.filter(function (r) { return !r.ok; });
  var report = {
    results: results, passed: results.length - failed.length, failed: failed.length,
    text: function () {
      return results.map(function (r) { return (r.ok ? "PASS " : "FAIL ") + r.name + (r.detail ? "\n    " + r.detail : ""); })
        .join("\n") + "\n\n" + (results.length - failed.length) + " passed, " + failed.length + " failed";
    }
  };
  if (typeof module === "object" && module.exports) {
    if (require.main === module) { console.log(report.text()); process.exit(failed.length ? 1 : 0); }
    module.exports = report;
  } else { root.StoreRunAisleReport = report; }
})(typeof self !== "undefined" ? self : this);
