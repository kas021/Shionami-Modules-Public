/* Shionami art & motion engine (plain Canvas 2D, zero dependencies, CSP-safe).
 *
 * Exposes window.Shio:
 *   ART          Brand & opening-scene palette tokens (mirrors app/src/theme/openingArt.ts)
 *   math         seg, lerp, clamp01, ss, easeOutCubic, easeOutBack, easeInOutSine, brushEase, window4, seeded
 *   quality      Auto/manual quality tier manager: 'full' | 'light' | 'off' (app's Full / Fast / Ultra fast)
 *   loop         Single shared requestAnimationFrame scheduler with IntersectionObserver & tab-visibility pausing
 *   mark         makeMarkKit, drawMark, drawSpray (exact port of app/src/components/intro/markArt.ts & markKit.ts)
 *   koi          makeTrack, swimSpine, drawKoi, makeLiveKoi, stepLiveKoi, looks (exact port of koi.ts)
 *   petal        drawPetal (notched sakura petal from PondScene.ts)
 *   scenes       All 6 opening animations: waveS, tide, twinKoi, koiPond, kingyo, inkBloom
 *   site         Client-side hydration helper when opened on a plain static server (leaves Fastify output untouched)
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var DEG = Math.PI / 180;

  var ART = {
    canvas: '#050918',
    deepSea: '#0B1026',
    tideBlue: '#2B47A8',
    wave: '#5AA2E6',
    foam: '#F4EFE2',
    foamBright: '#F6F1E6',
    foamShade: '#D8CFBE',
    seal: '#E2452F',
    sealDeep: '#E5402A',
    seaTop: '#1B4799',
    seaBottom: '#050F2C',
    seaNightShade: 'rgba(3, 10, 31, 0.34)',
    seaNightClear: 'rgba(3, 10, 31, 0)',
    waveFar: '#6E9CD8',
    waveMid: '#3A6CBF',
    waveNear: '#24529F',
    current: '#5FA8E8',
    pondTop: '#0B4A5A',
    pondBottom: '#031820',
    pondLight: '#8FE3E0',
    pondShadow: 'rgba(0, 8, 12, 0.44)',
    koiWhite: '#FFF7EE',
    koiRed: '#F0441E',
    koiRedDeep: '#C22F14',
    koiGold: '#F5B935',
    koiBlack: '#16151A',
    koiFinWhite: '#FFFFFF',
    koiFinGold: '#FFE3A3',
    koiEye: '#14161C',
    kingyo: '#FF5A1F',
    kingyoDeep: '#C93A10',
    kingyoBelly: '#FFF3E6',
    kingyoFin: '#FF8A4C',
    kingyoSilk: '#FFD2B8',
    kingyoEyeRing: '#FFD9B8',
    petalPale: '#FBE3EA',
    petalMid: '#F3BFCE',
    petalDeep: '#E7A1B6',
  };

  // --------------------------------------------------------------------------- maths
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function seg(t, a, b) { return clamp01((t - a) / (b - a)); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function ss(t, a, b) { var u = seg(t, a, b); return u * u * (3 - 2 * u); }
  function easeOutCubic(x) { var u = 1 - clamp01(x); return 1 - u * u * u; }
  function easeInOutSine(x) { return 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x)); }
  function easeOutBack(x) {
    var u = clamp01(x) - 1, c1 = 1.4, c3 = c1 + 1;
    return 1 + c3 * u * u * u + c1 * u * u;
  }
  function brushEase(x) {
    var u = clamp01(x);
    return 0.3 * u + 0.7 * (0.5 - 0.5 * Math.cos(Math.PI * u));
  }
  function window4(t, a, b, c, d) { return seg(t, a, b) * (1 - seg(t, c, d)); }
  function seeded(seed) {
    var s = seed | 0 || 1;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  // --------------------------------------------------------------------------- quality tiers
  var TIER_KEY = 'shionami.qualityTier';
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var listeners = [];
  var manualTier = null;
  try {
    var saved = sessionStorage.getItem(TIER_KEY);
    if (saved === 'full' || saved === 'light' || saved === 'off') manualTier = saved;
  } catch (e) { /* ignore */ }

  function detectTier() {
    if (mqReduce && mqReduce.matches) return 'off';
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if (conn && conn.saveData) return 'light';
    var cores = navigator.hardwareConcurrency || 6;
    var mem = navigator.deviceMemory || 8;
    var small = window.innerWidth <= 480;
    if (cores <= 2 || mem <= 2) return 'light';
    if (cores <= 4 || mem <= 4 || (small && cores <= 6)) return 'light';
    return 'full';
  }

  function getTier() {
    if (mqReduce && mqReduce.matches && manualTier !== 'full' && manualTier !== 'light') return 'off';
    return manualTier || detectTier();
  }

  function getMode() { return manualTier || 'auto'; }

  function getDpr() {
    var raw = window.devicePixelRatio || 1;
    return getTier() === 'light' ? Math.min(1.5, raw) : Math.min(2, raw);
  }

  function syncTierAttr() {
    var t = getTier();
    document.documentElement.setAttribute('data-quality', t);
    document.documentElement.classList.toggle('is-motion-off', t === 'off');
  }

  function setTier(mode) {
    manualTier = (mode === 'full' || mode === 'light' || mode === 'off') ? mode : null;
    try {
      if (manualTier) sessionStorage.setItem(TIER_KEY, manualTier);
      else sessionStorage.removeItem(TIER_KEY);
    } catch (e) { /* ignore */ }
    syncTierAttr();
    var t = getTier();
    for (var i = 0; i < listeners.length; i++) listeners[i](t, getMode());
    loopSync();
  }

  function onTierChange(fn) { listeners.push(fn); }

  if (mqReduce) {
    var onMq = function () {
      syncTierAttr();
      var t = getTier();
      for (var i = 0; i < listeners.length; i++) listeners[i](t, getMode());
      loopSync();
    };
    if (mqReduce.addEventListener) mqReduce.addEventListener('change', onMq);
    else if (mqReduce.addListener) mqReduce.addListener(onMq);
  }
  syncTierAttr();

  // --------------------------------------------------------------------------- shared rAF loop
  var tasks = [];
  var rafId = 0;
  var lastTime = 0;
  var io = null;

  function ensureIO() {
    if (io || !('IntersectionObserver' in window)) return io;
    io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        for (var j = 0; j < tasks.length; j++) {
          if (tasks[j].el === e.target) {
            tasks[j].visible = e.isIntersecting;
          }
        }
      }
      loopSync();
    }, { rootMargin: '140px 0px 140px 0px' });
    return io;
  }

  function anyActive() {
    if (document.hidden) return false;
    var off = getTier() === 'off';
    for (var i = 0; i < tasks.length; i++) {
      var tk = tasks[i];
      if (!tk.paused && tk.visible && (!off || tk.allowWhenOff)) return true;
    }
    return false;
  }

  function frame(now) {
    rafId = 0;
    var dt = lastTime ? Math.min(0.05, Math.max(0, (now - lastTime) / 1000)) : 0.016;
    lastTime = now;
    var off = getTier() === 'off';
    var keep = false;
    for (var i = 0; i < tasks.length; i++) {
      var tk = tasks[i];
      if (tk.paused || !tk.visible) continue;
      if (off && !tk.allowWhenOff) continue;
      tk.tick(dt, now);
      if (!tk.paused && tk.visible) keep = true;
    }
    if (keep && !document.hidden) {
      rafId = requestAnimationFrame(frame);
    } else {
      lastTime = 0;
    }
  }

  function loopSync() {
    var run = anyActive();
    if (run && !rafId) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    } else if (!run && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastTime = 0;
    }
  }

  document.addEventListener('visibilitychange', loopSync);

  function addTask(opts) {
    var tk = {
      el: opts.el || null,
      tick: opts.tick,
      paused: !!opts.paused,
      visible: opts.el ? !('IntersectionObserver' in window) : true,
      allowWhenOff: !!opts.allowWhenOff,
    };
    tasks.push(tk);
    if (tk.el) {
      var obs = ensureIO();
      if (obs) obs.observe(tk.el);
      var r = tk.el.getBoundingClientRect();
      if (r.bottom >= -140 && r.top <= window.innerHeight + 140) tk.visible = true;
    }
    loopSync();
    return {
      pause: function () { tk.paused = true; loopSync(); },
      resume: function () { tk.paused = false; loopSync(); },
      isVisible: function () { return tk.visible; },
      remove: function () {
        var idx = tasks.indexOf(tk);
        if (idx >= 0) tasks.splice(idx, 1);
        if (tk.el && io) io.unobserve(tk.el);
        loopSync();
      },
    };
  }

  // --------------------------------------------------------------------------- polyline helpers (markArt.ts)
  var WAVE_DX = -14;
  var NIB_ANGLE = 40;
  var NIB_RAD = NIB_ANGLE * DEG;
  var NIB_RATIO = 0.4;
  var STROKE_W = 140;

  function cubic(p0, p1, p2, p3, n) {
    var out = [];
    for (var i = 0; i <= n; i++) {
      var t = i / n, u = 1 - t;
      var a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
    }
    return out;
  }

  function bezChain(pts, n) {
    n = n || 70;
    var out = [];
    for (var k = 0; k + 3 < pts.length; k += 3) {
      var c = cubic(pts[k], pts[k + 1], pts[k + 2], pts[k + 3], n);
      for (var i = k === 0 ? 0 : 1; i < c.length; i++) out.push(c[i]);
    }
    return out;
  }

  function polyLength(pts) {
    var L = 0;
    for (var i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return L;
  }

  function resample(pts, n) {
    var L = [0];
    for (var i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    var tot = L[L.length - 1] || 1;
    var out = [];
    var j = 0;
    for (var k = 0; k <= n; k++) {
      var s = (tot * k) / n;
      while (j < L.length - 2 && L[j + 1] < s) j++;
      var span = L[j + 1] - L[j] || 1;
      var u = (s - L[j]) / span;
      out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * u, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * u]);
    }
    return out;
  }

  function tangent(pts, i, k) {
    k = k || 3;
    var a = pts[Math.max(i - k, 0)];
    var b = pts[Math.min(i + k, pts.length - 1)];
    var tx = b[0] - a[0], ty = b[1] - a[1];
    var m = Math.hypot(tx, ty) || 1;
    return [tx / m, ty / m];
  }

  function halfExtent(w, tx, ty) {
    var phi = Math.atan2(ty, tx) - NIB_RAD;
    var a = w / 2, b = (w * NIB_RATIO) / 2;
    return Math.sqrt(a * a * Math.sin(phi) * Math.sin(phi) + b * b * Math.cos(phi) * Math.cos(phi));
  }

  function bandPoly(pts, widthFn) {
    var n = pts.length - 1, left = [], right = [];
    for (var i = 0; i <= n; i++) {
      var tn = tangent(pts, i, 3);
      var w = Math.max(0, widthFn(i / n)) / 2;
      left.push([pts[i][0] - tn[1] * w, pts[i][1] + tn[0] * w]);
      right.push([pts[i][0] + tn[1] * w, pts[i][1] - tn[0] * w]);
    }
    for (var j = right.length - 1; j >= 0; j--) left.push(right[j]);
    return left;
  }

  function tracePoly(ctx, pts) {
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  }

  var S_SPINE = bezChain([
    [336, 734], [420, 806], [664, 796], [666, 650],
    [668, 500], [360, 512], [372, 380],
    [384, 250], [620, 210], [700, 300],
    [744, 352], [712, 430], [650, 418],
    [606, 408], [612, 352], [650, 356],
  ], 72).map(function (p) { return [p[0] + WAVE_DX, p[1]]; });

  function sProfile(t) {
    var entry = 0.06 + 0.94 * Math.pow(ss(t, 0, 0.2), 0.85);
    var exit = 1 - 0.9 * Math.pow(ss(t, 0.56, 1), 1.2);
    return STROKE_W * entry * exit;
  }

  var S_STAMPS_CACHE = null;
  function getSStamps() {
    if (S_STAMPS_CACHE) return S_STAMPS_CACHE;
    var L = polyLength(S_SPINE);
    var n = Math.max(40, Math.round(L / 1.8));
    var pts = resample(S_SPINE, n);
    var widths = pts.map(function (_p, i) { return sProfile(i / n); });
    S_STAMPS_CACHE = { pts: pts, widths: widths };
    return S_STAMPS_CACHE;
  }

  var CURRENT_POLY_CACHE = null;
  function getCurrentPoly() {
    if (CURRENT_POLY_CACHE) return CURRENT_POLY_CACHE;
    var n = 260;
    var pts = resample(S_SPINE, n);
    var cur = [];
    for (var i = Math.round(0.1 * n); i <= Math.round(0.7 * n); i++) {
      var t = i / n;
      var tn = tangent(pts, i, 3);
      var side = 1 - 2 * ss(t, 0.27, 0.47);
      var o = 0.45 * side * halfExtent(sProfile(t), tn[0], tn[1]);
      cur.push([pts[i][0] + tn[1] * o, pts[i][1] - tn[0] * o]);
    }
    CURRENT_POLY_CACHE = bandPoly(resample(cur, 180), function (u) {
      return 15 * Math.pow(Math.sin(Math.PI * u), 0.7) + 0.6;
    });
    return CURRENT_POLY_CACHE;
  }

  var SPRAY_FROM = [690 + WAVE_DX, 320];
  var SPRAY = [
    [-1.05, 78, 15],
    [-0.8, 108, 12],
    [-0.52, 128, 10],
    [-0.24, 140, 8],
    [0.04, 144, 6.5],
    [-0.66, 150, 5],
    [-0.18, 172, 4.5],
  ].map(function (s) {
    return [SPRAY_FROM[0] + s[1] * Math.cos(s[0]), SPRAY_FROM[1] + s[1] * Math.sin(s[0]), s[2]];
  });

  var SEAL_AT = [796, 792];
  var SEAL_SIDE = 104;

  var SEAL_POLY_CACHE = null;
  function getSealOutline() {
    if (SEAL_POLY_CACHE) return SEAL_POLY_CACHE;
    var cx = SEAL_AT[0], cy = SEAL_AT[1], s = SEAL_SIDE;
    var x = cx - s / 2, y = cy - s / 2, r = s * 0.13;
    var corners = [
      [x + s - r, y + r, -90],
      [x + s - r, y + s - r, 0],
      [x + r, y + s - r, 90],
      [x + r, y + r, 180],
    ];
    var perim = [];
    for (var c = 0; c < corners.length; c++) {
      for (var k = 0; k < 8; k++) {
        var a = (corners[c][2] + 11.25 * k) * DEG;
        perim.push([corners[c][0] + r * Math.cos(a), corners[c][1] + r * Math.sin(a)]);
      }
    }
    perim.push(perim[0]);
    var full = resample(perim, 120);
    SEAL_POLY_CACHE = full.slice(0, -1).map(function (p, i) {
      var t = (i / 120) * 3;
      var e = s * 0.01 * (Math.sin(t * 9 + 13) * 0.5 + Math.sin(t * 23 + 22.1) * 0.35 + Math.sin(t * 47 + 29.9) * 0.15);
      var mx = p[0] - cx, my = p[1] - cy, m = Math.hypot(mx, my) || 1;
      return [p[0] + (mx / m) * e, p[1] + (my / m) * e];
    });
    return SEAL_POLY_CACHE;
  }

  function drawShioGlyph(ctx) {
    ctx.beginPath();
    ctx.moveTo(5, 9); ctx.lineTo(14, 18);
    ctx.moveTo(3, 35); ctx.lineTo(12, 43);
    ctx.moveTo(3, 90); ctx.lineTo(15, 62);
    ctx.moveTo(22, 12); ctx.lineTo(58, 12);
    ctx.moveTo(40, 2); ctx.lineTo(40, 24);
    ctx.rect(26, 28, 28, 30);
    ctx.moveTo(26, 43); ctx.lineTo(54, 43);
    ctx.moveTo(22, 70); ctx.lineTo(58, 70);
    ctx.moveTo(40, 58); ctx.lineTo(40, 98);
    ctx.moveTo(68, 6); ctx.lineTo(68, 66); ctx.bezierCurveTo(68, 82, 66, 90, 60, 98);
    ctx.moveTo(68, 6); ctx.lineTo(95, 6); ctx.lineTo(95, 88); ctx.bezierCurveTo(95, 96, 92, 98, 84, 95);
    ctx.moveTo(68, 31); ctx.lineTo(95, 31);
    ctx.moveTo(68, 53); ctx.lineTo(95, 53);
    ctx.stroke();
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // --------------------------------------------------------------------------- MarkKit (markKit.ts)
  var MARK_SAMPLES = 160;

  function makeCel(x, y, w, h, density, drawFn) {
    var cw = Math.max(2, Math.ceil(w * density));
    var ch = Math.max(2, Math.ceil(h * density));
    var c = makeCanvas(cw, ch);
    var g = c.getContext('2d');
    g.scale(density, density);
    g.translate(-x, -y);
    drawFn(g);
    return { canvas: c, x: x, y: y, w: w, h: h };
  }

  function drawCel(ctx, cel) {
    ctx.drawImage(cel.canvas, cel.x, cel.y, cel.w, cel.h);
  }

  function makeMarkKit(width, height, centreY, span, dpr) {
    centreY = centreY == null ? 0.48 : centreY;
    span = span == null ? 1.32 : span;
    var k = (Math.min(width, height * 0.72) * span) / 1024;
    var cx = width / 2 - 8 * k;
    var cy = height * centreY;
    var X = function (x) { return cx + (x - 512) * k; };
    var Y = function (y) { return cy + (y - 512) * k; };
    var density = Math.min(2, dpr || getDpr());

    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (var i = 0; i < S_SPINE.length; i++) {
      var px = X(S_SPINE[i][0]), py = Y(S_SPINE[i][1]);
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    var pad = 84 * k;
    var bx = minX - pad, by = minY - pad, bw = maxX - minX + pad * 2, bh = maxY - minY + pad * 2;

    var stamps = getSStamps();
    var stroke = makeCel(bx, by, bw, bh, density, function (g) {
      g.save();
      g.translate(cx - 512 * k, cy - 512 * k);
      g.scale(k, k);
      g.fillStyle = ART.foamBright;
      for (var si = 0; si < stamps.pts.length; si++) {
        var w = stamps.widths[si];
        if (w < 0.6) continue;
        var sp = stamps.pts[si];
        g.beginPath();
        g.ellipse(sp[0], sp[1], w / 2, (w * NIB_RATIO) / 2, NIB_RAD, 0, TAU);
        g.fill();
      }
      // Subtle hand-made bristle strokes along the wide body
      g.globalCompositeOperation = 'source-atop';
      var rnd = seeded(5402);
      g.strokeStyle = ART.foamShade;
      g.lineCap = 'round';
      var bpts = resample(S_SPINE, 180);
      for (var b = 0; b < 9; b++) {
        var o = -0.82 + (b / 8) * 1.64 + (rnd() - 0.5) * 0.08;
        var i0 = Math.round((0.08 + rnd() * 0.1) * 180);
        var i1 = Math.round((0.62 + rnd() * 0.3) * 180);
        g.beginPath();
        for (var j = i0; j <= i1; j++) {
          var tn = tangent(bpts, j, 3);
          var hh = halfExtent(sProfile(j / 180), tn[0], tn[1]) * o;
          var rx = bpts[j][0] - tn[1] * hh, ry = bpts[j][1] + tn[0] * hh;
          if (j === i0) g.moveTo(rx, ry); else g.lineTo(rx, ry);
        }
        g.lineWidth = 1.2 + rnd() * 1.6;
        g.globalAlpha = 0.16 + rnd() * 0.14;
        g.stroke();
      }
      // Gentle lighting shade into the lower bowl
      var sh = g.createLinearGradient(420, 260, 640, 820);
      sh.addColorStop(0.35, 'rgba(246,241,230,0)');
      sh.addColorStop(1, ART.foamShade);
      g.globalAlpha = 0.52;
      g.fillStyle = sh;
      g.fillRect(0, 0, 1024, 1024);
      g.restore();
    });

    var curPoly = getCurrentPoly();
    var current = makeCel(bx, by, bw, bh, density, function (g) {
      g.save();
      g.translate(cx - 512 * k, cy - 512 * k);
      g.scale(k, k);
      g.fillStyle = ART.current;
      tracePoly(g, curPoly);
      g.fill();
      g.restore();
    });

    var sealSide = SEAL_SIDE * k;
    var sealX = X(SEAL_AT[0]);
    var sealY = Y(SEAL_AT[1]);
    var sealPoly = getSealOutline();
    var seal = makeCel(sealX - sealSide, sealY - sealSide, sealSide * 2, sealSide * 2, density, function (g) {
      g.save();
      g.translate(cx - 512 * k, cy - 512 * k);
      g.scale(k, k);
      var scx = SEAL_AT[0], scy = SEAL_AT[1], s = SEAL_SIDE;
      g.fillStyle = ART.sealDeep;
      tracePoly(g, sealPoly);
      g.fill();
      g.strokeStyle = ART.foamBright;
      g.lineWidth = s * 0.033;
      g.lineCap = 'square';
      g.lineJoin = 'miter';
      var padB = s * 0.075;
      roundRectPath(g, scx - s / 2 + padB, scy - s / 2 + padB, s - 2 * padB, s - 2 * padB, s * 0.07);
      g.stroke();
      var inner = s * 0.66;
      g.translate(scx - inner / 2, scy - inner / 2);
      g.scale(inner / 100, inner / 100);
      g.lineWidth = 8.8;
      drawShioGlyph(g);
      g.restore();
    });

    var pts = resample(S_SPINE, MARK_SAMPLES);
    var sx = [], sy = [], lx = [], ly = [], rx = [], ry = [], reach = [], nib = [];
    for (var pi = 0; pi <= MARK_SAMPLES; pi++) {
      var tn2 = tangent(pts, pi, 2);
      var pw = sProfile(pi / MARK_SAMPLES);
      var h2 = (halfExtent(pw, tn2[0], tn2[1]) + 4) * k;
      var ux = X(pts[pi][0]), uy = Y(pts[pi][1]);
      sx.push(ux); sy.push(uy);
      lx.push(ux - tn2[1] * h2); ly.push(uy + tn2[0] * h2);
      rx.push(ux + tn2[1] * h2); ry.push(uy - tn2[0] * h2);
      reach.push(h2);
      nib.push(pw * k);
    }

    var spray = [];
    for (var d = 0; d < SPRAY.length; d++) {
      spray.push(X(SPRAY[d][0]), Y(SPRAY[d][1]), SPRAY[d][2] * k);
    }

    return {
      k: k, cx: cx, cy: cy, stroke: stroke, current: current, seal: seal,
      n: MARK_SAMPLES, sx: sx, sy: sy, lx: lx, ly: ly, rx: rx, ry: ry, reach: reach, nib: nib,
      spray: spray, sprayFromX: X(SPRAY_FROM[0]), sprayFromY: Y(SPRAY_FROM[1]),
      sealX: sealX, sealY: sealY, sealSide: sealSide,
      left: minX, right: maxX, top: minY, bottom: maxY,
    };
  }

  function clipReveal(ctx, m, p) {
    if (p <= 0) return false;
    var f = Math.min(1, p) * m.n;
    var i = Math.floor(f);
    var u = f - i;
    var j1 = Math.min(m.n, i + 1);
    ctx.beginPath();
    ctx.moveTo(m.lx[0], m.ly[0]);
    for (var j = 1; j <= i; j++) ctx.lineTo(m.lx[j], m.ly[j]);
    ctx.lineTo(m.lx[i] + (m.lx[j1] - m.lx[i]) * u, m.ly[i] + (m.ly[j1] - m.ly[i]) * u);
    ctx.lineTo(m.rx[i] + (m.rx[j1] - m.rx[i]) * u, m.ry[i] + (m.ry[j1] - m.ry[i]) * u);
    for (var j2 = i; j2 >= 0; j2--) ctx.lineTo(m.rx[j2], m.ry[j2]);
    ctx.closePath();
    ctx.clip();
    return true;
  }

  function drawMark(ctx, m, p, pc, head, sealK, alpha) {
    if (alpha <= 0.002) return;
    var prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = prevAlpha * alpha;
    if (p >= 1) {
      drawCel(ctx, m.stroke);
    } else if (p > 0) {
      ctx.save();
      if (clipReveal(ctx, m, p)) drawCel(ctx, m.stroke);
      ctx.restore();
    }
    if (pc > 0) {
      if (pc >= 1) {
        drawCel(ctx, m.current);
      } else {
        ctx.save();
        if (clipReveal(ctx, m, pc)) drawCel(ctx, m.current);
        ctx.restore();
      }
    }
    if (head > 0 && p > 0 && p < 1) {
      var idx = Math.min(m.n, Math.floor(p * m.n));
      var w = m.nib[idx];
      ctx.save();
      ctx.translate(m.sx[idx], m.sy[idx]);
      ctx.rotate(NIB_RAD);
      ctx.globalAlpha = prevAlpha * alpha * head;
      ctx.fillStyle = ART.foamBright;
      ctx.beginPath();
      ctx.ellipse(0, 0, w / 2, (w * NIB_RATIO) / 2, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = prevAlpha * alpha * head * 0.34;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(-w * 0.09, -w * NIB_RATIO * 0.19, w * 0.21, w * NIB_RATIO * 0.11, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    if (sealK > 0) {
      var d = 1 - sealK;
      var sc = 1 + 0.35 * d * d;
      ctx.save();
      ctx.translate(m.sealX, m.sealY);
      ctx.rotate(-8 * d * d * DEG);
      ctx.scale(sc, sc);
      ctx.translate(-m.sealX, -m.sealY);
      ctx.globalAlpha = prevAlpha * alpha * Math.min(1, sealK * 2.2);
      drawCel(ctx, m.seal);
      ctx.restore();
    }
    ctx.globalAlpha = prevAlpha;
  }

  function drawSpray(ctx, m, s, alpha) {
    if (s <= 0 || alpha <= 0.002) return;
    var prev = ctx.globalAlpha;
    ctx.fillStyle = ART.foamBright;
    for (var d = 0; d < m.spray.length; d += 3) {
      var idx = d / 3;
      var g = clamp01((s - idx * 0.05) / 0.7);
      if (g <= 0) continue;
      var u = g - 1;
      var e = 1 + 2.2 * u * u * u + 1.2 * u * u;
      var x = m.sprayFromX + (m.spray[d] - m.sprayFromX) * e;
      var y = m.sprayFromY + (m.spray[d + 1] - m.sprayFromY) * e;
      ctx.globalAlpha = prev * alpha * Math.min(1, g * 3);
      ctx.beginPath();
      ctx.arc(x, y, m.spray[d + 2] * Math.min(1, 0.4 + g), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = prev;
  }

  // --------------------------------------------------------------------------- Koi (koi.ts)
  var KOI_N = 22;
  var KOI_LOOKS = {
    kohaku: {
      body: ART.koiWhite, fin: ART.koiFinWhite, eye: ART.koiEye,
      patches: [0, 0.2, 0, 1.1, 0, 0.34, 0.6, 0.25, 0.9, 0, 0.7, 0.86, -0.2, 0.7, 0],
      colours: [ART.koiRed],
    },
    gold: {
      body: ART.koiGold, fin: ART.koiFinGold, eye: ART.koiEye,
      patches: [0.12, 0.32, -0.3, 0.6, 0, 0.42, 0.62, 0.3, 0.7, 0, 0.74, 0.92, 0, 0.6, 0],
      colours: [ART.koiBlack],
    },
    hi: {
      body: ART.koiRed, fin: ART.kingyoFin, eye: ART.koiEye,
      patches: [0.16, 0.7, 0, 0.22, 0],
      colours: [ART.koiRedDeep, ART.koiWhite],
    },
    indigoFoam: {
      body: '#EAE5D8', fin: '#B8D4F2', eye: '#0B1026',
      patches: [0.02, 0.22, 0, 0.95, 0, 0.36, 0.62, 0.22, 0.85, 0, 0.72, 0.88, -0.18, 0.62, 0],
      colours: ['#E2452F'],
    },
    mistGold: {
      body: '#E8B84B', fin: '#F5DFAA', eye: '#0B1026',
      patches: [0.14, 0.34, -0.28, 0.56, 0, 0.44, 0.64, 0.26, 0.66, 0, 0.75, 0.91, 0, 0.52, 0],
      colours: ['#141D3D'],
    },
  };

  function makeTrack(points, step) {
    step = step || 3;
    var L = polyLength(points);
    var n = Math.max(2, Math.ceil(L / step));
    var pts = resample(points, n);
    var tx = new Float32Array(pts.length);
    var ty = new Float32Array(pts.length);
    for (var i = 0; i < pts.length; i++) { tx[i] = pts[i][0]; ty[i] = pts[i][1]; }
    return { x: tx, y: ty, step: L / n, length: L };
  }

  function trackAt(tr, s) {
    var n = tr.x.length - 1;
    var f = s / tr.step;
    var i = Math.floor(f);
    if (i < 0) i = 0;
    if (i > n - 1) i = n - 1;
    var dx = tr.x[i + 1] - tr.x[i];
    var dy = tr.y[i + 1] - tr.y[i];
    var m = Math.hypot(dx, dy) || 1;
    var u = f - i;
    return [tr.x[i] + dx * u, tr.y[i] + dy * u, dx / m, dy / m];
  }

  function swimSpine(tr, s, len, amp, wavelength) {
    var out = new Float32Array((KOI_N + 1) * 2);
    var phase = (s / wavelength) * TAU;
    for (var j = 0; j <= KOI_N; j++) {
      var u = j / KOI_N;
      var p = trackAt(tr, s - u * len);
      var a = amp * (0.12 + 0.88 * Math.pow(u, 1.6)) * Math.sin(u * Math.PI * 1.7 - phase);
      out[j * 2] = p[0] - p[3] * a;
      out[j * 2 + 1] = p[1] + p[2] * a;
    }
    return out;
  }

  function koiWidthAt(u) {
    if (u < 0.3) return 0.34 + 0.66 * Math.pow(Math.sin((Math.PI / 2) * (u / 0.3)), 0.75);
    return 0.15 + 0.85 * Math.pow((1 - u) / 0.7, 1.25);
  }

  function koiTan(sp, j) {
    var a = Math.max(0, j - 1), b = Math.min(KOI_N, j + 1);
    var dx = sp[a * 2] - sp[b * 2], dy = sp[a * 2 + 1] - sp[b * 2 + 1];
    var m = Math.hypot(dx, dy) || 1;
    return [dx / m, dy / m];
  }

  function smoothClosed(ctx, xs) {
    var n = xs.length / 2;
    var mx = function (i) { return (xs[(i % n) * 2] + xs[((i + 1) % n) * 2]) * 0.5; };
    var my = function (i) { return (xs[(i % n) * 2 + 1] + xs[((i + 1) % n) * 2 + 1]) * 0.5; };
    ctx.beginPath();
    ctx.moveTo(mx(0), my(0));
    for (var i = 1; i <= n; i++) {
      var k = (i % n) * 2;
      ctx.quadraticCurveTo(xs[k], xs[k + 1], mx(i), my(i));
    }
    ctx.closePath();
  }

  function drawKoi(ctx, sp, wmax, beat, look, alpha, shadow) {
    if (alpha <= 0.005) return;
    var prev = ctx.globalAlpha;
    var left = [], right = [], half = [];
    for (var j = 0; j <= KOI_N; j++) {
      var t = koiTan(sp, j);
      var hw = (wmax * koiWidthAt(j / KOI_N)) * 0.5;
      half.push(hw);
      left.push(sp[j * 2] - t[1] * hw, sp[j * 2 + 1] + t[0] * hw);
      right.push(sp[j * 2] + t[1] * hw, sp[j * 2 + 1] - t[0] * hw);
    }
    var ring = [];
    for (var j0 = 0; j0 <= KOI_N; j0++) ring.push(left[j0 * 2], left[j0 * 2 + 1]);
    var et = koiTan(sp, KOI_N);
    ring.push(sp[KOI_N * 2] - et[0] * half[KOI_N] * 0.8, sp[KOI_N * 2 + 1] - et[1] * half[KOI_N] * 0.8);
    for (var j1 = KOI_N; j1 >= 0; j1--) ring.push(right[j1 * 2], right[j1 * 2 + 1]);
    var ht = koiTan(sp, 0), h0 = half[0];
    ring.push(sp[0] + ht[0] * h0 * 0.55 + ht[1] * h0 * 0.8, sp[1] + ht[1] * h0 * 0.55 - ht[0] * h0 * 0.8);
    ring.push(sp[0] + ht[0] * h0 * 1.05, sp[1] + ht[1] * h0 * 1.05);
    ring.push(sp[0] + ht[0] * h0 * 0.55 - ht[1] * h0 * 0.8, sp[1] + ht[1] * h0 * 0.55 + ht[0] * h0 * 0.8);

    // Forked fan tail
    var Lt = wmax, Wt = wmax * 0.62;
    var ox = sp[KOI_N * 2], oy = sp[KOI_N * 2 + 1];
    var bx = -et[0], by = -et[1], nx = -by, ny = bx;
    var bend = 0.32 * Math.sin(beat - 1.2);
    var tc = function (u, v) {
      var vv = v + bend * Math.pow(Math.max(u, 0) / Lt, 2) * Lt * 0.6;
      return [ox + bx * u + nx * vv, oy + by * u + ny * vv];
    };
    var K = [
      tc(-0.06 * Lt, -0.1 * Wt), tc(0.35 * Lt, -0.25 * Wt), tc(0.7 * Lt, -0.9 * Wt), tc(1.0 * Lt, -1.0 * Wt),
      tc(1.12 * Lt, -1.02 * Wt), tc(1.02 * Lt, -0.55 * Wt), tc(0.72 * Lt, -0.18 * Wt),
      tc(0.64 * Lt, 0), tc(0.72 * Lt, 0.18 * Wt), tc(1.02 * Lt, 0.55 * Wt), tc(1.12 * Lt, 1.02 * Wt),
      tc(1.0 * Lt, 1.0 * Wt), tc(0.7 * Lt, 0.9 * Wt), tc(0.35 * Lt, 0.25 * Wt), tc(-0.06 * Lt, 0.1 * Wt),
    ];
    function traceTail() {
      ctx.beginPath();
      ctx.moveTo(K[0][0], K[0][1]);
      ctx.bezierCurveTo(K[1][0], K[1][1], K[2][0], K[2][1], K[3][0], K[3][1]);
      ctx.bezierCurveTo(K[4][0], K[4][1], K[5][0], K[5][1], K[6][0], K[6][1]);
      ctx.bezierCurveTo(K[7][0], K[7][1], K[7][0], K[7][1], K[8][0], K[8][1]);
      ctx.bezierCurveTo(K[9][0], K[9][1], K[10][0], K[10][1], K[11][0], K[11][1]);
      ctx.bezierCurveTo(K[12][0], K[12][1], K[13][0], K[13][1], K[14][0], K[14][1]);
      ctx.closePath();
    }

    // Soft underwater shadow (offset, blurred only on full tier)
    if (shadow) {
      ctx.save();
      ctx.translate(wmax * 0.16, wmax * 0.28);
      ctx.fillStyle = ART.pondShadow;
      ctx.globalAlpha = prev * alpha * 0.62;
      ctx.shadowColor = ART.pondShadow;
      ctx.shadowBlur = Math.max(4, wmax * 0.22);
      smoothClosed(ctx, ring);
      ctx.fill();
      traceTail();
      ctx.fill();
      ctx.restore();
    }

    // Tail + pectoral / pelvic paddles
    ctx.fillStyle = look.fin;
    ctx.globalAlpha = prev * alpha * 0.78;
    traceTail();
    ctx.fill();

    function drawPaddle(ji, size, flap) {
      var pt = koiTan(sp, ji);
      var w = half[ji], F = wmax * 0.7 * size;
      for (var side = -1; side <= 1; side += 2) {
        var a = side * flap, ca = Math.cos(a), sa = Math.sin(a);
        var ux = -pt[0] * ca - side * -pt[1] * sa;
        var uy = -pt[1] * ca - side * pt[0] * sa;
        var vx = side * -pt[1] * ca + -pt[0] * sa;
        var vy = side * pt[0] * ca + -pt[1] * sa;
        var x0 = sp[ji * 2] + side * -pt[1] * w * 0.8;
        var y0 = sp[ji * 2 + 1] + side * pt[0] * w * 0.8;
        var G = function (u, v) { return [x0 + ux * u * F + vx * v * F, y0 + uy * u * F + vy * v * F]; };
        var p0 = G(0, 0), p1 = G(-0.1, 0.45), p2 = G(0.3, 0.95), p3 = G(0.62, 0.86);
        var p4 = G(0.82, 0.78), p5 = G(0.6, 0.3), p6 = G(0.36, 0);
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]);
        ctx.bezierCurveTo(p4[0], p4[1], p5[0], p5[1], p6[0], p6[1]);
        ctx.closePath();
        ctx.fill();
      }
    }
    drawPaddle(Math.round(0.2 * KOI_N), 1, 0.3 + 0.28 * Math.sin(beat + 2.2));
    drawPaddle(Math.round(0.58 * KOI_N), 0.5, 0.2 + 0.2 * Math.sin(beat + 1.4));

    // Tail rays
    ctx.strokeStyle = look.body;
    ctx.lineWidth = Math.max(0.8, wmax * 0.025);
    ctx.globalAlpha = prev * alpha * 0.35;
    ctx.beginPath();
    for (var rv = -0.7; rv <= 0.71; rv += 0.35) {
      if (Math.abs(rv) < 0.1) continue;
      var ra = tc(0.08 * Lt, rv * Wt * 0.15);
      var rb = tc(0.95 * Lt, rv * Wt * 0.95);
      ctx.moveTo(ra[0], ra[1]);
      ctx.lineTo(rb[0], rb[1]);
    }
    ctx.stroke();

    // Body fill + clipped markings
    ctx.fillStyle = look.body;
    ctx.globalAlpha = prev * alpha;
    smoothClosed(ctx, ring);
    ctx.fill();

    ctx.save();
    ctx.clip();
    var pa = look.patches;
    for (var q = 0; q + 4 < pa.length; q += 5) {
      var pj0 = Math.floor(pa[q] * KOI_N);
      var pj1 = Math.ceil(pa[q + 1] * KOI_N);
      var pside = pa[q + 2], wf = pa[q + 3];
      ctx.fillStyle = look.colours[pa[q + 4]];
      var mpts = [], mback = [];
      for (var mj = pj0; mj <= pj1; mj++) {
        var mt = koiTan(sp, mj);
        var mu = (mj - pj0) / Math.max(1, pj1 - pj0);
        var off = pside * half[mj];
        var mhw = wf * half[mj] * Math.pow(Math.sin(Math.PI * (0.08 + 0.84 * mu)), 0.55);
        var mcx = sp[mj * 2] - mt[1] * off;
        var mcy = sp[mj * 2 + 1] + mt[0] * off;
        mpts.push(mcx - mt[1] * mhw, mcy + mt[0] * mhw);
        mback.push(mcx + mt[1] * mhw, mcy - mt[0] * mhw);
      }
      for (var mb = mback.length / 2 - 1; mb >= 0; mb--) mpts.push(mback[mb * 2], mback[mb * 2 + 1]);
      smoothClosed(ctx, mpts);
      ctx.fill();
    }
    // Dorsal highlight ridge
    ctx.strokeStyle = ART.koiFinWhite;
    ctx.lineWidth = wmax * 0.1;
    ctx.lineCap = 'round';
    ctx.globalAlpha = prev * alpha * 0.095;
    ctx.beginPath();
    ctx.moveTo(sp[4], sp[5]);
    for (var rj = 3; rj <= Math.round(KOI_N * 0.72); rj++) ctx.lineTo(sp[rj * 2], sp[rj * 2 + 1]);
    ctx.stroke();
    ctx.restore();

    // Eyes
    var je = 1, eet = koiTan(sp, je);
    ctx.fillStyle = look.eye;
    ctx.globalAlpha = prev * alpha;
    for (var es = -1; es <= 1; es += 2) {
      ctx.beginPath();
      ctx.arc(sp[je * 2] - eet[1] * es * half[je] * 0.66, sp[je * 2 + 1] + eet[0] * es * half[je] * 0.66, Math.max(1.1, wmax * 0.045), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = prev;
  }

  // Free-swimming interactive koi (for Hero & 404 Pond)
  function makeLiveKoi(opts) {
    var segLen = opts.len / KOI_N;
    var nodes = [];
    for (var i = 0; i <= KOI_N; i++) {
      nodes.push(opts.x - Math.cos(opts.angle) * i * segLen, opts.y - Math.sin(opts.angle) * i * segLen);
    }
    return {
      x: opts.x, y: opts.y, angle: opts.angle,
      speed: opts.speed || 46, baseSpeed: opts.speed || 46,
      len: opts.len, wmax: opts.wmax, segLen: segLen,
      look: opts.look, alpha: opts.alpha == null ? 0.52 : opts.alpha,
      dist: opts.phase || 0, wanderPhase: opts.wanderPhase || 0,
      orbitCx: opts.orbitCx, orbitCy: opts.orbitCy,
      orbitRx: opts.orbitRx, orbitRy: opts.orbitRy,
      orbitDir: opts.orbitDir || 1,
      nodes: nodes,
      spine: new Float32Array((KOI_N + 1) * 2),
      rippleTimer: 0,
    };
  }

  function wrapAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }

  function stepLiveKoi(koi, dt, W, H, pointer, onRipple) {
    koi.wanderPhase += dt * 0.55;
    // Gentle lazy orbital target so the fish stays gracefully composed on screen
    var tAng = koi.wanderPhase * 0.42 * koi.orbitDir + (koi.orbitDir < 0 ? Math.PI : 0);
    var tx = (koi.orbitCx != null ? koi.orbitCx : W * 0.5) + Math.cos(tAng) * (koi.orbitRx || W * 0.34);
    var ty = (koi.orbitCy != null ? koi.orbitCy : H * 0.5) + Math.sin(tAng * 1.15) * (koi.orbitRy || H * 0.24);
    var want = Math.atan2(ty - koi.y, tx - koi.x);
    var diff = wrapAngle(want - koi.angle);
    koi.angle += diff * Math.min(1, dt * 0.85) + Math.sin(koi.wanderPhase * 1.7) * dt * 0.25;

    // Gentle cursor / finger avoidance
    var boost = 0;
    if (pointer && pointer.active) {
      var dx = koi.x - pointer.x, dy = koi.y - pointer.y;
      var d = Math.hypot(dx, dy);
      var fear = Math.max(135, koi.len * 0.95);
      if (d < fear && d > 0.1) {
        var away = Math.atan2(dy, dx);
        var adiff = wrapAngle(away - koi.angle);
        var push = Math.pow(1 - d / fear, 1.3);
        koi.angle += adiff * Math.min(1, dt * 4.4 * push);
        boost = push * koi.baseSpeed * 1.35;
      }
    }

    // Soft viewport edge turning
    var margin = Math.min(W, H) * 0.08;
    if (koi.x < margin || koi.x > W - margin || koi.y < margin || koi.y > H - margin) {
      var toMid = Math.atan2(H * 0.5 - koi.y, W * 0.5 - koi.x);
      koi.angle += wrapAngle(toMid - koi.angle) * Math.min(1, dt * 1.6);
    }

    koi.speed += ((koi.baseSpeed + boost) - koi.speed) * Math.min(1, dt * 3.5);
    var step = koi.speed * dt;
    koi.x += Math.cos(koi.angle) * step;
    koi.y += Math.sin(koi.angle) * step;
    koi.dist += step;

    // Follow-the-leader chain constraint (zero body sliding)
    var nd = koi.nodes;
    nd[0] = koi.x; nd[1] = koi.y;
    for (var i = 1; i <= KOI_N; i++) {
      var px = nd[(i - 1) * 2], py = nd[(i - 1) * 2 + 1];
      var cx = nd[i * 2], cy = nd[i * 2 + 1];
      var ddx = cx - px, ddy = cy - py;
      var dm = Math.hypot(ddx, ddy) || 1;
      nd[i * 2] = px + (ddx / dm) * koi.segLen;
      nd[i * 2 + 1] = py + (ddy / dm) * koi.segLen;
    }

    // Superimpose natural travelling swim wave perpendicular to chain
    var wave = koi.len * 0.96;
    var beat = (koi.dist / wave) * TAU;
    var amp = koi.wmax * (0.28 + (boost > 8 ? 0.1 : 0));
    for (var j = 0; j <= KOI_N; j++) {
      var u = j / KOI_N;
      var a = Math.max(0, j - 1), b = Math.min(KOI_N, j + 1);
      var sx = nd[a * 2] - nd[b * 2], sy = nd[a * 2 + 1] - nd[b * 2 + 1];
      var sm = Math.hypot(sx, sy) || 1;
      var off = amp * (0.08 + 0.92 * Math.pow(u, 1.55)) * Math.sin(u * Math.PI * 1.65 - beat);
      koi.spine[j * 2] = nd[j * 2] - (sy / sm) * off;
      koi.spine[j * 2 + 1] = nd[j * 2 + 1] + (sx / sm) * off;
    }

    if (onRipple) {
      koi.rippleTimer -= dt * (boost > 10 ? 2.4 : 1);
      if (koi.rippleTimer <= 0) {
        koi.rippleTimer = 1.65 + (koi.orbitDir > 0 ? 0.25 : 0.6);
        onRipple(koi.x, koi.y, koi.wmax * 0.32);
      }
    }
    return beat;
  }

  // --------------------------------------------------------------------------- Sakura petal
  function drawPetal(ctx, x, y, size, rot, tilt, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(size, size * (0.45 + 0.55 * Math.abs(Math.cos(tilt))));
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(0, -0.72);
    ctx.bezierCurveTo(0.75, -0.9, 0.7, 0.55, 0, 1);
    ctx.bezierCurveTo(-0.7, 0.55, -0.75, -0.9, 0, -0.72);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // --------------------------------------------------------------------------- helper for vertical sea bg
  function drawSea(ctx, w, h, topCol, botCol, splashK) {
    if (splashK < 1) {
      ctx.fillStyle = ART.canvas;
      ctx.fillRect(0, 0, w, h);
    }
    var prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * splashK;
    var gr = ctx.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, topCol);
    gr.addColorStop(1, botCol);
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = prev;
  }

  // --------------------------------------------------------------------------- 1. Wave S (WaveScene.ts)
  function makeWaveKit(w, h, lite, dpr) {
    var rnd = seeded(77);
    var bubbles = [];
    var count = lite ? 18 : 42;
    for (var i = 0; i < count; i++) {
      bubbles.push(rnd() * h, 1.2 + rnd() * 3.4, rnd() * TAU, rnd());
    }
    return { w: w, h: h, lite: !!lite, mark: makeMarkKit(w, h, 0.48, 1.3, dpr), bubbles: bubbles };
  }
  function waveFrontX(x0, y, t, h) {
    return x0 + 18 * Math.sin(y * 0.011 + t * 6) + 5 * Math.sin(y * 0.029 - t * 9) + 46 * Math.sin((Math.PI * y) / h);
  }
  function drawWave(ctx, t, k) {
    if (t <= 0 || t >= 1) return;
    var w = k.w, h = k.h, m = k.mark;
    var wash = seg(t, 0.64, 1);
    var front = -0.12 * w + (0.45 * wash + 0.55 * wash * wash) * 1.52 * w;

    ctx.save();
    if (wash > 0) {
      ctx.beginPath();
      ctx.moveTo(w + 70, -20);
      for (var y = -20; y <= h + 20; y += 16) ctx.lineTo(waveFrontX(front, y, t, h), y);
      ctx.lineTo(w + 70, h + 20);
      ctx.closePath();
      ctx.clip();
    }
    drawSea(ctx, w, h, ART.seaTop, ART.seaBottom, seg(t, 0, 0.07));

    var p = brushEase(seg(t, 0.05, 0.5));
    var pc = brushEase(seg(t, 0.14, 0.58));
    var head = window4(t, 0.05, 0.08, 0.46, 0.52);
    var sealK = easeOutBack(seg(t, 0.56, 0.65));
    var carry = wash > 0 ? Math.max(0, front + 90 - m.left) * 0.85 + wash * wash * 60 : 0;

    if (carry > 0) {
      for (var c = 2; c >= 1; c--) {
        ctx.save();
        ctx.translate(carry * (1 - 0.09 * c), 0);
        drawMark(ctx, m, 1, 1, 0, 0, 0.16 / c);
        ctx.restore();
      }
    }
    ctx.save();
    ctx.translate(carry, 0);
    drawMark(ctx, m, p, pc, head, sealK, 1);
    drawSpray(ctx, m, seg(t, 0.47, 0.66), 1);
    ctx.restore();
    ctx.restore();

    if (wash > 0 && wash < 1) {
      var traceEdge = function () {
        ctx.beginPath();
        for (var ey = -20; ey <= h + 20; ey += 10) {
          var ex = waveFrontX(front, ey, t, h);
          if (ey === -20) ctx.moveTo(ex, ey); else ctx.lineTo(ex, ey);
        }
      };
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(w + 70, -20);
      for (var cy = -20; cy <= h + 20; cy += 12) ctx.lineTo(waveFrontX(front, cy, t, h), cy);
      ctx.lineTo(w + 70, h + 20);
      ctx.closePath();
      ctx.clip();
      ctx.strokeStyle = ART.foamBright;
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.min(90, w * 0.18); ctx.globalAlpha = 0.1; traceEdge(); ctx.stroke();
      ctx.lineWidth = Math.min(40, w * 0.085); ctx.globalAlpha = 0.22; traceEdge(); ctx.stroke();
      ctx.lineWidth = Math.min(16, w * 0.036); ctx.globalAlpha = 0.55; traceEdge(); ctx.stroke();
      ctx.fillStyle = ART.foamBright;
      var b = k.bubbles;
      for (var bi = 0; bi < b.length; bi += 4) {
        var by = b[bi];
        var bx = waveFrontX(front, by, t, h) + 6 + b[bi + 3] * 34 + Math.sin(t * 20 + b[bi + 2]) * 3;
        ctx.globalAlpha = 0.8 * (1 - b[bi + 3] * 0.6);
        ctx.beginPath();
        ctx.arc(bx, by, b[bi + 1] * (0.7 + 0.3 * Math.sin(t * 14 + b[bi + 2])), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      ctx.strokeStyle = ART.foamBright;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.95;
      traceEdge();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // --------------------------------------------------------------------------- 2. Tide (TideScene.ts)
  var TIDE_BANDS = 4;
  function makeTideKit(w, h, lite, dpr) {
    var rnd = seeded(1207);
    var flecks = [], phase = [];
    for (var b = 0; b < TIDE_BANDS; b++) {
      var list = [];
      var fc = lite ? 16 : 34;
      for (var i = 0; i < fc; i++) list.push(rnd() * w, 3 + rnd() * rnd() * 24, 0.7 + rnd() * rnd() * 2.8);
      flecks.push(list);
      phase.push(rnd() * TAU, rnd() * TAU);
    }
    return {
      w: w, h: h, mark: makeMarkKit(w, h, 0.52, 1.24, dpr),
      colours: [ART.waveFar, ART.waveMid, ART.waveNear], flecks: flecks, phase: phase,
    };
  }
  function tideCrestLine(b, t, h) {
    var lead = TIDE_BANDS - 1 - b;
    var rise = seg(t, 0.03 + b * 0.05, 0.36 + b * 0.035);
    var e = rise <= 0 ? 0 : rise >= 1 ? 1 : 1 - Math.pow(1 - rise, 2.2);
    var surge = e + 0.05 * Math.sin(Math.PI * rise);
    var top = -70 - lead * 0.09 * h;
    var y = lerp(h + 40, top, surge);
    var out = easeInOutSine(seg(t, 0.62 + lead * 0.03, 0.97));
    var near = easeInOutSine(seg(t, 0.62, 0.97));
    if (near > 0) {
      var nearY = lerp(-70, h + 60, near);
      var gap = lead * (Math.min(48, h * 0.1) + Math.min(40, h * 0.08) * (1 - near));
      y = Math.max(lerp(top, nearY - gap, out), nearY - gap);
    }
    return y;
  }
  function tideCrestY(x, base, b, t, ph, scale) {
    return base + (12 * Math.sin(x * 0.018 + ph[b * 2] + t * 9) + 5.5 * Math.sin(x * 0.044 + ph[b * 2 + 1] - t * 13)) * scale;
  }
  function drawTide(ctx, t, k) {
    if (t <= 0 || t >= 1) return;
    var w = k.w, h = k.h, sc = Math.max(0.65, Math.min(1.2, h / 460));
    if (tideCrestLine(TIDE_BANDS - 1, t, h) > -40 && t < 0.62) {
      ctx.fillStyle = ART.canvas;
      ctx.fillRect(0, 0, w, h);
    }
    for (var b = 0; b < TIDE_BANDS; b++) {
      var base = tideCrestLine(b, t, h);
      if (base > h + 30) continue;
      var near = b === TIDE_BANDS - 1;
      var traceBody = function () {
        ctx.beginPath();
        ctx.moveTo(-10, h + 10);
        for (var x = -10; x <= w + 12; x += 10) ctx.lineTo(x, tideCrestY(x, base, b, t, k.phase, sc));
        ctx.lineTo(w + 12, h + 10);
        ctx.closePath();
      };
      var traceEdge = function () {
        ctx.beginPath();
        for (var x = -10; x <= w + 12; x += 10) {
          var y = tideCrestY(x, base, b, t, k.phase, sc);
          if (x === -10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
      };
      traceBody();
      if (near) {
        var sg = ctx.createLinearGradient(0, 0, 0, h);
        sg.addColorStop(0, ART.seaTop); sg.addColorStop(1, ART.seaBottom);
        ctx.fillStyle = sg;
      } else {
        ctx.fillStyle = k.colours[b];
      }
      ctx.fill();

      ctx.save();
      traceBody();
      ctx.clip();
      if (!near) {
        var ng = ctx.createLinearGradient(0, base, 0, base + h * 0.45);
        ng.addColorStop(0, ART.seaNightClear); ng.addColorStop(1, ART.seaNightShade);
        ctx.fillStyle = ng;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.strokeStyle = ART.foamBright;
      ctx.lineWidth = 22 * sc; ctx.globalAlpha = near ? 0.1 : 0.16; traceEdge(); ctx.stroke();
      ctx.lineWidth = 8 * sc; ctx.globalAlpha = 0.34; traceEdge(); ctx.stroke();
      var fl = k.flecks[b];
      ctx.fillStyle = ART.foamBright;
      for (var fi = 0; fi < fl.length; fi += 3) {
        var fx = fl[fi];
        var fy = tideCrestY(fx, base, b, t, k.phase, sc) + fl[fi + 1] * sc;
        ctx.globalAlpha = Math.max(0.08, 0.85 - fl[fi + 1] / 36);
        ctx.beginPath();
        ctx.arc(fx + Math.sin(t * 8 + fi) * 2, fy, fl[fi + 2] * sc, 0, TAU);
        ctx.fill();
      }
      if (near && t > 0.1) {
        var rest = tideCrestLine(b, 0.55, h);
        var dy = Math.max(0, base - rest);
        ctx.save();
        ctx.translate(0, dy * 0.55);
        ctx.globalAlpha = 1;
        drawMark(ctx, k.mark, 1, ss(t, 0.28, 0.5), 0, ss(t, 0.4, 0.54), 1 - seg(t, 0.84, 0.96));
        ctx.restore();
      }
      ctx.restore();
      ctx.strokeStyle = ART.foamBright;
      ctx.lineWidth = near ? 3 : 2.2;
      ctx.globalAlpha = 0.92;
      traceEdge();
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // --------------------------------------------------------------------------- 3. Twin Koi (TwinKoiScene.ts)
  var TK_HEAD = -40, TK_RMIN = 100, TK_RISEP = 1.16, TK_RISEC = 0.31, TK_ENTRYP = 1.6, TK_EXITE = 0.041;
  function tkROf(deg, mid, start, far) {
    if (deg >= mid) return TK_RMIN + TK_RISEC * Math.pow(deg - mid, TK_RISEP) + (deg > TK_HEAD ? TK_EXITE * Math.pow(deg - TK_HEAD, 2) : 0);
    return TK_RMIN + (far - TK_RMIN) * Math.pow((mid - deg) / (mid - start), TK_ENTRYP);
  }
  function makeTwinKoiKit(w, h, lite, dpr) {
    var k = (Math.min(w, h * 0.72) * 1.18) / 1024;
    var cx = w / 2, cy = h * 0.48;
    var mid = TK_HEAD - 190;
    var corner = (Math.atan2(-cy, -cx) * 180) / Math.PI;
    var start = corner - 360;
    var far = (Math.hypot(w, h) / 2 + 260 * k) / k;
    var pts = [];
    for (var d = start; d <= TK_HEAD + 160; d += 2) {
      var r = tkROf(d, mid, start, far) * k;
      var a = d * DEG;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    var track = makeTrack(pts, 3);
    var n = track.x.length;
    var ha = TK_HEAD * DEG, hr = tkROf(TK_HEAD, mid, start, far) * k;
    var hx = cx + hr * Math.cos(ha), hy = cy + hr * Math.sin(ha);
    var best = 0, bd = Infinity;
    for (var i = 0; i < n; i++) {
      var dd = Math.hypot(track.x[i] - hx, track.y[i] - hy);
      if (dd < bd) { bd = dd; best = i; }
    }
    var sPoint = best * track.step;
    var tau = [0];
    for (var ti = 1; ti < n; ti++) {
      var s = ti * track.step;
      var rr = Math.hypot(track.x[ti] - cx, track.y[ti] - cy) / (236 * k);
      var glide = 1 - 0.55 * Math.exp(-Math.pow((s - sPoint) / (140 * k), 2));
      var v = (0.5 + 0.5 * Math.min(8, Math.pow(rr, 1.7))) * glide;
      tau.push(tau[ti - 1] + track.step / v);
    }
    var iS = Math.round(sPoint / track.step);
    var sAt = [], j = 0;
    for (var c = 0; c <= 200; c++) {
      var t = c / 200;
      var want = t <= 0.56 ? ((t + 0.06) / 0.62) * tau[iS] : tau[iS] + ((t - 0.56) / 0.37) * (tau[n - 1] - tau[iS]);
      if (want <= 0) { sAt.push(0); continue; }
      while (j < n - 2 && tau[j + 1] < want) j++;
      var u = (want - tau[j]) / Math.max(1e-6, tau[j + 1] - tau[j]);
      sAt.push(Math.min(track.length, (j + Math.min(1, u)) * track.step));
    }
    var wakes = [], bts = [0.2, 0.3, 0.4, 0.5, 0.66, 0.76];
    for (var wi = 0; wi < bts.length; wi++) {
      var ws = sAt[Math.round(bts[wi] * 200)];
      var idx = Math.min(n - 1, Math.round(ws / track.step));
      wakes.push(bts[wi], track.x[idx], track.y[idx]);
    }
    var sd = Math.min(2, dpr || getDpr());
    var layer = makeCanvas(w * sd, h * sd);
    return {
      w: w, h: h, lite: !!lite, cx: cx, cy: cy, k: k, track: track, sAt: sAt,
      len: 540 * k, wmax: 124 * k, wakes: wakes, layer: layer, lctx: layer.getContext('2d'), sd: sd,
    };
  }
  function drawTwinKoi(ctx, t, k) {
    if (t <= 0 || t >= 1) return;
    var w = k.w, h = k.h, cx = k.cx, cy = k.cy;
    var clear = seg(t, 0.72, 1);
    var hole = clear > 0 ? Math.pow(clear, 1.5) * (Math.hypot(w, h) / 2 + 100) : 0;

    var g = hole > 0 ? k.lctx : ctx;
    if (hole > 0) {
      g.setTransform(k.sd, 0, 0, k.sd, 0, 0);
      g.clearRect(0, 0, w, h);
    }
    drawSea(g, w, h, ART.pondTop, ART.pondBottom, seg(t, 0, 0.07));
    g.strokeStyle = ART.pondLight;
    g.lineWidth = Math.max(1, 5 * k.k * 2);
    g.globalAlpha = 0.09 * seg(t, 0.05, 0.2);
    g.beginPath(); g.arc(cx, cy, 372 * k.k, 0, TAU); g.stroke();
    g.beginPath(); g.arc(cx, cy, 318 * k.k, 0, TAU); g.stroke();

    for (var i = 0; i < k.wakes.length; i += 3) {
      var age = t - k.wakes[i];
      if (age <= 0 || age > 0.35) continue;
      var r = 6 + age * 340 * k.k;
      g.lineWidth = 1.6;
      g.globalAlpha = 0.42 * (1 - age / 0.35);
      g.beginPath(); g.arc(k.wakes[i + 1], k.wakes[i + 2], r, 0, TAU); g.stroke();
      g.beginPath(); g.arc(2 * cx - k.wakes[i + 1], 2 * cy - k.wakes[i + 2], r, 0, TAU); g.stroke();
    }
    for (var q = 0; q < 3; q++) {
      var rage = t - 0.53 - q * 0.05;
      if (rage <= 0 || rage > 0.45) continue;
      g.lineWidth = 2.2 - q * 0.5;
      g.globalAlpha = 0.5 * (1 - rage / 0.45);
      g.beginPath(); g.arc(cx, cy, 30 * k.k + rage * 900 * k.k, 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;

    if (hole > 0) {
      g.globalCompositeOperation = 'destination-out';
      var feather = 70, outer = hole + feather;
      var rg = g.createRadialGradient(cx, cy, 0, cx, cy, outer);
      rg.addColorStop(0, 'rgba(0,0,0,1)');
      rg.addColorStop(Math.min(0.99, hole / outer), 'rgba(0,0,0,1)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
      ctx.drawImage(k.layer, 0, 0, w, h);
      if (clear < 1) {
        ctx.strokeStyle = ART.pondLight;
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.45 * (1 - clear);
        ctx.beginPath(); ctx.arc(cx, cy, hole + 24, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    var f = t * 200, idx = Math.min(199, Math.floor(f));
    var s = k.sAt[idx] + (k.sAt[idx + 1] - k.sAt[idx]) * (f - idx);
    if (s <= 0) return;
    var wave = k.len * 0.95;
    var sp = swimSpine(k.track, s, k.len, k.wmax * 0.32, wave);
    var beat = (s / wave) * TAU;
    var depth = Math.min(seg(t, 0.03, 0.14), 1 - seg(t, 0.86, 0.95));
    var alpha = 0.35 + 0.65 * depth;
    var spB = new Float32Array(sp.length);
    for (var qi = 0; qi < sp.length; qi += 2) { spB[qi] = 2 * cx - sp[qi]; spB[qi + 1] = 2 * cy - sp[qi + 1]; }
    drawKoi(ctx, spB, k.wmax, beat + 0.9, KOI_LOOKS.gold, alpha, !k.lite);
    drawKoi(ctx, sp, k.wmax, beat, KOI_LOOKS.kohaku, alpha, !k.lite);
  }

  // --------------------------------------------------------------------------- 4. Koi Pond (PondScene.ts)
  function makePondKit(w, h, lite, dpr) {
    var sc = Math.min(w, h * 0.7) / 360;
    var len = 215 * sc;
    var pts = bezChain([
      [-0.42 * w, 1.08 * h],
      [0.72 * w, 1.0 * h],
      [0.26 * w, 0.12 * h],
      [1.38 * w, -0.06 * h],
    ], 110);
    var track = makeTrack(pts, 3);
    var total = track.length + len;
    var sAt = [];
    for (var c = 0; c <= 200; c++) {
      var u = seg(c / 200, 0.06, 0.82);
      sAt.push((0.82 * u + 0.18 * (0.5 - 0.5 * Math.cos(Math.PI * u))) * total);
    }
    var wake = [], stepW = Math.max(8, 13 * sc);
    for (var s = 0; s <= track.length; s += stepW) {
      var ti = Math.min(track.x.length - 1, Math.round(s / track.step));
      var cc = 0;
      while (cc < 200 && sAt[cc] < s + len * 0.75) cc++;
      wake.push(track.x[ti], track.y[ti], cc / 200);
    }
    var rnd = seeded(4521);
    var petals = [], pc = lite ? 16 : 32;
    for (var pi = 0; pi < pc; pi++) {
      var px = rnd() * w, py = rnd() * h, best = 0, bd = Infinity;
      for (var q = 0; q < wake.length; q += 3) {
        var d = Math.hypot(wake[q] - px, wake[q + 1] - py);
        if (d < bd) { bd = d; best = q; }
      }
      petals.push(px, py, (7 + rnd() * 5.5) * sc, rnd() * TAU, Math.floor(rnd() * 3), best, bd, rnd() * TAU);
    }
    var glintY = [];
    for (var gi = 0; gi < 6; gi++) glintY.push((gi + 0.5) * (h / 6) + (rnd() - 0.5) * 28);
    var sd = Math.min(2, dpr || getDpr());
    var layer = makeCanvas(w * sd, h * sd);
    return {
      w: w, h: h, lite: !!lite, track: track, len: len, wmax: 60 * sc, sAt: sAt, wake: wake,
      reach: Math.hypot(w, h) * 0.96, petals: petals,
      pCols: [ART.petalPale, ART.petalMid, ART.petalDeep],
      glintY: glintY, layer: layer, lctx: layer.getContext('2d'), sd: sd,
    };
  }
  function pondOpened(age, reach) {
    if (age <= 0) return 0;
    var u = age / 0.62;
    return reach * (0.035 * Math.min(1, age / 0.05) + 0.965 * Math.pow(Math.min(1, u), 1.8));
  }
  function drawPond(ctx, t, k) {
    if (t <= 0 || t >= 1) return;
    var w = k.w, h = k.h, wake = k.wake, reach = k.reach;
    var g = k.lctx;
    g.setTransform(k.sd, 0, 0, k.sd, 0, 0);
    g.clearRect(0, 0, w, h);
    drawSea(g, w, h, ART.pondTop, ART.pondBottom, seg(t, 0, 0.07));

    g.strokeStyle = ART.pondLight;
    g.lineWidth = 1.2;
    g.globalAlpha = 0.08 * seg(t, 0.04, 0.15);
    for (var gi = 0; gi < k.glintY.length; gi++) {
      var y0 = k.glintY[gi], dx = Math.sin(t * 3 + gi) * 10, dy = Math.cos(t * 2 + gi * 1.3) * 4;
      g.beginPath();
      for (var gx = -16; gx <= w + 16; gx += 18) {
        var gy = y0 + dy + Math.sin(gx * 0.02 + gi) * 6 + Math.sin(gx * 0.05 + gi * 2) * 2.5;
        if (gx === -16) g.moveTo(gx + dx, gy); else g.lineTo(gx + dx, gy);
      }
      g.stroke();
    }

    var pe = k.petals;
    for (var i = 0; i < pe.length; i += 8) {
      var x = pe[i] + Math.sin(t * 2 + pe[i + 7]) * 4;
      var y = pe[i + 1] + t * 10;
      var q = pe[i + 5];
      var r = pondOpened(t - wake[q + 2], reach);
      var turn = pe[i + 3] + t * 0.6;
      if (r + 8 > pe[i + 6]) {
        var pdx = pe[i] - wake[q], pdy = pe[i + 1] - wake[q + 1], pm = Math.hypot(pdx, pdy) || 1;
        x = wake[q] + (pdx / pm) * (r + 8);
        y = wake[q + 1] + (pdy / pm) * (r + 8);
        turn += (r + 8 - pe[i + 6]) * 0.01;
      }
      drawPetal(g, x, y, pe[i + 2], turn, 0, k.pCols[pe[i + 4]], 0.92);
    }

    var any = false;
    for (var wq = 0; wq < wake.length; wq += 3) {
      if (pondOpened(t - wake[wq + 2], reach) > 0) { any = true; break; }
    }
    if (any) {
      g.fillStyle = ART.foamBright;
      g.globalAlpha = 0.16;
      g.beginPath();
      for (var hq = 0; hq < wake.length; hq += 3) {
        var hr = pondOpened(t - wake[hq + 2], reach);
        if (hr <= 0) continue;
        var hrad = hr + 12 + Math.min(14, hr * 0.09);
        g.moveTo(wake[hq] + hrad, wake[hq + 1]);
        g.arc(wake[hq], wake[hq + 1], hrad, 0, TAU);
      }
      g.fill();

      g.globalAlpha = 0.72;
      g.beginPath();
      for (var rq = 0; rq < wake.length; rq += 3) {
        var rr = pondOpened(t - wake[rq + 2], reach);
        if (rr <= 0) continue;
        var rrad = rr + 3.5 + Math.min(5, rr * 0.045);
        g.moveTo(wake[rq] + rrad, wake[rq + 1]);
        g.arc(wake[rq], wake[rq + 1], rrad, 0, TAU);
      }
      g.fill();

      g.globalCompositeOperation = 'destination-out';
      g.globalAlpha = 1;
      g.fillStyle = '#000';
      g.beginPath();
      for (var oq = 0; oq < wake.length; oq += 3) {
        var or = pondOpened(t - wake[oq + 2], reach);
        if (or <= 0) continue;
        g.moveTo(wake[oq] + or, wake[oq + 1]);
        g.arc(wake[oq], wake[oq + 1], or, 0, TAU);
      }
      g.fill();
      g.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(k.layer, 0, 0, w, h);

    var f = t * 200, idx = Math.min(199, Math.floor(f));
    var s = k.sAt[idx] + (k.sAt[idx + 1] - k.sAt[idx]) * (f - idx);
    if (s <= 0 || s > k.track.length + k.len) return;
    var wave = k.len * 0.9;
    var sp = swimSpine(k.track, s, k.len, k.wmax * 0.32, wave);
    drawKoi(ctx, sp, k.wmax, (s / wave) * TAU, KOI_LOOKS.hi, 1, !k.lite);
  }

  // --------------------------------------------------------------------------- 5. Kingyo (KingyoScene.ts)
  var KG_MID = [449, 380], KG_ROOT = [596, 452];
  function traceKingyoBody(g) {
    g.beginPath();
    g.moveTo(286, 360);
    g.bezierCurveTo(286, 280, 360, 236, 440, 240);
    g.bezierCurveTo(540, 246, 612, 316, 612, 400);
    g.bezierCurveTo(612, 470, 560, 520, 490, 520);
    g.bezierCurveTo(400, 520, 340, 480, 306, 432);
    g.bezierCurveTo(292, 412, 286, 386, 286, 360);
    g.closePath();
  }
  function makeKingyoKit(w, h, _lite, dpr) {
    var fs = (Math.min(w, h * 0.7) * 0.42) / 330;
    var density = Math.min(2.2, Math.max(0.6, fs * (dpr || getDpr())));
    var body = makeCel(250, 120, 400, 440, density, function (g) {
      g.save();
      g.translate(KG_MID[0] * 2, 0);
      g.scale(-1, 1);
      // Dorsal fin
      g.fillStyle = ART.kingyoFin;
      g.globalAlpha = 0.92;
      g.beginPath();
      g.moveTo(410, 244);
      g.bezierCurveTo(440, 150, 530, 140, 600, 196);
      g.bezierCurveTo(580, 210, 560, 250, 560, 290);
      g.bezierCurveTo(520, 260, 470, 246, 410, 244);
      g.closePath();
      g.fill();
      // Dorsal rays
      g.strokeStyle = ART.kingyoSilk;
      g.lineWidth = 3;
      g.globalAlpha = 0.5;
      g.beginPath();
      for (var i = 0; i < 4; i++) {
        g.moveTo(430 + i * 34, 246);
        g.quadraticCurveTo(470 + i * 30, 200 - i * 6, 520 + i * 22, 168 + i * 8);
      }
      g.stroke();
      // Body
      g.globalAlpha = 1;
      g.fillStyle = ART.kingyo;
      traceKingyoBody(g);
      g.fill();
      g.save();
      traceKingyoBody(g);
      g.clip();
      // Belly
      g.fillStyle = ART.kingyoBelly;
      g.beginPath();
      g.moveTo(330, 440);
      g.bezierCurveTo(380, 500, 470, 512, 540, 494);
      g.bezierCurveTo(500, 520, 420, 526, 360, 492);
      g.closePath();
      g.fill();
      // Scales
      g.strokeStyle = ART.kingyoFin;
      g.lineWidth = 4;
      g.globalAlpha = 0.55;
      g.beginPath();
      for (var row = 0; row < 5; row++) {
        for (var col = 0; col < 6; col++) {
          var sx = 452 + col * 30 + (row % 2) * 15, sy = 300 + row * 34;
          g.moveTo(sx + 14, sy);
          g.arc(sx, sy, 14, 0, Math.PI);
        }
      }
      g.stroke();
      // Back sheen
      g.fillStyle = ART.kingyoSilk;
      g.globalAlpha = 0.28;
      g.beginPath();
      g.ellipse(435, 285, 105, 35, 0, 0, TAU);
      g.fill();
      g.restore();
      // Gill & eye
      g.strokeStyle = ART.kingyoDeep;
      g.lineWidth = 8;
      g.lineCap = 'round';
      g.globalAlpha = 0.55;
      g.beginPath();
      g.moveTo(404, 268);
      g.bezierCurveTo(372, 320, 380, 410, 430, 470);
      g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = ART.kingyoEyeRing; g.beginPath(); g.arc(350, 326, 24, 0, TAU); g.fill();
      g.fillStyle = ART.koiEye; g.beginPath(); g.arc(348, 326, 15, 0, TAU); g.fill();
      g.fillStyle = ART.kingyoBelly; g.beginPath(); g.arc(343, 320, 4.5, 0, TAU); g.fill();
      g.restore();
    });
    return { w: w, h: h, fs: fs, body: body, silk: [ART.kingyo, ART.kingyoFin, ART.kingyoSilk] };
  }
  function kgHemX(rx, ry, y, t, h) {
    var dy = Math.abs(y - ry) / (h * 0.5);
    return rx - 24 - 0.36 * h * Math.pow(dy, 1.15) + 14 * Math.sin(y * 0.015 - t * 16) + 6 * Math.sin(y * 0.035 + t * 11);
  }
  function drawKingyo(ctx, t, k) {
    if (t <= 0 || t >= 1) return;
    var w = k.w, h = k.h, fs = k.fs;
    var u = seg(t, 0.04, 0.97);
    var e = 0.62 * u + 0.38 * u * u;
    var fx = -0.25 * w + e * 2.15 * w;
    var fy = h * 0.46 + Math.sin(u * 5.2) * h * 0.035;
    var tilt = -Math.cos(u * 5.2) * 0.12 - 0.06;

    var lx = (KG_MID[0] - KG_ROOT[0]) * fs, ly = (KG_ROOT[1] - KG_MID[1]) * fs;
    var rx = fx + lx * Math.cos(tilt) - ly * Math.sin(tilt);
    var ry = fy + lx * Math.sin(tilt) + ly * Math.cos(tilt);

    var left = [];
    for (var y = -36; y <= h + 36; y += 14) left.push(kgHemX(rx, ry, y, t, h), y);
    var makeLayer = function (scale, phase) {
      var out = [];
      for (var i = 0; i < left.length; i += 2) {
        var ly2 = left[i + 1], dy = Math.abs(ly2 - ry) / (h * 0.5);
        var wide = (32 + Math.min(180, w * 0.45) * Math.pow(dy, 0.8)) * scale + 18 * Math.sin(ly2 * 0.02 - t * 13 + phase);
        var x = left[i] + Math.max(6, wide);
        out.push(rx + (x - rx) * Math.min(1, dy * 3 + 0.15), ly2);
      }
      return out;
    };
    var right = makeLayer(1, 1.3);

    // Water ahead of veil hem
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w + 40, -36);
    for (var ci = 0; ci < left.length; ci += 2) ctx.lineTo(left[ci], left[ci + 1]);
    ctx.lineTo(w + 40, h + 36);
    ctx.closePath();
    ctx.clip();
    drawSea(ctx, w, h, ART.pondTop, ART.pondBottom, seg(t, 0, 0.07));
    ctx.strokeStyle = ART.pondLight;
    ctx.lineWidth = 1.8;
    for (var b = 0; b < 4; b++) {
      var age = (t * 3.2 + b * 0.25) % 1;
      var bx = fx + 120 * fs - age * 60 * fs + Math.sin(age * 12 + b) * 5;
      var by = fy - 60 * fs - age * 240 * fs;
      ctx.globalAlpha = 0.6 * (1 - age) * seg(t, 0.05, 0.12);
      ctx.beginPath(); ctx.arc(bx, by, (3.8 + b * 1.9) * (0.6 + age * 0.6), 0, TAU); ctx.stroke();
    }
    ctx.restore();

    // 3 layers of silk veil
    for (var L = 0; L < 3; L++) {
      var edge = L === 0 ? right : makeLayer(1 - L * 0.28, 1.3 + L * 2.1);
      ctx.fillStyle = k.silk[L];
      ctx.globalAlpha = L === 0 ? 0.72 : L === 1 ? 0.45 : 0.34;
      ctx.beginPath();
      ctx.moveTo(left[0], left[1]);
      for (var li = 2; li < left.length; li += 2) ctx.lineTo(left[li], left[li + 1]);
      for (var ri = edge.length - 2; ri >= 0; ri -= 2) ctx.lineTo(edge[ri], edge[ri + 1]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = ART.kingyoSilk;
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    for (var f = 1; f <= 4; f++) {
      var q = f / 5;
      for (var fi = 0; fi < left.length; fi += 2) {
        var x2 = left[fi] + (right[fi] - left[fi]) * q + 5 * Math.sin(left[fi + 1] * 0.03 + f * 1.7 - t * 9);
        if (fi === 0) ctx.moveTo(x2, left[fi + 1]); else ctx.lineTo(x2, left[fi + 1]);
      }
    }
    ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(left[0], left[1]);
    for (var hi = 2; hi < left.length; hi += 2) ctx.lineTo(left[hi], left[hi + 1]);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Goldfish body + paddling pectoral fin
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(tilt);
    ctx.scale(fs, fs);
    ctx.save();
    ctx.translate(10, 95);
    ctx.rotate((20 + Math.sin(t * 38) * 14) * DEG);
    ctx.fillStyle = ART.kingyoFin;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.ellipse(25, 1, 35, 13, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.translate(-KG_MID[0], -KG_MID[1]);
    drawCel(ctx, k.body);
    ctx.restore();
  }

  // --------------------------------------------------------------------------- 6. Ink Bloom (InkBloomScene.ts)
  var INK_CELL = 48;
  var INK_ATLAS = null;
  function getInkAtlas() {
    if (INK_ATLAS) return INK_ATLAS;
    var c = makeCanvas(INK_CELL * 3, INK_CELL);
    var g = c.getContext('2d');
    var h = INK_CELL / 2;
    var r0 = g.createRadialGradient(h, h, 0, h, h, h);
    r0.addColorStop(0, 'rgba(246,241,230,1)');
    r0.addColorStop(0.45, 'rgba(246,241,230,0.45)');
    r0.addColorStop(1, 'rgba(246,241,230,0)');
    g.fillStyle = r0; g.fillRect(0, 0, INK_CELL, INK_CELL);

    var r1 = g.createRadialGradient(INK_CELL + h, h, 0, INK_CELL + h, h, h);
    r1.addColorStop(0, 'rgba(246,241,230,1)');
    r1.addColorStop(0.25, 'rgba(246,241,230,0.92)');
    r1.addColorStop(1, 'rgba(246,241,230,0)');
    g.fillStyle = r1; g.fillRect(INK_CELL, 0, INK_CELL, INK_CELL);

    g.save();
    g.translate(INK_CELL * 2 + h, h);
    g.scale(1, 0.24);
    var r2 = g.createRadialGradient(0, 0, 0, 0, 0, h);
    r2.addColorStop(0, 'rgba(246,241,230,1)');
    r2.addColorStop(0.5, 'rgba(246,241,230,0.48)');
    r2.addColorStop(1, 'rgba(246,241,230,0)');
    g.fillStyle = r2; g.beginPath(); g.arc(0, 0, h, 0, TAU); g.fill();
    g.restore();
    INK_ATLAS = c;
    return c;
  }
  function makeInkKit(w, h, lite, dpr) {
    var mark = makeMarkKit(w, h, 0.48, 1.3, dpr);
    var rnd = seeded(8812);
    var n = mark.n, mid = Math.round(n * 0.46);
    var ix = mark.sx[mid], iy = mark.sy[mid];
    var data = [], step = lite ? 5 : 3;
    for (var i = 0; i <= n; i += step) {
      var far = Math.abs(i - mid) / Math.max(mid, n - mid);
      var prev = Math.max(0, i - 1), next = Math.min(n, i + 1);
      var tx = mark.sx[next] - mark.sx[prev], ty = mark.sy[next] - mark.sy[prev];
      var tm = Math.hypot(tx, ty) || 1;
      var nx = -ty / tm, ny = tx / tm, reach = mark.reach[i];
      var qs = lite ? 2 : 3;
      for (var q = 0; q < qs; q++) {
        var o = (rnd() - 0.5) * 1.3 * reach;
        var side = rnd() < 0.5 ? -1 : 1;
        var wisp = q === 2 && rnd() < 0.55;
        data.push(
          mark.sx[i] + nx * o,
          mark.sy[i] + ny * o,
          wisp ? reach * 2.5 : reach * (1.2 + rnd() * 0.9),
          0.2 + far * 0.27 + rnd() * 0.03,
          wisp ? Math.atan2(ty, tx) + (rnd() - 0.5) * 0.8 : rnd() * TAU,
          (nx * side + (tx / tm) * (rnd() - 0.5)) * (36 + rnd() * 82),
          (ny * side + (ty / tm) * (rnd() - 0.5)) * (36 + rnd() * 82) - 18,
          wisp ? 2 : rnd() < 0.5 ? 0 : 1
        );
      }
    }
    var sd = Math.min(2, dpr || getDpr());
    var layer = makeCanvas(w * sd, h * sd);
    return {
      w: w, h: h, mark: mark, atlas: getInkAtlas(), data: data, ix: ix, iy: iy,
      reach: Math.max(Math.hypot(ix, iy), Math.hypot(w - ix, iy), Math.hypot(ix, h - iy), Math.hypot(w - ix, h - iy)),
      layer: layer, lctx: layer.getContext('2d'), sd: sd,
    };
  }
  function drawInkBloom(ctx, t, k) {
    if (t <= 0 || t >= 1) return;
    var w = k.w, h = k.h, ix = k.ix, iy = k.iy;
    var clear = seg(t, 0.72, 1);
    var hole = clear > 0 ? Math.pow(clear, 1.6) * (k.reach + 50) : 0;

    var g = hole > 0 ? k.lctx : ctx;
    if (hole > 0) {
      g.setTransform(k.sd, 0, 0, k.sd, 0, 0);
      g.clearRect(0, 0, w, h);
    }
    drawSea(g, w, h, ART.seaTop, ART.seaBottom, seg(t, 0, 0.07));

    var fall = seg(t, 0.04, 0.2);
    if (fall > 0 && fall < 1) {
      var dy = -20 + (iy + 20) * fall * fall, stretch = 1 + fall * 1.6;
      g.save();
      g.translate(ix, dy);
      g.scale(1 / Math.sqrt(stretch), stretch);
      g.fillStyle = ART.foamBright;
      g.beginPath(); g.arc(0, 0, 5.5, 0, TAU); g.fill();
      g.restore();
    }
    var splash = seg(t, 0.2, 0.32);
    if (splash > 0 && splash < 1) {
      g.fillStyle = ART.foamBright;
      g.globalAlpha = 1 - splash;
      for (var d = 0; d < 7; d++) {
        var a = -Math.PI / 2 + (d - 3) * 0.42;
        var r = 24 * Math.sin(Math.PI * splash) + splash * 10;
        g.beginPath();
        g.arc(ix + Math.cos(a) * r * 1.35, iy + Math.sin(a) * r - 16 * Math.sin(Math.PI * splash), 2.4 * (1 - splash * 0.5), 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    g.strokeStyle = ART.foamBright;
    for (var q = 0; q < 3; q++) {
      var age = t - 0.2 - q * 0.06;
      if (age <= 0 || age > 0.52) continue;
      g.lineWidth = 2 - q * 0.45;
      g.globalAlpha = 0.38 * (1 - age / 0.52);
      g.beginPath(); g.arc(ix, iy, 10 + age * Math.max(w, h) * 0.78, 0, TAU); g.stroke();
    }
    g.globalAlpha = 1;

    if (hole > 0) {
      g.globalCompositeOperation = 'destination-out';
      var feather = 110, outer = hole + feather;
      var rg = g.createRadialGradient(ix, iy, 0, ix, iy, outer);
      rg.addColorStop(0, 'rgba(0,0,0,1)');
      rg.addColorStop(Math.min(0.99, hole / outer), 'rgba(0,0,0,1)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
      ctx.drawImage(k.layer, 0, 0, w, h);
    }

    var settle = ss(t, 0.46, 0.62);
    var go = seg(t, 0.68, 1);
    var crisp = settle * (1 - ss(t, 0.7, 0.84));
    var dd = k.data;
    for (var i = 0; i < dd.length; i += 8) {
      var sage = t - dd[i + 3];
      var sa = 0, sz = 0, sx = dd[i], sy = dd[i + 1], rot = dd[i + 4];
      if (sage > 0) {
        var eg = easeOutCubic(Math.min(1, sage / 0.16));
        sz = dd[i + 2] * (0.28 + 0.72 * eg) * (1 - 0.2 * settle);
        sa = 0.48 * Math.min(1, sage / 0.05) * (1 - settle * 0.85);
        rot += sage * 0.8;
      }
      if (go > 0) {
        var e2 = easeOutCubic(go);
        sx += dd[i + 5] * e2 * 1.4;
        sy += dd[i + 6] * e2 * 1.4;
        sz = dd[i + 2] * (1 + 2.2 * e2);
        sa = 0.28 * Math.min(1, go * 6) * Math.pow(1 - go, 1.8);
        rot += go * 1.5;
      }
      if (sz <= 1 || sa <= 0.005) continue;
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.translate(sx, sy);
      ctx.rotate(rot);
      ctx.drawImage(k.atlas, dd[i + 7] * INK_CELL, 0, INK_CELL, INK_CELL, -sz * 0.5, -sz * 0.5, sz, sz);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    drawMark(ctx, k.mark, 1, ss(t, 0.52, 0.64), 0, ss(t, 0.58, 0.67) * (1 - ss(t, 0.7, 0.8)), crisp);
  }

  var SCENES = {
    waveS: { label: 'Wave S', note: 'The S painted in one stroke, then the tide takes it.', duration: 2000, posterAt: 0.62, make: makeWaveKit, draw: drawWave },
    tide: { label: 'Tide', note: 'Four waves roll up the screen and pull back down.', duration: 1900, posterAt: 0.22, make: makeTideKit, draw: drawTide },
    twinKoi: { label: 'Twin koi', note: 'Two koi circle round each other into the S.', duration: 2200, posterAt: 0.56, make: makeTwinKoiKit, draw: drawTwinKoi },
    koiPond: { label: 'Koi pond', note: 'A red koi glides through petals; its wake opens the app.', duration: 2000, posterAt: 0.44, make: makePondKit, draw: drawPond },
    kingyo: { label: 'Kingyo', note: 'A goldfish\u2019s billowing veil tail sweeps across.', duration: 1900, posterAt: 0.44, make: makeKingyoKit, draw: drawKingyo },
    inkBloom: { label: 'Ink bloom', note: 'One drop of cream ink blooms outward into the S.', duration: 2100, posterAt: 0.39, make: makeInkKit, draw: drawInkBloom },
  };

  // --------------------------------------------------------------------------- Static-server template hydrator
  var APPLE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.5 2-3.6 2.1-3.7-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.9-1.7 0-3.3 1-4.2 2.5-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.3.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.8-1.1-2.8-4.2zM13.9 5.1c.7-.9 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/></svg>';
  var PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.2 2.6c-.3.3-.4.7-.4 1.2v16.4c0 .5.1.9.4 1.2l9.2-9.4zM14.6 13.2l2.6 2.6-11 6.3c-.4.2-.8.2-1.1.1zM17.2 8.2l-2.6 2.6L5.1 1.8c.3-.1.7-.1 1.1.1zM18.4 8.9l3 1.7c.9.5.9 1.3 0 1.8l-3 1.7-2.8-2.6z"/></svg>';

  function buildStoreButton(label, url, iconSvg) {
    var okUrl = typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null;
    var el = document.createElement(okUrl ? 'a' : 'span');
    el.className = okUrl ? 'store-btn' : 'store-btn is-soon';
    if (okUrl) { el.href = okUrl; el.rel = 'noopener'; }
    else { el.setAttribute('aria-disabled', 'true'); }
    el.innerHTML = iconSvg;
    var wrap = document.createElement('span');
    var sm = document.createElement('small');
    sm.textContent = okUrl ? 'Download on' : 'Coming soon';
    wrap.appendChild(sm);
    wrap.appendChild(document.createTextNode(label));
    el.appendChild(wrap);
    return el;
  }

  function hydrateStaticSite(onDone) {
    var fallback = {
      appName: 'Shionami',
      tagline: 'Your anime, beautifully kept.',
      description: 'Track every anime episode and manga chapter, collect hand-made animations, and share a profile that looks like you.',
      downloads: { ios: null, android: null },
    };
    var hasTokens = document.documentElement.innerHTML.indexOf('{{') >= 0;
    function apply(s) {
      var name = s.appName || fallback.appName;
      var low = name.toLowerCase();
      var tag = s.tagline || fallback.tagline;
      var desc = s.description || fallback.description;
      if (document.title.indexOf('{{') >= 0) {
        document.title = document.title
          .replace(/\{\{APP_NAME\}\}/g, name)
          .replace(/\{\{TAGLINE\}\}/g, tag)
          .replace(/\{\{TITLE\}\}/g, 'Nobody here yet');
      }
      var metas = document.querySelectorAll('meta[content*="{{"], link[href*="{{"]');
      for (var i = 0; i < metas.length; i++) {
        var m = metas[i], attr = m.hasAttribute('content') ? 'content' : 'href';
        m.setAttribute(attr, m.getAttribute(attr)
          .replace(/\{\{APP_NAME\}\}/g, name)
          .replace(/\{\{TAGLINE\}\}/g, tag)
          .replace(/\{\{DESCRIPTION\}\}/g, desc)
          .replace(/\{\{BASE_URL\}\}/g, 'https://shionami.app')
          .replace(/\{\{BASE_HOST\}\}/g, 'shionami.app'));
      }
      var slots = document.querySelectorAll('[data-store-buttons]');
      for (var j = 0; j < slots.length; j++) {
        var slot = slots[j];
        if (slot.textContent.indexOf('{{DOWNLOAD_BUTTONS}}') >= 0 || !slot.children.length) {
          slot.textContent = '';
          slot.appendChild(buildStoreButton('App Store', s.downloads && s.downloads.ios, APPLE_SVG));
          slot.appendChild(buildStoreButton('Google Play', s.downloads && s.downloads.android, PLAY_SVG));
        }
      }
      var textNodes = document.querySelectorAll('[data-app-wordmark], [data-app-text], [data-site-host], [data-site-desc]');
      for (var k = 0; k < textNodes.length; k++) {
        var node = textNodes[k];
        if (node.textContent.indexOf('{{') >= 0) {
          node.textContent = node.textContent
            .replace(/\{\{APP_NAME\}\}/g, node.hasAttribute('data-app-wordmark') ? low : name)
            .replace(/\{\{BASE_HOST\}\}/g, 'shionami.app')
            .replace(/\{\{DESCRIPTION\}\}/g, desc)
            .replace(/\{\{TAGLINE\}\}/g, tag);
        } else if (node.hasAttribute('data-app-wordmark')) {
          node.textContent = node.textContent.toLowerCase();
        }
      }
      if (onDone) onDone(s);
    }
    if (!hasTokens) {
      var wm = document.querySelectorAll('[data-app-wordmark]');
      for (var w = 0; w < wm.length; w++) wm[w].textContent = wm[w].textContent.toLowerCase();
      if (onDone) onDone(fallback);
      return;
    }
    // Immediate sync hydration prevents any visible flash of {{...}} on plain static servers.
    apply(fallback);
    if (window.fetch) {
      fetch('/site.json', { credentials: 'omit' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.appName) apply(j); })
        .catch(function () {});
    }
  }

  window.Shio = {
    ART: ART,
    math: {
      clamp01: clamp01, seg: seg, lerp: lerp, ss: ss,
      easeOutCubic: easeOutCubic, easeInOutSine: easeInOutSine,
      easeOutBack: easeOutBack, brushEase: brushEase, window4: window4, seeded: seeded,
    },
    quality: { get: getTier, mode: getMode, set: setTier, dpr: getDpr, onChange: onTierChange },
    loop: { add: addTask, sync: loopSync },
    mark: { make: makeMarkKit, draw: drawMark, drawSpray: drawSpray },
    koi: { looks: KOI_LOOKS, makeTrack: makeTrack, swimSpine: swimSpine, draw: drawKoi, makeLive: makeLiveKoi, stepLive: stepLiveKoi },
    petal: { draw: drawPetal },
    scenes: SCENES,
    site: { hydrate: hydrateStaticSite },
  };
})();
