(function(){'use strict';var Shio = window.Shio;
  // --------------------------------------------------------------------------- 2. Hero living water canvas
  var heroSec = document.getElementById('hero');
  var heroCanvas = document.getElementById('hero-water');
  var heroPointer = { x: 0, y: 0, active: false, idle: 0 };
  var heroScrollY = 0;

  function initHeroWater() {
    if (!heroCanvas || !heroCanvas.getContext) return;
    var ctx = heroCanvas.getContext('2d');
    var W = 0, H = 0, dpr = 1;
    var koiA = null, koiB = null;
    var petals = [], ripples = [];
    var time = 0;

    function addRipple(x, y, r0) {
      if (ripples.length > 18) ripples.shift();
      ripples.push({ x: x, y: y, r: r0 || 8, max: 78 + Math.random() * 55, a: 0.32 });
    }

    function setup() {
      var rect = heroSec.getBoundingClientRect();
      W = Math.max(320, rect.width);
      H = Math.max(440, rect.height);
      dpr = Shio.quality.dpr();
      heroCanvas.width = Math.round(W * dpr);
      heroCanvas.height = Math.round(H * dpr);

      var unit = Math.min(W, H);
      var kLen = Math.max(120, Math.min(240, unit * 0.27));
      var kW = kLen * 0.245;

      koiA = Shio.koi.makeLive({
        x: W * 0.24, y: H * 0.34, angle: 0.25,
        len: kLen, wmax: kW, speed: 34,
        look: Shio.koi.looks.indigoFoam, alpha: 0.62,
        orbitCx: W * 0.44, orbitCy: H * 0.44,
        orbitRx: W * 0.34, orbitRy: H * 0.24, orbitDir: 1,
        wanderPhase: 0.4,
      });
      koiB = Shio.koi.makeLive({
        x: W * 0.78, y: H * 0.66, angle: Math.PI + 0.3,
        len: kLen * 0.88, wmax: kW * 0.88, speed: 30,
        look: Shio.koi.looks.mistGold, alpha: 0.56,
        orbitCx: W * 0.56, orbitCy: H * 0.56,
        orbitRx: W * 0.33, orbitRy: H * 0.22, orbitDir: -1,
        wanderPhase: 2.3,
      });

      // Pre-warm natural S-curve swim posture for reduced-motion stills too
      for (var w = 0; w < 22; w++) {
        Shio.koi.stepLive(koiA, 0.06, W, H, null);
        Shio.koi.stepLive(koiB, 0.06, W, H, null);
      }

      var tier = Shio.quality.get();
      var pCount = tier === 'light' ? 8 : (W < 600 ? 11 : 17);
      var cols = [Shio.ART.petalPale, Shio.ART.petalMid, Shio.ART.petalDeep];
      var rnd = Shio.math.seeded(3091);
      petals = [];
      for (var i = 0; i < pCount; i++) {
        petals.push({
          x: rnd() * W,
          y: rnd() * H,
          s: 4.8 + rnd() * 5.6,
          vx: -10 - rnd() * 14,
          vy: 14 + rnd() * 18,
          rot: rnd() * 6.28,
          vr: (rnd() - 0.5) * 1.1,
          tilt: rnd() * 6.28,
          vt: 0.9 + rnd() * 1.2,
          ph: rnd() * 6.28,
          col: cols[i % 3],
          a: 0.42 + rnd() * 0.42,
        });
      }
      draw(0);
    }

    function drawWaveBand(yBase, amp1, amp2, freq1, freq2, speed, fill, rimColor, rimAlpha, parallax) {
      var shift = Shio.quality.get() === 'off' ? 0 : heroScrollY * parallax;
      var yb = yBase + shift;
      ctx.beginPath();
      ctx.moveTo(-10, H + 120);
      var step = W < 600 ? 18 : 14;
      for (var x = -10; x <= W + step; x += step) {
        var y = yb + Math.sin(x * freq1 + time * speed) * amp1 + Math.sin(x * freq2 - time * speed * 1.35) * amp2;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W + 20, H + 120);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      if (rimAlpha > 0) {
        ctx.beginPath();
        for (var rx = -10; rx <= W + step; rx += step) {
          var ry = yb + Math.sin(rx * freq1 + time * speed) * amp1 + Math.sin(rx * freq2 - time * speed * 1.35) * amp2;
          if (rx === -10) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
        }
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = rimAlpha;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    function draw(dt) {
      var tier = Shio.quality.get();
      var full = tier === 'full';
      time += dt;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Deep coastal water gradient
      var sea = ctx.createLinearGradient(0, 0, 0, H);
      sea.addColorStop(0, '#1A3B8A');
      sea.addColorStop(0.36, '#102152');
      sea.addColorStop(0.75, '#0B1026');
      sea.addColorStop(1, '#060B1D');
      ctx.fillStyle = sea;
      ctx.fillRect(0, 0, W, H);

      // Subtle moonlight sheen on the upper water
      var sheen = ctx.createRadialGradient(W * 0.5, H * 0.14, 0, W * 0.5, H * 0.18, Math.max(W, H) * 0.62);
      sheen.addColorStop(0, 'rgba(90, 162, 230, 0.24)');
      sheen.addColorStop(0.5, 'rgba(43, 71, 168, 0.1)');
      sheen.addColorStop(1, 'rgba(11, 16, 38, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, W, H);

      // Whisper-thin water surface contour lines
      var lineCount = full ? 7 : 4;
      ctx.strokeStyle = '#9ECBF4';
      ctx.lineWidth = 1;
      for (var li = 0; li < lineCount; li++) {
        var ly = (li + 0.6) * (H / (lineCount + 1.2));
        ctx.globalAlpha = 0.045 + (li % 2) * 0.02;
        ctx.beginPath();
        for (var lx = 0; lx <= W + 24; lx += 28) {
          var lyy = ly + Math.sin(lx * 0.008 + time * 0.45 + li * 1.4) * 9 + Math.cos(lx * 0.02 - time * 0.3 + li) * 3;
          if (lx === 0) ctx.moveTo(lx, lyy); else ctx.lineTo(lx, lyy);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Update & draw fading koi / touch ripples
      for (var ri = ripples.length - 1; ri >= 0; ri--) {
        var rp = ripples[ri];
        if (dt > 0) {
          rp.r += dt * 34;
          rp.a *= Math.pow(0.28, dt);
        }
        if (rp.r >= rp.max || rp.a < 0.01) { ripples.splice(ri, 1); continue; }
        ctx.strokeStyle = '#A6D0F5';
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = rp.a;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Two koi swimming beneath the surface (avoid cursor/finger)
      if (heroPointer.active && dt > 0) {
        heroPointer.idle += dt;
        if (heroPointer.idle > 2.6) heroPointer.active = false;
      }
      var beatA = (koiA.dist / (koiA.len * 0.96)) * Math.PI * 2;
      var beatB = (koiB.dist / (koiB.len * 0.96)) * Math.PI * 2;
      if (dt > 0) {
        beatA = Shio.koi.stepLive(koiA, dt, W, H, heroPointer, addRipple);
        beatB = Shio.koi.stepLive(koiB, dt, W, H, heroPointer, addRipple);
      }
      Shio.koi.draw(ctx, koiB.spine, koiB.wmax, beatB + 0.8, koiB.look, koiB.alpha, full);
      Shio.koi.draw(ctx, koiA.spine, koiA.wmax, beatA, koiA.look, koiA.alpha, full);

      // Soft translucent water veil so koi genuinely feel submerged under glass-calm water
      ctx.fillStyle = 'rgba(11, 20, 52, 0.24)';
      ctx.fillRect(0, 0, W, H);

      // Slow layered woodblock waves along the lower horizon
      var gFar = ctx.createLinearGradient(0, H * 0.68, 0, H);
      gFar.addColorStop(0, 'rgba(43, 71, 168, 0.44)');
      gFar.addColorStop(1, 'rgba(11, 16, 38, 0.8)');
      drawWaveBand(H * 0.77, 18, 7, 0.0042, 0.0105, 0.42, gFar, '#5AA2E6', 0.24, -0.05);

      var gMid = ctx.createLinearGradient(0, H * 0.76, 0, H);
      gMid.addColorStop(0, 'rgba(26, 48, 122, 0.72)');
      gMid.addColorStop(1, 'rgba(11, 16, 38, 0.96)');
      drawWaveBand(H * 0.84, 15, 6, 0.0054, 0.013, -0.52, gMid, '#9ECBF4', 0.28, -0.09);

      drawWaveBand(H * 0.91, 11, 5, 0.0062, 0.016, 0.62, '#0B1026', '#F4EFE2', 0.22, -0.14);

      // Floating notched sakura petals drifting diagonally down
      for (var pi = 0; pi < petals.length; pi++) {
        var pt = petals[pi];
        if (dt > 0) {
          pt.x += (pt.vx + Math.sin(time * 0.9 + pt.ph) * 14) * dt;
          pt.y += pt.vy * dt;
          pt.rot += pt.vr * dt;
          pt.tilt += pt.vt * dt;
          if (pt.y > H + 20) { pt.y = -18; pt.x = Math.random() * (W + 120); }
          if (pt.x < -30) { pt.x = W + 24; pt.y = Math.random() * H * 0.7; }
        }
        Shio.petal.draw(ctx, pt.x, pt.y, pt.s, pt.rot, pt.tilt, pt.col, pt.a);
      }
      ctx.globalAlpha = 1;
    }

    heroSec.addEventListener('pointermove', function (e) {
      var r = heroSec.getBoundingClientRect();
      heroPointer.x = e.clientX - r.left;
      heroPointer.y = e.clientY - r.top;
      heroPointer.active = true;
      heroPointer.idle = 0;
    }, { passive: true });
    heroSec.addEventListener('pointerdown', function (e) {
      var r = heroSec.getBoundingClientRect();
      heroPointer.x = e.clientX - r.left;
      heroPointer.y = e.clientY - r.top;
      heroPointer.active = true;
      heroPointer.idle = 0;
      if (Shio.quality.get() !== 'off') addRipple(heroPointer.x, heroPointer.y, 10);
    }, { passive: true });
    heroSec.addEventListener('pointerleave', function () { heroPointer.active = false; });

    setup();
    Shio.loop.add({
      el: heroSec,
      tick: function (dt) { draw(dt); },
    });
    Shio.quality.onChange(function () { setup(); });

    var rz = 0;
    window.addEventListener('resize', function () {
      clearTimeout(rz);
      rz = setTimeout(function () {
        var r = heroSec.getBoundingClientRect();
        if (Math.abs(r.width - W) > 20 || Math.abs(r.height - H) > 80) setup();
      }, 160);
}); } initHeroWater();})();
