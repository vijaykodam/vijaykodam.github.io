import { CatmullRomCurve3, Vector3 } from 'three';
export const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const curve = new CatmullRomCurve3(
  [
    // Valley straight and climbing right-hander (metres, Y up).
    [-300, 6, 125],
    [-300, 7, -110],
    [-296, 10, -240],
    [-266, 14, -307],
    [-190, 19, -334],
    [-82, 27, -322],
    // Two climbing switchbacks separated by a traverse.
    [-12, 34, -282],
    [4, 38, -222],
    [-35, 42, -173],
    [-135, 49, -140],
    [-186, 54, -84],
    [-169, 59, -21],
    [-102, 64, 1],
    [-30, 70, -34],
    [55, 78, -134],
    // High saddle and the exposed sweep above the reservoir.
    [107, 83, -245],
    [186, 86, -329],
    [295, 85, -339],
    [375, 78, -279],
    [405, 71, -175],
    [381, 63, -49],
    [404, 55, 73],
    [399, 48, 173],
    [347, 42, 255],
    // Gallery descent, then a late apex into the lower valley.
    [249, 35, 304],
    [163, 28, 284],
    [112, 22, 201],
    [57, 17, 146],
    [-15, 13, 165],
    [-44, 11, 234],
    [-11, 9, 333],
    [-39, 7, 406],
    [-126, 5, 429],
    [-227, 4, 393],
    [-286, 5, 321],
    [-300, 6, 235],
  ].map((p) => new Vector3(...p)),
  true,
);
curve.arcLengthDivisions = 4000;
export const length = Math.round(curve.getLength());
export const wrap = (n) => ((n % length) + length) % length;
export const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const samples = curve.getSpacedPoints(length);
export const road = (s) => samples[wrap(Math.round(s))];
for (let i = 0; i < length; i++) {
  const p = road(i),
    d = road(i + 2)
      .clone()
      .sub(road(i - 2))
      .normalize();
  p.h = Math.atan2(d.x, -d.z);
  p.slope = d.y;
  p.rx = Math.cos(p.h);
  p.rz = Math.sin(p.h);
}
// Positive heading change turns right, so the outside (left) edge rises.
// Ease back to level through the timing gantry.
for (let i = 0; i < length; i++) {
  const bend = angle(road(i + 24).h - road(i - 24).h);
  const fade = clamp((Math.min(i, length - i) - 6) / 54, 0, 1);
  road(i).bank = -0.065 * Math.tanh(bend * 1.8) * fade * fade * (3 - 2 * fade);
}
export function point(s, offset = 0, height = 0) {
  const a = road(Math.floor(s)),
    b = road(Math.floor(s) + 1);
  const t = s - Math.floor(s);
  return a
    .clone()
    .lerp(b, t)
    .add(
      new Vector3(
        mix(a.rx, b.rx, t) * offset,
        height + mix(a.bank, b.bank, t) * clamp(offset, -9, 9),
        mix(a.rz, b.rz, t) * offset,
      ),
    );
}
const mix = (a, b, t) => a + (b - a) * t;

// Find the two rendered road sections bracketing a tyre in world space.
// This also handles a car pointing across the slope while sliding.
function surfaceY(x, z, s) {
  let i = Math.round(s);
  const ahead = (p) => (x - p.x) * p.rz - (z - p.z) * p.rx;
  while (ahead(road(i)) < 0) i--;
  while (ahead(road(i + 1)) >= 0) i++;
  const a = road(i),
    b = road(i + 1);
  const t = ahead(a) / (ahead(a) - ahead(b));
  const lane = (p) => (x - p.x) * p.rx + (z - p.z) * p.rz;
  const offset = mix(lane(a), lane(b), t);
  if (Math.abs(offset) > 6.5) {
    return (
      mix(a.y, b.y, t) +
      offset * mix(a.bank, b.bank, t) -
      (Math.abs(offset) - 6.5) * 0.024
    );
  }

  // Match gridGeometry's diagonal from a.left to b.right. Interpolating
  // bank alone would put tyres above the triangles where camber changes.
  const ax = a.x - 6.5 * a.rx,
    az = a.z - 6.5 * a.rz;
  const dx = b.x + 6.5 * b.rx - ax,
    dz = b.z + 6.5 * b.rz - az;
  const base = (x - ax) * dz - (z - az) * dx > 0 ? b : a;
  const tip = base === a ? b : a;
  const side = base === a ? 6.5 : -6.5;
  const tx = tip.x + side * tip.rx,
    tz = tip.z + side * tip.rz;
  const weight =
    ahead(base) / ((tx - base.x) * base.rz - (tz - base.z) * base.rx);
  const projected = (tx - base.x) * base.rx + (tz - base.z) * base.rz;
  const delta = tip.y + side * tip.bank - base.y - projected * base.bank;
  return base.y + lane(base) * base.bank + weight * delta;
}

