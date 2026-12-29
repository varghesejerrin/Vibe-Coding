"use strict";
const SUPPORTED = [".jpg",".jpeg",".jfif",".png",".webp",".gif",".bmp",".avif"];
/* Attempted too: Safari can often decode HEIC/TIFF, Chrome/Edge usually
 * cannot. We try, and report the reason instead of silently scanning 0. */
const ATTEMPT_EXTS = [".heic",".heif",".tif",".tiff"];
const VIDEO_EXTS = [".mov",".mp4",".m4v",".avi",".mkv",".webm",".3gp"];
/* Camera RAW: browsers can't decode sensor data, but almost every RAW
 * embeds a full JPEG preview. We extract that preview locally for
 * scan/thumbnail/quality/duplicates and copy the ORIGINAL RAW file
 * when sorting — never converted, never uploaded. */
const RAW_EXTS = [".cr2",".cr3",".nef",".nrw",".arw",".srf",".sr2",".dng",
  ".orf",".rw2",".raf",".pef",".srw",".x3f",".3fr",".fff",".iiq",".mos",
  ".mrw",".erf",".kdc",".dcr",".rwl",".gpr",".raw"];
const SIDECAR_EXTS = [".aae",".xmp",".plist",".json",".xml",".txt",".db",".ini"];
const OUTPUT_DIRS = ["good","duplicates","review","edits","edited","enhanced"];
const NEAR_DUP_MAX_HAMMING = 6;
const hasFS = typeof window.showDirectoryPicker === "function";

let sourceHandle = null, destHandle = null;
let sourceFiles = [];        // File objects from source (fallback or FS Access)
let photos = [];             // analyzed results
let skipped = [];
let lastScanInfo = null;   // {found, attempted, breakdown} for the summary line
let editing = null;          // photo currently in editor
let lastAutoPlan = null;     // per-photo Auto Enhance reasons shown in Editor
let editSettings = null;

const $ = id => document.getElementById(id);
const status = msg => { const el = $("status"); if (el) el.textContent = msg; };
const on = (id, ev, fn) => { const el = $(id); if (el) el[ev] = fn; };
const show = (id, disp) => { const el = $(id); if (el) el.style.display = disp; };
if (!hasFS && $("fsWarn")) $("fsWarn").style.display = "block";
/* Analytics must never break scan/sort: auth.js normally defines
 * window.trackUsage, but if it failed to load (cache/network), scan
 * previously threw after grouping and left buttons disabled. */
const trackUsage = (...args) => {
  try { if (typeof window.trackUsage === "function") window.trackUsage(...args); }
  catch (e) { /* ignore analytics errors */ }
};

/* ---------- login gating (local mode when Firebase not connected) ---------- */
function setToolEnabled(on) {
  ["srcBtn","dstBtn","openPhotoBtn","chooseFolderBtn"].forEach(id => { if ($(id)) $(id).disabled = !on; });
  if (!on) ["scanBtn","sortBtn","batchBtn"].forEach(id => { if ($(id)) $(id).disabled = true; });
}
function setAuthStatus(user, role, configured) {
  const dot = $("authDot"), who = $("authWho");
  if (dot) dot.classList.toggle("on", !!user || !configured);
  if (who) {
    who.textContent = !configured ? "Local mode (no login)"
      : user ? user.email : "Not logged in";
    document.querySelectorAll(".admin-badge").forEach(el => el.remove());
    if (user && role === "admin") { const b = document.createElement("span");
      b.className = "admin-badge"; b.textContent = "Admin"; who.after(b); }
  }
  show("loginNavBtn", configured && !user ? "" : "none");
}
/* Login gate: gated content is hidden by CSS until body gets
 * auth-in/auth-local, so features never flash before auth resolves.
 * Logged out, Home shows only the login page; Sort/Editor redirect. */
function setGate(state) {
  document.body.classList.remove("auth-pending","auth-out","auth-in","auth-local");
  document.body.classList.add(state);
  const l = $("authLoading"); if (l) l.style.display = state === "auth-pending" ? "" : "none";
}
if (window.PSAuth) {
  PSAuth.onChange((user, role, configured, ready) => {
    setAuthStatus(user, role, configured);
    if (configured && !ready) { setGate("auth-pending"); setToolEnabled(false); return; }
    if (!configured) {
      setGate("auth-local");
      show("localMode","block"); show("loginPrompt","none");
      show("loginBox","none"); show("loggedInBox","none"); show("logoutBtn","none");
      setToolEnabled(true);
    } else if (user) {
      setGate("auth-in");
      show("localMode","none"); show("loginBox","none"); show("loginPrompt","none");
      /* Stay on this page after login — never auto-open Sort or a folder
       * picker. Home shows an explicit "Go to Sort" choice instead. */
      show("loggedInBox","block");
      if ($("loggedInMsg")) $("loggedInMsg").textContent =
        "Logged in as " + user.email + ". Choose where to go next — nothing opens automatically.";
      $("logoutBtn") && ($("logoutBtn").style.display = "");
      /* Admin link is created only for verified admin — hidden from all other users. */
      document.querySelectorAll(".admin-nav-link").forEach(el => el.remove());
      if (role === "admin") { const a = document.createElement("a"); a.href = "admin.html";
        a.textContent = "Admin"; a.className = "admin-nav-link";
        const bar = document.querySelector(".authbar"); if (bar) bar.insertBefore(a, $("logoutBtn")); }
      setToolEnabled(true);
    } else {
      /* Logged out: Home shows the login card; Sort/Editor show the
       * login prompt (previously never shown, so the folder buttons
       * were the only thing to click). Tool stays disabled. */
      setGate("auth-out");
      /* Direct Sort/Editor visit while logged out -> login page only. */
      if (["sort","editor","about"].includes(document.body.dataset.page)) {
        window.location.replace("index.html#login"); return;
      }
      show("loginBox","block"); show("loggedInBox","none");
      show("loginPrompt","none");
      /* Arriving via index.html#login: focus only once the card is
       * actually visible (design.js runs before auth resolves). */
      if (window.location.hash === "#login" && $("authEmail")) {
        $("loginBox").scrollIntoView({ block: "center" });
        $("authEmail").focus({ preventScroll: true });
      }
      show("logoutBtn","none"); document.querySelectorAll(".admin-nav-link").forEach(el => el.remove());
      setToolEnabled(false);
    }
  });
  const authErr = e => { if ($("authMsg")) $("authMsg").textContent = (e && e.message) || String(e); };
  /* Log in / Sign up small sub-tabs + single Submit button, so there is
   * only one action button and no confusion which to press. */
  let authMode = "login";
  const setAuthMode = mode => {
    authMode = mode;
    const login = mode === "login";
    if ($("loginModeBtn")) { $("loginModeBtn").classList.toggle("active", login);
      $("loginModeBtn").setAttribute("aria-selected", String(login)); }
    if ($("signupModeBtn")) { $("signupModeBtn").classList.toggle("active", !login);
      $("signupModeBtn").setAttribute("aria-selected", String(!login)); }
    if ($("authTitle")) $("authTitle").textContent = login ? "Welcome back" : "Create your account";
    if ($("authSub")) $("authSub").textContent = login
      ? "Log in with Google or your email to use Tessavue. Your photos stay on your computer."
      : "New here? Continue with Google, or create an account with your email. Your photos stay on your computer.";
    if ($("authPassword")) $("authPassword").autocomplete = login ? "current-password" : "new-password";
    if ($("confirmPasswordWrap")) $("confirmPasswordWrap").style.display = login ? "none" : "";
    if ($("passwordStrength")) $("passwordStrength").style.display = login ? "none" : "";
    if (login && $("authConfirmPassword")) $("authConfirmPassword").value = "";
    if ($("passwordMatch")) $("passwordMatch").textContent = "";
    if ($("resetBtn")) $("resetBtn").style.display = login ? "" : "none";
    if ($("authMsg")) $("authMsg").textContent = "";
  };
  on("loginModeBtn", "onclick", () => setAuthMode("login"));
  on("signupModeBtn", "onclick", () => setAuthMode("signup"));
  const passwordScore = pw => {
    let score = 0;
    if (pw.length >= 8) score++;
    if (pw.length >= 12) score++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    return score;
  };
  const passwordProblem = pw => {
    if (pw.length < 8) return "Password must be at least 8 characters.";
    if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw)) return "Password needs uppercase and lowercase letters.";
    if (!/\d/.test(pw)) return "Password needs at least one number.";
    return "";
  };
  const updatePasswordHints = () => {
    if (authMode !== "signup") return;
    const pw = $("authPassword").value, confirm = $("authConfirmPassword").value;
    const score = passwordScore(pw);
    const labels = ["Too weak", "Weak", "Okay", "Good", "Strong", "Excellent"];
    if ($("strengthBar")) {
      $("strengthBar").style.width = (score * 20) + "%";
      $("strengthBar").dataset.level = String(score);
    }
    if ($("strengthText")) $("strengthText").textContent = !pw
      ? "Use 8+ characters with uppercase, lowercase and a number. A symbol makes it stronger."
      : labels[score] + (passwordProblem(pw) ? " — " + passwordProblem(pw) : " — ready.");
    if ($("passwordMatch")) {
      $("passwordMatch").textContent = !confirm ? "" :
        (confirm === pw ? "Passwords match." : "Passwords do not match.");
      $("passwordMatch").classList.toggle("ok", !!confirm && confirm === pw);
      $("passwordMatch").classList.toggle("bad", !!confirm && confirm !== pw);
    }
  };
  ["authPassword", "authConfirmPassword"].forEach(id => {
    if ($(id)) $(id).addEventListener("input", updatePasswordHints);
  });
  const togglePassword = (inputId, btnId) => {
    const input = $(inputId), btn = $(btnId);
    if (!input || !btn) return;
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.textContent = show ? "Hide" : "Show";
    btn.setAttribute("aria-label", (show ? "Hide " : "Show ") + "password");
    input.focus();
  };
  on("togglePasswordBtn", "onclick", () => togglePassword("authPassword", "togglePasswordBtn"));
  on("toggleConfirmBtn", "onclick", () => togglePassword("authConfirmPassword", "toggleConfirmBtn"));
  const friendlyAuthErr = e => {
    const code = (e && e.code) || "";
    const messages = {
      "auth/operation-not-allowed": "Google sign-in is not enabled yet. In Firebase Console: Authentication → Sign-in method → Google → Enable, then try again.",
      "auth/popup-closed-by-user": "Google sign-in was closed before finishing. Try again when ready.",
      "auth/cancelled-popup-request": "Google sign-in was cancelled. Try again.",
      "auth/popup-blocked": "Your browser blocked the Google popup. Allow popups for this site and try again.",
      "auth/unauthorized-domain": "This website domain is not authorized for Google sign-in yet. Add varghesejerrin.github.io in Firebase Authentication → Settings → Authorized domains.",
      "auth/account-exists-with-different-credential": "You already have an account with this email. Enter its password below to link Google.",
      "auth/network-request-failed": "Network problem — check your connection and try again.",
      "auth/weak-password": "Password is too weak. Use 8+ characters with uppercase, lowercase and a number.",
      "auth/email-already-in-use": "An account already exists with this email. Use Log in, or Continue with Google.",
      "auth/invalid-email": "Enter a valid email address."
    };
    if ($("authMsg")) $("authMsg").textContent = messages[code] || ((e && e.message) || String(e));
  };
  /* Same-email linking: pending Google credential kept only in memory. */
  let pendingGoogleCred = null;
  const showLinkPanel = e => {
    pendingGoogleCred = e.credential || (e.customData && e.customData.credential) || null;
    const email = e.email || (e.customData && e.customData.email) || $("authEmail").value.trim();
    if ($("linkEmail")) $("linkEmail").value = email || "";
    if ($("linkGooglePanel")) $("linkGooglePanel").style.display = "block";
    if ($("authMsg")) $("authMsg").textContent =
      "You already have a Tessavue account" + (email ? " for " + email : "") +
      ". Enter its password once to link Google — same account, either login after.";
    if ($("linkPassword")) $("linkPassword").focus();
  };
  on("googleBtn", "onclick", () => {
    const btn = $("googleBtn");
    if (btn) btn.disabled = true;
    if ($("authMsg")) $("authMsg").textContent = "Opening Google…";
    PSAuth.signInWithGoogle()
      .then(() => { if ($("authMsg")) $("authMsg").textContent = ""; })
      .catch(e => {
        if (e && e.code === "auth/account-exists-with-different-credential") showLinkPanel(e);
        else friendlyAuthErr(e);
      })
      .finally(() => { if (btn) btn.disabled = false; });
  });
  on("toggleLinkBtn", "onclick", () => togglePassword("linkPassword", "toggleLinkBtn"));
  on("linkCancelBtn", "onclick", () => {
    pendingGoogleCred = null;
    if ($("linkGooglePanel")) $("linkGooglePanel").style.display = "none";
    if ($("linkPassword")) $("linkPassword").value = "";
    if ($("authMsg")) $("authMsg").textContent = "Google linking cancelled. Log in with email/password, or try Google again.";
  });
  const submitLink = () => {
    const email = $("linkEmail").value.trim(), password = $("linkPassword").value;
    if (!pendingGoogleCred) { $("authMsg").textContent = "Tap Continue with Google first, then link."; return; }
    if (!password) { $("authMsg").textContent = "Enter your Tessavue password to link Google."; return; }
    $("linkGoogleBtn").disabled = true;
    $("authMsg").textContent = "Linking Google to your account…";
    PSAuth.linkPendingGoogle(email, password, pendingGoogleCred)
      .then(() => {
        pendingGoogleCred = null;
        if ($("linkGooglePanel")) $("linkGooglePanel").style.display = "none";
        if ($("linkPassword")) $("linkPassword").value = "";
        $("authMsg").textContent = "Google linked — you can now log in either way.";
      })
      .catch(e => {
        const code = (e && e.code) || "";
        $("authMsg").textContent =
          code === "auth/wrong-password" || code === "auth/invalid-credential"
            ? "That password does not match this account. Try again, or use Forgot password."
          : code === "auth/credential-already-in-use" || code === "auth/provider-already-linked"
            ? "Google is already linked to an account. Log in with Google or email/password."
          : ((e && e.message) || String(e));
      })
      .finally(() => { $("linkGoogleBtn").disabled = false; });
  };
  on("linkGoogleBtn", "onclick", submitLink);
  if ($("linkPassword")) $("linkPassword").addEventListener("keydown", e => { if (e.key === "Enter") submitLink(); });
  /* Logged-in Settings/Help: link Google anytime. */
  const refreshLinkSettings = () => {
    const btn = $("linkGoogleSettingsBtn"), st = $("linkStatus");
    if (!btn || !window.PSAuth) return;
    const linked = PSAuth.googleLinked;
    btn.style.display = linked ? "none" : "";
    if (st) st.textContent = linked
      ? "Google is linked — log in with Google or email/password, same account."
      : "Link Google so you can log in either way — same account.";
  };
  if (window.PSAuth) PSAuth.onChange(refreshLinkSettings);
  on("linkGoogleSettingsBtn", "onclick", () => {
    const btn = $("linkGoogleSettingsBtn"); btn.disabled = true;
    PSAuth.linkGoogle()
      .then(() => { refreshLinkSettings(); })
      .catch(e => {
        const code = (e && e.code) || "";
        if ($("linkStatus")) $("linkStatus").textContent =
          code === "auth/credential-already-in-use"
            ? "That Google account is already linked to another Tessavue account."
          : code === "auth/provider-already-linked" ? "Google is already linked."
          : code === "auth/popup-closed-by-user" ? "Google linking was closed before finishing."
          : ((e && e.message) || String(e));
      })
      .finally(() => { btn.disabled = false; });
  });
  const submitAuth = () => {
    const email = $("authEmail").value.trim(), password = $("authPassword").value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      $("authMsg").textContent = "Enter a valid email address."; return;
    }
    if (!password) { $("authMsg").textContent = "Enter your password."; return; }
    if (authMode === "signup") {
      const problem = passwordProblem(password);
      if (problem) { $("authMsg").textContent = problem; updatePasswordHints(); return; }
      if ($("authConfirmPassword").value !== password) {
        $("authMsg").textContent = "Passwords do not match. Type the same password twice.";
        updatePasswordHints(); return;
      }
    }
    if (authMode === "login")
      PSAuth.signIn(email, password).then(() => $("authMsg").textContent = "").catch(friendlyAuthErr);
    else
      PSAuth.signUp(email, password)
        .then(() => { setAuthMode("login");
          $("authMsg").textContent = "Account created — check your email and click the verification link, then log in."; })
        .catch(friendlyAuthErr);
  };
  on("authOkBtn", "onclick", submitAuth);
  ["authEmail", "authPassword", "authConfirmPassword"].forEach(id => { const el = $(id);
    if (el) el.addEventListener("keydown", e => { if (e.key === "Enter") submitAuth(); }); });
  on("resetBtn", "onclick", () => {
    const em = $("authEmail").value.trim();
    if (!em) { $("authMsg").textContent = "Enter your email first."; return; }
    PSAuth.resetPassword(em).then(() => $("authMsg").textContent = "Password reset email sent.").catch(authErr);
  });
  on("logoutBtn", "onclick", () => PSAuth.signOut());
  /* Admin tab: login only, no sign-up. Tab is UI only — admin role is
   * verified here after login and enforced server-side by Firestore rules. */
  on("adminLoginBtn", "onclick", () => {
    $("authMsg").textContent = "Verifying admin access…";
    PSAuth.signIn($("adminEmail").value.trim(), $("adminPassword").value)
      .then(() => {
        if (PSAuth.isAdmin) { window.location.href = "admin.html"; }
        else { show("loginBox","block");
          $("authMsg").textContent = "Access denied — this account is not an admin. " +
          "Admin needs a verified admin email. You are signed in as a normal user."; }
      }).catch(authErr);
  });
  on("adminResetBtn", "onclick", () => {
    const em = $("adminEmail").value.trim();
    if (!em) { $("authMsg").textContent = "Enter your admin email first."; return; }
    PSAuth.resetPassword(em).then(() => $("authMsg").textContent = "Password reset email sent.").catch(authErr);
  });
}


