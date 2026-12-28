"use strict";
/* Photo Sorter pro editor extras — 100% local canvas, no uploads, no paid APIs.
   Layers, masks, healing, background blur, text/watermark, flip, lens
   vignette correction, export presets, undo/redo. Approximations are
   labelled in README. Loaded after main.js; uses its globals. */

function defaultPro() {
  return {
    flipH: false, flipV: false, lens: 0,
    layers: [], // {id,name,type:duplicate|blank|adjust,opacity,blend,visible,color,brightness,saturation}
    mask: { exposure: 0, clarity: 0, saturation: 0, invert: false,
            brushSize: 8, feather: 50, strokes: [],
            gradientOn: false, gradientAngle: 90, gradientPos: 50,
            radialOn: false, radialX: 50, radialY: 50, radialR: 35 },
    heal: { size: 6, strokes: [] },
    bgBlur: { amount: 0, mode: "radial", strokes: [] },
    text: { value: "", size: 6, color: "#ffffff", x: 50, y: 88, opacity: 100, bold: true },
    watermark: { value: "", position: "bottom-right", size: 3.5, opacity: 55, color: "#ffffff" },
    exportPreset: "original", quality: 92,
  };
}
let pro = defaultPro();
let proTool = "none"; // none|brush|erase|heal|bgblur|text
let layerSeq = 1;

function mkCanvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function cloneCanvas(src) { const c = mkCanvas(src.width, src.height); c.getContext("2d").drawImage(src, 0, 0); return c; }

/* ---------- undo / redo (settings + pro state snapshots) ---------- */
let historyStack = [], historyIdx = -1, historyTimer = null, restoringHistory = false;
function snapshotState() { return JSON.stringify({ s: editSettings, p: pro }); }
function scheduleHistory() {
  if (restoringHistory || !editSettings) return;
  clearTimeout(historyTimer);
  historyTimer = setTimeout(() => {
    const snap = snapshotState();
    if (historyStack[historyIdx] === snap) return;
    historyStack = historyStack.slice(0, historyIdx + 1);
    historyStack.push(snap);
    if (historyStack.length > 40) historyStack.shift();
    historyIdx = historyStack.length - 1;
    updateUndoButtons();
  }, 500);
}
function restoreHistory(idx) {
  if (idx < 0 || idx >= historyStack.length) return;
  historyIdx = idx; restoringHistory = true;
  const { s, p } = JSON.parse(historyStack[idx]);
  editSettings = s; pro = p;
  syncEditor(); syncProUI();
  restoringHistory = false; updateUndoButtons();
}
function updateUndoButtons() {
  if ($("undoBtn")) $("undoBtn").disabled = historyIdx <= 0;
  if ($("redoBtn")) $("redoBtn").disabled = historyIdx >= historyStack.length - 1;
}
window.resetProEditor = function () {
  pro = defaultPro(); proTool = "none";
  historyStack = []; historyIdx = -1;
  syncProUI(); scheduleHistory();
};

/* ---------- mask building ---------- */
function strokePath(ctx, strokes, w, h, erase) {
  const minDim = Math.min(w, h);
  for (const st of strokes) {
    if (!!st.erase !== !!erase) continue;
    ctx.save();
    ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
    ctx.strokeStyle = ctx.fillStyle = "#fff";
    ctx.lineCap = ctx.lineJoin = "round";
    const r = Math.max(1, st.size / 100 * minDim);
    ctx.lineWidth = r * 2;
    if (st.feather > 0) { ctx.shadowColor = "#fff"; ctx.shadowBlur = r * st.feather / 50; }
    ctx.beginPath();
    st.points.forEach(([x, y], i) => i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h));
    if (st.points.length === 1) ctx.lineTo(st.points[0][0] * w + 0.1, st.points[0][1] * h);
    ctx.stroke(); ctx.restore();
  }
}
function buildMask(w, h) {
  const m = pro.mask, c = mkCanvas(w, h), ctx = c.getContext("2d");
  if (m.gradientOn) {
    const a = m.gradientAngle * Math.PI / 180, cx = w / 2, cy = h / 2;
    const len = Math.hypot(w, h) / 2, off = (m.gradientPos - 50) / 50 * len * 0.6;
    const x0 = cx - Math.cos(a) * len + Math.cos(a) * off, y0 = cy - Math.sin(a) * len + Math.sin(a) * off;
    const x1 = cx + Math.cos(a) * len + Math.cos(a) * off, y1 = cy + Math.sin(a) * len + Math.sin(a) * off;
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,.55)");
    g.addColorStop(1, "rgba(255,255,255,1)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  if (m.radialOn) {
    const cx = m.radialX / 100 * w, cy = m.radialY / 100 * h;
    const r = Math.max(10, m.radialR / 100 * Math.min(w, h) * 1.4);
    const g = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }
  strokePath(ctx, m.strokes, w, h, false);
  strokePath(ctx, m.strokes, w, h, true);
  if (m.invert) {
    const inv = mkCanvas(w, h), ictx = inv.getContext("2d");
    ictx.fillStyle = "#fff"; ictx.fillRect(0, 0, w, h);
    ictx.globalCompositeOperation = "destination-out"; ictx.drawImage(c, 0, 0);
    return inv;
  }
  return c;
}
function compositeThroughMask(base, overlay, mask) {
  const tmp = cloneCanvas(overlay), tctx = tmp.getContext("2d");
  tctx.globalCompositeOperation = "destination-in"; tctx.drawImage(mask, 0, 0);
  base.getContext("2d").drawImage(tmp, 0, 0);
  return base;
}

