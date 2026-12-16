// Agent Town, the 3D scene: a Japanese castle town at night on a floating plateau. Standalone:
// three.js only. The page (Town.js) owns the state and the DOM; this file draws it and runs the
// agents. Everything random is seeded, so the town is the same on every visit.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { accents, cityAccents, statuses, saving } from './data.js';
import { marks } from './logos.js';
import { markOf, brandColour } from './brands.js';
import { disposeTownGraphics } from './lifecycle.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const backOut = (t) => { const u = t - 1; return 1 + 2.4 * u * u * u + 1.4 * u * u; };
const P = (r, a) => ({ x: r * Math.cos(a), z: r * Math.sin(a) });
const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const rad = (d) => (d * Math.PI) / 180;
function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Two looks share this scene. 'town' is the Japanese castle town at dusk; 'city' is a daytime
// office-park city of boxy buildings and rooftop billboards (page: experience/city).
const TOWN_COL = { // brown, black and patina
  night: 0x0a0806, ground: 0x2b241c, cliff: 0x120e0b, gravel: 0x9a8e7f, timber: 0x4a352b, tile: 0x5c4a3e,
  stone: 0x7e776c, vermilion: 0xc0452c, gold: 0xe0b24a, lantern: 0xffc878, river: 0x1f5a50,
  sakura: 0xf2a6c2, pine: 0x24493c, moon: 0xe8e2d2, dusk: 0xffdcae,
};
const CITY_COL = { // lawn, asphalt, concrete and glass under a clear sky
  night: 0xbfe2ec, ground: 0x9cc27c, cliff: 0x8a9a78, gravel: 0x5d626b, timber: 0x8d949c, tile: 0xf1efe9,
  stone: 0xd2cdc2, vermilion: 0xe2574c, gold: 0xe0b24a, lantern: 0xffcf4a, river: 0x58b6dc,
  sakura: 0x74c074, pine: 0x3f9a5a, moon: 0xfff4dc, dusk: 0xfff0d0,
};
let COL = TOWN_COL, CITY = false;
// a provider's banner colour, by its place in the list
let ACC = accents, ACCENTS = accents.map((h) => parseInt(h.slice(1), 16)); // the provider colours of the look in use

const SCALE = 1.06; // buildings are drawn a little larger than their plots
const RING = 3.5; // the road around the castle
const KEEP_AT = { x: 0, z: -7.0 }; // where the castle stands: at the head of the runtime field
const BRIDGE = [10.2, 12.2]; // the one bridge, on the centre lane (z from, to)
const FIELD = { x0: -5.6, x1: 5.6, z0: -3.3, z1: 7.7 }; // the open field in the middle of town, where agents are parked in their runtimes
const GATE_X = 6.9; // the two lanes beside the field, each with a gateway
const inField = (p, m = 0) => p.x > FIELD.x0 - m && p.x < FIELD.x1 + m && p.z > FIELD.z0 - m && p.z < FIELD.z1 + m;
const BOX = { x0: -22.4, x1: 22.4, z0: -16.8, z1: 18.6 }; // the town is a rectangle
const CENTER = { x: 0, z: (BOX.z0 + BOX.z1) / 2 };
const riverZ = (x) => 11.2 + 0.38 * Math.sin(x * 0.3);
const inBox = (p, m = 0) => p.x > BOX.x0 + m && p.x < BOX.x1 - m && p.z > BOX.z0 + m && p.z < BOX.z1 - m;
const BOARD_W = 3.7; // a hoarding's width

/* ---------- layout: a few streets with bends, buildings along them ---------- */
function layout(services, outposts) {
  const street = (id, sweep, pts) => ({ id, sweep, pts: pts.map(([x, z]) => ({ x, z })) });
  // a point on a street, added as a vertex so doors and side streets join it exactly
  const at = (st, v, axis = 'x') => {
    const o = axis === 'x' ? 'z' : 'x';
    for (let i = 0; i < st.pts.length - 1; i++) {
      const a = st.pts[i], b = st.pts[i + 1];
      if (v < Math.min(a[axis], b[axis]) - 1e-6 || v > Math.max(a[axis], b[axis]) + 1e-6) continue;
      if (Math.abs(a[axis] - v) < 0.02) return a;
      if (Math.abs(b[axis] - v) < 0.02) return b;
      const p = { [axis]: v, [o]: lerp(a[o], b[o], (v - a[axis]) / (b[axis] - a[axis])) };
      st.pts.splice(i + 1, 0, p);
      return p;
    }
    return st.pts[0];
  };
  const K = KEEP_AT;
  // Four streets wind across the town, each with one row of buildings on its far side, so every
  // building faces the viewer. They bend differently from one another, and each building is set
  // square to its own stretch of street, so the town reads as grown, not ruled.
  // `sweep`: when its lanterns come on as Nasiko arrives (0 first).
  const S = {
    s1: street('s1', 0.5, [[-19.8, -9.6], [-15, -11.2], [-8, -10.0], [0, -10.5], [7, -11.2], [14, -9.9], [19.6, -10.8]]),
    // the two middle streets stop at the lanes beside the runtime field
    s2w: street('s2w', 0.3, [[-19.4, -4.9], [-14, -3.8], [-9.5, -5.0], [-GATE_X, -4.5]]),
    s2e: street('s2e', 0.3, [[GATE_X, -4.4], [9.5, -3.9], [14, -5.2], [19.8, -4.2]]),
    s3w: street('s3w', 0.3, [[-19.8, 2.0], [-14.5, 3.3], [-9.5, 2.2], [-GATE_X, 2.6]]),
    s3e: street('s3e', 0.3, [[GATE_X, 2.7], [9.5, 3.2], [14, 1.8], [19.6, 2.9]]),
    s4: street('s4', 0.5, [[-19.4, 8.9], [-14, 7.9], [-7, 9.0], [0, 8.5], [7, 7.8], [14, 9.1], [19.8, 8.2]]),
    front: street('front', 0.85, [[-20, 16.0], [-12, 17.2], [-4, 16.3], [0, 16.6], [7, 17.3], [14, 16.2], [20, 16.9]]),
    laneW: street('laneW', 0.6, [[-19.8, -9.6], [-20.4, -7.2], [-19.4, -4.9], [-20.2, -1.4], [-19.8, 2.0], [-20.3, 5.6], [-19.4, 8.9]]),
    laneE: street('laneE', 0.6, [[19.6, -10.8], [20.3, -7.4], [19.8, -4.2], [20.3, -0.6], [19.6, 2.9], [20.2, 5.5], [19.8, 8.2]]),
    south: street('south', 0.6, [[0, 8.5], [0, BRIDGE[0]]]),
    over: street('over', 0.7, [[0, BRIDGE[1]], [0, 16.6]]),
  };
  // one lane down each side of the field, from the back street to the front one; a gateway stands on each
  S.gateW = street('gateW', 0.05, [[-GATE_X, 0], [-GATE_X - 0.25, -7.4], [-GATE_X, -4.5], [-GATE_X + 0.2, -1.0], [-GATE_X, 2.6], [-GATE_X - 0.2, 5.6], [-GATE_X, 0]]);
  S.gateE = street('gateE', 0.05, [[GATE_X, 0], [GATE_X + 0.25, -7.4], [GATE_X, -4.4], [GATE_X - 0.2, -1.0], [GATE_X, 2.7], [GATE_X + 0.2, 5.6], [GATE_X, 0]]);
  [S.gateW, S.gateE].forEach((st) => { const x = st.pts[0].x; st.pts[0] = at(S.s1, x); st.pts[st.pts.length - 1] = at(S.s4, x); });

  const nodes = [], has = new Set(services.map((s) => s.id));
  const BACK = { governance: 2.7, knowledge: 2.55, memory: 2.35, cloud: 2.3, tools: 2.9 };
  // a lot on the far side of a street at x: set back from the door, square to the street there
  const lot = (st, x, back) => {
    const door = at(st, x), i = st.pts.indexOf(door), a = st.pts[Math.max(0, i - 1)], b = st.pts[Math.min(st.pts.length - 1, i + 1)];
    const L = Math.max(0.001, dist(a, b));
    let nx = (b.z - a.z) / L, nz = -(b.x - a.x) / L; // across the street
    if (nz > 0) { nx = -nx; nz = -nz; } // toward the far side
    return { door, pos: { x: door.x + nx * back, z: door.z + nz * back }, face: Math.atan2(-nx, -nz) };
  };
  const put = (id, st, x) => { if (has.has(id)) nodes.push({ id, kind: 'service', ...lot(st, x, BACK[id] || 2.2) }); };
  // no two rows line up: each building has its own place along its street
  [['frameworks', S.s1, -16.8], ['cicd', S.s1, -10.4], ['evals', S.s2w, -15.6], ['cloud', S.s2w, -10.9]].forEach((a) => put(...a)); // build and test
  [['models', S.s1, 10.3], ['knowledge', S.s1, 16.6], ['memory', S.s2e, 11.1], ['ontology', S.s2e, 15.8]].forEach((a) => put(...a)); // think and remember
  [['identity', S.s3w, -16.6], ['secrets', S.s3w, -10.5], ['guardrails', S.s4, -15.7], ['governance', S.s4, -10.9]].forEach((a) => put(...a)); // trust and control
  [['tools', S.s3e, 10.9], ['payments', S.s3e, 16.4], ['humans', S.s4, 10.3], ['sandbox', S.s4, 15.9]].forEach((a) => put(...a)); // act
  // the existing systems: one row across the river, along the front of the town
  const fx = [-17.6, -12.3, -7.5, -2.9, 3.4, 10.2, 16.8];
  outposts.forEach((s, i) => nodes.push({ id: s.id, kind: 'outpost', variant: i, ...lot(S.front, fx[i % fx.length], 2.35) }));
  nodes.forEach((n) => Object.assign(n, { enabled: true, k: 1, provider: 0, pulse: 0, rewire: 0, glow: [], spin: [], h: 2.4 }));


  // the road graph agents walk under Nasiko
  const V = [], ids = new Map(), adj = [];
  const vid = (p) => {
    const key = `${Math.round(p.x * 40)},${Math.round(p.z * 40)}`;
    if (!ids.has(key)) { ids.set(key, V.length); V.push({ x: p.x, z: p.z }); adj.push([]); }
    return ids.get(key);
  };
  const link = (pts) => pts.forEach((p, i) => {
    if (!i) return;
    const a = vid(pts[i - 1]), b = vid(p), w = dist(pts[i - 1], p);
    if (a !== b) { adj[a].push([b, w]); adj[b].push([a, w]); }
  });
  const streets = Object.values(S);
  streets.forEach((st) => link(st.pts));
  link([{ x: 0, z: BRIDGE[0] }, { x: 0, z: BRIDGE[1] }]);
  link(Array.from({ length: 29 }, (_, i) => ({ x: K.x + RING * Math.cos((i / 28) * TAU), z: RING * Math.sin((i / 28) * TAU) })));
  return { nodes, streets, V, adj, vid };
}