export function contact(c, side, back) {
  const cos = Math.cos(c.h),
    sin = Math.sin(c.h);
  return surfaceY(
    c.x + side * cos - back * sin,
    c.z + side * sin + back * cos,
    c.s,
  );
}

// Precompute a braking envelope backwards from every apex.
const limit = samples
  .slice(0, length)
  .map((p, i) =>
    Math.min(
      76,
      Math.sqrt(
        (10 * 30) /
          Math.max(0.001, Math.abs(angle(road(i + 15).h - road(i - 15).h))),
      ),
    ),
  );
for (let i = 2 * length - 1; i >= 0; i--)
  limit[wrap(i)] = Math.min(
    limit[wrap(i)],
    Math.sqrt(limit[wrap(i + 1)] ** 2 + 20),
  );
export const target = (s) => limit[wrap(Math.round(s))];
export function place(c, s, lane = 0) {
  const p = point(s, lane);
  Object.assign(c, {
    x: p.x,
    z: p.z,
    h: road(s).h,
    s,
    lane,
    v: 0,
    turn: 0,
    slip: 0,
    hit: 0,
    brake: false,
  });
}
export function grid(count) {
  return Array.from({ length: count }, (_, id) => {
    const c = { id, finish: 0, lapStart: 0, last: 0, best: Infinity };
    // Share the first row and keep the trailing slots staggered.
    if (count === 1) place(c, 0);
    else if (id < 2) place(c, -4, id === 0 ? 2.85 : -2.85);
    else place(c, -4 - 12 * id, id % 2 ? 2.85 : -2.85);
    return c;
  });
}
function locate(c) {
  let i = Math.round(c.s);
  const dist = (s) => (road(s).x - c.x) ** 2 + (road(s).z - c.z) ** 2;
  while (dist(i + 1) < dist(i)) i++;
  while (dist(i - 1) < dist(i)) i--;
  const p = road(i),
    dx = c.x - p.x,
    dz = c.z - p.z;
  c.s = i + dx * p.rz - dz * p.rx;
  c.lane = dx * p.rx + dz * p.rz;
  if (Math.abs(c.lane) > 8) {
    const side = Math.sign(c.lane),
      impact = Math.abs(Math.sin(c.h - p.h) * c.v);
    c.x -= (c.lane - side * 8) * p.rx;
    c.z -= (c.lane - side * 8) * p.rz;
    c.lane = side * 8;
    if (impact > 3) c.hit = 0.24;
    c.v *= 1 - 0.56 * Math.abs(Math.sin(c.h - p.h));
    c.h = p.h - side * 0.06;
    c.slip = 0;
  }
}
// Resolve contact across the timing line, including cars a lap apart.
const gapOnTrack = (a, b) => wrap(a - b + length / 2) - length / 2;
export function pilot(c, cars) {
  let lane =
    clamp(-angle(road(c.s + 48).h - road(c.s).h) * 6, -2, 2) +
    (c.id % 2 ? 1 : -1) * 0.7;
  let speed = target(c.s) * (c.id ? 0.89 - (c.id - 1) * 0.034 : 1);
  for (const other of cars) {
    if (other === c || other.finish) continue;
    const gap = gapOnTrack(other.s, c.s);
    if (gap > -4 && gap < 34 && Math.abs(other.lane - lane) < 3) {
      lane = other.lane > 0 ? -4 : 4;
      if (gap > 0 && gap < 10 && Math.abs(other.lane - c.lane) < 2.2)
        speed = Math.min(speed, other.v * 0.95);
    }
  }
  const look = 10 + c.v * 0.41,
    p = point(c.s + look, lane);
  const error = angle(Math.atan2(p.x - c.x, c.z - p.z) - c.h);
  return {
    steer: clamp((2 * error * c.v) / look / Math.max(0.01, maxYaw(c.v)), -1, 1),
    gas: c.v < speed,
    brake: c.v > speed + 1,
  };
}
// At parking speeds steering is limited by the turning circle. At
// racing speeds yaw rate is limited by available lateral acceleration.
const maxYaw = (v) => Math.min(v * 0.18, 1.35, 14 / Math.max(v, 1));
// Only quick races get corner assistance. Let the driver take over
// immediately on steering input and leave deliberate slides alone.
export function assist(c, input) {
  if (input.slide || c.v < 4) return;
  const safeSpeed = target(c.s) * 0.98;
  if (input.gas && !input.brake && c.v > safeSpeed) {
    input.gas = false;
    input.brake = c.v > safeSpeed + 1;
  }
  if (input.steer) return;
  const look = 9 + c.v * 0.42;
  const aim = point(c.s + look, clamp(c.lane, -2, 2));
  const error = angle(Math.atan2(aim.x - c.x, c.z - aim.z) - c.h);
  input.steer = clamp(2 * error * c.v / look / maxYaw(c.v), -0.68, 0.68);
}

