import * as T from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const $ = (q) => document.querySelector(q);
const LIVE = 'https://raw.githubusercontent.com/YanDevDe/YanDevDe/main/docs/data.json';
const load = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(url))));
const RADIUS = 1.35, FILL = 0.84, TALL = 4.2;
const PALETTE = {
  dark: { ramp: ['#8f3f06', '#e8650a', '#ff8f1f', '#ffd27a'], tile: '#262d37', cut: '#fff1dc', edge: '#ffffff' },
  light: { ramp: ['#ffe0bd', '#ffb169', '#ff8014', '#e04e00'], tile: '#e6e6e3', cut: '#5a1f00', edge: '#0a0a0a' },
};
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const number = (n) => n.toLocaleString('en-US');

const canvas = $('#view'), tip = $('#tip'), months = $('#months'), roll = $('#roll');
let data, days = [], cols = 26, cutter, Cutter, auto = false, clock = 0, dirty = true, tris = 0;

const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene();
const camera = new T.PerspectiveCamera(28, 1, 1, 400);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, { enableDamping: !calm, dampingFactor: 0.08, enablePan: false, minPolarAngle: 0.25, maxPolarAngle: 1.45 });
const sun = new T.DirectionalLight(0xffffff, 2.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target, new T.HemisphereLight(0xffffff, 0xb0b0b8, 1.5));