/* ---------- textures: one timber-framed bay with a shoji window ---------- */
function bayTextures() {
  const mk = (draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const lattice = (g, colour) => {
    g.fillStyle = colour;
    [26, 37].forEach((x) => g.fillRect(x, 18, 2, 30));
    [27, 37].forEach((y) => g.fillRect(15, y, 34, 2));
  };
  const map = mk((g) => {
    g.fillStyle = '#d8d0c2'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#33241d'; g.fillRect(0, 0, 4, 64); g.fillRect(60, 0, 4, 64); g.fillRect(0, 0, 64, 6); g.fillRect(0, 54, 64, 10);
    g.fillStyle = '#33241d'; g.fillRect(13, 16, 38, 34);
    g.fillStyle = '#9b927f'; g.fillRect(15, 18, 34, 30);
    lattice(g, '#33241d');
  });
  const glow = mk((g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#fff'; g.fillRect(15, 18, 34, 30);
    lattice(g, '#000');
  });
  const plain = mk((g) => { // a storehouse wall: plaster, a dark base, one small barred window
    g.fillStyle = '#e2dbcf'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#2b2520'; g.fillRect(0, 44, 64, 20);
    g.fillStyle = '#33241d'; g.fillRect(26, 14, 12, 14);
  });
  const plainGlow = mk((g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.fillRect(28, 16, 8, 10); });
  return { map, glow, plain, plainGlow };
}

/* ---------- city walls: one window per cell, or a plain panel ---------- */
function cityTextures() {
  const mk = (draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const glass = mk((g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
    const sky = g.createLinearGradient(0, 10, 0, 52);
    sky.addColorStop(0, '#8fb4cc'); sky.addColorStop(1, '#5b7f99');
    g.fillStyle = sky; g.fillRect(9, 11, 46, 42);
    g.fillStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.moveTo(9, 11); g.lineTo(34, 11); g.lineTo(9, 40); g.fill();
  });
  const panel = mk((g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, 0, 64, 2); g.fillRect(0, 0, 2, 64);
  });
  return { glass, panel };
}

/* ---------- a hipped roof with flared, upturned eaves ---------- */
function roofGeo(w, d, h, o = 0.42, lift = 0.2) {
  const S = 6, n = 4 * S;
  const ra = Math.max(0.03, ((w - d) / 2) * 0.9), rb = Math.max(0.03, ((d - w) / 2) * 0.9);
  const a0 = w / 2 + o, b0 = d / 2 + o;
  const rings = [
    [a0, b0, 0, lift],
    [lerp(a0, ra, 0.52), lerp(b0, rb, 0.52), h * 0.3, lift * 0.3],
    [lerp(a0, ra, 0.82), lerp(b0, rb, 0.82), h * 0.68, 0],
    [ra, rb, h, 0],
  ];
  const cols = Math.max(8, Math.round(((a0 + b0) * 4) / 0.2));
  const pos = [], uv = [];
  rings.forEach(([a, b, y, l], r) => {
    const cs = [[a, b], [-a, b], [-a, -b], [a, -b]];
    for (let i = 0; i <= n; i++) { // one extra column, so the tile pattern closes cleanly
      const s = Math.floor(i / S) % 4, t = (i % S) / S;
      const [x0, z0] = cs[s], [x1, z1] = cs[(s + 1) % 4];
      pos.push(lerp(x0, x1, t), y + l * (2 * Math.abs(t - 0.5)) ** 2.2, lerp(z0, z1, t));
      uv.push((i / n) * cols, r * 2);
    }
  });
  const idx = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * (n + 1) + i, b = a + 1, e = a + n + 1, c = e + 1;
      idx.push(a, e, b, b, e, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// kawara: rows of rounded tiles, seen as ridges running down the roof
function tileTexture() {
  const c = document.createElement('canvas');
  c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 32, 0);
  grad.addColorStop(0, '#5a5a5a'); grad.addColorStop(0.45, '#bdbdbd'); grad.addColorStop(0.8, '#858585'); grad.addColorStop(1, '#3f3f3f');
  g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
  g.fillStyle = 'rgba(24, 18, 12, 0.4)'; g.fillRect(0, 14, 32, 2); g.fillRect(0, 30, 32, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// a soft round glow, for light pooling on the ground
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.25, 'rgba(255,255,255,0.55)'); grad.addColorStop(0.6, 'rgba(255,255,255,0.14)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- the building kit ---------- */
function makeKit(node, M, tex) {
  const g = new THREE.Group();
  const texCache = new Map();
  const add = (geo, mat, x = 0, y = 0, z = 0, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const wallMat = (bays, stories, plain) => {
    const key = `${bays}:${stories}:${plain}`;
    if (texCache.has(key)) return texCache.get(key);
    const map = (plain ? tex.plain : tex.map).clone(), glow = (plain ? tex.plainGlow : tex.glow).clone();
    [map, glow].forEach((t) => { t.repeat.set(bays, stories); t.needsUpdate = true; });
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: node.warm || COL.lantern, emissiveIntensity: 1, roughness: 0.92 });
    node.glow.push(m);
    texCache.set(key, m);
    return m;
  };
  const k = {
    g, M,
    box: (w, h, d, x = 0, y = 0, z = 0, mat = M.timber) => add(new THREE.BoxGeometry(w, h, d), mat, x, y + h / 2, z),
    cyl: (rb, rt, h, x = 0, y = 0, z = 0, mat = M.timber, seg = 12) => add(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y + h / 2, z),
    walls: (w, h, d, x = 0, y = 0, z = 0, { stories = 1, plain = false } = {}) => {
      const bw = plain ? Math.max(1, Math.round(w / 1.3)) : Math.max(1, Math.round(w / 0.62));
      const bd = plain ? Math.max(1, Math.round(d / 1.3)) : Math.max(1, Math.round(d / 0.62));
      const front = wallMat(bw, stories, plain), side = wallMat(bd, stories, plain);
      return add(new THREE.BoxGeometry(w, h, d), [side, side, M.timber, M.timber, front, front], x, y + h / 2, z);
    },
    roof: (w, d, h, x = 0, y = 0, z = 0, o = 0.42, mat = M.tile) => add(roofGeo(w, d, h, o, o * 0.5), mat, x, y, z),
    // walls under a roof
    tier: (w, h, d, x = 0, y = 0, z = 0, { roof = Math.max(0.5, h * 0.75), o = 0.42, stories = 1, plain = false } = {}) => {
      k.walls(w, h, d, x, y, z, { stories, plain });
      k.roof(w, d, roof, x, y + h, z, o);
      return y + h + roof;
    },
    accent: (geo, x = 0, y = 0, z = 0) => add(geo, node.accentMat, x, y, z, false),
    // a nobori: the tall banner outside a shop. Its colour is the provider.
    banner: (x, z, h = 1.9) => {
      k.cyl(0.03, 0.03, h, x, 0, z, M.timber, 6);
      k.box(0.34, 0.03, 0.03, x + 0.14, h - 0.08, z);
      k.accent(new THREE.BoxGeometry(0.3, h * 0.6, 0.025), x + 0.17, h * 0.62, z);
    },
    // a paper lantern by the door
    lantern: (x, y, z, r = 0.14) => k.accent(new THREE.SphereGeometry(r, 10, 8), x, y, z).scale.set(1, 1.25, 1),
    // city: a flat-roofed block with a grid of windows; `plain` for a windowless one
    block: (w, h, d, x = 0, y = 0, z = 0, { tint = 0xf2efe8, plain = false, cap = true, floors = Math.max(1, Math.round(h / 0.62)) } = {}) => {
      const mat = (cols) => {
        const key = `c:${cols}:${floors}:${tint}:${plain}`;
        if (texCache.has(key)) return texCache.get(key);
        const map = (plain ? tex.city.panel : tex.city.glass).clone();
        map.repeat.set(plain ? Math.max(1, Math.round(cols / 2)) : cols, plain ? 1 : floors);
        map.needsUpdate = true;
        const m = new THREE.MeshStandardMaterial({ map, color: tint, roughness: 0.55, metalness: 0.05 });
        m.userData.tint = tint;
        node.glow.push(m);
        texCache.set(key, m);
        return m;
      };
      const front = mat(Math.max(1, Math.round(w / 0.6))), side = mat(Math.max(1, Math.round(d / 0.6)));
      add(new THREE.BoxGeometry(w, h, d), [side, side, M.plaster, M.plaster, front, front], x, y + h / 2, z);
      if (cap) add(new THREE.BoxGeometry(w + 0.14, 0.1, d + 0.14), M.plaster, x, y + h + 0.05, z);
      return y + h + (cap ? 0.1 : 0);
    },
    // a coloured band across a building's front: the provider's colour
    stripe: (w, x, y, z) => k.accent(new THREE.BoxGeometry(w, 0.16, 0.06), x, y, z),
    posts: (w, d, h, x = 0, y = 0, z = 0, t = 0.09, mat = M.timber) => {
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => k.box(t, h, t, x + (sx * w) / 2, y, z + (sz * d) / 2, mat));
    },
  };
  return k;
}

const SHAPES = {
  // a brewery-like power house: a long hall, a tall chimney with an ember, a turning waterwheel
  models(k, n) {
    k.box(3.2, 0.14, 2.1, 0, 0, 0, k.M.stone);
    k.tier(2.8, 1.15, 1.7, 0, 0.14, 0.05, { roof: 0.95 });
    k.cyl(0.36, 0.22, 3.5, 0.95, 0, -0.75, k.M.stone, 10);
    k.accent(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 10), 0.95, 3.52, -0.75);
    const hub = new THREE.Group(), wheel = new THREE.Group();
    hub.position.set(-1.56, 0.95, 0.15);
    hub.rotation.y = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.06, 6, 20), k.M.timber);
    rim.castShadow = true;
    wheel.add(rim);
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.06), k.M.timber);
      s.rotation.z = (i * Math.PI) / 4;
      wheel.add(s);
    }
    hub.add(wheel);
    k.g.add(hub);
    n.spin.push(wheel);
    k.banner(1.55, 1.15);
    return 3.7;
  },
  // two storehouses and a well
  cloud(k) {
    k.tier(1.5, 1.25, 1.35, -0.85, 0, -0.1, { plain: true, roof: 0.8 });
    k.tier(1.25, 0.95, 1.15, 0.75, 0, 0.1, { plain: true, roof: 0.65 });
    k.cyl(0.26, 0.26, 0.3, 0.9, 0, 1.2, k.M.stone, 8);
    k.posts(0.5, 0.01, 0.75, 0.9, 0, 1.2, 0.05);
    k.roof(0.45, 0.3, 0.2, 0.9, 0.75, 1.2, 0.14);
    k.banner(-1.75, 0.95);
    return 2.4;
  },
  // a checkpoint: guardhouse behind a roofed gate
  identity(k) {
    k.tier(1.9, 1.0, 1.3, 0, 0, -0.45);
    k.box(0.16, 1.3, 0.16, -0.75, 0, 0.9);
    k.box(0.16, 1.3, 0.16, 0.75, 0, 0.9);
    k.box(1.9, 0.12, 0.2, 0, 1.2, 0.9);
    k.roof(1.7, 0.4, 0.38, 0, 1.32, 0.9, 0.26);
    k.box(1.35, 0.07, 0.07, 0, 0.55, 0.9, k.M.vermilion);
    k.lantern(-0.75, 1.0, 1.1);
    k.banner(1.2, 0.95);
    return 2.3;
  },
  // a treasure house: thick plaster, one heavy door
  secrets(k) {
    k.box(2.5, 0.34, 2.1, 0, 0, 0, k.M.stone);
    k.tier(2.1, 1.5, 1.7, 0, 0.34, 0, { plain: true, roof: 1.0, o: 0.36 });
    k.box(0.66, 0.92, 0.1, 0, 0.34, 0.86, k.M.timber);
    k.accent(new THREE.BoxGeometry(0.5, 0.76, 0.06), 0, 0.8, 0.9);
    k.box(0.9, 0.12, 0.4, 0, 0.1, 1.2, k.M.stone);
    k.banner(1.5, 0.9);
    return 3.1;
  },
  // carpenters: a workshop, and a frame going up next to it
  frameworks(k) {
    k.tier(1.9, 1.0, 1.5, -0.6, 0, 0);
    k.posts(1.1, 1.1, 1.5, 1.2, 0, 0, 0.1);
    k.box(1.3, 0.1, 0.1, 1.2, 1.5, -0.55);
    k.box(1.3, 0.1, 0.1, 1.2, 1.5, 0.55);
    k.box(0.1, 0.1, 1.3, 0.65, 1.5, 0);
    k.box(0.1, 0.1, 1.3, 1.75, 1.5, 0);
    k.box(0.1, 0.1, 1.5, 1.2, 1.95, 0).rotation.z = 0;
    k.box(0.9, 0.16, 0.5, 1.2, 0, 0.1, k.M.plank);
    k.box(0.7, 0.14, 0.4, 1.25, 0.16, 0.05, k.M.plank);
    k.banner(-1.75, 0.95);
    return 2.4;
  },
  // a two-storey town office
  cicd(k) {
    k.tier(2.1, 0.9, 1.7, 0, 0, 0, { roof: 0.34, o: 0.5 });
    k.tier(1.5, 0.8, 1.15, 0, 0.92, 0, { roof: 0.75 });
    k.lantern(-0.8, 0.62, 0.96);
    k.lantern(0.8, 0.62, 0.96);
    k.banner(1.5, 1.0);
    return 2.8;
  },
  // a three-storey pagoda
  knowledge(k) {
    k.box(2.6, 0.22, 2.6, 0, 0, 0, k.M.stone);
    let y = 0.22;
    [2.0, 1.6, 1.2].forEach((w, i) => {
      k.walls(w, 0.7, w, 0, y, 0);
      k.roof(w, w, i === 2 ? 0.75 : 0.36, 0, y + 0.7, 0, 0.55);
      y += 0.98;
    });
    k.cyl(0.035, 0.02, 1.1, 0, y + 0.42, 0, k.M.gold, 6);
    [0.2, 0.42, 0.64].forEach((dy) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09 - dy * 0.05, 0.02, 5, 10), k.M.gold);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, y + 0.5 + dy, 0);
      k.g.add(ring);
    });
    k.banner(1.6, 1.25);
    return 4.6;
  },
  // a long archive hall
  memory(k) {
    k.box(3.2, 0.2, 1.9, 0, 0, 0, k.M.stone);
    k.tier(2.9, 0.9, 1.5, 0, 0.2, 0, { roof: 0.95, o: 0.45 });
    k.box(0.7, 0.1, 0.5, 0, 0.05, 1.1, k.M.stone);
    k.lantern(-1.0, 0.9, 0.95);
    k.lantern(1.0, 0.9, 0.95);
    k.banner(1.85, 1.0);
    return 2.5;
  },
  // market street: stalls on both sides of the road, a noren on each
  tools(k) {
    [-1, 1].forEach((sx) => [-1.35, 0, 1.35].forEach((z, j) => {
      const x = sx * 1.3;
      k.box(0.85, 0.6, 0.85, x, 0, z, k.M.plank);
      k.roof(0.85, 0.85, 0.32, x, 0.6, z, 0.24);
      k.accent(new THREE.BoxGeometry(0.03, 0.24, 0.7), x - sx * 0.47, 0.44, z);
      if ((j + (sx > 0 ? 1 : 0)) % 2) k.lantern(x - sx * 0.52, 0.72, z + 0.42, 0.09);
    }));
    return 1.7;
  },
  // a dojo with a walled sand yard
  sandbox(k) {
    k.tier(1.9, 1.0, 1.2, 0, 0, -0.8, { roof: 0.8 });
    k.box(2.5, 0.04, 1.7, 0, 0, 0.75, k.M.sand);
    [[0, 1.62, 2.7, 0.12], [-1.3, 0.75, 0.12, 1.86], [1.3, 0.75, 0.12, 1.86]].forEach(([x, z, w, d]) => {
      k.box(w, 0.4, d, x, 0, z, k.M.plaster);
      k.box(w + 0.1, 0.07, d + 0.1, x, 0.4, z, k.M.tile);
    });
    k.cyl(0.05, 0.05, 0.7, -0.5, 0, 0.8, k.M.timber, 6);
    k.accent(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 12), -0.5, 0.75, 0.8).rotation.x = Math.PI / 2;
    k.cyl(0.05, 0.05, 0.7, 0.5, 0, 0.9, k.M.timber, 6);
    k.banner(1.65, 1.5);
    return 2.3;
  },
  // a police box, and a fire watchtower with a lamp
  guardrails(k) {
    k.tier(1.45, 0.9, 1.2, 0.55, 0, 0);
    k.lantern(0.55, 0.62, 0.74);
    const x = -0.95;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const leg = k.box(0.08, 2.5, 0.08, x + sx * 0.3, 0, sz * 0.3);
      leg.rotation.z = -sx * 0.07;
      leg.rotation.x = sz * 0.07;
    });
    k.box(0.9, 0.07, 0.9, x, 1.3, 0);
    k.box(0.95, 0.07, 0.95, x, 2.4, 0);
    k.posts(0.7, 0.7, 0.6, x, 2.47, 0, 0.06);
    k.roof(0.75, 0.75, 0.4, x, 3.07, 0, 0.24);
    k.lantern(x, 2.78, 0, 0.13);
    k.banner(1.55, 0.85);
    return 3.7;
  },
  // a school hall with a bell pavilion
  evals(k) {
    k.tier(2.7, 1.0, 1.5, 0, 0, -0.4, { roof: 0.85 });
    k.box(0.9, 0.12, 0.9, 1.0, 0, 1.0, k.M.stone);
    k.posts(0.6, 0.6, 1.1, 1.0, 0.12, 1.0, 0.08);
    k.roof(0.7, 0.7, 0.42, 1.0, 1.22, 1.0, 0.26);
    k.accent(new THREE.CylinderGeometry(0.13, 0.17, 0.32, 10), 1.0, 0.86, 1.0);
    k.banner(-1.75, 0.6);
    return 2.4;
  },
  // a tea house: an open pavilion on a deck
  humans(k) {
    k.box(2.3, 0.2, 2.0, 0, 0, 0, k.M.plank);
    k.walls(1.3, 0.85, 0.9, -0.2, 0.2, -0.4);
    k.posts(1.9, 1.6, 0.95, 0, 0.2, 0, 0.08);
    k.roof(2.0, 1.7, 0.8, 0, 1.15, 0, 0.42);
    k.lantern(0.65, 0.78, 0.55, 0.16);
    k.box(0.5, 0.08, 0.3, 0.5, 0.2, 0.5, k.M.timber);
    k.banner(1.5, 1.1);
    return 2.3;
  },
  // a court: a raised hall with a double roof, up a flight of steps
  governance(k) {
    k.box(3.3, 0.42, 2.5, 0, 0, 0, k.M.stone);
    k.box(1.1, 0.14, 0.5, 0, 0, 1.45, k.M.stone);
    k.box(1.1, 0.28, 0.3, 0, 0, 1.3, k.M.stone);
    k.tier(2.7, 1.05, 1.9, 0, 0.42, 0, { roof: 0.4, o: 0.55 });
    k.tier(1.9, 0.7, 1.2, 0, 1.5, 0, { roof: 0.95, o: 0.5 });
    k.lantern(-0.9, 1.0, 1.05);
    k.lantern(0.9, 1.0, 1.05);
    k.banner(1.9, 1.35);
    return 3.6;
  },
  // an observatory: a hall, and a tower carrying turning rings (what is related to what)
  ontology(k, n) {
    k.tier(1.9, 0.95, 1.4, -0.45, 0, 0, { roof: 0.75 });
    k.box(1.0, 0.18, 1.0, 1.1, 0, 0, k.M.stone);
    k.walls(0.8, 1.5, 0.8, 1.1, 0.18, 0, { stories: 2 });
    k.box(1.0, 0.08, 1.0, 1.1, 1.68, 0);
    const orb = new THREE.Group();
    orb.position.set(1.1, 2.35, 0);
    [[0, 0], [Math.PI / 2, 0], [Math.PI / 4, Math.PI / 3]].forEach(([rx, ry], i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 - i * 0.07, 0.025, 6, 28), i === 2 ? k.M.gold : n.accentMat);
      ring.rotation.set(rx, ry, 0);
      orb.add(ring);
    });
    orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), k.M.gold));
    const tilt = new THREE.Group();
    tilt.rotation.x = Math.PI / 2; // so the spin is around the tower's axis
    tilt.position.copy(orb.position);
    orb.position.set(0, 0, 0);
    tilt.add(orb);
    k.g.add(tilt);
    n.spin.push(orb);
    k.banner(-1.6, 0.95);
    return 3.0;
  },
  // a counting house: a merchant's hall with a great coin for a sign
  payments(k) {
    k.box(2.6, 0.16, 1.9, 0, 0, 0, k.M.stone);
    k.tier(2.2, 1.0, 1.5, 0, 0.16, 0, { roof: 0.9 });
    k.cyl(0.05, 0.05, 1.9, 1.5, 0, 0.9, k.M.timber, 6);
    const coin = k.accent(new THREE.TorusGeometry(0.3, 0.1, 8, 24), 1.5, 2.1, 0.9);
    coin.scale.z = 0.4;
    [[-0.9, 0.95, 3], [-0.62, 1.0, 2], [-0.76, 1.22, 1]].forEach(([x, z, c]) => {
      for (let i = 0; i < c; i++) k.cyl(0.12, 0.12, 0.07, x, 0.16 + i * 0.08, z, k.M.gold, 12);
    });
    k.lantern(0.6, 0.8, 0.86);
    k.banner(-1.55, 0.6);
    return 2.6;
  },
  // across the river: a small trading house, a little different each time
  outpost(k, n) {
    const v = n.variant;
    const h = [0.95, 0.85, 1.0, 0.9, 0.95, 0.85, 1.0][v % 7];
    if (v % 3 === 1) {
      k.tier(1.7, h, 1.4, 0, 0, 0, { roof: 0.3, o: 0.45 });
      k.tier(1.2, 0.7, 0.95, 0, h, 0, { roof: 0.65 });
      n.h = 2.6;
    } else if (v % 3 === 2) {
      k.tier(1.5, h, 1.3, -0.35, 0, 0, { roof: 0.75 });
      k.tier(0.9, 0.7, 0.9, 0.85, 0, 0.15, { plain: true, roof: 0.5, o: 0.3 });
      n.h = 2.1;
    } else {
      k.tier(1.8, h, 1.35, 0, 0, 0, { roof: 0.85 });
      n.h = 2.2;
    }
    k.lantern(-0.5, 0.62, 0.78, 0.1);
    k.banner(1.2, 0.8, 1.6);
    return n.h;
  },
};

