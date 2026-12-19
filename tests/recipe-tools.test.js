/* Tests for js/recipe-tools.js (adding and editing recipes in the app).
 *
 * Run in a terminal:   node tests/recipe-tools.test.js
 */
(function (root) {
  "use strict";

  var T = (typeof module === "object" && module.exports && typeof require === "function")
    ? require("../js/recipe-tools.js") : root.StoreRunRecipes;

  var results = [];
  function eq(name, actual, expected) {
    var a = JSON.stringify(actual), e = JSON.stringify(expected);
    results.push({ name: name, ok: a === e, detail: a === e ? "" : "expected " + e + " but got " + a });
  }
  function line(t) { var p = T.parseLine(t); return [p.quantity, p.quantityMax, p.unit, p.name, p.note]; }

  /* parsing ingredient lines */
  eq("plain count", line("1 yellow onion, diced"), [1, null, null, "Yellow onion", "diced"]);
  eq("unit and fraction", line("1/2 cup olive oil"), [0.5, null, "cup", "Olive oil", ""]);
  eq("mixed number", line("1 1/2 tsp ground cumin"), [1.5, null, "tsp", "Ground cumin", ""]);
  eq("unicode fraction", line("\u00bd tsp salt"), [0.5, null, "tsp", "Salt", ""]);
  eq("unicode mixed", line("1\u00bd cups rice"), [1.5, null, "cup", "Rice", ""]);
  eq("range", line("3-4 lbs chuck roast"), [3, 4, "lb", "Chuck roast", ""]);
  eq("range with to", line("2 to 3 cloves garlic, minced"), [2, 3, "clove", "Garlic", "minced"]);
  eq("can with size", line("2 (14.5 oz) cans diced tomatoes, drained"), [2, null, "can", "Diced tomatoes (14.5 oz)", "drained"]);
  eq("no amount", line("Kosher salt, to taste"), [null, null, null, "Kosher salt", "to taste"]);
  eq("trailing to taste", line("black pepper to taste"), [null, null, null, "Black pepper", "to taste"]);
  eq("bullet and decimal", line("\u2022 1.5 lb chicken thighs"), [1.5, null, "lb", "Chicken thighs", ""]);
  eq("numbered list", line("2. 8 large eggs"), [8, null, null, "Eggs", "large"]);
  eq("unit word with period", line("2 Tbsp. soy sauce"), [2, null, "tbsp", "Soy sauce", ""]);
  eq("'of' dropped", line("1 cup of milk"), [1, null, "cup", "Milk", ""]);
  eq("not a unit", line("2 carrots"), [2, null, null, "Carrots", ""]);
  eq("raw kept", T.parseLine("  2 cups flour ").raw, "2 cups flour");
  eq("size after the unit", line("1 cup (240 ml) chicken broth"), [1, null, "cup", "Chicken broth (240 ml)", ""]);
  eq("size 'each' after the unit", line("2 cans (14.5 oz each) diced tomatoes"), [2, null, "can", "Diced tomatoes (14.5 oz)", ""]);
  eq("size before the unit", line("1 14-ounce can coconut milk"), [1, null, "can", "Coconut milk (14 oz)", ""]);
  eq("capital T is tablespoon", line("1 T soy sauce"), [1, null, "tbsp", "Soy sauce", ""]);
  eq("small t is teaspoon", line("1 t salt"), [1, null, "tsp", "Salt", ""]);
  eq("optional is flagged", [T.parseLine("1-2 tsp red pepper flakes (optional)").name, T.parseLine("1-2 tsp red pepper flakes (optional)").optional], ["Red pepper flakes", true]);
  eq("size word goes to the note", line("1 small onion, diced"), [1, null, null, "Onion", "small; diced"]);
  eq("juice of", line("Juice of 1 lime"), [1, null, null, "Lime", "juice"]);
  eq("pinch of", line("Pinch of salt"), [null, null, null, "Salt", "a pinch"]);
  eq("unit typed in the editor", [T.normalizeUnit("Cups"), T.normalizeUnit("T"), T.normalizeUnit(""), T.normalizeUnit("sachet")], ["cup", "tbsp", null, "sachet"]);
  eq("method lines are not ingredients", T.parseText("2 eggs\nInstructions:\nPreheat oven to 400.").length, 1);

  var block = T.parseText("Ingredients\n\n1 lb pasta\nSauce:\n- 2 tbsp butter\n- 3 cloves garlic\n\n");
  eq("block: line count", block.length, 3);
  eq("block: headings become groups", block.map(function (p) { return p.group; }), ["", "Sauce", "Sauce"]);

  /* amounts typed in the editor */
  eq("amount: range", T.parseAmount("3-4"), { quantity: 3, quantityMax: 4, ok: true });
  eq("amount: blank", T.parseAmount(""), { quantity: null, quantityMax: null, ok: true });
  eq("amount: nonsense", T.parseAmount("lots").ok, false);
  eq("format amount", T.formatAmount({ quantity: 1.5, quantityMax: null }), "1 1/2");
  eq("format range", T.formatAmount({ quantity: 0.333, quantityMax: 0.5 }), "1/3-1/2");

  /* names, ids, duplicates */
  eq("name from link", T.nameFromUrl("https://example.com/recipes/easy-shakshuka-with-feta/"), "Easy shakshuka with feta");
  eq("name from a numbered link", T.nameFromUrl("https://cooking.example.com/recipes/1017256-french-onion-soup"), "French onion soup");
  eq("no name from a pin number", T.nameFromUrl("https://www.pinterest.com/pin/123456789012/"), "");
  var lib = [
    { id: "turkey-chili", name: "Turkey Chili", aliases: ["Chili"], category: "Turkey", sourceUrl: "https://site.com/chili/",
      ingredients: [{ section: "PRODUCE", store: "Trader Joe's" }, { section: "PRODUCE", store: "Trader Joe's" }, { section: "MEAT & SEAFOOD", store: "Lidl" }] },
    { id: "pesto-pasta", name: "Pesto pasta", category: "Vegetarian", ingredients: [{ section: "PRODUCE", store: "Lidl" }] }
  ];
  eq("new id is unique", T.newId("Turkey chili!", lib), "turkey-chili-2");
  eq("duplicate by name", T.findDuplicate(lib, "turkey  CHILI", "").id, "turkey-chili");
  eq("duplicate by alias", T.findDuplicate(lib, "chili", "").id, "turkey-chili");
  eq("duplicate by link", T.findDuplicate(lib, "Something", "http://www.site.com/chili").id, "turkey-chili");
  eq("not a duplicate of itself", T.findDuplicate(lib, "Turkey chili", "", "turkey-chili"), null);
  eq("store from the library's habits", T.storeForSection(lib, "PRODUCE", ["Lidl", "Trader Joe's"]), "Trader Joe's");
  eq("store falls back to the first", T.storeForSection(lib, "FROZEN", ["Lidl", "Trader Joe's"]), "Lidl");
  eq("protein guess", T.guessCategory(["Olive oil", "Boneless chicken thighs"]), "Chicken");
  eq("broth doesn't make it chicken", T.guessCategory(["Chicken broth", "Beef chuck roast"]), "Beef & lamb");
  eq("no protein, no guess", T.guessCategory(["Eggs", "Feta"]), "");

  var g = T.toIngredient(T.parseLine("2 tsp smoked paprika"), { suggest: function () { return "SPICES & SEASONINGS"; }, recipes: lib, storeOrder: ["Lidl"] });
  eq("pantry sections are flagged", g.flag, true);
  eq("amounts scale", g.scales, true);
  eq("no amount, no scaling", T.toIngredient(T.parseLine("salt to taste"), {}).scales, false);

  /* in-app edits over the library */
  var merged = T.applyEdits(lib, {
    "pesto-pasta": { id: "pesto-pasta", deleted: true },
    "turkey-chili": { id: "turkey-chili", name: "Turkey chili (edited)", category: "Turkey" },
    "shakshuka": { id: "shakshuka", name: "Shakshuka", category: "Other" }
  });
  eq("edits replace, delete and add", merged.map(function (r) { return r.name; }), ["Turkey chili (edited)", "Shakshuka"]);

  var groups = T.groupByCategory([
    { name: "zucchini bake", category: "Other" }, { name: "Beef stew", category: "Beef & lamb" },
    { name: "Apple salad", category: "Other" }, { name: "Chicken tacos", category: "Chicken" },
    { name: "Bean soup", category: "Vegetarian" }, { name: "Arroz con pollo", category: "Chicken" }
  ], ["Chicken", "Beef & lamb", "Vegetarian"]);
  eq("grouped in category order, Other last", groups.map(function (x) { return x.category; }), ["Chicken", "Beef & lamb", "Vegetarian", "Other"]);
  eq("A to Z within a category", groups[0].recipes.map(function (r) { return r.name; }), ["Arroz con pollo", "Chicken tacos"]);
  eq("A to Z ignores case", groups[3].recipes.map(function (r) { return r.name; }), ["Apple salad", "zucchini bake"]);
  eq("export categories include Other", T.categoriesFor([], ["Chicken"]), ["Chicken", "Other"]);

  var scan = T.fromScannedText([
    "142", "WEEKNIGHT SHAKSHUKA", "Serves 4", "Prep time: 10 min", "",
    "Ingredients", "e 2 tbsp olive oil", "• 1 onion, chopped", "l/2 tsp cumin", "« 1 (28 oz) can crushed tomatoes", "6 large eggs",
    "Directions", "1. Heat the oil in a large skillet over medium heat and cook the onion until soft, about 5 minutes."
  ].join("\n"));
  eq("photo text: title found above Ingredients", scan.name, "Weeknight shakshuka");
  eq("photo text: only the ingredient lines, cleaned", scan.text.split("\n"),
    ["2 tbsp olive oil", "1 onion, chopped", "1/2 tsp cumin", "1 (28 oz) can crushed tomatoes", "6 large eggs"]);
  var scan2 = T.fromScannedText("2 cups rice\n1 lb chicken thighs\nServes 4\nMethod\nCook the rice.");
  eq("photo text: no heading keeps lines before the method", [scan2.name, scan2.text], ["", "2 cups rice\n1 lb chicken thighs"]);
  eq("photo text: parses into ingredients", T.parseText(scan.text).map(function (p) { return p.name; }).slice(0, 3), ["Olive oil", "Onion", "Cumin"]);

  var scan3 = T.fromScannedText("SHAKSHUKA\nPreparation time: 10 minutes\nIngredients\n2 cups flour\nTo make the glaze\n1 cup sugar\nNotes:\n1 (28 oz) can tomatoes,\npreferably San Marzano\nMethod\nMix it all.");
  eq("photo text: prep time and sub-headings don't end the list; wrapped lines joined", [scan3.name, scan3.text.split("\n")],
    ["Shakshuka", ["2 cups flour", "To make the glaze", "1 cup sugar", "1 (28 oz) can tomatoes, preferably San Marzano"]]);
  var scan4 = T.fromScannedText("Directions\nStir well.\nBEAN SOUP\nIngredients\n1 can beans");
  eq("photo text: directions read first (two columns)", [scan4.name, scan4.text], ["Bean soup", "1 can beans"]);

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
  } else { root.StoreRunRecipeReport = report; }
})(typeof self !== "undefined" ? self : this);
