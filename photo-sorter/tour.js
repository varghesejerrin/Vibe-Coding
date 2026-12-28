/* Tessavue first-login guided tour.
 * Shows once per user after first login (localStorage per uid, mirrored to
 * Firestore users/{uid}.tourCompletedAt when rules allow), replayable from
 * the nav Help button. Steps: Sort, Editor, Done preview, Save edits,
 * About (+ Admin for admins). No photo data involved. */
(function () {
  "use strict";
  var overlay = null, stepIdx = 0, steps = [], currentUid = null;

  function buildSteps(isAdmin) {
    var s = [
      { icon: "▦", title: "Sort your folder",
        text: "Pick a source and destination folder on Sort. Tessavue copies photos into good, duplicates and review — originals are never touched." },
      { icon: "✦", title: "Edit with pro tools",
        text: "Tap any photo to open the Editor: presets, HSL, layers, masks, healing, text and watermark — all on your computer." },
      { icon: "✓", title: "Done shows the big preview",
        text: "While editing the photo stays large with tools below. Tap Done for a full-screen before/after preview." },
      { icon: "↓", title: "Save to edits/",
        text: "Save one, selected, or all — edited copies land in the edits folder inside your destination." },
      { icon: "◐", title: isAdmin ? "About & Admin" : "About Tessavue",
        text: isAdmin
          ? "About has our story. As admin you also get the Admin dashboard: users, logins and most-used tools."
          : "About has the story behind Tessavue, Tesseract Photography and KJV Holdings." }
    ];
    return s;
  }

  function key(uid) { return "tessavue-tour-done:" + (uid || "local"); }
  function doneLocally(uid) {
    try { return localStorage.getItem(key(uid)) === "1"; } catch (e) { return false; }
  }
  function markDone(uid) {
    try { localStorage.setItem(key(uid), "1"); } catch (e) {}
    var auth = window.PSAuth;
    if (auth && auth.db && uid && uid !== "local" && window.firebase) {
      auth.db.collection("users").doc(uid).set({
        tourCompletedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true }).catch(function () { /* rules may predate field; localStorage covers it */ });
    }
  }

  function render() {
    var step = steps[stepIdx];
    overlay.querySelector(".tour-icon").textContent = step.icon;
    overlay.querySelector("h2").textContent = step.title;
    overlay.querySelector("p").textContent = step.text;
    overlay.querySelector(".tour-back").style.visibility = stepIdx === 0 ? "hidden" : "";
    overlay.querySelector(".tour-next").textContent =
      stepIdx === steps.length - 1 ? "Get started" : "Next";
    var dots = overlay.querySelector(".tour-dots");
    dots.innerHTML = "";
    steps.forEach(function (_, i) {
      var d = document.createElement("span");
      if (i === stepIdx) d.className = "active";
      dots.appendChild(d);
    });
    overlay.querySelector(".tour-next").focus({ preventScroll: true });
  }

  function close(completed) {
    if (!overlay) return;
    overlay.hidden = true;
    document.body.classList.remove("tour-open");
    if (completed) markDone(currentUid);
  }

  function open(isAdmin) {
    steps = buildSteps(isAdmin);
    stepIdx = 0;
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "tour-overlay";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-label", "Tessavue guided tour");
      overlay.innerHTML =
        '<div class="tour-card"><div class="tour-icon" aria-hidden="true"></div>' +
        "<h2></h2><p></p>" +
        '<div class="tour-dots" aria-hidden="true"></div>' +
        '<div class="tour-actions">' +
        '<button type="button" class="btn btn-secondary tour-back">Back</button>' +
        '<button type="button" class="btn btn-primary tour-next">Next</button></div>' +
        '<button type="button" class="tour-skip">Skip tour</button></div>';
      document.body.appendChild(overlay);
      overlay.querySelector(".tour-back").addEventListener("click", function () {
        if (stepIdx > 0) { stepIdx--; render(); }
      });
      overlay.querySelector(".tour-next").addEventListener("click", function () {
        if (stepIdx < steps.length - 1) { stepIdx++; render(); }
        else close(true);
      });
      overlay.querySelector(".tour-skip").addEventListener("click", function () { close(true); });
      overlay.addEventListener("click", function (e) { if (e.target === overlay) close(true); });
      document.addEventListener("keydown", function (e) {
        if (!overlay || overlay.hidden) return;
        if (e.key === "Escape") close(true);
        if (e.key === "ArrowRight") overlay.querySelector(".tour-next").click();
        if (e.key === "ArrowLeft") overlay.querySelector(".tour-back").click();
      });
    }
    overlay.hidden = false;
    document.body.classList.add("tour-open");
    render();
  }

  /* Replay from nav Help (present on every page, shown when logged in). */
  document.querySelectorAll(".help-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      open(!!(window.PSAuth && window.PSAuth.isAdmin));
    });
  });

  /* First login: show once. Local mode counts as a user too. */
  if (window.PSAuth) {
    var shownFor = null;
    window.PSAuth.onChange(function (user, role, configured, ready) {
      if (!ready) return;
      var uid = user ? user.uid : (configured ? null : "local");
      if (!uid || shownFor === uid) return;
      currentUid = uid;
      var isAdmin = role === "admin";
      if (doneLocally(uid)) { shownFor = uid; return; }
      /* Firestore mirror: if completed on another device, don't reshown. */
      var auth = window.PSAuth;
      if (auth.db && uid !== "local") {
        auth.db.collection("users").doc(uid).get().then(function (snap) {
          shownFor = uid;
          if (snap.exists && snap.data().tourCompletedAt) {
            try { localStorage.setItem(key(uid), "1"); } catch (e) {}
            return;
          }
          window.setTimeout(function () { open(isAdmin); }, 600);
        }).catch(function () {
          shownFor = uid;
          window.setTimeout(function () { open(isAdmin); }, 600);
        });
      } else {
        shownFor = uid;
        window.setTimeout(function () { open(isAdmin); }, 600);
      }
    });
  }
  window.TessavueTour = { open: open };
})();
