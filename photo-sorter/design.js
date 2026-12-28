/* Photo Sorter design helpers: scroll reveal + User/Admin login tabs.
 * Tabs are UI only — admin access is verified after login in main.js and
 * enforced server-side by Firestore rules. */
(function () {
  "use strict";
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

  var userBtn = document.getElementById("userTabBtn");
  var adminBtn = document.getElementById("adminTabBtn");
  var userPanel = document.getElementById("userLoginPanel");
  var adminPanel = document.getElementById("adminLoginPanel");
  if (!userBtn || !adminBtn || !userPanel || !adminPanel) return;
  function showTab(admin) {
    userBtn.classList.toggle("active", !admin);
    adminBtn.classList.toggle("active", admin);
    userBtn.setAttribute("aria-selected", String(!admin));
    adminBtn.setAttribute("aria-selected", String(admin));
    userPanel.style.display = admin ? "none" : "";
    adminPanel.style.display = admin ? "" : "none";
    var msg = document.getElementById("authMsg");
    if (msg) msg.textContent = "";
  }
  userBtn.addEventListener("click", function () { showTab(false); });
  adminBtn.addEventListener("click", function () { showTab(true); });
  if (window.location.hash === "#admin") showTab(true);
})();