/* ---------- working progress (scan / sort / auto-fix) ---------- */
let workCancelled = false;
let currentWork = null; // {stage, done, total, partialNote} for cancel confirm/reset
const yieldFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
function updateSortFlow() {
  const scan = $("scanBtn"), sort = $("sortBtn"), hint = $("sortHint");
  if (!scan || !sort) return;
  const attemptable = sourceFiles.filter(f => classifyFile(f).attempt).length;
  const hasSource = attemptable > 0, scanned = photos.length > 0;
  scan.disabled = !hasSource;
  scan.textContent = scanned ? "Step 3 · Scan again (preview)" : "Step 3 · Scan photos (preview)";
  sort.classList.toggle("sort-ready", scanned);
  if (scanned) {
    sort.disabled = false;
    sort.textContent = destHandle ? "Step 4 · Sort now → copy to " + destHandle.name
                                  : "Step 4 · Sort now — download ZIP";
    if (hint) hint.textContent = "Scan complete — " + photos.length + " photos ready. Tap Sort now" +
      (destHandle ? " to copy them into good/ duplicates/ review/ in " + destHandle.name + "."
                  : " to download the sorted ZIP (or choose a destination folder first).");
  } else {
    sort.disabled = true;
    sort.textContent = "Step 4 · Sort now — scan first";
    if (hint) hint.textContent = hasSource
      ? "Step 3: tap Scan photos (preview) first. Step 4 Sort now unlocks only after the scan finishes."
      : sourceFiles.length
        ? "None of the " + sourceFiles.length + " files found can be scanned — see the breakdown below."
        : "Choose a source folder to start. Destination is optional — without one, Sort downloads a ZIP.";
  }
  if ($("batchBtn")) $("batchBtn").disabled = !photos.some(p => p.category === "good");
  if ($("dstBtn") && !currentWork) $("dstBtn").disabled = false;
}
function setWorkButtons(busy) {
  ["scanBtn","sortBtn","batchBtn","srcBtn"].forEach(id => { if ($(id)) $(id).disabled = busy; });
  /* Destination must stay selectable during a scan (and after Cancel,
   * while the current photo finishes) — PR32 disabled it for the whole
   * run, so the button looked dead. Only lock it while copies are
   * actually being written (Sort / Auto Enhance), when swapping the
   * destination mid-write would split output across folders. */
  const writing = busy && currentWork && /sort|enhanc/i.test(currentWork.stage || "");
  if ($("dstBtn")) $("dstBtn").disabled = !!writing;
  if (!busy) updateSortFlow();
}
function progressUpdate(done, total, stage, file) {
  if (currentWork) { currentWork.done = done; currentWork.total = total; }
  const box = $("workProgress"); if (!box) { status(stage + " " + done + " / " + total); return; }
  const pct = total ? Math.min(100, Math.round(done / total * 100)) : 100;
  box.hidden = false; box.style.display = "block"; box.classList.toggle("done", pct >= 100);
  $("workStage").textContent = stage;
  $("workFile").textContent = file || (pct >= 100 ? "Complete" : "Working…");
  $("workPct").textContent = pct + "%";
  $("workBar").style.width = pct + "%";
  $("workBarWrap").setAttribute("aria-valuenow", pct);
  $("workCount").textContent = done + " of " + total + " photos";
  $("workLeft").textContent = (100 - pct) + "% left";
  status(stage + " " + done + " / " + total + " · " + pct + "% done · " + (100 - pct) + "% left");
}
async function progressStart(stage, total, partialNote) {
  workCancelled = false;
  currentWork = { stage, done: 0, total, partialNote: partialNote || "" };
  setWorkButtons(true);
  if ($("workCancel")) $("workCancel").style.display = "";
  progressUpdate(0, total, stage, "Starting…");
  const box = $("workProgress");
  if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "center" });
  await yieldFrame();
}
function progressEnd(stage, total, msg) {
  progressUpdate(total, total, stage, "Complete");
  currentWork = null;
  if ($("workCancel")) $("workCancel").style.display = "none";
  setWorkButtons(false); if (msg) status(msg);
}
/* Cancel = full reset to the pre-work state. Folder choices are kept
 * (re-picking 900 RAW files would be punishment), but every trace of
 * the cancelled run goes: progress card, counts, results, scan state.
 * Buttons return to initial — Step 3 Scan enabled, Step 4 locked
 * until a fresh scan completes. Copies already written cannot be
 * undone from the browser, so they are named in the status line. */
function resetAfterCancel(stage, done, total, partialNote) {
  photos.forEach(p => { if (p.url) { try { URL.revokeObjectURL(p.url); } catch (e) {} } });
  photos = []; skipped = []; lastScanInfo = null;
  workCancelled = false; currentWork = null;
  if ($("out")) $("out").innerHTML = "";
  const box = $("workProgress");
  if (box) {
    box.hidden = true; box.style.display = "none"; box.classList.remove("done");
    $("workStage").textContent = "Working…"; $("workFile").textContent = "Starting…";
    $("workPct").textContent = "0%"; $("workBar").style.width = "0%";
    $("workBarWrap").setAttribute("aria-valuenow", 0);
    $("workCount").textContent = "0 of 0 photos"; $("workLeft").textContent = "100% left";
  }
  if ($("workCancel")) $("workCancel").style.display = "";
  if ($("batchBtn")) $("batchBtn").textContent = "✨ Auto Enhance good photos";
  setWorkButtons(false); // -> updateSortFlow: Step 3 on, Step 4 locked
  status(stage + " cancelled at " + done + " / " + total + " — reset to start. " +
    (partialNote ? partialNote + " " : "") +
    "Originals untouched. Source/destination kept — tap Step 3 · Scan photos to start again.");
}
function progressCancelled(done, total, stage, partialNote) {
  resetAfterCancel(stage, done, total, partialNote);
}
on("workCancel", "onclick", () => {
  if (currentWork && currentWork.done > 0 && currentWork.partialNote) {
    if (!confirm("Cancel " + currentWork.stage + "? " +
        currentWork.partialNote.replace("{done}", currentWork.done) +
        " The screen will reset and you will need to scan again.")) return;
  }
  workCancelled = true; status("Cancelling after current photo…");
});

/* ---------- folder picking ---------- */
async function collectFromHandle(dirHandle, prefix) {
  const files = [];
  for await (const entry of dirHandle.values()) {
    if (entry.name.startsWith(".")) continue;   // .DS_Store, hidden folders
    if (entry.kind === "file") {
      if (["thumbs.db","desktop.ini"].includes(entry.name.toLowerCase())) continue;
      const f = await entry.getFile();
      try { f._relPath = prefix ? prefix + "/" + entry.name : entry.name; } catch (e) {}
      files.push(f);
    } else if (entry.kind === "directory" && !OUTPUT_DIRS.includes(entry.name.toLowerCase())) {
      // recurse ALL nested subfolders (was one level — deep folders scanned 0),
      // never our own output folders
      files.push(...await collectFromHandle(entry, prefix ? prefix + "/" + entry.name : entry.name));
    }
  }
  return files;
}
/* After picking a source: say exactly what was found, by type, so
 * "900 files, scans 0" explains itself before Scan is even tapped. */
function announceSource() {
  const b = breakdownOf(sourceFiles);
  const attempt = b.supported + b.heic + b.tiff + b.unknown;
  photos = []; skipped = []; lastScanInfo = null;
  if ($("out")) $("out").innerHTML = "";
  if (!sourceFiles.length) {
    status("That folder looks empty (or only contains hidden/output folders). Choose another source folder.");
  } else if (!attempt) {
    status(sourceFiles.length + " files found, but none can be scanned: " + breakdownText(b) + ".");
    renderScanProblem(b, 0, []);
  } else {
    status(sourceFiles.length + " files found: " + breakdownText(b) +
      ". Tap Step 3 · Scan photos (preview) — Step 4 Sort unlocks after.");
  }
  updateSortFlow();
}

on("srcBtn", "onclick", async () => {
  if (hasFS) {
    try {
      sourceHandle = await showDirectoryPicker({ mode: "read" });
      $("srcName").textContent = sourceHandle.name;
      sourceFiles = await collectFromHandle(sourceHandle, "");
      announceSource();
    } catch (e) { if (e.name !== "AbortError") status("Could not open folder: " + e.message); }
  } else {
    $("srcFallback").click();
  }
});
on("srcFallback", "onchange", e => {
  sourceFiles = [...e.target.files].filter(f => {
    const parts = (f.webkitRelativePath || f.name).split("/");
    return !OUTPUT_DIRS.some(d => parts.includes(d)) &&
      !parts.some(part => part.startsWith(".")) &&
      !["thumbs.db","desktop.ini"].includes(f.name.toLowerCase());
  });
  sourceFiles.forEach(f => { try { f._relPath = f.webkitRelativePath || f.name; } catch (err) {} });
  $("srcName").textContent = sourceFiles.length + " files chosen";
  announceSource();
});

/* Destination picking. Chrome/Edge: File System Access readwrite.
 * Safari/Firefox have no showDirectoryPicker — source still works via
 * webkitdirectory, but there is NO writable-folder fallback, so say so
 * ON the button/card (a status line below the fold looked like a dead
 * button) and Sort downloads a ZIP instead. */
function markDestFallback() {
  if (hasFS || !$("dstBtn")) return;
  $("dstBtn").textContent = "Destination: ZIP download (this browser)";
  if ($("dstName") && !destHandle)
    $("dstName").textContent = "no folder access in Safari/Firefox — use Chrome/Edge to pick a destination folder, or Sort downloads a ZIP";
}
markDestFallback();
on("dstBtn", "onclick", async () => {
  if (!hasFS) {
    markDestFallback();
    status("This browser (Safari/Firefox) cannot write to a destination folder. " +
      "Open Tessavue in Chrome or Edge to choose one — or tap Step 4 · Sort now and the sorted photos download as a ZIP.");
    if ($("dstName")) $("dstName").scrollIntoView({ block: "center" });
    return;
  }
  try {
    const handle = await showDirectoryPicker({ mode: "readwrite" });
    /* Picker grant can be read-only if permission was downgraded;
     * verify write access now, not mid-sort. */
    if (handle.requestPermission) {
      const perm = await handle.requestPermission({ mode: "readwrite" });
      if (perm !== "granted") {
        status("Write permission was not granted for " + handle.name +
          " — destination unchanged" + (destHandle ? " (" + destHandle.name + ")" : "") +
          ". Tap Choose destination folder and allow editing.");
        return;
      }
    }
    destHandle = handle;
    $("dstName").textContent = destHandle.name;
    status("Destination set: " + destHandle.name + (photos.length ? " — tap Step 4 · Sort now." : sourceFiles.length ? " — tap Step 3 · Scan photos first." : ""));
    updateSortFlow();
  } catch (e) {
    if (e && e.name === "AbortError")
      status("Destination picker cancelled — " + (destHandle ? "keeping " + destHandle.name + "." : "no destination chosen; Sort will download a ZIP."));
    else
      status("Could not open destination folder: " + ((e && e.message) || e) +
        " — try again, or use Chrome/Edge. Sort can still download a ZIP.");
  }
});
/* ---------- image analysis (same logic as app.py) ---------- */
function extOf(name) { const i = name.lastIndexOf("."); return i < 0 ? "" : name.slice(i).toLowerCase(); }

/* Classify every found file so counts always add up: found =
 * supported + HEIC + TIFF + unknown-image + video + RAW + other.
 * "attempt" = we will try to decode it during Scan. */
function classifyFile(f) {
  const ext = extOf(f.name), mime = (f.type || "").toLowerCase();
  if (SUPPORTED.includes(ext) || ["image/jpeg","image/png","image/webp","image/gif","image/bmp","image/avif"].includes(mime))
    return { kind: "supported", ext, attempt: true };
  if ([".heic",".heif"].includes(ext) || mime === "image/heic" || mime === "image/heif")
    return { kind: "heic", ext, attempt: true };
  if ([".tif",".tiff"].includes(ext) || mime === "image/tiff")
    return { kind: "tiff", ext, attempt: true };
  if (VIDEO_EXTS.includes(ext) || mime.startsWith("video/"))
    return { kind: "video", ext, attempt: false };
  if (RAW_EXTS.includes(ext)) return { kind: "raw", ext, attempt: true };
  if (SIDECAR_EXTS.includes(ext)) return { kind: "other", ext, attempt: false };
  /* No/unknown extension but looks like an image (or no MIME at all from
   * some folder pickers): try decoding and let the result decide. */
  if (!ext || mime.startsWith("image/")) return { kind: "unknown", ext, attempt: true };
  return { kind: "other", ext, attempt: false };
}
function breakdownOf(files) {
  const b = { supported: 0, heic: 0, tiff: 0, unknown: 0, video: 0, raw: 0, other: 0, exts: {} };
  for (const f of files) {
    const c = classifyFile(f); b[c.kind]++;
    const key = c.ext || "(no extension)"; b.exts[key] = (b.exts[key] || 0) + 1;
  }
  return b;
}
function breakdownText(b) {
  const parts = [];
  if (b.supported) parts.push(b.supported + " JPG/PNG/WebP/etc");
  if (b.heic) parts.push(b.heic + " HEIC");
  if (b.tiff) parts.push(b.tiff + " TIFF");
  if (b.unknown) parts.push(b.unknown + " unknown-type (will try)");
  if (b.video) parts.push(b.video + " videos (not sorted)");
  if (b.raw) parts.push(b.raw + " RAW (embedded preview)");
  if (b.other) parts.push(b.other + " other files");
  return parts.join(" · ") || "nothing";
}
function topExtsText(b) {
  return Object.entries(b.exts).sort((a, c) => c[1] - a[1]).slice(0, 6)
    .map(([e, n]) => e + " ×" + n).join(", ");
}
/* HEIC magic bytes (ftyp brand) — catches HEIC files with a wrong or
 * missing extension after a failed decode. */
async function looksLikeHeic(f) {
  try {
    const head = new Uint8Array(await f.slice(0, 16).arrayBuffer());
    const s = String.fromCharCode(...head);
    return s.slice(4, 8) === "ftyp" && /heic|heix|hevc|heim|heis|mif1|mif2|msf1/.test(s.slice(8, 16));
  } catch (e) { return false; }
}
/* Decode with createImageBitmap, falling back to <img> — Safari decodes
 * HEIC/TIFF via img even when createImageBitmap rejects them. */
