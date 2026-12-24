/**
 * The intro film (Phase 105): three shots of the same train, at dusk.
 *   1. a viaduct over a lake: the lit train crosses under the moon;
 *   2. beside the track: the engine rushes past, rods and wheels flying, then the coaches;
 *   3. the station: headlight out of the dark, the engine brakes and stops. The last frame is framed exactly as the
 *      Phase 86 clip's, because the crest closes in on the engine there (`CLIP_ANCHOR` in src/ui/intro.ts).
 * `setUpFilm(ctx)` builds the sets on top of scene.js and returns `shoot(frame, fps)`, which gives a JPEG data URL.
 */
export const CUT_1 = 1.8;
export const CUT_2 = 3.9;
export const END = 7.2;
/** The "frame" that is the engine's portrait for the app icon. */
export const PORTRAIT = 3000;

import { makeTextures } from "./film-textures.js";

export function setUpFilm(ctx) {
  const {
    THREE,
    scene,
    camera,
    renderer,
    composer,
    E,
    WHEELS,
    M,
    phys,
    add,
    box,
    cylX,
    cylZ,
    rnd,
  } = ctx;
  const { puffs, CH, LAMP, TENDER, lights, W, H } = ctx;
  camera.far = 1500;
  camera.updateProjectionMatrix();

  const hash = (n) => {
    let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
  const noise = (x) => {
    const i = Math.floor(x),
      f = x - i,
      u = f * f * (3 - 2 * f);
    return hash(i) * (1 - u) + hash(i + 1) * u;
  };
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const smooth = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const canvasTexture = (w, h, draw) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };

  const tex = makeTextures(THREE, rnd);
  // ---------- sky: the last light is low in the north-east (between -z and +x), so every shot has a bright and a dark side
  const SUN = -0.95;
  const skyTex = tex.sky(SUN);
  scene.background = skyTex;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(skyTex).texture;
  const bloom = composer.passes.find((p) => p.strength !== undefined);
  bloom.strength = 0.16;
  bloom.radius = 0.35;
  bloom.threshold = 0.95;

  const glowTex = canvasTexture(256, 256, (g) => {
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, "rgba(255,255,255,.8)");
    gr.addColorStop(0.08, "rgba(255,255,255,.3)");
    gr.addColorStop(0.35, "rgba(255,255,255,.05)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
  });
  const glow = (color, size, opacity, parent, x, y, z) => {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        fog: false,
      }),
    );
    s.scale.set(size, size, 1);
    s.position.set(x, y, z);
    parent.add(s);
    return s;
  };

  // ---------- far hills: ridges that fade into the evening haze at their feet; the nearest carries forest ----------
  const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, fog: false, ...o });
  function ridge(radius, base, height, rough, top, foot, id, trees = 0) {
    const N = trees ? 9000 : 2400,
      LEVELS = 5;
    const pos = [],
      col = [],
      idx = [],
      A = new THREE.Color(top),
      B = new THREE.Color(foot),
      C = new THREE.Color();
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2,
        u = i / N;
      let h = 0,
        amp = 1,
        f = rough;
      for (let o = 0; o < 7; o++) {
        const n = noise(u * f + id * 100 + o * 17);
        h += amp * (o < 3 ? 1 - Math.pow(Math.abs(2 * n - 1), 1.3) : n);
        amp *= 0.46;
        f *= 2.17;
      }
      let y = base + height * h * 0.5;
      if (trees)
        y +=
          trees *
          (0.55 * noise(u * 520 + id * 9) +
            0.5 * noise(u * 1500 + id * 5) +
            0.75 * Math.pow(noise(u * 3300 + id * 3), 3));
      for (let l = 0; l < LEVELS; l++) {
        const k = l / (LEVELS - 1);
        pos.push(Math.cos(a) * radius, lerp(-24, y, k), Math.sin(a) * radius);
        C.copy(B).lerp(A, Math.pow(k, 0.8));
        // the side towards the light is a little warmer and paler
        const w = Math.pow(clamp01(0.5 + 0.5 * Math.cos(a + Math.PI - SUN)), 3);
        C.lerp(new THREE.Color(0x8c7768), 0.22 * w * (trees ? 0.4 : 1));
        col.push(C.r, C.g, C.b);
      }
      if (i < N)
        for (let l = 0; l < LEVELS - 1; l++) {
          const p = i * LEVELS + l,
            q = p + LEVELS;
          idx.push(p, p + 1, q, p + 1, q + 1, q);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, flat(0xffffff, { side: THREE.DoubleSide, vertexColors: true }));
    m.renderOrder = -5;
    return m;
  }
  const hills = new THREE.Group();
  hills.add(
    ridge(1150, -8, 118, 17, 0x59656c, 0x77797a, 1),
    ridge(800, -8, 72, 21, 0x434f55, 0x686c6e, 2),
    ridge(520, -8, 34, 24, 0x2d383b, 0x4f5759, 3, 3.2),
    ridge(300, -7, 11, 30, 0x171f1f, 0x2c3535, 4, 4.2),
  );
  hills.rotation.y = Math.PI; // the ends of the ridges meet where no shot looks
  scene.add(hills);

  // trees and people are painted cards that always turn to the camera
  const cards = [];
  function card(map, w, h, parent, x, y, z, tint = 0xffffff, o = {}) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0),
      new THREE.MeshBasicMaterial({
        map,
        color: tint,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        ...o,
      }),
    );
    m.position.set(x, y, z);
    if (rnd() < 0.5) m.scale.x = -1;
    parent.add(m);
    cards.push(m);
    return m;
  }
  const spruces = Array.from({ length: 5 }, () => tex.spruce());
  const broad = [tex.broadleaf(false), tex.broadleaf(false), tex.broadleaf(true)];
  const conifer = (parent, x, y, z, h, tint) =>
    card(spruces[Math.floor(rnd() * 5)], h * 0.5, h, parent, x, y, z, tint);
  const leafy = (parent, x, y, z, h, tint) =>
    card(broad[Math.floor(rnd() * 3)], h, h, parent, x, y, z, tint);

  // ---------- the train: rods on the engine, coaches with lit windows ----------
  const rods = [];
  for (const s of [-1, 1]) {
    const x = s * 0.97;
    add(cylZ(0.3, 1.0, 40), M.black, s * 1.0, 0.98, -2.05, E); // cylinder
    add(cylZ(0.31, 0.05, 40), M.brass, s * 1.0, 0.98, -1.56, E);
    const couple = add(box(0.05, 0.12, 2.62), M.steel, x, 1, -6.25, E);
    const main = add(box(0.05, 0.1, 1), M.steel, x + s * 0.07, 1, -4, E);
    const piston = add(cylZ(0.035, 1.1, 16), M.steel, x + s * 0.07, 0.98, -3, E);
    const cross = add(box(0.14, 0.22, 0.26), M.dsteel, x + s * 0.07, 0.98, -3.4, E);
    rods.push({ s, couple, main, piston, cross });
  }
  function turn(distance) {
    for (const [g, r] of WHEELS) g.rotation.x = distance / r;
    for (const { s, couple, main, piston, cross } of rods) {
      const a = distance / 1.0 + (s > 0 ? Math.PI / 2 : 0),
        dy = Math.cos(a) * 0.36,
        dz = Math.sin(a) * 0.36;
      couple.position.set(couple.position.x, 1 + dy, -6.25 + dz);
      const L = 1.75,
        py = 1 + dy,
        pz = -5.0 + dz,
        cz = pz + Math.sqrt(L * L - (py - 0.98) ** 2);
      main.scale.z = L;
      main.position.set(main.position.x, (py + 0.98) / 2, (pz + cz) / 2);
      main.rotation.x = Math.atan2(py - 0.98, cz - pz);
      cross.position.z = cz;
      piston.position.z = cz + 0.55;
    }
  }
  // ---------- a working engine: dull paint, soot, rivets, lettering, pipes, a crew ----------
  const boilerDirt = tex.grime(512, 512, 0.5),
    ironDirt = tex.grime(512, 512, 0.26, 0);
  Object.assign(M.green, {
    roughness: 0.62,
    clearcoat: 0.22,
    clearcoatRoughness: 0.45,
    map: boilerDirt.map,
    roughnessMap: boilerDirt.rough,
  });
  M.green.color.set(0x2c5a40);
  Object.assign(M.black, {
    roughness: 0.85,
    metalness: 0.25,
    clearcoat: 0.06,
    map: ironDirt.map,
    roughnessMap: ironDirt.rough,
  });
  M.black.color.set(0x191b1e);
  Object.assign(M.red, {
    roughness: 0.6,
    clearcoat: 0.2,
    clearcoatRoughness: 0.5,
    map: boilerDirt.map,
  });
  M.red.color.set(0x7d2319);
  Object.assign(M.brass, { roughness: 0.42, map: boilerDirt.map });
  M.brass.color.set(0xb08d48);
  Object.assign(M.copper, { roughness: 0.4, map: ironDirt.map });
  M.copper.color.set(0xa5623f);
  Object.assign(M.steel, { roughness: 0.5, map: ironDirt.map });
  M.steel.color.set(0xa3a7a8);
  Object.assign(M.dsteel, { roughness: 0.55, map: ironDirt.map });
  for (const m of [M.green, M.black, M.red, M.brass, M.copper, M.steel, M.dsteel])
    m.needsUpdate = true;
  // the lamp is an oil lamp: small, yellow, hardly any halo
  for (const c of E.children)
    if (c.isSprite) {
      c.scale.setScalar(0.62);
      c.material.opacity = 0.6;
    }
  M.lens.color.set(0xffe2ae);
  // smokebox door: two handles on one spindle, both hanging, instead of the crossed bars
  for (const c of E.children)
    if (
      c.geometry?.parameters?.width === 0.42 ||
      (c.geometry?.parameters?.width === 0.3 && c.geometry.parameters.height === 0.04)
    )
      c.visible = false;
  for (const [a, L, z] of [
    [-1.9, 0.25, -0.085],
    [-0.55, 0.22, -0.06],
  ]) {
    const h = add(
      box(L, 0.032, 0.022),
      M.dsteel,
      (Math.cos(a) * L) / 2,
      2.2 + (Math.sin(a) * L) / 2,
      z,
      E,
    );
    h.rotation.z = a;
    add(
      new THREE.SphereGeometry(0.03, 14, 10),
      M.dsteel,
      Math.cos(a) * L,
      2.2 + Math.sin(a) * L,
      z,
      E,
    );
  }
  const RIV = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), M.black, 900);
  let nr = 0;
  const rivetAt = (x, y, z) => RIV.setMatrixAt(nr++, new THREE.Matrix4().makeTranslation(x, y, z));
  for (let i = 0; i < 40; i++) for (const y of [0.9, 1.26]) rivetAt(-1.25 + i * 0.064, y, 0.083);
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      rivetAt(Math.cos(a) * 0.825, 2.2 + Math.sin(a) * 0.825, k ? -0.42 : -1.62);
    }
  for (const s of [-1, 1]) for (let i = 0; i < 130; i++) rivetAt(s * 1.325, 1.17, -0.1 - i * 0.07);
  RIV.count = nr;
  E.add(RIV);
  // buffer beam number, painted on either side of the hook
  {
    const c = tex.canvas(1024, 160),
      g = c.getContext("2d");
    g.font = "bold 100px Georgia, serif";
    g.textBaseline = "middle";
    g.textAlign = "center";
    for (const [t, x] of [
      ["N\u00ba", 372],
      ["1830", 676],
    ]) {
      g.fillStyle = "#170806";
      g.fillText(t, x + 6, 90);
      g.fillStyle = "#cdb37a";
      g.fillText(t, x, 84);
    }
    const pl = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.234),
      phys({ map: tex.toTexture(c), transparent: true, roughness: 0.7 }),
    );
    pl.position.set(-0.01, 1.09, 0.0875);
    E.add(pl);
  }
  // brake hose, lamp irons, steps, pipes along the boiler, sand boxes, whistle
  const pipe = (pts, r, mat) =>
    add(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          pts.map((p) => new THREE.Vector3(...p)),
          false,
          "catmullrom",
          0.3,
        ),
        60,
        r,
        8,
      ),
      mat,
      0,
      0,
      0,
      E,
    );
  pipe(
    [
      [-0.03, 1.3, 0.1],
      [-0.03, 1.4, 0.18],
      [-0.03, 1.2, 0.26],
      [-0.02, 0.78, 0.22],
    ],
    0.032,
    M.rubber,
  );
  for (const s of [-1, 1]) {
    pipe(
      [
        [s * 0.7, 2.0, -7.6],
        [s * 0.78, 1.86, -5.4],
        [s * 0.78, 1.84, -3.2],
        [s * 0.74, 1.78, -2.2],
        [s * 0.7, 1.5, -1.9],
      ],
      0.026,
      M.copper,
    );
    pipe(
      [
        [s * 0.74, 2.42, -7.6],
        [s * 0.76, 2.42, -4.2],
        [s * 0.72, 2.3, -3.6],
        [s * 0.76, 2.1, -3.55],
      ],
      0.02,
      M.copper,
    );
    add(box(0.3, 0.34, 0.42), M.black, s * 1.02, 1.52, -3.3, E);
    add(box(0.36, 0.04, 0.46), M.black, s * 1.02, 1.7, -3.3, E);
    for (const y of [0.45, 0.85]) add(box(0.3, 0.03, 0.34), M.black, s * 1.25, y, -9.4, E);
    add(box(0.05, 0.9, 0.05), M.black, s * 1.3, 0.85, -9.25, E);
    add(box(0.05, 0.9, 0.05), M.black, s * 1.3, 0.85, -9.55, E);
    add(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 8), M.steel, s * 1.33, 2.1, -9.98, E);
  }
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.26, 12), M.brass, 0.3, 3.2, -7.45, E);
  // cab sides with a real opening, and the men in it
  for (const c of [...E.children]) {
    const q = c.geometry?.parameters;
    if (q && q.height === 2 && q.depth === 2.2) c.visible = false;
  }
  const cabTex = tex.plate(640, 560, { lining: 46, text: "1830", px: 92, textY: 0.68, spacing: 4 });
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0);
    sh.lineTo(2.25, 0);
    sh.lineTo(2.25, 1.02);
    sh.quadraticCurveTo(1.35, 1.0, 1.32, 1.35);
    sh.quadraticCurveTo(1.35, 1.75, 1.75, 2.02);
    sh.lineTo(0, 2.02);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false });
    const uv = g.attributes.uv,
      ps = g.attributes.position;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, s < 0 ? 1 - ps.getX(i) / 2.25 : ps.getX(i) / 2.25, ps.getY(i) / 2.02);
    const m = add(
      g,
      phys({
        map: cabTex,
        roughness: 0.6,
        clearcoat: 0.2,
        clearcoatRoughness: 0.5,
        side: THREE.DoubleSide,
      }),
      s * 1.3,
      1.35,
      -7.7,
      E,
    );
    m.rotation.y = Math.PI / 2;
  }
  const cloth = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 });
  const skin = cloth(0xa9785a);
  /** A standing figure about `h` tall: legs, coat or skirt, arms, head, hat. `turn` = where it faces. */
  function figure(parent, x, y, z, h, turnTo, o) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = turnTo;
    g.scale.setScalar(h / 1.75);
    parent.add(g);
    const coat = cloth(o.coat),
      legs = cloth(o.legs ?? 0x1d1c1e);
    const lathe = (pts, mat, sx = 1, sz = 0.68) => {
      const m = add(
        new THREE.LatheGeometry(
          pts.map(([r, yy]) => new THREE.Vector2(r, yy)),
          24,
        ),
        mat,
        0,
        0,
        0,
        g,
      );
      m.scale.set(sx, 1, sz);
      return m;
    };
    if (o.skirt)
      lathe(
        [
          [0.33, 0.03],
          [0.29, 0.3],
          [0.2, 0.75],
          [0.135, 1.0],
          [0.14, 1.04],
        ],
        coat,
        1,
        0.9,
      );
    else
      for (const s of [-1, 1]) {
        const l = add(
          new THREE.CylinderGeometry(0.075, 0.06, 0.84, 12),
          legs,
          s * 0.09,
          0.42,
          s * 0.03,
          g,
        );
        l.rotation.x = s * 0.05;
        add(box(0.09, 0.07, 0.25), legs, s * 0.1, 0.035, 0.05, g);
      }
    lathe(
      o.skirt
        ? [
            [0.14, 1.0],
            [0.16, 1.16],
            [0.19, 1.34],
            [0.15, 1.44],
            [0.06, 1.5],
          ]
        : [
            [0.235, o.long ? 0.5 : 0.76],
            [0.2, 0.98],
            [0.205, 1.2],
            [0.225, 1.36],
            [0.17, 1.46],
            [0.065, 1.51],
          ],
      coat,
    );
    const limb = (a, b, r, mat) => {
      const A = new THREE.Vector3(...a),
        d = new THREE.Vector3(...b).sub(A),
        m = add(new THREE.CapsuleGeometry(r, d.length(), 4, 10), mat, 0, 0, 0, g);
      m.position.copy(A).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    };
    const hands = o.hands ?? [
      [-0.27, 0.86, 0.08],
      [0.27, 0.86, 0.06],
    ];
    hands.forEach((hd, i) => {
      const s = i ? 1 : -1,
        el = [
          s * 0.29 + (hd[0] - s * 0.27) * 0.4,
          1.12 + (hd[1] - 0.86) * 0.35,
          (hd[2] - 0.07) * 0.35 - 0.03,
        ];
      limb([s * 0.205, 1.38, 0], el, 0.052, coat);
      limb(el, hd, 0.043, coat);
      add(new THREE.SphereGeometry(0.045, 12, 8), skin, hd[0], hd[1] - 0.03, hd[2], g);
    });
    const head = add(new THREE.SphereGeometry(0.1, 20, 16), skin, 0, 1.62, 0.01, g);
    head.scale.set(0.84, 1.14, 0.98);
    add(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12), skin, 0, 1.52, 0, g);
    const hat = cloth(o.hatColor ?? 0x17171a);
    if (o.hat === "bowler") {
      add(new THREE.SphereGeometry(0.108, 20, 12, 0, 7, 0, 1.6), hat, 0, 1.68, 0, g);
      add(new THREE.CylinderGeometry(0.16, 0.16, 0.014, 24), hat, 0, 1.68, 0, g);
    } else if (o.hat === "cap") {
      add(new THREE.CylinderGeometry(0.115, 0.1, 0.07, 20), hat, 0, 1.72, 0, g);
      add(box(0.14, 0.012, 0.09), hat, 0, 1.69, 0.11, g);
    } else if (o.hat === "wide") {
      add(new THREE.CylinderGeometry(0.21, 0.22, 0.02, 28), hat, 0, 1.7, 0, g).rotation.x = 0.12;
      add(new THREE.CylinderGeometry(0.095, 0.11, 0.09, 20), hat, 0, 1.75, -0.01, g);
      add(new THREE.SphereGeometry(0.075, 12, 10), cloth(0x3a2416), 0, 1.6, -0.07, g);
    }
    return g;
  }
  const driver = figure(E, -1.1, 1.05, -9.2, 1.72, 0.12, {
    coat: 0x2f3b4a,
    hat: "cap",
    hands: [
      [-0.36, 1.1, 0.12],
      [0.2, 1.05, 0.25],
    ],
  });
  driver.rotation.z = 0.2; // leans out to see the line ahead
  const fireman = figure(E, 0.75, 1.0, -9.0, 1.7, -0.5, { coat: 0x4a4236, hat: "cap" });

  // coal on the tender, and its wheels
  {
    const coal = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.13),
      new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.55, flatShading: true }),
      520,
    );
    const e = new THREE.Euler(),
      q = new THREE.Quaternion();
    for (let i = 0; i < 520; i++) {
      const u = rnd() - 0.5,
        v = rnd() - 0.5,
        k = 0.6 + rnd();
      e.set(rnd() * 6, rnd() * 6, rnd() * 6);
      coal.setMatrixAt(
        i,
        new THREE.Matrix4().compose(
          new THREE.Vector3(
            u * 2.3,
            2.98 + 0.45 * (1 - 4 * u * u) * (1 - 2.6 * v * v) * rnd(),
            -12.4 + v * 4.3,
          ),
          q.setFromEuler(e),
          new THREE.Vector3(k, k, k),
        ),
      );
    }
    coal.castShadow = true;
    E.add(coal);
    const tank = tex.plate(1400, 532, {
      seams: [0.25, 0.5, 0.75],
      lining: 50,
      text: "IRON & STEAM",
      px: 118,
      spacing: 14,
    });
    const paint = phys({ map: tank, roughness: 0.62, clearcoat: 0.2, clearcoatRoughness: 0.5 });
    TENDER.material = [paint, paint, M.black, M.black, M.green, M.green];
    add(box(2.66, 0.07, 5.06), M.black, 0, 3.02, -12.6, E);
    add(box(2.5, 0.28, 5), M.black, 0, 1.0, -12.6, E);
    for (const z of [-10.9, -12.6, -14.3])
      for (const s of [-1, 1]) {
        add(box(0.12, 0.3, 0.34), M.black, s * 1.12, 0.5, z, E); // axle box, spring
        for (let k = 0; k < 4; k++)
          add(box(0.07, 0.035, 0.95 - k * 0.2), M.black, s * 1.12, 0.72 + k * 0.035, z, E);
      }
  }
  TENDER.position.y = 2.05;
  for (const z of [-10.9, -12.6, -14.3])
    for (const s of [-1, 1]) add(cylX(0.5, 0.12, 40), M.dsteel, s * 0.75, 0.5, z, E);
  const liveries = [0, 1, 2].map((v) => {
    const t = tex.coach(v);
    return phys({
      map: t.map,
      emissiveMap: t.glow,
      emissive: 0xffffff,
      emissiveIntensity: 1,
      roughness: 0.55,
      clearcoat: 0.08,
      clearcoatRoughness: 0.5,
    });
  });
  const side = {
    set emissiveIntensity(v) {
      for (const m of liveries) m.emissiveIntensity = v;
    },
  };
  const maroon = phys({ color: 0x3a1512, roughness: 0.6, map: ironDirt.map });
  const roofDirt = tex.grime(512, 512, 0.45);
  const roof = phys({ color: 0x6b6c69, roughness: 0.9, map: roofDirt.map });
  const COACH = 15.2;
  for (let c = 0; c < 5; c++) {
    const z = -16.2 - COACH * c - 7;
    add(
      box(2.7, 2.3, 14),
      [liveries[c % 3], liveries[c % 3], maroon, maroon, maroon, maroon],
      0,
      2.35,
      z,
      E,
    );
    const rf = add(
      new THREE.CylinderGeometry(1.95, 1.95, 14.3, 40, 1, false, -0.78, 1.56),
      roof,
      0,
      2.12,
      z,
      E,
    );
    rf.rotation.x = Math.PI / 2;
    rf.rotation.y = Math.PI;
    add(box(2.5, 0.2, 13.9), M.black, 0, 1.1, z, E);
    for (const s of [-1, 1]) {
      add(box(0.24, 0.035, 13), M.wood, s * 1.36, 0.92, z, E); // footboard
      for (const dz of [-1.6, 1.6]) {
        const rod = add(box(0.04, 0.04, 2.6), M.black, s * 0.95, 0.72, z + dz * 1.35, E);
        rod.rotation.x = (dz > 0 ? 1 : -1) * 0.2;
      }
      add(box(0.04, 0.04, 2.2), M.black, s * 0.95, 0.48, z, E);
    }
    add(cylZ(0.2, 1.7, 24), M.black, 0.35, 0.68, z, E); // gas tank
    for (let k = 0; k < 7; k++) {
      add(
        new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10),
        roof,
        (k % 2 ? 1 : -1) * 0.35,
        4.07,
        z - 6 + k * 2,
        E,
      );
      add(cylZ(0.075, 0.34, 12), roof, (k % 2 ? 1 : -1) * 0.35, 4.16, z - 6 + k * 2, E);
    }
    // bellows and bogie frames
    add(box(1.1, 2.1, 0.62), M.rubber, 0, 2.2, z + 7.3, E);
    for (const bz of [-4.9, 4.9])
      for (const s of [-1, 1]) {
        add(box(0.08, 0.2, 2.7), M.black, s * 0.98, 0.55, z + bz, E);
        for (const w of [-0.95, 0.95])
          add(box(0.14, 0.26, 0.26), M.black, s * 1.0, 0.48, z + bz + w, E);
      }
    for (const bz of [-4.9, 4.9])
      for (const w of [-0.95, 0.95])
        for (const s of [-1, 1]) add(cylX(0.46, 0.12, 36), M.dsteel, s * 0.75, 0.46, z + bz + w, E);
  }
  // the headlight's beam, seen from the side
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 0.1, 26, 48, 1, true).translate(0, 13, 0).rotateX(Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { k: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      vertexShader:
        "varying float l; varying vec3 n, v; void main(){ l = uv.y; n = normalize(normalMatrix*normal); vec4 e = modelViewMatrix*vec4(position,1.); v = normalize(-e.xyz); gl_Position = projectionMatrix*e; }",
      fragmentShader:
        "uniform float k; varying float l; varying vec3 n, v; void main(){ float f = abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(vec3(1.,.83,.58)*k*pow(f,2.2)*pow(1.-l,2.)*(.35+1./(1.+22.*l)), 1.); }",
    }),
  );
  beam.position.set(LAMP.x, LAMP.y, LAMP.z + 0.15);
  beam.rotation.x = 0.055;
  E.add(beam);

  // ---------- set 1: the viaduct over the lake ----------
  const setA = new THREE.Group();
  scene.add(setA);
  const WATER = -17;
  {
    const st = tex.brick(
      1024,
      1024,
      74,
      36,
      [
        [126, 112, 94],
        [112, 102, 90],
        [138, 120, 98],
        [98, 92, 84],
      ],
      "#4f473c",
    );
    tex.dirty(st.g, 0, 0, 1024, 1024, 0.7);
    const stoneTex = tex.toTexture(st.c);
    stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
    stoneTex.repeat.set(0.085, 0.085);
    const stone = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.95 });
    const span = 13,
      pier = 2.6,
      n = 18,
      x0 = -(n * span) / 2;
    const sh = new THREE.Shape();
    sh.moveTo(x0, WATER - 4);
    sh.lineTo(-x0, WATER - 4);
    sh.lineTo(-x0, -0.45);
    sh.lineTo(x0, -0.45);
    for (let i = 0; i < n; i++) {
      const r = (span - pier) / 2,
        c = x0 + span * (i + 0.5),
        hole = new THREE.Path();
      hole.moveTo(c - r, WATER - 3);
      hole.lineTo(c - r, -2.2 - r);
      hole.absarc(c, -2.2 - r, r, Math.PI, 0, true);
      hole.lineTo(c + r, WATER - 3);
      sh.holes.push(hole);
    }
    const wall = new THREE.Mesh(
      new THREE.ExtrudeGeometry(sh, { depth: 4.6, bevelEnabled: false, curveSegments: 20 }),
      stone,
    );
    wall.rotation.y = -Math.PI / 2;
    wall.position.set(2.3, 0, -30);
    setA.add(wall);
    for (const s of [-1, 1]) add(box(0.35, 0.95, n * span), stone, s * 2.35, 0.0, -30, setA);
    for (const s of [-1, 1]) add(box(0.6, 0.25, n * span), stone, s * 2.45, -0.6, -30, setA);
  }
  // the moon stands behind the viaduct, a little to the right of the middle
  const moon = new THREE.Mesh(
    new THREE.CircleGeometry(9.5, 64),
    flat(0xffffff, { map: tex.moon(), transparent: true }),
  );
  moon.position.set(640, 205, 40);
  moon.lookAt(-78, 0, -30);
  setA.add(moon);
  glow(0xd9d6cc, 120, 0.3, setA, 636, 205, 40);
  // the near shore frames the picture: reeds, spruces and an old tree
  for (let i = 0; i < 7; i++)
    conifer(setA, -50 + rnd() * 6, WATER - 1.5, -50 - rnd() * 6 + i * 0.9, 7 + rnd() * 6, 0x6a7270);
  leafy(setA, -46, WATER - 1, -4.5, 13, 0x6f7672);
  conifer(setA, -44, WATER - 1.5, -9.5, 7, 0x7a8280);
  // far shore under the hills
  const shore = ridge(135, WATER - 0.6, 3.2, 44, 0x20292a, 0x1c2526, 5, 1.6);
  shore.rotation.y = Math.PI;
  setA.add(shore);
  for (let i = 0; i < 70; i++) {
    const z = -190 + i * 5.2 + rnd() * 5;
    (rnd() < 0.7 ? conifer : leafy)(
      setA,
      138 + rnd() * 34,
      WATER + 0.4,
      z,
      6 + rnd() * 9,
      0xb9c2c2,
    );
  }

  // ---------- set 2 and 3: the ground beside the line ----------
  const land = new THREE.Group();
  scene.add(land);
  const grassTex = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = "#3b4030";
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 60000; i++) {
      const v = 0.5 + rnd() * 0.8,
        x = rnd() * 1024,
        y = rnd() * 1024,
        dry = tex.fbm(x / 128, y / 128, 4) > 0.52;
      g.strokeStyle = dry
        ? `rgba(${104 * v},${94 * v},${66 * v},.5)`
        : `rgba(${62 * v},${74 * v},${46 * v},.5)`;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 9, y - 3 - rnd() * 10);
      g.stroke();
    }
  });
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(110, 110);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: grassTex, color: new THREE.Color(1.9, 1.9, 1.75) }),
  );
  ground.position.set(0, -0.38, -60);
  ground.receiveShadow = true;
  land.add(ground);
  // real tufts beside the line, thick at the edge of the ballast
  for (const kind of [0, 1, 2]) {
    const dry = kind === 1,
      low = kind === 2; // short grass between the tufts
    const N = dry ? 1700 : low ? 9000 : 3600;
    const blades = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const nm = blades.attributes.normal;
    for (let i = 0; i < nm.count; i++) nm.setXYZ(i, 0, 1, 0);
    blades.setIndex([0, 2, 1, 2, 3, 1, 0, 1, 2, 2, 1, 3]); // seen from both sides, lit from above on both

    const tufts = new THREE.InstancedMesh(
      blades,
      new THREE.MeshLambertMaterial({ map: tex.tuft(dry), alphaTest: 0.3 }),
      N,
    );
    const q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const s = rnd() < 0.62 ? -1 : 1,
        x = s * (2.45 + Math.pow(rnd(), 1.8) * 17),
        z = 13 - Math.pow(rnd(), 1.35) * 75,
        k = (dry ? 0.5 : low ? 0.17 : 0.34) * (0.6 + rnd() * 0.9);
      e.set(0, (rnd() - 0.5) * 2.2, (rnd() - 0.5) * 0.2);
      tufts.setMatrixAt(
        i,
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, -0.42 - rnd() * 0.05, z),
          q.setFromEuler(e),
          new THREE.Vector3(k * (low ? 2.2 : 1.2), s > 0 && x < 9 ? k * 0.8 : k, k),
        ),
      );
      const v = 0.75 + rnd() * 0.5;
      tufts.setColorAt(i, c.setRGB(v, v, v * 0.95));
    }
    land.add(tufts);
  }
  // ballast: a bed of real stones near the camera
  const bed = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 320).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x4a4640, roughness: 1 }),
  );
  bed.position.set(0, -0.27, -120);
  bed.receiveShadow = true;
  scene.add(bed);
  const stones = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.055),
    new THREE.MeshStandardMaterial({ color: 0x8b8880, roughness: 1, flatShading: true }),
    26000,
  );
  {
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      col = new THREE.Color();
    for (let i = 0; i < 26000; i++) {
      const z = 14 - Math.pow(rnd(), 1.5) * 60;
      const x = (rnd() - 0.5) * 4.7;
      e.set(rnd() * 6, rnd() * 6, rnd() * 6);
      const s = 0.45 + rnd() * rnd() * 1.15;
      m.compose(
        new THREE.Vector3(x, -0.24 + rnd() * 0.05 - Math.max(0, Math.abs(x) - 1.7) * 0.18, z),
        q.setFromEuler(e),
        new THREE.Vector3(s, s * 0.8, s),
      );
      stones.setMatrixAt(i, m);
      // oil and brake dust darken the middle, rust the rails' sides
      const oil =
        1 -
        0.5 * Math.exp(-Math.pow(x / 0.42, 2)) -
        0.2 * Math.exp(-Math.pow((Math.abs(x) - 0.8) / 0.25, 2));
      const v = (0.42 + rnd() * 0.62) * oil,
        rust = rnd() * 0.16;
      stones.setColorAt(i, col.setRGB(v, v * (0.97 - rust * 0.6), v * (0.93 - rust)));
    }
  }
  stones.receiveShadow = true;
  scene.add(stones);
  // rails and sleepers go on into the distance (scene.js lays 90 m)
  for (const s of [-1, 1]) {
    add(box(0.075, 0.05, 300), M.rail, s * 0.75, -0.027, -160);
    add(box(0.075, 0.05, 120), M.rail, s * 0.75, -0.027, 70);
  }
  for (const s of [-1, 1]) add(box(0.03, 0.14, 420), M.railside, s * 0.75, -0.1, -90);
  // telegraph poles and wires
  const poles = new THREE.Group();
  land.add(poles);
  for (let i = 0; i < 9; i++) {
    const z = 12 - i * 24;
    add(new THREE.CylinderGeometry(0.09, 0.13, 7.4, 10), M.wood, -5.4, 3.3, z, poles);
    for (const y of [6.3, 5.7]) add(box(1.6, 0.1, 0.1), M.wood, -5.4, y, z, poles);
    for (const y of [6.38, 5.78])
      for (const dx of [-0.7, 0.7]) {
        const c = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(-5.4 + dx, y, z),
          new THREE.Vector3(-5.4 + dx, y - 1.1, z - 12),
          new THREE.Vector3(-5.4 + dx, y, z - 24),
        );
        poles.add(new THREE.Mesh(new THREE.TubeGeometry(c, 14, 0.012, 4), flat(0x0b0b0a)));
      }
  }
  // trees: groups, not a row; most of them well back
  for (let i = 0; i < 64; i++) {
    const s = i % 2 ? 1 : -1,
      z = 4 - rnd() * 190,
      far = 15 + Math.pow(rnd(), 0.8) * 60;
    const pale = clamp01((Math.hypot(far, z) - 20) / 170);
    const tint = new THREE.Color(0x8b9290).lerp(new THREE.Color(0xffffff), pale);
    (tex.fbm(z / 40 + s * 9, 3, 2) > 0.47 ? conifer : leafy)(
      land,
      s * far,
      -0.6,
      z,
      7 + rnd() * 8,
      tint,
    );
  }
  for (let i = 0; i < 40; i++) {
    const s = rnd() < 0.5 ? 1 : -1;
    (rnd() < 0.6 ? conifer : leafy)(
      land,
      s * (14 + rnd() * 60),
      -0.6,
      22 + rnd() * 90,
      7 + rnd() * 8,
      0xa9b0ae,
    );
  }

  // ---------- set 3: the station ----------
  const setC = new THREE.Group();
  scene.add(setC);
  {
    const RED = [
      [122, 66, 48],
      [108, 58, 44],
      [134, 78, 56],
      [94, 54, 44],
      [116, 72, 58],
    ];
    const wallOf = (w, h, u, v) => {
      const b = tex.brick(w, h, 32, 11, RED, "#6f655a");
      tex.dirty(b.g, 0, 0, w, h, 0.8);
      const t = tex.toTexture(b.c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(u, v);
      return t;
    };
    const flags = tex.brick(
      512,
      512,
      128,
      84,
      [
        [128, 124, 116],
        [118, 115, 108],
        [138, 133, 122],
      ],
      "#55524c",
    );
    tex.dirty(flags.g, 0, 0, 512, 512, 0.9);
    const paving = tex.toTexture(flags.c);
    paving.wrapS = paving.wrapT = THREE.RepeatWrapping;
    paving.repeat.set(2.4, 36);
    const top = new THREE.MeshStandardMaterial({ map: paving, roughness: 0.82 });
    const edge = new THREE.MeshStandardMaterial({ map: wallOf(1024, 128, 24, 1), roughness: 0.95 });
    const LEN = 96,
      ZC = -22;
    add(box(6, 1.1, LEN), [edge, edge, top, edge, edge, edge], 5.15, 0.3, ZC, setC);
    // stone coping, worn, with joints
    for (let i = 0; i < 80; i++)
      add(
        box(0.42, 0.09, 1.185),
        new THREE.MeshStandardMaterial({
          color: new THREE.Color().setScalar(0.3 + rnd() * 0.12),
          roughness: 0.9,
        }),
        2.32 + (rnd() - 0.5) * 0.015,
        0.845 + (rnd() - 0.5) * 0.008,
        25.4 - i * 1.2,
        setC,
      );

    // ---- the building: brick, sash windows with stone sills, doors, posters
    const face = tex.brick(4096, 560, 28, 9.5, RED, "#6f655a");
    const fc = tex.canvas(4096, 560),
      fg = fc.getContext("2d");
    fg.fillStyle = "#000";
    fg.fillRect(0, 0, 4096, 560);
    const g = face.g;
    const sash = (x, y, w, h, lit) => {
      g.fillStyle = "#a59a86";
      g.beginPath();
      g.moveTo(x - 14, y + 8);
      g.quadraticCurveTo(x + w / 2, y - 42, x + w + 14, y + 8);
      g.lineTo(x + w + 14, y + h);
      g.lineTo(x - 14, y + h);
      g.fill();
      g.fillRect(x - 20, y + h, w + 40, 14);
      g.fillStyle = "#d3cbb8";
      g.fillRect(x - 3, y - 3, w + 6, h + 6);
      for (const k of [g, fg]) {
        const gr = k.createRadialGradient(
          x + w * 0.55,
          y + h * 0.2,
          4,
          x + w * 0.5,
          y + h * 0.35,
          h * 0.95,
        );
        gr.addColorStop(0, `rgb(${250 * lit},${204 * lit},${134 * lit})`);
        gr.addColorStop(0.5, `rgb(${196 * lit},${132 * lit},${70 * lit})`);
        gr.addColorStop(1, `rgb(${96 * lit + 8},${56 * lit + 9},${30 * lit + 11})`);
        k.fillStyle = gr;
        k.fillRect(x, y, w, h);
        k.fillStyle = `rgba(${120 * lit},${84 * lit},${50 * lit},.8)`; // net curtain
        k.fillRect(x, y + h * 0.55, w, h * 0.45);
      }
      for (const k of [g, fg]) {
        k.fillStyle = k === g ? "#cfc6b2" : "#000";
        for (const f of [0.333, 0.666]) k.fillRect(x + w * f - 2, y, 4, h);
        for (const f of [0.25, 0.75]) k.fillRect(x, y + h * f - 2, w, 4);
        k.fillRect(x, y + h * 0.5 - 4, w, 8);
      }
    };
    for (let i = 0; i < 9; i++) {
      const x = 130 + i * 445;
      if (i % 3 === 1) {
        // a door: green, panelled, with a lit fanlight
        g.fillStyle = "#a59a86";
        g.fillRect(x - 16, 96, 152, 464);
        g.fillStyle = "#27392f";
        g.fillRect(x, 176, 120, 384);
        g.strokeStyle = "#17231d";
        g.lineWidth = 5;
        for (const [px, py, pw, ph] of [
          [12, 190, 42, 150],
          [66, 190, 42, 150],
          [12, 366, 42, 170],
          [66, 366, 42, 170],
        ])
          g.strokeRect(x + px, py, pw, ph);
        for (const k of [g, fg]) {
          k.fillStyle = "#b9824a";
          k.fillRect(x, 112, 120, 54);
        }
      } else {
        sash(x, 130, 118, 250, i % 4 === 3 ? 0.14 : 0.8);
        // enamel signs and posters between the windows
        const px = x + 190;
        const [bg, ink, words] = [
          ["#5d1f18", "#d8c59a", ["TEA", "ROOMS"]],
          ["#cbbf9f", "#33261c", ["TIME", "TABLE"]],
          ["#1f3a4c", "#d8c59a", ["PARCELS", "OFFICE"]],
        ][i % 3];
        g.fillStyle = bg;
        g.fillRect(px, 190, 132, 176);
        g.strokeStyle = "#2a2018";
        g.lineWidth = 5;
        g.strokeRect(px, 190, 132, 176);
        g.fillStyle = ink;
        g.font = "bold 28px Georgia, serif";
        g.textAlign = "center";
        g.fillText(words[0], px + 66, 238);
        g.fillText(words[1], px + 66, 272);
        for (let l = 0; l < 4; l++) g.fillRect(px + 22, 296 + l * 14, 88 - (l % 2) * 20, 4);
      }
    }
    tex.dirty(g, 0, 0, 4096, 560, 0.75);
    const front = new THREE.MeshStandardMaterial({
      map: tex.toTexture(face.c),
      emissiveMap: tex.toTexture(fc),
      emissive: 0xffffff,
      emissiveIntensity: 0.75,
      roughness: 0.92,
    });

    const gable = tex.brick(1100, 1012, 28, 9.5, RED, "#6f655a");
    const gg = tex.canvas(1100, 1012),
      gk = gg.getContext("2d");
    gk.fillStyle = "#000";
    gk.fillRect(0, 0, 1100, 1012);
    {
      const G = gable.g;
      // stone quoins and string course
      G.fillStyle = "#988d7a";
      for (let y = 0; y < 1012; y += 46) {
        const w = (y / 46) % 2 ? 54 : 34;
        G.fillRect(0, y, w, 42);
        G.fillRect(1100 - w, y, w, 42);
      }
      for (const k of [G, gk]) {
        for (const x of [330, 610]) {
          if (k === G) {
            k.fillStyle = "#a59a86";
            k.fillRect(x - 16, 300, 192, 26);
            k.fillRect(x - 22, 652, 204, 20);
            k.fillStyle = "#cfc6b2";
            k.fillRect(x - 4, 326, 168, 326);
          }
          const lit = x === 330 ? 0.8 : 0.62;
          const gr = k.createRadialGradient(x + 90, 400, 6, x + 80, 440, 260);
          gr.addColorStop(0, `rgb(${250 * lit},${202 * lit},${130 * lit})`);
          gr.addColorStop(0.55, `rgb(${188 * lit},${124 * lit},${64 * lit})`);
          gr.addColorStop(1, `rgb(${84 * lit},${48 * lit},${26 * lit})`);
          k.fillStyle = gr;
          k.fillRect(x + 4, 334, 152, 310);
          k.fillStyle = `rgba(${70 * lit},${36 * lit},${22 * lit},.95)`; // drawn curtains
          for (const s of [0, 1])
            for (let q = 0; q < 5; q++)
              k.fillRect(s ? x + 156 - q * 9 - 8 : x + 4 + q * 9, 334, 7, 310 - q * q * 5);
          k.fillStyle = k === G ? "#cfc6b2" : "#000";
          for (const f of [1, 2]) k.fillRect(x + 4 + (152 * f) / 3 - 3, 334, 6, 310);
          for (const y of [410, 486, 566]) k.fillRect(x + 4, y, 152, y === 486 ? 10 : 6);
        }
      }
      tex.dirty(G, 0, 0, 1100, 1012, 0.85);
    }
    const end = new THREE.MeshStandardMaterial({
      map: tex.toTexture(gable.c),
      emissiveMap: tex.toTexture(gg),
      emissive: 0xffffff,
      emissiveIntensity: 0.75,
      roughness: 0.92,
    });
    const plain = new THREE.MeshStandardMaterial({ map: wallOf(512, 256, 10, 3), roughness: 0.95 });
    add(box(5, 4.6, 34), [plain, front, plain, plain, end, plain], 10.6, 3.1, -28, setC);
    // roof: slates, ridge tiles, barge boards, chimneys
    const sl = tex.brick(
      1024,
      1024,
      52,
      40,
      [
        [72, 78, 84],
        [62, 68, 74],
        [82, 86, 88],
        [66, 68, 76],
      ],
      "#33383c",
    );
    tex.dirty(sl.g, 0, 0, 1024, 1024, 0.8);
    const slateTex = tex.toTexture(sl.c);
    slateTex.wrapS = slateTex.wrapT = THREE.RepeatWrapping;
    slateTex.repeat.set(5, 0.7);
    const slate = new THREE.MeshStandardMaterial({
      map: slateTex,
      roughness: 0.75,
      side: THREE.DoubleSide,
    });
    const RISE = 2.15,
      HALF = 2.95,
      slope = Math.atan2(RISE, HALF),
      SL = Math.hypot(RISE, HALF);
    const EAVE = 5.32;
    for (const s of [-1, 1]) {
      const pl = add(
        new THREE.PlaneGeometry(35.2, SL),
        slate,
        10.6 + (s * HALF) / 2,
        EAVE + RISE / 2,
        -28,
        setC,
      );
      pl.rotation.set(0, (s * Math.PI) / 2, 0);
      pl.rotateX(-(Math.PI / 2 - slope));
      const barge = add(
        box(SL + 0.1, 0.24, 0.07),
        cloth(0xb9b19c),
        10.6 + (s * HALF) / 2,
        EAVE + RISE / 2 - 0.1,
        -10.42,
        setC,
      );
      barge.rotation.z = -s * slope;
    }
    const tri = new THREE.Shape([
      new THREE.Vector2(-2.5, 0),
      new THREE.Vector2(2.5, 0),
      new THREE.Vector2(0, 1.86),
    ]);
    const gm = wallOf(512, 512, 0.24, 0.42);
    add(
      new THREE.ShapeGeometry(tri),
      new THREE.MeshStandardMaterial({ map: gm, roughness: 0.95 }),
      10.6,
      5.38,
      -10.99,
      setC,
    );
    add(new THREE.CircleGeometry(0.36, 32), cloth(0xa59a86), 10.6, 6.12, -10.975, setC);
    add(new THREE.CircleGeometry(0.28, 32), cloth(0x14181a), 10.6, 6.12, -10.965, setC);
    add(cylZ(0.09, 35.3, 12), cloth(0x55382d), 10.6, EAVE + RISE + 0.02, -28, setC);
    for (const z of [-17, -33]) {
      add(box(0.75, 1.9, 1.3), plain, 10.6, EAVE + RISE + 0.45, z, setC);
      add(box(0.9, 0.14, 1.45), cloth(0x8b806e), 10.6, EAVE + RISE + 1.42, z, setC);
      for (const dz of [-0.36, 0.36])
        add(
          new THREE.CylinderGeometry(0.12, 0.15, 0.55, 14),
          cloth(0x7a4632),
          10.6,
          EAVE + RISE + 1.72,
          z + dz,
          setC,
        );
    }
    add(new THREE.CylinderGeometry(0.05, 0.05, 4.6, 10), M.black, 8.03, 3.1, -11.1, setC); // downpipe
    // ---- the awning on iron columns, with a cut wooden valance
    const awning = add(box(4.9, 0.08, 30), slate, 5.75, 4.78, -26.6, setC);
    awning.rotation.z = 0.09;
    const under = add(box(4.8, 0.02, 30), cloth(0x8f8669), 5.75, 4.7, -26.6, setC);
    under.rotation.z = 0.09;
    const cream = cloth(0x9d9377),
      dgreen = cloth(0x24382d);
    const tooth = new THREE.Shape();
    tooth.moveTo(-0.095, 0.3);
    tooth.lineTo(0.095, 0.3);
    tooth.lineTo(0.095, 0.05);
    tooth.absarc(0, 0.05, 0.095, 0, Math.PI, true);
    const toothG = new THREE.ExtrudeGeometry(tooth, { depth: 0.025, bevelEnabled: false });
    for (let i = 0; i < 150; i++)
      add(toothG, i % 2 ? cream : dgreen, 3.3, 4.2, -11.7 - i * 0.2, setC).rotation.y = Math.PI / 2;
    for (let i = 0; i < 25; i++)
      add(toothG, i % 2 ? cream : dgreen, 3.42 + i * 0.19, 4.22 + i * 0.017, -11.6, setC);
    for (let i = 0; i < 6; i++) {
      const z = -12.4 - i * 5.6;
      add(new THREE.CylinderGeometry(0.06, 0.075, 3.4, 16), dgreen, 3.75, 2.55, z, setC);
      add(new THREE.CylinderGeometry(0.11, 0.14, 0.5, 16), dgreen, 3.75, 1.1, z, setC);
      add(new THREE.CylinderGeometry(0.12, 0.07, 0.16, 16), dgreen, 3.75, 4.1, z, setC);
      for (const s of [-1, 1]) {
        const arc = add(
          new THREE.TorusGeometry(0.62, 0.025, 8, 20, Math.PI / 2),
          dgreen,
          3.75,
          3.68,
          z + s * 0.68,
          setC,
        );
        arc.rotation.set(0, Math.PI / 2, 0);
        if (s > 0) arc.rotation.y = -Math.PI / 2;
        arc.rotation.x = 0;
        arc.scale.set(-1, 1, 1);
      }
    }
    // ---- station clock, hung from the awning's end
    {
      const c = tex.canvas(256, 256),
        k = c.getContext("2d");
      k.fillStyle = "#e6dcc0";
      k.beginPath();
      k.arc(128, 128, 126, 0, 7);
      k.fill();
      k.fillStyle = "#1a1612";
      k.font = "bold 30px Georgia, serif";
      k.textAlign = "center";
      k.textBaseline = "middle";
      ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach(
        (t, i) => {
          const a = (i / 12) * 2 * Math.PI;
          k.save();
          k.translate(128 + Math.sin(a) * 98, 128 - Math.cos(a) * 98);
          k.rotate(a);
          k.fillText(t, 0, 0);
          k.restore();
        },
      );
      const hand = (a, L, w) => {
        k.lineWidth = w;
        k.lineCap = "round";
        k.beginPath();
        k.moveTo(128 - Math.sin(a) * 16, 128 + Math.cos(a) * 16);
        k.lineTo(128 + Math.sin(a) * L, 128 - Math.cos(a) * L);
        k.stroke();
      };
      hand(((8 + 47 / 60) / 12) * 2 * Math.PI, 52, 9);
      hand((47 / 60) * 2 * Math.PI, 80, 6);
      const t = tex.toTexture(c);
      add(cylZ(0.4, 0.2, 40), dgreen, 4.35, 3.72, -11.3, setC);
      const dial = new THREE.Mesh(
        new THREE.CircleGeometry(0.35, 40),
        new THREE.MeshStandardMaterial({
          map: t,
          emissiveMap: t,
          emissive: 0xffd9a0,
          emissiveIntensity: 0.45,
          roughness: 0.6,
        }),
      );
      dial.position.set(4.35, 3.72, -11.19);
      setC.add(dial);
      add(box(0.05, 0.3, 0.05), dgreen, 4.35, 4.2, -11.3, setC);
    }
    // ---- name board
    {
      const c = tex.canvas(1400, 300),
        k = c.getContext("2d");
      k.fillStyle = "#1f3128";
      k.fillRect(0, 0, 1400, 300);
      k.strokeStyle = "#cbbf9f";
      k.lineWidth = 12;
      k.strokeRect(20, 20, 1360, 260);
      k.fillStyle = "#d9cfb2";
      k.font = "bold 146px Georgia, serif";
      k.textAlign = "center";
      k.textBaseline = "middle";
      k.letterSpacing = "22px";
      k.fillText("ALDERBROOK", 711, 158);
      tex.dirty(k, 0, 0, 1400, 300, 0.7);
      const b = new THREE.Group();
      b.position.set(6.1, 0.85, -6.6);
      b.rotation.y = -0.32;
      setC.add(b);
      const wood = cloth(0x26382e);
      add(
        box(3.1, 0.68, 0.07),
        [
          wood,
          wood,
          wood,
          wood,
          new THREE.MeshStandardMaterial({ map: tex.toTexture(c), roughness: 0.75 }),
          wood,
        ],
        0,
        1.92,
        0,
        b,
      );
      for (const s of [-1, 1]) {
        add(box(0.12, 2.4, 0.12), wood, s * 1.62, 1.2, 0, b);
        add(new THREE.SphereGeometry(0.09, 14, 10), wood, s * 1.62, 2.45, 0, b);
      }
    }
    // ---- gas lamps: square lanterns on fluted posts
    const lampAt = (x, z, light) => {
      add(new THREE.CylinderGeometry(0.04, 0.065, 2.7, 14), dgreen, x, 2.2, z, setC);
      add(new THREE.CylinderGeometry(0.08, 0.12, 0.6, 14), dgreen, x, 1.12, z, setC);
      add(cylX(0.018, 0.6, 10), dgreen, x, 3.36, z, setC);
      const L = new THREE.Group();
      L.position.set(x, 3.6, z);
      L.rotation.y = Math.PI / 4;
      setC.add(L);
      const glass = add(
        new THREE.CylinderGeometry(0.21, 0.13, 0.42, 4, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffc682,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
        0,
        0.2,
        0,
        L,
      );
      glass.castShadow = false;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * 2 * Math.PI,
          A = new THREE.Vector3(Math.sin(a) * 0.13, 0, Math.cos(a) * 0.13),
          B = new THREE.Vector3(Math.sin(a) * 0.21, 0.42, Math.cos(a) * 0.21),
          d = B.clone().sub(A);
        const m = add(new THREE.CylinderGeometry(0.012, 0.012, d.length(), 6), dgreen, 0, 0, 0, L);
        m.position.copy(A).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      }
      add(new THREE.ConeGeometry(0.26, 0.2, 4), dgreen, 0, 0.52, 0, L);
      add(new THREE.SphereGeometry(0.035, 10, 8), dgreen, 0, 0.65, 0, L);
      const flame = add(new THREE.SphereGeometry(0.045, 12, 10), flat(0xffe9c4), 0, 0.17, 0, L);
      flame.scale.y = 1.9;
      flame.castShadow = false;
      glow(0xffb46a, 1.5, 0.5, setC, x, 3.78, z);
      if (light) {
        const l = new THREE.PointLight(0xffb878, light, 17, 1.8);
        l.position.set(x, 3.75, z);
        setC.add(l);
      }
    };
    lampAt(3.25, -3.2, 20);
    lampAt(7.6, -9.6, 14);
    lampAt(3.25, -46, 14);
    for (let i = 0; i < 5; i++) {
      // lamps under the awning
      const z = -14 - i * 5.6;
      add(new THREE.SphereGeometry(0.07, 12, 10), flat(0xffdca8), 5.6, 4.1, z, setC).castShadow =
        false;
      add(new THREE.ConeGeometry(0.24, 0.13, 20, 1, true), dgreen, 5.6, 4.24, z, setC);
      glow(0xffb46a, 1.0, 0.4, setC, 5.6, 4.1, z);
      if (i % 2 === 0) {
        const l = new THREE.PointLight(0xffb878, 16, 13, 1.7);
        l.position.set(5.6, 3.9, z);
        setC.add(l);
      }
    }
    // ---- picket fence behind the open platform
    const pale = cloth(0x9b9484),
      picket = new THREE.InstancedMesh(box(0.07, 1.0, 0.02), pale, 260);
    for (let i = 0; i < 260; i++)
      picket.setMatrixAt(
        i,
        new THREE.Matrix4()
          .makeRotationY(Math.PI / 2)
          .setPosition(8.05, 1.34 + rnd() * 0.02, 24 - i * 0.135),
      );
    setC.add(picket);
    for (const y of [1.1, 1.6]) add(box(0.03, 0.07, 35), pale, 8.09, y, 6.6, setC);

    // ---- people, luggage
    figure(setC, 4.15, 0.85, -7.4, 1.76, -0.9, {
      coat: 0x1d2430,
      legs: 0x1d2430,
      hat: "cap",
      hands: [
        [-0.25, 0.88, 0.05],
        [0.33, 1.28, 0.26],
      ],
    }); // station master
    figure(setC, 4.75, 0.85, -9.4, 1.74, -1.1, { coat: 0x35302b, long: true, hat: "bowler" });
    figure(setC, 5.3, 0.85, -9.1, 1.63, -0.95, {
      coat: 0x4a2a30,
      skirt: true,
      hat: "wide",
      hatColor: 0x2c1a1e,
      hands: [
        [-0.12, 1.02, 0.2],
        [0.12, 1.02, 0.2],
      ],
    });
    figure(setC, 4.4, 0.85, -14.2, 1.78, -1.5, { coat: 0x26282c, long: true, hat: "bowler" });
    figure(setC, 5.0, 0.85, -15, 1.2, -1.2, { coat: 0x3c4a52, hat: "cap" });
    figure(setC, 4.6, 0.85, -19.5, 1.64, -1.3, { coat: 0x2f3a34, skirt: true, hat: "wide" });
    figure(setC, 5.1, 0.85, -20.2, 1.75, -1.2, { coat: 0x3a3128, hat: "bowler" });
    figure(setC, 4.3, 0.85, -26, 1.72, -1.6, { coat: 0x24262b, long: true, hat: "bowler" });
    const leather = [0x54331f, 0x3d2417, 0x6a4a2c, 0x2d2a26];
    for (const [x, y, z, w, h, d, q] of [
      [5.1, 1.28, -4.6, 0.95, 0.42, 0.55, 0],
      [5.05, 1.66, -4.62, 0.72, 0.32, 0.46, 1],
      [5.95, 1.24, -4.8, 0.6, 0.36, 0.4, 2],
      [5.85, 1.52, -4.8, 0.44, 0.22, 0.34, 3],
    ]) {
      const c = cloth(leather[q]);
      c.roughness = 0.65;
      const b = add(box(w, h, d), c, x, y, z, setC);
      b.rotation.y = 0.1 - q * 0.12;
      for (const f of [-0.28, 0.28])
        add(box(0.05, h + 0.02, d + 0.02), cloth(0x1f140d), 0, 0, 0, b).position.x = f * w;
    }
    add(box(1.9, 0.07, 0.8), cloth(0x4a3a2a), 5.5, 1.03, -4.7, setC); // the trolley
    for (const dx of [-0.65, 0.65]) add(cylZ(0.15, 0.05, 20), M.black, 5.5 + dx, 0.97, -4.28, setC);
    for (const [x, z] of [
      [7.0, -5.6],
      [7.4, -5.4],
      [7.15, -5.1],
    ]) {
      const churn = add(
        new THREE.LatheGeometry(
          [
            [0.17, 0],
            [0.18, 0.05],
            [0.17, 0.46],
            [0.1, 0.6],
            [0.1, 0.66],
            [0.13, 0.7],
            [0, 0.72],
          ].map(([a, b]) => new THREE.Vector2(a, b)),
          24,
        ),
        M.dsteel,
        x,
        0.85,
        z,
        setC,
      );
      churn.rotation.y = rnd();
    }

    // ---- the signal on the left shows clear
    const post = cloth(0xb3ab98);
    add(new THREE.CylinderGeometry(0.08, 0.13, 7.4, 14), post, -3.3, 3.3, -15, setC);
    add(new THREE.ConeGeometry(0.13, 0.4, 14), M.black, -3.3, 7.2, -15, setC);
    const armTex = canvasTexture(256, 48, (k) => {
      k.fillStyle = "#8c2a1c";
      k.fillRect(0, 0, 256, 48);
      k.fillStyle = "#d6ccb4";
      k.fillRect(46, 0, 26, 48);
      tex.dirty(k, 0, 0, 256, 48, 1);
    });
    const arm = add(
      box(1.45, 0.27, 0.04),
      new THREE.MeshStandardMaterial({ map: armTex, roughness: 0.7 }),
      -3.92,
      6.0,
      -14.88,
      setC,
    );
    arm.rotation.z = 0.62;
    for (let k = 0; k < 16; k++)
      add(box(0.34, 0.025, 0.03), M.black, -3.3, 0.6 + k * 0.33, -15.15, setC);
    add(
      new THREE.SphereGeometry(0.075, 14, 10),
      flat(0x9fe8c4),
      -3.12,
      5.72,
      -14.8,
      setC,
    ).castShadow = false;
    glow(0x6fe0b0, 0.55, 0.55, setC, -3.12, 5.72, -14.7);
  }

  // ---------- the lake mirrors the picture: drawn upside down first, then darkened with ripples ----------
  const mirrorTarget = new THREE.WebGLRenderTarget(W, H, { samples: 4, type: THREE.HalfFloatType });
  const mirrorCam = camera.clone();
  const aboveWater = new THREE.Plane(new THREE.Vector3(0, 1, 0), -WATER);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: mirrorTarget.texture },
      size: { value: new THREE.Vector2(W, H) },
      time: { value: 0 },
    },
    vertexShader:
      "varying vec3 p; void main(){ vec4 w = modelMatrix*vec4(position,1.); p=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `uniform sampler2D map; uniform vec2 size; uniform float time; varying vec3 p;
      float r(float a,float b,float c){ return sin(p.x*a + p.z*b + time*c); }
      void main(){
        float d = length(p - cameraPosition);
        float w = r(.9,.35,1.7)+.7*r(1.7,-.8,2.3)+.5*r(3.1,1.9,3.1)+.35*r(5.3,-3.7,4.);
        vec2 uv = gl_FragCoord.xy/size; uv.y = 1.-uv.y;
        uv += vec2(w*.0011, w*.0042) * clamp(60./d, .25, 1.6);
        vec3 c = texture2D(map, uv).rgb;
        gl_FragColor = vec4(c*vec3(.50,.58,.60) + vec3(.004,.010,.012), 1.);
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), waterMat);
  water.position.set(0, WATER, -30);
  setA.add(water);
  function drawMirror() {
    // a camera mirrored in the water plane, picture flipped back by the shader
    const eye = camera.position.clone(),
      dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    mirrorCam.fov = camera.fov;
    mirrorCam.aspect = camera.aspect;
    mirrorCam.position.set(eye.x, 2 * WATER - eye.y, eye.z);
    mirrorCam.up.set(0, 1, 0);
    mirrorCam.lookAt(eye.x + dir.x, 2 * WATER - eye.y - dir.y, eye.z + dir.z);
    mirrorCam.updateProjectionMatrix();
    water.visible = false;
    renderer.setRenderTarget(mirrorTarget);
    const tm = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.clippingPlanes = [aboveWater]; // what stands under the surface has no reflection
    renderer.render(scene, mirrorCam);
    renderer.clippingPlanes = [];
    renderer.toneMapping = tm;
    renderer.setRenderTarget(null);
    water.visible = true;
  }

  // ---------- steam ----------
  const steam = new THREE.Group();
  scene.add(steam);
  const pool = [];
  const billows = Array.from({ length: 12 }, () => tex.billow());
  function puff(n, i, pos, size, shade, opacity, rot) {
    let sp = pool[n];
    if (!sp) {
      sp = pool[n] = new THREE.Sprite(
        new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }),
      );
      steam.add(sp);
    }
    sp.visible = opacity > 0.004;
    sp.material.map = billows[(((i * 5) % 12) + 12) % 12];
    sp.material.color.setRGB(...shade);
    sp.material.opacity = opacity;
    sp.material.rotation = rot;
    sp.position.copy(pos);
    sp.scale.set(size, size, 1);
  }
  /** Puffs born at the chimney of an engine at `zAt(b)`, left behind and rising. */
  function chimneySteam(t, zAt, vAt, o) {
    let n = 0;
    const DT = o.dt ?? 0.035,
      LIFE = o.life ?? 5;
    for (let i = Math.ceil((t - LIFE) / DT); i * DT <= t; i++) {
      const b = i * DT,
        a = t - b,
        k = i + 100000,
        v = vAt(b);
      const r = [1, 2, 3, 4, 5].map((j) => hash(k * 7 + j));
      const beat = 0.65 + 0.35 * Math.sin(b * o.beat); // the exhaust beats
      const up = o.rise * (1 - Math.exp(-a / (0.7 + v * 0.02))) + 0.35 * a;
      const pos = new THREE.Vector3(
        (r[0] - 0.5) * (0.25 + 1.3 * a) + o.wind * a,
        CH.y + up + (r[1] - 0.5) * (0.2 + 0.6 * a),
        CH.z + zAt(b) - 0.6 * a,
      );
      const f = Math.min(1, a / 3.5);
      const l = (0.6 + 0.3 * r[2]) * (1 - 0.35 * f);
      const warm = Math.exp(-a * 5); // fire glow at the chimney
      const shade = [l * o.tint[0] + warm * 0.25, l * o.tint[1] + warm * 0.1, l * o.tint[2]];
      const size = (0.75 + o.grow * a) * (0.75 + 0.6 * r[3]);
      puff(
        n++,
        i,
        pos,
        size,
        shade,
        o.alpha * beat * Math.min(1, a / 0.12) * Math.pow(1 - a / LIFE, 1.3),
        r[4] * 6.28,
      );
    }
    return n;
  }
  /** Steam from the cylinder cocks: thin fast jets low at the sides that open out, roll and tear off. */
  function sideSteam(n, t, z, from, until, o) {
    const DT = 0.011;
    for (let i = 0; i * DT < until - from; i++) {
      const b = from + i * DT,
        a = t - b;
      if (a <= 0) break;
      if (a > 2.1) continue;
      const s = i % 2 ? 1 : -1,
        r = [1, 2, 3, 4, 5].map((j) => hash(i * 11 + j + 900));
      const gust = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin((b - from) * 7.5)), 0.7); // four beats a turn
      const out = (1.5 + 1.5 * r[0]) * (1 - Math.exp(-a * 2.3));
      const pos = new THREE.Vector3(
        s * (1.15 + out),
        0.42 + (r[1] - 0.5) * 0.12 + 0.75 * a * a * 0.5 + 0.22 * a * r[3],
        z - 1.45 + (r[2] - 0.35) * (0.15 + a * 1.9),
      );
      const l = 0.58 + 0.24 * r[3];
      puff(
        n++,
        i,
        pos,
        (0.22 + 1.75 * Math.pow(Math.min(a, 2), 0.75)) * (0.7 + 0.6 * r[4]),
        [l * 1.0, l * 0.97, l * 0.93],
        o * gust * Math.min(1, a / 0.05) * Math.pow(Math.max(0, 1 - a / 2.1), 1.6),
        r[0] * 6.28 + a * (r[1] - 0.5),
      );
    }
    return n;
  }

  // ---------- the shots ----------
  const { key, rim, rim2, warm, head, nearPt } = lights;
  const dusk = new THREE.HemisphereLight(0x8fa0ae, 0x4a4238, 0);
  scene.add(dusk);
  scene.fog = new THREE.FogExp2(0x566065, 0.004);
  // the afterglow as a light: low, from where the sky is bright; it throws the long soft shadows
  const last = new THREE.DirectionalLight(0xffc79a, 0);
  const lastTo = new THREE.Object3D();
  scene.add(last, lastTo);
  last.target = lastTo;
  last.castShadow = true;
  last.shadow.mapSize.set(2048, 2048);
  Object.assign(last.shadow.camera, {
    left: -22,
    right: 22,
    top: 16,
    bottom: -10,
    near: 1,
    far: 120,
  });
  last.shadow.bias = -0.0006;
  last.shadow.normalBias = 0.03;
  last.shadow.radius = 5;
  head.color.set(0xffe0ae);
  nearPt.color.set(0xffd090);
  const look = new THREE.Vector3();
  const lens = { focus: 20, aperture: 0 };
  const aim = (fov, pos, at, roll = 0) => {
    camera.fov = fov;
    camera.position.set(...pos);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(look.set(...at));
    camera.updateProjectionMatrix();
  };
  /** A hand on the camera: slow drift with a little tremor. */
  const hand = (t, k, size) =>
    ((noise(t * 0.9 + k) - 0.5) * 1.6 + (noise(t * 4.1 + k * 3) - 0.5) * 0.4) * size;
  const show = (a, c) => {
    setA.visible = a;
    land.visible = !a;
    setC.visible = c;
    stones.visible = !a;
    bed.visible = !a;
  };
  const sunAt = (x, y, z, h, power) => {
    lastTo.position.set(x, y, z);
    last.position.set(x + Math.cos(SUN) * 50, y + h, z + Math.sin(SUN) * 50);
    last.intensity = power;
  };

  function shotViaduct(t) {
    show(true, false);
    side.emissiveIntensity = 2.0;
    const v = 17,
      zAt = (b) => -40 + v * b;
    const z = zAt(t);
    E.position.z = z;
    turn(z);
    beam.visible = true;
    beam.material.uniforms.k.value = 0.2;
    key.intensity = 0;
    dusk.intensity = 1.1;
    rim.intensity = 0;
    rim2.intensity = 0;
    warm.intensity = 0;
    sunAt(0, 0, -30, 9, 2.4);
    scene.fog.density = 0.0021;
    const n = chimneySteam(t, zAt, () => v, {
      rise: 3.1,
      wind: -0.3,
      tint: [0.62, 0.6, 0.6],
      grow: 1.35,
      alpha: 0.5,
      beat: 21,
      dt: 0.022,
    });
    const d = smooth(-0.6, CUT_1 + 0.6, t);
    aim(
      29,
      [-82, lerp(-9.5, -7.8, d) + hand(t, 3, 0.1), lerp(-36, -28, d)],
      [0, lerp(-1.6, 0, d) + hand(t, 7, 0.22), lerp(-33, -26, d) + hand(t, 11, 0.22)],
    );
    lens.focus = 82;
    lens.aperture = 0.1;
    waterMat.uniforms.time.value = t;
    return n;
  }

  function shotTrackside(t) {
    show(false, false);
    const v = 27,
      zAt = (b) => -29 + v * b;
    const z = zAt(t);
    E.position.z = z;
    turn(z);
    beam.visible = false;
    key.intensity = 0;
    dusk.intensity = 1.7;
    rim.intensity = 0;
    // sky light from the camera's side, so the paint and the lettering can be read
    rim2.intensity = 3.0;
    rim2.color.set(0xc9cfd4);
    rim2.position.set(-9, 6, 3);
    side.emissiveIntensity = 0.85;
    warm.intensity = 0;
    sunAt(0, 0, -6, 13, 2.4);
    scene.fog.density = 0.0075;
    const n = chimneySteam(t, zAt, () => v, {
      rise: 1.9,
      wind: 0.25,
      tint: [0.86, 0.83, 0.8],
      grow: 1.25,
      alpha: 0.6,
      beat: 40,
      dt: 0.02,
    });
    // the ground shakes most as the engine goes by
    const near = Math.exp(-Math.pow((z - 1) / 9, 2));
    const j = (k) => (noise(t * 26 + k) - 0.5) * 0.05 * near + hand(t, k, 0.03);
    const pan = smooth(-26, 9, z);
    aim(
      lerp(38, 56, smooth(-22, 2, z)),
      [-3.55 + j(1), 0.98 + j(9), 0.6],
      [
        lerp(-0.2, 0.2, pan) + j(17),
        lerp(1.75, 1.6, pan) + j(23) * 2,
        lerp(-22, 4.6, Math.pow(pan, 1.6)),
      ],
      j(31) * 0.4,
    );
    lens.focus = Math.max(3.4, Math.hypot(3, z - 0.6));
    lens.aperture = 0.017;
    return n;
  }

  const STOP = 2.55,
    RUN = 40;
  function shotStation(t) {
    show(false, true);
    side.emissiveIntensity = 1.0;
    const zAt = (b) =>
      b >= STOP ? 0 : -RUN * Math.pow(1 - b / STOP, 2) * (b < 0 ? 1 - b * 0.1 : 1);
    const vAt = (b) => (b >= STOP ? 0 : ((2 * RUN) / STOP) * (1 - b / STOP));
    const z = zAt(t);
    E.position.z = z;
    turn(z);
    driver.rotation.z = 0.2 + 0.05 * Math.sin(t * 2);
    fireman.rotation.y = -0.5 + 0.2 * Math.sin(t * 1.3);
    beam.visible = false;
    key.intensity = 150 * smooth(-16, 0, z) + 14;
    key.color.set(0xffdcb4);
    dusk.intensity = 0.95;
    rim.intensity = 0.5;
    rim2.intensity = 0.5;
    rim2.color.set(0xc9cfd4);
    rim2.position.set(-7, 6, 9);
    warm.intensity = 0;
    sunAt(0, 0, -10, 12, 1.7);
    scene.fog.density = 0.0085;
    let n = chimneySteam(t, zAt, vAt, {
      rise: 2.5,
      wind: 0.4,
      tint: [0.84, 0.81, 0.78],
      grow: 1.1,
      alpha: 0.6,
      beat: 24,
      dt: 0.025,
    });
    n = sideSteam(n, t, z, STOP - 0.8, STOP + 0.45, 0.42);
    const d = 1 - Math.pow(1 - clamp01(t / 2.9), 3);
    const still = 1 - smooth(1.6, 3.2, t); // the last frame must stand exactly where the crest closes in
    aim(
      lerp(38, 44, d),
      [
        lerp(-1.5, 0.4, d) + hand(t, 5, 0.05) * still,
        lerp(1.7, 0.65, d) + hand(t, 9, 0.05) * still,
        lerp(12.6, 9.6, d),
      ],
      [hand(t, 13, 0.12) * still, lerp(2.0, 2.45, d) + hand(t, 21, 0.1) * still, -3],
    );
    lens.focus = camera.position.z - z + 0.2;
    lens.aperture = 0.022;
    return n;
  }

  /** The engine's portrait for the app icon: the film's engine and evening sky, nothing else beside the line, and lit so that it still
   * reads at 48 pixels. Not a moment of the film: `shoot(PORTRAIT)`. */
  function shotPortrait() {
    show(false, false);
    poles.visible = false;
    E.position.z = 0;
    turn(0);
    // the hinge straps lie on the dished door here (in the film they sink into it, too small to see)
    for (const c of E.children)
      if (c.geometry?.parameters?.width === 0.95 && c.geometry.parameters.height === 0.07)
        Object.assign(c, {
          material: phys({ color: 0x26282a, roughness: 0.7, metalness: 0.4 }),
        }).position.z = -0.142;
    M.steel.color.set(0x7d8082);
    driver.visible = fireman.visible = false;
    beam.visible = false;
    key.position.set(-7, 6.5, 11);
    key.intensity = 170;
    key.color.set(0xffe6c8);
    dusk.intensity = 0.9;
    rim.intensity = 1.6;
    rim2.intensity = 0.7;
    rim2.color.set(0xd6dde2);
    rim2.position.set(5, 3, 10);
    warm.intensity = 0;
    sunAt(0, 0, -4, 12, 4);
    scene.fog.density = 0.004;
    const n = chimneySteam(
      4,
      () => 0,
      () => 0,
      {
        rise: 2.0,
        wind: 0.75,
        tint: [0.98, 0.94, 0.89],
        grow: 0.85,
        alpha: 0.6,
        beat: 24,
        dt: 0.025,
      },
    );
    aim(26.5, [0.35, 1.15, 10.2], [0, 2.42, -3]);
    lens.focus = camera.position.z - 0.2;
    lens.aperture = 0.01;
    return n;
  }

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const g2 = out.getContext("2d", { willReadFrequently: true });
  const fwd = new THREE.Vector3(),
    right = new THREE.Vector3(),
    up = new THREE.Vector3(),
    sharp = new THREE.Vector3();

  function drawAt(t, s, S) {
    const n =
      t >= PORTRAIT / 30
        ? shotPortrait()
        : t < CUT_1
          ? shotViaduct(t)
          : t < CUT_2
            ? shotTrackside(t - CUT_1)
            : shotStation(t - CUT_2);
    for (let i = n; i < pool.length; i++) pool[i].visible = false;
    // every sample looks through another point of the lens at the same sharp plane: real depth of field
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(right, up, fwd);
    sharp.copy(camera.position).addScaledVector(fwd, -lens.focus);
    if (S > 1) {
      const k = (s * 7) % S,
        rad = lens.aperture * Math.sqrt((k + 0.5) / S),
        a = k * 2.39996;
      camera.position
        .addScaledVector(right, Math.cos(a) * rad)
        .addScaledVector(up, Math.sin(a) * rad);
      camera.lookAt(sharp);
    }
    for (const c of cards)
      c.rotation.y = Math.atan2(camera.position.x - c.position.x, camera.position.z - c.position.z);
    if (t < CUT_1) drawMirror();
    composer.render();
  }

  const GAIN = 1.22;
  // film grain: soft clumps, another piece of it for every frame
  const GN = 512,
    grain = new Float32Array(GN * GN);
  {
    const raw = new Float32Array(GN * GN).map(() => rnd() + rnd() + rnd() - 1.5);
    for (let y = 0; y < GN; y++)
      for (let x = 0; x < GN; x++) {
        const at = (dx, dy) => raw[((y + dy + GN) % GN) * GN + ((x + dx + GN) % GN)];
        grain[y * GN + x] = at(0, 0) * 0.5 + (at(1, 0) + at(-1, 0) + at(0, 1) + at(0, -1)) * 0.22;
      }
  }

  /** One film frame: moments of the open shutter averaged (motion blur, lens blur), then graded like a print. */
  return function shoot(frame, fps = 30, samples = 0) {
    const t = frame / fps;
    const portrait = frame >= PORTRAIT;
    const gain = portrait ? 1.35 : GAIN;
    const inPass = t >= CUT_1 && t < CUT_2;
    const rush = inPass && t > CUT_1 + 0.7 && t < CUT_1 + 1.65;
    const S = samples || (rush ? 26 : inPass ? 16 : t >= CUT_2 ? 16 : 5);
    const sum = new Float32Array(W * H * 3);
    for (let s = 0; s < S; s++) {
      drawAt(
        Math.min(
          t + ((s / S) * (rush ? 0.36 : 0.5)) / fps,
          inPass ? CUT_2 - 1e-4 : t < CUT_1 ? CUT_1 - 1e-4 : 1e9,
        ),
        s,
        S,
      );
      g2.drawImage(renderer.domElement, 0, 0);
      const d = g2.getImageData(0, 0, W, H).data;
      for (let i = 0, k = 0; i < d.length; i += 4, k += 3) {
        sum[k] += d[i];
        sum[k + 1] += d[i + 1];
        sum[k + 2] += d[i + 2];
      }
    }
    const img = g2.createImageData(W, H);
    const fade = smooth(0, 0.35, t + 0.02);
    const gx = Math.floor(hash(frame * 3 + 1) * GN),
      gy = Math.floor(hash(frame * 3 + 2) * GN);
    for (let y = 0, i = 0, k = 0; y < H; y++)
      for (let x = 0; x < W; x++, i += 4, k += 3) {
        const u = x / W - 0.5,
          v = y / H - 0.5;
        const vig = portrait ? 1 : 1 - 0.62 * Math.max(0, u * u + v * v - 0.1);
        let R = (sum[k] / S / 255) * gain,
          G = (sum[k + 1] / S / 255) * gain,
          B = (sum[k + 2] / S / 255) * gain;
        const l = 0.3 * R + 0.59 * G + 0.11 * B;
        // print stock: a little less colour, soft blacks, highlights that roll off instead of clipping
        const sat = portrait ? 1.05 : 0.86;
        const tone = (c) => {
          c = l + (c - l) * sat;
          c = 0.022 + 0.978 * c;
          return c < 0.7 ? c : 0.7 + 0.27 * (1 - Math.exp(-(c - 0.7) / 0.27));
        };
        R = tone(R);
        G = tone(G);
        B = tone(B) + 0.008 * (1 - l);
        const gr = grain[((y + gy) % GN) * GN + ((x + gx) % GN)] * (0.024 - 0.012 * l);
        const m = 255 * vig * fade;
        img.data[i] = (R + gr) * m;
        img.data[i + 1] = (G + gr) * m;
        img.data[i + 2] = (B + gr) * m;
        img.data[i + 3] = 255;
      }
    g2.putImageData(img, 0, 0);
    return out.toDataURL("image/png");
  };
}
