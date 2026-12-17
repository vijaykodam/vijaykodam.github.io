import * as T from 'three';
import { mergeGeometries } from 'utils';

// Each station runs from the left sill over the body to the right sill.
function loft(rows, uv) {
  const vertices = [],
    indices = [],
    tex = [];
  const n = rows[0].length;
  rows.forEach((row, i) =>
    row.forEach(([x, y, z], j) => {
      vertices.push(x, y, z);
      if (uv) tex.push(...uv(x, y, z, j));
      const k = i * n + j;
      if (i && j) indices.push(k - n - 1, k - 1, k, k - n - 1, k, k - n);
    }),
  );
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function graphic(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function livery(accent, number) {
  return graphic(1024, 1024, (ctx) => {
    ctx.fillStyle = '#f5f4ed';
    ctx.fillRect(0, 0, 1024, 1024);
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(512, 0);
      ctx.scale(side, 1);
      // A pair of swept stripes joins the wheel pods to the tail.
      for (const [offset, color] of [
        [0, '#081d39'],
        [75, '#ffb21d'],
        [87, '#fbf7ed'],
        [94, accent],
      ]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(185 + offset, 0);
        ctx.bezierCurveTo(
          195 + offset,
          340,
          418 + offset,
          575,
          190 + offset,
          1024,
        );
        ctx.lineTo(530, 1024);
        ctx.lineTo(530, 0);
        ctx.fill();
      }
      ctx.fillStyle = '#091d36';
      ctx.fillRect(474, 0, 38, 1024);
      ctx.restore();
    }
    ctx.fillStyle = '#081d39';
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(512, 130);
    ctx.rotate(Math.PI);
    ctx.font = 'italic 900 132px Arial';
    ctx.fillText(number, 0, 25);
    ctx.font = 'bold 29px Arial';
    ctx.fillText('A P E X', 0, 62);
    ctx.restore();
  });
}

export function gt(color, id) {
  const root = new T.Group(),
    parts = new Map(),
    wheels = [];
  const number = ['17', '24', '61', '08', '32', '95'][id];
  const accent =
    id === 2 ? '#cf1334' : '#' + color.toString(16).padStart(6, '0');
  const finish = (color, roughness = 0.3, metalness = 0.32) =>
    new T.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      side: T.DoubleSide,
    });
  const navy = finish(0x071932),
    ivory = finish(0xf8f7ef);
  const paint = finish(accent),
    black = finish(0x0b0e13, 0.76, 0.08);
  const alloy = finish(0xd0d5d9, 0.24, 0.78),
    gold = finish(0xbf8636, 0.27, 0.65);
  const glass = finish(0x091b29, 0.1, 0.64);
  const lights = new T.MeshBasicMaterial({ color: 0xc60015 });
  const bulbs = new T.MeshBasicMaterial({ color: 0xfff3cf });
  function attach(g, mat) {
    const m = new T.Mesh(g, mat);
    m.castShadow = true;
    root.add(m);
    return m;
  }
  function add(mat, geo) {
    geo.deleteAttribute('uv');
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat).push(geo.index ? geo.toNonIndexed() : geo);
  }
  function box(mat, x, y, z, w, h, d, rot = 0) {
    add(mat, new T.BoxGeometry(w, h, d).rotateX(rot).translate(x, y, z));
  }
  function lamp(mat, x, y, z, r, d) {
    add(
      mat,
      new T.CylinderGeometry(r, r, d, 24)
        .rotateX(Math.PI / 2)
        .translate(x, y, z),
    );
  }

  // Closed wheel pods with a lower centre channel and cut-away arches.
  // Stations specify longitudinal position, width, centre and fender height.
  const stations = [
    [-2.39, 0.82, 0.22, 0.28],
    [-2.31, 0.96, 0.28, 0.42],
    [-2.08, 1.02, 0.34, 0.58],
    [-1.85, 1.055, 0.39, 0.73],
    [-1.46, 1.065, 0.44, 0.818],
    [-1.12, 1.05, 0.48, 0.76],
    [-0.82, 1.02, 0.51, 0.63],
    [-0.35, 1.015, 0.54, 0.595],
    [0.28, 1.015, 0.56, 0.61],
    [0.76, 1.025, 0.61, 0.68],
    [1.14, 1.06, 0.65, 0.79],
    [1.44, 1.065, 0.66, 0.82],
    [1.84, 1.06, 0.68, 0.77],
    [2.12, 1.04, 0.7, 0.74],
    [2.37, 1.01, 0.71, 0.735],
  ];
  const rows = [];
  for (let i = 0; i <= 160; i++) {
    const z = -2.39 + (4.76 * i) / 160;
    const k = stations.findIndex((r) => r[0] >= z - 1e-6);
    const a = stations[Math.max(0, k - 1)],
      b = stations[k];
    const [, w, h, f] = a.map((v, j) =>
      T.MathUtils.lerp(v, b[j], (z - a[0]) / (b[0] - a[0] || 1)),
    );
    const dz = Math.min(Math.abs(z + 1.46), Math.abs(z - 1.44));
    const sill = dz < 0.4 ? 0.35 + Math.sqrt(0.16 - dz * dz) : 0.13;
    const side = [
      [0, h],
      [0.43, h + 0.01],
      [0.59, h + (f - h) * 0.45],
      [0.72, f - 0.016],
      [0.86, f],
      [0.963, f - 0.017],
      [0.997, f - 0.058],
      [1, sill + (f - 0.058 - sill) * 0.89],
      [1, sill],
    ];
    rows.push([
      ...side
        .slice(1)
        .reverse()
        .map(([x, y]) => [-x * w, y, z]),
      ...side.map(([x, y]) => [x * w, y, z]),
    ]);
  }
  const body = finish(0xffffff, 0.215, 0.28);
  body.map = livery(accent, number);
  const bands = [0, 137, 187, 227, 269, 303, 327, 353, 510];
  attach(
    loft(rows, (x, y, z, j) => [
      0.5 + (Math.sign(x) * bands[Math.abs(j - 8)]) / 1024,
      1 - (z + 2.39) / 4.76,
    ]),
    body,
  );
  box(black, 0, 0.117, 0, 1.99, 0.062, 4.76);
  box(navy, 0, 0.18, -2.38, 1.65, 0.105, 0.04);
  box(black, 0, 0.129, -2.385, 1.85, 0.042, 0.085);
  box(black, 0, 0.205, -2.406, 0.88, 0.076, 0.02);
  // Teardrop windscreen and the narrowing engine fairing behind it.
  function dome(mat, profiles) {
    add(
      mat,
      loft(
        profiles.map(([z, w, base, top]) =>
          Array.from({ length: 25 }, (_, j) => {
            const t = Math.PI * (j / 24 - 0.5);
            return [
              w * Math.sin(t),
              base + (top - base) * Math.cos(t) ** 0.68,
              z,
            ];
          }),
        ),
      ),
    );
  }
  dome(glass, [
    [-1.32, 0.37, 0.407, 0.44],
    [-1.14, 0.49, 0.45, 0.56],
    [-0.87, 0.56, 0.47, 0.77],
    [-0.55, 0.587, 0.49, 0.982],
    [-0.29, 0.59, 0.51, 1.064],
    [0.12, 0.58, 0.52, 1.078],
    [0.36, 0.56, 0.54, 1.037],
    [0.62, 0.49, 0.56, 0.91],
  ]);
  dome(ivory, [
    [-0.38, 0.405, 0.91, 1.045],
    [-0.21, 0.445, 0.936, 1.093],
    [0.12, 0.45, 0.938, 1.1],
    [0.31, 0.49, 0.93, 1.073],
    [0.43, 0.56, 0.52, 1.045],
    [0.74, 0.53, 0.55, 0.966],
    [1.22, 0.46, 0.61, 0.84],
    [1.74, 0.36, 0.65, 0.74],
    [2, 0.29, 0.67, 0.68],
  ]);
  box(navy, 0, 1.086, 0.022, 0.21, 0.036, 0.49);
  for (let j = 0; j < 8; j++)
    box(
      black,
      0,
      0.986 - j * 0.033,
      0.74 + j * 0.136,
      0.62 - j * 0.018,
      0.026,
      0.072,
      0.235,
    );
  // Tail fascia, rear aerofoil, tunnels and diffuser.
  box(navy, 0, 0.51, 2.351, 2.02, 0.406, 0.06);
  box(black, 0, 0.45, 2.384, 1.97, 0.28, 0.025);
  box(paint, 0, 0.642, 2.399, 2.012, 0.022, 0.012);
  box(ivory, 0, 0.69, 2.383, 2.02, 0.074, 0.025);
  box(black, 0, 0.246, 2.232, 1.92, 0.1, 0.4, -0.23);
  for (let j = -4; j <= 4; j++)
    box(black, j * 0.205, 0.202, 2.263, 0.016, 0.202, 0.355);
  box(navy, 0, 0.971, 2.194, 2.04, 0.047, 0.36, -0.12);
  box(paint, 0, 1.004, 2.361, 2.04, 0.045, 0.026);
  const wingMark = graphic(1024, 128, (c) => {
    c.fillStyle = '#081a35';
    c.fillRect(0, 0, 1024, 128);
    c.fillStyle = '#fffef6';
    c.textAlign = 'center';
    c.font = 'italic 900 106px Arial';
    c.fillText('A P E X   A L P I N E', 512, 102, 665);
    for (const x of [18, 866]) {
      c.fillStyle = accent;
      c.fillRect(x, 15, 140, 96);
      c.fillStyle = 'white';
      c.font = 'italic 900 89px Arial';
      c.fillText(number, x + 65, 95);
    }
  });
  const foil = attach(
    new T.PlaneGeometry(1.95, 0.292),
    new T.MeshBasicMaterial({ map: wingMark }),
  );
  foil.rotation.x = -Math.PI / 2 - 0.12;
  foil.position.set(0, 1.001, 2.19);
  for (let i = 0; i < 5; i++)
    box(navy, 0, 0.365 + i * 0.039, 2.401, 0.41, 0.014, 0.013);
  box(lights, 0, 0.605, 2.389, 0.128, 0.045, 0.02);
  const sideMark = graphic(512, 192, (c) => {
    c.fillStyle = '#f9f8f0';
    c.fillRect(0, 0, 512, 192);
    c.fillStyle = '#081a35';
    c.font = 'italic 900 161px Arial';
    c.fillText(number, 7, 153);
    c.fillRect(202, 0, 310, 192);
    c.fillStyle = 'white';
    c.font = 'italic 900 87px Arial';
    c.fillText('APEX', 227, 103);
    c.fillStyle = '#ffc141';
    c.font = 'bold 30px Arial';
    c.fillText('M O T O R S P O R T', 224, 149, 265);
  });
  const panel = new T.MeshBasicMaterial({ map: sideMark });
  for (const s of [-1, 1]) {
    const badge = attach(new T.PlaneGeometry(1.05, 0.365), panel);
    badge.rotation.y = (s * Math.PI) / 2;
    badge.position.set(s * 1.019, 0.328, -0.218);
    box(navy, s * 1.009, 0.122, 0, 0.067, 0.064, 2.06);
    box(black, s * 1.026, 0.343, 0.691, 0.024, 0.319, 0.585);
    for (let i = 0; i < 5; i++)
      box(navy, s * 1.043, 0.338, 0.49 + i * 0.093, 0.02, 0.29, 0.025, -0.18);
    box(navy, s * 0.94, 0.759, 2.207, 0.035, 0.43, 0.315);
    box(paint, s * 1.019, 0.945, 2.184, 0.028, 0.25, 0.447, -0.12);
    box(black, s * 0.81, 0.54, 2.396, 0.38, 0.17, 0.025);
    for (const x of [0.704, 0.865]) {
      lamp(alloy, s * x, 0.545, 2.416, 0.075, 0.016);
      lamp(lights, s * x, 0.545, 2.432, 0.064, 0.023);
    }
    lamp(alloy, s * 0.34, 0.441, 2.397, 0.065, 0.09);
    lamp(black, s * 0.34, 0.441, 2.405, 0.052, 0.082);
    for (let j = 0; j < 5; j++)
      box(
        black,
        s * 0.819,
        0.808 - j * 0.011,
        -1.34 + j * 0.052,
        0.27,
        0.013,
        0.024,
        0.21,
      );
    box(glass, s * 0.797, 0.523, -2.171, 0.322, 0.036, 0.36, -0.61);
    for (const x of [0.735, 0.865])
      lamp(bulbs, s * x, 0.478, -2.287, 0.055, 0.048);
    box(black, s * 0.788, 0.714, -0.61, 0.043, 0.246, 0.043);
    add(
      paint,
      new T.SphereGeometry(1, 16, 10)
        .scale(0.126, 0.059, 0.128)
        .translate(s * 0.8, 0.835, -0.63),
    );
    box(glass, s * 0.8, 0.834, -0.525, 0.144, 0.069, 0.016);
    for (const z of [-1.46, 1.44]) {
      const wheel = (mat, r, w, x) =>
        add(
          mat,
          new T.CylinderGeometry(r, r, w, 40)
            .rotateZ(Math.PI / 2)
            .translate(s * x, 0.36, z),
        );
      wheel(black, 0.362, 0.28, 0.93);
      wheel(alloy, 0.245, 0.016, 1.072);
      wheel(black, 0.224, 0.017, 1.075);
      wheel(gold, 0.087, 0.025, 1.083);
      wheel(alloy, 0.046, 0.032, 1.089);
      const spokes = [];
      for (let j = 0; j < 10; j++)
        spokes.push(
          new T.BoxGeometry(0.014, 0.019, 0.448).rotateX((j * Math.PI) / 10),
        );
      const rim = attach(mergeGeometries(spokes), gold);
      rim.position.set(s * 1.09, 0.36, z);
      wheels.push(rim);
    }
  }
  for (const [mat, geos] of parts) attach(mergeGeometries(geos), mat);
  const shade = new T.Mesh(
    new T.PlaneGeometry(2.1, 4.67),
    new T.MeshBasicMaterial({
      color: 0x050914,
      transparent: true,
      opacity: 0.65,
    }),
  );
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.045;
  root.add(shade);
  Object.assign(root.userData, { lights, wheels });
  return root;
}