async function decodeImage(file) {
  let firstErr = null;
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(file); } catch (e) { firstErr = e; }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve; img.onerror = () => reject(new Error("image decode failed"));
      img.src = url;
    });
    if (!img.naturalWidth) throw new Error("image decode failed");
    img.width = img.naturalWidth; img.height = img.naturalHeight;
    return img;
  } catch (e) { throw firstErr || e; }
  finally { /* keep URL alive while img is drawn; revoked by caller via close shim */ }
}


/* ---------- RAW embedded JPEG preview extraction (local only) ---------- */
/* Parse one JPEG starting at bytes[start] (FF D8). Returns
 * {start,end,width,height} or null. Walks marker segments (so an EXIF
 * thumbnail inside APP1 is skipped, not mistaken for the preview),
 * then scans entropy data honouring FF00 stuffing + restart markers. */
function parseJpegAt(bytes, start) {
  const n = bytes.length;
  if (start + 4 > n || bytes[start] !== 0xFF || bytes[start+1] !== 0xD8) return null;
  let i = start + 2, width = 0, height = 0;
  while (i + 4 <= n) {
    if (bytes[i] !== 0xFF) return null;
    let marker = bytes[i+1];
    while (marker === 0xFF && i + 2 < n) { i++; marker = bytes[i+1]; } // fill bytes
    if (marker === 0xD9) return width && height ? { start, end: i + 2, width, height } : null;
    if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD8)) { i += 2; continue; }
    if (i + 4 > n) return null;
    const len = (bytes[i+2] << 8) | bytes[i+3];
    if (len < 2 || i + 2 + len > n) return null;
    if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
      if (len < 7) return null;
      height = (bytes[i+5] << 8) | bytes[i+6];
      width = (bytes[i+7] << 8) | bytes[i+8];
    }
    if (marker === 0xDA) { // SOS: entropy-coded data until EOI
      let j = i + 2 + len;
      while (j + 1 < n) {
        if (bytes[j] !== 0xFF) { j++; continue; }
        const m = bytes[j+1];
        if (m === 0x00 || (m >= 0xD0 && m <= 0xD7)) { j += 2; continue; }
        if (m === 0xD9) return width && height ? { start, end: j + 2, width, height } : null;
        if (m === 0xFF) { j++; continue; }
        return null; // unexpected marker inside scan
      }
      return null;
    }
    i += 2 + len;
  }
  return null;
}
/* Find the largest embedded JPEG preview in a RAW/DNG/TIFF binary.
 * Largest pixel area wins (full preview beats EXIF thumbnail);
 * ties broken by byte size. Returns {blob,width,height,bytes} or null. */
function extractEmbeddedJpegFromBytes(bytes) {
  let best = null;
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (bytes[i] !== 0xFF || bytes[i+1] !== 0xD8 || bytes[i+2] !== 0xFF) continue;
    const hit = parseJpegAt(bytes, i);
    if (!hit) continue;
    const area = hit.width * hit.height, size = hit.end - hit.start;
    if (!best || area > best.width * best.height ||
        (area === best.width * best.height && size > best.end - best.start)) best = hit;
    i = hit.end - 1; // skip past this JPEG; nested thumbs already handled
  }
  if (!best) return null;
  return { blob: new Blob([bytes.slice(best.start, best.end)], { type: "image/jpeg" }),
           width: best.width, height: best.height, bytes: best.end - best.start };
}
async function extractRawPreview(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return extractEmbeddedJpegFromBytes(bytes);
}
const rawPreviewCache = new WeakMap();
function rawPreviewFor(file) {
  if (!rawPreviewCache.has(file)) rawPreviewCache.set(file, extractRawPreview(file).catch(() => null));
  return rawPreviewCache.get(file);
}
if (typeof window !== "undefined")
  window.TessavueRawPreview = { parseJpegAt, extractEmbeddedJpegFromBytes, extractRawPreview };

async function sha256Hex(file) {
  const buf = await file.arrayBuffer();
  if (!crypto.subtle) { /* non-secure context: FNV-1a fallback, scan must not die */
    const bytes = new Uint8Array(buf); let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (const byte of bytes) { h1 = Math.imul(h1 ^ byte, 0x01000193); h2 = Math.imul(h2 + byte, 0x85ebca6b); }
    return "fnv" + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16) + bytes.length;
  }
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function grayCanvas(bitmap, w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}
function toGray(data) {
  const g = new Float32Array(data.length / 4);
  for (let i = 0, j = 0; i < data.length; i += 4, j++)
    g[j] = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
  return g;
}

async function analyze(file) {
  const cls = classifyFile(file);
  const isRaw = cls.kind === "raw";
  let previewBlob = file, previewInfo = null, bitmap;
  if (isRaw) {
    /* DNG is TIFF-based: some browsers decode it directly — try that
     * first, fall back to the embedded JPEG preview. Other RAW goes
     * straight to embedded-preview extraction. */
    let direct = null;
    if (cls.ext === ".dng") { try { direct = await decodeImage(file); } catch (e) { direct = null; } }
    if (direct) { previewInfo = { width: direct.width || direct.naturalWidth,
                                 height: direct.height || direct.naturalHeight, direct: true };
                  bitmap = direct; }
    else {
      previewInfo = await rawPreviewFor(file);
      if (!previewInfo) {
        const err = new Error("RAW file has no embedded JPEG preview");
        err.code = "raw-no-preview"; throw err;
      }
      previewBlob = previewInfo.blob;
      bitmap = await decodeImage(previewBlob);
    }
  } else if (cls.kind === "tiff") {
    try { bitmap = await decodeImage(file); }
    catch (e) {
      previewInfo = await rawPreviewFor(file);
      if (!previewInfo) throw e;
      previewBlob = previewInfo.blob;
      bitmap = await decodeImage(previewBlob);
    }
  } else {
    bitmap = await decodeImage(file);
  }
  const w = bitmap.width || bitmap.naturalWidth, h = bitmap.height || bitmap.naturalHeight;
  // sharpness: Laplacian variance on downscaled copy (max 512px)
  const scale = Math.min(1, 512 / Math.max(w, h));
  const sw = Math.max(3, Math.round(w * scale)), sh = Math.max(3, Math.round(h * scale));
  const gray = toGray(grayCanvas(bitmap, sw, sh));
  let sum = 0, n = 0;
  const lap = [];
  for (let y = 1; y < sh - 1; y++) for (let x = 1; x < sw - 1; x++) {
    const i = y * sw + x;
    const v = gray[i-sw] + gray[i+sw] + gray[i-1] + gray[i+1] - 4 * gray[i];
    lap.push(v); sum += v; n++;
  }
  const mean = sum / n;
  const sharpness = lap.reduce((a, v) => a + (v - mean) ** 2, 0) / n;
  // brightness from 64x64
  const small = toGray(grayCanvas(bitmap, 64, 64));
  const brightness = small.reduce((a, v) => a + v, 0) / small.length;
  // 8x8 average perceptual hash
  const tiny = toGray(grayCanvas(bitmap, 8, 8));
  const avg = tiny.reduce((a, v) => a + v, 0) / 64;
  let ahash = 0n;
  for (const p of tiny) ahash = (ahash << 1n) | (p > avg ? 1n : 0n);
  const stats = photoStats(bitmap, gray, sw, sh);
  bitmap.close && bitmap.close();

  const megapixels = w * h / 1e6;
  const score = Math.round((40 * Math.min(1, Math.log10(sharpness + 1) / 3)
    + 30 * Math.max(0, 1 - Math.abs(brightness - 128) / 128)
    + 30 * Math.min(1, megapixels / 8)) * 10) / 10;
  const issues = [];
  if (sharpness < 60) issues.push("blurry (sharpness " + Math.round(sharpness) + ")");
  if (brightness < 40) issues.push("very dark (brightness " + Math.round(brightness) + "/255)");
  if (brightness > 225) issues.push("overexposed (brightness " + Math.round(brightness) + "/255)");
  return { file, name: file.name, width: w, height: h, megapixels: Math.round(megapixels * 100) / 100,
           size: file.size, sharpness: Math.round(sharpness * 10) / 10,
           brightness: Math.round(brightness * 10) / 10, score, issues,
           sha256: await sha256Hex(file), ahash, stats, url: URL.createObjectURL(previewBlob),
           isRaw, rawExt: isRaw ? cls.ext : null, previewBlob,
           previewWidth: previewInfo ? previewInfo.width : w,
           previewHeight: previewInfo ? previewInfo.height : h,
           previewLabel: isRaw ? "RAW preview" : (previewInfo ? "TIFF preview" : null) };
}

/* Histogram / colour / composition analysis for the recommendation tool. */
function photoStats(bitmap, gray, sw, sh) {
  const data = grayCanvas(bitmap, 128, 128);
  let clipHi = 0, clipLo = 0, nearHi = 0, nearLo = 0, channelClip = 0;
  let satSum = 0, rSum = 0, gSum = 0, bSum = 0;
  let greenBlue = 0, warmSkin = 0, greenPx = 0, bluePx = 0, n = data.length / 4;
  /* Near-neutral midtones are the honest white-balance reference:
   * a blue sky or green lawn must not be "corrected" away. */
  let neuR = 0, neuG = 0, neuB = 0, neuN = 0;
  const lums = [];
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i+1], b = data[i+2];
    const lum = 0.299*r + 0.587*g + 0.114*b; lums.push(lum);
    if (lum > 250) clipHi++; if (lum < 5) clipLo++;
    if (lum > 235) nearHi++; if (lum < 22) nearLo++;
    if (r > 250 || g > 250 || b > 250) channelClip++;
    const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
    satSum += mx === 0 ? 0 : (mx - mn) / mx;
    rSum += r; gSum += g; bSum += b;
    if ((g > r && g > b) || (b > r && b > g)) greenBlue++;
    if (g > r && g > b) greenPx++; if (b > r && b > g) bluePx++;
    /* Strict skin-like test: beige walls / warm backgrounds must not
     * count as a face (that would meter exposure for the wall). */
    if (r > 55 && r < 252 && r > g*1.08 && g > b*1.04 && r - b > 18 && r - b < 115) warmSkin++;
    const satPx = mx === 0 ? 0 : (mx - mn) / mx;
    if (satPx < 0.14 && lum > 35 && lum < 220) { neuR += r; neuG += g; neuB += b; neuN++; }
  }
  const mean = lums.reduce((a,v)=>a+v,0)/n;
  const contrast = Math.sqrt(lums.reduce((a,v)=>a+(v-mean)**2,0)/n); // luminance std-dev
  // noise estimate: high-frequency energy relative to overall detail (approx)
  let hf = 0, hfn = 0;
  for (let y = 1; y < sh-1; y += 2) for (let x = 1; x < sw-1; x += 2) {
    const i = y*sw+x; hf += Math.abs(gray[i-1] - 2*gray[i] + gray[i+1]); hfn++;
  }
  const noise = hfn ? hf/hfn : 0;
  // composition: centre vs edge brightness
  let centre = 0, cn = 0, edge = 0, en = 0;
  for (let y = 0; y < sh; y += 4) for (let x = 0; x < sw; x += 4) {
    const v = gray[y*sw+x];
    if (x > sw/3 && x < 2*sw/3 && y > sh/3 && y < 2*sh/3) { centre += v; cn++; }
    else { edge += v; en++; }
  }
  /* Subject metering (no ML, nothing leaves the device): weight each
   * pixel by centre bias + local detail (saliency) + skin-like colour
   * + saturation, so exposure follows the subject a photographer
   * would meter for — not a bright sky or dark foreground. */
  const W = 128, H = 128;
  let subW = 0, subLum = 0, subSat = 0, subSkin = 0, cenX = 0, cenY = 0, salTotal = 0, salCentre = 0;
  let edgeLumSum = 0, edgeN = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, r = data[i], g = data[i+1], b = data[i+2];
    const lum = lums[y * W + x];
    const dx = (x / (W - 1)) * 2 - 1, dy = (y / (H - 1)) * 2 - 1;
    const centreBias = Math.exp(-(dx*dx + dy*dy) * 1.15);
    const gx = Math.abs(lums[y*W + Math.min(W-1,x+1)] - lums[y*W + Math.max(0,x-1)]);
    const gy = Math.abs(lums[Math.min(H-1,y+1)*W + x] - lums[Math.max(0,y-1)*W + x]);
    const detail = Math.min(1, (gx + gy) / 90);
    const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
    const satPx = mx === 0 ? 0 : (mx - mn) / mx;
    const skin = (r > 55 && r < 252 && r > g*1.08 && g > b*1.04 && r - b > 18 && r - b < 115) ? 1 : 0;
    /* Tiny base weight: a bright background must not outvote the
     * darker centred subject (backlit portraits). */
    const weight = 0.015 + centreBias * (0.05 + detail * 1.4 + skin * 2.2 + satPx * 0.25);
    subW += weight; subLum += lum * weight; subSat += satPx * weight;
    subSkin += skin * weight;
    /* Centroid from saliency alone (no centre bias), so a uniform
     * frame does not fake a "centred subject" vignette. */
    const sal = detail * 1.5 + skin * 2 + satPx * 0.4;
    cenX += (x/(W-1)) * sal; cenY += (y/(H-1)) * sal; salTotal += sal;
    if (Math.abs(dx) < 0.55 && Math.abs(dy) < 0.55) salCentre += sal;
    if (x < W*0.14 || x > W*0.86 || y < H*0.14 || y > H*0.86) { edgeLumSum += lum; edgeN++; }
  }
  const subjectLum = subW ? subLum / subW : mean;
  const subjectSat = subW ? subSat / subW : 0;
  const subjectSkinPct = subW ? subSkin / subW * 100 : 0;
  const centroidDist = salTotal > 20 ? Math.hypot(cenX/salTotal - 0.5, cenY/salTotal - 0.5) : 0.5;
  const salCentreShare = salTotal > 20 ? salCentre / salTotal : 0;
  const edgeLum = edgeN ? edgeLumSum / edgeN : mean;
  const sortedLums = [...lums].sort((a,b) => a-b);
  const pct = q => sortedLums[Math.min(n-1, Math.max(0, Math.floor(q*n)))];
  // horizon tilt estimate: dominant near-horizontal edge angle (Sobel, approx)
  const bins = new Array(21).fill(0);
  for (let y = 1; y < sh-1; y += 2) for (let x = 1; x < sw-1; x += 2) {
    const i = y*sw+x;
    const gx = gray[i+1]-gray[i-1], gy = gray[i+sw]-gray[i-sw];
    const mag = Math.abs(gx)+Math.abs(gy);
    if (mag < 60) continue;
    let ang = Math.atan2(gy, gx) * 180/Math.PI;      // gradient direction
    let edgeAng = ang + 90; if (edgeAng > 90) edgeAng -= 180; if (edgeAng < -90) edgeAng += 180;
    if (Math.abs(edgeAng) <= 10) bins[Math.round(edgeAng)+10] += mag;
  }
  const bestBin = bins.indexOf(Math.max(...bins));
  const horizonTilt = bins[bestBin] > 0 ? bestBin - 10 : 0;
  const horizonTotal = bins.reduce((a,v)=>a+v,0);
  const horizonConfidence = horizonTotal ? bins[bestBin] / horizonTotal : 0;
  return {
    clipHiPct: Math.round(clipHi/n*1000)/10, clipLoPct: Math.round(clipLo/n*1000)/10,
    saturation: Math.round(satSum/n*100), contrast: Math.round(contrast),
    castRB: Math.round((rSum/Math.max(1,bSum))*100)/100,   // >1 warm, <1 blue
    castG: Math.round((gSum/Math.max(1,(rSum+bSum)/2))*100)/100,
    noise: Math.round(noise*10)/10,
    centreEdge: Math.round(((centre/Math.max(1,cn)) - (edge/Math.max(1,en)))) ,
    greenBluePct: Math.round(greenBlue/n*100), greenPct: Math.round(greenPx/n*100), bluePct: Math.round(bluePx/n*100), warmSkinPct: Math.round(warmSkin/n*100),
    horizonTilt, horizonConfidence: Math.round(horizonConfidence*100)/100,
    /* photographer metering: subject vs whole-frame, histogram zones */
    meanLum: Math.round(mean), medianLum: Math.round(pct(0.5)),
    p5: Math.round(pct(0.05)), p25: Math.round(pct(0.25)),
    p75: Math.round(pct(0.75)), p95: Math.round(pct(0.95)),
    dynamicRange: Math.round(pct(0.95) - pct(0.05)),
    nearHiPct: Math.round(nearHi/n*1000)/10, nearLoPct: Math.round(nearLo/n*1000)/10,
    channelClipPct: Math.round(channelClip/n*1000)/10,
    subjectLum: Math.round(subjectLum), subjectSat: Math.round(subjectSat*100),
    subjectSkinPct: Math.round(subjectSkinPct*10)/10,
    subjectCentred: Math.round(Math.max(0, 1 - centroidDist*2.2) * Math.min(1, salCentreShare*1.6) * 100),
    edgeLum: Math.round(edgeLum),
    backlit: Math.round(edgeLum - subjectLum),
    neutralPct: Math.round(neuN/n*100),
    neutralRB: neuN > 40 ? Math.round((neuR/Math.max(1,neuB))*100)/100 : null,
    neutralG: neuN > 40 ? Math.round((neuG/Math.max(1,(neuR+neuB)/2))*100)/100 : null,
  };
}

