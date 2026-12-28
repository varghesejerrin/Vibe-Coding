"use strict";
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g,
  c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
let loaded = false;

PSAuth.onChange((user, role, configured) => {
  if (!configured) {
    $("localMode").style.display = "block";
    $("loginBox").style.display = "none"; $("dash").style.display = "none"; $("who").textContent = "Local mode (no login)";
    return;
  }
  $("localMode").style.display = "none";
  if (!user) {
    $("loginBox").style.display = "block"; $("dash").style.display = "none";
    $("denied").style.display = "none"; $("logoutBtn").style.display = "none";
    $("who").textContent = "Not logged in"; if($("authDot"))$("authDot").classList.remove("on"); if($("loginNavBtn"))$("loginNavBtn").style.display=""; return;
  }
  $("loginBox").style.display = "none"; $("logoutBtn").style.display = "";
  $("who").textContent = user.email; if($("authDot"))$("authDot").classList.add("on"); if($("loginNavBtn"))$("loginNavBtn").style.display="none"; if(role==="admin"&&!document.querySelector(".admin-badge")){const b=document.createElement("span");b.className="admin-badge";b.textContent="Admin";$("who").after(b);}
  if (role === "admin") {
    $("denied").style.display = "none"; $("dash").style.display = "block";
    if (!loaded) { loaded = true; loadDashboard(); }
  } else if (role) {
    $("denied").style.display = "block"; $("dash").style.display = "none";
  }
});
$("loginBtn").onclick = () =>
  PSAuth.signIn($("authEmail").value.trim(), $("authPassword").value)
    .catch(e => $("authMsg").textContent = e.message || String(e));
$("logoutBtn").onclick = () => { loaded = false; PSAuth.signOut(); };

function barChart(canvas, entries, color) {
  const ctx = canvas.getContext("2d"), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  if (!entries.length) {
    ctx.fillStyle = "#6e6e73"; ctx.font = "14px sans-serif";
    ctx.fillText("No data yet", 16, 30); return;
  }
  const max = Math.max(...entries.map(e => e[1]));
  const rowH = Math.min(34, (H - 20) / entries.length);
  ctx.font = "13px -apple-system, sans-serif";
  entries.forEach(([label, value], i) => {
    const y = 14 + i * rowH;
    ctx.fillStyle = "#1d1d1f"; ctx.fillText(label, 10, y + rowH / 2 + 4);
    const barX = 190, barW = Math.max(2, (W - barX - 60) * value / max);
    ctx.fillStyle = color;
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(barX, y + 3, barW, rowH - 8, 6); else ctx.rect(barX, y + 3, barW, rowH - 8); ctx.fill();
    ctx.fillStyle = "#6e6e73"; ctx.fillText(String(value), barX + barW + 8, y + rowH / 2 + 4);
  });
}
function rank(map, limit) {
  return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, limit || 12);
}

async function loadDashboard() {
  const db = PSAuth.db;
  $("loadNote").textContent = "Loading…";
  try {
    const [usersSnap, eventsSnap] = await Promise.all([
      db.collection("users").get(),
      db.collection("usage_events").orderBy("timestamp", "desc").limit(5000).get()
    ]);
    const users = usersSnap.docs.map(d => ({ uid: d.id, ...d.data() }));
    const events = eventsSnap.docs.map(d => {
      const e = d.data();
      e._date = e.timestamp && e.timestamp.toDate ? e.timestamp.toDate() : null;
      return e;
    });
    const now = Date.now(), day = 864e5;
    const since = ms => events.filter(e => e._date && now - e._date.getTime() <= ms);
    const logins = list => list.filter(e => e.type === "login" || e.type === "signup").length;
    const scans = events.filter(e => e.type === "scan");
    const photosSorted = events.filter(e => e.type === "sort" || e.type === "zip_download")
      .reduce((n, e) => n + ((e.metadata && e.metadata.total) || 0), 0);
    const photosScanned = scans.reduce((n, e) => n + ((e.metadata && e.metadata.total) || 0), 0);

    const stats = [
      [users.length, "total users"],
      [logins(since(day)), "logins today"],
      [logins(since(7 * day)), "logins 7 days"],
      [logins(since(30 * day)), "logins 30 days"],
      [scans.length, "scans"],
      [photosScanned, "photos scanned"],
      [photosSorted, "photos sorted"],
      [events.length, "events (latest 5000)"]
    ];
    $("stats").innerHTML = stats.map(([v, label]) =>
      '<div class="stat"><b>' + v + "</b><span>" + label + "</span></div>").join("");

    const feature = {}, tools = {}, presets = {};
    events.forEach(e => {
      feature[e.type] = (feature[e.type] || 0) + 1;
      if (e.type === "tool_used" && e.metadata && e.metadata.tool)
        tools[e.metadata.tool] = (tools[e.metadata.tool] || 0) + 1;
      if (e.type === "preset_applied" && e.metadata && e.metadata.preset)
        presets[e.metadata.preset] = (presets[e.metadata.preset] || 0) + 1;
    });
    barChart($("featureChart"), rank(feature), "#0071e3");
    barChart($("toolChart"), rank(tools), "#af52de");
    barChart($("presetChart"), rank(presets), "#30d158");

    // daily active users, 14 days
    const daily = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * day);
      const key = d.toISOString().slice(0, 10);
      const uids = new Set(events.filter(e => e._date &&
        e._date.toISOString().slice(0, 10) === key).map(e => e.uid));
      daily.push([key.slice(5), uids.size]);
    }
    barChart($("dailyChart"), daily, "#ff9f0a");

    // per-user summary
    const byUser = {};
    events.forEach(e => {
      const u = byUser[e.email || e.uid] ||
        (byUser[e.email || e.uid] = { events: 0, scans: 0, sorts: 0, edits: 0, last: null });
      u.events++;
      if (e.type === "scan") u.scans++;
      if (e.type === "sort" || e.type === "zip_download") u.sorts++;
      if (e.type === "edit_open") u.edits++;
      if (e._date && (!u.last || e._date > u.last)) u.last = e._date;
    });
    $("userTable").innerHTML = "<table><tr><th>User</th><th>Role</th><th>Events</th>" +
      "<th>Scans</th><th>Sorts</th><th>Edits opened</th><th>Last active</th></tr>" +
      users.map(u => {
        const a = byUser[u.email] || { events: 0, scans: 0, sorts: 0, edits: 0, last: null };
        return "<tr><td>" + esc(u.email) + "</td><td>" + esc(u.role || "user") + "</td><td>" +
          a.events + "</td><td>" + a.scans + "</td><td>" + a.sorts + "</td><td>" + a.edits +
          "</td><td>" + (a.last ? a.last.toLocaleString() : "—") + "</td></tr>";
      }).join("") + "</table>";

    $("recentTable").innerHTML = "<table><tr><th>When</th><th>User</th><th>Event</th><th>Details</th></tr>" +
      events.slice(0, 50).map(e => "<tr><td>" +
        (e._date ? e._date.toLocaleString() : "—") + "</td><td>" + esc(e.email) +
        "</td><td>" + esc(e.type) + "</td><td>" +
        esc(Object.entries(e.metadata || {}).map(([k, v]) => k + ": " + v).join(", ")) +
        "</td></tr>").join("") + "</table>";

    $("loadNote").textContent = "Loaded " + events.length + " events, " + users.length +
      " users. Refresh the page to reload.";
  } catch (e) {
    $("loadNote").textContent = "Could not load data: " + (e.message || e) +
      " — check firestore.rules has your admin email and is published.";
  }
}