/* ---------- main pro compositing ---------- */
window.applyProFeatures = function (srcCanvas) {
  let c = cloneCanvas(srcCanvas);
  const w = c.width, h = c.height, ctx = c.getContext("2d", { willReadFrequently: true });

  if (pro.flipH || pro.flipV) {
    const f = mkCanvas(w, h), fx = f.getContext("2d");
    fx.translate(pro.flipH ? w : 0, pro.flipV ? h : 0);
    fx.scale(pro.flipH ? -1 : 1, pro.flipV ? -1 : 1);
    fx.drawImage(c, 0, 0); c = f;
  }
  const cx2 = c.getContext("2d", { willReadFrequently: true });

  // lens vignette correction: brighten corners radially
  if (pro.lens > 0) {
    const img = cx2.getImageData(0, 0, w, h), d = img.data;
    const cx = w / 2, cy = h / 2, maxD = Math.hypot(cx, cy), amt = pro.lens / 100;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = Math.hypot(x - cx, y - cy) / maxD;
      const f = 1 + amt * 0.9 * Math.pow(Math.max(0, t - 0.3) / 0.7, 2);
      const i = (y * w + x) * 4; d[i] *= f; d[i + 1] *= f; d[i + 2] *= f;
    }
    cx2.putImageData(img, 0, 0);
  }

  // healing / clone spot: copy nearby patch over painted spots, feathered
  if (pro.heal.strokes.length) {
    const snap = cloneCanvas(c), minDim = Math.min(w, h);
    for (const st of pro.heal.strokes) {
      const r = Math.max(2, st.size / 100 * minDim);
      let last = null;
      for (const [nx, ny] of st.points) {
        const x = nx * w, y = ny * h;
        if (last && Math.hypot(x - last[0], y - last[1]) < r * 0.5) continue;
        last = [x, y];
        const sx = Math.max(r, Math.min(w - r, x + r * 2.4));
        const sy = Math.max(r, Math.min(h - r, y - r * 1.2));
        cx2.save();
        cx2.beginPath(); cx2.arc(x, y, r, 0, 7); cx2.clip();
        cx2.filter = "blur(" + Math.max(1, r / 6) + "px)";
        cx2.drawImage(snap, sx - r * 1.3, sy - r * 1.3, r * 2.6, r * 2.6, x - r * 1.3, y - r * 1.3, r * 2.6, r * 2.6);
        cx2.restore(); cx2.filter = "none";
      }
    }
  }

  // background blur: blurred copy through radial-inverse or brush mask
  if (pro.bgBlur.amount > 0) {
    const blurred = mkCanvas(w, h), bx = blurred.getContext("2d");
    bx.filter = "blur(" + Math.max(2, pro.bgBlur.amount / 4) + "px)";
    bx.drawImage(c, 0, 0); bx.filter = "none";
    let mask;
    if (pro.bgBlur.mode === "brush" && pro.bgBlur.strokes.length) {
      mask = mkCanvas(w, h);
      strokePath(mask.getContext("2d"),
        pro.bgBlur.strokes.map(s => ({ ...s, feather: 60 })), w, h, false);
    } else {
      mask = mkCanvas(w, h); const mx = mask.getContext("2d");
      mx.fillStyle = "#fff"; mx.fillRect(0, 0, w, h);
      mx.globalCompositeOperation = "destination-out";
      const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.42;
      const g = mx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r);
      g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      mx.fillStyle = g; mx.fillRect(0, 0, w, h);
    }
    compositeThroughMask(c, blurred, mask);
  }

  // local mask adjustment (brush / gradient / radial)
  const m = pro.mask;
  if ((m.exposure || m.clarity || m.saturation) &&
      (m.strokes.length || m.gradientOn || m.radialOn || m.invert)) {
    const adj = mkCanvas(w, h), ax = adj.getContext("2d");
    ax.filter = "brightness(" + (100 + m.exposure * 1.2) + "%) contrast(" +
      (100 + m.clarity * 0.5) + "%) saturate(" + (100 + m.saturation) + "%)";
    ax.drawImage(c, 0, 0); ax.filter = "none";
    compositeThroughMask(c, adj, buildMask(w, h));
  }

  // layers (bottom extra layer first; list order = bottom→top)
  const baseSnap = cloneCanvas(c);
  for (const layer of pro.layers) {
    if (!layer.visible || layer.opacity <= 0) continue;
    cx2.save();
    cx2.globalAlpha = layer.opacity / 100;
    cx2.globalCompositeOperation = layer.blend || "source-over";
    if (layer.type === "blank") { cx2.fillStyle = layer.color || "#0071e3"; cx2.fillRect(0, 0, w, h); }
    else {
      if (layer.type === "adjust")
        cx2.filter = "brightness(" + (layer.brightness || 100) + "%) saturate(" + (layer.saturation || 100) + "%)";
      cx2.drawImage(baseSnap, 0, 0); cx2.filter = "none";
    }
    cx2.restore();
  }

  // text overlay
  if (pro.text.value.trim()) {
    const t = pro.text;
    cx2.save();
    cx2.globalAlpha = t.opacity / 100;
    cx2.fillStyle = t.color; cx2.textAlign = "center"; cx2.textBaseline = "middle";
    cx2.font = (t.bold ? "700 " : "400 ") + Math.max(10, t.size / 100 * Math.min(w, h)) +
      "px -apple-system, 'Helvetica Neue', Arial, sans-serif";
    cx2.shadowColor = "rgba(0,0,0,.45)"; cx2.shadowBlur = Math.max(2, w / 300);
    cx2.fillText(t.value, t.x / 100 * w, t.y / 100 * h, w * 0.92);
    cx2.restore();
  }
  // watermark
  if (pro.watermark.value.trim()) {
    const wm = pro.watermark, pad = Math.min(w, h) * 0.035;
    cx2.save();
    cx2.globalAlpha = wm.opacity / 100;
    cx2.fillStyle = wm.color; cx2.textBaseline = "middle";
    cx2.font = "600 " + Math.max(9, wm.size / 100 * Math.min(w, h)) +
      "px -apple-system, 'Helvetica Neue', Arial, sans-serif";
    const pos = {
      "bottom-right": [w - pad, h - pad, "right"], "bottom-left": [pad, h - pad, "left"],
      "top-right": [w - pad, pad, "right"], "top-left": [pad, pad, "left"],
      "center": [w / 2, h / 2, "center"],
    }[wm.position] || [w - pad, h - pad, "right"];
    cx2.textAlign = pos[2];
    cx2.shadowColor = "rgba(0,0,0,.4)"; cx2.shadowBlur = Math.max(2, w / 400);
    cx2.fillText(wm.value, pos[0], pos[1], w * 0.8);
    cx2.restore();
  }
  scheduleHistory();
  return c;
};

