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

  // ---------- sky: dusk with stars, thin clouds and a moon ----------
  const skyTex = canvasTexture(4096, 2048, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 1024);
    gr.addColorStop(0, "#03070d");
    gr.addColorStop(0.45, "#08161f");
    gr.addColorStop(0.72, "#153039");
    gr.addColorStop(0.86, "#3a4a45");
    gr.addColorStop(0.94, "#8a6540");
    gr.addColorStop(0.985, "#d08a45");
    gr.addColorStop(1, "#e09a50");
    g.fillStyle = gr;
    g.fillRect(0, 0, 4096, 1024);
    g.fillStyle = "#120d09";
    g.fillRect(0, 1024, 4096, 1024);
    for (let i = 0; i < 2600; i++) {
      const y = Math.pow(rnd(), 1.4) * 860;
      g.fillStyle = `rgba(235,240,255,${(0.25 + 0.75 * rnd()) * (1 - y / 900)})`;
      const s = rnd() < 0.06 ? 2.6 : 1.4;
      g.fillRect(rnd() * 4096, y, s, s);
    }
    // long thin clouds, lit from below
    g.filter = "blur(7px)";
    for (let i = 0; i < 150; i++) {
      const y = 700 + rnd() * 290,
        x = rnd() * 4096,
        w = 90 + rnd() * 330;
      g.fillStyle =
        rnd() < 0.5
          ? `rgba(224,140,80,${0.05 + rnd() * 0.16})`
          : `rgba(20,30,36,${0.1 + rnd() * 0.25})`;
      g.beginPath();
      g.ellipse(x, y, w, 3 + rnd() * 8, 0, 0, 7);
      g.fill();
    }
    g.filter = "none";
  });
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = skyTex;

  const glowTex = canvasTexture(256, 256, (g) => {
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.12, "rgba(255,255,255,.55)");
    gr.addColorStop(0.4, "rgba(255,255,255,.12)");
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

  // ---------- far hills, in layers that get paler with distance ----------
  const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, fog: false, ...o });
  function ridge(radius, base, height, rough, color, id, y0) {
    const N = 720;
    const pos = [],
      idx = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2,
        u = (i % N) / N;
      let h = 0,
        amp = 1,
        f = rough;
      for (let o = 0; o < 5; o++) {
        h += amp * (1 - Math.abs(2 * noise(u * f + id * 100 + o * 17) - 1));
        amp *= 0.48;
        f *= 2.1;
      }
      const top = base + height * h * 0.5;
      pos.push(
        Math.cos(a) * radius,
        y0,
        Math.sin(a) * radius,
        Math.cos(a) * radius,
        top,
        Math.sin(a) * radius,
      );
      if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, flat(color, { side: THREE.DoubleSide }));
    m.renderOrder = -5;
    return m;
  }
  const hills = new THREE.Group();
  hills.add(
    ridge(900, -10, 130, 26, 0x32403f, 1, -60),
    ridge(620, -8, 72, 30, 0x1c2a2b, 2, -60),
    ridge(380, -8, 30, 34, 0x0e1819, 3, -60),
  );
  hills.rotation.y = Math.PI; // the ends of the ridges meet where no shot looks
  scene.add(hills);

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
  // coal on the tender, and its wheels
  add(box(2.2, 0.4, 4.2), M.rubber, 0, 3.05, -12.7, E);
  TENDER.position.y = 2.05;
  for (const z of [-10.9, -12.6, -14.3])
    for (const s of [-1, 1]) add(cylX(0.5, 0.12, 40), M.dsteel, s * 0.75, 0.5, z, E);
  const winTex = canvasTexture(1024, 128, (g) => {
    g.fillStyle = "#4a1512";
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = "#d9c79a";
    g.fillRect(0, 8, 1024, 62);
    g.strokeStyle = "#c79a45";
    g.lineWidth = 2;
    g.strokeRect(1, 74, 1022, 46);
    for (let i = 0; i < 12; i++) {
      const x = 22 + i * 83;
      g.fillStyle = "#2b1710";
      g.fillRect(x - 5, 13, 68, 52);
      const gr = g.createLinearGradient(0, 16, 0, 62);
      gr.addColorStop(0, "#fff0c0");
      gr.addColorStop(1, "#ffb85a");
      g.fillStyle = gr;
      g.fillRect(x, 17, 58, 44);
      if (hash(i * 31 + 5) < 0.6) {
        // a traveller at the window
        g.fillStyle = "rgba(60,30,18,.85)";
        const px = x + 14 + hash(i * 7) * 28;
        g.beginPath();
        g.arc(px, 41, 7, 0, 7);
        g.fill();
        g.fillRect(px - 11, 48, 22, 13);
      }
    }
  });
  const winGlow = canvasTexture(1024, 128, (g) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, 1024, 128);
    for (let i = 0; i < 12; i++) {
      const x = 22 + i * 83;
      g.fillStyle = "#ffc878";
      g.fillRect(x, 17, 58, 44);
      if (hash(i * 31 + 5) < 0.6) {
        g.fillStyle = "#3a1c0c";
        const px = x + 14 + hash(i * 7) * 28;
        g.beginPath();
        g.arc(px, 41, 7, 0, 7);
        g.fill();
        g.fillRect(px - 11, 48, 22, 13);
      }
    }
  });
  const side = phys({
    map: winTex,
    emissiveMap: winGlow,
    emissive: 0xffffff,
    emissiveIntensity: 1.5,
    roughness: 0.4,
    metalness: 0.1,
    clearcoat: 0.8,
  });
  const maroon = phys({ color: 0x4a1512, roughness: 0.4, clearcoat: 0.8 });
  const roof = phys({ color: 0x2a2d2d, roughness: 0.7 });
  const COACH = 15.2;
  for (let c = 0; c < 5; c++) {
    const z = -16.2 - COACH * c - 7;
    add(box(2.7, 2.3, 14), [side, side, maroon, maroon, maroon, maroon], 0, 2.35, z, E);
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
    add(box(2.2, 0.3, 13), M.black, 0, 1.0, z, E);
    for (const bz of [-4.9, 4.9])
      for (const w of [-0.95, 0.95])
        for (const s of [-1, 1]) add(cylX(0.46, 0.12, 36), M.dsteel, s * 0.75, 0.46, z + bz + w, E);
  }
  // the headlight's beam, seen from the side
  const beamTex = canvasTexture(256, 64, (g) => {
    const gr = g.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, "rgba(255,226,170,.55)");
    gr.addColorStop(0.3, "rgba(255,210,150,.16)");
    gr.addColorStop(1, "rgba(255,200,140,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 64);
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 0.1, 30, 40, 1, true).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    }),
  );
  beamTex.center.set(0.5, 0.5);
  beamTex.rotation = Math.PI / 2;
  beam.position.set(LAMP.x, LAMP.y - 0.9, LAMP.z + 15.2);
  beam.rotation.x = 0.055;
  E.add(beam);

  // ---------- set 1: the viaduct over the lake ----------
  const setA = new THREE.Group();
  scene.add(setA);
  const WATER = -17;
  {
    const stoneTex = canvasTexture(512, 512, (g) => {
      g.fillStyle = "#7d6a55";
      g.fillRect(0, 0, 512, 512);
      for (let y = 0; y < 16; y++)
        for (let x = -1; x < 9; x++) {
          const v = 88 + Math.floor(rnd() * 46);
          g.fillStyle = `rgb(${v + 22},${v + 4},${v - 16})`;
          g.fillRect(x * 64 + (y % 2) * 32 + 1.5, y * 32 + 1.5, 61, 29);
        }
    });
    stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
    stoneTex.repeat.set(0.13, 0.13);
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
  const moon = new THREE.Mesh(new THREE.CircleGeometry(13, 64), flat(0xfff3d6));
  moon.position.set(640, 175, -120);
  moon.lookAt(-78, 0, -30);
  setA.add(moon);
  glow(0xffe2b0, 210, 0.42, setA, 636, 175, -120);
  // near shore: dark firs
  const firMat = flat(0x050a09);
  const fir = (parent, x, y, z, h, mat = firMat) => {
    for (let k = 0; k < 4; k++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(h * (0.24 - k * 0.045), h * 0.42, 9), mat);
      c.position.set(x, y + h * (0.24 + k * 0.2), z);
      c.rotation.y = hash(k + x * 13);
      parent.add(c);
    }
  };
  for (let i = 0; i < 9; i++)
    fir(setA, -52 + rnd() * 8, WATER - 1, -52 - rnd() * 9 + i * 1.2, 7 + rnd() * 5);
  for (let i = 0; i < 5; i++) fir(setA, -52 + rnd() * 8, WATER - 1, -8 + rnd() * 9, 5 + rnd() * 4);

  // ---------- set 2 and 3: the ground beside the line ----------
  const land = new THREE.Group();
  scene.add(land);
  const grassTex = canvasTexture(1024, 1024, (g) => {
    g.fillStyle = "#1a2116";
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 26000; i++) {
      const v = rnd();
      g.fillStyle = `rgba(${30 + v * 46},${40 + v * 44},${20 + v * 24},.55)`;
      g.fillRect(rnd() * 1024, rnd() * 1024, 1.5, 3 + rnd() * 6);
    }
  });
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(90, 90);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: grassTex, color: 0xb4c8b8 }),
  );
  ground.position.set(0, -0.38, -60);
  ground.receiveShadow = true;
  land.add(ground);
  // ballast: a bed of real stones near the camera
  const bed = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 320).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2c2722, roughness: 1 }),
  );
  bed.position.set(0, -0.27, -120);
  bed.receiveShadow = true;
  scene.add(bed);
  const stones = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.055),
    new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 1, flatShading: true }),
    15000,
  );
  {
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      e = new THREE.Euler(),
      col = new THREE.Color();
    for (let i = 0; i < 15000; i++) {
      const z = 14 - Math.pow(rnd(), 1.5) * 60;
      const x = (rnd() - 0.5) * 4.7;
      e.set(rnd() * 6, rnd() * 6, rnd() * 6);
      const s = 0.6 + rnd() * 0.9;
      m.compose(
        new THREE.Vector3(x, -0.24 + rnd() * 0.05 - Math.max(0, Math.abs(x) - 1.7) * 0.18, z),
        q.setFromEuler(e),
        new THREE.Vector3(s, s * 0.8, s),
      );
      stones.setMatrixAt(i, m);
      const v = 0.5 + rnd() * 0.6;
      stones.setColorAt(i, col.setRGB(v, v * 0.94, v * 0.88));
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
  for (let i = 0; i < 46; i++) {
    const right = i % 2;
    fir(
      land,
      (right ? 1 : -1) * (13 + rnd() * 26),
      -0.5,
      6 - rnd() * 150,
      6 + rnd() * 8,
      flat(0x070d0b),
    );
  }

  // ---------- set 3: the station ----------
  const setC = new THREE.Group();
  scene.add(setC);
  {
    const paving = canvasTexture(256, 256, (g) => {
      for (let y = 0; y < 4; y++)
        for (let x = 0; x < 4; x++) {
          const v = 104 + rnd() * 26;
          g.fillStyle = `rgb(${v},${v * 0.93},${v * 0.84})`;
          g.fillRect(x * 64 + 1, y * 64 + 1, 62, 62);
        }
    });
    paving.wrapS = paving.wrapT = THREE.RepeatWrapping;
    paving.repeat.set(3, 52);
    const top = new THREE.MeshStandardMaterial({ map: paving, roughness: 0.85 });
    const courses = canvasTexture(256, 256, (g) => {
      g.fillStyle = "#3a2015";
      g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 16; y++)
        for (let x = -1; x < 9; x++) {
          const v = rnd() * 26;
          g.fillStyle = `rgb(${92 + v},${50 + v * 0.6},${34 + v * 0.5})`;
          g.fillRect(x * 32 + (y % 2) * 16, y * 16, 30, 14);
        }
    });
    const brickOf = (u, v) => {
      const t = courses.clone();
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(u, v);
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 });
    };
    const brick = brickOf(3, 3),
      edge = brickOf(56, 0.8);
    const LEN = 96,
      ZC = -22;
    add(box(6, 1.1, LEN), [edge, edge, top, brick, brick, brick], 5.15, 0.3, ZC, setC);
    add(
      box(0.35, 0.03, LEN),
      new THREE.MeshStandardMaterial({ color: 0xe6dcc4, roughness: 0.8 }),
      2.35,
      0.865,
      ZC,
      setC,
    );
    // building with lit windows, and a canopy on iron columns
    const wall = canvasTexture(1024, 256, (g) => {
      g.fillStyle = "#4d2a1c";
      g.fillRect(0, 0, 1024, 256);
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 64; x++) {
          const v = rnd() * 22;
          g.fillStyle = `rgb(${76 + v},${40 + v * 0.6},${26 + v * 0.5})`;
          g.fillRect(x * 16 + (y % 2) * 8, y * 8, 15, 7);
        }
      for (let i = 0; i < 8; i++) {
        const x = 40 + i * 124;
        g.fillStyle = "#d8c7a0";
        g.fillRect(x - 6, 58, 66, i % 3 === 1 ? 198 : 126);
        g.fillStyle = "#ffc873";
        g.fillRect(x, 64, 54, i % 3 === 1 ? 192 : 114);
        g.fillStyle = "#4a2a18";
        g.fillRect(x + 25, 64, 4, 190);
        g.fillRect(x, 104, 54, 4);
      }
    });
    const wallGlow = canvasTexture(1024, 256, (g) => {
      g.fillStyle = "#000";
      g.fillRect(0, 0, 1024, 256);
      for (let i = 0; i < 8; i++) {
        const x = 40 + i * 124;
        g.fillStyle = "#ffb55c";
        g.fillRect(x, 64, 25, i % 3 === 1 ? 192 : 114);
        g.fillRect(x + 29, 64, 25, i % 3 === 1 ? 192 : 114);
      }
    });
    const front = new THREE.MeshStandardMaterial({
      map: wall,
      emissiveMap: wallGlow,
      emissive: 0xffffff,
      emissiveIntensity: 0.9,
      roughness: 0.9,
    });
    add(box(5, 4.6, 34), [front, front, brick, brick, brick, brick], 10.4, 3.1, -28, setC);
    // the end wall towards the camera: a lit window and a lamp
    add(
      box(1.5, 1.9, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xd8c7a0, roughness: 0.8 }),
      9.9,
      3.0,
      -10.98,
      setC,
    );
    add(box(1.2, 1.6, 0.08), flat(0xffb45c), 9.9, 3.0, -10.96, setC).castShadow = false;
    add(box(0.07, 1.6, 0.1), M.wood, 9.9, 3.0, -10.95, setC);
    add(box(1.2, 0.07, 0.1), M.wood, 9.9, 3.2, -10.95, setC);
    glow(0xffa850, 4.5, 0.35, setC, 9.9, 3.0, -10.7);
    const endLamp = new THREE.PointLight(0xffb060, 26, 13, 1.6);
    endLamp.position.set(8.2, 4.6, -7.5);
    setC.add(endLamp);
    const slate = new THREE.MeshStandardMaterial({ color: 0x20282a, roughness: 0.9 });
    const gable = add(
      new THREE.CylinderGeometry(3.6, 3.6, 35, 3, 1).rotateX(Math.PI / 2),
      slate,
      10.4,
      6.4,
      -28,
      setC,
    );
    gable.rotation.z = Math.PI / 2 + Math.PI / 6 + Math.PI;
    gable.scale.set(0.62, 1, 1);
    const canopy = add(box(5, 0.12, 36), slate, 5.7, 4.75, -28, setC);
    canopy.rotation.z = 0.08;
    for (let i = 0; i < 60; i++)
      add(box(0.05, 0.36, 0.42), M.green, 3.22, 4.36, -10.4 - i * 0.6, setC); // valance
    for (let i = 0; i < 7; i++) {
      const z = -11 - i * 5.7;
      add(new THREE.CylinderGeometry(0.07, 0.1, 3.7, 14), M.green, 3.6, 2.7, z, setC);
      const arc = add(
        new THREE.TorusGeometry(0.7, 0.035, 8, 20, Math.PI / 2),
        M.green,
        4.3,
        3.9,
        z,
        setC,
      );
      arc.rotation.z = Math.PI / 2;
    }
    // platform lamps
    for (let i = 0; i < 5; i++) {
      const z = 0.5 - i * 11,
        x = 3.0;
      add(new THREE.CylinderGeometry(0.045, 0.08, 3.1, 12), M.black, x, 2.4, z, setC);
      add(new THREE.SphereGeometry(0.19, 24, 16), flat(0xffe0a4), x, 4.05, z, setC).castShadow =
        false;
      add(new THREE.ConeGeometry(0.26, 0.16, 20), M.black, x, 4.28, z, setC);
      glow(0xffb866, 2.6, 0.55, setC, x, 4.05, z);
      if (i < 3) {
        const l = new THREE.PointLight(0xffb060, 16, 15, 1.7);
        l.position.set(x - 0.1, 3.9, z);
        setC.add(l);
      }
    }
    // people waiting
    for (const [x, z, h] of [
      [4.3, -7.6, 1.72],
      [4.75, -7.9, 1.6],
      [4.0, -13.5, 1.78],
      [4.9, -18, 1.66],
      [4.2, -23.5, 1.74],
    ]) {
      const coat = new THREE.MeshStandardMaterial({
        color: [0x2a2a30, 0x3b2218, 0x1f2b26][Math.floor(rnd() * 3)],
        roughness: 0.9,
      });
      add(new THREE.CylinderGeometry(0.16, 0.27, h * 0.78, 14), coat, x, 0.86 + h * 0.39, z, setC);
      add(
        new THREE.SphereGeometry(0.115, 16, 12),
        new THREE.MeshStandardMaterial({ color: 0xb98a68, roughness: 0.8 }),
        x,
        0.86 + h * 0.88,
        z,
        setC,
      );
      add(new THREE.CylinderGeometry(0.11, 0.12, 0.16, 16), coat, x, 0.86 + h * 0.98, z, setC);
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 16), coat, x, 0.86 + h * 0.935, z, setC);
    }
    // trunks and a milk churn
    add(
      box(0.9, 0.5, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x4a2c17, roughness: 0.8 }),
      3.7,
      1.1,
      -4.4,
      setC,
    );
    add(
      box(0.6, 0.35, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x5b3a1f, roughness: 0.8 }),
      3.72,
      1.52,
      -4.4,
      setC,
    );
    // the signal on the left shows clear
    add(
      new THREE.CylinderGeometry(0.09, 0.13, 7, 12),
      new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.7 }),
      -3.1,
      3.2,
      -15,
      setC,
    );
    const arm = add(
      box(1.5, 0.28, 0.05),
      phys({ color: 0xa81e14, roughness: 0.4 }),
      -3.75,
      6.2,
      -14.9,
      setC,
    );
    arm.rotation.z = 0.6;
    glow(0x58ffa0, 0.9, 0.9, setC, -3.05, 5.7, -14.7);
    add(
      new THREE.SphereGeometry(0.09, 16, 12),
      flat(0xa8ffd0),
      -3.05,
      5.7,
      -14.8,
      setC,
    ).castShadow = false;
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
  function puff(n, i, pos, size, shade, opacity, rot) {
    let sp = pool[n];
    if (!sp) {
      sp = pool[n] = new THREE.Sprite(
        new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }),
      );
      steam.add(sp);
    }
    sp.visible = opacity > 0.004;
    sp.material.map = puffs[i & 7];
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
  /** Cylinder steam at the sides, low over the ground, from `from` on. */
  function sideSteam(n, t, z, from, until, o) {
    for (let i = 0; i < 90; i++) {
      const b = from + (i / 90) * (until - from),
        a = t - b;
      if (a <= 0) continue;
      const s = i % 2 ? 1 : -1,
        r = [1, 2, 3, 4].map((j) => hash(i * 11 + j + 900));
      const out = 1.7 * (1 - Math.exp(-a * 1.8));
      const pos = new THREE.Vector3(
        s * (1.35 + out * (0.6 + r[0] * 0.7)),
        0.35 + r[1] * 0.35 + a * 0.45,
        z - 1.7 + (r[2] - 0.55) * (0.6 + a * 1.6),
      );
      const l = 0.62 + 0.25 * r[3];
      puff(
        n++,
        i,
        pos,
        0.5 + 1.5 * Math.min(a, 1.6),
        [l * 1.02, l * 0.95, l * 0.86],
        o * Math.min(1, a / 0.1) * Math.max(0, 1 - a / 2.4),
        r[0] * 6.28,
      );
    }
    return n;
  }

  // ---------- the shots ----------
  const { key, rim, rim2, warm, head, nearPt } = lights;
  const dusk = new THREE.HemisphereLight(0x6d8a96, 0x5a3d22, 0);
  scene.add(dusk);
  scene.fog = new THREE.FogExp2(0x1a2322, 0.004);
  const look = new THREE.Vector3();
  const aim = (fov, pos, at, roll = 0) => {
    camera.fov = fov;
    camera.position.set(...pos);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(look.set(...at));
    camera.updateProjectionMatrix();
  };
  const show = (a, c) => {
    setA.visible = a;
    land.visible = !a;
    setC.visible = c;
    stones.visible = !a;
  };

  function shotViaduct(t) {
    show(true, false);
    side.emissiveIntensity = 1.5;
    const v = 17,
      zAt = (b) => -40 + v * b;
    const z = zAt(t);
    E.position.z = z;
    turn(z);
    beam.visible = true;
    beam.material.opacity = 0.6;
    key.intensity = 0;
    dusk.intensity = 1.6;
    rim.intensity = 1.0;
    rim2.intensity = 2.4;
    rim2.position.set(20, 6, -20);
    warm.intensity = 0.8;
    scene.fog.density = 0.0016;
    const n = chimneySteam(t, zAt, () => v, {
      rise: 3.4,
      wind: -0.3,
      tint: [0.72, 0.62, 0.55],
      grow: 1.5,
      alpha: 0.5,
      beat: 21,
    });
    const d = smooth(-0.6, CUT_1 + 0.6, t);
    aim(
      30,
      [-82, lerp(-9.5, -7.5, d), lerp(-36, -27, d)],
      [0, lerp(-1.2, 0.2, d), lerp(-33, -26, d)],
    );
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
    dusk.intensity = 0.55;
    // from high up on the camera's side: a low lamp would flash in the flat, varnished sides
    rim.intensity = 0.7;
    rim2.intensity = 8;
    rim2.position.set(-8, 12, -0.5);
    side.emissiveIntensity = 0.75;
    warm.intensity = 0.7;
    scene.fog.density = 0.006;
    const n = chimneySteam(t, zAt, () => v, {
      rise: 1.9,
      wind: 0.25,
      tint: [0.95, 0.88, 0.8],
      grow: 1.4,
      alpha: 0.6,
      beat: 40,
    });
    // the ground shakes most as the engine goes by
    const near = Math.exp(-Math.pow((z - 1) / 9, 2));
    const j = (k) => (noise(t * 26 + k) - 0.5) * 0.05 * near;
    const pan = smooth(-26, 9, z);
    aim(
      lerp(40, 58, smooth(-22, 2, z)),
      [-3.35 + j(1), 0.95 + j(9), 0.6],
      [
        lerp(-0.2, 0.2, pan) + j(17),
        lerp(1.75, 1.5, pan) + j(23) * 2,
        lerp(-22, 4.6, Math.pow(pan, 1.6)),
      ],
      j(31) * 0.4,
    );
    return n;
  }

  const STOP = 2.55,
    RUN = 40;
  function shotStation(t) {
    show(false, true);
    side.emissiveIntensity = 1.2;
    const zAt = (b) =>
      b >= STOP ? 0 : -RUN * Math.pow(1 - b / STOP, 2) * (b < 0 ? 1 - b * 0.1 : 1);
    const vAt = (b) => (b >= STOP ? 0 : ((2 * RUN) / STOP) * (1 - b / STOP));
    const z = zAt(t);
    E.position.z = z;
    turn(z);
    beam.visible = false;
    key.intensity = 330 * smooth(-16, 0, z) + 40;
    dusk.intensity = 0.5;
    rim.intensity = 3.0;
    rim2.intensity = 2.0;
    rim2.position.set(-6, 3, -12);
    warm.intensity = 1.2;
    scene.fog.density = 0.008;
    let n = chimneySteam(t, zAt, vAt, {
      rise: 2.6,
      wind: 0.4,
      tint: [0.92, 0.88, 0.82],
      grow: 1.25,
      alpha: 0.62,
      beat: 24,
      dt: 0.04,
    });
    n = sideSteam(n, t, z, STOP - 0.75, END - CUT_2, 0.4);
    const d = 1 - Math.pow(1 - clamp01(t / 2.9), 3);
    aim(
      lerp(38, 44, d),
      [lerp(-1.5, 0.4, d), lerp(1.7, 0.65, d), lerp(12.6, 9.6, d)],
      [0, lerp(2.0, 2.45, d), -3],
    );
    return n;
  }

  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const g2 = out.getContext("2d", { willReadFrequently: true });

  function drawAt(t) {
    const n =
      t < CUT_1 ? shotViaduct(t) : t < CUT_2 ? shotTrackside(t - CUT_1) : shotStation(t - CUT_2);
    for (let i = n; i < pool.length; i++) pool[i].visible = false;
    if (t < CUT_1) drawMirror();
    composer.render();
  }

  /** One film frame: several moments of the open shutter averaged (motion blur), then vignette and fades. */
  return function shoot(frame, fps = 30, samples = 0) {
    const t = frame / fps;
    const inPass = t >= CUT_1 && t < CUT_2;
    const S = samples || (inPass ? 12 : t >= CUT_2 && t < CUT_2 + 2.2 ? 3 : 1);
    const sum = new Float32Array(W * H * 3);
    for (let s = 0; s < S; s++) {
      drawAt(
        Math.min(t + ((s / S) * 0.5) / fps, inPass ? CUT_2 - 1e-4 : t < CUT_1 ? CUT_1 - 1e-4 : 1e9),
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
    // two frames of dip at each cut soften it
    const dip = Math.min(1, 0.45 + Math.abs(t - CUT_1) * 6, 0.45 + Math.abs(t - CUT_2) * 6);
    for (let y = 0, i = 0, k = 0; y < H; y++)
      for (let x = 0; x < W; x++, i += 4, k += 3) {
        const u = x / W - 0.5,
          v = y / H - 0.5;
        const vig = (1 - 0.75 * Math.max(0, u * u + v * v - 0.12)) * fade * dip;
        const dith = hash(x * 7919 + y) - 0.5; // breaks up bands in the sky
        img.data[i] = (sum[k] / S) * vig + dith;
        img.data[i + 1] = (sum[k + 1] / S) * vig + dith;
        img.data[i + 2] = (sum[k + 2] / S) * vig + dith;
        img.data[i + 3] = 255;
      }
    g2.putImageData(img, 0, 0);
    return out.toDataURL("image/png");
  };
}