function photoGrade(p) {
  let pts = p.score - Math.min(18, p.stats.clipHiPct*1.5) - Math.min(12, p.stats.clipLoPct);
  return pts >= 82 ? "A" : pts >= 70 ? "B" : pts >= 55 ? "C" : pts >= 40 ? "D" : "E";
}
function bestPreset(p) {
  const st = p.stats;
  if (st.warmSkinPct > 18) return "Portrait";
  if (st.greenBluePct > 45 && st.saturation > 25) return "Landscape Vivid";
  if (st.castRB > 1.25) return "Golden Hour";
  if (p.brightness < 80) return "Moody";
  if (st.saturation < 12) return "B&W Pro";
  return "Wedding Soft";
}
/* Photographer Auto Enhance: every photo gets its own plan from its
 * subject metering, histogram zones, neutral white balance, colour,
 * detail/noise and quality — never one fixed recipe. Each step shows
 * the reason and the exact settings, and can be applied on its own.
 * RAW previews are edited more gently (the preview is already a
 * camera-rendered JPEG; originals are never touched). */
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function autoEnhancePlan(p) {
  const st = p.stats || {};
  const raw = !!p.isRaw;
  const strength = raw ? 0.72 : 1;              // gentler on RAW previews
  const adj = v => Math.round(v * strength);
  const portrait = (st.subjectSkinPct || 0) > 7 || st.warmSkinPct > 16;
  const landscape = !portrait && st.greenBluePct > 42 &&
    !((st.castRB < 0.75 || st.castRB > 1.45) && (st.greenPct || 0) < 30); // extreme cast != landscape
  const scene = portrait ? "portrait / skin tones" : landscape ? "landscape / foliage-sky" : "general scene";
  const subject = st.subjectLum != null ? st.subjectLum : p.brightness;
  const steps = [];
  const add = (text, patch) => { if (patch && Object.keys(patch).length) steps.push({ text, patch }); };

  /* 1 · Exposure for the subject, protecting clipped highlights. */
  const target = portrait ? 128 : landscape ? 118 : 122;
  let ev = Math.log2((target + 10) / (Math.max(12, subject) + 10)) * 0.8;
  if (st.clipHiPct > 2) ev = Math.min(ev, 0.15);          // don't blow highlights further
  if (st.backlit > 35) ev = Math.min(ev, 0.45);           // backlit: shadows do the work
  ev = clampNum(Math.round(ev * strength * 20) / 20, -0.9, 1.1);
  if (Math.abs(ev) >= 0.1) add(
    "Subject metering " + Math.round(subject) + "/255 (" + scene + ", frame mean " +
    (st.meanLum != null ? st.meanLum : Math.round(p.brightness)) + ") — exposure " +
    (ev > 0 ? "+" : "") + ev.toFixed(2) + " EV" +
    (st.backlit > 35 ? ", backlit so kept modest" : ""), { exposure: ev });

  /* 2 · Tone zones: recover highlights, open shadows, set endpoints. */
  const highlights = -adj(clampNum(st.clipHiPct * 7 + (st.nearHiPct || 0) * 1.1 +
    Math.max(0, (st.backlit || 0) - 35) * 0.35 + Math.max(0, (st.p95 || 0) - 215) * 0.7, 0, 68));
  const shadows = adj(clampNum(st.clipLoPct * 3.5 + Math.max(0, target - subject) * 0.35 +
    Math.max(0, (st.backlit || 0) - 20) * 0.5, 0, 58));
  const whites = st.p95 > 246 ? -adj(18) : st.p95 < 205 ? adj(14) : 0;
  const blacks = st.p5 > 42 ? -adj(16) : st.clipLoPct > 6 ? adj(10) : 0;
  if (highlights || shadows || whites || blacks) add(
    "Histogram zones p5 " + st.p5 + " · median " + st.medianLum + " · p95 " + st.p95 +
    " (clipped hi " + st.clipHiPct + "% / lo " + st.clipLoPct + "%) — highlights " + highlights +
    ", shadows +" + shadows + ", whites " + whites + ", blacks " + blacks,
    { highlights, shadows, whites, blacks });

  /* 3 · Contrast curve from dynamic range, not a fixed punch. */
  let contrast = 100, curve = "linear";
  if (st.dynamicRange < 105 || st.contrast < 36) { contrast = 100 + adj(13); curve = "medium"; }
  else if (st.dynamicRange < 150) { contrast = 100 + adj(7); curve = "medium"; }
  else if (st.dynamicRange > 215 && st.contrast > 68) { contrast = 100 - adj(5); }
  const dehaze = (st.p5 > 38 && st.contrast < 42) ? adj(16) : 0;
  if (contrast !== 100 || dehaze) add(
    "Dynamic range " + st.dynamicRange + ", contrast " + st.contrast + " — contrast " + contrast +
    (curve === "medium" ? " + medium S-curve" : ", linear curve kept") +
    (dehaze ? ", dehaze +" + dehaze + " (lifted blacks / haze)" : ""),
    { contrast, curve, dehaze });

  /* 4 · White balance from near-neutral pixels; preserve golden light. */
  const rb = st.neutralRB != null ? st.neutralRB : st.castRB;
  const gCast = st.neutralG != null ? st.neutralG : st.castG;
  const golden = rb > 1.22 && st.saturation > 30;
  const wbKeep = golden ? 0.45 : portrait ? 0.65 : 0.75;
  const temperature = adj(clampNum(-46 * Math.log2(Math.max(0.4, rb)) * wbKeep, -20, 20));
  const tint = adj(clampNum(42 * Math.log2(Math.max(0.6, gCast)) * wbKeep, -18, 18));
  if (Math.abs(temperature) >= 4 || Math.abs(tint) >= 4) add(
    "White balance from " + (st.neutralRB != null ? st.neutralPct + "% neutral pixels" : "frame colour") +
    " (R/B " + rb + ", green " + gCast + ") — temperature " + temperature + ", tint " + tint +
    (golden ? " (golden light partly preserved)" : ""), { temperature, tint });

  /* 5 · Colour: vibrance first, saturation protects skin / vivid scenes. */
  const sat = st.saturation;
  const vibrance = adj(sat < 16 ? 30 : sat < 26 ? 20 : sat < 40 ? 10 : sat > 60 ? -8 : 4);
  const saturation = portrait ? 97 : sat > 58 ? 93 : sat < 16 ? 103 : 100;
  const hsl = portrait && sat > 34 ? { orange: { sat: -8 } }
    : landscape ? { green: { sat: adj(12) }, blue: { sat: adj(10), lum: -4 } } : null;
  add("Colour saturation " + sat + "% (subject " + (st.subjectSat != null ? st.subjectSat : sat) +
    "%) — vibrance " + (vibrance > 0 ? "+" : "") + vibrance + ", saturation " + saturation +
    (portrait ? " (skin protected)" : landscape ? " + foliage/sky HSL" : ""),
    hsl ? { vibrance, saturation, hsl } : { vibrance, saturation });

  /* 6 · Detail: clarity/texture by subject, sharpening vs noise/quality. */
  const noisy = st.noise > 13, soft = p.sharpness < 160;
  const clarity = adj(portrait ? -6 : landscape ? 20 : soft ? 12 : 8);
  const texture = adj(portrait ? -8 : landscape ? 14 : 5);
  const noise = adj(noisy ? clampNum(18 + st.noise, 0, 48) : subject < 70 ? 14 : 0);
  let sharpness = soft ? 42 : p.sharpness < 420 ? 30 : 18;
  if (noisy) sharpness = Math.min(sharpness, 22);          // don't sharpen grain
  if (p.megapixels < 2) sharpness = Math.min(sharpness, 24);
  sharpness = adj(sharpness);
  add("Quality sharpness " + Math.round(p.sharpness) + ", noise " + st.noise + ", " + p.megapixels +
    "MP" + (raw ? " RAW preview (gentler)" : "") + " — clarity " + clarity + ", texture " + texture +
    ", sharpen " + sharpness + (noise ? ", noise reduction " + noise : ""),
    { clarity, texture, sharpness, noise });

  /* 7 · Finish: subtle vignette only for a centred subject. */
  const vignette = (st.subjectCentred >= 62 && (st.edgeLum || 0) >= subject - 12) ? adj(15) : 0;
  if (vignette) add("Subject centred (" + st.subjectCentred + "%) — subtle vignette " + vignette +
    " to hold the eye", { vignette });
  if (Math.abs(st.horizonTilt) >= 2 && Math.abs(st.horizonTilt) <= 6 &&
      (st.horizonConfidence || 0) >= 0.42)
    add("Horizon tilt ~" + st.horizonTilt + "° (confidence " +
      Math.round(st.horizonConfidence * 100) + "%) — straighten " + (-st.horizonTilt) + "°",
      { straighten: -st.horizonTilt });

  let settings = defaultSettings();
  for (const step of steps) settings = applyPatch(settings, step.patch);
  const summary = scene + " · subject " + Math.round(subject) + "/255 · EV " +
    (settings.exposure > 0 ? "+" : "") + settings.exposure.toFixed(2) +
    " · hi " + settings.highlights + " / sh +" + settings.shadows +
    " · WB " + settings.temperature + "/" + settings.tint +
    " · vibrance " + settings.vibrance + " · clarity " + settings.clarity +
    " · sharpen " + settings.sharpness + (raw ? " · RAW-gentle" : "");
  return { scene, subject, steps, settings, summary };
}
function recommendations(p) {
  const plan = autoEnhancePlan(p);
  const recs = [...plan.steps];
  if (p.megapixels < 2) recs.push({ text: "Low resolution (" + p.megapixels +
    "MP) — fine for phone/social, avoid large prints", patch: null });
  if (p.isRaw) recs.push({ text: "RAW preview analysed — enhanced copy saves as JPG, original RAW untouched", patch: null });
  return recs;
}
function recommendedSettings(p) { return autoEnhancePlan(p).settings; }

function hamming(a, b) { let x = a ^ b, c = 0; while (x) { c += Number(x & 1n); x >>= 1n; } return c; }

function groupPhotos(list) {
  const parent = list.map((_, i) => i);
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.sha256 === b.sha256) parent[find(j)] = find(i);
    else if (hamming(a.ahash, b.ahash) <= NEAR_DUP_MAX_HAMMING) {
      const ra = a.width / a.height, rb = b.width / b.height;
      if (Math.abs(ra - rb) / Math.max(ra, rb) < 0.15) parent[find(j)] = find(i);
    }
  }
  const groups = {};
  list.forEach((p, i) => { (groups[find(i)] = groups[find(i)] || []).push(i); });
  for (const members of Object.values(groups)) {
    const keeper = members.reduce((best, i) =>
      (list[i].score > list[best].score ||
       (list[i].score === list[best].score && list[i].size > list[best].size)) ? i : best, members[0]);
    for (const i of members) {
      const p = list[i];
      if (members.length > 1 && i !== keeper) {
        p.category = "duplicates";
        p.reason = (p.sha256 === list[keeper].sha256 ? "exact copy" : "near-duplicate") +
          " of " + list[keeper].name + " (kept score " + list[keeper].score + " vs " + p.score + ")";
      } else if (p.issues.length) {
        p.category = "review"; p.reason = p.issues.join("; ");
      } else {
        p.category = "good";
        p.reason = "sharp, well-exposed" + (members.length > 1 ? "; best of duplicate group" : "");
      }
    }
  }
}

async function scanPhotos() {
  try { return await scanPhotosInner(); }
  catch (e) {
    console.error("Scan failed:", e);
    setWorkButtons(false); updateSortFlow();
    status("Scan stopped: " + ((e && e.message) || e) + " — tap Scan photos to try again. Originals untouched.");
    return false;
  }
}
async function scanPhotosInner() {
  photos = []; skipped = [];
  const b = breakdownOf(sourceFiles);
  const classified = sourceFiles.map(f => ({ f, c: classifyFile(f) }));
  const candidates = classified.filter(x => x.c.attempt);
  for (const { f, c } of classified) {
    if (c.attempt) continue;
    skipped.push({ name: f._relPath || f.name, reason:
      c.kind === "video" ? "video — Tessavue sorts photos only"
      : "not a photo file (" + (c.ext || "no extension") + ")" });
  }
  lastScanInfo = { found: sourceFiles.length, attempted: candidates.length, breakdown: b };
  if (!candidates.length) {
    renderScanProblem(b, 0, skipped);
    status("Found " + sourceFiles.length + " files, scanned 0 — none are photos this browser can read: " +
      breakdownText(b) + ".");
    updateSortFlow(); return false;
  }
  let done = 0;
  await progressStart("Scanning photos", candidates.length);
  for (const { f, c } of candidates) {
    if (workCancelled) { progressCancelled(done, candidates.length, "Scan"); return false; }
    progressUpdate(done, candidates.length, "Analyzing + hashing", f.name); await yieldFrame();
    if (!f.size) {
      skipped.push({ name: f._relPath || f.name, reason: "empty file (0 bytes)" });
    } else {
      try { photos.push(await analyze(f)); }
      catch (e) {
        const heic = c.kind === "heic" || await looksLikeHeic(f);
        skipped.push({ name: f._relPath || f.name, reason:
          (e && e.code === "raw-no-preview")
            ? "RAW — no embedded JPEG preview found in this file, so it can't be scanned in the browser. Export a JPG copy to sort it (original RAW is never changed)"
          : c.kind === "raw"
            ? "RAW — embedded preview found but this browser could not decode it"
          : heic
          ? "HEIC — this browser can't decode it (Safari on Mac/iPhone usually can; Chrome/Edge can't). Convert to JPG first"
          : c.kind === "tiff"
            ? "TIFF — this browser can't decode it. Convert to JPG first"
            : "could not decode image (corrupt or unsupported variant)" });
      }
    }
    progressUpdate(++done, candidates.length, "Analyzing + hashing", f.name); await yieldFrame();
  }
  progressUpdate(candidates.length, candidates.length, "Grouping duplicates", "Finding best copies…"); await yieldFrame();
  groupPhotos(photos);
  { const c = counts(); trackUsage("scan", { total: photos.length, good: c.good,
      duplicates: c.duplicates, review: c.review, skipped: skipped.length,
      found: sourceFiles.length, attempted: candidates.length }); }
  if (!photos.length) {
    progressUpdate(candidates.length, candidates.length, "Scan finished — 0 photos could be read",
      "See breakdown below");
    if ($("workCancel")) $("workCancel").style.display = "none";
    setWorkButtons(false);
    renderScanProblem(b, candidates.length, skipped);
    status("Found " + sourceFiles.length + " files · tried " + candidates.length +
      " · scanned 0. See why below.");
    updateSortFlow(); return false;
  }
  progressEnd("Scan complete", candidates.length);
  render(); updateSortFlow();
  return true;
}
/* Big, plain explanation when 0 photos scan — never a silent 0. */
function renderScanProblem(b, attempted, skippedList) {
  const out = $("out"); if (!out) return;
  const found = sourceFiles.length;
  const groups = {};
  (skippedList || []).forEach(s => { groups[s.reason] = (groups[s.reason] || 0) + 1; });
  let help = "";
  if (b.heic) help += "<p><b>" + b.heic + " HEIC photos</b> (iPhone format). Safari on a Mac/iPhone can usually open them — try Tessavue in Safari. Chrome/Edge cannot decode HEIC. To convert: on iPhone, Photos → select → Share → Save as JPG (or AirDrop to a Mac and export JPEG from Preview). For future photos: iPhone Settings → Camera → Formats → Most Compatible.</p>";
  if (b.video) help += "<p><b>" + b.video + " videos</b> are not sorted — Tessavue sorts photos only.</p>";
  if (b.raw) help += "<p><b>" + b.raw + " camera RAW files</b> — Tessavue scans the JPEG preview embedded in each RAW and copies the original RAW when sorting. Files listed above had no usable embedded preview; export JPG copies for those.</p>";
  if (b.tiff) help += "<p><b>" + b.tiff + " TIFF files</b> — convert to JPG if this browser could not read them.</p>";
  if (!help) help = "<p>Choose a folder containing JPG, PNG, WebP, GIF, BMP or AVIF photos, then Scan again.</p>";
  out.innerHTML = '<div class="scan-problem card"><h2>Found ' + found + " files · tried " + attempted +
    " · scanned 0</h2><p>" + esc(breakdownText(b)) + "</p><p class=small>File types: " +
    esc(topExtsText(b)) + "</p>" + help +
    (Object.keys(groups).length
      ? "<h3>Why each file was skipped</h3>" + Object.entries(groups)
          .sort((a, c) => c[1] - a[1])
          .map(([r, n]) => '<div class="small">' + n + " × " + esc(r) + "</div>").join("")
      : "") + "</div>";
}
on("scanBtn", "onclick", () => { scanPhotos(); });

