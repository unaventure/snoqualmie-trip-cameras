// The live 3D mountain. Real ground from public elevation tiles, real lifts and runs from OpenStreetMap,
// coloured by what the resort and the utility report right now. Loaded only when it's needed.
import * as T from "./assets/three/three.min.js";
import { polyline } from "./logic.js";

const TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"; // AWS open data, heights packed into PNG colours
const TALL = 1.55, RUN = { n: "#12a150", e: "#12a150", i: "#1677ff", d: "#0c1118", x: "#0c1118", u: "#8ea3b8" };
export const LIFT = { open: "#4ade80", hold: "#fbbf24", closed: "#ff6f66", idle: "#a9bacb" };
const ground = new Map();
const rad = Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;

/** Where the sun really is, so the shading matches the hour. */
export function sun(date, lat, lon) {
  const d = date / 864e5 + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * d) * rad, q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, e = 23.439 * rad, dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const h = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * rad - ra, alt = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(h));
  return { alt: alt / rad, az: (Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(lat * rad) - Math.sin(lat * rad) * Math.cos(h)) / rad + 360) % 360 };
}

/** A square of real ground around the lifts. Positions are kilometres east and south of its centre. */
async function loadGround(id, lifts, small) {
  if (ground.has(id)) return ground.get(id);
  const pts = lifts.flatMap((l) => [l.from, l.to]), la = pts.map((p) => p[0]), lo = pts.map((p) => p[1]);
  const lat = (Math.min(...la) + Math.max(...la)) / 2, lon = (Math.min(...lo) + Math.max(...lo)) / 2;
  const half = clamp(Math.max((Math.max(...la) - Math.min(...la)) * 55.3, (Math.max(...lo) - Math.min(...lo)) * 55.7 * Math.cos(lat * rad)) * 1.25 + 0.9, 1.9, 6.5);
  let z = small ? 12 : 13, span, km, cx, cy, x0, y0, x1, y1;
  for (; ; z--) {
    const n = 256 * 2 ** z; km = (40075.017 * Math.cos(lat * rad)) / n; span = half / km;
    cx = ((lon + 180) / 360) * n; cy = ((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2) * n;
    [x0, y0, x1, y1] = [cx - span - 2, cy - span - 2, cx + span + 2, cy + span + 2].map((v) => Math.floor(v / 256));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 9 || z <= 11) break;
  }
  const W = (x1 - x0 + 1) * 256, H = (y1 - y0 + 1) * 256, raw = new Float32Array(W * H), jobs = [];
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) jobs.push(new Promise((ok, no) => {
    const im = new Image(), t = setTimeout(() => no(new Error("The elevation map is slow")), 15000); im.crossOrigin = "anonymous";
    im.onerror = () => { clearTimeout(t); no(new Error("The elevation map didn’t load")); };
    im.onload = () => {
      clearTimeout(t); const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, 256, 256).data; for (let i = 0; i < 65536; i++) raw[((ty - y0) * 256 + (i >> 8)) * W + (tx - x0) * 256 + (i & 255)] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
      ok();
    };
    im.src = `${TILES}/${z}/${tx}/${ty}.png`;
  }));
  await Promise.all(jobs);
  const metres = (e, s) => { const x = clamp(e / km + cx - x0 * 256 - 0.5, 0, W - 1.001), y = clamp(s / km + cy - y0 * 256 - 0.5, 0, H - 1.001), i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * W + i; return mix(mix(raw[k], raw[k + 1], u), mix(raw[k + W], raw[k + W + 1], u), v); };
  let low = 1e9, high = -1e9; for (let a = -1; a <= 1; a += 0.05) for (let b = -1; b <= 1; b += 0.05) { const h = metres(a * half, b * half); low = Math.min(low, h); high = Math.max(high, h); }
  const n = 256 * 2 ** z, g = { id, lat, lon, half, low, high, metres, y: (e, s) => ((metres(e, s) - low) / 1000) * TALL,
    at: ([a, b]) => [(((b + 180) / 360) * n - cx) * km, (((1 - Math.asinh(Math.tan(a * rad)) / Math.PI) / 2) * n - cy) * km] };
  ground.set(id, g); return g;
}