/* ---------- export sizing ---------- */
window.proExportCanvas = function (canvas) {
  const preset = pro.exportPreset;
  if (preset === "original") return canvas;
  let [tw, th] = [canvas.width, canvas.height];
  if (preset === "2048" || preset === "1080") {
    const maxDim = Number(preset), s = Math.min(1, maxDim / Math.max(tw, th));
    tw = Math.round(tw * s); th = Math.round(th * s);
  } else if (preset === "ig-square" || preset === "ig-portrait") {
    const ratio = preset === "ig-square" ? 1 : 4 / 5;
    [tw, th] = cropDims(canvas.width, canvas.height, preset === "ig-square" ? "1:1" : "4:5");
    const s = Math.min(1, 1080 / tw); tw = Math.round(tw * s); th = Math.round(tw / ratio);
  }
  const out = mkCanvas(tw, th), ox = out.getContext("2d");
  // centre-crop source to target ratio, then scale
  const srcRatio = canvas.width / canvas.height, dstRatio = tw / th;
  let sw = canvas.width, sh = canvas.height;
  if (srcRatio > dstRatio) sw = Math.round(sh * dstRatio); else sh = Math.round(sw / dstRatio);
  ox.drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, tw, th);
  return out;
};
window.proExportQuality = () => Math.max(0.5, Math.min(1, pro.quality / 100));