function counts() {
  const c = { good: 0, duplicates: 0, review: 0 };
  photos.forEach(p => c[p.category]++);
  return c;
}
function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[ch])); }
/* Strip path separators / traversal / control chars from any filename we write. */
function safeName(name) {
  const base = String(name || "photo").split(/[\\/]/).pop()
    .replace(/[\u0000-\u001f\u007f]/g, "").replace(/^\.+/, "").trim();
  return base && base !== "." && base !== ".." ? base.slice(0, 180) : "photo.jpg";
}

function render() {
  const c = counts();
  const info = lastScanInfo;
  status((info ? "Found " + info.found + " · tried " + info.attempted + " · scanned " + photos.length + " — " : "") +
         "Good: " + c.good + " · Duplicates: " + c.duplicates + " · Review: " + c.review +
         " · Skipped: " + skipped.length + " — click a photo to edit it in the Editor.");
  const groups = {};
  skipped.forEach(s => { (groups[s.reason] = groups[s.reason] || []).push(s.name); });
  $("out").innerHTML =
    (info ? '<p class="small scan-summary">Found ' + info.found + " files (" + esc(breakdownText(info.breakdown)) +
      ") · tried " + info.attempted + " · scanned " + photos.length + " · skipped " + skipped.length + "</p>" : "") +
    ["good","duplicates","review"].map(cat =>
    "<h2>" + cat + " (" + c[cat] + ")</h2><div class=grid>" +
    photos.filter(p => p.category === cat).map(p =>
      '<div class=card data-name="' + esc(p.name) + '"><img src="' + p.url + '" alt="">' +
      "<div class=small><b>" + esc(p.name) + "</b>" +
      (p.isRaw ? ' <span class="raw-badge" title="Scanned from the JPEG preview embedded in the RAW file. Sorting copies the original RAW.">RAW preview ' +
        p.previewWidth + "×" + p.previewHeight + "</span>" : "") +
      "<br><span class=score>Grade " + photoGrade(p) + " · Score " + p.score + "/100</span> · " +
      p.megapixels + (p.isRaw ? "MP preview" : "MP") + "<br>Sharp " + p.sharpness + " · Bright " + p.brightness + "<br>" + esc(p.reason) +
      '<br><span class="auto-plan">✨ ' + esc(autoEnhancePlan(p).summary) + "</span>" +
      "</div></div>").join("") + "</div>").join("") +
    (skipped.length ? "<h2>Skipped (" + skipped.length + ")</h2>" +
      Object.entries(groups).sort((a, g) => g[1].length - a[1].length).map(([reason, names]) =>
        '<div class="small"><b>' + names.length + " ×</b> " + esc(reason) + "<br>" +
        names.slice(0, 10).map(esc).join(", ") +
        (names.length > 10 ? " … and " + (names.length - 10) + " more" : "") + "</div>").join("") : "");
  document.querySelectorAll(".card[data-name]").forEach(card => {
    card.onclick = () => handoffToEditor(photos.find(p => p.name === card.dataset.name));
  });
}

/* ---------- writing sorted copies ----------
 * Copy-stuck fix (900 RAW, frozen at 10%): the old loop did one giant
 * writable.write(file) per RAW with no heartbeat, no timeout and no
 * per-file error handling — one slow/hung write (external drive, cloud
 * folder, permission stall) froze progress forever and Cancel could
 * not interrupt it. Now: 4 MB streamed chunks, a 1s heartbeat showing
 * current file + MB copied/total + elapsed, a stall timeout per chunk
 * (abort + skip that file, keep going), failures collected and
 * reported at the end, Cancel honoured between chunks. */
const COPY_CHUNK = 4 * 1024 * 1024;
const COPY_STALL_MS = 45000;   // no chunk progress for this long = hung
function fmtBytes(n) {
  if (!n && n !== 0) return "?";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(1) + " MB";
  return (n / 1073741824).toFixed(2) + " GB";
}
function withStallTimeout(promise, ms, label) {
  let t;
  const timeout = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error(label + " stalled — no progress for " +
      Math.round(ms / 1000) + "s (drive asleep, cloud folder, or permission hang)")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(t));
}
const cancelError = () => { const e = new Error("cancelled"); e.tessavueCancel = true; return e; };

async function uniqueHandle(dir, name) {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
  let candidate = name, n = 1;
  while (n <= 999) {
    try {
      await withStallTimeout(dir.getFileHandle(candidate), 15000, "Checking destination for " + candidate);
      candidate = stem + "_" + (n++) + ext;
    } catch (e) {
      if (/stalled/.test(e.message || "")) throw e;
      return withStallTimeout(dir.getFileHandle(candidate, { create: true }), 15000,
        "Creating " + candidate + " in destination");
    }
  }
  throw new Error("Too many copies of " + name + " already in destination");
}
/* onBeat(copiedBytes, totalBytes) is called per chunk and every second
 * while a chunk is in flight, so the UI never looks frozen. */
async function writeToDest(category, name, blob, onBeat) {
  const dir = await withStallTimeout(
    destHandle.getDirectoryHandle(category, { create: true }), 15000,
    "Opening " + category + "/ in destination (permission?)");
  const fh = await uniqueHandle(dir, name);
  const writable = await withStallTimeout(fh.createWritable(), 15000, "Opening " + name + " for writing");
  const total = blob.size || 0;
  let copied = 0;
  const beat = onBeat ? setInterval(() => onBeat(copied, total), 1000) : null;
  try {
    for (let off = 0; off < total || (total === 0 && off === 0); off += COPY_CHUNK) {
      if (workCancelled) throw cancelError();
      const chunk = blob.slice(off, Math.min(total, off + COPY_CHUNK));
      await withStallTimeout(writable.write(chunk), COPY_STALL_MS, "Copying " + name);
      copied += chunk.size;
      if (onBeat) onBeat(copied, total);
      await yieldFrame();
      if (total === 0) break;
    }
    await withStallTimeout(writable.close(), COPY_STALL_MS, "Finishing " + name);
  } catch (e) {
    try { if (writable.abort) await writable.abort(); } catch (_) {}
    throw e;
  } finally { if (beat) clearInterval(beat); }
}

async function sortPhotos(skipConfirm) {
  if (destHandle) {
    if (!skipConfirm && !confirm("Copy " + photos.length + " photos into good/ duplicates/ review/ inside " +
                 destHandle.name + "? Originals stay untouched.")) return false;
    let done = 0, copied = 0;
    const failures = [];
    const totalBytes = photos.reduce((a, p) => a + (p.file.size || 0), 0);
    let copiedBytes = 0;
    await progressStart("Sorting photos", photos.length,
      "{done} copies already written to " + destHandle.name + " will stay there (they cannot be undone here).");
    for (const p of photos) {
      if (workCancelled) { progressCancelled(done, photos.length, "Sort",
        copied ? copied + " copies already written to " + destHandle.name + " stay there — delete them in Finder/Explorer if unwanted." : ""); return; }
      const started = Date.now();
      const label = () => p.name + " · " + fmtBytes(p.file.size) + " → " + p.category + "/" +
        " · total " + fmtBytes(copiedBytes) + " / " + fmtBytes(totalBytes) +
        " · " + Math.round((Date.now() - started) / 1000) + "s on this file";
      progressUpdate(done, photos.length, "Copying to " + p.category + "/", label()); await yieldFrame();
      try {
        await writeToDest(p.category, safeName(p.name), p.file, (fileCopied) => {
          progressUpdate(done, photos.length, "Copying to " + p.category + "/",
            label() + " · " + fmtBytes(fileCopied) + " of this file");
        });
        copied++; copiedBytes += p.file.size || 0;
      } catch (e) {
        if (e && e.tessavueCancel) { progressCancelled(done, photos.length, "Sort",
          copied ? copied + " copies already written to " + destHandle.name + " stay there — delete them in Finder/Explorer if unwanted." : ""); return; }
        console.error("Copy failed:", p.name, e);
        failures.push(p.name + " (" + ((e && e.message) || e) + ")");
      }
      progressUpdate(++done, photos.length, "Copying photos",
        label() + (failures.length ? " · " + failures.length + " failed, skipped" : ""));
      await yieldFrame();
    }
    progressEnd(failures.length ? "Sort complete with failures" : "Sort complete", photos.length,
      "Done — copied " + copied + " of " + photos.length + " photos (" + fmtBytes(copiedBytes) +
      ") into " + destHandle.name + ". Originals untouched." +
      (failures.length ? " FAILED " + failures.length + " (skipped, tap Sort now to retry): " +
        failures.slice(0, 5).join("; ") + (failures.length > 5 ? " … and " + (failures.length - 5) + " more" : "") : ""));
    { const c = counts(); trackUsage("sort", { total: photos.length, good: c.good,
        duplicates: c.duplicates, review: c.review }); }
  } else {
    const entries = [];
    for (const p of photos) entries.push({ path: p.category + "/" + safeName(p.name), blob: p.file });
    await progressStart("Building ZIP", entries.length);
    const zip = await makeZip(entries, async (done, total, name) => {
      progressUpdate(done, total, "Packing ZIP", name); await yieldFrame();
    });
    if (workCancelled) { progressCancelled(entries.length, entries.length, "ZIP",
      "No ZIP was downloaded."); return; }
    downloadBlob(zip, "tessavue-sorted.zip");
    progressEnd("Sort complete", entries.length,
      "Downloaded tessavue-sorted.zip with good/ duplicates/ review/ inside." +
      (zip.tessavueFailures && zip.tessavueFailures.length
        ? " FAILED " + zip.tessavueFailures.length + " (not in ZIP): " +
          zip.tessavueFailures.slice(0, 5).join("; ") : ""));
    trackUsage("zip_download", { total: photos.length });
  }
  updateSortFlow(); return true;
}
on("sortBtn", "onclick", async () => {
  try {
    if (!photos.length) { status("Step 3 first — tap Scan photos (preview). Sort unlocks after the scan."); return; }
    await sortPhotos(false);
  } catch (e) {
    console.error("Sort failed:", e);
    setWorkButtons(false); updateSortFlow();
    status("Sort stopped: " + ((e && e.message) || e) + " — originals untouched. Tap Sort now to try again.");
  }
});

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = safeName(name); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* Minimal ZIP (store, no compression) so fallback needs no library. */
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
  return t;
})();
function crc32(bytes) {
  let c = -1;
  for (let i = 0; i < bytes.length; i++) c = (c >>> 8) ^ CRC_TABLE[(c ^ bytes[i]) & 0xFF];
  return (c ^ -1) >>> 0;
}
async function makeZip(entries, onProgress) {
  /* Chunked CRC + Blob-slice parts: never loads a whole RAW (or all
   * 900 of them) into memory. Per-file stall timeout + skip/report,
   * heartbeat per chunk, Cancel between chunks. */
  const enc = new TextEncoder(), chunks = [], central = [], failures = [];
  let offset = 0, written = 0;
  const seen = {};
  let zipDone = 0;
  for (const e of entries) {
    if (workCancelled) break;
    let path = e.path;
    if (seen[path]) { const d = path.lastIndexOf("."); path = path.slice(0, d) + "_" + (seen[e.path]++) + path.slice(d); }
    else seen[path] = 1;
    try {
      let crcState = -1;
      const size = e.blob.size || 0;
      for (let off = 0; off < size; off += COPY_CHUNK) {
        if (workCancelled) throw cancelError();
        const buf = new Uint8Array(await withStallTimeout(
          e.blob.slice(off, Math.min(size, off + COPY_CHUNK)).arrayBuffer(),
          COPY_STALL_MS, "Reading " + path + " for ZIP"));
        for (let i = 0; i < buf.length; i++)
          crcState = (crcState >>> 8) ^ CRC_TABLE[(crcState ^ buf[i]) & 0xFF];
        if (onProgress) await onProgress(zipDone, entries.length,
          path + " · " + fmtBytes(Math.min(size, off + COPY_CHUNK)) + " / " + fmtBytes(size));
        await yieldFrame();
      }
      const crc = (crcState ^ -1) >>> 0;
      const nameBytes = enc.encode(path);
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true);
      head.setUint32(14, crc, true); head.setUint32(18, size, true); head.setUint32(22, size, true);
      head.setUint16(26, nameBytes.length, true);
      chunks.push(new Uint8Array(head.buffer), nameBytes);
      for (let off = 0; off < size; off += COPY_CHUNK)
        chunks.push(e.blob.slice(off, Math.min(size, off + COPY_CHUNK)));
      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
      cen.setUint32(16, crc, true); cen.setUint32(20, size, true); cen.setUint32(24, size, true);
      cen.setUint16(28, nameBytes.length, true); cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), nameBytes);
      offset += 30 + nameBytes.length + size;
      written++;
    } catch (err) {
      if (err && err.tessavueCancel) break;
      console.error("ZIP entry failed:", path, err);
      failures.push(path + " (" + ((err && err.message) || err) + ")");
    }
    if (onProgress) await onProgress(++zipDone, entries.length, path);
  }
  const centralSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, written, true); end.setUint16(10, written, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  const zip = new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
  zip.tessavueFailures = failures;
  return zip;
}