/** Snow, forest, sun and real shadows, painted once into a picture that the ground wears. */
function shade(g, N, when) {
  const s = sun(when, g.lat, g.lon), night = s.alt < -4, az = night ? 215 : s.az, alt = night ? 34 : Math.max(s.alt, 13), warm = night ? 0 : clamp((22 - s.alt) / 22, 0, 1);
  const lx = Math.sin(az * rad) * Math.cos(alt * rad), ls = -Math.cos(az * rad) * Math.cos(alt * rad), ly = Math.sin(alt * rad), step = (2 * g.half) / (N - 1), hs = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hs[j * N + i] = g.y(-g.half + i * step, -g.half + j * step);
  const c = document.createElement("canvas"); c.width = c.height = N; const x = c.getContext("2d"), im = x.createImageData(N, N), d = im.data, top = Math.max(...[g.high]);
  const rnd = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
  const soft = (i, j, k) => { const a = i / k, b = j / k, p = Math.floor(a), q = Math.floor(b), u = a - p, v = b - q; return mix(mix(rnd(p, q), rnd(p + 1, q), u), mix(rnd(p, q + 1), rnd(p + 1, q + 1), u), v); };
  const timber = clamp(g.low + (g.high - g.low) * 0.72, 1350, 1850), sx = lx / Math.max(Math.abs(lx), Math.abs(ls)), sy = ls / Math.max(Math.abs(lx), Math.abs(ls)), rise = (ly / Math.hypot(lx, ls)) * Math.hypot(sx, sy) * step;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, h = hs[k], gx = (hs[j * N + Math.min(N - 1, i + 1)] - hs[j * N + Math.max(0, i - 1)]) / (2 * step), gy = (hs[Math.min(N - 1, j + 1) * N + i] - hs[Math.max(0, j - 1) * N + i]) / (2 * step), n = Math.hypot(gx, gy, 1);
    let light = clamp((-gx * lx - gy * ls + ly) / n, 0, 1), hide = 0;
    for (let t = 2, up = h + 0.004; t < 70; t += 1 + t * 0.07) { const a = i + sx * t, b = j + sy * t; if (a < 0 || b < 0 || a >= N || b >= N) break; const over = hs[(b | 0) * N + (a | 0)] - up - rise * t; if (over > 0) { hide = clamp(over / 0.03, hide, 1); if (hide >= 1) break; } }
    light *= 1 - hide * 0.8;
    const sky = 0.2 + 0.24 / n, lum = clamp(sky + light * 1.02, 0, 1.1), steep = 1 - 1 / n, m = (h / TALL) * 1000 + g.low;
    const patch = (soft(i, j, N / 26) - 0.5) * 2.1 + (soft(i, j, N / 80) - 0.5) * 1.3, tree = clamp((timber - m) / 420 + patch, 0, 1) * clamp(1 - (steep - 0.34) * 5, 0, 1) * 0.72, rock = clamp((steep - 0.3) * 4, 0, 0.5);
    let r = mix(58, 255, lum), G = mix(98, 253, lum), b = mix(158, 255, lum);
    r += warm * light * 6; G -= warm * light * 12; b -= warm * light * 40;
    const f = 0.42 + lum * 0.62, dot = 0.86 + rnd(i, j) * 0.28;
    r = mix(mix(r, 96 * f, rock), 48 * f * dot, tree); G = mix(mix(G, 106 * f, rock), 82 * f * dot, tree); b = mix(mix(b, 124 * f, rock), 98 * f * dot, tree);
    if (night) { r *= 0.42; G *= 0.52; b *= 0.72; }
    const edge = Math.hypot(i / (N - 1) - 0.5, j / (N - 1) - 0.5) * 2;
    d[k * 4] = r; d[k * 4 + 1] = G; d[k * 4 + 2] = b; d[k * 4 + 3] = 255 * clamp((1.0 - edge) / 0.17, 0, 1);
  }
  x.putImageData(im, 0, 0); return { canvas: c, night };
}

