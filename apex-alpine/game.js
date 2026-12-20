import * as T from 'three';
import {
  road,
  contact,
  length,
  grid,
  step,
  collide,
  pilot,
  assist,
  clamp,
  angle,
  place,
  target,
} from './drive.js';
import { landscape } from './world.js';
import { createAudio } from './audio.js';
import { gt } from './car.js';

const ui = Object.fromEntries(
  [...document.querySelectorAll('[id]')].map((e) => [e.id, e]),
);
const renderer = new T.WebGLRenderer({
  canvas: ui.scene,
  antialias: true,
  powerPreference: 'high-performance',
});
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(60, 1, 0.08, 2600);
const desktop =
  matchMedia('(pointer: fine)').matches &&
  renderer.capabilities.maxTextureSize >= 8192;
const sun = await landscape(scene, desktop);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
sun.shadow.mapSize.setScalar(desktop ? 2048 : 768);
// A fixed-size ring keeps skid marks bounded across long runs.
const rubber = new T.InstancedMesh(
  new T.PlaneGeometry(0.21, 1),
  new T.MeshBasicMaterial({
    color: 0x151515,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  }),
  360,
);
rubber.frustumCulled = false;
rubber.count = 0;
scene.add(rubber);
let mark = 0;
const stamp = new T.Object3D();
function leaveRubber(c, dt) {
  if (
    c.v < 8 ||
    Math.abs(c.lane) > 6.35 ||
    !(Math.abs(c.slip) > 0.15 || (c.brake && c.v > 33))
  )
    return;
  for (const side of [-0.9, 0.9]) {
    const z = 1.5 + dt * c.v * 0.5;
    stamp.position.set(
      c.x + side * Math.cos(c.h) - z * Math.sin(c.h),
      contact(c, side, z) + 0.04,
      c.z + side * Math.sin(c.h) + z * Math.cos(c.h),
    );
    stamp.quaternion.copy(models[0].quaternion);
    stamp.rotateX(-Math.PI / 2);
    stamp.scale.y = c.v * dt + 0.04;
    stamp.updateMatrix();
    rubber.setMatrixAt(mark, stamp.matrix);
    mark = (mark + 1) % 360;
    rubber.count = Math.min(360, rubber.count + 1);
  }
  rubber.instanceMatrix.needsUpdate = true;
}
const models = [0xff4b12, 0x168afa, 0xf2f2eb, 0xffc72b, 0x186c66, 0x8327bd].map(
  gt,
);
scene.add(...models);
let quality = 1,
  frames = 0,
  total = 0;
function resize() {
  idleFrames = 0;
  camera.aspect = innerWidth / innerHeight;
  renderer.setPixelRatio(
    quality *
      Math.min(
        devicePixelRatio,
        1.65,
        Math.sqrt((desktop ? 3600000 : 1850000) / (innerWidth * innerHeight)),
      ),
  );
  renderer.setSize(innerWidth, innerHeight, false);
  camera.updateProjectionMatrix();
}
let idleFrames = 0;
resize();
addEventListener('resize', resize);
const path = [];
for (let i = 0; i < length; i += 8) {
  const p = road(i);
  path.push(p.x + 15, p.z);
}
ui.map.innerHTML =
  '<polygon points="' +
  path.join(' ') +
  '" fill="none" stroke="white" stroke-width="24" />';
const dots = models.map((_, i) => {
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('fill', i ? '#fb7840' : '#d2ff43');
  dot.setAttribute('stroke', '#14212c');
  dot.setAttribute('stroke-width', 9);
  dot.setAttribute('r', i ? 31 : 47);
  ui.map.append(dot);
  return dot;
});
ui.map.append(dots[0]);
ui.map.setAttribute('viewBox', '-388 -411 920 920');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let showcase = 0,
  transition = 0,
  entrants = 1;
let state = 'menu',
  cars = grid(1),
  player = cars[0],
  time = 0,
  count = 3,
  bonnet = false,
  previous,
  goal = 2,
  record = Infinity,
  notice = '',
  expiry = 0;
const keys = new Set(),
  pointers = new Map();