/* ---------- the city's buildings: one shape per service, all flat roofs and glass ---------- */
const CITY_SHAPES = {
  // an AI lab: a low hall and a tall tower
  models(k) {
    k.block(2.7, 1.2, 1.8, -0.25, 0, 0.1, { tint: 0xe9eef2 });
    const top = k.block(1.3, 3.5, 1.3, 0.75, 0, -0.2, { tint: 0xdfe9f2 });
    k.box(0.5, 0.3, 0.5, 0.75, top, -0.2, k.M.timber);
    k.stripe(1.34, 0.75, 2.9, 0.46);
    return 3.9;
  },
  // a data centre: long, low, windowless, chillers on the roof
  cloud(k) {
    k.block(3.0, 1.05, 1.9, 0, 0, 0, { plain: true, tint: 0xd9dde0 });
    [-1.05, -0.35, 0.35, 1.05].forEach((x) => { k.cyl(0.24, 0.24, 0.3, x, 1.15, -0.35, k.M.timber, 12); k.cyl(0.2, 0.2, 0.05, x, 1.45, -0.35, k.M.plaster, 12); });
    k.stripe(3.04, 0, 0.62, 0.96);
    return 1.6;
  },
  // a security office with a barrier out front
  identity(k) {
    k.block(2.0, 1.7, 1.5, 0, 0, -0.35, { tint: 0xf3ead8 });
    k.box(0.5, 0.6, 0.5, -0.95, 0, 0.95, k.M.stone);
    k.box(1.5, 0.07, 0.07, 0.05, 0.45, 0.95, k.M.vermilion);
    k.stripe(2.04, 0, 1.35, 0.41);
    return 1.9;
  },
  // a vault: a grey cube with one round door
  secrets(k) {
    k.block(2.2, 1.75, 1.8, 0, 0, 0, { plain: true, tint: 0x8f969e });
    k.accent(new THREE.CylinderGeometry(0.52, 0.52, 0.1, 28), 0, 0.88, 0.93).rotation.x = Math.PI / 2;
    k.cyl(0.14, 0.14, 0.14, 0, 0.81, 0.97, k.M.timber, 12).rotation.x = Math.PI / 2;
    return 2.0;
  },
  // a workshop, and a steel frame going up beside it
  frameworks(k) {
    k.block(1.9, 1.25, 1.5, -0.6, 0, 0, { tint: 0xf0e6d6 });
    k.posts(1.1, 1.1, 1.9, 1.2, 0, 0, 0.08);
    [[1.3, 0.08, 0.08, 1.2, -0.55], [1.3, 0.08, 0.08, 1.2, 0.55]].forEach(([w, h, d, x, z]) => { k.box(w, h, d, x, 1.9, z); k.box(w, h, d, x, 1.0, z); });
    [0.65, 1.75].forEach((x) => { k.box(0.08, 0.08, 1.3, x, 1.9, 0); k.box(0.08, 0.08, 1.3, x, 1.0, 0); });
    k.stripe(1.94, -0.6, 0.95, 0.76);
    return 2.1;
  },
  // a two-step office
  cicd(k) {
    k.block(2.3, 1.25, 1.7, 0, 0, 0, { tint: 0xe6ecef });
    k.block(1.5, 1.25, 1.2, -0.25, 1.35, -0.1, { tint: 0xe6ecef });
    k.stripe(1.54, -0.25, 2.2, 0.51);
    return 2.8;
  },
  // a library: three steps up
  knowledge(k) {
    let y = 0;
    [2.3, 1.8, 1.3].forEach((w) => { y = k.block(w, 1.05, w, 0, y, 0, { tint: 0xf4efe2 }); });
    k.stripe(1.34, 0, 3.0, 0.66);
    return 3.6;
  },
  // an archive: three tanks and an office
  memory(k) {
    [-0.9, 0, 0.9].forEach((x, i) => {
      k.cyl(0.42, 0.42, 1.5 + i * 0.4, x, 0, -0.3, k.M.plaster, 18);
      k.accent(new THREE.TorusGeometry(0.43, 0.03, 6, 22), x, 1.0, -0.3).rotation.x = Math.PI / 2;
    });
    k.block(1.4, 0.7, 0.8, 0, 0, 0.75, { tint: 0xe9eef2 });
    return 2.5;
  },
  // an observatory: an office, and a tower carrying turning rings
  ontology(k, n) {
    k.block(1.9, 1.3, 1.4, -0.45, 0, 0, { tint: 0xeef0e6 });
    k.block(0.85, 2.0, 0.85, 1.1, 0, 0, { tint: 0xeef0e6 });
    const tilt = new THREE.Group(), orb = new THREE.Group();
    tilt.position.set(1.1, 2.75, 0);
    tilt.rotation.x = Math.PI / 2;
    [[0, 0], [Math.PI / 2, 0], [Math.PI / 4, Math.PI / 3]].forEach(([rx, ry], i) => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5 - i * 0.07, 0.03, 6, 28), i === 2 ? k.M.gold : n.accentMat);
      ring.rotation.set(rx, ry, 0);
      orb.add(ring);
    });
    orb.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), k.M.gold));
    tilt.add(orb);
    k.g.add(tilt);
    n.spin.push(orb);
    return 3.2;
  },
  // a row of kiosks under coloured canopies
  tools(k) {
    [-1, 1].forEach((sx) => [-1.3, 0, 1.3].forEach((z) => {
      k.box(0.85, 0.62, 0.85, sx * 1.25, 0, z, k.M.plaster);
      k.accent(new THREE.BoxGeometry(1.0, 0.08, 1.0), sx * 1.25, 0.68, z);
    }));
    return 1.4;
  },
  // a bank: columns, and a coin on a pole
  payments(k) {
    k.box(2.6, 0.18, 1.9, 0, 0, 0, k.M.stone);
    k.block(2.2, 1.5, 1.3, 0, 0.18, -0.2, { tint: 0xf5f0e4 });
    [-0.9, -0.3, 0.3, 0.9].forEach((x) => k.cyl(0.09, 0.09, 1.5, x, 0.18, 0.62, k.M.plaster, 10));
    k.box(2.3, 0.14, 0.4, 0, 1.68, 0.62, k.M.plaster);
    k.cyl(0.04, 0.04, 2.4, 1.5, 0, 0.8, k.M.timber, 6);
    k.accent(new THREE.TorusGeometry(0.3, 0.1, 8, 24), 1.5, 2.6, 0.8).scale.z = 0.4;
    return 2.1;
  },
  // a glass dome inside a wall
  sandbox(k) {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.15, 24, 12, 0, TAU, 0, Math.PI / 2), k.M.glass);
    dome.position.set(0, 0.1, -0.2);
    k.g.add(dome);
    k.cyl(1.25, 1.25, 0.12, 0, 0, -0.2, k.M.stone, 28);
    [[0, 1.45, 2.8, 0.1], [-1.4, 0.5, 0.1, 2.0], [1.4, 0.5, 0.1, 2.0]].forEach(([x, z, w, d]) => k.box(w, 0.4, d, x, 0, z, k.M.plaster));
    k.accent(new THREE.TorusGeometry(1.16, 0.035, 6, 36), 0, 0.14, -0.2).rotation.x = Math.PI / 2;
    return 1.6;
  },
  // a guard office and a lookout mast
  guardrails(k) {
    k.block(1.5, 1.35, 1.2, 0.55, 0, 0, { tint: 0xe9e4da });
    k.box(0.1, 3.0, 0.1, -0.95, 0, 0);
    k.box(0.7, 0.07, 0.7, -0.95, 2.6, 0);
    k.accent(new THREE.SphereGeometry(0.16, 12, 10), -0.95, 3.1, 0);
    k.stripe(1.54, 0.55, 1.05, 0.61);
    return 3.4;
  },
  // a school hall with a clock tower
  evals(k) {
    k.block(2.7, 1.1, 1.5, 0, 0, -0.35, { tint: 0xf2ebdc });
    k.block(0.75, 2.5, 0.75, 1.0, 0, 0.55, { plain: true, tint: 0xf2ebdc });
    k.accent(new THREE.CylinderGeometry(0.26, 0.26, 0.06, 20), 1.0, 2.1, 0.94).rotation.x = Math.PI / 2;
    return 2.9;
  },
  // a pavilion: a flat roof on posts, a small office behind
  humans(k) {
    k.box(2.4, 0.16, 2.0, 0, 0, 0, k.M.plank);
    k.block(1.2, 0.9, 0.8, -0.3, 0.16, -0.5, { tint: 0xf0e6d6, cap: false });
    k.posts(2.0, 1.6, 1.2, 0, 0.16, 0, 0.07);
    k.box(2.3, 0.12, 1.9, 0, 1.36, 0, k.M.plaster);
    k.accent(new THREE.SphereGeometry(0.14, 12, 10), 0.6, 0.9, 0.5);
    return 1.8;
  },
  // a courthouse: steps, columns, a second storey set back
  governance(k) {
    k.box(3.3, 0.42, 2.5, 0, 0, 0, k.M.stone);
    k.box(1.2, 0.2, 0.5, 0, 0, 1.45, k.M.stone);
    k.block(2.7, 1.3, 1.5, 0, 0.42, -0.25, { tint: 0xf5f0e4 });
    [-1.1, -0.55, 0, 0.55, 1.1].forEach((x) => k.cyl(0.09, 0.09, 1.3, x, 0.42, 0.72, k.M.plaster, 10));
    k.box(2.8, 0.16, 0.5, 0, 1.72, 0.7, k.M.plaster);
    k.block(1.7, 0.8, 1.0, 0, 1.82, -0.3, { tint: 0xf5f0e4 });
    return 3.0;
  },
  // across the river: an office block, a little different each time
  outpost(k, n) {
    const v = n.variant, h = [1.5, 2.3, 1.8, 2.7, 1.5, 2.1, 1.8][v % 7], tint = [0xe9eef2, 0xf3ead8, 0xe6ecef, 0xf4efe2, 0xd9dde0, 0xeef0e6, 0xcfd3d6][v % 7];
    k.block(1.7, h, 1.35, 0, 0, 0, { tint, plain: v % 7 === 6 });
    if (v % 2) k.block(0.9, h * 0.55, 0.9, 1.0, 0, 0.2, { tint });
    k.stripe(1.74, 0, Math.min(1.2, h - 0.3), 0.68);
    return h + 0.2;
  },
};

// the city's Nasiko headquarters: three glass setbacks, a gold crown and a mast
function buildHQ(k) {
  k.box(3.6, 0.3, 3.6, 0, 0, 0, k.M.stone);
  let y = 0.3;
  [[2.8, 1.5], [2.1, 1.6], [1.45, 1.5]].forEach(([w, h]) => { y = k.block(w, h, w, 0, y, 0, { tint: 0xf6e7bf }); });
  k.box(1.6, 0.2, 1.6, 0, y, 0, k.M.gold);
  k.cyl(0.04, 0.02, 1.1, 0, y + 0.2, 0, k.M.gold, 6);
  k.lantern(0, y + 1.35, 0, 0.1);
}

