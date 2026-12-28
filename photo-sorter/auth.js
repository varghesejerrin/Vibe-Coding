/* Tessavue — Firebase auth + usage tracking (shared by index.html/admin.html)
 *
 * Uses official Firebase 10.x compat SDKs from gstatic (loaded by the pages).
 * If firebase-config.js still has placeholders, everything degrades to
 * local/demo mode: tool usable, login disabled, nothing sent anywhere.
 *
 * Usage events contain counts/names of features only — NEVER photo names,
 * file paths, or photo content.
 */
(function () {
  "use strict";
  var cfg = window.PHOTO_SORTER_FIREBASE_CONFIG || {};
  var adminEmails = (window.PHOTO_SORTER_ADMIN_EMAILS || []).map(function (e) {
    return String(e).trim().toLowerCase();
  });
  var configured = !!cfg.apiKey && cfg.apiKey.indexOf("PASTE_") !== 0 &&
    !!cfg.projectId && cfg.projectId.indexOf("PASTE_") !== 0 &&
    typeof window.firebase !== "undefined";

  var auth = null, db = null, currentUser = null, currentRole = null;
  var authReady = false; /* true after first onAuthStateChanged (or local mode) */
  var listeners = [];
  var toolTimers = {};

  if (configured) {
    try {
      firebase.initializeApp(cfg);
      auth = firebase.auth();
      db = firebase.firestore();
    } catch (e) {
      configured = false;
      console.warn("Firebase init failed, local mode:", e);
    }
  }

  /* Admin requires a VERIFIED email: otherwise anyone could sign up with
   * the admin's email address before the real admin does and claim admin.
   * Firestore rules enforce the same check server-side. */
  function isAdminUser(user) {
    return !!user && user.emailVerified &&
      adminEmails.indexOf(String(user.email || "").toLowerCase()) !== -1;
  }
  function notify() {
    listeners.forEach(function (fn) {
      try { fn(currentUser, currentRole, configured, authReady); } catch (e) {}
    });
  }

  function upsertUserDoc(user) {
    if (!db || !user) return Promise.resolve(null);
    var ref = db.collection("users").doc(user.uid);
    return ref.get().then(function (snap) {
      var existing = snap.exists ? snap.data() : null;
      var role = isAdminUser(user) ? "admin"
        : (existing && existing.role === "admin" ? "admin" : "user");
      var data = {
        email: user.email,
        role: role,
        lastLoginAt: firebase.firestore.FieldValue.serverTimestamp()
      };
      if (!existing) data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
      return ref.set(data, { merge: true }).then(function () { return role; });
    }).catch(function (e) {
      console.warn("users doc upsert failed:", e);
      return isAdminUser(user) ? "admin" : "user";
    });
  }

  var ALLOWED_EVENTS = ["login","signup","scan","sort","edit_open","tool_used",
    "preset_applied","recommendation_applied","auto_enhance","batch_autofix",
    "export_edited","zip_download"];
  var eventCount = 0, MAX_EVENTS_PER_SESSION = 300;
  /* Log a usage event. metadata = counts / feature names only. */
  function track(eventType, metadata) {
    if (!configured || !db || !currentUser) return;
    if (ALLOWED_EVENTS.indexOf(eventType) === -1) return;
    if (++eventCount > MAX_EVENTS_PER_SESSION) return;
    var clean = {};
    Object.keys(metadata || {}).slice(0, 8).forEach(function (k) {
      if (!/^[a-z_]{1,30}$/.test(k)) return;
      var v = metadata[k];
      if (typeof v === "number" && isFinite(v)) clean[k] = v;
      else if (typeof v === "boolean") clean[k] = v;
      else if (typeof v === "string") clean[k] = v.replace(/[<>"']/g, "").slice(0, 60);
    });
    db.collection("usage_events").add({
      type: eventType,
      uid: currentUser.uid,
      email: currentUser.email,
      role: currentRole || "user",
      metadata: clean,
      timestamp: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(function (e) { console.warn("usage event failed:", e); });
  }

  /* Slider/tool events: debounce so dragging doesn't flood Firestore. */
  function trackTool(toolName) {
    clearTimeout(toolTimers[toolName]);
    toolTimers[toolName] = setTimeout(function () {
      track("tool_used", { tool: toolName });
    }, 1200);
  }

  if (configured && auth) {
    auth.onAuthStateChanged(function (user) {
      authReady = true;
      currentUser = user;
      if (!user) { currentRole = null; notify(); return; }
      upsertUserDoc(user).then(function (role) {
        currentRole = role;
        notify();
      });
    });
  }

  window.PSAuth = {
    configured: configured,
    get user() { return currentUser; },
    get role() { return currentRole; },
    get isAdmin() { return currentRole === "admin"; },
    get db() { return db; },
    onChange: function (fn) { if (!configured) authReady = true; listeners.push(fn); fn(currentUser, currentRole, configured, authReady); },
    get ready() { return authReady; },
    track: track,
    trackTool: trackTool,
    signUp: function (email, password) {
      return auth.createUserWithEmailAndPassword(email, password).then(function (cred) {
        currentUser = cred.user;
        if (cred.user.sendEmailVerification) cred.user.sendEmailVerification().catch(function () {});
        return upsertUserDoc(cred.user).then(function (role) {
          currentRole = role; track("signup", {}); notify(); return cred.user;
        });
      });
    },
    signIn: function (email, password) {
      return auth.signInWithEmailAndPassword(email, password).then(function (cred) {
        currentUser = cred.user;
        return upsertUserDoc(cred.user).then(function (role) {
          currentRole = role; track("login", {}); notify(); return cred.user;
        });
      });
    },
    signInWithGoogle: function () {
      if (!configured || !auth) {
        return Promise.reject(new Error("Google sign-in is not connected yet."));
      }
      var provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return auth.signInWithPopup(provider).then(function (cred) {
        currentUser = cred.user;
        var isNew = !!(cred.additionalUserInfo && cred.additionalUserInfo.isNewUser);
        return upsertUserDoc(cred.user).then(function (role) {
          currentRole = role;
          track(isNew ? "signup" : "login", { method: "google" });
          notify();
          return cred.user;
        });
      });
    },
    /* Same-email linking: Google hit an existing email/password account.
     * Sign in with that password, then link the pending Google credential
     * so both methods log into ONE account from then on. */
    linkPendingGoogle: function (email, password, pendingCred) {
      return auth.signInWithEmailAndPassword(email, password).then(function (cred) {
        return cred.user.linkWithCredential(pendingCred).then(function (linked) {
          currentUser = linked.user;
          return upsertUserDoc(linked.user).then(function (role) {
            currentRole = role; track("login", { method: "google_linked" }); notify();
            return linked.user;
          });
        });
      });
    },
    /* Logged-in user links Google from Settings/Help area. */
    linkGoogle: function () {
      if (!currentUser) return Promise.reject(new Error("Log in first, then link Google."));
      var provider = new firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return currentUser.linkWithPopup(provider).then(function (cred) {
        currentUser = cred.user; notify(); return cred.user;
      });
    },
    get googleLinked() {
      return !!currentUser && (currentUser.providerData || []).some(function (p) {
        return p && p.providerId === "google.com";
      });
    },
    signOut: function () { return auth ? auth.signOut() : Promise.resolve(); },
    resetPassword: function (email) { return auth.sendPasswordResetEmail(email); }
  };
  /* Convenience global used by index.html hooks. */
  window.trackUsage = track;
  window.trackTool = trackTool;
})();