function clock(t) {
  if (!Number.isFinite(t)) return '—';
  const ticks = Math.round(t * 100);
  return (
    Math.floor(ticks / 6000) +
    ':' +
    ((ticks % 6000) / 100).toFixed(2).padStart(5, '0')
  );
}
const bestKey = 'apex-alpine-reservoir-v1-lap';
try {
  record = Number(localStorage.getItem(bestKey)) || Infinity;
} catch {}
const screen = (name, info = '') => {
  idleFrames = 0;
  state = name;
  const live = ['race', 'count'].includes(state);
  ui.hud.hidden = ui.pause.hidden = ui.view.hidden = ui.reset.hidden = !live;
  ui.menu.hidden = live;
  ui.choices.hidden = name !== 'menu';
  ui.resume.hidden = name !== 'paused';
  ui.retry.hidden = ui.home.hidden = live || name === 'menu';
  ui.retry.textContent = name === 'paused' ? 'Restart' : 'Race again';
  ui.info.textContent = info;
  ui.menu.querySelector('h1').innerHTML =
    name === 'menu'
      ? 'APEX<br><em>ALPINE</em>'
      : name === 'paused'
        ? 'PAUSE'
        : 'FINISH';
  if (name !== 'count' || !transition) clearInputs();
};
function home() {
  transition = showcase = rubber.count = mark = 0;
  document.body.style.removeProperty('--curtain');
  cars = grid(1);
  player = cars[0];
  place(player, 1650);
  screen(
    'menu',
    'Lac Verdan  /  ' +
      (Math.round(length / 10) / 100).toFixed(2) +
      ' km  /  ' +
      (record < Infinity ? 'Best ' + clock(record) : 'Prototype'),
  );
}
function start(n) {
  enableAudio();
  last = performance.now();
  ui.scene.focus({ preventScroll: true });
  if (state === 'menu') bonnet = false;
  if (state === 'menu' && !reducedMotion.matches) {
    entrants = n;
    state = 'depart';
    transition = 0.9;
    ui.menu.inert = true;
  } else if (state !== 'depart') {
    lineUp(n);
  }
}
function lineUp(n) {
  ui.menu.inert = false;
  rubber.count = mark = 0;
  cars = grid(n);
  player = cars[0];
  time = 0;
  count = 3;
  goal = n === 1 ? 1 : 2;
  notice = '';
  expiry = 0;
  screen('count');
}
function pause() {
  if (state === 'paused') {
    screen(previous);
    last = performance.now();
  } else if (state === 'race' || state === 'count') {
    previous = state;
    screen(
      'paused',
      'Lap ' + (player.last ? 2 : 1) + ' / ' + goal + '   ·   ' + clock(time),
    );
  }
}
function recover() {
  if (state !== 'race') return;
  let s = player.s;
  while (cars.some((c) => c !== player && Math.abs(c.s - s) < 7)) s -= 8;
  place(player, s);
}
ui.home.onclick = home;
ui.race.onclick = () => start(6);
ui.solo.onclick = () => start(1);
ui.retry.onclick = () => start(cars.length);
ui.resume.onclick = ui.pause.onclick = pause;
ui.view.onclick = () => (bonnet = !bonnet);
ui.reset.onclick = recover;
if (!document.fullscreenEnabled) ui.full.hidden = true;
ui.full.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    ui.full.hidden = true;
  }
};
const aliases = {
  KeyA: 'ArrowLeft',
  KeyD: 'ArrowRight',
  KeyW: 'ArrowUp',
  KeyS: 'ArrowDown',
};
function clearInputs() {
  keys.clear();
  pointers.clear();
  document
    .querySelectorAll('[data-key]')
    .forEach((b) => b.classList.remove('active'));
}
addEventListener('keydown', (e) => {
  const code = aliases[e.code] || e.code;
  if (code.startsWith('Arrow') || code === 'Space') {
    if (ui.hud.hidden && state !== 'depart') return;
    e.preventDefault();
    keys.add(code);
  }
  if (
    code === 'Enter' &&
    document.activeElement === document.body &&
    state === 'menu'
  ) {
    start(6);
    return;
  }
  if (e.repeat) return;
  if (code === 'KeyF') ui.full.click();
  if (code === 'KeyP' || code === 'Escape') pause();
  if (code === 'KeyC') ui.view.click();
  if (code === 'KeyR') recover();
});
addEventListener('keyup', (e) => keys.delete(aliases[e.code] || e.code));
// Driving uses pointer events. Suppress native taps across the HUD, including
// gaps between controls, while preserving menu and toolbar clicks.
function preventZoom(e) {
  if (!ui.hud.hidden && e.cancelable) e.preventDefault();
}
ui.hud.addEventListener('touchstart', preventZoom, { passive: false });
ui.hud.addEventListener('touchend', preventZoom, { passive: false });
document.addEventListener('gesturestart', preventZoom, { passive: false });
document.addEventListener('dblclick', preventZoom);