/* ---------- UI ---------- */
function proChanged(toolName) { drawEditor(); if (toolName) trackTool(toolName); }
function bindRange(id, get, set, toolName) {
  const el = $(id); if (!el) return;
  el.oninput = e => { set(Number(e.target.value)); const o = $("out-" + id); if (o) o.textContent = e.target.value; drawEditor(); };
  el.onchange = () => { if (toolName) trackTool(toolName); };
}
function bindCheck(id, set, toolName) {
  const el = $(id); if (!el) return;
  el.onchange = e => { set(e.target.checked); proChanged(toolName); };
}
function bindText(id, set, toolName) {
  const el = $(id); if (!el) return;
  el.oninput = e => { set(e.target.value); drawEditor(); };
  el.onchange = () => { if (toolName) trackTool(toolName); };
}
function bindSelect(id, set, toolName) {
  const el = $(id); if (!el) return;
  el.onchange = e => { set(e.target.value); proChanged(toolName); };
}

function renderLayerList() {
  const box = $("layerList"); if (!box) return;
  if (!pro.layers.length) { box.innerHTML = '<p class="small">Base photo only. Add a layer above.</p>'; return; }
  box.innerHTML = pro.layers.map((l, i) =>
    '<div class="layer-row" data-i="' + i + '">' +
    '<label class="toggle-label"><input type="checkbox" data-act="visible"' + (l.visible ? " checked" : "") +
    '><span class="toggle" aria-hidden="true"></span></label>' +
    '<span class="layer-name">' + esc(l.name) + "</span>" +
    '<select data-act="blend" aria-label="Blend mode">' +
    [["source-over","Normal"],["multiply","Multiply"],["screen","Screen"],["overlay","Overlay"],["soft-light","Soft light"]]
      .map(([v, t]) => '<option value="' + v + '"' + (l.blend === v ? " selected" : "") + ">" + t + "</option>").join("") +
    "</select>" +
    '<input type="range" data-act="opacity" min="0" max="100" value="' + l.opacity + '" aria-label="Layer opacity">' +
    '<button type="button" data-act="up" title="Move up">↑</button>' +
    '<button type="button" data-act="down" title="Move down">↓</button>' +
    '<button type="button" data-act="delete" title="Delete layer">✕</button></div>'
  ).join("");
}
function addLayer(type) {
  const names = { duplicate: "Duplicate", blank: "Colour fill", adjust: "Adjustment" };
  pro.layers.push({ id: layerSeq++, name: names[type] + " " + layerSeq, type,
    opacity: type === "blank" ? 35 : 100, blend: "source-over", visible: true,
    color: "#0071e3", brightness: 115, saturation: 120 });
  renderLayerList(); proChanged("layer_" + type);
}

function syncProUI() {
  const set = (id, v) => { const el = $(id); if (el) el.value = v; const o = $("out-" + id); if (o) o.textContent = v; };
  const chk = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
  chk("flipH", pro.flipH); chk("flipV", pro.flipV); set("lensRange", pro.lens);
  set("maskExposure", pro.mask.exposure); set("maskClarity", pro.mask.clarity);
  set("maskSaturation", pro.mask.saturation); set("brushSize", pro.mask.brushSize);
  set("brushFeather", pro.mask.feather); chk("maskInvert", pro.mask.invert);
  chk("gradientOn", pro.mask.gradientOn); set("gradientAngle", pro.mask.gradientAngle);
  set("gradientPos", pro.mask.gradientPos); chk("radialOn", pro.mask.radialOn);
  set("radialX", pro.mask.radialX); set("radialY", pro.mask.radialY); set("radialR", pro.mask.radialR);
  set("healSize", pro.heal.size); set("bgBlurAmount", pro.bgBlur.amount);
  set("bgBlurMode", pro.bgBlur.mode);
  set("textValue", pro.text.value); set("textSize", pro.text.size);
  set("textColor", pro.text.color); set("textX", pro.text.x); set("textY", pro.text.y);
  set("textOpacity", pro.text.opacity); chk("textBold", pro.text.bold);
  set("wmValue", pro.watermark.value); set("wmPosition", pro.watermark.position);
  set("wmSize", pro.watermark.size); set("wmOpacity", pro.watermark.opacity);
  set("wmColor", pro.watermark.color);
  set("exportPreset", pro.exportPreset); set("exportQuality", pro.quality);
  document.querySelectorAll("button[data-pro-tool]").forEach(b =>
    b.classList.toggle("active-tool", b.dataset.proTool === proTool));
  const cmp = $("compare"); if (cmp) cmp.classList.toggle("painting", proTool !== "none");
  renderLayerList(); updateUndoButtons();
}