// a gantry over the road: the city's gateway
function buildGantry(M) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  [-1.0, 1.0].forEach((x) => add(new THREE.BoxGeometry(0.18, 2.3, 0.18), M.timber, x, 1.15, 0));
  add(new THREE.BoxGeometry(2.5, 0.42, 0.3), M.gold, 0, 2.35, 0);
  add(new THREE.BoxGeometry(2.3, 0.08, 0.34), M.timber, 0, 2.08, 0);
  [-0.6, 0, 0.6].forEach((x) => add(new THREE.BoxGeometry(0.2, 0.12, 0.12), M.vermilion, x, 2.0, 0.2));
  return g;
}

// the keep: three storeys on a stone base, gold at the ridge
function buildCastle(k) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.62 * Math.SQRT2, 2.05 * Math.SQRT2, 1.0, 4), k.M.stone);
  base.rotation.y = Math.PI / 4;
  base.position.y = 0.5;
  base.castShadow = base.receiveShadow = true;
  k.g.add(base);
  k.tier(2.7, 0.8, 2.3, 0, 1.0, 0, { roof: 0.36, o: 0.55 });
  k.tier(2.05, 0.75, 1.7, 0, 1.82, 0, { roof: 0.34, o: 0.5 });
  k.tier(1.45, 0.7, 1.15, 0, 2.6, 0, { roof: 0.85, o: 0.45 });
  [-0.26, 0.26].forEach((x) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 6), k.M.gold);
    f.position.set(x, 4.28, 0);
    f.rotation.z = x > 0 ? -0.5 : 0.5;
    k.g.add(f);
  });
  [[1.42, 1.2], [-1.42, 1.2]].forEach(([x, z]) => k.lantern(x, 1.5, z, 0.13));
}

function buildTorii(M) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  [-0.95, 0.95].forEach((x) => { add(new THREE.CylinderGeometry(0.1, 0.13, 2.3, 10), M.vermilion, x, 1.15, 0).rotation.z = x > 0 ? 0.04 : -0.04; });
  add(new THREE.BoxGeometry(2.25, 0.14, 0.12), M.vermilion, 0, 1.72, 0);
  add(new THREE.BoxGeometry(2.6, 0.16, 0.2), M.vermilion, 0, 2.3, 0);
  const top = add(new THREE.BoxGeometry(2.95, 0.12, 0.28), M.timber, 0, 2.44, 0);
  top.scale.y = 1;
  [-1, 1].forEach((s) => { add(new THREE.BoxGeometry(0.5, 0.11, 0.27), M.timber, s * 1.62, 2.52, 0).rotation.z = s * 0.32; });
  add(new THREE.BoxGeometry(0.16, 0.44, 0.1), M.gold, 0, 2.0, 0);
  return g;
}