function setTouch(id, button) {
  const previous = pointers.get(id);
  if (previous === button) return;
  if (button) {
    pointers.set(id, button);
    button.classList.add('active');
  } else {
    pointers.delete(id);
  }
  if (previous && ![...pointers.values()].includes(previous))
    previous.classList.remove('active');
}
for (const b of ui.touch.querySelectorAll('[data-key]')) {
  b.oncontextmenu = (e) => e.preventDefault();
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    setTouch(e.pointerId, b);
  };
  b.onpointermove = (e) => {
    if (e.pointerType !== 'touch' || !pointers.has(e.pointerId)) return;
    // Keep capture through gaps, but let each thumb switch within its cluster.
    const next = document.elementFromPoint(e.clientX, e.clientY);
    if (next?.dataset.key && next.parentElement === b.parentElement)
      setTouch(e.pointerId, next);
  };
  b.onlostpointercapture =
    b.onpointerup =
    b.onpointercancel =
      (e) => setTouch(e.pointerId);
}
function held(key) {
  if (keys.has(key)) return true;
  for (const button of pointers.values())
    if (button.dataset.key === key) return true;
  return false;
}
addEventListener('blur', () => {
  clearInputs();
  if (!ui.hud.hidden) pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !ui.hud.hidden) pause();
  if (document.hidden) audio?.silence();
  idleFrames = 0;
});
ui.scene.addEventListener('webglcontextlost', () => {
  screen('paused', 'Graphics interrupted. Reload to restart.');
  state = 'error';
  ui.menu.querySelector('h1').textContent = 'Offline';
  ui.resume.hidden = ui.retry.hidden = ui.home.hidden = true;
});

// AudioContext creation and resumption must follow a user gesture.
let audio,
  audioMode = 0;
async function enableAudio() {
  if (audioMode === 2) return;
  try {
    audio ??= createAudio();
    await audio.resume();
  } catch {
    audio?.silence();
    audioMode = 2;
    ui.sound.textContent = 'Off';
    ui.sound.title = 'Audio unavailable. Tap to retry.';
  }
}
ui.sound.onclick = () => {
  idleFrames = 0;
  audioMode = (audioMode + 1) % 3;
  ui.sound.textContent = ['Mix', 'SFX', 'Off'][audioMode];
  ui.sound.title = [
    'Music and engine on. Switch to effects only.',
    'Effects only. Mute all sound.',
    'Muted. Enable music and engine.',
  ][audioMode];
  ui.sound.setAttribute('aria-label', ui.sound.title);
  enableAudio();
};
const rank = () =>
  1 + cars.filter((c) => c !== player && (c.finish || c.s > player.s)).length;