const city = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
city.castShadow = city.receiveShadow = true;
const ball = new T.Mesh(new T.SphereGeometry(RADIUS, 64, 40), new T.ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { ink: { value: new T.Color() }, hold: { value: 0 } },
  vertexShader: 'varying vec3 n,v;void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}',
  fragmentShader: 'varying vec3 n,v;uniform vec3 ink;uniform float hold;void main(){float f=pow(1.-abs(dot(normalize(n),normalize(v))),2.2);gl_FragColor=vec4(ink,.05+.08*hold+.6*f);}',
}));
ball.visible = false;
const frame = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)), new T.LineBasicMaterial());
frame.visible = false;
const ground = new T.Mesh(new T.PlaneGeometry(400, 400), new T.ShadowMaterial({ opacity: 0.18 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.01;
ground.receiveShadow = true;
scene.add(city, ball, frame, ground);

const spot = new T.Vector3();
const look = () => PALETTE[darkQuery.matches ? 'dark' : 'light'];
const cell = (x, z) => days[Math.floor(x + cols / 2)]?.[Math.floor(z + 3.5)];

function shade(k) {
  const { ramp } = look(), x = Math.min(0.9999, k) * (ramp.length - 1);
  return new T.Color(ramp[Math.floor(x)]).lerp(new T.Color(ramp[Math.floor(x) + 1]), x % 1);
}

// One closed box per day; Crater cuts them all as one mesh.
let whole;
const times = [];
const median = () => times.slice(-30).sort((a, b) => a - b)[15];
function build() {
  const all = data.days.map(([date, count]) => ({ date: new Date(`${date}T00:00:00Z`), count }));
  const first = all[0].date.getTime() - all[0].date.getUTCDay() * 864e5;
  const grid = [];
  for (const d of all) {
    const at = Math.round((d.date.getTime() - first) / 864e5);
    (grid[Math.floor(at / 7)] ??= [])[at % 7] = d;
  }
  days = grid.slice(-cols);
  cols = days.length;
  const top = Math.max(1, ...all.map((d) => d.count));
  const positions = [], indices = [];
  days.forEach((week, c) => week.forEach((d, r) => {
    const k = (d.count / top) ** 0.45;
    d.height = d.count ? 0.16 + k * TALL : 0.07;
    d.color = d.count ? shade(k) : new T.Color(look().tile);
    d.x = c - cols / 2 + 0.5;
    d.z = r - 3;
    const base = positions.length / 3, s = FILL / 2;
    for (const y of [0, d.height]) for (const [x, z] of [[-s, -s], [s, -s], [s, s], [-s, s]]) positions.push(d.x + x, y, d.z + z);
    for (const i of [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 2, 7, 3, 2, 6, 7, 3, 4, 0, 3, 7, 4]) indices.push(base + i);
  }));
  whole = { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
  cutter?.free();
  cutter = Cutter && new Cutter(whole.positions, whole.indices, RADIUS);
  labels();
  cut();
}

function cut() {
  let p, from;
  if (cutter) {
    const start = performance.now();
    tris = cutter.cut(ball.position.x, ball.position.y, ball.position.z);
    times.push(performance.now() - start);
    if (times.length > 60) times.shift();
    p = cutter.positions();
    from = cutter.fromBall();
  } else {
    p = new Float32Array(whole.indices.length * 3);
    whole.indices.forEach((v, i) => p.set(whole.positions.subarray(v * 3, v * 3 + 3), i * 3));
  }
  const n = new Float32Array(p.length), c = new Float32Array(p.length), inside = new T.Color(look().cut);
  const a = new T.Vector3(), b = new T.Vector3(), d = new T.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    const cutFace = from?.[i / 9];
    a.fromArray(p, i);
    b.fromArray(p, i + 3);
    d.fromArray(p, i + 6);
    const color = cutFace ? inside : cell((a.x + b.x + d.x) / 3, (a.z + b.z + d.z) / 3)?.color ?? inside;
    b.sub(a);
    d.sub(a);
    b.cross(d).normalize();
    for (let j = 0; j < 9; j += 3) {
      if (cutFace) b.fromArray(p, i + j).sub(ball.position).multiplyScalar(-1 / RADIUS);
      b.toArray(n, i + j);
      color.toArray(c, i + j);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(p, 3));
  g.setAttribute('normal', new T.BufferAttribute(n, 3));
  g.setAttribute('color', new T.BufferAttribute(c, 3));
  city.geometry.dispose();
  city.geometry = g;
  dirty = true;
}

function labels() {
  months.replaceChildren();
  let last = -1, lastColumn = -9;
  days.forEach((week, c) => {
    const m = week.find(Boolean).date.getUTCMonth();
    if (m === last) return;
    last = m;
    if (c - lastColumn < 3) return;
    lastColumn = c;
    const s = document.createElement('span');
    s.textContent = week.find(Boolean).date.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    s.at = new T.Vector3(c - cols / 2 + 0.5, 0, 4.4);
    months.append(s);
  });
}

function fit() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const from = fit.done ? camera.position.clone().sub(controls.target).normalize() : new T.Vector3(...(w < h ? [-1.1, 1.05, 0.8] : [-0.42, 0.62, 1])).normalize();
  fit.done = true;
  controls.target.set(0, 0.8, 0);
  // Step back until every corner of the city is on screen, clear of the text.
  const clear = w < h ? 0.62 : 0.72;
  let distance = 8;
  for (; distance < 300; distance *= 1.03) {
    camera.position.copy(controls.target).addScaledVector(from, distance);
    camera.far = distance * 4;
    camera.lookAt(controls.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const out = [-1, 1].some((x) => [-5, 5].some((z) => [0, TALL * 0.8].some((y) => {
      spot.set(x * (cols / 2 + 0.5), y, z).project(camera);
      return Math.abs(spot.x) > 0.93 || Math.abs(spot.y) > clear;
    })));
    if (!out) break;
  }
  Object.assign(controls, { minDistance: distance * 0.25, maxDistance: distance * 1.8 });
  const r = cols / 2 + 6;
  sun.position.set(-r * 0.6, r * 1.1, r * 0.7);
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: r * 4 });
  sun.shadow.camera.updateProjectionMatrix();
  dirty = true;
}

function theme() {
  frame.material.color.set(look().edge);
  ball.material.uniforms.ink.value.set(look().edge);
  ground.visible = !darkQuery.matches;
  if (data) build();
}

// Mouse and touch: the ball first, then the blocks, then the camera.
const ray = new T.Raycaster(), pointer = new T.Vector2(), plane = new T.Plane(new T.Vector3(0, 1, 0)), hit = new T.Vector3(), grip = new T.Vector3();
let holding = false, pressed = false;
const aim = (e) => {
  pointer.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  ray.setFromCamera(pointer, camera);
};
const overBall = () => ball.visible && ray.intersectObject(ball).length > 0;
const hideTip = () => { tip.hidden = true; frame.visible = false; dirty = true; };
function describe(e) {
  const at = ray.intersectObject(city)[0], inward = at && at.face.normal;
  const d = at && cell(at.point.x - inward.x * 0.01, at.point.z - inward.z * 0.01);
  if (!d) return hideTip();
  tip.hidden = false;
  tip.firstChild.textContent = `${number(d.count)} contribution${d.count === 1 ? '' : 's'}`;
  tip.lastChild.textContent = d.date.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const box = tip.getBoundingClientRect();
  tip.style.transform = `translate(${Math.max(8, Math.min(innerWidth - box.width - 8, e.clientX + 16))}px,${Math.max(8, e.clientY - box.height - 14)}px)`;
  frame.visible = true;
  frame.scale.set(FILL + 0.03, d.height + 0.03, FILL + 0.03);
  frame.position.set(d.x, d.height / 2, d.z);
  dirty = true;
}
canvas.addEventListener('pointerdown', (e) => {
  aim(e);
  pressed = true;
  if (!overBall()) return canvas.classList.add('hold');
  holding = true;
  setAuto(false);
  controls.enabled = false;
  plane.constant = -ball.position.y;
  if (ray.ray.intersectPlane(plane, hit)) grip.copy(ball.position).sub(hit);
  canvas.setPointerCapture(e.pointerId);
  ball.material.uniforms.hold.value = 1;
  hideTip();
}, { capture: true });
canvas.addEventListener('pointermove', (e) => {
  aim(e);
  if (holding) {
    if (!ray.ray.intersectPlane(plane, hit)) return;
    hit.add(grip);
    ball.position.x = T.MathUtils.clamp(hit.x, -cols / 2 - 2, cols / 2 + 2);
    ball.position.z = T.MathUtils.clamp(hit.z, -6, 6);
    return cut();
  }
  if (pressed) return;
  const on = overBall();
  canvas.classList.toggle('ball', on);
  if (on) hideTip(); else describe(e);
});
const release = (e) => {
  const tapped = e.type === 'pointerup' && e.pointerType !== 'mouse' && !holding;
  pressed = holding = false;
  controls.enabled = true;
  canvas.classList.remove('hold');
  ball.material.uniforms.hold.value = 0;
  if (tapped) { aim(e); describe(e); }
  dirty = true;
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerleave', (e) => holding || e.pointerType !== 'mouse' || hideTip());
controls.addEventListener('start', hideTip);
controls.addEventListener('change', () => (dirty = true));

function setAuto(on) {
  auto = on;
  roll.setAttribute('aria-pressed', on);
  roll.textContent = on ? 'Stop the ball' : 'Move the ball';
}
roll.addEventListener('click', () => setAuto(!auto));
for (const b of document.querySelectorAll('[data-weeks]')) b.addEventListener('click', () => {
  for (const o of document.querySelectorAll('[data-weeks]')) o.setAttribute('aria-pressed', o === b);
  cols = +b.dataset.weeks;
  hideTip();
  build();
  fit();
});
addEventListener('resize', fit);
darkQuery.addEventListener('change', theme);

const place = () => ball.position.set(-Math.cos(clock * 0.28) * (cols / 2 - 1), 1.15 + 0.35 * Math.sin(clock * 0.9), Math.sin(clock * 0.8) * 2.6);
let before = 0, told = 0;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - before) / 1000);
  before = now;
  if (auto) { clock += dt; place(); cut(); }
  controls.update();
  if (times.length >= 60 && now - told > 400) {
    told = now;
    $('#speed').textContent = `${number(tris)} triangles, cut in ${median().toFixed(1)} ms by `;
  }
  if (!dirty) return;
  dirty = false;
  renderer.render(scene, camera);
  const side = camera.position.z < 0 ? -1 : 1;
  for (const s of months.children) {
    s.at.z = 4.4 * side;
    spot.copy(s.at).project(camera);
    s.style.transform = `translate(${((spot.x + 1) / 2) * innerWidth}px,${((1 - spot.y) / 2) * innerHeight}px) translate(-50%,-50%)`;
  }
});

try {
  data = await load(LIVE).catch(() => load('data.json'));
  $('#total').textContent = number(data.total);
  theme();
  fit();
  const wasm = await import('./vendor/cutter.js');
  await wasm.default();
  Cutter = wasm.Cutter;
  clock = 7.6;
  place();
  build();
  ball.visible = true;
  roll.hidden = false;
  $('#hint').textContent = 'Drag to turn, scroll to zoom. Point at a block to see its day. Grab the ball to cut.';
  if (matchMedia('(pointer: coarse)').matches) $('#hint').textContent = 'Drag to turn, pinch to zoom. Tap a block to see its day. Grab the ball to cut.';
  setAuto(!calm);
} catch (error) {
  console.error(error);
  if (!data) $('#hint').textContent = 'The numbers could not be loaded. Please try again later.';
}
