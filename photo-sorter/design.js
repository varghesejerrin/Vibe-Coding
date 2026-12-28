/* Tessavue design helpers: scroll reveal, User/Admin login tabs,
 * Apple-style nav dropdowns, and collapsible editor sections.
 * Tabs/dropdowns are UI only — admin access is verified after login in
 * main.js and enforced server-side by Firestore rules. */
(function () {
  "use strict";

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
    if (!editor.classList.contains("open") &&
        document.body.dataset.page !== "editor") {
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
    var aliases = { effects: ["effects", "finish"], healing: ["masks"],
      watermark: ["text"], recommendations: ["presets"] };
    var names = aliases[name] || [name];
    var first = null;
    names.forEach(function (n) {
      var d = editor.querySelector('.editor-section[data-section="' + n + '"]');
      if (d) {
        if (!d.open) animateSection(d, true);
        if (!first) first = d;
      }
    });
    if (name === "healing") {
      var healBtn = editor.querySelector('[data-pro-tool="heal"]');
      if (healBtn && editor.classList.contains("open") &&
          !editor.classList.contains("editor-locked")) healBtn.click();
    }
    document.querySelectorAll(".tool-palette-btn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-palette-section") === name);
    });
    if (first) {
      window.setTimeout(function () {
        first.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    }
  }
  window.PhotoSorterUI = { openEditorSection: openEditorSection };
  document.querySelectorAll(".tool-palette-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      openEditorSection(btn.getAttribute("data-palette-section"));
    });
  });
  if (document.body.dataset.page === "editor") {
    var qSection = new URLSearchParams(window.location.search).get("section");
    if (qSection) window.setTimeout(function () { openEditorSection(qSection); }, 120);
  }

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

  /* Burger menu (mobile) is a fixed full-height panel that scrolls
   * itself. Do NOT lock html/body overflow: on iOS Safari that froze
   * the whole page (menu included) when opened while scrolled.
   * nav-locked is only a state marker now; it must always be cleared
   * when the menu closes, by any path. */
  function syncNavLock() {
    var open = !!(navLinks && navLinks.classList.contains("mobile-open"));
    document.documentElement.classList.toggle("nav-locked", open);
    document.body.classList.toggle("nav-locked", open);
    if (open && navLinks) navLinks.scrollTop = 0;
  }
  function forceUnlock() {
    document.documentElement.classList.remove("nav-locked");
    document.body.classList.remove("nav-locked");
  }
  function closeDropdowns(except) {
    dropdowns.forEach(function (item) {
      if (item === except) return;
      item.classList.remove("open");
      var btn = item.querySelector(".nav-drop-btn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    });
    syncNavLock();
  }
  function closeMobileMenu() {
    if (navLinks) navLinks.classList.remove("mobile-open");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", "false");
    forceUnlock();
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
      syncNavLock();
    });
    navLinks.querySelectorAll(".nav-plain").forEach(function (link) {
      link.addEventListener("click", closeMobileMenu);
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 760) {
        closeDropdowns(null);
        closeMobileMenu();
      }
    });
    window.addEventListener("orientationchange", function () {
      closeDropdowns(null);
      closeMobileMenu();
    });
    window.addEventListener("pageshow", function () {
      closeDropdowns(null);
      closeMobileMenu();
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