/* ---------- pro editing ---------- */
const CURVES = {
  linear: [[0,0],[64,64],[128,128],[192,192],[255,255]],
  medium: [[0,8],[64,52],[128,128],[192,204],[255,247]],
  strong: [[0,16],[64,38],[128,128],[192,218],[255,240]],
};
const SPLIT_TONES = {
  "none": null,
  "teal-orange": { shadow: [0,60,70], highlight: [70,35,0] },
  "warm-film": { shadow: [35,18,0], highlight: [60,42,12] },
  "cool-mood": { shadow: [0,22,55], highlight: [18,28,45] },
  "sepia": { shadow: [45,28,8], highlight: [62,45,20] },
};
const HSL_BANDS = [["red",0],["orange",30],["yellow",60],["green",120],["blue",220]];
function defaultSettings() {
  const hsl = {}; HSL_BANDS.forEach(([k]) => hsl[k] = { hue: 0, sat: 0, lum: 0 });
  return { exposure: 0, brightness: 100, contrast: 100, highlights: 0, shadows: 0,
    whites: 0, blacks: 0, clarity: 0, texture: 0, dehaze: 0,
    vibrance: 0, saturation: 100, temperature: 0, tint: 0,
    sharpness: 0, sharpenRadius: 1, noise: 0, vignette: 0, grain: 0,
    straighten: 0, crop: "original", curve: "linear",
    curvePoints: CURVES.linear.map(p => [...p]), split: "none", hsl };
}
function autoSettings(photo) { return autoEnhancePlan(photo).settings; }
function applyPatch(s, patch) {
  const out = JSON.parse(JSON.stringify(s));
  for (const [k, v] of Object.entries(patch)) {
    if (k === "curve") { out.curve = v; out.curvePoints = CURVES[v].map(p => [...p]); }
    else if (k === "hsl") { for (const b in v) Object.assign(out.hsl[b], v[b]); }
    else out[k] = v;
  }
  return out;
}
const PRESETS = {
  "Portrait": { vibrance: 10, saturation: 96, clarity: -8, texture: -10, shadows: 18, highlights: -18, temperature: 6, sharpness: 25, vignette: 14 },
  "Landscape Vivid": { vibrance: 38, saturation: 112, clarity: 28, texture: 18, dehaze: 22, contrast: 112, curve: "medium", hsl: { green: { sat: 22 }, blue: { sat: 26, lum: -8 } }, sharpness: 40 },
  "Golden Hour": { temperature: 26, tint: 6, vibrance: 22, highlights: -22, shadows: 14, split: "warm-film", vignette: 20, hsl: { orange: { sat: 24 }, yellow: { sat: 14 } } },
  "Moody": { exposure: -0.35, contrast: 118, saturation: 82, clarity: 22, blacks: -18, vignette: 42, split: "cool-mood", curve: "strong" },
  "B&W Pro": { saturation: 0, vibrance: 0, contrast: 122, clarity: 30, texture: 16, curve: "strong", grain: 16, vignette: 26, sharpness: 42 },
  "Wedding Soft": { exposure: 0.18, highlights: -26, shadows: 24, contrast: 94, saturation: 94, vibrance: 10, clarity: -10, temperature: 8, split: "warm-film" },
  "Vivid Pop": { vibrance: 42, saturation: 118, contrast: 114, clarity: 20, sharpness: 38, curve: "medium" },
  "Soft Matte": { contrast: 88, blacks: 22, highlights: -14, saturation: 90, vibrance: 8, grain: 10 },
  "Mono Grain": { saturation: 0, contrast: 116, grain: 34, vignette: 30, clarity: 24 },
  "Street": { contrast: 120, clarity: 36, texture: 26, saturation: 88, dehaze: 16, grain: 24, vignette: 32, curve: "strong", sharpness: 48 },
};

function curveLUT(points) {
  const lut = new Uint8ClampedArray(256);
  for (let x = 0; x < 256; x++) {
    let i = 0; while (i < points.length - 2 && x > points[i+1][0]) i++;
    const [x0,y0] = points[i], [x1,y1] = points[i+1];
    const t = x1 === x0 ? 0 : (x - x0) / (x1 - x0);
    const smooth = t * t * (3 - 2 * t);
    lut[x] = y0 + (y1 - y0) * smooth;
  }
  return lut;
}
function rgbToHsl(r,g,b){r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h=0;const l=(mx+mn)/2;
  if(mx!==mn){const d=mx-mn;h=mx===r?((g-b)/d+(g<b?6:0)):mx===g?(b-r)/d+2:(r-g)/d+4;h*=60;}
  const sat=mx===mn?0:(mx-mn)/(1-Math.abs(2*l-1)||1); return [h,sat,l];}
function hslToRgb(h,s,l){h=((h%360)+360)%360/360;const q=l<0.5?l*(1+s):l+s-l*s,p=2*l-q;
  const f=t=>{t=((t%1)+1)%1;return t<1/6?p+(q-p)*6*t:t<1/2?q:t<2/3?p+(q-p)*(2/3-t)*6:p;};
  return s===0?[l*255,l*255,l*255]:[f(h+1/3)*255,f(h)*255,f(h-1/3)*255];}

function cropDims(w, h, crop) {
  if (crop === "original") return [w, h];
  const [a,b] = crop.split(":").map(Number), target = a/b;
  return w/h > target ? [Math.round(h*target), h] : [w, Math.round(w/target)];
}
function renderEdited(bitmap, s, maxDim) {
  let [cw, ch] = cropDims(bitmap.width, bitmap.height, s.crop || "original");
  const scale = Math.min(1, maxDim / Math.max(cw, ch));
  const w = Math.max(2, Math.round(cw*scale)), h = Math.max(2, Math.round(ch*scale));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const exposureFactor = Math.pow(2, s.exposure || 0);
  ctx.filter = "brightness(" + Math.round(s.brightness*exposureFactor) + "%) contrast(" +
    Math.round(s.contrast + (s.dehaze||0)*0.25) + "%) saturate(" + s.saturation + "%)";
  // straighten + crop: rotate about centre, scale to cover cropped frame
  const ang = (s.straighten || 0) * Math.PI/180;
  const cover = Math.max(w/bitmap.width, h/bitmap.height) * (1 + Math.abs(Math.sin(ang))*0.6);
  ctx.save(); ctx.translate(w/2, h/2); ctx.rotate(ang);
  ctx.drawImage(bitmap, -bitmap.width*cover/2, -bitmap.height*cover/2, bitmap.width*cover, bitmap.height*cover);
  ctx.restore(); ctx.filter = "none";

  // blurred copy for clarity/texture/noise (local-contrast approximations)
  let blurData = null, blurSmall = null;
  if (s.clarity || s.texture || s.noise) {
    const mkBlur = radius => {
      const bc = document.createElement("canvas"); bc.width = w; bc.height = h;
      const bctx = bc.getContext("2d", { willReadFrequently: true });
      bctx.filter = "blur(" + radius + "px)"; bctx.drawImage(c, 0, 0);
      return bctx.getImageData(0,0,w,h).data;
    };
    if (s.clarity || s.noise) blurData = mkBlur(Math.max(2, Math.round(w/180)));
    if (s.texture) blurSmall = mkBlur(1.5);
  }
  const img = ctx.getImageData(0,0,w,h), d = img.data;
  const lut = curveLUT(s.curvePoints || CURVES.linear);
  const split = SPLIT_TONES[s.split || "none"];
  const hslActive = HSL_BANDS.some(([k]) => s.hsl && (s.hsl[k].hue || s.hsl[k].sat || s.hsl[k].lum));
  let seed = 42; const rand = () => (seed = (seed*1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i+1], b = d[i+2];
    if (blurData && s.noise) { const t = s.noise/100*0.75;
      r += (blurData[i]-r)*t; g += (blurData[i+1]-g)*t; b += (blurData[i+2]-b)*t; }
    if (blurData && s.clarity) { const t = s.clarity/100*0.55;
      r += (r-blurData[i])*t; g += (g-blurData[i+1])*t; b += (b-blurData[i+2])*t; }
    if (blurSmall && s.texture) { const t = s.texture/100*0.5;
      r += (r-blurSmall[i])*t; g += (g-blurSmall[i+1])*t; b += (b-blurSmall[i+2])*t; }
    // temperature / tint
    r += s.temperature; b -= s.temperature; g -= (s.tint||0)*0.7; r += (s.tint||0)*0.35; b += (s.tint||0)*0.35;
    // vibrance: boost muted colours more than already-saturated ones
    if (s.vibrance) {
      const mx = Math.max(r,g,b), avg = (r+g+b)/3, amt = (s.vibrance/100) * (1 - (mx-avg)/160);
      r += (r-avg)*amt; g += (g-avg)*amt; b += (b-avg)*amt;
    }
    // dehaze approx: deepen blacks + saturation in washed areas
    if (s.dehaze) { const t = s.dehaze/100;
      r = r*(1+0.18*t) - 14*t; g = g*(1+0.18*t) - 14*t; b = b*(1+0.18*t) - 14*t; }
    // tone regions by luminance weight
    let lum = (0.299*r + 0.587*g + 0.114*b) / 255;
    const hiW = lum*lum, shW = (1-lum)*(1-lum);
    const toneShift = s.highlights*0.55*hiW + s.shadows*0.55*shW +
      s.whites*0.45*Math.pow(lum,4) + s.blacks*0.45*Math.pow(1-lum,4);
    r += toneShift; g += toneShift; b += toneShift;
    // HSL colour mixer
    if (hslActive) {
      let [hh, ss, ll] = rgbToHsl(Math.max(0,Math.min(255,r)), Math.max(0,Math.min(255,g)), Math.max(0,Math.min(255,b)));
      for (const [band, centre] of HSL_BANDS) {
        let diff = Math.abs(hh - centre); if (diff > 180) diff = 360 - diff;
        const weight = Math.max(0, 1 - diff/55) * Math.min(1, ss*2.2);
        if (!weight) continue;
        const adj = s.hsl[band];
        hh += adj.hue * weight; ss = Math.max(0, Math.min(1, ss * (1 + adj.sat/100*weight)));
        ll = Math.max(0, Math.min(1, ll + adj.lum/220*weight));
      }
      [r,g,b] = hslToRgb(hh, ss, ll);
    }
    r = lut[Math.max(0,Math.min(255,Math.round(r)))];
    g = lut[Math.max(0,Math.min(255,Math.round(g)))];
    b = lut[Math.max(0,Math.min(255,Math.round(b)))];
    if (split) { lum = (0.299*r+0.587*g+0.114*b)/255;
      r += split.shadow[0]*(1-lum)*0.35 + split.highlight[0]*lum*0.35;
      g += split.shadow[1]*(1-lum)*0.35 + split.highlight[1]*lum*0.35;
      b += split.shadow[2]*(1-lum)*0.35 + split.highlight[2]*lum*0.35; }
    d[i] = r; d[i+1] = g; d[i+2] = b;
  }
  // sharpening (radius = kernel offset approx)
  if (s.sharpness > 0) {
    const amt = s.sharpness/100, off = Math.max(1, Math.round(s.sharpenRadius||1));
    const src = new Uint8ClampedArray(d);
    for (let y = off; y < h-off; y++) for (let x = off; x < w-off; x++) {
      const i = (y*w+x)*4;
      for (let ch = 0; ch < 3; ch++) {
        const lap = src[i-w*off*4+ch]+src[i+w*off*4+ch]+src[i-off*4+ch]+src[i+off*4+ch]-4*src[i+ch];
        d[i+ch] = Math.max(0, Math.min(255, src[i+ch] - amt*lap));
      }
    }
  }
  // vignette + grain
  if (s.vignette || s.grain) {
    const cx = w/2, cy = h/2, maxDist = Math.hypot(cx, cy);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y*w+x)*4;
      if (s.vignette) { const t = Math.hypot(x-cx,y-cy)/maxDist;
        const f = 1 - (s.vignette/100)*0.75*Math.pow(Math.max(0,t-0.35)/0.65, 2);
        d[i]*=f; d[i+1]*=f; d[i+2]*=f; }
      if (s.grain) { const gn = (rand()-0.5) * s.grain * 0.9; d[i]+=gn; d[i+1]+=gn; d[i+2]+=gn; }
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/* ----- editor UI ----- */
const SLIDER_GROUPS = [
  ["Basic", [
    ["exposure","Exposure (EV)",-2,2,0.1],["brightness","Brightness",50,150,1],
    ["contrast","Contrast",50,150,1],["highlights","Highlights",-100,100,1],
    ["shadows","Shadows",-100,100,1],["whites","Whites",-100,100,1],
    ["blacks","Blacks",-100,100,1],["clarity","Clarity",-100,100,1],
    ["texture","Texture",-100,100,1],["dehaze","Dehaze",0,100,1],
    ["vibrance","Vibrance",-100,100,1],["saturation","Saturation",0,200,1],
    ["temperature","Temperature",-50,50,1],["tint","Tint",-50,50,1]]],
  ["Detail", [
    ["sharpness","Sharpening amount",0,100,1],["sharpenRadius","Sharpening radius",1,4,1],
    ["noise","Noise reduction",0,100,1]]],
  ["Effects & geometry", [
    ["vignette","Vignette",0,100,1],["grain","Grain",0,100,1],
    ["straighten","Straighten / rotate (°)",-15,15,0.5]]],
];
let editorBitmap = null;
async function openEditor(photo) {
  if (!photo || !$("editor")) return;
  if ($("photoName")) $("photoName").textContent = photo.name + (photo.isRaw ? " (RAW preview — edits save as JPG, original RAW untouched)" : "");
  editing = photo; editSettings = defaultSettings();
  $("editorTitle").textContent = "Edit — " + photo.name;
  editorBitmap = await decodeImage(photo.previewBlob || photo.file);
  buildPresets(); buildRecommendations(); buildSliders(); buildHslSliders();
  if (window.resetProEditor) resetProEditor();
  $("cropSelect").value = "original"; $("splitSelect").value = "none";
  drawEditor(); drawCurve();
  $("editor").classList.add("open");
  $("editor").classList.remove("editor-locked");
  if ($("editorHint")) $("editorHint").style.display = "none";
  if ($("compare")) $("compare").classList.remove("is-empty");
  if ($("compareEmpty")) $("compareEmpty").style.display = "none";
  if ($("previewName")) $("previewName").textContent = photo.name;
  setPreviewMode("compare"); setPreviewZoom("fit"); setDirty(false); setFlowStep(2); updateFolderSelectionUI();
  trackUsage("edit_open", { grade: photoGrade(photo) });
}
function buildPresets() {
  $("presetRow").innerHTML =
    '<button type="button" class="preset-auto" data-auto-enhance="1" title="One tap: fix exposure, colour and sharpness for this photo">✨ Auto Enhance</button>' +
    Object.keys(PRESETS).map(name =>
    '<button type="button" data-preset="' + esc(name) + '">' + esc(name) + "</button>").join("");
  const autoTile = $("presetRow").querySelector("[data-auto-enhance]");
  if (autoTile) autoTile.onclick = applyAutoEnhance;
  $("presetRow").querySelectorAll("button[data-preset]").forEach(btn => btn.onclick = () => {
    editSettings = applyPatch(defaultSettings(), PRESETS[btn.dataset.preset]);
    syncEditor(); status("Preset applied: " + btn.dataset.preset);
    trackUsage("preset_applied", { preset: btn.dataset.preset });
  });
}
function buildRecommendations() {
  const recs = recommendations(editing);
  const applied = lastAutoPlan && lastAutoPlan.name === editing.name
    ? '<div class="auto-applied"><b>✨ Auto Enhance applied — ' + esc(lastAutoPlan.summary) +
      '</b><br><span class="small">Per-photo plan below; tweak any slider, or tap Done.</span></div>' : "";
  $("recommendations").innerHTML = applied +
    '<span class="grade">Grade ' + photoGrade(editing) + "</span> · Score " + editing.score +
    "/100 · Suggested preset: <b>" + bestPreset(editing) + "</b>" +
    ' <span class="rec-actions"><button type="button" class="rec-apply-all" data-rec-all="1">Apply all recommendations</button>' +
    '<button type="button" class="rec-auto" data-rec-auto="1">✨ Auto Enhance</button></span>' +
    "<ul>" + recs.map((r,i) => "<li>" + esc(r.text) +
      (r.patch ? '<button type="button" data-rec="' + i + '">Apply</button>' : "") + "</li>").join("") + "</ul>";
  const recAll = $("recommendations").querySelector("[data-rec-all]");
  if (recAll) recAll.onclick = () => { editSettings = recommendedSettings(editing); syncEditor();
    status("All recommendations applied to " + editing.name + ".");
    trackUsage("recommendation_applied", { count: recs.length }); };
  const recAuto = $("recommendations").querySelector("[data-rec-auto]");
  if (recAuto) recAuto.onclick = applyAutoEnhance;
  $("recommendations").querySelectorAll("button[data-rec]").forEach(btn => btn.onclick = () => {
    editSettings = applyPatch(editSettings, recs[Number(btn.dataset.rec)].patch); syncEditor();
    trackUsage("recommendation_applied", { count: 1 });
  });
}
function sliderHTML(key,label,min,max,step) {
  return '<label>' + label + ' <output id="out-' + key + '">' + editSettings[key] + "</output>" +
    '<input type="range" id="sl-' + key + '" min="' + min + '" max="' + max + '" step="' + step +
    '" value="' + editSettings[key] + '"></label>';
}
function buildSliders() {
  const sectionKeys = ["basic", "detail", "effects"];
  $("sliderGroups").innerHTML = SLIDER_GROUPS.map(([title, sliders], gi) =>
    '<details class="editor-section" data-section="' + sectionKeys[gi] + '"' + (gi === 0 ? " open" : "") +
    "><summary><span class=\"summary-title\">" + title +
    '<span class="summary-sub">' + (["Exposure · contrast · clarity · colour","Sharpening · noise reduction","Vignette · grain · straighten"][gi] || "") +
    '</span></span></summary><div class="section-body"><div class=sliders>' +
    sliders.map(s => sliderHTML(...s)).join("") + "</div></div></details>").join("") +
    '<details class="editor-section" data-section="hsl"><summary><span class="summary-title">HSL colour mixer<span class="summary-sub">Reds · oranges · yellows · greens · blues</span></span></summary>' +
    '<div class="section-body"><div class=sliders id="hslSliders"></div></div></details>';
  SLIDER_GROUPS.flatMap(g => g[1]).forEach(([key]) => {
    $("sl-" + key).oninput = e => { editSettings[key] = Number(e.target.value);
      $("out-" + key).textContent = e.target.value; drawEditor(); };
    $("sl-" + key).onchange = () => trackTool(key);
  });
}
function buildHslSliders() {
  $("hslSliders").innerHTML = HSL_BANDS.map(([band]) =>
    ["hue","sat","lum"].map(kind =>
      '<label style="text-transform:capitalize">' + band + " " + kind +
      ' <output id="out-hsl-' + band + "-" + kind + '">0</output>' +
      '<input type="range" id="sl-hsl-' + band + "-" + kind + '" min="-100" max="100" value="0"></label>').join("")
  ).join("");
  HSL_BANDS.forEach(([band]) => ["hue","sat","lum"].forEach(kind => {
    $("sl-hsl-" + band + "-" + kind).oninput = e => {
      editSettings.hsl[band][kind] = Number(e.target.value);
      $("out-hsl-" + band + "-" + kind).textContent = e.target.value; drawEditor();
    };
    $("sl-hsl-" + band + "-" + kind).onchange = () => trackTool("hsl_" + band + "_" + kind);
  }));
}
function syncEditor() {
  SLIDER_GROUPS.flatMap(g => g[1]).forEach(([key]) => {
    const el = $("sl-" + key); if (el) { el.value = editSettings[key]; $("out-" + key).textContent = editSettings[key]; }
  });
  HSL_BANDS.forEach(([band]) => ["hue","sat","lum"].forEach(kind => {
    const el = $("sl-hsl-" + band + "-" + kind);
    if (el) { el.value = editSettings.hsl[band][kind]; $("out-hsl-" + band + "-" + kind).textContent = editSettings.hsl[band][kind]; }
  }));
  $("cropSelect").value = editSettings.crop; $("splitSelect").value = editSettings.split;
  drawEditor(); drawCurve();
}
function drawEditor() {
  const before = renderEdited(editorBitmap, defaultSettings(), 1100);
  let after = renderEdited(editorBitmap, editSettings, 1100);
  if (window.applyProFeatures) after = applyProFeatures(after);
  for (const [id, src] of [["beforeCanvas", before], ["afterCanvas", after]]) {
    const c = $(id); c.width = src.width; c.height = src.height;
    c.getContext("2d").drawImage(src, 0, 0);
  }
  updateCompare();
}
function updateCompare() {
  $("afterWrap").style.clipPath = "inset(0 0 0 " + Number($("compareRange").value) + "%)";
}
on("compareRange", "oninput", updateCompare);
on("cropSelect", "onchange", e => { editSettings.crop = e.target.value; drawEditor(); trackTool("crop"); });
on("splitSelect", "onchange", e => { editSettings.split = e.target.value; drawEditor(); trackTool("split_toning"); });
on("thirdsToggle", "onchange", e => { $("thirds").style.display = e.target.checked ? "block" : "none"; });
document.querySelectorAll("button[data-curve]").forEach(btn => btn.onclick = () => {
  editSettings = applyPatch(editSettings, { curve: btn.dataset.curve }); drawEditor(); drawCurve();
  trackTool("tone_curve");
});
/* draggable tone-curve points */
function drawCurve() {
  const c = $("curveCanvas"), ctx = c.getContext("2d"), S = c.width;
  ctx.clearRect(0,0,S,S);
  ctx.strokeStyle = "#333";
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(S*i/4,0); ctx.lineTo(S*i/4,S); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,S*i/4); ctx.lineTo(S,S*i/4); ctx.stroke(); }
  const lut = curveLUT(editSettings.curvePoints);
  ctx.strokeStyle = "#8fc1ff"; ctx.lineWidth = 2; ctx.beginPath();
  for (let x = 0; x < 256; x++) { const px = x/255*S, py = S - lut[x]/255*S;
    x === 0 ? ctx.moveTo(px,py) : ctx.lineTo(px,py); }
  ctx.stroke(); ctx.lineWidth = 1;
  ctx.fillStyle = "#fff";
  editSettings.curvePoints.forEach(([x,y]) => { ctx.beginPath();
    ctx.arc(x/255*S, S - y/255*S, 6, 0, 7); ctx.fill(); });
}
let dragPoint = -1;
if ($("curveCanvas")) $("curveCanvas").addEventListener("pointerdown", e => {
  const r = e.target.getBoundingClientRect(), S = r.width;
  const mx = (e.clientX-r.left)/S*255, my = 255 - (e.clientY-r.top)/r.height*255;
  dragPoint = editSettings.curvePoints.findIndex(([x,y]) => Math.hypot(x-mx,y-my) < 22);
});
if ($("curveCanvas")) $("curveCanvas").addEventListener("pointermove", e => {
  if (dragPoint < 0) return;
  const r = e.target.getBoundingClientRect();
  const pts = editSettings.curvePoints;
  const minX = dragPoint === 0 ? 0 : pts[dragPoint-1][0] + 8;
  const maxX = dragPoint === pts.length-1 ? 255 : pts[dragPoint+1][0] - 8;
  pts[dragPoint][0] = Math.max(minX, Math.min(maxX, (e.clientX-r.left)/r.width*255));
  pts[dragPoint][1] = Math.max(0, Math.min(255, 255 - (e.clientY-r.top)/r.height*255));
  editSettings.curve = "custom"; drawCurve(); drawEditor();
});
window.addEventListener("pointerup", () => dragPoint = -1);

