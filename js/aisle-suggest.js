/* Store Run aisle suggester.
 *
 * Guesses which aisle/section an item belongs in from its name, e.g. "bananas" ->
 * PRODUCE, "milk" -> DAIRY & EGGS. If it can't tell, it says "OTHER".
 *
 * Two sources, checked in this order:
 *   1. Learned corrections: when the shopper picks a different section for an item,
 *      the app calls remember(name, section) and that wins next time. Stored by the
 *      app in localStorage; this file only reads/writes the plain object it's handed.
 *   2. A built-in keyword list. The longest matching keyword wins, so "peanut butter"
 *      beats "butter" and "frozen peas" beats "peas".
 *
 * Pure logic, no page access: runs in the browser and in Node
 * (tests/aisle-suggest.test.js). Plain ES5 to match index.html.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) { module.exports = factory(); }
  else { root.StoreRunAisles = factory(); }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var FALLBACK = "OTHER";

  /* Section -> keywords. Keywords are lowercase, singular, and may be phrases. */
  var KEYWORDS = {
    "PRODUCE": [
      "apple", "banana", "orange", "lemon", "lime", "grapefruit", "clementine", "mandarin",
      "grape", "strawberry", "blueberry", "raspberry", "blackberry", "berries", "cherry",
      "peach", "pear", "plum", "nectarine", "apricot", "mango", "pineapple", "kiwi", "melon",
      "watermelon", "cantaloupe", "honeydew", "pomegranate", "fig", "avocado", "tomato",
      "cherry tomato", "potato", "sweet potato", "yam", "onion", "red onion", "shallot",
      "scallion", "green onion", "leek", "garlic", "ginger", "carrot", "celery", "cucumber",
      "persian cucumber", "zucchini", "squash", "butternut squash", "eggplant", "pepper",
      "bell pepper", "jalapeno", "jalapeño", "serrano", "poblano", "chili pepper", "lettuce",
      "romaine", "spinach", "baby spinach", "kale", "arugula", "chard", "collard", "cabbage",
      "bok choy", "broccoli", "broccolini", "cauliflower", "brussels sprout", "asparagus",
      "green bean", "snap pea", "snow pea", "pea", "corn", "mushroom", "radish", "beet",
      "turnip", "parsnip", "fennel", "artichoke", "okra", "salad", "salad mix", "spring mix",
      "herb", "cilantro", "parsley", "basil", "mint", "dill", "thyme", "rosemary", "sage",
      "chive", "oregano fresh", "lemongrass", "bean sprout", "sprout", "microgreen", "produce"
    ],
    "MEAT & SEAFOOD": [
      "chicken", "chicken breast", "chicken thigh", "drumstick", "wing", "turkey",
      "ground turkey", "beef", "ground beef", "steak", "brisket", "chuck", "chuck roast",
      "roast", "short rib", "rib", "sirloin", "ribeye", "flank", "pork", "pork chop",
      "pork shoulder", "pork loin", "tenderloin", "lamb", "veal", "sausage", "bratwurst",
      "chorizo", "bacon", "ham", "meatball", "ground meat", "salmon", "tuna steak", "cod",
      "tilapia", "halibut", "trout", "shrimp", "prawn", "scallop", "crab", "lobster",
      "mussel", "clam", "fish", "seafood", "duck", "hot dog"
    ],
    "DAIRY & EGGS": [
      "milk", "whole milk", "oat milk", "almond milk", "soy milk", "egg", "butter", "cream",
      "heavy cream", "half and half", "half & half", "sour cream", "cream cheese", "yogurt",
      "greek yogurt", "kefir", "cheese", "cheddar", "mozzarella", "parmesan", "parmigiano",
      "feta", "goat cheese", "ricotta", "cottage cheese", "provolone", "swiss", "gouda",
      "brie", "halloumi", "paneer", "shredded cheese", "creamer", "ghee"
    ],
    "BAKERY & BREAD": [
      "bread", "baguette", "sourdough", "ciabatta", "croissant", "bagel", "brioche", "roll",
      "dinner roll", "bun", "hamburger bun", "hot dog bun", "pita", "naan", "focaccia",
      "muffin", "english muffin", "donut", "cake", "pie", "tortilla", "flatbread", "lavash"
    ],
    "DELI & SPECIALTY": [
      "deli", "salami", "prosciutto", "pepperoni", "turkey slices", "deli meat", "sliced turkey",
      "rotisserie chicken", "hummus", "olive", "pesto", "dip", "tzatziki", "guacamole",
      "salsa fresca", "charcuterie"
    ],
    "FROZEN": [
      "frozen", "ice cream", "gelato", "sorbet", "popsicle", "frozen pizza", "frozen vegetable",
      "frozen fruit", "frozen peas", "frozen corn", "frozen berries", "dumpling", "gyoza",
      "waffle", "tater tot", "fries", "french fries", "ice"
    ],
    "BREAKFAST": [
      "cereal", "oatmeal", "oats", "rolled oats", "granola", "pancake mix", "maple syrup",
      "syrup", "pop tart"
    ],
    "BAKING": [
      "flour", "sugar", "brown sugar", "powdered sugar", "baking soda", "baking powder",
      "yeast", "vanilla", "vanilla extract", "chocolate chip", "cocoa", "cornstarch",
      "molasses", "sprinkles", "cake mix", "brownie mix", "pie crust"
    ],
    "PASTA & GRAINS": [
      "pasta", "spaghetti", "penne", "rigatoni", "fusilli", "linguine", "fettuccine",
      "macaroni", "orzo", "lasagna", "noodle", "egg noodle", "ramen", "udon", "soba", "rice",
      "basmati", "jasmine rice", "brown rice", "quinoa", "couscous", "farro", "barley",
      "bulgur", "lentil", "polenta", "breadcrumb", "panko"
    ],
    "CANNED & JARRED": [
      "canned", "can of", "tomato sauce", "tomato paste", "crushed tomato", "diced tomato",
      "whole peeled tomato", "san marzano", "broth", "stock", "chicken broth", "beef broth",
      "vegetable broth", "chicken stock", "bean", "black bean", "kidney bean", "chickpea",
      "garbanzo", "cannellini", "pinto bean", "refried bean", "coconut milk", "tuna",
      "canned tuna", "sardine", "anchovy", "soup", "pickle", "capers", "artichoke heart",
      "roasted red pepper", "jam", "jelly", "peanut butter", "almond butter", "nutella",
      "applesauce", "marinara", "pasta sauce", "salsa"
    ],
    "OILS, SAUCES & CONDIMENTS": [
      "oil", "olive oil", "vegetable oil", "canola oil", "sesame oil", "avocado oil",
      "coconut oil", "cooking spray", "vinegar", "balsamic", "rice vinegar", "soy sauce",
      "tamari", "fish sauce", "oyster sauce", "hoisin", "sriracha", "hot sauce", "ketchup",
      "mustard", "dijon", "mayo", "mayonnaise", "relish", "bbq sauce", "barbecue sauce",
      "worcestershire", "honey", "tahini", "dressing", "ranch", "teriyaki", "sauce"
    ],
    "SPICES & SEASONINGS": [
      "salt", "kosher salt", "sea salt", "black pepper", "peppercorn", "cumin", "paprika",
      "smoked paprika", "chili powder", "cayenne", "red pepper flake", "turmeric",
      "coriander", "cinnamon", "nutmeg", "clove", "cardamom", "allspice", "garlic powder",
      "onion powder", "oregano", "dried oregano", "bay leaf", "bay leaves", "dried thyme", "italian seasoning",
      "curry powder", "garam masala", "za'atar", "zaatar", "sumac", "seasoning", "spice",
      "everything bagel seasoning", "bouillon"
    ],
    "SNACKS & NUTS": [
      "chip", "tortilla chip", "potato chip", "pretzel", "cracker", "popcorn", "nut", "almond",
      "walnut", "pecan", "cashew", "peanut", "pistachio", "trail mix", "granola bar",
      "protein bar", "cookie", "chocolate", "candy", "dried fruit", "raisin", "date",
      "seaweed snack", "rice cake", "goldfish"
    ],
    "BEVERAGES": [
      "water", "sparkling water", "seltzer", "soda", "juice", "orange juice", "apple juice",
      "lemonade", "coffee", "tea", "kombucha", "beer", "wine", "sports drink", "gatorade",
      "coconut water"
    ],
    "ASIAN PANTRY": [
      "gochujang", "gochugaru", "kimchi", "miso", "mirin", "doenjang", "rice cake tteok",
      "tteok", "furikake", "nori", "dashi", "sambal", "chili crisp", "chili oil"
    ],
    "HOUSEHOLD": [
      "paper towel", "toilet paper", "tissue", "napkin", "trash bag", "garbage bag",
      "aluminum foil", "foil", "plastic wrap", "parchment", "zip bag", "ziploc", "sandwich bag",
      "dish soap", "dishwasher", "detergent", "laundry", "sponge", "soap", "hand soap",
      "shampoo", "conditioner", "toothpaste", "toothbrush", "deodorant", "cleaner", "bleach",
      "wipes", "diaper", "battery", "light bulb"
    ]
  };

  /* Words that describe a quantity or prep, not the item. Stripped before matching. */
  var NOISE = /\b(\d+([.,\/]\d+)?|lbs?|oz|ounces?|pounds?|kg|g|pk|pack|packs|bag|bags|box|boxes|bunch|bunches|dozen|ct|count|large|small|medium|organic|fresh|ripe|bottle|bottles|jar|jars|x)\b/g;

  /* Lowercase, drop quantities and punctuation, collapse spaces. */
  function normalize(name) {
    return String(name || "").toLowerCase()
      .replace(/\(.*?\)/g, " ")
      .replace(/[^a-z0-9'&\u00e0-\u00ff ]+/g, " ")
      .replace(NOISE, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* Crude singular: "tomatoes" -> "tomato", "berries" -> "berry", "eggs" -> "egg". */
  var IE_WORDS = { cookies: 1, brownies: 1, veggies: 1, pies: 1, smoothies: 1, rotisseries: 1 };
  function singular(word) {
    if (word.length <= 3) return word;
    if (IE_WORDS[word]) return word.slice(0, -1);
    if (/ies$/.test(word)) return word.slice(0, -3) + "y";
    if (/(oes|ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
    if (/s$/.test(word) && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
    return word;
  }

  function singularPhrase(text) {
    return text.split(" ").map(singular).join(" ");
  }

  /* Memory key for a name: normalized and singular, so "Bananas" and "banana" match. */
  function key(name) {
    return singularPhrase(normalize(name));
  }

  /* Pre-build [phrase, section] pairs, phrases singularized, longest first. */
  var PAIRS = [];
  Object.keys(KEYWORDS).forEach(function (sec) {
    KEYWORDS[sec].forEach(function (kw) {
      PAIRS.push([singularPhrase(kw.toLowerCase()), sec]);
    });
  });
  PAIRS.sort(function (a, b) { return b[0].length - a[0].length; });

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  /* Built-in guess only, ignoring learned corrections. */
  function builtIn(name) {
    var text = " " + key(name) + " ";
    if (!text.trim()) return null;
    for (var i = 0; i < PAIRS.length; i++) {
      var re = new RegExp("(^|\\s)" + escapeRe(PAIRS[i][0]) + "(?=\\s|$)");
      if (re.test(text)) return PAIRS[i][1];
    }
    return null;
  }

  /* Suggest a section for an item name.
   *   learned: optional { key(name): section } object of the shopper's corrections.
   *   allowed: optional list of sections that exist; a guess not in it falls back.
   * Returns { section, source } where source is "learned", "built-in" or "fallback". */
  function suggest(name, learned, allowed) {
    var k = key(name);
    if (!k) return { section: FALLBACK, source: "fallback" };
    if (learned && Object.prototype.hasOwnProperty.call(learned, k)) {
      return { section: learned[k], source: "learned" };
    }
    var sec = builtIn(name);
    if (sec && (!allowed || allowed.indexOf(sec) !== -1)) return { section: sec, source: "built-in" };
    return { section: FALLBACK, source: "fallback" };
  }

  /* Record a correction into the learned object (mutates and returns it). If the
   * chosen section is what the built-in list would say anyway, drop any old entry
   * instead, so the memory only holds real corrections. */
  function remember(learned, name, section) {
    learned = learned || {};
    var k = key(name);
    if (!k || !section) return learned;
    if (builtIn(name) === section || (!builtIn(name) && section === FALLBACK)) delete learned[k];
    else learned[k] = section;
    return learned;
  }

  return {
    suggest: suggest,
    remember: remember,
    key: key,
    FALLBACK: FALLBACK,
    KEYWORDS: KEYWORDS
  };
});