function update(dt) {
  if (state === 'menu' && !reducedMotion.matches) showcase += dt;
  if (transition > 0 && (state === 'depart' || state === 'count')) {
    transition = Math.max(0, transition - dt);
    if (state === 'depart' && transition <= 0.55) lineUp(entrants);
    if (!transition) document.body.style.removeProperty('--curtain');
    return;
  }
  if (state === 'count') {
    count -= dt;
    if (count <= 0) state = 'race';
    return;
  }
  if (state !== 'race') return;
  time += dt;
  const steer = Number(held('ArrowRight')) - Number(held('ArrowLeft'));
  const input = {
    steer,
    gas: held('ArrowUp'),
    brake: held('ArrowDown'),
    slide: held('Space'),
  };
  // Dampen heading drift when a digital steering key is released.
  if (cars.length > 1) assist(player, input);
  else if (!steer && player.v > 4) {
    const error = angle(road(player.s + player.v * 0.24).h - player.h);
    if (Math.abs(error) > 0.008) input.steer = clamp(error * 4, -0.52, 0.52);
  }
  for (const c of cars)
    if (!c.finish) step(c, c === player ? input : pilot(c, cars), dt);
  collide(cars);
  leaveRubber(player, dt);
  for (const c of cars) {
    if (c.finish || c.s < (c.last ? 2 : 1) * length) continue;
    c.last = time - c.lapStart;
    c.lapStart = time;
    c.best = Math.min(c.best, c.last);
    if (c === player) {
      if (c.best < record) {
        record = c.best;
        try {
          localStorage.setItem(bestKey, record);
        } catch {}
      }
      notice = 'Lap ' + clock(c.last);
      expiry = time + 2.2;
    }
    if (c.s >= goal * length) c.finish = time;
  }
  if (player.finish)
    screen(
      'finish',
      (goal === 2
        ? 'Position ' + rank() + ' / 6   ·   '
        : 'Time trial   ·   ') +
        clock(time) +
        '\nFastest lap ' +
        clock(player.best) +
        '   ·   Best ' +
        clock(record),
    );
}
function render() {
  const c = player,
    p = road(c.s),
    menu = state === 'menu' || state === 'depart';
  if (transition > 0) {
    const fade =
      state === 'depart'
        ? (0.9 - transition) / 0.35
        : state === 'count'
          ? transition / 0.55
          : 0;
    document.body.style.setProperty('--curtain', fade * fade * (3 - 2 * fade));
  }
  models.forEach((m, i) => {
    const car = cars[i];
    m.visible = !!car && (!i || !car.finish);
    dots[i].style.display = m.visible ? '' : 'none';
    if (!m.visible) return;
    if (i && Math.hypot(car.x - c.x, car.z - c.z) > 270) m.visible = false;
    // Fit a plane to the four tyre patches of the prototype.
    const fl = contact(car, -0.93, -1.46),
      fr = contact(car, 0.93, -1.46);
    const rl = contact(car, -0.93, 1.44),
      rr = contact(car, 0.93, 1.44);
    const pitch = Math.atan((fl + fr - rl - rr) / 5.8);
    const roll = Math.atan((fr + rr - fl - rl) / 3.72);
    m.position.set(car.x, (fl + fr + rl + rr) / 4 + 0.002, car.z);
    m.rotation.set(pitch, -car.h, roll, 'YXZ');
    for (const wheel of m.userData.wheels) wheel.rotation.x = -car.s / 0.36;
    m.userData.lights.color.set(car.brake ? 0xff5944 : 0xcb0014);
    dots[i].setAttribute('cx', car.x + 15);
    dots[i].setAttribute('cy', car.z);
  });
  const pos = models[0].position,
    portrait = camera.aspect <= 1;
  camera.fov = menu
    ? Math.max(44, T.MathUtils.radToDeg(2 * Math.atan(0.31 / camera.aspect)))
    : (portrait ? 82 : 61) + c.v * 0.16;
  camera.updateProjectionMatrix();
  const heading =
    c.h - clamp(angle(c.h - p.h), -0.44, 0.44) * (bonnet ? 0 : 0.37);
  const local = (x, y, z) =>
    new T.Vector3(x, y - p.slope * z, z)
      .applyAxisAngle(new T.Vector3(0, 1, 0), -heading)
      .add(pos);
  if (menu) {
    // Sweep around the rear quarter, leaving room for the title on the left.
    const arc = 0.65 + 0.23 * Math.sin(showcase * 0.19);
    const lift = 0.2 * Math.sin(showcase * 0.27);
    const distance = portrait ? 9.2 : clamp(14 / camera.aspect, 9.4, 11);
    camera.position.copy(
      local(
        -distance * Math.sin(arc),
        (portrait ? 1.55 : 1.24) + lift,
        distance * Math.cos(arc),
      ),
    );
    const offset = portrait ? 0 : Math.min(2.6, camera.aspect * 1.25);
    camera.lookAt(
      local(
        -offset * Math.cos(arc),
        portrait ? 1.23 : 1.65,
        -offset * Math.sin(arc),
      ),
    );
  } else {
    const onGrid =
      state === 'count' || (state === 'paused' && previous === 'count');
    const t = onGrid && !reducedMotion.matches ? count / 3 : 0;
    const rise = t * t * (3 - 2 * t);
    camera.position.copy(
      bonnet
        ? local(0, 1.23, -0.83)
        : local(
            0,
            (portrait ? 3.7 : 3.05) + rise * 1.25,
            (portrait ? 8.7 : 7.45) + rise * 1.4,
          ),
    );
    camera.lookAt(local(0, bonnet ? 0.79 : 1.04, -(portrait ? 9 : 13)));
  }
  sun.target.position.copy(pos);
  sun.position.copy(pos).add(new T.Vector3(-26, 31, -16));
  const km = Math.round(c.v * 3.6),
    gear = Math.min(6, 1 + Math.floor(km / 49)),
    rpm =
      gear === 1
        ? Math.max(km / 49, held('ArrowUp') ? 0.24 : 0)
        : 0.55 +
          0.45 * clamp((km - (gear - 1) * 49) / (gear === 6 ? 62 : 49), 0, 1);
  if (!ui.hud.hidden) {
    ui.stats.textContent =
      (goal === 2
        ? 'P' + rank() + ' / 6    LAP ' + (c.last ? 2 : 1) + ' / 2'
        : 'TIME TRIAL') +
      '\n' +
      clock(time - c.lapStart) +
      '   ·   ' +
      (c.last ? clock(c.last) : clock(record));
    ui.speed.textContent = km;
    ui.gear.textContent = 'G' + gear;
    ui.rpm.style.width = rpm * 100 + '%';
    ui.lights.hidden = state !== 'count';
    if (state === 'count') ui.lights.dataset.seconds = Math.ceil(count);
    Array.from(ui.lights.children).forEach((lamp, i) =>
      lamp.classList.toggle('on', i <= 3 - Math.ceil(count)),
    );
    ui.message.textContent =
      state === 'count'
        ? ''
        : time < 0.8
          ? 'GO'
          : time < expiry
            ? notice
            : c.v > target(c.s) * 1.13
              ? 'BRAKE'
              : '';
  }
  audio?.update({
    live: !document.hidden && !ui.hud.hidden,
    mode: audioMode,
    gear,
    rpm,
    speed: c.v,
    gas: held('ArrowUp'),
    slip: c.slip,
    grass: Math.abs(c.lane) > 6.6,
    hit: c.hit,
  });
  renderer.render(scene, camera);
}
let last = performance.now(),
  accumulator = 0;