function applyAutoEnhance() {
  if (!editing) { status("Open a photo first, then tap Auto Enhance."); return; }
  const plan = autoEnhancePlan(editing);
  lastAutoPlan = { name: editing.name, summary: plan.summary };
  editSettings = plan.settings; syncEditor(); buildRecommendations();
  status("✨ Auto Enhance " + editing.name + ": " + plan.summary + " — tweak any slider, or tap Done.");
  trackUsage("auto_enhance", {});
}
on("autoBtn", "onclick", applyAutoEnhance);
on("autoEnhanceBtn", "onclick", applyAutoEnhance);
async function autoEnhanceFiles(chosen, label) {
  if (!chosen.length) { status(label === "all"
    ? "Choose a folder first, then Auto-enhance all."
    : "Tick at least one photo checkbox first."); return; }
  const where = destHandle ? "edits/ in " + destHandle.name : "a ZIP download (tessavue-auto-enhanced.zip)";
  if (!confirm("✨ Auto-enhance " + chosen.length + " " + label + " photo" +
      (chosen.length === 1 ? "" : "s") + "? Each photo is analysed on its own " +
      "(subject metering, lighting, white balance, colour, detail), saving copies to " + where +
      ". Originals are never overwritten.")) return;
  const btns = document.querySelectorAll(".auto-batch-btn");
  btns.forEach(b => b.disabled = true);
  const entries = []; let done = 0, failed = 0;
  for (const f of chosen) {
    status("✨ Auto-enhancing… " + (++done) + " / " + chosen.length + " — " + f.name);
    try {
      const photo = await analyze(f);
      const plan = autoEnhancePlan(photo);
      status("✨ Auto-enhancing " + done + " / " + chosen.length + " — " + f.name + ": " + plan.summary);
      const blob = await editedBlob(photo, plan.settings);
      if (destHandle) await writeToDest("edits", safeName(editedName(f.name)), blob);
      else entries.push({ path: "edits/" + safeName(editedName(f.name)), blob });
    } catch (e) { failed++; }
  }
  if (!destHandle && entries.length) downloadBlob(await makeZip(entries), "tessavue-auto-enhanced.zip");
  status("Done — " + (chosen.length - failed) + " auto-enhanced copies saved to " + where +
    (failed ? " · " + failed + " failed" : "") + ". Originals untouched.");
  trackUsage("batch_auto_enhance", { count: chosen.length - failed });
  updateFolderSelectionUI();
}
document.querySelectorAll("[data-auto-batch]").forEach(b => b.onclick = () =>
  autoEnhanceFiles(b.dataset.autoBatch === "all" ? folderFiles.slice(0, 200)
    : folderFiles.filter(f => folderChecked.has(f)), b.dataset.autoBatch));
on("applyRecsBtn", "onclick", () => { editSettings = recommendedSettings(editing); syncEditor(); trackUsage("recommendation_applied", { count: recommendations(editing).length }); });
on("editorResetBtn", "onclick", () => { editSettings = defaultSettings(); if (window.resetProEditor) resetProEditor(); syncEditor(); setDirty(false); });
on("closeEditorBtn", "onclick", () => { if (!confirmSwitch()) return; window.location.href = "sort.html"; });

function editedName(name) {
  const d = name.lastIndexOf(".");
  return (d > 0 ? name.slice(0, d) : name) + "_edited.jpg";
}
async function editedBlob(photo, settings) {
  const bitmap = await decodeImage(photo.previewBlob || photo.file);
  let canvas = renderEdited(bitmap, settings, 4000);
  bitmap.close && bitmap.close();
  let quality = 0.92;
  if ((photo === editing || (editing && photo.file === editing.file)) && window.applyProFeatures) {
    canvas = proExportCanvas(applyProFeatures(canvas));
    quality = proExportQuality();
  }
  return new Promise(r => canvas.toBlob(r, "image/jpeg", quality));
}
async function saveEdited(photo, settings) {
  const blob = await editedBlob(photo, settings);
  if (editing && photo.file === editing.file) setDirty(false);
  if (destHandle) await writeToDest("edits", safeName(editedName(photo.name)), blob);
  else downloadBlob(blob, editedName(photo.name));
}
on("saveEditBtn", "onclick", async () => {
  await saveEdited(editing, editSettings);
  status("Saved edited copy of " + editing.name + (destHandle ? " into edits/." : " (downloaded)."));
  trackUsage("export_edited", { count: 1 });
  openBigPreview(true);
});
on("batchBtn", "onclick", async () => {
  const good = photos.filter(p => p.category === "good");
  if (!good.length) { status("Scan first — Auto Enhance works on the good photos."); return; }
  const where = destHandle ? "enhanced/ in " + destHandle.name
    : "a ZIP download (tessavue-enhanced.zip, enhanced/ inside)";
  if (!confirm("✨ Auto Enhance " + good.length + " good photo" + (good.length === 1 ? "" : "s") +
      "? Each is analysed on its own (subject, lighting, white balance, colour, detail), " +
      "saving enhanced copies to " + where + ". Originals are never overwritten.")) return;
  const btn = $("batchBtn");
  const entries = []; let done = 0, failed = 0;
  await progressStart("Auto-enhancing good photos", good.length,
    destHandle ? "{done} enhanced copies already saved to enhanced/ in " + destHandle.name + " will stay there." : "");
  for (const p of good) {
    if (workCancelled) { btn.textContent = "✨ Auto Enhance good photos";
      progressCancelled(done, good.length, "Auto-enhance",
        destHandle && done ? done + " enhanced copies already saved to enhanced/ in " + destHandle.name + " stay there."
        : !destHandle ? "No ZIP was downloaded." : ""); return; }
    btn.textContent = "✨ Enhancing… " + (done + 1) + " / " + good.length;
    const plan = autoEnhancePlan(p);
    progressUpdate(done, good.length, "Enhancing", p.name + " · " + plan.summary); await yieldFrame();
    try {
      const blob = await editedBlob(p, plan.settings);
      if (destHandle) await writeToDest("enhanced", safeName(editedName(p.name)), blob);
      else entries.push({ path: "enhanced/" + safeName(editedName(p.name)), blob });
    } catch (e) { failed++; }
    progressUpdate(++done, good.length, "Enhancing", p.name); await yieldFrame();
  }
  if (!destHandle && entries.length) downloadBlob(await makeZip(entries), "tessavue-enhanced.zip");
  btn.textContent = "✨ Auto Enhance good photos";
  progressEnd("Auto-enhance complete", good.length,
    "Done — " + (good.length - failed) + " enhanced copies saved to " + where +
    (failed ? " · " + failed + " failed" : "") + ". Originals untouched.");
  trackUsage("batch_auto_enhance_good", { count: good.length - failed });
});