/* ---------- the town ---------- */
export function createTown(canvas, { services, outposts, goals = [], runtimes = [{ id: 'nasiko' }], style = 'town', reduced = false, tour = false, onPick, onHover, onLabels, onStats, onAgents } = {}) {
  let alive = true;
  CITY = style === 'city';
  COL = CITY ? CITY_COL : TOWN_COL;
  ACC = CITY ? cityAccents : accents;
  ACCENTS = ACC.map((h) => parseInt(h.slice(1), 16));
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(COL.night, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CITY ? 0.95 : 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(9, 1, 10, 2400); // a long lens: near-parallel, so the back rows are as large as the front
  const rand = mulberry(20261117);

  const M = {
    timber: new THREE.MeshStandardMaterial({ color: COL.timber, roughness: 0.9 }),
    plank: new THREE.MeshStandardMaterial({ color: 0x6a4d38, roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ color: COL.tile, map: tileTexture(), roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide }),
    stone: new THREE.MeshStandardMaterial({ color: COL.stone, roughness: 0.95 }),
    plaster: new THREE.MeshStandardMaterial({ color: CITY ? 0xf4f2ec : 0xd8d0c2, roughness: 0.95 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fd0e6, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.6 }),
    sand: new THREE.MeshStandardMaterial({ color: 0xb9ae98, roughness: 1 }),
    vermilion: new THREE.MeshStandardMaterial({ color: COL.vermilion, roughness: 0.6, emissive: COL.vermilion, emissiveIntensity: 0.12 }),
    gold: new THREE.MeshStandardMaterial({ color: COL.gold, roughness: 0.35, metalness: 0.6, emissive: COL.gold, emissiveIntensity: 0.3 }),
  };
  const tex = bayTextures();
  tex.city = cityTextures();

  /* lights: moonlight, warming a little once the lanterns are lit */
  const hemi = new THREE.HemisphereLight(CITY ? 0xe4f3ff : 0xb9ad98, CITY ? 0x8fa57c : 0x2a2118, CITY ? 1.7 : 1.35);
  const moon = new THREE.DirectionalLight(CITY ? 0xfff3dc : 0xffe6c4, CITY ? 3.4 : 3.1);
  moon.position.set(CENTER.x - 18, 30, CENTER.z + 16);
  moon.target.position.set(CENTER.x, 0, CENTER.z);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 80 });
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.03;
  const castleLight = new THREE.PointLight(COL.lantern, 0, 22, 1.6);
  castleLight.position.set(KEEP_AT.x, 3.2, KEEP_AT.z);
  scene.add(hemi, moon, moon.target, castleLight);

  /* ground: a rectangular slab, floating in the dark like a tray */
  const BW = BOX.x1 - BOX.x0, BD = BOX.z1 - BOX.z0;
  const cliffMat = new THREE.MeshStandardMaterial({ color: COL.cliff, roughness: 1 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(BW, 0.5, BD), [cliffMat, cliffMat, new THREE.MeshStandardMaterial({ color: COL.ground, roughness: 1 }), cliffMat, cliffMat, cliffMat]);
  top.position.set(CENTER.x, -0.25, CENTER.z);
  top.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.BoxGeometry(BW + 0.5, 0.22, BD + 0.5), M.timber);
  rim.position.set(CENTER.x, -0.52, CENTER.z);
  const under = new THREE.Mesh(new THREE.BoxGeometry(BW - 1.4, 1.2, BD - 1.4), cliffMat);
  under.position.set(CENTER.x, -1.2, CENTER.z);
  scene.add(top, rim, under);
  const glowTex = glowTexture();
  const glowMat = (colour) => new THREE.MeshBasicMaterial({ map: glowTex, color: colour, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  // mist far below, so the plateau reads as floating
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(150, 150), glowMat(0x24332d));
  mist.rotation.x = -Math.PI / 2;
  mist.position.set(CENTER.x, -7, CENTER.z);
  mist.material.fog = false;
  mist.visible = !CITY;
  scene.add(mist);

  /* nodes */
  const { nodes, streets, V, adj, vid } = layout(services, outposts);
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const castle = { id: 'castle', kind: 'castle', pos: { ...KEEP_AT }, door: { x: KEEP_AT.x, z: RING }, h: 4.7, glow: [], spin: [], enabled: true, k: 1, pulse: 0, rewire: 0, warm: 0xffd27a };
  castle.accentMat = new THREE.MeshStandardMaterial({ color: COL.gold, emissive: COL.gold, emissiveIntensity: 1 });

  /* roads: gravel, with a lantern-lit line that comes on under Nasiko */
  const roads = new THREE.Group();
  scene.add(roads);
  const gravel = new THREE.MeshStandardMaterial({ color: COL.gravel, roughness: 1 });
  const segs = []; // every road segment, for keeping trees and lanterns off the road
  const strip = (p, q, w, mat, y) => {
    const L = dist(p, q);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L, w), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -Math.atan2(q.z - p.z, q.x - p.x);
    m.position.set((p.x + q.x) / 2, y, (p.z + q.z) / 2);
    m.receiveShadow = true;
    roads.add(m);
    return m;
  };
  const lineMat = () => new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const ringLine = lineMat();
  {
    const r = new THREE.Mesh(new THREE.RingGeometry(RING - 0.45, RING + 0.45, 72), gravel);
    r.rotation.x = -Math.PI / 2; r.position.set(KEEP_AT.x, 0.012, KEEP_AT.z); r.receiveShadow = true;
    const l = new THREE.Mesh(new THREE.RingGeometry(RING - 0.035, RING + 0.035, 96), ringLine);
    l.rotation.x = -Math.PI / 2; l.position.set(KEEP_AT.x, 0.02, KEEP_AT.z);
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(2.95, 3.05, 0.1, 48), M.stone);
    plaza.position.set(KEEP_AT.x, 0.05, KEEP_AT.z); plaza.receiveShadow = true;
    roads.add(r, l, plaza);
  }
  const jointGeo = new THREE.CircleGeometry(0.43, 16), dotGeo = new THREE.CircleGeometry(0.035, 8);
  streets.forEach((st) => {
    st.line = lineMat();
    st.pts.forEach((p, i) => {
      if (i) { segs.push([st.pts[i - 1], p]); strip(st.pts[i - 1], p, 0.86, gravel, 0.012); strip(st.pts[i - 1], p, 0.07, st.line, 0.02); }
      // round off every bend
      const j = new THREE.Mesh(jointGeo, gravel), d = new THREE.Mesh(dotGeo, st.line);
      j.rotation.x = d.rotation.x = -Math.PI / 2;
      j.position.set(p.x, 0.013, p.z); d.position.set(p.x, 0.021, p.z);
      j.receiveShadow = true;
      roads.add(j, d);
    });
  });

  /* river and bridge: the river runs across the front of the town; one bridge crosses it */
  {
    const g = new THREE.PlaneGeometry(BW, 1.5, 64, 1);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + riverZ(p.getX(i)));
    const river = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: COL.river, roughness: 0.12, metalness: 0.5, emissive: CITY ? 0x000000 : 0x0c2a25, emissiveIntensity: 0.7 }));
    river.position.y = 0.006;
    scene.add(river);
    const bridge = new THREE.Group();
    const N = 7;
    for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N;
      const z0 = lerp(BRIDGE[0], BRIDGE[1], u0), z1 = lerp(BRIDGE[0], BRIDGE[1], u1), y0 = 0.42 * Math.sin(Math.PI * u0), y1 = 0.42 * Math.sin(Math.PI * u1);
      const L = Math.hypot(z1 - z0, y1 - y0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, L + 0.02), M.plank);
      deck.position.set(0, (y0 + y1) / 2 + 0.03, (z0 + z1) / 2);
      deck.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
      deck.castShadow = deck.receiveShadow = true;
      bridge.add(deck);
      [-0.46, 0.46].forEach((x) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, L + 0.02), M.vermilion);
        rail.position.set(x, (y0 + y1) / 2 + 0.36, (z0 + z1) / 2);
        rail.rotation.x = deck.rotation.x;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), M.vermilion);
        post.position.set(x, y0 + 0.2, z0);
        bridge.add(rail, post);
      });
    }
    scene.add(bridge);
  }
  const bridgeY = (x, z) => (Math.abs(x) < 0.6 && z > BRIDGE[0] && z < BRIDGE[1] ? 0.42 * Math.sin((Math.PI * (z - BRIDGE[0])) / (BRIDGE[1] - BRIDGE[0])) : 0);

  /* buildings */
  const info = Object.fromEntries([...services, ...outposts].map((x) => [x.id, x]));
  // a provider's colour: by its place in the list in the town, its own brand colour in the city
  const hueOf = (n, i = n.provider || 0) => (CITY && info[n.id] ? brandColour(info[n.id].providers[i], ACC) : ACC[i % ACC.length]);
  const picks = [];
  const place = (n, build) => {
    n.accentMat = n.accentMat || new THREE.MeshStandardMaterial({ color: hueOf(n, 0), emissive: hueOf(n, 0), emissiveIntensity: CITY ? 0.25 : 0.7, roughness: 0.6 });
    const k = makeKit(n, M, tex);
    const h = build(k, n);
    if (h) n.h = h;
    n.group = k.g;
    k.g.position.set(n.pos.x, 0, n.pos.z);
    k.g.rotation.y = n.face || 0;
    k.g.scale.setScalar(SCALE);
    n.h *= SCALE;
    scene.add(k.g);
    n.pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMat(0x000000));
    n.pool.rotation.x = -Math.PI / 2;
    n.pool.scale.setScalar(n.id === 'castle' ? 13 : n.id === 'tools' ? 7.5 : 6.6);
    n.pool.position.set(n.id === 'castle' ? n.pos.x : lerp(n.pos.x, n.door.x, 0.55), 0.028, n.id === 'castle' ? n.pos.z : lerp(n.pos.z, n.door.z, 0.55));
    scene.add(n.pool);
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(3.2, n.h + 0.4, 3.2), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    proxy.position.set(n.pos.x, (n.h + 0.4) / 2, n.pos.z);
    proxy.userData.id = n.id;
    n.proxy = proxy;
    scene.add(proxy);
    picks.push(proxy);
  };
  const LOOK = CITY ? CITY_SHAPES : SHAPES;
  nodes.forEach((n) => place(n, n.kind === 'outpost' ? LOOK.outpost : LOOK[n.id] || LOOK.outpost));

  /* hoardings: a board above every building with what it is, the provider's mark and its name.
     Marks are for illustration only (logos.js); a provider without one shows its name alone. */
  const FONT = "'Google Sans Flex', ui-sans-serif, system-ui, sans-serif";
  const fitText = (g, text, weight, size, max) => { let px = size; do { g.font = `${weight} ${px}px ${FONT}`; px -= 2; } while (g.measureText(text).width > max && px > 14); };
  function drawBoard(n) {
    const g = n.board.cv.getContext('2d'), svc = info[n.id], Wc = n.board.cv.width, Hc = n.board.cv.height;
    const name = n.enabled ? svc.providers[n.provider] : 'Closed';
    const path = n.enabled ? marks[markOf[name]] : null;
    g.textBaseline = 'middle';
    if (CITY) { // a big sign: the service on a coloured band, then the provider's mark and name, large
      const hue = n.enabled ? hueOf(n) : '#9aa0a6';
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, Wc, Hc);
      g.fillStyle = hue; g.fillRect(0, 0, Wc, 104);
      g.fillStyle = '#ffffff'; g.textAlign = 'center';
      fitText(g, svc.sign.toUpperCase(), 800, 62, Wc - 44);
      g.fillText(svc.sign.toUpperCase(), Wc / 2, 56);
      const icon = path ? 104 : 0, gap = path ? 20 : 0;
      fitText(g, name, 800, path ? 68 : 82, Wc - 56 - icon - gap);
      const tw = g.measureText(name).width, x0 = (Wc - (icon + gap + tw)) / 2, cy = 104 + (Hc - 104) / 2;
      g.fillStyle = n.enabled ? '#16191d' : '#c9342a';
      if (path) { g.save(); g.translate(x0, cy - icon / 2); g.scale(icon / 24, icon / 24); g.fillStyle = hue; g.fill(new Path2D(path)); g.restore(); g.fillStyle = '#16191d'; }
      g.textAlign = 'left';
      g.fillText(name, x0 + icon + gap, cy + 3);
      g.strokeStyle = '#16191d'; g.lineWidth = 8; g.strokeRect(4, 4, Wc - 8, Hc - 8);
      n.board.tex.needsUpdate = true;
      return;
    }
    const wood = g.createLinearGradient(0, 0, 0, Hc);
    wood.addColorStop(0, '#3d2c1e'); wood.addColorStop(1, '#21160e');
    g.fillStyle = wood; g.fillRect(0, 0, Wc, Hc);
    g.strokeStyle = '#c9a36b'; g.lineWidth = 6; g.strokeRect(8, 8, Wc - 16, Hc - 16);
    g.textAlign = 'center';
    g.fillStyle = '#f7eedc';
    fitText(g, svc.sign, 700, 78, Wc - 60);
    g.fillText(svc.sign, Wc / 2, 74);
    g.fillStyle = 'rgba(201, 163, 107, 0.45)'; g.fillRect(40, 118, Wc - 80, 2);
    const icon = path ? 44 : 0, gap = path ? 14 : 0;
    fitText(g, name, 600, 44, Wc - 70 - icon - gap);
    const tw = g.measureText(name).width, x0 = (Wc - (icon + gap + tw)) / 2;
    g.fillStyle = n.enabled ? hueOf(n) : '#ff5a4f';
    if (path) { g.save(); g.translate(x0, 160 - icon / 2); g.scale(icon / 24, icon / 24); g.fill(new Path2D(path)); g.restore(); }
    g.textAlign = 'left';
    g.fillText(name, x0 + icon + gap, 162);
    n.board.tex.needsUpdate = true;
  }
  nodes.forEach((n) => {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = CITY ? 310 : 208; // the city's signs are taller
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const bh = (BOARD_W * cv.height) / 512;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, bh), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    mesh.position.set(n.pos.x, n.h + (CITY ? 0.55 : 0.3) + bh / 2, n.pos.z - 0.35);
    mesh.rotation.x = -0.45; // leaning back toward the viewer
    mesh.userData.id = n.id;
    [-1, 1].forEach((sx) => { // the frame it stands on
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, CITY ? 1.9 : 1.3, 0.1), M.timber);
      post.position.set(n.pos.x + sx * (BOARD_W / 2 - 0.4), n.h + (CITY ? 0.05 : -0.25), n.pos.z - 0.45);
      n.posts = (n.posts || []).concat(post);
      scene.add(post);
    });
    scene.add(mesh);
    picks.push(mesh);
    n.board = { cv, tex, mesh, lit: 1, y: mesh.position.y, h: bh, swap: 1 };
    n.born = 0.25 + dist(n.pos, KEEP_AT) * 0.075 + rand() * 0.25; // the place goes up building by building, outward from the middle
    n.k = 0;
    drawBoard(n);
  });
  document.fonts?.load(`700 60px ${FONT}`).then(() => { if (!alive) return; nodes.forEach(drawBoard); dirty = true; requestAnimationFrame(() => kick()); }).catch(() => {});
  castle.face = 0;
  place(castle, CITY ? buildHQ : buildCastle);
  /* the runtime field: open ground in the middle of town, with Nasiko at its head and a gateway
     on each side. One lot per runtime, each with bays of different sizes painted on the ground.
     Agents are parked here and do not move. */
  const lots = [];
  {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.x1 - FIELD.x0 + 0.7, FIELD.z1 - FIELD.z0 + 0.7), new THREE.MeshStandardMaterial({ color: CITY ? 0xc9d7ae : 0x3a3025, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((FIELD.x0 + FIELD.x1) / 2, 0.008, (FIELD.z0 + FIELD.z1) / 2);
    ground.receiveShadow = true;
    scene.add(ground);
    const paint = new THREE.MeshBasicMaterial({ color: CITY ? 0xffffff : 0x8d7d64, toneMapped: false });
    const strip = (x, z, w, d, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.016, z); scene.add(m); };
    // Nasiko's lot takes the back of the field; the other runtimes share the front, side by side
    const others = runtimes.filter((r) => r.id !== 'nasiko'), split = FIELD.z0 + 6.0, ow = (FIELD.x1 - FIELD.x0) / Math.max(1, others.length);
    const spans = [{ id: 'nasiko', x0: FIELD.x0, x1: FIELD.x1, z0: FIELD.z0, z1: split - 0.15 }];
    others.forEach((r, i) => spans.push({ id: r.id, x0: FIELD.x0 + i * ow + (i ? 0.15 : 0), x1: FIELD.x0 + (i + 1) * ow - (i < others.length - 1 ? 0.15 : 0), z0: split + 0.15, z1: FIELD.z1 }));
    spans.forEach((sp) => {
      const lot = { ...sp, slots: [], mat: new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }) };
      const w = sp.x1 - sp.x0, dz = sp.z1 - sp.z0, zc = (sp.z0 + sp.z1) / 2;
      [[sp.x0 + w / 2, sp.z0 + 0.05, w, 0.1], [sp.x0 + w / 2, sp.z1 - 0.05, w, 0.1], [sp.x0 + 0.05, zc, 0.1, dz], [sp.x1 - 0.05, zc, 0.1, dz]].forEach(([x, z, ww, dd]) => strip(x, z, ww, dd, lot.mat));
      const cols = Math.max(1, Math.floor((w - 0.5) / 1.75)), pitch = (w - 0.5) / cols, rowPitch = (dz - 0.5) / 2;
      for (let r = 1; r >= 0; r--) for (let c = 0; c < cols; c++) { // the front row fills first
        const bay = { x: sp.x0 + 0.25 + (c + 0.5) * pitch, z: sp.z0 + 0.25 + (r + 0.55) * rowPitch, w: Math.min([1.0, 1.25, 1.5][Math.floor(rand() * 3)], pitch - 0.22), d: Math.min([1.1, 1.4, 1.7][Math.floor(rand() * 3)], rowPitch - 0.3), by: null };
        lot.slots.push(bay);
        strip(bay.x, bay.z - bay.d / 2, bay.w + 0.06, 0.06, paint); // three painted sides, open at the front
        strip(bay.x - bay.w / 2, bay.z, 0.06, bay.d, paint);
        strip(bay.x + bay.w / 2, bay.z, 0.06, bay.d, paint);
      }
      lots.push(lot);
    });
  }
  const KEEP = 1.34; // the keep stands over everything else
  castle.group.scale.setScalar(KEEP);
  castle.h = 4.6 * KEEP;

  /* Nasiko's gates and watchtower: they rise when Nasiko is brought in */
  const GATE = 1.3; // the gates stand tall beside the field
  const gates = [
    // both stand on the main street right outside the castle: one on the way to the models,
    // one on the way to the connectors and the existing systems
    { id: 'gate-llm', at: { x: GATE_X - 0.1, z: 0.7 }, turn: 0 }, // on the lane to the right of the field, the models' side
    { id: 'gate-mcp', at: { x: -GATE_X + 0.1, z: 0.7 }, turn: 0 }, // and on the lane to its left
  ].map((g) => {
    const t = CITY ? buildGantry(M) : buildTorii(M);
    t.position.set(g.at.x, 0, g.at.z);
    t.rotation.y = g.turn; // the opening faces down the street
    g.pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), glowMat(0x000000));
    g.pool.rotation.x = -Math.PI / 2;
    g.pool.position.set(g.at.x, 0.03, g.at.z);
    scene.add(g.pool);
    scene.add(t);
    return { ...g, group: t, h: 2.9 * GATE };
  });
  const watch = { id: 'watch', at: { x: 4.6, z: -5.6 }, h: 4.2 };
  {
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { const l = add(new THREE.BoxGeometry(0.09, 3.2, 0.09), M.timber, sx * 0.34, 1.6, sz * 0.34); l.rotation.z = -sx * 0.06; l.rotation.x = sz * 0.06; });
    add(new THREE.BoxGeometry(1.0, 0.08, 1.0), M.timber, 0, 3.1, 0);
    add(roofGeo(0.8, 0.8, 0.45, 0.28, 0.14), M.tile, 0, 3.75, 0);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => add(new THREE.BoxGeometry(0.06, 0.62, 0.06), M.timber, sx * 0.36, 3.44, sz * 0.36));
    add(new THREE.SphereGeometry(0.15, 12, 10), castle.accentMat, 0, 3.42, 0);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(1.5, 9, 24, 1, true), new THREE.MeshBasicMaterial({ color: COL.lantern, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.geometry.translate(0, -4.5, 0);
    beam.rotation.z = Math.PI / 2 - 0.36;
    const arm = new THREE.Group();
    arm.position.y = 3.42;
    arm.add(beam);
    g.add(arm);
    g.position.set(watch.at.x, 0, watch.at.z);
    scene.add(g);
    Object.assign(watch, { group: g, arm, beam });
  }
  // the castle's beacon
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.3, 22, 20, 1, true), new THREE.MeshBasicMaterial({ color: COL.lantern, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beacon.position.set(KEEP_AT.x, 15, KEEP_AT.z);
  scene.add(beacon);

  /* stone lanterns along the roads */
  const lampAt = [];
  segs.forEach(([p, q], si) => {
    const L = dist(p, q), dx = (q.x - p.x) / L, dz = (q.z - p.z) / L;
    for (let s = 1.3, i = 0; s < L - 0.5; s += 2.7, i++) {
      const side = (i + si) % 2 ? 1 : -1;
      const x = p.x + dx * s - dz * side * 0.66, z = p.z + dz * s + dx * side * 0.66;
      if (Math.abs(z - riverZ(x)) < 1.1 || nodes.some((n) => dist({ x, z }, n.door) < 1.05) || inField({ x, z }, 0.5) || gates.some((g) => dist({ x, z }, g.at) < 2.7)) continue;
      lampAt.push({ x, z });
    }
  });
  for (let i = 0; i < 10; i++) { const p = P(RING + 0.72, (i / 10) * TAU + 0.31); lampAt.push({ x: p.x + KEEP_AT.x, z: p.z }); }
  const lampGlow = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const lampPool = glowMat(0x000000);
  {
    const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6), M.stone, lampAt.length);
    const box = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.18, 0.2), lampGlow, lampAt.length);
    const cap = new THREE.InstancedMesh(new THREE.ConeGeometry(0.2, 0.14, 4), M.stone, lampAt.length);
    const m = new THREE.Matrix4();
    lampAt.forEach((l, i) => {
      post.setMatrixAt(i, m.makeTranslation(l.x, 0.25, l.z));
      box.setMatrixAt(i, m.makeTranslation(l.x, 0.59, l.z));
      cap.setMatrixAt(i, m.makeRotationY(Math.PI / 4).setPosition(l.x, 0.75, l.z));
    });
    post.castShadow = true;
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.6, 2.6), lampPool, lampAt.length);
    lampAt.forEach((l, i) => pools.setMatrixAt(i, m.makeRotationX(-Math.PI / 2).setPosition(l.x, 0.03, l.z)));
    scene.add(post, box, cap, pools);
  }

  const fillers = [], cranes = [];
  let fillerMesh = null;
  /* trees: cherries in rows along the river and round the castle, pines at the edges */
  const sakuraMat = new THREE.MeshStandardMaterial({ color: COL.sakura, roughness: 0.85, flatShading: true, emissive: CITY ? 0x000000 : 0xd9628f, emissiveIntensity: 0.3 });
  {
    const segDist = (p, [a, b]) => {
      const L2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1;
      const t = clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / L2);
      return Math.hypot(p.x - (a.x + (b.x - a.x) * t), p.z - (a.z + (b.z - a.z) * t));
    };
    const free = (p, gap = 1.1) => inBox(p, 0.9)
      && !nodes.some((n) => dist(p, n.pos) < (n.id === 'tools' ? 3.0 : 2.5))
      && !segs.some((sg) => segDist(p, sg) < gap)
      && Math.abs(dist(p, KEEP_AT) - RING) > 0.95 && dist(p, KEEP_AT) > 3.3
      && !(Math.abs(p.x) < 1.4 && p.z > BRIDGE[0] - 0.6 && p.z < BRIDGE[1] + 0.6)
      && !gates.some((g) => dist(p, g.at) < 2.7) && dist(p, watch.at) > 1.3
      && !inField(p, 1.0); // nothing grows on the runtime field
    const cherries = [], pines = [];
    if (CITY) { // a dense city: small buildings fill every gap, and a few tower cranes turn above them
      const clearOfLots = (p) => !nodes.some((n) => dist(p, n.pos) < 3.1 || (Math.abs(p.x - n.pos.x) < 2.3 && p.z > n.pos.z - 2.6 && p.z < n.door.z + 0.7));
      const tones = [0xf4f1ea, 0xe7e3da, 0xd9dde0, 0xf2d9a8, 0xf0b9a0, 0xbfd9d2, 0xcbc6e2, 0xf6e7bf, 0xffffff, 0xc7ccd1];
      for (let tries = 0; fillers.length < 150 && tries < 9000; tries++) {
        const p = { x: lerp(BOX.x0, BOX.x1, rand()), z: lerp(BOX.z0, BOX.z1, rand()), w: 0.6 + rand() * 0.75, d: 0.6 + rand() * 0.75, h: 0.35 + rand() * rand() * 1.9, born: 0 };
        if (Math.abs(p.z - riverZ(p.x)) < 1.3 || !free(p, 1.0) || !clearOfLots(p) || fillers.some((q) => Math.abs(p.x - q.x) < (p.w + q.w) / 2 + 0.16 && Math.abs(p.z - q.z) < (p.d + q.d) / 2 + 0.16)) continue;
        p.born = 0.1 + dist(p, KEEP_AT) * 0.075 + rand() * 0.5;
        p.tone = tones[Math.floor(rand() * tones.length)];
        fillers.push(p);
      }
      fillerMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.85 }), fillers.length);
      const fc = new THREE.Color();
      fillers.forEach((p, i) => { fillerMesh.setMatrixAt(i, new THREE.Matrix4().makeScale(p.w, 0.001, p.d).setPosition(p.x, 0, p.z)); fillerMesh.setColorAt(i, fc.setHex(p.tone)); });
      fillerMesh.castShadow = fillerMesh.receiveShadow = true;
      scene.add(fillerMesh);
      // cranes stand on four of the taller fillers
      const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b441, roughness: 0.6 });
      [...fillers].sort((a, b) => b.h - a.h).filter((p, i, all) => all.slice(0, i).every((q) => dist(p, q) > 9)).slice(0, 4).forEach((p, i) => {
        const g = new THREE.Group(), arm = new THREE.Group();
        const part = (w, h, dp, x, y, z, to) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dp), yellow); m.position.set(x, y, z); m.castShadow = true; to.add(m); };
        part(0.14, 4.6, 0.14, 0, 2.3, 0, g);
        part(3.4, 0.1, 0.1, 1.1, 0, 0, arm);
        part(0.5, 0.28, 0.28, -0.75, -0.06, 0, arm);
        part(0.03, 1.2, 0.03, 2.3, -0.6, 0, arm);
        part(0.18, 0.14, 0.18, 2.3, -1.25, 0, arm);
        arm.position.y = 4.55;
        g.add(arm);
        g.position.set(p.x + p.w / 2 + 0.2, 0, p.z);
        scene.add(g);
        cranes.push({ g, arm, phase: i * 1.7, born: p.born + 0.4 });
      });
    }
    // both banks of the river
    for (let x = BOX.x0 + 1.1; x < BOX.x1 - 0.8; x += 3.1) {
      [-1.4, 1.4].forEach((side) => { const p = { x: x + (rand() - 0.5) * 0.4, z: riverZ(x) + side + (rand() - 0.5) * 0.25 }; if (free(p, 0.85) && !nodes.some((n) => dist(p, n.pos) < 2.2)) cherries.push(p); });
    }
    // a ring of them round the castle
    for (let i = 0; i < 9; i++) { const q = P(RING + 1.75, (i / 9) * TAU + 0.22); const p = { x: q.x + KEEP_AT.x, z: q.z }; if (free(p, 0.95)) cherries.push(p); }
    // and scattered through the town
    for (let tries = 0; cherries.length < 26 && tries < 3000; tries++) {
      const p = { x: lerp(BOX.x0, BOX.x1, rand()), z: lerp(BOX.z0, BOX.z1, rand()) };
      if (Math.abs(p.z - riverZ(p.x)) < 1.25 || !free(p) || cherries.some((c) => dist(p, c) < 2.6) || fillers.some((q) => dist(p, q) < 1.0)) continue;
      cherries.push(p);
    }
    for (let tries = 0; pines.length < 10 && tries < 3000; tries++) {
      const p = { x: lerp(BOX.x0, BOX.x1, rand()), z: lerp(BOX.z0, BOX.z1, rand()) };
      if (Math.abs(p.z - riverZ(p.x)) < 1.25 || !free(p) || cherries.some((c) => dist(p, c) < 1.25) || pines.some((c) => dist(p, c) < 1.0)) continue;
      pines.push(p);
    }
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.1, 1, 5), M.timber, cherries.length + pines.length);
    const bloom3 = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), sakuraMat, cherries.length * 4);
    const needles = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 0.8, 7), new THREE.MeshStandardMaterial({ color: COL.pine, roughness: 0.9, flatShading: true }), pines.length * 3);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    cherries.forEach((p, i) => {
      const k = 0.82 + rand() * 0.36;
      trunks.setMatrixAt(i, m.compose(v.set(p.x, 0.45 * k, p.z), q.identity(), sc.set(k, 0.9 * k, k)));
      for (let j = 0; j < 4; j++) {
        v.set(p.x + (rand() - 0.5) * 0.75 * k, (0.95 + rand() * 0.42) * k, p.z + (rand() - 0.5) * 0.75 * k);
        sc.setScalar((0.82 + rand() * 0.5) * k).multiply(v.clone().set(1, 0.78, 1));
        bloom3.setMatrixAt(i * 4 + j, m.compose(v, q.setFromAxisAngle(up, rand() * TAU), sc));
        bloom3.setColorAt(i * 4 + j, c.set(COL.sakura).offsetHSL((rand() - 0.5) * 0.025, 0, (rand() - 0.5) * 0.14));
      }
    });
    pines.forEach((p, i) => {
      const k = 0.85 + rand() * 0.5;
      trunks.setMatrixAt(cherries.length + i, m.compose(v.set(p.x, 0.3 * k, p.z), q.identity(), sc.set(k, 0.6 * k, k)));
      for (let j = 0; j < 3; j++) needles.setMatrixAt(i * 3 + j, m.compose(v.set(p.x, (0.7 + j * 0.42) * k, p.z), q.identity(), sc.set((1.0 - j * 0.26) * k, k, (1.0 - j * 0.26) * k)));
    });
    trunks.castShadow = bloom3.castShadow = needles.castShadow = true;
    bloom3.receiveShadow = true;
    scene.add(trunks, bloom3, needles);
  }

  /* cherry petals on the wind */
  const PETALS = 240;
  const petalPos = new Float32Array(PETALS * 3), petalSeed = [];
  for (let i = 0; i < PETALS; i++) {
    petalPos.set([lerp(BOX.x0 - 2, BOX.x1 + 2, rand()), 0.3 + rand() * 7, lerp(BOX.z0 - 1, BOX.z1 + 1, rand())], i * 3);
    petalSeed.push({ p: rand() * TAU, v: 0.25 + rand() * 0.35, w: 0.5 + rand() * 0.8 });
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
  const petalMat = new THREE.PointsMaterial({ color: 0xffc9dd, size: 0.19, sizeAttenuation: true, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });
  const petals = new THREE.Points(petalGeo, petalMat);
  petals.frustumCulled = false;
  petals.visible = !CITY; // no blossom in the city
  scene.add(petals);

  /* selection and hover rings, and the pulse a provider change sends out */
  const ringMesh = (colour, opacity) => {
    const r = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.06, 64), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, toneMapped: false }));
    r.rotation.x = -Math.PI / 2;
    r.position.y = 0.05;
    r.visible = false;
    scene.add(r);
    return r;
  };
  const selRing = ringMesh(0xffe2a6, 0.95), hovRing = ringMesh(0xffffff, 0.35), pulseRing = ringMesh(0xffffff, 0);
  let pulseT = 1;

  /* agents: one for every role in every goal, parked in a bay of its runtime's lot. An agent
     never moves: each step is a call, drawn as a line through the air to the service it needs
     (or to another agent), through Nasiko's gateway once Nasiko is in. */
  const crew = goals.flatMap((g) => g.crew.map((c) => ({ g, c })));
  const N = Math.max(1, crew.length);
  const AG = 2.0; // how big an agent stands
  const PACE = 1.35; // how briskly agents call and work
  const bodyGeo = new THREE.CapsuleGeometry(0.11, 0.15, 4, 12).translate(0, 0.2, 0);
  const veinGeo = (() => {
    const meridian = (ry) => new THREE.TorusGeometry(0.117, 0.013, 5, 24).scale(1, 1.62, 1).rotateY(ry).translate(0, 0.2, 0);
    const belt = new THREE.TorusGeometry(0.117, 0.013, 5, 24).rotateX(Math.PI / 2).translate(0, 0.17, 0);
    const eye = new THREE.SphereGeometry(0.034, 8, 6).translate(0, 0.28, 0.1);
    return mergeGeometries([meridian(Math.PI / 4), meridian(-Math.PI / 4), belt, eye].map((g) => g.toNonIndexed()));
  })();
  const hatGeo = mergeGeometries([new THREE.ConeGeometry(0.29, 0.15, 20).translate(0, 0.435, 0), new THREE.SphereGeometry(0.035, 8, 6).translate(0, 0.51, 0)].map((g) => g.toNonIndexed()));
  const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ color: 0x3b3029, roughness: 0.7, emissive: 0x1e1712, emissiveIntensity: 1 }), N);
  const hats = new THREE.InstancedMesh(hatGeo, new THREE.MeshStandardMaterial({ color: 0xe2c078, roughness: 0.8, emissive: 0x6b5222, emissiveIntensity: 0.55 }), N);
  const dots = new THREE.InstancedMesh(veinGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), N); // the veins
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.36, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), N);
  bodies.castShadow = hats.castShadow = true;
  bodies.frustumCulled = hats.frustumCulled = dots.frustumCulled = halos.frustumCulled = false;
  halos.visible = !CITY; // a glow on the ground only reads after dark
  scene.add(bodies, hats, dots, halos);
  const ST = Object.fromEntries(Object.entries(statuses).map(([k, v]) => [k, new THREE.Color(v.color)]));
  const arand = mulberry(77);
  const agents = crew.map(({ g, c }) => ({
    id: `agent:${g.id}:${c.id}`, goal: g.id, role: c.role, h: 3, raw: c.steps,
    x: 0, z: 0, lot: null, bay: null, yaw: 0,
    state: 'idle', show: 0, i: 0, wait: 0, p: 0, steps: [], detour: null, detouring: false, cleared: false, spared: false,
    phase: arand() * TAU,
    get pos() { return { x: this.x, z: this.z }; }, // so the camera can go to it like a building
  }));
  const agentById = Object.fromEntries(agents.map((a) => [a.id, a]));
  // a step is a call to a service, or ('@role') a message to another agent of the same goal
  agents.forEach((a) => {
    a.steps = a.raw.map(([at, does]) => (at.startsWith('@') ? { peer: agentById[`agent:${a.goal}:${at.slice(1)}`], does } : { node: byId[at], does })).filter((st) => st.node || st.peer);
  });
  function park(a, lotId) { // into the first free bay of a lot; false if it is full
    const lot = lots.find((l) => l.id === lotId) || lots[0], bay = lot.slots.find((b) => !b.by);
    if (!bay) return false;
    if (a.bay) a.bay.by = null;
    bay.by = a;
    Object.assign(a, { lot, bay, x: bay.x, z: bay.z, show: 0 });
    return true;
  }
  agents.forEach((a) => park(a, 'nasiko'));
  const active = new Set(); // goals that are switched on
  let routed = false; // calls go through Nasiko's gateways (Nasiko is in)
  const trips = [], calls = [];
  const note = (list, ok, max) => { list.push(ok); if (list.length > max) list.shift(); };
  // Tokens each goal has used, and what the same work costs with nobody optimising it. Under
  // Nasiko a step costs 50-60% of that (the 40-50% saving; `saving` in data.js).
  const spend = Object.fromEntries(goals.map((g) => [g.id, { used: 0, base: 0 }]));
  const charge = (a, tokens) => {
    const s = spend[a.goal];
    s.base += tokens;
    s.used += tokens * (routed ? 1 - (saving[0] + arand() * (saving[1] - saving[0])) : 1);
  };

  /* the call lines */
  const SEG = 44;
  const links = agents.map(() => {
    const geo = new LineGeometry();
    geo.setPositions(new Float32Array((SEG + 1) * 3));
    const line = new Line2(geo, new LineMaterial({ color: 0xffffff, linewidth: 3.2, transparent: true, opacity: 0.95, depthWrite: false }));
    line.frustumCulled = false;
    line.visible = false;
    scene.add(line);
    return line;
  });
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), N); // what travels along a line
  beads.frustumCulled = false;
  scene.add(beads);
  const HEAD = 0.56 * AG;
  // where a call is going: a service, the place it is fetching credentials from, or another agent
  const aim = (a) => (a.detouring ? { node: a.detour } : a.steps[a.i]);
  // a point u (0..1) along an agent's call line: one arc, or two meeting over the gateway
  function arcAt(a, u, out) {
    const t = aim(a), from = { x: a.x, y: HEAD, z: a.z };
    const to = t.peer ? { x: t.peer.x, y: HEAD, z: t.peer.z } : { x: t.node.pos.x, y: t.node.h * 0.82, z: t.node.pos.z + 0.3 };
    const hop = (P, Q, s, lift) => out.set(lerp(P.x, Q.x, s), lerp(P.y, Q.y, s) + (lift ?? 1.6 + Math.hypot(Q.x - P.x, Q.z - P.z) * 0.17) * 4 * s * (1 - s), lerp(P.z, Q.z, s));
    if (t.peer) return hop(from, to, u, 1.3);
    if (!routed) return hop(from, to, u);
    const g = gates[t.node.id === 'models' ? 0 : 1], over = { x: g.at.x, y: g.h + 0.5, z: g.at.z };
    return u < 0.5 ? hop(from, over, u * 2) : hop(over, to, (u - 0.5) * 2);
  }

  function next(a) { // on to the current step; parked and resting when there are none left
    Object.assign(a, { p: 0, detouring: false });
    a.state = a.i >= a.steps.length ? 'rest' : 'call';
  }
  function begin(a) { // the call has reached the service this step needs
    const st = a.steps[a.i];
    if (st.peer) { a.state = 'work'; a.wait = 1.0 + arand() * 0.5; return; } // a message to another agent
    const n = st.node;
    if (!n.enabled || n.rewire > 0) { a.state = 'blocked'; return; }
    // No access: with no gateway holding its identity, a service sometimes turns an agent away.
    // It has to get credentials from Identity (or Secrets), then call again.
    const vouch = [byId.identity, byId.secrets].filter((v) => v && v !== n);
    if (!routed && !a.cleared && vouch.length && n.id !== 'identity' && n.id !== 'secrets' && arand() < 0.24) {
      Object.assign(a, { state: 'denied', wait: 1.4, detour: vouch[Math.floor(arand() * vouch.length)] });
      return;
    }
    a.cleared = false;
    if (!routed && !a.spared) { // nobody is watching: a call fails and is retried for ever, or the run just dies
      const r = arand();
      if (r < 0.13) { a.state = 'loop'; a.wait = 9 + arand() * 7; return; }
      if (r < 0.2) { a.state = 'dead'; a.revive = 0; return; }
    }
    a.spared = false;
    n.pulse = 1;
    if (n.id === 'humans') { a.state = 'wait'; a.wait = routed ? 2.6 : 6.5; } // a person answers sooner when the ask is routed to them
    else { a.state = 'work'; a.wait = (routed ? 1.5 : 2.5) + arand() * 0.8; }
  }
  function tick(a, dt, mul) {
    a.show = clamp(a.show + dt * 2.5);
    switch (a.state) {
      case 'idle': case 'rest': return;
      case 'call': // the line goes out
        if ((a.p = Math.min(1, a.p + dt * mul * 0.95)) >= 1) begin(a);
        return;
      case 'back': // and comes back when the step is done
        if ((a.p -= dt * mul * 2.4) <= 0) { a.i++; next(a); }
        return;
      case 'blocked': { const n = a.steps[a.i].node; if (n.enabled && n.rewire <= 0) begin(a); return; }
      case 'denied': // turned away: a moment, then a call for credentials
        if (routed) { a.cleared = true; begin(a); } else if ((a.wait -= dt * mul) <= 0) Object.assign(a, { state: 'fetch', detouring: true, p: 0 });
        return;
      case 'fetch':
        if ((a.p = Math.min(1, a.p + dt * mul * 0.95)) >= 1) { a.state = 'cred'; a.wait = 1.4; }
        return;
      case 'cred': // being issued what it needs, unless that building is closed too
        if (routed) { Object.assign(a, { cleared: true, detouring: false, state: 'call', p: 0 }); return; }
        if (!a.detour.enabled || a.detour.rewire > 0) return;
        if ((a.wait -= dt * mul) <= 0) { a.detour.pulse = 1; Object.assign(a, { cleared: true, detouring: false, state: 'call', p: 0 }); }
        return;
      case 'dead': // stays down until Nasiko brings the run back, at the step it stopped on
        a.p = 0;
        if (routed && (a.revive -= dt) <= 0) Object.assign(a, { state: 'call', p: 0 });
        return;
      case 'loop': // the same call, again and again
        a.wait -= dt * mul;
        charge(a, 5200 * dt * mul); // every retry is paid for
        if (routed) begin(a);
        else if (a.wait <= 0) { if (arand() < 0.45) { a.state = 'dead'; a.revive = 0; } else { a.spared = true; begin(a); } }
        return;
      default: { // work, wait
        if ((a.wait -= dt * mul) > 0) return;
        const st = a.steps[a.i];
        note(trips, routed, 30);
        if (st.node && st.node.id === 'models') note(calls, routed, 12);
        charge(a, st.peer ? 1200 + arand() * 800 : st.node.id === 'models' ? 18000 + arand() * 9000 : 3000 + arand() * 2500); // a model call costs most; a tool call still carries its context
        a.state = 'back';
      }
    }
  }
  // which of the common cases an agent is in: the key into `statuses`
  const statusOf = (a) => {
    if (a.state === 'idle' || a.state === 'rest' || a.state === 'blocked' || a.state === 'wait' || a.state === 'loop' || a.state === 'dead') return a.state;
    if (a.state === 'cred' && !routed && (!a.detour.enabled || a.detour.rewire > 0)) return 'blocked';
    if (a.state === 'denied' || a.state === 'fetch' || a.state === 'cred') return 'denied';
    if (!powered) return 'nomodel';
    if (a.state === 'work') return 'work';
    return routed ? 'travel' : 'solo';
  };
  function setGoal(id, on, again) {
    if (on) active.add(id); else active.delete(id);
    const mine = agents.filter((a) => a.goal === id);
    if (on && (again || mine.every((a) => a.state === 'idle' || a.state === 'rest'))) spend[id] = { used: 0, base: 0 }; // a fresh run starts its count again
    mine.forEach((a) => {
      if (!on) { Object.assign(a, { state: 'idle', p: 0 }); return; }
      if (!again && a.state !== 'idle' && a.state !== 'rest') return; // already at work on it
      Object.assign(a, { i: 0, cleared: false, spared: false });
      next(a);
    });
  }
  // a service is needed while a step still ahead of some agent calls for it
  function needs() {
    const set = new Set();
    agents.forEach((a) => {
      if (a.state === 'idle' || a.state === 'rest') return;
      for (let i = a.i; i < a.steps.length; i++) if (a.steps[i].node) set.add(a.steps[i].node.id);
      if (a.state === 'denied' || a.state === 'fetch' || a.state === 'cred') set.add(a.detour.id);
    });
    return set;
  }

  /* state */
  let target = 0, o = 0, time = 0, selected = null, hovered = null, powered = true;
  // the default view is straight on: the existing systems along the bottom of the screen, the
  // agent quarters at the far end, every building facing the viewer
  const AZ0 = 0;
  let az = AZ0, azUser = 0, dragging = false, lastTouch = -10;
  let W = 1, H = 1, inset = { l: 0, r: 0, t: 0, b: 0 }, D = 60;
  let focus = null, cine = 0, Dcur = 0, scrollAngle = 0, paused = reduced; // the camera flies to a picked building, and to the castle when Nasiko arrives
  const Tgoal = new THREE.Vector3();
  const EL = 0.8; // how far above the town the camera looks down from
  const T = new THREE.Vector3(CENTER.x, 0.8, CENTER.z);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.65, 0.8);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function fit() {
    const fw = Math.max(200, W - inset.l - inset.r), fh = Math.max(200, H - inset.t - inset.b);
    const tan = Math.tan(rad(camera.fov / 2));
    // half the town's width and depth as this view sees them
    const hw = (BOX.x1 - BOX.x0) / 2, hd = (BOX.z1 - BOX.z0) / 2, ca = Math.abs(Math.cos(AZ0)), sa = Math.abs(Math.sin(AZ0));
    D = Math.max(((hw * ca + hd * sa + 1.6) * H) / (fw * tan), (((hw * sa + hd * ca) * Math.sin(EL) + 3.4) * H) / (fh * tan)); // the town fills the stage
    camera.aspect = W / H;
    camera.setViewOffset(W, H, -(inset.l - inset.r) / 2, -(inset.t - inset.b) / 2, W, H);
    camera.updateProjectionMatrix();
  }
  function resize() {
    if (!alive) return;
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    const pr = Math.min(window.devicePixelRatio || 1, tour ? (W < 640 ? 1.45 : 1.35) : 1.75);
    renderer.setPixelRatio(pr);
    renderer.setSize(W, H, false);
    composer.setPixelRatio(pr);
    composer.setSize(W, H);
    links?.forEach((l) => l.material.resolution.set(W, H));
    fit();
    dirty = true;
  }

  const qRoll = new THREE.Quaternion();
  const tmp = new THREE.Vector3(), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s4 = new THREE.Vector3(), col = new THREE.Color(), col2 = new THREE.Color();
  const labelSpots = [...nodes, castle].map((n) => ({ id: n.id, n }));
  const extraSpots = [...gates, watch];
  let statsAt = 0, dirty = true, shadowsDirty = true;

  function update(dt, snap) {
    time += dt;
    const before = o;
    o = snap ? target : target > o ? Math.min(target, o + dt / 3.0) : Math.max(target, o - dt / 1.1);
    const moving = o !== before;
    const want = target === 1 ? o >= 0.16 : false;
    if (want !== routed) {
      routed = want;
      if (routed) agents.forEach((a) => { if (a.state === 'dead') a.revive = 0.5 + arand() * 2; }); // durable runs: each picks up where it fell
    }

    /* Nasiko arriving: the keep rises, the roads light in a sweep, the gates and tower come up */
    const rise = smooth(0, 0.34, o), light = smooth(0.3, 1, o);
    castle.group.scale.y = KEEP * Math.max(0.001, backOut(rise));
    castle.group.visible = rise > 0.002;
    // an empty plot is only as tall as its plinth, so it doesn't catch clicks meant for what is behind it
    castle.proxy.scale.y = Math.max(0.1, rise);
    castle.proxy.position.y = ((castle.h + 0.4) / 2) * castle.proxy.scale.y;
    castle.accentMat.emissiveIntensity = 0.4 + 1.6 * light;
    castleLight.intensity = CITY ? 0 : 16 * light;
    beacon.material.opacity = CITY ? 0 : 0.09 * light * (0.85 + 0.15 * Math.sin(time * 1.7));
    gates.forEach((g, i) => { const k = smooth(0.42 + i * 0.1, 0.72 + i * 0.1, o); g.group.scale.setScalar(GATE * Math.max(0.001, backOut(k))); g.group.visible = k > 0.002; g.pool.material.color.setHex(0xffb45e).multiplyScalar(CITY ? 0 : 0.42 * k * (0.9 + 0.1 * Math.sin(time * 2 + i))); });
    const wk = smooth(0.55, 0.85, o);
    watch.group.scale.y = Math.max(0.001, backOut(wk));
    watch.group.visible = wk > 0.002;
    watch.arm.rotation.y = time * 0.55;
    watch.beam.material.opacity = CITY ? 0 : 0.09 * smooth(0.8, 1, o);
    const paint = (c, k) => (CITY ? c.setHex(0xe6e6e6).lerp(col.setHex(COL.lantern), k) : c.setHex(COL.lantern).multiplyScalar(1.1 * k)); // white lines turn gold; or lantern light comes up
    paint(ringLine.color, smooth(0.14, 0.3, o));
    if (CITY) lampGlow.color.setHex(0x9aa0a8).lerp(col.setHex(COL.lantern), smooth(0.4, 0.95, o));
    else lampGlow.color.setHex(COL.lantern).multiplyScalar(0.05 + 1.5 * smooth(0.4, 0.95, o));
    lampPool.color.setHex(0xffb45e).multiplyScalar(CITY ? 0 : 0.26 * smooth(0.4, 0.95, o));
    mist.material.color.setHex(0x24332d).lerp(col.setHex(0x5a3a2a), 0.6 * light);
    petalMat.opacity = 0.55 + 0.35 * light;
    if (CITY) bloom.strength = 0.08;
    else {
      hemi.intensity = lerp(1.35, 1.55, light);
      moon.color.setHex(0xffe6c4).lerp(col.setHex(COL.dusk), 0.4 * light);
      bloom.strength = lerp(0.5, 0.62, light);
    }

    /* buildings: closing folds one into its plot; a rewiring one stutters */
    let animating = moving;
    powered = !byId.models || byId.models.enabled;
    const need = needs();
    [...nodes, castle].forEach((n, i) => {
      if (n !== castle) {
        const goal = n.enabled && time >= (n.born || 0) ? 1 : 0;
        if (Math.abs(goal - n.k) > 0.002) { n.k = snap ? goal : n.k + (goal - n.k) * (1 - Math.exp(-dt * 5.5)); animating = true; } else n.k = goal;
        n.group.scale.y = SCALE * Math.max(0.035, n.enabled ? backOut(n.k) : n.k);
        if (n.rewire > 0) n.rewire = Math.max(0, n.rewire - dt);
        n.use = snap ? (need.has(n.id) ? 1 : 0) : lerp(n.use ?? 0, need.has(n.id) ? 1 : 0, 1 - Math.exp(-dt * 3)); // 0 on standby, 1 in use
        n.accentMat.emissiveIntensity = (0.35 + 0.55 * light + 1.6 * n.pulse) * (0.25 + 0.75 * n.k) * lerp(0.22, 1, n.use);
      }
      n.pulse = Math.max(0, n.pulse - dt * 2.2);
      n.spin.forEach((w) => { w.rotation.z -= dt * (powered && n.enabled ? 0.9 : 0.05); });
      // windows: steady under Nasiko, guttering without it, dark when the power house is shut
      const flick = 0.9 + 0.1 * Math.sin(time * (0.5 + (i % 5) * 0.12) + i * 1.9); // a slow breath, not a flicker
      const gutter = 1;
      let e = lerp(0.8 * flick * gutter, 1.6, n === castle ? 1 : light) * (n === castle ? light : n.k);
      if (n !== castle) {
        e *= lerp(0.07, 1, n.use); // standby: the lights go down
        const want = CITY ? (n.id === selected || n.id === hovered ? 1.0 : !n.enabled ? 0.8 : lerp(0.62, 0.95, n.use)) : n.id === selected || n.id === hovered ? 1.0 : !n.enabled ? 0.7 : lerp(0.48, 0.88, n.use); // kept under the glow threshold, so the lettering stays crisp
        n.board.lit = snap ? want : lerp(n.board.lit, want, 1 - Math.exp(-dt * 6));
        n.board.mesh.material.color.setScalar(n.board.lit);
        {
          const b = n.board;
          n.up = snap ? 1 : lerp(n.up || 0, time >= n.born + 0.35 ? 1 : 0, 1 - Math.exp(-dt * 6)); // the sign goes up after its building
          if (b.swap < 1) { // down, repaint, up
            b.swap = Math.min(1, b.swap + dt * 2.4);
            if (!b.fresh && b.swap >= 0.5) { drawBoard(n); b.fresh = true; }
          }
          const s = Math.max(0.001, n.up * (b.swap < 0.5 ? 1 - b.swap * 2 : backOut((b.swap - 0.5) * 2)));
          b.mesh.scale.y = s;
          b.mesh.position.y = b.y - (b.h / 2) * (1 - s) * Math.cos(0.45);
          n.posts.forEach((p) => { p.scale.y = Math.max(0.001, n.up); });
          if (n.up < 0.999 || b.swap < 1) animating = true;
        }
      }
      if (!powered && n.id !== 'castle') e *= 0.12;
      if (n.rewire > 0) e *= 0.55 + 0.3 * Math.sin(time * 5); // being rewired: dimmed and pulsing slowly
      if (CITY) { // by day a building on standby greys out; one being rewired flickers
        const f = n === castle ? 1 : lerp(0.5, 1, n.use) * (powered ? 1 : 0.62) * (n.rewire > 0 ? 0.7 + 0.15 * Math.sin(time * 5) : 1);
        n.glow.forEach((m) => {
          m.color.setHex(m.userData.tint ?? 0xffffff);
          if (n !== castle) m.color.lerp(n.accentMat.color, 0.62); // painted in its provider's colour
          m.color.multiplyScalar(f);
        });
        n.pool.material.color.setScalar(0);
      } else {
        n.glow.forEach((m) => { m.emissiveIntensity = e; });
        n.pool.material.color.setHex(n === castle ? 0xffcf7a : COL.lantern).multiplyScalar(Math.min(0.5, e * (n === castle ? 0.42 : 0.2)));
      }
    });
    streets.forEach((st) => paint(st.line.color, smooth(0.2 + st.sweep * 0.5, 0.34 + st.sweep * 0.5, o)));
    sakuraMat.emissiveIntensity = CITY ? 0 : lerp(0.3, 0.55, light);

    /* agents, their call lines, and what travels along them */
    const mul = (powered ? 1 : 0.2) * PACE;
    agents.forEach((a, i) => {
      tick(a, dt, mul);
      const key = statusOf(a);
      const busy = a.state === 'work' || a.state === 'wait' || a.state === 'loop' || a.state === 'cred';
      a.down = snap ? (a.state === 'dead' ? 1 : 0) : lerp(a.down || 0, a.state === 'dead' ? 1 : 0, 1 - Math.exp(-dt * 7)); // 1 = flat on the ground
      const size = AG * backOut(a.show) * (a.state === 'idle' || a.state === 'rest' ? 0.88 : 1);
      const y = busy ? 0.04 * Math.abs(Math.sin(time * 5 + a.phase)) : 0;
      q4.setFromAxisAngle(s4.set(0, 1, 0), a.yaw);
      if (a.down > 0.01) q4.multiply(qRoll.setFromAxisAngle(s4.set(0, 0, 1), a.down * 1.5));
      m4.compose(tmp.set(a.x, y + a.down * 0.13 * AG, a.z), q4, s4.set(size, size, size));
      bodies.setMatrixAt(i, m4);
      hats.setMatrixAt(i, m4);
      dots.setMatrixAt(i, m4);
      const hs = a.show * (a.state === 'idle' || a.state === 'rest' ? 0.5 : 1) * (1 - 0.85 * a.down);
      halos.setMatrixAt(i, m4.compose(tmp.set(a.x, 0.03, a.z), q4.setFromAxisAngle(s4.set(1, 0, 0), -Math.PI / 2), s4.set(hs, hs, hs)));
      // the veins carry its state (data.js `statuses`); the changes are slow, not flashes
      col.copy(ST[key] || ST.idle);
      if (key === 'blocked') col.multiplyScalar(1.0 + 0.5 * Math.sin(time * 3 + a.phase));
      else if (key === 'work') col.multiplyScalar(1.5 + 0.25 * Math.sin(time * 4 + a.phase));
      else if (key === 'wait') col.multiplyScalar(1.2 + 0.4 * Math.sin(time * 2 + a.phase));
      else if (key === 'idle') col.multiplyScalar(0.55);
      else if (key === 'rest') col.multiplyScalar(0.75);
      else if (key === 'loop') col.multiplyScalar(1.1 + 0.5 * Math.sin(time * 5 + a.phase));
      else if (key === 'dead') col.multiplyScalar(0.55);
      else if (key === 'nomodel') col.multiplyScalar(0.8);
      else col.multiplyScalar(1.6);
      dots.setColorAt(i, col);
      halos.setColorAt(i, col);

      // the line: drawn as far as the call has got, in the agent's colour
      const line = links[i], on = a.p > 0.02 && a.state !== 'idle' && a.state !== 'rest' && a.state !== 'dead';
      line.visible = on;
      let bead = 0;
      if (on) {
        const buf = line.geometry.attributes.instanceStart.data, arr = buf.array;
        for (let k = 0; k <= SEG; k++) {
          arcAt(a, (k / SEG) * a.p, tmp);
          if (k < SEG) arr.set([tmp.x, tmp.y, tmp.z], k * 6);
          if (k > 0) arr.set([tmp.x, tmp.y, tmp.z], (k - 1) * 6 + 3);
        }
        buf.needsUpdate = true;
        line.material.color.copy(ST[key] || ST.idle);
        line.material.opacity = key === 'solo' ? 0.6 : 0.95;
        // a bead runs out along it while the call is live; in a retry loop it shuttles back and forth
        const u = a.state === 'call' || a.state === 'fetch' || a.state === 'back' ? a.p
          : a.state === 'loop' ? a.p * Math.abs(Math.sin(time * 2.6 + a.phase))
          : a.state === 'blocked' || a.state === 'denied' ? a.p : a.p * ((time * 0.9 + a.phase) % 1);
        arcAt(a, u, tmp);
        bead = 1;
      }
      beads.setMatrixAt(i, m4.makeScale(bead, bead, bead).setPosition(tmp.x, tmp.y, tmp.z));
      beads.setColorAt(i, col.copy(ST[key] || ST.idle).multiplyScalar(1.8));
    });
    bodies.instanceMatrix.needsUpdate = hats.instanceMatrix.needsUpdate = dots.instanceMatrix.needsUpdate = halos.instanceMatrix.needsUpdate = beads.instanceMatrix.needsUpdate = true;
    dots.instanceColor.needsUpdate = halos.instanceColor.needsUpdate = beads.instanceColor.needsUpdate = true;
    // the lots: Nasiko's is marked out in gold once Nasiko is in; the others stay as they are
    lots.forEach((l) => (l.id === 'nasiko' ? l.mat.color.setHex(CITY ? 0x9aa0a6 : 0x6f6557).lerp(col.setHex(COL.gold), light) : l.mat.color.setHex(CITY ? 0x6b7280 : 0x8d7d64)));

    /* the city: small buildings go up, cranes turn */
    if (CITY) {
      if (time < 6 || snap) {
        fillers.forEach((p, i) => {
          const k = snap ? 1 : backOut(clamp((time - p.born) / 0.5));
          fillerMesh.setMatrixAt(i, m4.makeScale(p.w, Math.max(0.001, p.h * k), p.d).setPosition(p.x, 0, p.z));
        });
        fillerMesh.instanceMatrix.needsUpdate = true;
        animating = true;
      }
      cranes.forEach((c) => {
        c.g.scale.y = snap ? 1 : backOut(clamp((time - c.born) / 0.7));
        c.g.visible = c.g.scale.y > 0.01;
        c.arm.rotation.y = c.phase + Math.sin(time * 0.35 + c.phase) * 1.3;
      });
    }

    /* petals drift down and across */
    if (dt > 0) {
      for (let i = 0; i < PETALS; i++) {
        const sd = petalSeed[i], j = i * 3;
        petalPos[j] += dt * (0.5 * sd.w + 0.25 * Math.sin(time * 0.7 + sd.p));
        petalPos[j + 1] -= dt * sd.v;
        petalPos[j + 2] += dt * 0.3 * Math.cos(time * 0.9 + sd.p);
        if (petalPos[j + 1] < 0.05 || petalPos[j] > BOX.x1 + 3) {
          petalPos[j] = BOX.x0 - 3 + ((petalPos[j] * 7.31 + sd.p * 9) % 1 + 1) % 1 * (BOX.x1 - BOX.x0);
          petalPos[j + 1] = 5 + sd.w * 3.5;
        }
      }
      petalGeo.attributes.position.needsUpdate = true;
    }

    /* rings */
    const place = (ring, n, k) => { ring.visible = !!n; if (n) { ring.position.set(n.pos.x, 0.05, n.pos.z); ring.scale.setScalar(k); } };
    const sel = selected && (byId[selected] || agentById[selected] || (selected === 'castle' ? castle : null));
    place(selRing, sel, (sel && sel.id === 'castle' ? 3.3 : sel && agentById[sel.id] ? 0.62 : 2.25) * (1 + 0.025 * Math.sin(time * 3.2)));
    const hov = hovered && hovered !== selected && (byId[hovered] || (hovered === 'castle' ? castle : null));
    place(hovRing, hov, hov && hov.id === 'castle' ? 3.3 : 2.25);
    if (pulseT < 1) {
      pulseT = Math.min(1, pulseT + dt * 1.1);
      pulseRing.scale.setScalar(1.6 + 5.5 * pulseT);
      pulseRing.material.opacity = 0.7 * (1 - pulseT) ** 2;
      pulseRing.visible = pulseT < 1;
    }

    /* camera: a slow sway; dragging turns the town */
    if (!reduced) az = AZ0 + 0.035 * Math.sin(time * 0.09); // a slow sway about the default view
    if (cine > 0) cine -= dt;
    const f = cine > 0 ? castle : focus;
    Tgoal.set(f ? f.pos.x : CENTER.x, f ? Math.min(1.7, f.h * 0.36) : 0.8, f ? f.pos.z : CENTER.z);
    const Dgoal = D * (f ? (f === castle ? 0.46 : agentById[f.id] ? 0.34 : f.id === 'tools' ? (tour ? 0.43 : 0.44) : (tour ? 0.39 : 0.4)) : (tour ? 0.96 : 1));
    if (!Dcur) Dcur = snap && reduced ? Dgoal : D * 1.28; // the first frames ease in from further out
    const ease = snap ? 1 : 1 - Math.exp(-dt * 2.4);
    T.lerp(Tgoal, ease);
    Dcur = lerp(Dcur, Dgoal, ease);
    const a = az + azUser + scrollAngle;
    camera.position.set(T.x + Dcur * Math.cos(EL) * Math.sin(a), T.y + Dcur * Math.sin(EL), T.z + Dcur * Math.cos(EL) * Math.cos(a));
    camera.lookAt(T);

    if (animating || shadowsDirty) { renderer.shadowMap.needsUpdate = true; shadowsDirty = false; }

    if (time - statsAt > 0.25 || snap) {
      statsAt = time;
      const out = agents.filter((x) => x.state !== 'idle' && x.state !== 'rest');
      onStats?.({
        agents: out.length,
        onRoad: routed ? out.length : 0,
        trips: trips.length, traced: trips.filter(Boolean).length,
        calls: calls.length, metered: calls.filter(Boolean).length,
      });
      onAgents?.({
        agents: agents.map((x) => {
          const st = x.steps[Math.min(x.i, x.steps.length - 1)];
          return { id: x.id, goal: x.goal, status: statusOf(x), state: x.state, step: Math.min(x.i, x.steps.length - 1), done: x.i, total: x.steps.length, at: st.node ? st.node.id : null, to: st.peer ? st.peer.id : null, detour: x.detour ? x.detour.id : null, runtime: x.lot.id };
        }),
        goals: Object.fromEntries(goals.map((g) => {
          const mine = agents.filter((x) => x.goal === g.id);
          return [g.id, !active.has(g.id) ? 'off' : mine.every((x) => x.state === 'rest') ? 'done' : 'running'];
        })),
        needs: [...need],
        spend: Object.fromEntries(Object.entries(spend).map(([k, v]) => [k, { used: Math.round(v.used), base: Math.round(v.base) }])),
      });
    }
  }

  function labels() {
    if (!onLabels) return;
    camera.updateMatrixWorld();
    const out = [];
    const put = (id, x, y, z, show) => {
      tmp.set(x, y, z).project(camera);
      out.push({ id, x: (tmp.x * 0.5 + 0.5) * W, y: (-tmp.y * 0.5 + 0.5) * H, show });
    };
    labelSpots.forEach(({ id, n }) => put(id, n.pos.x, n.id === 'castle' ? lerp(0.9, n.h, smooth(0, 0.34, o)) : lerp(0.7, n.h, n.k) + 0.25, n.pos.z, true));
    extraSpots.forEach((g) => put(g.id, g.at.x, g.h + 0.2, g.at.z, o > 0.82));
    lots.forEach((l) => put(`lot:${l.id}`, (l.x0 + l.x1) / 2, 0.2, l.id === 'nasiko' ? l.z0 - 0.35 : l.z1 + 0.95, true));
    put('d-build', -13.6, 0.2, -15.9, true);
    put('d-think', 13.6, 0.2, -15.9, true);
    put('d-trust', BOX.x0 + 0.3, 0.2, 5.6, true);
    put('d-act', BOX.x1 - 0.3, 0.2, 5.6, true);
    put('d-systems', 10, 0.2, BOX.z1 - 0.2, true);
    agents.forEach((x) => put(x.id, x.x, 0.62 * AG, x.z, x.show > 0.6));
    onLabels(out);
  }

  let raf = 0, last = 0, onScreen = true;
  function render() {
    composer.render();
    labels();
  }
  function frame(now) {
    raf = 0;
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    update(dt, false);
    render();
    if (!paused && onScreen && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const kick = () => {
    if (!alive) return;
    if (paused) { // no loop: settle the town as it now stands, and draw it once
      for (let i = 0; i < 160; i++) update(0.05, true);
      render();
      return;
    }
    if (!raf && alive && onScreen && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); }
  };

  /* pointer: drag to turn, click to pick */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const hit = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(picks, false)[0];
    return h ? h.object.userData.id : null;
  };
  let down = null;
  const onDown = (e) => { down = { x: e.clientX, y: e.clientY, az: azUser, moved: false }; };
  const onMove = (e) => {
    if (down) {
      const dx = e.clientX - down.x;
      if (Math.abs(dx) > 5 || Math.abs(e.clientY - down.y) > 5) down.moved = true;
      if (down.moved && (e.pointerType === 'mouse' || Math.abs(dx) > Math.abs(e.clientY - down.y))) {
        dragging = true;
        azUser = down.az - dx * 0.006;
        canvas.style.cursor = 'grabbing';
        if (paused) { update(0, true); render(); }
      }
      return;
    }
    if (e.pointerType !== 'mouse') return;
    const id = hit(e);
    if (id !== hovered) { hovered = id; canvas.style.cursor = id ? 'pointer' : 'grab'; onHover?.(id); if (paused) { update(0, true); render(); } }
  };
  const onUp = (e) => {
    if (!down) return;
    const wasDrag = down.moved;
    down = null; dragging = false; lastTouch = time;
    canvas.style.cursor = 'grab';
    if (!wasDrag) onPick?.(hit(e));
  };
  const cancelDrag = () => { down = null; dragging = false; };
  canvas.addEventListener("pointercancel", cancelDrag);
  const onLeave = () => { if (hovered) { hovered = null; onHover?.(null); } };
  canvas.addEventListener('pointerdown', onDown);
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.style.cursor = 'grab';

  const ro = new ResizeObserver(() => { resize(); if (paused) kick(); });
  ro.observe(canvas);
  const io = new IntersectionObserver((es) => { onScreen = es.at(-1).isIntersecting; kick(); });
  io.observe(canvas);
  const onVis = () => kick();
  document.addEventListener('visibilitychange', onVis);

  resize();
  update(0, true);
  kick();

  return {
    turnTo(angle) { scrollAngle = angle; if (paused) { update(0, true); render(); } },
    resetAngle() { azUser = 0; kick(); },
    pause(value) {
      paused = value;
      if (paused) { cancelAnimationFrame(raf); raf = 0; render(); }
      else kick();
    },
    setNasiko(on) { target = on ? 1 : 0; cine = on && !reduced ? 3.6 : 0; kick(); },
    setEnabled(id, on) { const n = byId[id]; if (n) { n.enabled = on; drawBoard(n); shadowsDirty = true; kick(); } },
    setProvider(id, index, { rewire = 0, quiet = false } = {}) {
      const n = byId[id];
      if (!n) return;
      n.provider = index;
      const c = new THREE.Color(hueOf(n, index)).getHex();
      n.accentMat.color.setHex(c);
      n.accentMat.emissive.setHex(c);
      n.rewire = rewire;
      n.pulse = 1;
      n.board.swap = 0; n.board.fresh = false; // the sign comes down and a new one goes up
      if (!quiet) { // one building: a ring goes out from it
        pulseRing.position.set(n.pos.x, 0.06, n.pos.z);
        pulseRing.material.color.setHex(c);
        pulseT = 0;
      }
      kick();
    },
    select(id) { selected = id; focus = id === 'castle' ? castle : byId[id] || agentById[id] || null; cine = 0; kick(); },
    // switch a goal on or off; `again` sends a finished crew out once more
    setGoal(id, on, again = false) { setGoal(id, on, again); kick(); },
    // park an agent in another runtime's lot; false if that lot is full
    setRuntime(agentId, lotId) { const a = agentById[agentId], ok = a ? park(a, lotId) : false; kick(); return ok; },
    // step the town by hand (tests, and pages whose frames are paused)
    advance(seconds = 1) { for (let t = 0; t < seconds; t += 1 / 30) update(1 / 30, false); const t0 = performance.now(); render(); return performance.now() - t0; },
    hover(id) { hovered = id; if (paused) kick(); },
    setInsets(v) { inset = { ...inset, ...v }; fit(); kick(); },
    dispose() {
      if (!alive) return;
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointercancel', cancelDrag);
      removeEventListener('pointermove', onMove);
      removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      disposeTownGraphics(scene, composer, renderer);
    },
  };
}