export function createPeak(canvas, labels, { calm = false, small = false } = {}) {
  const gl = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  gl.outputColorSpace = T.SRGBColorSpace;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, 0.1, 60), on = { lifts: true, runs: true, power: true };
  let g = null, base = null, art = null, tex = null, now = null, lines = null, chairs = null, moving = [], tags = [], az = 0, home = 0, el = 0.5, touched = 0, seen = true, raf = 0, last = 0, turn = 0, wide = false, dist = 10, job = 0, dirty = true;

  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    gl.setPixelRatio(Math.min(devicePixelRatio || 1, small ? 1.75 : 2)); gl.setSize(w, h, false);
    cam.aspect = w / h; wide = w > 860; cam.clearViewOffset();
    if (wide) cam.setViewOffset(w, h, -w * 0.19, -h * 0.02, w, h);
    dist = g ? (g.half * (wide ? 2.75 : 2.95)) / Math.min(1, cam.aspect * (wide ? 0.62 : 0.9)) : 10; cam.updateProjectionMatrix(); dirty = true;
  }
  const point = (p, up = 0) => { const [e, s] = g.at(p); return new T.Vector3(e, g.y(e, s) + up, s); };

  function paint() {
    const S = art.width, x = art.getContext("2d"), k = S / (2 * g.half), xy = (p) => { const [e, s] = g.at(p); return [(e + g.half) * k, (s + g.half) * k]; };
    x.globalCompositeOperation = "source-over"; x.clearRect(0, 0, S, S); x.imageSmoothingQuality = "high"; x.drawImage(base.canvas, 0, 0, S, S);
    x.globalCompositeOperation = "source-atop"; x.lineCap = x.lineJoin = "round"; // stays inside the soft edge
    const trace = (pts) => { x.beginPath(); pts.forEach((p, i) => { const [a, b] = xy(p); i ? x.lineTo(a, b) : x.moveTo(a, b); }); };
    if (on.runs) {
      x.lineWidth = 0.036 * k; x.strokeStyle = base.night ? "rgba(120,150,190,.5)" : "rgba(240,247,253,.72)"; now.runs.forEach(([, p]) => { trace(p); x.stroke(); }); // the cut through the trees
      now.runs.forEach(([lvl, p]) => { trace(p); if (RUN[lvl] === "#0c1118") { x.lineWidth = Math.max(4.4, 0.021 * k); x.strokeStyle = "rgba(255,255,255,.9)"; x.stroke(); } x.lineWidth = Math.max(2.6, 0.0125 * k); x.strokeStyle = RUN[lvl]; x.stroke(); });
    }
    if (on.power) for (const o of now.power) {
      if (o.poly) trace([...o.poly, o.poly[0]]); else { const [a, b] = xy([o.lat, o.lon]); x.beginPath(); x.arc(a, b, 0.3 * k, 0, 7); }
      x.fillStyle = "rgba(255,176,20,.34)"; x.fill(); x.lineWidth = Math.max(4, 0.03 * k); x.strokeStyle = "#ffc23d"; x.stroke();
    }
    tex.needsUpdate = true; dirty = true;
  }
  const drop = (o) => { if (!o) return; scene.remove(o); o.traverse?.((c) => { c.geometry?.dispose(); c.material?.dispose?.(); }); };
  function build() {
    const n = small ? 120 : 190, pos = new Float32Array((n + 1) ** 2 * 3), uv = new Float32Array((n + 1) ** 2 * 2), idx = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const k = j * (n + 1) + i, e = (i / n) * 2 * g.half - g.half, s = (j / n) * 2 * g.half - g.half; pos.set([e, g.y(e, s), s], k * 3); uv.set([i / n, 1 - j / n], k * 2); if (i < n && j < n) idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
    const geo = new T.BufferGeometry(); geo.setAttribute("position", new T.BufferAttribute(pos, 3)); geo.setAttribute("uv", new T.BufferAttribute(uv, 2)); geo.setIndex(idx);
    const land = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.02 })); land.name = "land"; scene.add(land);
  }
  function buildLifts() {
    drop(lines); drop(chairs); lines = new T.Object3D(); chairs = null; moving = []; tags = [];
    const posts = [], seats = [], thick = g.half * 0.005;
    for (const l of now.lifts) {
      const a = point(l.from, 0.014), b = point(l.to, 0.014), flat = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(flat / 0.11)), pts = [], tiny = l.type === "carpet" || l.type === "tow";
      for (let i = 0; i <= n; i++) { const t = i / n, e = mix(a.x, b.x, t), s = mix(a.z, b.z, t), gy = g.y(e, s); pts.push(new T.Vector3(e, Math.max(gy + (tiny ? 0.006 : 0.017), mix(a.y, b.y, t) * 0.35 + (gy + 0.02) * 0.65), s)); if (!tiny) posts.push([e, gy, s, pts[i].y - gy]); }
      const path = new T.CatmullRomCurve3(pts, false, "centripetal"), hex = LIFT[l.state];
      const m = new T.Mesh(new T.TubeGeometry(path, n * 3, tiny ? thick * 0.8 : thick, 6), new T.MeshBasicMaterial({ color: hex })); lines.add(m);
      if (l.state === "open" && !tiny) { const c = Math.max(2, Math.round(path.getLength() / 0.21)); for (let i = 0; i < c * 2; i++) seats.push({ path, t: i / (c * 2), len: path.getLength(), gondola: l.type === "gondola" }); }
      tags.push({ name: l.label || l.name, state: l.state, at: pts[Math.round(n * 0.62)].clone().add(new T.Vector3(0, 0.05, 0)), rank: (tiny ? 100 : 0) - path.getLength() * 10 - (l.state === "open" ? 20 : 0), kind: "lift" });
    }
    if (posts.length) { const p = new T.InstancedMesh(new T.BoxGeometry(thick * 0.9, 1, thick * 0.9), new T.MeshBasicMaterial({ color: base.night ? "#5b7088" : "#33475c" }), posts.length), o = new T.Object3D(); posts.forEach(([e, y, s, h], i) => { o.position.set(e, y + h / 2, s); o.scale.set(1, h, 1); o.updateMatrix(); p.setMatrixAt(i, o.matrix); }); lines.add(p); }
    if (seats.length) { chairs = new T.InstancedMesh(new T.BoxGeometry(thick * 2.1, thick * 2.3, thick * 2.1), new T.MeshBasicMaterial({ color: "#f4fff8" }), seats.length); chairs.frustumCulled = false; moving = seats; scene.add(chairs); }
    lines.visible = on.lifts; if (chairs) chairs.visible = on.lifts; scene.add(lines);
    now.places.forEach((p) => tags.push({ name: p.name, at: point([p.lat, p.lon], 0.05), rank: -8, kind: "place" }));
    for (const o of now.power) { const c = o.poly ? o.poly.reduce(([a, b], [la, lo]) => [a + la / o.poly.length, b + lo / o.poly.length], [0, 0]) : [o.lat, o.lon], [e, s] = g.at(c), r = g.half * 0.62; tags.push({ name: o.label, at: new T.Vector3(clamp(e, -r, r), g.y(clamp(e, -r, r), clamp(s, -r, r)) + 0.09, clamp(s, -r, r)), rank: -1000, kind: "power" }); }
    tags.sort((a, b) => a.rank - b.rank);
    labels.replaceChildren(...tags.map((t) => { const e = document.createElement("span"); e.className = `tag ${t.kind} ${t.state || ""}`; e.textContent = t.name || ""; t.el = e; e.hidden = true; return e; }));
    tags.forEach((t) => { t.w = 0; });
    if (chairs) seatAt(0); dirty = true;
  }
  const holder = new T.Object3D();
  function seatAt(dt) { moving.forEach((s, i) => { s.t = (s.t + (dt * (s.gondola ? 0.05 : 0.036)) / s.len) % 1; const back = s.t > 0.5, p = s.path.getPointAt(back ? 2 - s.t * 2 : s.t * 2); holder.position.copy(p); holder.position.y -= g.half * 0.0065; holder.updateMatrix(); chairs.setMatrixAt(i, holder.matrix); }); if (chairs) chairs.instanceMatrix.needsUpdate = true; }

  function place() {
    const w = canvas.clientWidth, h = canvas.clientHeight, used = [], max = wide ? 11 : 5, v = new T.Vector3(), left = wide ? w * 0.4 : 0; let shown = 0;
    for (const t of tags) {
      let ok = Boolean(t.name) && (t.kind === "power" ? on.power : t.kind === "lift" ? on.lifts : true) && shown < max;
      if (ok) {
        v.copy(t.at).project(cam); const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
        if (!t.w) { t.el.hidden = false; t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
        const X = t.kind === "power" ? clamp(x, left + t.w / 2 + 8, w - t.w / 2 - 8) : x, box = [X - t.w / 2 - 3, y - t.h - 3, X + t.w / 2 + 3, y + 3];
        ok = v.z < 1 && box[0] > left && box[2] < w && box[1] > 6 && box[3] < h - (wide ? 70 : 8) && !used.some((u) => box[0] < u[2] && box[2] > u[0] && box[1] < u[3] && box[3] > u[1]);
        if (ok && t.kind !== "power") for (let k = 0.04; k < 0.6; k += 0.03) { const e = mix(t.at.x, cam.position.x, k), s = mix(t.at.z, cam.position.z, k); if (Math.abs(e) < g.half && Math.abs(s) < g.half && g.y(e, s) > mix(t.at.y, cam.position.y, k)) { ok = false; break; } } // behind a ridge
        if (ok) { used.push(box); shown++; t.el.style.transform = `translate(${(X - t.w / 2).toFixed(1)}px,${(y - t.h).toFixed(1)}px)`; }
      }
      if (t.el.hidden === ok) t.el.hidden = !ok;
    }
  }
  function draw() {
    const mid = g.y(0, 0) * 0.5 + ((g.high - g.low) / 1000) * TALL * 0.16, a = az + turn;
    cam.position.set(Math.sin(a) * Math.cos(el) * dist, mid + Math.sin(el) * dist, Math.cos(a) * Math.cos(el) * dist); cam.lookAt(0, mid, 0); cam.updateMatrixWorld();
    gl.render(scene, cam); place(); dirty = false;
  }
  function tick(t) {
    raf = 0; if (!seen || document.hidden || !g) return;
    const dt = Math.min(0.1, (t - last) / 1000);
    if (!calm && t - last >= 30) { last = t; if (t - touched > 6000) { turn = mix(turn, 0.3 * Math.sin(t / 9000), 0.02); dirty = true; } if (chairs && on.lifts) { seatAt(dt); dirty = true; } }
    if (dirty) draw(); raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }); watch.observe(canvas);
  new ResizeObserver(() => { size(); wake(); }).observe(canvas); document.addEventListener("visibilitychange", wake);
  let drag = null;
  canvas.addEventListener("pointerdown", (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => { if (!drag) return; az -= (e.clientX - drag[0]) * 0.006; if (e.pointerType !== "touch") el = clamp(el + (e.clientY - drag[1]) * 0.004, 0.22, 1.25); drag = [e.clientX, e.clientY]; touched = performance.now(); dirty = true; wake(); });
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, () => { drag = null; });
  canvas.addEventListener("keydown", (e) => { const d = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key]; if (!d) return; e.preventDefault(); az += d[0]; el = clamp(el + d[1], 0.22, 1.25); touched = performance.now(); dirty = true; wake(); });

  /** now: { id, lifts: [{ name, label, type, from, to, state }], runs: [[level, encoded]], power: [{ label, lat, lon, poly }], places } */
  async function show(next) {
    const mine = ++job, ok = await loadGround(next.id, next.lifts, small); if (mine !== job) return false;
    const fresh = g !== ok; g = ok; now = { ...next, runs: next.runs.map(([l, p]) => [l, typeof p === "string" ? polyline(p) : p]) };
    if (fresh) {
      drop(scene.getObjectByName("land")); tex?.dispose(); base = shade(g, small ? 384 : 640, new Date());
      art = document.createElement("canvas"); art.width = art.height = small ? 1024 : 2048; tex = new T.CanvasTexture(art); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
      build(); let dx = 0, dz = 0; for (const l of now.lifts) { const [a, b] = g.at(l.from), [c, d] = g.at(l.to); dx += a - c; dz += b - d; } az = home = Math.atan2(dx, dz); el = 0.52; turn = 0; size(); // look up the slope the lifts climb
    }
    paint(); buildLifts(); draw(); wake(); return true;
  }
  return { show, layer: (k, v) => { on[k] = v; if (!g) return; if (k === "lifts") { lines.visible = v; if (chairs) chairs.visible = v; dirty = true; } else paint(); if (calm) draw(); wake(); }, get night() { return base?.night; } };
}
