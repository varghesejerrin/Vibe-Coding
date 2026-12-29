/* Tessavue design helpers: scroll reveal, User/Admin login tabs,
 * Apple-style nav dropdowns, and collapsible editor sections.
 * Tabs/dropdowns are UI only — admin access is verified after login in
 * main.js and enforced server-side by Firestore rules. */
(function () {
  "use strict";

  /* Release footer — bump on EVERY release/PR merge so Jerrin can
   * tell at a glance if he is on the latest build. Format:
   * Tessavue v<version>-<date> · PR<number> */
  var TESSAVUE_RELEASE = "© KJV Holding Company · Tessavue v1.0.0-2026-12-29 · PR33";
  window.TESSAVUE_RELEASE = TESSAVUE_RELEASE;
  document.querySelectorAll(".footer-inner").forEach(function (el) {
    /* Company footer on every page: replace the static brand span so
     * Home/Sort/Editor/About/Admin/login all read the same. */
    var brand = el.querySelector("span");
    if (brand) brand.textContent = "© KJV Holding Company";
    var s = document.createElement("span");
    s.className = "release-version";
    /* brand span already says the company; footer reads
     * "© KJV Holding Company ... Tessavue v... · PR33" */
    s.textContent = TESSAVUE_RELEASE.replace("© KJV Holding Company · ", "");
    s.style.opacity = ".65"; s.style.fontSize = ".85em"; s.style.whiteSpace = "nowrap";
    el.appendChild(s);
  });
  /* Always-visible badge too: footer is login-gated, and the point is
   * checking the build before/without logging in. */
  {
    var badge = document.createElement("div");
    badge.className = "release-version";
    badge.textContent = TESSAVUE_RELEASE;
    badge.style.cssText = "position:fixed;left:12px;bottom:10px;opacity:.6;font-size:12px;z-index:5";
    document.body.appendChild(badge);
  }

  /* ----- scroll reveal ----- */
  var revealEls = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("visible"); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("visible"); });
  }

  /* ----- collapsible editor sections (smooth height + chevron) ----- */
  function animateSection(details, open) {
    var body = details.querySelector(".section-body");
    if (!body || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      details.open = open;
      return;
    }
    if (details.dataset.animating) return;
    details.dataset.animating = "1";
    if (open) {
      details.open = true;
      body.style.height = "0px";
      requestAnimationFrame(function () {
        body.style.height = body.scrollHeight + "px";
      });
    } else {
      details.classList.add("closing");
      body.style.height = body.scrollHeight + "px";
      requestAnimationFrame(function () { body.style.height = "0px"; });
    }
    window.setTimeout(function () {
      if (!open) details.open = false;
      details.classList.remove("closing");
      body.style.height = "";
      delete details.dataset.animating;
    }, 380);
  }

  document.addEventListener("click", function (e) {
    var summary = e.target.closest ? e.target.closest(".editor-section > summary") : null;
    if (!summary) return;
    e.preventDefault();
    var details = summary.parentElement;
    animateSection(details, !details.open);
  });

  /* Open a named editor section; if the editor is not open yet, remember
   * the choice and apply it when a photo is opened. */
  var pendingSection = null;
  function openEditorSection(name) {
    var editor = document.getElementById("editor");
    if (!editor) { window.location.href = "editor.html?section=" + encodeURIComponent(name); return; }
    if (!editor.classList.contains("open")) {
      pendingSection = name;
      var status = document.getElementById("status");
      if (status) {
        status.textContent = "Scan a folder and click a photo to open the editor — " +
          "the " + name + " tools will be expanded for you.";
      }
      var ws = document.getElementById("workspace");
      if (ws) ws.scrollIntoView({ behavior: "smooth" });
      return;
    }
    var names = name === "effects" ? ["effects", "finish"] : [name];
    var first = null;
    names.forEach(function (n) {
      var d = editor.querySelector('.editor-section[data-section="' + n + '"]');
      if (d) {
        if (!d.open) animateSection(d, true);
        if (!first) first = d;
      }
    });
    if (first) {
      window.setTimeout(function () {
        first.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }
  window.PhotoSorterUI = { openEditorSection: openEditorSection };

  var editorEl = document.getElementById("editor");
  if (editorEl && "MutationObserver" in window) {
    new MutationObserver(function () {
      if (pendingSection && editorEl.classList.contains("open")) {
        var name = pendingSection;
        pendingSection = null;
        window.setTimeout(function () { openEditorSection(name); }, 80);
      }
    }).observe(editorEl, { attributes: true, attributeFilter: ["class"] });
  }

  /* ----- nav dropdowns (Features / Tools) ----- */
  var navLinks = document.getElementById("navLinks");
  var menuBtn = document.getElementById("navMenuBtn");
  var dropdowns = Array.prototype.slice.call(
    document.querySelectorAll(".has-dropdown"));

  function closeDropdowns(except) {
    dropdowns.forEach(function (item) {
      if (item === except) return;
      item.classList.remove("open");
      var btn = item.querySelector(".nav-drop-btn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
  }
  function closeMobileMenu() {
    if (navLinks) navLinks.classList.remove("mobile-open");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
  }

  dropdowns.forEach(function (item) {
    var btn = item.querySelector(".nav-drop-btn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var willOpen = !item.classList.contains("open");
      closeDropdowns(item);
      item.classList.toggle("open", willOpen);
      btn.setAttribute("aria-expanded", String(willOpen));
    });
    btn.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        closeDropdowns(item);
        item.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
        var first = item.querySelector(".dropdown a");
        if (first) first.focus();
      }
    });
    /* Apple-style: once one menu is open, hovering a sibling switches. */
    item.addEventListener("mouseenter", function () {
      if (window.matchMedia("(hover: hover) and (min-width: 761px)").matches &&
          dropdowns.some(function (d) { return d.classList.contains("open"); }) &&
          !item.classList.contains("open")) {
        closeDropdowns(item);
        item.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
      }
    });
    item.querySelectorAll(".dropdown a").forEach(function (link) {
      link.addEventListener("click", function (e) {
        closeDropdowns(null);
        closeMobileMenu();
        var section = link.getAttribute("data-editor-section");
        if (section && document.body.dataset.page === "editor") {
          e.preventDefault();
          openEditorSection(section);
        } /* otherwise follow href to editor.html?section=... */
      });
    });
  });

  document.addEventListener("click", function (e) {
    if (!e.target.closest || !e.target.closest(".has-dropdown")) closeDropdowns(null);
    if (navLinks && navLinks.classList.contains("mobile-open") &&
        e.target.closest && !e.target.closest(".nav")) {
      closeMobileMenu();
      closeDropdowns(null);
    }
  });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    var openItem = dropdowns.filter(function (d) {
      return d.classList.contains("open");
    })[0];
    closeDropdowns(null);
    closeMobileMenu();
    if (openItem) {
      var btn = openItem.querySelector(".nav-drop-btn");
      if (btn) btn.focus();
    }
  });

  if (menuBtn && navLinks) {
    menuBtn.addEventListener("click", function () {
      var willOpen = !navLinks.classList.contains("mobile-open");
      navLinks.classList.toggle("mobile-open", willOpen);
      menuBtn.setAttribute("aria-expanded", String(willOpen));
      if (!willOpen) closeDropdowns(null);
    });
    navLinks.querySelectorAll(".nav-plain").forEach(function (link) {
      link.addEventListener("click", closeMobileMenu);
    });
  }

  /* ----- User / Admin login tabs ----- */
  var userBtn = document.getElementById("userTabBtn");
  var adminBtn = document.getElementById("adminTabBtn");
  var userPanel = document.getElementById("userLoginPanel");
  var adminPanel = document.getElementById("adminLoginPanel");
  function showTab(admin) {
    if (!userBtn || !adminBtn || !userPanel || !adminPanel) return;
    userBtn.classList.toggle("active", !admin);
    adminBtn.classList.toggle("active", admin);
    userBtn.setAttribute("aria-selected", String(!admin));
    adminBtn.setAttribute("aria-selected", String(admin));
    userPanel.style.display = admin ? "none" : "";
    adminPanel.style.display = admin ? "" : "none";
    var msg = document.getElementById("authMsg");
    if (msg) msg.textContent = "";
  }
  if (userBtn) userBtn.addEventListener("click", function () { showTab(false); });
  if (adminBtn) adminBtn.addEventListener("click", function () { showTab(true); });
  if (window.location.hash === "#admin") showTab(true);

  /* ----- Log in nav button: always land on the login form -----
   * href is index.html#login on every page. On Home itself the browser
   * only changes the hash, so scroll + focus explicitly; arriving from
   * Sort/Editor/Admin with #login does the same. Never opens Sort or
   * a folder picker. */
  function goToLogin(e) {
    var box = document.getElementById("loginBox");
    /* Only intercept on Home (has the user login form). On Sort/Editor/
     * Admin, follow href to index.html#login. */
    if (!box || !document.getElementById("authEmail")) return;
    if (e) e.preventDefault();
    showTab(false);
    box.scrollIntoView({ behavior: "smooth", block: "center" });
    var email = document.getElementById("authEmail");
    if (email) window.setTimeout(function () { email.focus({ preventScroll: true }); }, 350);
    if (window.location.hash !== "#login") {
      history.replaceState(null, "", "#login");
    }
  }
  var loginNavBtn = document.getElementById("loginNavBtn");
  if (loginNavBtn) loginNavBtn.addEventListener("click", goToLogin);
  if (window.location.hash === "#login") {
    /* Wait a tick so auth state can show/hide the card first. */
    window.setTimeout(function () { goToLogin(null); }, 60);
  }
})();