function initProEditor() {
  if (!$("editor")) return;
  bindCheck("flipH", v => pro.flipH = v, "flip_horizontal");
  bindCheck("flipV", v => pro.flipV = v, "flip_vertical");
  bindRange("lensRange", null, v => pro.lens = v, "lens_correction");
  bindRange("maskExposure", null, v => pro.mask.exposure = v, "mask_exposure");
  bindRange("maskClarity", null, v => pro.mask.clarity = v, "mask_clarity");
  bindRange("maskSaturation", null, v => pro.mask.saturation = v, "mask_saturation");
  bindRange("brushSize", null, v => pro.mask.brushSize = v);
  bindRange("brushFeather", null, v => pro.mask.feather = v);
  bindCheck("maskInvert", v => pro.mask.invert = v, "mask_invert");
  bindCheck("gradientOn", v => pro.mask.gradientOn = v, "gradient_mask");
  bindRange("gradientAngle", null, v => pro.mask.gradientAngle = v, "gradient_mask");
  bindRange("gradientPos", null, v => pro.mask.gradientPos = v, "gradient_mask");
  bindCheck("radialOn", v => pro.mask.radialOn = v, "radial_mask");
  bindRange("radialX", null, v => pro.mask.radialX = v, "radial_mask");
  bindRange("radialY", null, v => pro.mask.radialY = v, "radial_mask");
  bindRange("radialR", null, v => pro.mask.radialR = v, "radial_mask");
  bindRange("healSize", null, v => pro.heal.size = v);
  bindRange("bgBlurAmount", null, v => pro.bgBlur.amount = v, "background_blur");
  bindSelect("bgBlurMode", v => pro.bgBlur.mode = v, "background_blur");
  bindText("textValue", v => pro.text.value = v, "text_overlay");
  bindRange("textSize", null, v => pro.text.size = v, "text_overlay");
  bindText("textColor", v => pro.text.color = v, "text_overlay");
  bindRange("textX", null, v => pro.text.x = v);
  bindRange("textY", null, v => pro.text.y = v);
  bindRange("textOpacity", null, v => pro.text.opacity = v);
  bindCheck("textBold", v => pro.text.bold = v, "text_overlay");
  bindText("wmValue", v => pro.watermark.value = v, "watermark");
  bindSelect("wmPosition", v => pro.watermark.position = v, "watermark");
  bindRange("wmSize", null, v => pro.watermark.size = v, "watermark");
  bindRange("wmOpacity", null, v => pro.watermark.opacity = v, "watermark");
  bindText("wmColor", v => pro.watermark.color = v, "watermark");
  bindSelect("exportPreset", v => pro.exportPreset = v, "export_preset");
  bindRange("exportQuality", null, v => pro.quality = v, "export_quality");

  on("addDuplicateLayerBtn", "onclick", () => addLayer("duplicate"));
  on("addBlankLayerBtn", "onclick", () => addLayer("blank"));
  on("addAdjustLayerBtn", "onclick", () => addLayer("adjust"));
  on("flattenLayersBtn", "onclick", () => {
    // Export already flattens every layer into the saved JPG. Keeping the
    // stack editable is safer than baking/destroying it in the editor.
    status(pro.layers.length
      ? "Layers flatten automatically into the exported JPG — stack kept editable here."
      : "No layers yet — export is already a single flattened JPG.");
    trackTool("layer_flatten");
  });
  const ll = $("layerList");
  if (ll) {
    ll.addEventListener("input", e => {
      const row = e.target.closest(".layer-row"); if (!row) return;
      const layer = pro.layers[Number(row.dataset.i)]; if (!layer) return;
      if (e.target.dataset.act === "opacity") { layer.opacity = Number(e.target.value); drawEditor(); }
    });
    ll.addEventListener("change", e => {
      const row = e.target.closest(".layer-row"); if (!row) return;
      const layer = pro.layers[Number(row.dataset.i)]; if (!layer) return;
      if (e.target.dataset.act === "blend") { layer.blend = e.target.value; proChanged("layer_blend"); }
      if (e.target.dataset.act === "visible") { layer.visible = e.target.checked; proChanged("layer_visibility"); }
      if (e.target.dataset.act === "opacity") trackTool("layer_opacity");
    });
    ll.addEventListener("click", e => {
      const btn = e.target.closest("button[data-act]"); if (!btn) return;
      const i = Number(btn.closest(".layer-row").dataset.i);
      const act = btn.dataset.act;
      if (act === "delete") pro.layers.splice(i, 1);
      if (act === "up" && i < pro.layers.length - 1) [pro.layers[i], pro.layers[i + 1]] = [pro.layers[i + 1], pro.layers[i]];
      if (act === "down" && i > 0) [pro.layers[i], pro.layers[i - 1]] = [pro.layers[i - 1], pro.layers[i]];
      renderLayerList(); proChanged("layer_" + act);
    });
  }
  on("clearMaskBtn", "onclick", () => { pro.mask.strokes = []; proChanged("mask_clear"); });
  on("clearHealBtn", "onclick", () => { pro.heal.strokes = []; proChanged("heal_clear"); });
  on("clearBgBlurBtn", "onclick", () => { pro.bgBlur.strokes = []; proChanged("background_blur_clear"); });
  on("undoBtn", "onclick", () => restoreHistory(historyIdx - 1));
  on("redoBtn", "onclick", () => restoreHistory(historyIdx + 1));
  document.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const tag = (document.activeElement || {}).tagName;
    if (tag === "INPUT" && document.activeElement.type === "text") return;
    if (e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); restoreHistory(historyIdx - 1); }
    if (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey)) {
      e.preventDefault(); restoreHistory(historyIdx + 1);
    }
  });

  document.querySelectorAll("button[data-pro-tool]").forEach(btn => btn.onclick = () => {
    proTool = proTool === btn.dataset.proTool ? "none" : btn.dataset.proTool;
    syncProUI();
    status(proTool === "none" ? "Paint tool off — before/after slider active."
      : "Paint on the photo: " + btn.textContent.trim());
    if (proTool !== "none") trackTool("paint_" + proTool);
  });

  // painting on the compare area
  const cmp = $("compare");
  let painting = null, lastDraw = 0;
  const posOf = e => {
    const r = $("afterCanvas").getBoundingClientRect();
    return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
            Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
  };
  cmp.addEventListener("pointerdown", e => {
    if (proTool === "none" || e.target.id === "compareRange") return;
    e.preventDefault(); cmp.setPointerCapture(e.pointerId);
    const p = posOf(e);
    if (proTool === "text") { pro.text.x = Math.round(p[0] * 100); pro.text.y = Math.round(p[1] * 100); syncProUI(); drawEditor(); painting = "text"; return; }
    if (proTool === "brush" || proTool === "erase") {
      painting = { size: pro.mask.brushSize, feather: pro.mask.feather, erase: proTool === "erase", points: [p] };
      pro.mask.strokes.push(painting);
    } else if (proTool === "heal") {
      painting = { size: pro.heal.size, points: [p] }; pro.heal.strokes.push(painting);
    } else if (proTool === "bgblur") {
      painting = { size: pro.mask.brushSize, points: [p] }; pro.bgBlur.strokes.push(painting);
      if (!pro.bgBlur.amount) { pro.bgBlur.amount = 24; syncProUI(); }
      pro.bgBlur.mode = "brush"; syncProUI();
    }
    drawEditor();
  });
  cmp.addEventListener("pointermove", e => {
    if (!painting) return;
    const p = posOf(e);
    if (painting === "text") { pro.text.x = Math.round(p[0] * 100); pro.text.y = Math.round(p[1] * 100); }
    else painting.points.push(p);
    const now = Date.now();
    if (now - lastDraw > 140) { lastDraw = now; drawEditor(); }
  });
  const endPaint = () => { if (painting) { painting = null; drawEditor(); scheduleHistory(); } };
  cmp.addEventListener("pointerup", endPaint);
  cmp.addEventListener("pointercancel", endPaint);
  syncProUI();
}
if (document.body.dataset.page === "editor") initProEditor();