export function step(c, input, dt) {
  const p = road(c.s),
    grass = Math.abs(c.lane) > 6.6;
  c.hit = Math.max(0, c.hit - dt);
  c.brake = input.brake || input.slide;
  const acceleration =
    (input.gas && !input.brake ? 10.8 / (1 + c.v * 0.013) : 0) -
    (input.brake ? 16 : 0) -
    (input.slide ? 6 : 0) -
    0.52 -
    0.00063 * c.v * c.v -
    (grass ? c.v * 0.5 : 0) -
    9.8 * p.slope;
  c.v = clamp(c.v + acceleration * dt, 0, 86);
  c.turn += (input.steer - c.turn) * dt * (input.steer ? 7 : 11);
  const grip = (grass ? 0.52 : 1) * (input.brake ? 0.8 : 1);
  c.h += c.turn * maxYaw(c.v) * grip * (input.slide ? 1.65 : 1) * dt;
  c.slip +=
    (c.turn * (input.slide ? 0.46 : grass ? 0.18 : 0.047) - c.slip) *
    dt *
    (input.slide ? 4 : 8);
  c.x += Math.sin(c.h - c.slip) * c.v * dt;
  c.z -= Math.cos(c.h - c.slip) * c.v * dt;
  locate(c);
}
export function collide(cars) {
  for (const a of cars)
    for (const b of cars) {
      if (a.id >= b.id || a.finish || b.finish) continue;
      const dx = a.lane - b.lane,
        dz = gapOnTrack(a.s, b.s);
      if (Math.abs(dx) >= 2.08 || Math.abs(dz) >= 4.65) continue;
      if (2.08 - Math.abs(dx) < 4.65 - Math.abs(dz)) {
        const push = (Math.sign(dx) || 1) * (2.09 - Math.abs(dx)) * 0.5;
        for (const c of [a, b]) {
          const p = road(c.s),
            d = c === a ? push : -push;
          c.x += p.rx * d;
          c.z += p.rz * d;
          locate(c);
        }
      } else {
        const [front, back] = dz > 0 ? [a, b] : [b, a];
        if (back.v - front.v > 2) back.hit = front.hit = 0.2;
        back.v = Math.min(back.v, front.v * 0.97);
        const p = point(back.s + Math.abs(dz) - 4.66, back.lane);
        back.x = p.x;
        back.z = p.z;
        locate(back);
      }
    }
}