function advance(ms) {
  accumulator += ms / 1000;
  while (accumulator >= 1 / 60) {
    update(1 / 60);
    accumulator -= 1 / 60;
  }
  render();
}
function frame(now) {
  const elapsed = now - last;
  // The slow title sweep doesn't need the race's full render rate.
  if (state === 'menu' && !reducedMotion.matches && elapsed < 32) {
    requestAnimationFrame(frame);
    return;
  }
  last = now;
  const cinematic =
    state === 'depart' || (state === 'menu' && !reducedMotion.matches);
  if (!ui.hud.hidden || cinematic || idleFrames++ < 3)
    advance(clamp(elapsed, 0, 100));
  if (!ui.hud.hidden) {
    total += Math.max(0, elapsed);
    if (++frames === 90) {
      const next = clamp(
        quality + (total > 3100 ? -0.15 : total < 1750 ? 0.08 : 0),
        0.55,
        1,
      );
      if (next !== quality) {
        quality = next;
        resize();
      }
      frames = total = 0;
    }
  }
  requestAnimationFrame(frame);
}
window.advanceTime = (ms) => {
  advance(ms);
  last = performance.now();
};
window.render_game_to_text = () =>
  JSON.stringify({
    state,
    time,
    goal,
    length,
    record,
    bonnet,
    muted: audioMode === 2,
    music: audioMode === 0,
    quality,
    rank: rank(),
    coordinates: 's metres from grid, lane metres right, v m/s',
    cars: cars.map(({ s, lane, v, last, finish }) => ({
      s,
      lane,
      v,
      last,
      finish,
    })),
  });
home();
requestAnimationFrame(frame);
