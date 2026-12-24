/**
 * Painted textures for the intro film (film.js): sky, weathered paint and lettering, coach sides, brick, trees, grass,
 * steam. Everything is drawn here from noise and strokes; no picture files.
 */
export function makeTextures(THREE, rnd) {
  const canvas = (w, h) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  };
  const toTexture = (c, colour = true) => {
    const t = new THREE.CanvasTexture(c);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const smooth = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  // ---------- noise ----------
  const grid = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) grid[i] = rnd();
  function noise2(x, y) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi,
      u = fx * fx * (3 - 2 * fx),
      v = fy * fy * (3 - 2 * fy);
    const at = (a, b) => grid[((b & 255) << 8) | (a & 255)];
    const p = at(xi, yi),
      q = at(xi, yi + 1);
    const top = p + (at(xi + 1, yi) - p) * u,
      bot = q + (at(xi + 1, yi + 1) - q) * u;
    return top + (bot - top) * v;
  }
  function fbm(x, y, oct) {
    let s = 0,
      a = 0.5,
      n = 0;
    for (let o = 0; o < oct; o++) {
      s += a * noise2(x, y);
      n += a;
      a *= 0.5;
      const nx = x * 1.6 - y * 1.2 + 17.3;
      y = x * 1.2 + y * 1.6 + 5.1;
      x = nx;
    }
    return s / n;
  }

  // ---------- sky: dusk, the last light low in one direction, broken cloud seen in perspective ----------
  /** `sun` = azimuth (radians, atan2(z, x)) of the afterglow. */
  function sky(sun) {
    const w = 4096,
      h = 2048,
      c = canvas(w, h),
      g = c.getContext("2d"),
      img = g.createImageData(w, h / 2),
      d = img.data;
    const mix = (a, b, t) => [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
    ];
    const ZEN = [17, 25, 37],
      MID = [52, 68, 84],
      LOW_SUN = [196, 160, 128],
      LOW_FAR = [84, 96, 106],
      EDGE_SUN = [226, 164, 112],
      EDGE_FAR = [98, 104, 108];
    const sx = Math.cos(sun),
      sz = Math.sin(sun);
    for (let y = 0; y < h / 2; y++) {
      const el = (0.5 - (y + 0.5) / h) * Math.PI,
        dy = Math.sin(el),
        r = Math.cos(el);
      for (let x = 0; x < w; x++) {
        const az = ((x + 0.5) / w - 0.5) * 2 * Math.PI,
          dx = Math.cos(az) * r,
          dz = Math.sin(az) * r;
        const toSun = Math.pow(clamp01(0.5 + 0.5 * (dx * sx + dz * sz)), 2.2);
        const low = mix(LOW_FAR, LOW_SUN, toSun),
          edge = mix(EDGE_FAR, EDGE_SUN, toSun);
        let col =
          dy < 0.07
            ? mix(edge, low, smooth(0, 0.07, dy))
            : dy < 0.3
              ? mix(low, MID, smooth(0.05, 0.3, dy))
              : mix(MID, ZEN, smooth(0.22, 0.85, dy));
        if (dy < 0.75) {
          // a cloud deck overhead, seen in perspective: small and flat near the horizon
          const k = 1 / (dy + 0.085),
            px = dx * k * 0.62 + 31,
            pz = dz * k * 1.05 + 12;
          const n = fbm(px, pz, 6);
          const cover = smooth(0.5, 0.72, n) * smooth(0.0, 0.03, dy);
          if (cover > 0.002) {
            const lit = clamp01(0.5 + (n - fbm(px + sx * 0.22, pz + sz * 0.22, 4)) * 4.2);
            const dark = mix([44, 53, 64], [70, 66, 70], toSun),
              glow = mix([92, 98, 106], [214, 158, 122], Math.pow(toSun, 1.3));
            col = mix(
              col,
              mix(dark, glow, lit * (0.35 + 0.65 * smooth(0.55, 0.05, dy))),
              cover * 0.86,
            );
          }
        }
        const i = (y * w + x) * 4,
          j = rnd() - 0.5;
        d[i] = col[0] + j;
        d[i + 1] = col[1] + j;
        d[i + 2] = col[2] + j;
        d[i + 3] = 255;
      }
    }
    g.fillStyle = "#1c2020";
    g.fillRect(0, 0, w, h);
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 420; i++) {
      const y = Math.pow(rnd(), 1.2) * 560;
      g.fillStyle = `rgba(226,232,245,${(0.15 + 0.6 * rnd()) * (1 - y / 620)})`;
      const s = rnd() < 0.08 ? 2 : 1.2;
      g.fillRect(rnd() * w, y, s, s);
    }
    const t = toTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  }

  function moon() {
    const c = canvas(256, 256),
      g = c.getContext("2d"),
      img = g.createImageData(256, 256);
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        const u = (x - 128) / 124,
          v = (y - 128) / 124,
          r = Math.hypot(u, v);
        const seas = smooth(0.46, 0.62, fbm(u * 1.7 + 9, v * 1.7 + 4, 5));
        const l = (244 - 62 * seas - 26 * fbm(u * 9, v * 9, 3)) * (1 - 0.18 * r * r);
        const i = (y * 256 + x) * 4;
        img.data.set([l, l * 0.965, l * 0.88, 255 * (1 - smooth(0.965, 1, r))], i);
      }
    g.putImageData(img, 0, 0);
    return toTexture(c);
  }

  // ---------- paint, dirt and lettering ----------
  /** Soot from above, dust from below, rain streaks, blotches: what a working engine looks like. */
  function dirty(g, x0, y0, w, h, amount) {
    const img = g.getImageData(x0, y0, w, h),
      d = img.data;
    const seed = rnd() * 200;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const blot = fbm(x / 60 + seed, y / 60, 5) - 0.5,
          streak = Math.max(0, fbm(x / 5 + seed, y / 190 + seed, 3) - 0.52) * (0.4 + (0.6 * y) / h);
        const dust = Math.pow(y / h, 5) * (0.5 + 0.8 * fbm(x / 26, y / 26 + seed, 4)) * 0.75;
        const soot = Math.pow(1 - y / h, 4) * 0.35;
        const k = 1 + amount * (blot * 0.75 - streak * 1.5 - soot);
        const u = clamp01(amount * dust);
        d[i] = d[i] * k * (1 - u) + 74 * u;
        d[i + 1] = d[i + 1] * k * (1 - u) + 64 * u;
        d[i + 2] = d[i + 2] * k * (1 - u) + 52 * u;
      }
    g.putImageData(img, x0, y0);
  }
  function rounded(g, x, y, w, h, r) {
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.stroke();
  }
  function rivets(g, x0, y0, x1, y1, step, r = 2.2) {
    const L = Math.hypot(x1 - x0, y1 - y0),
      n = Math.max(1, Math.round(L / step));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n,
        y = y0 + ((y1 - y0) * i) / n;
      g.fillStyle = "rgba(0,0,0,.42)";
      g.beginPath();
      g.arc(x + 0.8, y + 1, r, 0, 7);
      g.fill();
      g.fillStyle = "rgba(255,255,255,.2)";
      g.beginPath();
      g.arc(x - 0.5, y - 0.7, r * 0.6, 0, 7);
      g.fill();
    }
  }
  const lettering = (g, text, x, y, px, spacing) => {
    g.font = `bold ${px}px Georgia, "Times New Roman", serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.letterSpacing = `${spacing}px`;
    g.fillStyle = "#1a0b06";
    g.fillText(text, x + px * 0.05, y + px * 0.055);
    g.fillStyle = "#7c2416";
    g.fillText(text, x + px * 0.03, y + px * 0.03);
    g.fillStyle = "#c9a458";
    g.fillText(text, x, y);
  };

  /** A steel plate in engine green with lining and, if given, lettering. */
  function plate(w, h, o = {}) {
    const c = canvas(w, h),
      g = c.getContext("2d");
    g.fillStyle = o.base ?? "#23422f";
    g.fillRect(0, 0, w, h);
    if (o.seams)
      for (const f of o.seams) {
        g.fillStyle = "rgba(0,0,0,.45)";
        g.fillRect(w * f, 0, 2, h);
        rivets(g, w * f - 9, 12, w * f - 9, h - 12, 17);
        rivets(g, w * f + 11, 12, w * f + 11, h - 12, 17);
      }
    rivets(g, 9, 9, w - 9, 9, 17);
    rivets(g, 9, h - 9, w - 9, h - 9, 17);
    rivets(g, 9, 9, 9, h - 9, 17);
    rivets(g, w - 9, 9, w - 9, h - 9, 17);
    if (o.lining) {
      const m = o.lining;
      g.strokeStyle = "#0c100d";
      g.lineWidth = 13;
      rounded(g, m, m, w - 2 * m, h - 2 * m, 26);
      g.strokeStyle = "#b59a5c";
      g.lineWidth = 2.6;
      rounded(g, m + 8, m + 8, w - 2 * m - 16, h - 2 * m - 16, 20);
      rounded(g, m - 8, m - 8, w - 2 * m + 16, h - 2 * m + 16, 32);
    }
    if (o.text) lettering(g, o.text, w / 2, h * (o.textY ?? 0.5), o.px, o.spacing ?? 6);
    dirty(g, 0, 0, w, h, o.dirt ?? 1);
    return toTexture(c);
  }

  /** Tiling dirt for cylinders and castings (multiplies the paint) and the matching roughness. */
  function grime(w, h, strength, streaks = 1) {
    const c = canvas(w, h),
      g = c.getContext("2d"),
      img = g.createImageData(w, h);
    const r = canvas(w, h),
      gr = r.getContext("2d"),
      im2 = gr.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        // wraps by blending the two ends
        const f = x / w,
          n = fbm(x / 34, y / 34, 5) * (1 - f) + fbm((x - w) / 34, y / 34, 5) * f,
          s = fbm(x / 7, y / 110, 3) * (1 - f) + fbm((x - w) / 7, y / 110, 3) * f;
        const l =
          255 *
          clamp01(
            1 - strength * (0.85 * smooth(0.42, 0.75, n) + 0.55 * streaks * smooth(0.5, 0.8, s)),
          );
        const i = (y * w + x) * 4;
        img.data.set([l, l * 0.985, l * 0.96, 255], i);
        const q = 150 + 105 * smooth(0.35, 0.7, streaks ? n * 0.6 + s * 0.4 : n);
        im2.data.set([q, q, q, 255], i);
      }
    g.putImageData(img, 0, 0);
    gr.putImageData(im2, 0, 0);
    const map = toTexture(c),
      rough = toTexture(r, false);
    for (const t of [map, rough]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return { map, rough };
  }

  // ---------- coaches: compartment stock with doors, blinds, lamps and people ----------
  function coach(variant) {
    const w = 4096,
      h = 672,
      c = canvas(w, h),
      g = c.getContext("2d");
    const e = canvas(w, h),
      q = e.getContext("2d");
    q.fillStyle = "#000";
    q.fillRect(0, 0, w, h);
    g.fillStyle = "#4b1a17";
    g.fillRect(0, 0, w, h);
    const waist = 372;
    g.fillStyle = "#b5a37c";
    g.fillRect(0, 44, w, waist - 44);
    g.fillStyle = "#3a1412";
    g.fillRect(0, 0, w, 44);
    const N = 8,
      cw = w / N;
    const bead = (x, y0, y1) => {
      g.fillStyle = "rgba(0,0,0,.45)";
      g.fillRect(x + 3, y0, 3, y1 - y0);
      g.fillStyle = "rgba(255,235,200,.16)";
      g.fillRect(x - 1, y0, 2, y1 - y0);
      g.fillStyle = "#7d5c2c";
      g.fillRect(x, y0, 3, y1 - y0);
    };
    const pane = (x, y, pw, ph, lamp, o) => {
      g.fillStyle = "#2c130c";
      g.beginPath();
      g.roundRect(x - 9, y - 9, pw + 18, ph + 18, 16);
      g.fill();
      const paint = (k, day) => {
        k.save();
        k.beginPath();
        k.roundRect(x, y, pw, ph, 9);
        k.clip();
        const b = lamp;
        const gr = k.createRadialGradient(
          x + o.lx * pw,
          y + 8,
          6,
          x + o.lx * pw,
          y + 30,
          ph * 1.25,
        );
        const s = (r, gg, bb, m) =>
          `rgb(${Math.round(r * b * m)},${Math.round(gg * b * m)},${Math.round(bb * b * m)})`;
        gr.addColorStop(0, s(255, 222, 160, 1));
        gr.addColorStop(0.35, s(226, 160, 88, 1));
        gr.addColorStop(1, s(120, 66, 34, 1));
        k.fillStyle = gr;
        k.fillRect(x, y, pw, ph);
        // the far wall: panelling and a luggage net
        k.fillStyle = `rgba(48,20,10,${day ? 0.5 : 0.55})`;
        k.fillRect(x, y + ph * 0.62, pw, ph * 0.4);
        k.fillStyle = "rgba(60,30,14,.55)";
        k.fillRect(x, y + ph * 0.2, pw, 6);
        if (o.person) {
          const px = x + pw * o.px,
            py = y + ph * 0.52,
            r = 23;
          k.fillStyle = "#23120c";
          k.beginPath();
          k.ellipse(px, py, r * 0.82, r, 0, 0, 7);
          k.fill();
          k.beginPath();
          k.moveTo(px - r * 2.1, y + ph);
          k.quadraticCurveTo(px - r * 1.9, py + r * 1.25, px, py + r * 0.95);
          k.quadraticCurveTo(px + r * 1.9, py + r * 1.25, px + r * 2.1, y + ph);
          k.fill();
          if (o.person === 2) {
            k.fillRect(px - r * 1.5, py - r * 0.72, r * 3, 6);
            k.beginPath();
            k.roundRect(px - r * 0.85, py - r * 1.75, r * 1.7, r * 1.1, 8);
            k.fill();
          } else if (o.person === 3) {
            k.beginPath();
            k.ellipse(px, py - r * 0.7, r * 1.75, r * 0.5, -0.12, 0, 7);
            k.fill();
          }
        }
        if (o.blind > 0) {
          k.fillStyle = `rgb(${Math.round(150 * b)},${Math.round(106 * b)},${Math.round(56 * b)})`;
          k.fillRect(x, y, pw, ph * o.blind);
          k.fillStyle = "rgba(40,20,10,.7)";
          k.fillRect(x, y + ph * o.blind - 4, pw, 4);
        }
        k.restore();
      };
      paint(g, true);
      paint(q, false);
      // the frame of a drop-light
      g.strokeStyle = "rgba(60,28,14,.9)";
      g.lineWidth = 5;
      g.strokeRect(x + 3, y + 3, pw - 6, ph - 6);
    };
    for (let i = 0; i < N; i++) {
      const x = i * cw;
      const lamp = rnd() < 0.14 ? 0.12 : 0.62 + rnd() * 0.36;
      const mk = () => ({
        lx: 0.2 + rnd() * 0.6,
        px: 0.3 + rnd() * 0.4,
        person: rnd() < 0.42 ? 1 + Math.floor(rnd() * 3) : 0,
        blind: rnd() < 0.3 ? 0.2 + rnd() * 0.45 : 0,
      });
      const dw = 150,
        dx = x + cw / 2 - dw / 2;
      pane(x + 34, 104, 118, 212, lamp, mk());
      pane(dx + 22, 104, dw - 44, 212, lamp, mk());
      pane(x + cw - 152, 104, 118, 212, lamp, mk());
      bead(x, 44, h - 26);
      // door
      g.strokeStyle = "rgba(10,3,2,.85)";
      g.lineWidth = 5;
      g.strokeRect(dx, 52, dw, h - 86);
      bead(dx - 14, waist, h - 30);
      bead(dx + dw + 10, waist, h - 30);
      for (const hy of [150, 400, 560]) {
        g.fillStyle = "#1a0d09";
        g.fillRect(dx - 8, hy, 14, 26);
      }
      g.fillStyle = "#c9a458";
      g.beginPath();
      g.arc(dx + dw - 18, waist + 40, 7, 0, 7);
      g.fill();
      g.fillRect(dx + dw + 20, waist - 20, 7, 100); // grab rail
      const cls = variant === 0 && i < 3 ? "1" : "3";
      lettering(g, cls, dx + dw / 2, waist + 120, 66, 0);
    }
    g.fillStyle = "#7d5c2c";
    g.fillRect(0, waist - 5, w, 5);
    g.fillRect(0, waist + 62, w, 3);
    g.fillRect(0, 44, w, 3);
    lettering(g, "IRON & STEAM RAILWAY", w / 2, 23, 32, 22);
    dirty(g, 0, waist, w, h - waist, 0.95);
    dirty(g, 0, 0, w, 96, 0.8);
    return { map: toTexture(c), glow: toTexture(e) };
  }

  // ---------- masonry, slate ----------
  function brick(w, h, bw, bh, tones, mortar) {
    const c = canvas(w, h),
      g = c.getContext("2d");
    g.fillStyle = mortar;
    g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += bh, r++)
      for (let x = (r % 2) * (-bw / 2); x < w; x += bw) {
        const t = tones[Math.floor(rnd() * tones.length)],
          v = 0.78 + rnd() * 0.36;
        g.fillStyle = `rgb(${t[0] * v},${t[1] * v},${t[2] * v})`;
        g.fillRect(
          x + 1 + rnd() * 0.8,
          y + 1 + rnd() * 0.8,
          bw - 2 - rnd() * 0.8,
          bh - 2 - rnd() * 0.8,
        );
      }
    return { c, g };
  }

  // ---------- plants ----------
  /** A spruce drawn branch by branch, against the light. */
  function spruce() {
    const w = 512,
      h = 1024,
      c = canvas(w, h),
      g = c.getContext("2d");
    const lean = (rnd() - 0.5) * 14;
    g.lineCap = "round";
    g.strokeStyle = "#15130f";
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(w / 2, h);
    g.lineTo(w / 2 + lean, 30);
    g.stroke();
    const gap = 0.5 + rnd() * 0.3;
    for (let y = 26; y < h - 46; y += 5 + rnd() * 6) {
      const f = y / h;
      const reach =
        (12 + 205 * Math.pow(f, 0.86)) * (0.62 + 0.38 * Math.sin(y * 0.055 * gap + rnd()) ** 2);
      for (const s of [-1, 1]) {
        if (rnd() < 0.07) continue;
        const L = reach * (0.55 + rnd() * 0.5),
          x0 = w / 2 + lean * (1 - f),
          drop = 8 + L * (0.24 + rnd() * 0.2),
          lift = L * 0.12;
        const at = (t) => [x0 + s * L * t, y + drop * t - lift * t * t * t];
        const v = rnd();
        g.strokeStyle = `rgb(${16 + v * 15},${24 + v * 18},${20 + v * 12})`;
        g.lineWidth = 1.6;
        const n = Math.ceil(L / 4);
        for (let k = 0; k <= n; k++) {
          const t = k / n,
            [px, py] = at(t),
            len = (4 + 13 * (1 - t * 0.55)) * (0.6 + rnd() * 0.7);
          g.beginPath();
          g.moveTo(px, py);
          g.lineTo(px + s * len * 0.55, py + len * (0.55 + rnd() * 0.4));
          g.moveTo(px, py);
          g.lineTo(px + s * len * 0.75, py - len * 0.12);
          g.stroke();
        }
      }
    }
    return toTexture(c);
  }
  /** A broad tree: branches that fork, leaves in clumps. */
  function broadleaf(bare) {
    const w = 1024,
      h = 1024,
      c = canvas(w, h),
      g = c.getContext("2d");
    g.lineCap = "round";
    const leaves = [];
    const grow = (x, y, a, len, wd, depth) => {
      const x1 = x + Math.cos(a) * len,
        y1 = y + Math.sin(a) * len;
      g.strokeStyle = "#171410";
      g.lineWidth = wd;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(
        x + Math.cos(a + 0.2) * len * 0.5,
        y + Math.sin(a + 0.2) * len * 0.5,
        x1,
        y1,
      );
      g.stroke();
      if (depth <= 4) leaves.push([x1, y1], [(x + x1) / 2, (y + y1) / 2]);
      if (depth === 0) return;
      const n = depth > 4 ? 3 : 2 + (rnd() < 0.5 ? 1 : 0);
      for (let i = 0; i < n; i++)
        grow(
          x1,
          y1,
          a + (i - (n - 1) / 2) * (0.5 + rnd() * 0.3) + (rnd() - 0.5) * 0.35,
          len * (0.66 + rnd() * 0.16),
          wd * 0.66,
          depth - 1,
        );
    };
    grow(w / 2, h, -Math.PI / 2, 190, 30, 6);
    if (!bare) {
      // a full crown, wider low down, with holes where the sky shows through
      const s = rnd() * 90;
      for (let i = 0; i < 900; i++) {
        const v = rnd(),
          y = 110 + v * 640,
          half = 330 * Math.pow(Math.sin(Math.PI * (0.1 + 0.78 * v)), 0.7),
          x = w / 2 + (rnd() * 2 - 1) * half;
        if (fbm(x / 90 + s, y / 90, 3) > 0.42) leaves.push([x, y]);
      }
    }
    if (!bare)
      for (const [x, y] of leaves)
        for (let i = 0; i < 26; i++) {
          const v = rnd(),
            r = Math.sqrt(rnd()) * 44,
            a = rnd() * 7;
          g.fillStyle = `rgba(${20 + v * 20},${26 + v * 20},${18 + v * 10},.95)`;
          g.beginPath();
          g.ellipse(
            x + Math.cos(a) * r,
            y + Math.sin(a) * r * 0.8,
            3 + rnd() * 4,
            2 + rnd() * 2.5,
            rnd() * 3,
            0,
            7,
          );
          g.fill();
        }
    return toTexture(c);
  }
  function tuft(dry) {
    const c = canvas(256, 256),
      g = c.getContext("2d");
    g.lineCap = "round";
    for (let i = 0; i < 74; i++) {
      const foot = 256 - Math.pow(rnd(), 2) * 26,
        x = 128 + (rnd() - 0.5) * 130,
        a = (x - 128) / 150 + (rnd() - 0.5) * 0.7,
        L = 70 + rnd() * 165,
        v = 0.55 + rnd() * 0.6;
      g.strokeStyle = dry
        ? `rgb(${128 * v},${112 * v},${74 * v})`
        : `rgb(${96 * v},${108 * v},${62 * v})`;
      g.lineWidth = 1.4 + rnd() * 2;
      g.beginPath();
      g.moveTo(x, foot);
      g.quadraticCurveTo(x + a * L * 0.3, 256 - L * 0.65, x + a * L, 256 - L);
      g.stroke();
      if (dry && rnd() < 0.4) {
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(x + a * L, 256 - L);
        g.lineTo(x + a * (L - 20), 256 - L + 22);
        g.stroke();
      }
    }
    // darker towards the roots
    g.globalCompositeOperation = "source-atop";
    const deep = g.createLinearGradient(0, 256, 0, 120);
    deep.addColorStop(0, "rgba(26,28,18,.85)");
    deep.addColorStop(1, "rgba(26,28,18,0)");
    g.fillStyle = deep;
    g.fillRect(0, 0, 256, 256);
    return toTexture(c);
  }

  // ---------- steam: torn, lit billows out of noise ----------
  function billow() {
    const S = 256,
      c = canvas(S, S),
      g = c.getContext("2d"),
      img = g.createImageData(S, S),
      ox = rnd() * 200,
      oy = rnd() * 200;
    const dens = new Float32Array(S * S);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x - S / 2) / (S / 2),
          v = (y - S / 2) / (S / 2);
        const wx = fbm(u * 1.6 + ox, v * 1.6 + oy, 3) - 0.5,
          wy = fbm(u * 1.6 + oy, v * 1.6 + ox, 3) - 0.5;
        const n = 1 - Math.abs(2 * fbm(u * 2.4 + wx * 1.6 + ox, v * 2.4 + wy * 1.6 + oy, 5) - 1);
        const r = Math.hypot(u + wx * 0.5, v + wy * 0.5);
        dens[y * S + x] =
          clamp01((1 - r * 1.12) * 1.5) *
          clamp01(0.12 + 1.15 * n) *
          smooth(1, 0.8, Math.hypot(u, v));
      }
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const k = y * S + x,
          at = dens[k],
          up = dens[Math.max(0, y - 9) * S + Math.max(0, x - 6)];
        const l = 255 * clamp01(0.7 + (at - up) * 1.5);
        img.data.set([l, l, l, 255 * smooth(0.02, 0.85, at)], k * 4);
      }
    g.putImageData(img, 0, 0);
    return toTexture(c);
  }

  return {
    canvas,
    toTexture,
    fbm,
    sky,
    moon,
    plate,
    grime,
    dirty,
    lettering,
    coach,
    brick,
    spruce,
    broadleaf,
    tuft,
    billow,
  };
}