/* ---------- Sort -> Editor handoff via IndexedDB (blob stays on device) ---------- */
function psDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("photo-sorter", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("handoff");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function handoffToEditor(photo) {
  if (!photo) return;
  try {
    const db = await psDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction("handoff", "readwrite");
      tx.objectStore("handoff").put(
        { name: photo.name, blob: photo.previewBlob || photo.file,
          type: (photo.previewBlob || photo.file).type || "", savedAt: Date.now() },
        "selectedPhoto");
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
  } catch (e) { /* fall through: editor lets user open the photo directly */ }
  window.location.href = "editor.html";
}
async function loadHandoffPhoto() {
  const db = await psDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction("handoff", "readonly").objectStore("handoff").get("selectedPhoto");
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

/* ---------- sticky preview controls + choose-from-folder ---------- */
function setPreviewMode(mode) {
  const range = $("compareRange"); if (!range) return;
  range.value = mode === "before" ? 100 : mode === "after" ? 0 : 50;
  updateCompare();
  document.querySelectorAll("[data-preview-mode]").forEach(b =>
    b.classList.toggle("active", b.dataset.previewMode === mode));
}
function setPreviewZoom(zoom) {
  const panel = $("previewPanel"); if (!panel) return;
  panel.classList.toggle("zoom-100", zoom === "100");
  document.querySelectorAll("[data-preview-zoom]").forEach(b =>
    b.classList.toggle("active", b.dataset.previewZoom === zoom));
}
let folderThumbUrls = [];
let folderFiles = [];            // supported files currently in the strip
const folderChecked = new Set(); // Files ticked for batch apply
function updateFolderSelectionUI() {
  const n = folderChecked.size;
  if ($("folderSelectedCount")) $("folderSelectedCount").textContent =
    n + " selected for batch";
  const btn = $("applyToSelectedBtn");
  if (btn) btn.disabled = n === 0 || !editing;
  if ($("previewSaveSelectedBtn")) $("previewSaveSelectedBtn").disabled = n === 0 || !editing;
  if ($("previewSaveAllBtn")) $("previewSaveAllBtn").disabled = !folderFiles.length || !editing;
  if ($("previewSaveBtn")) $("previewSaveBtn").disabled = !editing;
  ["doneEditBtn","doneEditBtnTop","expandPreviewBtn"].forEach(id => { if ($(id)) $(id).disabled = !editing; });
  if ($("autoEnhanceBtn")) $("autoEnhanceBtn").disabled = !editing;
  document.querySelectorAll('[data-auto-batch="selected"]').forEach(b => b.disabled = n === 0);
  document.querySelectorAll('[data-auto-batch="all"]').forEach(b => b.disabled = !folderFiles.length);
  if ($("bigSaveSelectedBtn")) $("bigSaveSelectedBtn").disabled = n === 0 || !editing;
  if ($("bigSaveAllBtn")) $("bigSaveAllBtn").disabled = !folderFiles.length || !editing;
  if ($("bigSaveBtn")) $("bigSaveBtn").disabled = !editing;
  updatePhotoNav();
}
function renderFolderStrip(files, folderName) {
  const strip = $("folderStrip"), thumbs = $("folderThumbs");
  if (!strip || !thumbs) return;
  folderThumbUrls.forEach(u => URL.revokeObjectURL(u)); folderThumbUrls = [];
  folderChecked.clear();
  folderFiles = files.filter(f => classifyFile(f).attempt)
    .sort((a, b) => a.name.localeCompare(b.name));
  strip.hidden = false;
  $("folderStripTitle").textContent = folderName || "Folder photos";
  $("folderStripCount").textContent = folderFiles.length + " photo" + (folderFiles.length === 1 ? "" : "s") +
    (folderFiles.length > 200 ? " · showing first 200" : "");
  thumbs.innerHTML = "";
  if (!folderFiles.length) {
    thumbs.innerHTML = '<p class="small">No readable photos in that folder. ' + esc(breakdownText(breakdownOf(files))) + '.</p>';
    updateFolderSelectionUI(); return;
  }
  folderFiles.slice(0, 200).forEach(f => {
    const isRawFile = classifyFile(f).kind === "raw";
    const url = isRawFile ? "" : URL.createObjectURL(f);
    if (url) folderThumbUrls.push(url);
    const wrap = document.createElement("div"); wrap.className = "folder-thumb-wrap";
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "folder-thumb"; btn.title = "Edit " + f.name;
    btn.setAttribute("aria-label", "Edit " + f.name);
    const img = document.createElement("img"); img.alt = ""; img.loading = "lazy";
    if (url) img.src = url;
    else rawPreviewFor(f).then(pv => { // RAW: thumbnail from embedded preview
      if (pv) { const u = URL.createObjectURL(pv.blob); folderThumbUrls.push(u); img.src = u; }
      else img.alt = "RAW — no preview";
    });
    const cap = document.createElement("span");
    cap.textContent = f.name + (isRawFile ? " · RAW preview" : "");
    const badge = document.createElement("span"); badge.className = "editing-badge"; badge.textContent = "✓ Editing";
    btn.append(img, cap, badge);
    btn.onclick = async () => {
      if (editing && f !== editing.file && !confirmSwitch()) return;
      thumbs.querySelectorAll(".folder-thumb").forEach(b => b.classList.remove("selected"));
      btn.classList.add("selected");
      try { await openEditor(await analyze(f)); status("Editing " + f.name + " from folder.");
        updateFolderSelectionUI();
        $("previewPanel").scrollIntoView({ behavior: "smooth", block: "start" }); }
      catch (err) { status("Could not read that image."); }
    };
    const check = document.createElement("label"); check.className = "folder-check";
    check.title = "Select " + f.name + " for batch apply";
    const box = document.createElement("input"); box.type = "checkbox";
    box.setAttribute("aria-label", "Select " + f.name + " for batch apply");
    box.onchange = () => {
      if (box.checked) folderChecked.add(f); else folderChecked.delete(f);
      wrap.classList.toggle("checked", box.checked);
      updateFolderSelectionUI();
    };
    check.appendChild(box);
    wrap.append(btn, check);
    thumbs.appendChild(wrap);
  });
  updateFolderSelectionUI();
}
async function applyEditToSelected() {
  return applyEditToFiles(folderFiles.filter(f => folderChecked.has(f)), "selected");
}
async function applyEditToFiles(chosen, label) {
  if (!chosen.length) { status(label === "all"
    ? "Choose a folder first, then Save all."
    : "Tick at least one photo checkbox first."); return; }
  if (!editing || !editSettings) { status("Open and edit one photo first, then apply its edit to the selected photos."); return; }
  const where = destHandle ? "edits/ in " + destHandle.name : "a ZIP download (tessavue-edited.zip)";
  if (!confirm("Apply the current edit to " + chosen.length + " " + label + " photo" +
      (chosen.length === 1 ? "" : "s") + ", saving edited copies to " + where +
      "? Originals are never overwritten.")) return;
  const btn = $("previewSaveSelectedBtn") || $("applyToSelectedBtn");
  ["applyToSelectedBtn","previewSaveBtn","previewSaveSelectedBtn","previewSaveAllBtn"]
    .forEach(id => { if ($(id)) $(id).disabled = true; });
  const entries = []; let done = 0, failed = 0;
  for (const f of chosen) {
    btn.textContent = "Applying… " + (++done) + " / " + chosen.length;
    status("Applying edit… " + done + " / " + chosen.length + " — " + f.name);
    try {
      const blob = await editedBlob(await analyze(f), editSettings);
      if (destHandle) await writeToDest("edits", safeName(editedName(f.name)), blob);
      else entries.push({ path: "edits/" + safeName(editedName(f.name)), blob });
    } catch (e) { failed++; }
  }
  if (!destHandle && entries.length) downloadBlob(await makeZip(entries), "tessavue-edited.zip");
  if ($("previewSaveSelectedBtn")) $("previewSaveSelectedBtn").textContent = "Save selected";
  if ($("applyToSelectedBtn")) $("applyToSelectedBtn").textContent = "Apply edit to selected";
  status("Done — " + (chosen.length - failed) + " edited copies saved to " + where +
    (failed ? " · " + failed + " failed" : "") + ". Originals untouched.");
  trackUsage("batch_apply_selected", { count: chosen.length - failed });
  updateFolderSelectionUI();
}
if (document.body.dataset.page === "editor") {
  // Show every tool up front (locked until a photo opens) — no hidden features.
  editSettings = defaultSettings();
  buildPresets(); buildSliders(); buildHslSliders(); drawCurve();
  on("openPhotoBtn", "onclick", () => { if (!confirmSwitch()) return; $("photoFallback").click(); });
  document.querySelectorAll("[data-preview-mode]").forEach(b =>
    b.onclick = () => setPreviewMode(b.dataset.previewMode));
  document.querySelectorAll("[data-preview-zoom]").forEach(b =>
    b.onclick = () => setPreviewZoom(b.dataset.previewZoom));
  on("compareRange", "oninput", () => { updateCompare();
    document.querySelectorAll("[data-preview-mode]").forEach(b => b.classList.remove("active")); });
  on("chooseFolderBtn", "onclick", async () => {
    if (hasFS) {
      try {
        const handle = await showDirectoryPicker({ mode: "read" });
        renderFolderStrip(await collectFromHandle(handle, ""), handle.name);
        status("Folder chosen — tap a photo to edit it.");
      } catch (e) { if (e.name !== "AbortError") status("Could not open folder: " + e.message); }
    } else $("folderFallback").click();
  });
  on("folderSelectAll", "onclick", () => {
    folderFiles.slice(0, 200).forEach(f => folderChecked.add(f));
    document.querySelectorAll(".folder-thumb-wrap").forEach(w => {
      w.classList.add("checked"); const b = w.querySelector("input[type=checkbox]"); if (b) b.checked = true; });
    updateFolderSelectionUI();
  });
  on("folderSelectNone", "onclick", () => {
    folderChecked.clear();
    document.querySelectorAll(".folder-thumb-wrap").forEach(w => {
      w.classList.remove("checked"); const b = w.querySelector("input[type=checkbox]"); if (b) b.checked = false; });
    updateFolderSelectionUI();
  });
  on("applyToSelectedBtn", "onclick", applyEditToSelected);
  on("previewSaveBtn", "onclick", async () => {
    if (!editing) { status("Open a photo first."); return; }
    await saveEdited(editing, editSettings);
    status("Saved edited copy of " + editing.name + (destHandle ? " into edits/." : " (downloaded)."));
    trackUsage("export_edited", { count: 1 });
    openBigPreview(true);
  });
  on("previewSaveSelectedBtn", "onclick", applyEditToSelected);
  on("previewSaveAllBtn", "onclick", () => applyEditToFiles(folderFiles.slice(0, 200), "all"));
  on("folderFallback", "onchange", e => {
    const files = [...e.target.files].filter(f =>
      !OUTPUT_DIRS.some(d => (f.webkitRelativePath || "").split("/").includes(d)));
    const root = files.length && files[0].webkitRelativePath
      ? files[0].webkitRelativePath.split("/")[0] : "Folder photos";
    renderFolderStrip(files, root);
    status("Folder chosen — tap a photo to edit it.");
  });
  on("photoFallback", "onchange", async e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    try { await openEditor(await analyze(f)); status("Editing " + f.name); }
    catch (err) { status("Could not read that image."); }
  });
  (async () => {
    try {
      const saved = await loadHandoffPhoto();
      if (saved && saved.blob) {
        const file = new File([saved.blob], saved.name || "photo.jpg", { type: saved.type || saved.blob.type });
        await openEditor(await analyze(file));
        status("Editing " + file.name + " — handed off from Sort.");
        const section = new URLSearchParams(window.location.search).get("section");
        if (section && window.PhotoSorterUI) setTimeout(() => PhotoSorterUI.openEditorSection(section), 150);
        return;
      }
    } catch (e) { /* no handoff */ }
    status("Open a photo above, or click one on the Sort page.");
  })();
}


/* ---------- Big preview: hidden while editing; Done / after Save / Expand ---------- */
function syncBigCompare() {
  const wrap = $("bigAfterWrap"), range = $("bigCompareRange");
  if (wrap && range) wrap.style.clipPath = "inset(0 0 0 " + Number(range.value) + "%)";
}
function sizeBigPreview() {
  const stage = $("bigCompare"), before = $("bigBeforeCanvas"), after = $("bigAfterCanvas"), wrap = $("bigAfterWrap");
  if (!stage || !before || !before.width) return;
  const scale = Math.min(stage.clientWidth / before.width, stage.clientHeight / before.height);
  const w = Math.floor(before.width * scale), h = Math.floor(before.height * scale);
  [before, after].forEach(c => { c.style.width = w + "px"; c.style.height = h + "px"; });
  wrap.style.width = w + "px"; wrap.style.height = h + "px";
  wrap.style.left = ((stage.clientWidth - w) / 2) + "px";
  wrap.style.top = ((stage.clientHeight - h) / 2) + "px";
  wrap.style.right = "auto"; wrap.style.bottom = "auto";
}
function openBigPreview(saved) {
  if (!editing || !editorBitmap || !$("bigPreview")) return;
  const before = renderEdited(editorBitmap, defaultSettings(), 2400);
  let after = renderEdited(editorBitmap, editSettings, 2400);
  if (window.applyProFeatures) after = applyProFeatures(after);
  for (const [id, src] of [["bigBeforeCanvas", before], ["bigAfterCanvas", after]]) {
    const c = $(id); c.width = src.width; c.height = src.height;
    c.getContext("2d").drawImage(src, 0, 0);
  }
  $("bigPreviewName").textContent = editing.name;
  const banner = $("bigPreviewSaved");
  banner.hidden = !saved;
  banner.textContent = destHandle ? "✓ Saved to edits/" : "✓ Saved (downloaded)";
  $("bigCompareRange").value = 50; syncBigCompare();
  $("bigPreview").hidden = false;
  setFlowStep(saved ? 4 : 3); updatePhotoNav();
  document.body.classList.add("big-preview-open");
  updateFolderSelectionUI();
  requestAnimationFrame(sizeBigPreview);
  $("bigPreviewClose").focus();
  trackUsage("big_preview", { saved: saved ? 1 : 0 });
}
function closeBigPreview() {
  if (!$("bigPreview")) return;
  $("bigPreview").hidden = true;
  setFlowStep(editing ? 2 : 1);
  document.body.classList.remove("big-preview-open");
  if ($("doneEditBtn")) $("doneEditBtn").focus();
}
if (document.body.dataset.page === "editor" && $("bigPreview")) {
  on("doneEditBtn", "onclick", () => openBigPreview(false));
  on("doneEditBtnTop", "onclick", () => openBigPreview(false));
  on("expandPreviewBtn", "onclick", () => openBigPreview(false));
  on("bigPreviewClose", "onclick", closeBigPreview);
  on("bigCompareRange", "oninput", syncBigCompare);
  $("bigPreview").addEventListener("click", e => { if (e.target === $("bigPreview")) closeBigPreview(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && !$("bigPreview").hidden) closeBigPreview();
  });
  window.addEventListener("resize", () => { if (!$("bigPreview").hidden) sizeBigPreview(); });
  on("bigSaveBtn", "onclick", async () => {
    if (!editing) return;
    await saveEdited(editing, editSettings);
    status("Saved edited copy of " + editing.name + (destHandle ? " into edits/." : " (downloaded)."));
    trackUsage("export_edited", { count: 1 });
    openBigPreview(true);
  });
  on("bigSaveSelectedBtn", "onclick", async () => { await applyEditToSelected(); openBigPreview(($("status").textContent||"").startsWith("Done")); });
  on("bigSaveAllBtn", "onclick", async () => {
    await applyEditToFiles(folderFiles.slice(0, 200), "all"); openBigPreview(($("status").textContent||"").startsWith("Done")); });
}


/* ---------- Coherent flow: 1 Choose -> 2 Edit -> 3 Done big preview -> 4 Save ---------- */
let editorDirty = false;
function setDirty(v) {
  editorDirty = !!v;
  if ($("unsavedDot")) $("unsavedDot").hidden = !editorDirty;
}
function confirmSwitch() {
  if (!editorDirty || !editing) return true;
  return confirm("Unsaved edits to " + editing.name + ".\n\nSwitch photo anyway? " +
    "Your edits to this photo will be lost — Save first to keep them in edits/.");
}
function setFlowStep(step) {
  document.querySelectorAll("#flowSteps li").forEach(li => {
    const n = Number(li.dataset.step);
    li.classList.toggle("active", n === step);
    li.classList.toggle("done", n < step);
  });
}
function folderIndex() {
  return editing ? folderFiles.findIndex(f => f === editing.file) : -1;
}
function updatePhotoNav() {
  const i = folderIndex();
  const prev = i > 0, next = i >= 0 && i < folderFiles.length - 1;
  [["prevPhotoBtn", prev], ["bigPrevBtn", prev], ["nextPhotoBtn", next], ["bigNextBtn", next]]
    .forEach(([id, ok]) => { if ($(id)) $(id).disabled = !ok; });
  if ($("bigNextBtn")) $("bigNextBtn").textContent = next ? "Next photo ›" : "Last photo";
}
async function goToPhoto(delta) {
  const i = folderIndex(), f = folderFiles[i + delta];
  if (!f || !confirmSwitch()) return;
  try {
    await openEditor(await analyze(f));
    closeBigPreview(); setFlowStep(2);
    document.querySelectorAll(".folder-thumb").forEach(b =>
      b.classList.toggle("selected", b.title === "Edit " + f.name));
    status("Editing " + f.name + " (" + (i + delta + 1) + " of " + folderFiles.length + ").");
    $("previewPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (e) { status("Could not read that image."); }
}
if (document.body.dataset.page === "editor") {
  setFlowStep(1);
  const panel = $("editor");
  if (panel) {
    panel.addEventListener("input", e => { if (editing && e.target.id !== "compareRange") setDirty(true); });
    panel.addEventListener("change", () => { if (editing) setDirty(true); });
    panel.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b || !editing) return;
      if (["doneEditBtn","doneEditBtnTop","expandPreviewBtn","previewSaveBtn","previewSaveSelectedBtn",
           "previewSaveAllBtn","saveEditBtn","editorResetBtn","closeEditorBtn","prevPhotoBtn","nextPhotoBtn"]
          .includes(b.id)) return;
      if (b.dataset.previewMode || b.dataset.previewZoom) return;
      setDirty(true);
    });
    panel.addEventListener("pointerup", e => {
      if (editing && e.target.closest && e.target.closest("#compare")) setDirty(true);
    });
  }
  on("prevPhotoBtn", "onclick", () => goToPhoto(-1));
  on("nextPhotoBtn", "onclick", () => goToPhoto(1));
  on("bigPrevBtn", "onclick", () => goToPhoto(-1));
  on("bigNextBtn", "onclick", () => goToPhoto(1));
  window.addEventListener("beforeunload", e => {
    if (editorDirty) { e.preventDefault(); e.returnValue = ""; }
  });
  document.addEventListener("keydown", e => {
    if (!editing || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    if (e.key === "ArrowLeft") goToPhoto(-1);
    if (e.key === "ArrowRight") goToPhoto(1);
  });
}
