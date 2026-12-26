/* Shared lists via Firebase (Google sign-in + Firestore). Optional: if js/firebase-config.js
   still has placeholder values, StoreRunSync.enabled is false and the app stays local-only.

   Data layout: collection "lists", one document per weekly list (doc id = list id, a date
   like "2026-10-19"), holding the same JSON the app already uses plus updatedAt/updatedBy. */
(function(){
  "use strict";

  var SDK = "https://www.gstatic.com/firebasejs/10.14.1/";
  var cfg = window.STORERUN_FIREBASE || {};
  var enabled = !!cfg.apiKey && cfg.apiKey.indexOf("PASTE_") !== 0;

  var db = null, auth = null, user = null;
  var authCbs = [];
  var ready = null;

  function loadScript(src){
    return new Promise(function(res, rej){
      var s = document.createElement("script");
      s.src = src;
      s.onload = res;
      s.onerror = function(){ rej(new Error("Couldn't load " + src)); };
      document.head.appendChild(s);
    });
  }

  function init(){
    if(!enabled) return Promise.reject(new Error("Sync is not configured"));
    if(ready) return ready;
    ready = loadScript(SDK + "firebase-app-compat.js")
      .then(function(){ return Promise.all([
        loadScript(SDK + "firebase-auth-compat.js"),
        loadScript(SDK + "firebase-firestore-compat.js")
      ]); })
      .then(function(){
        firebase.initializeApp(cfg);
        auth = firebase.auth();
        db = firebase.firestore();
        /* Keeps edits working with no signal in the store; they sync when you're back online. */
        db.enablePersistence({ synchronizeTabs: true }).catch(function(){});
        auth.getRedirectResult().catch(function(){});
        auth.onAuthStateChanged(function(u){
          user = u;
          authCbs.forEach(function(cb){ cb(u); });
        });
      });
    ready.catch(function(){ ready = null; });
    return ready;
  }

  function onAuth(cb){
    authCbs.push(cb);
    if(user !== null) cb(user);
  }

  function signIn(){
    return init().then(function(){
      var provider = new firebase.auth.GoogleAuthProvider();
      return auth.signInWithPopup(provider).catch(function(e){
        /* Some phone/PWA browsers block popups; fall back to a full-page redirect. */
        if(e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")){
          return auth.signInWithRedirect(provider);
        }
        throw e;
      });
    });
  }

  function signOut(){
    return auth ? auth.signOut() : Promise.resolve();
  }

  function listRef(id){ return db.collection("lists").doc(id); }

  /* Writes the whole list. Returns a promise. */
  function save(id, data){
    var doc = JSON.parse(JSON.stringify(data));   // strips undefined
    doc.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
    doc.updatedBy = (user && user.email) || "";
    return listRef(id).set(doc);
  }

  /* cb(data|null, meta) fires on every change, including our own writes
     (meta.fromCache / meta.hasPendingWrites let the caller ignore those). */
  function watch(id, cb, onError){
    return listRef(id).onSnapshot(function(snap){
      cb(snap.exists ? snap.data() : null, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites
      });
    }, onError || function(){});
  }

  /* cb([{id, week, itemCount, updatedBy}]) newest first. */
  function watchRecent(cb, onError){
    return db.collection("lists").orderBy("updatedAt", "desc").limit(12).onSnapshot(function(q){
      cb(q.docs.map(function(d){
        var x = d.data();
        return { id: d.id, week: x.week || d.id, itemCount: (x.items || []).length, updatedBy: x.updatedBy || "", data: x };
      }));
    }, onError || function(){});
  }

  /* The household's recipe library: three documents in "library" (recipes, staples, routing),
     each holding the JSON file as a string (Firestore can't nest arrays directly). */
  var LIB_DOCS = ["recipes", "staples", "routing"];

  function saveLibrary(files){
    var batch = db.batch();
    LIB_DOCS.forEach(function(n){
      batch.set(db.collection("library").doc(n), {
        json: JSON.stringify(files[n]),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: (user && user.email) || ""
      });
    });
    return batch.commit();
  }

  /* Resolves {recipes, staples, routing}, or null if not uploaded yet. */
  function loadLibrary(){
    return Promise.all(LIB_DOCS.map(function(n){ return db.collection("library").doc(n).get(); }))
      .then(function(snaps){
        if(!snaps.every(function(s){ return s.exists; })) return null;
        var out = {};
        LIB_DOCS.forEach(function(n, i){ out[n] = JSON.parse(snaps[i].data().json); });
        return out;
      });
  }

  /* Aisle corrections ("wonton wrapper" -> "ASIAN PANTRY"), shared by everyone signed in.
     One document, library/aisleMemory, with a map of item key -> section. Each change is
     merged in by key, so two phones teaching it different items never overwrite each other.
     It sits under "library", so the existing Firestore rules already cover it. */
  function aisleRef(){ return db.collection("library").doc("aisleMemory"); }

  /* section null removes the correction. */
  function saveAisle(key, section){
    var entry = {};
    entry[key] = section == null ? firebase.firestore.FieldValue.delete() : section;
    return aisleRef().set({
      map: entry,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: (user && user.email) || ""
    }, { merge: true });
  }

  /* cb(map) on every change; map is {} before anything has been saved. */
  function watchAisles(cb, onError){
    return aisleRef().onSnapshot(function(snap){
      cb((snap.exists && snap.data().map) || {});
    }, onError || function(){});
  }

  /* The meals picked and staples answered so far, before the list is built, so a list started
     on one phone can be finished on another. One document, library/draftPlan, holding the
     picks as JSON plus the time the device last changed them. Under "library", so the
     existing Firestore rules already cover it. */
  function planRef(){ return db.collection("library").doc("draftPlan"); }

  function savePlan(p){
    return planRef().set({
      json: p.json,
      at: p.at,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: (user && user.email) || ""
    });
  }

  /* cb({json, at}|null) on every change. */
  function watchPlan(cb, onError){
    return planRef().onSnapshot(function(snap){
      cb(snap.exists ? { json: snap.data().json, at: snap.data().at } : null);
    }, onError || function(){});
  }

  /* Recipes added or edited in the app: one document per recipe, "library/recipe-<id>",
     holding the recipe as JSON. They are laid over the uploaded recipes.json (same id
     replaces it; deleted:true removes it). One document each means two people editing
     different recipes never overwrite each other. Under "library", so the existing
     Firestore rules already cover them. */
  function saveRecipe(r){
    return db.collection("library").doc("recipe-" + r.id).set({
      kind: "recipe",
      id: r.id,
      deleted: !!r.deleted,
      json: JSON.stringify(r),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: (user && user.email) || ""
    });
  }

  /* Staples added, changed or removed in the app, kept the same way: "library/staple-<id>". */
  function saveStaple(id, s){
    return db.collection("library").doc("staple-" + id).set({
      kind: "staple",
      id: id,
      json: JSON.stringify(s),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: (user && user.email) || ""
    });
  }

  /* Remove every in-app recipe and staple document (after freshly uploaded files replace them). */
  function clearEdits(){
    return db.collection("library").where("kind", "in", ["recipe", "staple"]).get().then(function(q){
      var batch = db.batch();
      q.docs.forEach(function(d){ batch.delete(d.ref); });
      return q.docs.length ? batch.commit() : null;
    });
  }

  function watchKind(kind, cb, onError){
    return db.collection("library").where("kind", "==", kind).onSnapshot(function(q){
      var map = {};
      q.docs.forEach(function(d){
        try { var x = JSON.parse(d.data().json); if(x && d.data().id) map[d.data().id] = x; } catch(e){}
      });
      cb(map);
    }, onError || function(){});
  }

  /* cb({id: recipe}) and cb({id: staple}) on every change. */
  function watchRecipes(cb, onError){ return watchKind("recipe", cb, onError); }
  function watchStaples(cb, onError){ return watchKind("staple", cb, onError); }

  /* Read a recipe from photos or a link with the readRecipe server helper (functions/index.js).
     data: { photos: [{mimeType, data}] } or { url }. Resolves { name, description, ingredients[], sourceUrl }. */
  var fnReady = null;
  function readRecipe(data){
    if(!user) return Promise.reject(new Error("Sign in to read photos and links."));
    if(!fnReady){
      fnReady = loadScript(SDK + "firebase-functions-compat.js");
      fnReady.catch(function(){ fnReady = null; }); /* try again next time, e.g. after being offline */
    }
    return fnReady.then(function(){
      var call = firebase.app().functions("us-east1").httpsCallable("readRecipe", { timeout: 90000 });
      return call(data);
    }).then(function(res){ return res.data; }, function(e){
      if(e && e.code === "functions/not-found") e.message = "The recipe reader isn’t set up yet (see SETUP-READER.md). You can still paste the ingredients.";
      throw e;
    });
  }

  window.StoreRunSync = {
    readRecipe: readRecipe,
    saveRecipe: saveRecipe,
    saveStaple: saveStaple,
    clearEdits: clearEdits,
    watchStaples: watchStaples,
    watchRecipes: watchRecipes,
    saveAisle: saveAisle,
    savePlan: savePlan,
    watchPlan: watchPlan,
    watchAisles: watchAisles,
    saveLibrary: saveLibrary,
    loadLibrary: loadLibrary,
    enabled: enabled,
    init: init,
    onAuth: onAuth,
    signIn: signIn,
    signOut: signOut,
    save: save,
    watch: watch,
    watchRecent: watchRecent,
    user: function(){ return user; }
  };
})();
