import * as T from 'three';
import { length, point, road, angle, grid } from './drive.js';
let seed = 71;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function texture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function surface(grass) {
  return texture(512, 512, (ctx, w, h) => {
    const image = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
      const x = i % w,
        y = i >> 9;
      const noise =
        (random() - 0.5) * (grass ? 80 : 47) +
        Math.sin(x * 0.17 + Math.sin(y * 0.05)) * 3;
      const rubber = 12 * Math.pow(Math.sin(x * 0.043), 8);
      const base = grass
        ? [111, 133, 67]
        : [79 - rubber, 79 - rubber, 81 - rubber];
      for (let j = 0; j < 3; j++) image.data[i * 4 + j] = base[j] + noise;
      image.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    if (!grass) {
      // Aggregate, tar repairs and longitudinal rubber deposits.
      for (let j = 0; j < 34000; j++) {
        const x = random() * w;
        ctx.fillStyle = random() < 0.63 ? '#17171c38' : '#f6eee328';
        ctx.fillRect(x, random() * h, random() * 1.7, random() * 2.6);
      }
      for (const centre of [0.27, 0.43, 0.57, 0.73]) {
        const wear = ctx.createLinearGradient(0, 0, w, 0);
        wear.addColorStop(centre - 0.09, '#14131d00');
        wear.addColorStop(centre, '#14131d53');
        wear.addColorStop(centre + 0.09, '#14131d00');
        ctx.fillStyle = wear;
        ctx.fillRect(0, 0, w, h);
      }
    }
    if (grass) {
      for (let i = 0; i < 33000; i++) {
        const x = random() * w,
          y = random() * h;
        ctx.strokeStyle = random() < 0.5 ? '#d9cd6f60' : '#153d2490';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + random() * 5 - 2, y - random() * 7);
        ctx.stroke();
      }
    }
  });
}
function gridGeometry(v, colors, uv, cols) {
  const g = new T.BufferGeometry(),
    indices = [];
  for (let i = cols; i < v.length / 3; i++)
    if (i % cols)
      indices.push(i - cols - 1, i - 1, i, i, i - cols, i - cols - 1);
  g.setIndex(indices);
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  if (colors) g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
export async function landscape(scene, desktop) {
  const loader = new T.TextureLoader();
  const ridges = Promise.all(
    ['summits', 'foothills'].map((name) =>
      loader.loadAsync(
        new URL(
          './' + name + (desktop ? '' : '-small') + '.webp',
          import.meta.url,
        ).href,
      ),
    ),
  );
  scene.fog = new T.FogExp2(0xc0d9eb, 0.00089);
  const sky = texture(1024, 512, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    for (const [at, color] of [
      [0, '#194378'],
      [0.35, '#4387c0'],
      [0.49, '#ffe8bb'],
      [0.54, '#859ca7'],
      [1, '#243828'],
    ])
      grad.addColorStop(at, color);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // A tileable cloud field with small-scale backlit edges. Bake to
    // the environment once, so it also reflects in the car's bodywork.
    const field = Float32Array.from({ length: 256 * 256 }, random);
    const sample = (x, y, n) => field[(x % n) + ((y & 255) << 8)];
    const cloud = (x, y, n) => {
      const i = Math.floor(x),
        j = Math.floor(y);
      const u = T.MathUtils.smoothstep(x - i, 0, 1),
        v = T.MathUtils.smoothstep(y - j, 0, 1);
      const mix = T.MathUtils.lerp;
      return mix(
        mix(sample(i, j, n), sample(i + 1, j, n), u),
        mix(sample(i, j + 1, n), sample(i + 1, j + 1, n), u),
        v,
      );
    };
    const pixels = ctx.getImageData(0, 0, w, h);
    for (let y = 98; y < 254; y++)
      for (let x = 0; x < w; x++) {
        let density = 0;
        for (let f = 8; f <= 256; f *= 2)
          density +=
            (cloud((x / w) * f, (y / 500) * f, f) - 0.5) * (8 / f) ** 0.68;
        const bands =
          T.MathUtils.smoothstep(y, 98, 173) *
          (1 - T.MathUtils.smoothstep(y, 224, 254));
        const alpha = T.MathUtils.smoothstep(density, -0.025, 0.43) * bands;
        for (let k = 0; k < 3; k++) {
          const i = (y * w + x) * 4 + k;
          pixels.data[i] = T.MathUtils.lerp(
            pixels.data[i],
            253 - k * 4 - 35 * density,
            alpha * 0.78,
          );
        }
      }
    ctx.putImageData(pixels, 0, 0);
    const glow = ctx.createRadialGradient(65, 198, 1, 65, 198, 62);
    glow.addColorStop(0, '#ffffed');
    glow.addColorStop(0.06, '#ffefc8bf');
    glow.addColorStop(1, '#ffdeb000');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  });
  sky.mapping = T.EquirectangularReflectionMapping;
  scene.background = scene.environment = sky;
  scene.add(new T.HemisphereLight(0xe0efff, 0x918479, 1.39));
  const sun = new T.DirectionalLight(0xffedcc, 2.75);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -22,
    right: 22,
    top: 22,
    bottom: -22,
    near: 1,
    far: 110,
  });
  if (desktop) {
    Object.assign(sun.shadow.camera, {
      left: -44,
      right: 44,
      top: 44,
      bottom: -44,
      far: 145,
    });
    sun.shadow.camera.updateProjectionMatrix();
  }
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.023;
  scene.add(sun, sun.target);
  const mesh = (g, m) => {
    const obj = new T.Mesh(g, m);
    scene.add(obj);
    return obj;
  };
  // Independent world-space ridges give parallax without rendering a
  // high-resolution terrain mesh. Haze is baked into the distant peaks.
  const maps = await ridges;
  maps.forEach((map, i) => {
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = T.RepeatWrapping;
    const radius = i ? 975 : 1700;
    const height = i ? 500 : 1020;
    const ridge = mesh(
      new T.CylinderGeometry(radius, radius, height, 192, 1, true),
      new T.MeshBasicMaterial({
        map,
        side: T.BackSide,
        alphaTest: 0.45,
        fog: false,
      }),
    );
    ridge.position.y = height * (840 / 1024 - 0.5);
    ridge.rotation.y = i ? 1.1 : 0;
  });
  const asphalt = surface(false),
    grass = surface(true);
  const cuts = [
    [612, 786, -1],
    [986, 1095, 1],
    [1760, 1960, 1],
    [2390, 2570, 1],
  ];
  const ledge = (s) =>
    T.MathUtils.smoothstep(s, 1570, 1700) *
    (1 - T.MathUtils.smoothstep(s, 2260, 2400));
  const drop = (s, x) => ledge(s) * Math.max(0, -x - 10) * 1.65;
  // Short, separately culled strips keep the visible triangle count down.
  function strip(a, b, h, k, color, map = null, pattern = null) {
    const mat = new T.MeshLambertMaterial({
      color,
      map,
      side: T.DoubleSide,
      vertexColors: !!pattern,
    });
    for (let start = 0; start < length; start += 256) {
      const v = [],
        uv = [],
        colors = [];
      for (let i = start; i <= Math.min(start + 256, length); i++) {
        v.push(
          ...point(i, a, h - drop(i, a)).toArray(),
          ...point(i, b, k - drop(i, b)).toArray(),
        );
        // Drift the rubbered-in groove towards each apex.
        const turn = angle(road(i + 34).h - road(i - 34).h);
        const wear = map === asphalt ? -0.145 * Math.tanh(turn * 1.5) : 0;
        uv.push(wear, i / 12, wear + Math.abs(a - b) / 12, i / 12);
        if (pattern) {
          const col = new T.Color(pattern(i));
          colors.push(...col.toArray(), ...col.toArray());
        }
      }
      mesh(gridGeometry(v, pattern ? colors : null, uv, 2), mat).receiveShadow =
        true;
    }
  }
  strip(-6.5, 6.5, 0, 0, 0xffffff, asphalt);
  // Store ambient shade in the meadow vertices, including outside the
  // moving shadow camera. No extra shadow maps or per-frame updates.
  const shadeMap = new Float32Array(length * 55);
  function shadeGround(s, x, radius) {
    for (let i = Math.floor(s - radius); i <= s + radius; i++) {
      for (
        let j = Math.max(-27, Math.floor(x - radius));
        j <= Math.min(27, x + radius);
        j++
      ) {
        const k = ((i + length) % length) * 55 + j + 27;
        const falloff = Math.max(
          0,
          1 - ((i - s) ** 2 + (j - x) ** 2) / radius ** 2,
        );
        shadeMap[k] = Math.max(shadeMap[k], falloff * falloff);
      }
    }
  }
  for (const side of [-1, 1]) {
    strip(side * 27, side * 39, -0.5, -8, 0xb6cb98, grass);
    strip(side * 5.84, side * 6.04, 0.013, 0.013, 0xe9e6d9);
    strip(side * 6.06, side * 6.7, 0.015, 0.022, 0xffffff, null, (i) =>
      Math.abs(angle(road(i + 30).h - road(i - 30).h)) < 0.29
        ? 0x555452
        : i % 6 < 3
          ? 0xd83924
          : 0xf2eee3,
    );
    strip(side * 9.15, side * 9.15, 0.28, 0.84, 0xadb5bc);
    strip(side * 9.13, side * 9.13, 0.48, 0.6, 0x5b6468);
    strip(side * 9.1, side * 9.33, 0.84, 0.84, 0xd7dbe1);
  }

  // Blend the road shoulders into one terrain mesh, with clearance
  // beneath the racing surface even at changes of gradient.
  const groves = [];
  const ground = [],
    groundUV = [],
    groundColors = [];
  const columns = 231;
  for (let z = -700; z <= 700; z += 7)
    for (let column = 0; column < columns; column++) {
      const x = column * 7 - 700;
      let station = 0,
        nearest = Infinity,
        level = 0,
        weight = 0;
      for (let i = 0; i < length; i += 10) {
        const p = road(i),
          d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < nearest) {
          nearest = d;
          station = i;
        }
        const w = 1 / (d + 25) ** 3;
        level += w * p.y;
        weight += w;
      }
      const d = Math.sqrt(nearest);
      const relief =
        Math.sin(x * 0.019 + z * 0.008) +
        0.5 * Math.cos(z * 0.041 - x * 0.007) +
        0.19 * Math.sin(x * 0.088 + z * 0.059) +
        0.08 * Math.cos(x * 0.251 - z * 0.139);
      const upland =
        Math.max(0, d - 29) * (0.21 + 0.052 * relief) +
        Math.min(1, d / 80) * Math.max(0, d - 29) ** 0.48 * relief;
      // The lake is cut into the east side of the massif. The shoreline
      // follows the contours rather than a rectangular water mesh.
      const basin = Math.hypot((x - 586) / 239, (z + 42) / 398);
      const outside =
        (x - road(station).x) * road(station).rx +
          (z - road(station).z) * road(station).rz <
        0;
      const cliff = outside ? ledge(station) : 0;
      const cut = Math.max(
        T.MathUtils.smoothstep(1 - basin + 0.14 + relief * 0.045, 0, 0.24) *
          T.MathUtils.smoothstep(d, 32, 89),
        cliff *
          T.MathUtils.smoothstep(d, 9, 65) *
          (1 - T.MathUtils.smoothstep(x, 665, 775)),
      );
      const h = T.MathUtils.lerp(
        level / weight - 3.2 + upland,
        13 + relief * 5,
        cut,
      );
      ground.push(x, h, z);
      const grove =
        Math.sin(x * 0.042 + Math.sin(z * 0.06)) + Math.cos(z * 0.051);
      const farBank = x > 680 && Math.abs(z) < 540;
      const wooded =
        d > 36 &&
        (d < 350 || farBank) &&
        (grove > 0.12 || x < -220 || z < -345 || farBank) &&
        (x < 354 || h > 40) &&
        (z < 300 || grove > 0.86 || farBank) &&
        cut < 0.68;
      if (wooded && random() < (desktop ? 0.87 : 0.44)) groves.push([x, h, z]);
      groundUV.push(x / 19, z / 19);
      const light =
        0.62 + random() * 0.2 + 0.18 * Math.cos(x * 0.07 + z * 0.04);
      const shade = wooded ? 0.42 : 0.94;
      if (x > 360 && h < 34) {
        groundColors.push(0.8, 0.64, 0.5);
        continue;
      }
      const stone = T.MathUtils.smoothstep(h + relief * 24, 95, 160);
      groundColors.push(
        light * shade * (0.85 + 0.65 * stone),
        light * (shade + 0.04),
        light * shade * (0.9 + 2.35 * stone),
      );
    }
  mesh(
    gridGeometry(ground, groundColors, groundUV, columns),
    new T.MeshLambertMaterial({
      map: grass,
      side: T.DoubleSide,
      vertexColors: true,
    }),
  );
  // Mirror the same two skyline layers in wind-ruffled glacial water.
  const lake = mesh(
    new T.PlaneGeometry(565, 914),
    new T.ShaderMaterial({
      uniforms: { summits: { value: maps[0] }, hills: { value: maps[1] } },
      vertexShader: `
      varying vec3 pos;
      void main(){
        pos=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
      fragmentShader: `
      varying vec3 pos;
      uniform sampler2D summits, hills;
      vec2 ridgeUV(vec3 ray,float r,float h,float rotation){
        vec2 d=normalize(ray.xz);
        float b=dot(pos.xz,d);
        vec2 hit=pos.xz+d*(sqrt(b*b+r*r-dot(pos.xz,pos.xz))-b);
        float y=pos.y+distance(hit,pos.xz)*ray.y/length(ray.xz);
        return vec2((atan(hit.x,hit.y)-rotation)/6.2831853,.1796875+y/h);
      }
      void main(){
        vec3 view=normalize(pos-cameraPosition);
        float ripple=sin(pos.x*1.72+sin(pos.z*.72))*sin(pos.z*3.1+pos.x*.4);
        vec3 ray=reflect(view,normalize(vec3(.009*ripple,1.,.017*ripple)));
        vec4 farRidge=texture2D(summits,ridgeUV(ray,1700.,1020.,0.));
        vec4 nearRidge=texture2D(hills,ridgeUV(ray,975.,500.,1.1));
        vec3 sky=mix(vec3(.58,.78,.9),farRidge.rgb,farRidge.a);
        vec3 reflected=mix(sky,nearRidge.rgb,nearRidge.a);
        vec3 water=mix(vec3(.018,.19,.205),reflected,.54*pow(1.-abs(view.y),3.));
        gl_FragColor=vec4(water+ripple*.017,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(655, 30, -42);
  // Paint individual hanging sprays once. Alpha testing keeps depth
  // ordering stable where several branches and trees overlap.
  const fir = texture(512, 1024, (ctx) => {
    ctx.fillStyle = '#49382b';
    ctx.beginPath();
    ctx.moveTo(248, 1024);
    ctx.lineTo(256, 1);
    ctx.lineTo(264, 1024);
    ctx.fill();
    for (let tier = 39; tier >= 0; tier--) {
      for (let j = 0; j < 8; j++) {
        const y = 5 + tier * 22 + random() * 12;
        const span = (3 + tier ** 0.79 * 12) * (0.17 + random() * 0.83);
        const dir = j % 2 ? 1 : -1;
        const drop = span * (0.18 + random() * 0.4) + 10;
        const light = 14 + random() * 13 + (39 - tier) * 0.21;
        ctx.strokeStyle =
          'hsl(' + (140 + random() * 21) + ', 30%, ' + light + '%)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(256, y);
        ctx.lineTo(256 + dir * span, y + drop);
        for (let k = 0; k < span; k += 1.8) {
          const x = 256 + k * dir,
            v = y + (k / span) * drop;
          const size = (6 + random() * 28) * (1 - (k / span) * 0.78);
          ctx.moveTo(x, v);
          ctx.lineTo(x + size * dir * 0.45, v + size * 1.35);
          ctx.moveTo(x, v);
          ctx.lineTo(x + size * dir * 0.68, v - size * random() * 0.58);
        }
        ctx.stroke();
      }
    }
  });
  fir.wrapS = fir.wrapT = T.ClampToEdgeWrapping;
  fir.anisotropy = 1;
  const forest = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map: fir, side: T.DoubleSide, alphaTest: 0.38 }),
    groves.length * 2,
  );
  const tree = new T.Object3D();
  groves.forEach(([x, y, z], i) => {
    const h = 10 + random() * 17;
    tree.position.set(x, y + h * 0.5 - 2, z);
    const tint = new T.Color().setHSL(
      0.19 + random() * 0.15,
      0.25,
      0.57 + random() * 0.34,
    );
    forest.setColorAt(i * 2, tint);
    forest.setColorAt(i * 2 + 1, tint);
    tree.scale.set(h * (0.4 + random() * 0.24), h, 1);
    tree.rotation.y = random() * Math.PI;
    for (let j = 0; j < 2; j++) {
      tree.rotation.y += Math.PI / 2;
      tree.updateMatrix();
      forest.setMatrixAt(i * 2 + j, tree.matrix);
    }
  });
  scene.add(forest);
  const pine = new T.PlaneGeometry(1, 1);
  const granite = new T.IcosahedronGeometry(1, 1);
  const rock = granite.attributes.position;
  for (let i = 0; i < rock.count; i++) {
    const x = rock.getX(i),
      y = rock.getY(i),
      z = rock.getZ(i);
    const r = 1 + 0.21 * Math.sin(17 * x + 5 * y + 8 * z);
    rock.setXYZ(i, r * x, r * y, r * z);
  }
  granite.computeVertexNormals();
  const cube = new T.BoxGeometry();
  const batches = new Map(),
    dummy = new T.Object3D();
  function instance(g, p, w, h, d, c, rot = 0) {
    const key = [Math.floor(p.x / 120), Math.floor(p.z / 120), g.id].join(',');
    if (!batches.has(key)) batches.set(key, { geometry: g, list: [] });
    dummy.position.copy(p);
    dummy.scale.set(w, h, d);
    dummy.rotation.order = 'YXZ';
    dummy.rotation.y = -rot;
    dummy.updateMatrix();
    batches.get(key).list.push([dummy.matrix.clone(), new T.Color(c)]);
  }
  const hamlets = [2645, 2678, 2714, 2840, 2875, 2910, 2950];
  const box = (s, x, y, w, h, d, c) =>
    instance(cube, point(s, x, y), w, h, d, c, road(s).h);
  for (let i = 0; i < length; i += 4) {
    const bend = angle(road(i + 18).h - road(i - 18).h);
    for (const side of [-1, 1]) {
      box(i, 9.3 * side, 0.42, 0.18, 1, 0.2, 0x54606b);
      if (i % 16 === 0) box(i, 9.17 * side, 1, 0.13, 0.35, 0.13, 0xffad31);
      const lakeside = i > 1480 && i < 2420 && side < 0;
      const gallery = i > 2420 && i < 2570;
      const cliff = cuts.some(
        ([from, to, wall]) => side === wall && i > from - 5 && i < to + 5,
      );
      const paddock = i < 205 || i > length - 90;
      const forest = i < 590 || (i > 920 && i < 1320) || i > 3130;
      if (
        !cliff &&
        !lakeside &&
        !gallery &&
        !paddock &&
        !hamlets.some((s) => Math.abs(s - i) < 12) &&
        Math.cos(i * 0.024 + side) + random() > (forest ? -0.5 : 1.36)
      ) {
        const x = side * (13 + random() * 12),
          h = 5 + random() * 16,
          w = h * (0.31 + random() * 0.23);
        const tint = new T.Color().setHSL(
          0.23 + random() * 0.1,
          0.28,
          0.68 + random() * 0.29,
        );
        const centre = point(i + random() * 3, x, h * 0.5 - 0.45);
        shadeGround(i + 1.5, x, 2 + w);
        const spin = random() * Math.PI;
        for (let j = 0; j < 3; j++)
          instance(pine, centre, w, h, 1, tint, spin + (j * Math.PI) / 3);
      }
      if (
        !paddock &&
        !lakeside &&
        !gallery &&
        !hamlets.some((s) => Math.abs(s - i) < 12) &&
        Math.sin(i * 0.032 + side) > 0.4 &&
        random() < 0.52
      ) {
        const x = side * (12 + random() * 10);
        const size = 0.45 + random() * (Math.abs(i - 1800) < 70 ? 0.7 : 2.45);
        shadeGround(i + 1, x, size * 1.6 + 1);
        for (let j = 0; j < 5; j++) {
          const r = size / (1 + j * 0.72);
          instance(
            granite,
            point(i + j * 0.9, x, -0.43),
            r,
            r * (0.45 + random()),
            r * 1.22,
            new T.Color().setHSL(0.095, 0.11, 0.35 + random() * 0.18),
            random() * 6,
          );
        }
      }
      if (i % 12 === 0 && bend * side < -0.32) {
        const offset = side * 9.5;
        box(i, offset, 1.75, 1.35, 1.26, 0.14, 0xffce33);
        for (let j = -3; j <= 3; j++)
          box(
            i - 0.1,
            offset + side * (Math.abs(j) - 1.5) * 0.16,
            1.75 + j * 0.14,
            0.38,
            0.16,
            0.05,
            0x111921,
          );
      }
    }
  }
  const meadow = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    map: grass,
  });
  for (const side of [-1, 1]) {
    for (let start = 0; start < length; start += 192) {
      const positions = [],
        uv = [],
        colors = [];
      for (let i = start; i <= Math.min(length, start + 192); i++) {
        for (let j = 6; j <= 27; j++) {
          const x = Math.max(j, 6.49);
          const shade = shadeMap[(i % length) * 55 + 27 + side * j];
          const sunlit = Math.sin(i * 0.12 + j * 0.23 + Math.sin(i * 0.31));
          const light = (0.94 + sunlit * 0.15) * (1 - 0.84 * shade);
          positions.push(
            ...point(
              i,
              side * x,
              -0.015 - (x - 6.49) * 0.02365 - drop(i, side * x),
            ).toArray(),
          );
          uv.push(x / 8, i / 8);
          colors.push(light * (0.88 + sunlit * 0.1), light, light * 0.82);
        }
      }
      mesh(gridGeometry(positions, colors, uv, 22), meadow).receiveShadow =
        true;
    }
  }
  // Tiny meadow patches close to the verge. Batch by distance so only
  // the nearest sections need drawing; no individual grass objects.
  const grassMat = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    vertexColors: true,
  });
  const patches = [];
  for (let start = 0; start < length; start += 80) {
    const blades = [],
      shades = [];
    for (let j = 0; j < 110; j++) {
      const s = start + random() * Math.min(80, length - start);
      const side = random() < 0.5 ? -1 : 1;
      const offset = 6.95 + random() * (side < 0 && ledge(s) > 0 ? 1.85 : 4.3);
      const bloom = Math.sin(s * 0.14 + side) > 0.45;
      const hue = random() > 0.5 ? 0xffc33e : 0xfff5dc;
      for (let k = 0; k < 17; k++) {
        const p = point(s + random() * 2.4, side * (offset + random()), -0.13);
        const h = random() * 0.39 + 0.15;
        const a = random() * Math.PI,
          x = Math.sin(a) * 0.07,
          z = Math.cos(a) * 0.07;
        blades.push(
          p.x - x,
          p.y,
          p.z - z,
          p.x + x,
          p.y,
          p.z + z,
          p.x + 0.12,
          p.y + h,
          p.z,
        );
        shades.push(0.05, 0.09, 0.012, 0.08, 0.13, 0.025, 0.43, 0.48, 0.09);
        if (bloom && k % 4 === 0) {
          blades.push(
            p.x + 0.07,
            p.y + h,
            p.z,
            p.x + 0.16,
            p.y + h + 0.03,
            p.z,
            p.x + 0.12,
            p.y + h - 0.06,
            p.z + 0.04,
          );
          const color = new T.Color(hue);
          for (let n = 0; n < 3; n++) shades.push(...color.toArray());
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(blades, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(shades, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    patches.push(mesh(geo, grassMat));
  }
  scene.onBeforeRender = (_, __, camera) => {
    for (const patch of patches)
      patch.visible =
        patch.geometry.boundingSphere.center.distanceToSquared(
          camera.position,
        ) <
        210 ** 2;
  };
  // Timber chalets on the lower meadow. Each structure is rigid
  // even where its foundation meets the slope on the return leg.
  const roof = new T.BoxGeometry(1, 1, 1);
  hamlets.forEach((s, index) => {
    const side = index < 3 ? -1 : 1;
    const origin = point(s, side * 19);
    const yaw = road(s).h;
    const part = (x, y, z, w, h, d, color, tilt = 0) => {
      const p = new T.Vector3(x * side, y, z)
        .applyAxisAngle(new T.Vector3(0, 1, 0), -yaw)
        .add(origin);
      dummy.rotation.x = tilt;
      instance(tilt ? roof : cube, p, w, h, d, color, yaw);
      dummy.rotation.x = 0;
    };
    const eaves = index % 2 ? 7.3 : 6.5;
    part(0, 0.35, 0, 10, 5.5, 12, 0xe8dbc4);
    part(0, (eaves + 3) / 2, 0, 10, eaves - 3, 12, 0x714331);
    for (const dir of [-1, 1]) {
      part(
        0,
        eaves + 1.23,
        dir * 3.23,
        12,
        0.43,
        7.37,
        index % 3 ? 0x543a32 : 0x363944,
        dir * 0.41,
      );
      part(0, eaves + 0.48, dir * 1.65, 10, 1.33, 3.35, 0x613c29);
    }
    part(0, eaves + 1.6, 0, 10, 1, 2.4, 0x613c29);
    part(2, eaves + 2, 2, 0.81, 4, 0.78, 0x9c806e);
    for (let z = -4; z <= 4; z += 2)
      for (const y of [1.73, 4.97]) {
        part(-5.04, y, z, 0.12, 1.45, 1.1, 0x1d303b);
        part(-5.14, y, z, 0.08, 1.45, 0.07, 0xddcdbf);
      }
    part(-5.55, 3.64, 0, 1.6, 0.24, 11, 0x462e23);
    part(-6.28, 4.49, 0, 0.13, 0.14, 11, 0x5b3521);
    for (let z = -5.4; z < 5.5; z += 0.37)
      part(-6.28, 4.07, z, 0.12, 0.87, 0.19, 0x734127);
  });
  // Driver references before the main braking zones. Numbered boards
  // face the approach, including when a corner starts over a crest.
  for (const metres of [150, 100, 50]) {
    const signMap = texture(256, 128, (ctx) => {
      ctx.fillStyle = '#fffcf1';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#131b25';
      ctx.font = '900 115px Arial';
      ctx.textAlign = 'center';
      ctx.fillText(metres, 128, 105);
    });
    const boards = new T.InstancedMesh(
      new T.PlaneGeometry(2.35, 1.18),
      new T.MeshBasicMaterial({ map: signMap }),
      7,
    );
    [424, 728, 1026, 1625, 2315, 2570, 3040].forEach((corner, index) => {
      const s = corner - metres;
      const side =
        angle(road(corner + 30).h - road(corner - 30).h) > 0 ? -1 : 1;
      dummy.position.copy(point(s, side * 9.85, 1.82));
      dummy.rotation.y = -road(s).h;
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      boards.setMatrixAt(index, dummy.matrix);
      box(s, side * 9.85, 0.85, 0.1, 1.8, 0.12, 0x535967);
    });
    scene.add(boards);
  }
  // Two-storey timing building with glazed suites and shuttered garages.
  for (let i = -54; i < 102; i += 6) {
    box(i, 17, 3.2, 10, 7, 6.03, 0xaba8a1);
    box(i, 11.89, 2.1, 0.22, 4.2, 5.46, 0x283039);
    box(i, 11.7, 4.4, 0.62, 0.32, 6.1, 0xe6421c);
    box(i, 11.86, 5.57, 0.35, 1.85, 5.79, 0x314d60);
    box(i, 16.3, 6.9, 12.4, 0.43, 6.1, 0xe4e7e4);
    for (let j = 0; j < 3; j++)
      box(i + j * 1.98 - 2, 11.63, 5.57, 0.11, 1.95, 0.095, 0x121e29);
    for (let j = 0; j < 7; j++)
      box(i, 11.72, 0.54 + j * 0.48, 0.06, 0.065, 5.36, 0x646e76);
  }
  // An avalanche gallery with open windows on the valley side.
  for (let i = 2435; i < 2550; i += 5) {
    box(i, 0, 6.6, 20.8, 0.85, 5.9, 0x93908a);
    box(i, 9.8, 3, 0.6, 7, 5.9, 0x888987);
    box(i, -9.8, 3, 0.7, 7, 0.8, 0x78797e);
    box(i, -6, 6.11, 0.24, 0.14, 3, 0xfff9d3);
  }
  for (let i = 10; i < 78; i += 6) {
    box(i, -17, 4.5, 0.27, 10, 0.3, 0x455362);
    box(i, -14.5, 9.43, 8, 0.35, 6.12, 0xaeb8b9);
    box(i, -10.61, 9.2, 0.25, 0.54, 6.12, 0x213342);
  }
  // Spectator terraces along the starting straight.
  for (let i = 10; i < 78; i += 2) {
    for (let row = 0; row < 4; row++) {
      const x = -12 - row * 1.35;
      box(i, x, 0.4 + row * 0.65, 1.45, 1.8 + row * 1.3, 2.12, 0x536374);
      for (let j = 0; j < 3; j++) {
        if (random() < 0.18) continue;
        const y = 1.96 + row * 1.3,
          s = i + j * 0.6;
        box(
          s,
          x,
          y,
          0.36,
          1.19,
          0.39,
          new T.Color().setHSL(random(), 0.6, 0.48),
        );
        box(s, x, y + 0.74, 0.28, 0.31, 0.28, 0xb5876a);
      }
    }
  }
  for (let i = 0; i < 24; i++)
    for (let j = 0; j < 3; j++)
      box(
        j * 0.47,
        i * 0.5 - 5.75,
        0.026,
        0.5,
        0.018,
        0.48,
        (i + j) % 2 ? 0xffffff : 0x171820,
      );
  for (const side of [-1, 1]) box(0, side * 9, 3, 0.44, 6, 0.5, 0x192331);
  box(0, 0, 5.6, 18.5, 1.55, 0.55, 0x172333);
  const banner = texture(2048, 160, (ctx) => {
    ctx.fillStyle = '#182331';
    ctx.fillRect(0, 0, 2048, 160);
    ctx.fillStyle = '#d2ff43';
    ctx.font = 'italic 900 106px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('///    APEX   ALPINE     •     ENDURANCE    ///', 1024, 118);
  });
  const sign = mesh(
    new T.PlaneGeometry(18, 1.5),
    new T.MeshBasicMaterial({ map: banner }),
  );
  sign.position.copy(point(0, 0, 5.6));
  sign.position.z += 0.29;
  sign.rotation.y = -road(0).h;
  const stone = texture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#bdbbb5';
    ctx.fillRect(0, 0, w, h);
    for (let size = 64; size >= 1; size /= 2) {
      for (let j = 0; j < (w * h) / (size * size); j++) {
        const x = random() * w,
          y = random() * h;
        ctx.fillStyle = random() < 0.5 ? '#fff7dd47' : '#1f273449';
        ctx.beginPath();
        ctx.ellipse(x, y, size, size * 0.42, -0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
  // Road cuts use a continuous folded face, with sediment bands,
  // ledges and an irregular grass-covered lip above the weathered stone.
  const rockMat = new T.MeshLambertMaterial({
    side: T.DoubleSide,
    map: stone,
    vertexColors: true,
    flatShading: true,
  });
  const steps = desktop ? 28 : 14;
  for (const [from, to, side] of cuts) {
    const positions = [],
      colors = [],
      uv = [];
    for (let i = from; i <= to; i++) {
      const ramp = Math.sin((Math.PI * (i - from)) / (to - from)) ** 0.63;
      const height =
        ramp *
        (14 + Math.sin(i * 0.082) * 3 + Math.cos(i * 0.29) * 1.6 + random());
      for (let j = 0; j <= steps; j++) {
        const f = j / steps;
        const y =
          -0.9 +
          (height + 1.5) * Math.min(1, f * 1.2) -
          Math.max(0, f - 0.86) * height * 8;
        const band = y * 0.72 - i * 0.16 + Math.sin(i * 0.083);
        const seam = Math.sin(band) * 0.33 + Math.cos(band * 2.7) * 0.14;
        const fold =
          Math.sin(i * 0.26 + y * 0.08) +
          0.6 * Math.cos(i * 0.085) +
          0.23 * Math.sin(i * 0.86 - y * 0.09);
        const x =
          12.4 +
          f * 3.1 +
          Math.max(0, f - 0.74) * 32 +
          fold +
          seam +
          random() * 0.7;
        positions.push(...point(i, x * side, y).toArray());
        uv.push(i / 16 + seam * 0.045, band / 9);
        const tone = 0.31 + 0.23 * random() + seam * 0.22 + fold * 0.045;
        if (f > 0.82) colors.push(tone * 0.55, tone * 0.79, tone * 0.27);
        else colors.push(tone * 1.03, tone, tone * 0.94);
      }
    }
    const wall = mesh(gridGeometry(positions, colors, uv, steps + 1), rockMat);
    wall.castShadow = wall.receiveShadow = true;
  }
  // Painted grid boxes follow the same stagger and camber as the cars.
  const paint = [];
  for (const { s, lane } of grid(6)) {
    for (const [left, right, front, back] of [
      [-1.42, 1.42, 2.77, 2.63],
      [-1.42, -1.29, 2.64, 1.35],
      [1.29, 1.42, 2.64, 1.35],
    ]) {
      for (const [x, z] of [
        [left, front],
        [right, front],
        [left, back],
        [right, front],
        [right, back],
        [left, back],
      ]) {
        paint.push(...point(s + z, lane + x, 0.017).toArray());
      }
    }
  }
  const lines = new T.BufferGeometry();
  lines.setAttribute('position', new T.Float32BufferAttribute(paint, 3));
  lines.computeVertexNormals();
  mesh(
    lines,
    new T.MeshLambertMaterial({ side: T.DoubleSide, color: 0xe9e7da }),
  ).receiveShadow = true;
  for (const { geometry, list } of batches.values()) {
    const group = new T.InstancedMesh(
      geometry,
      new T.MeshLambertMaterial({
        side: T.DoubleSide,
        map: geometry === pine ? fir : geometry === granite ? stone : null,
        alphaTest: geometry === pine ? 0.42 : 0,
      }),
      list.length,
    );
    list.forEach(([matrix, col], i) => {
      group.setMatrixAt(i, matrix);
      group.setColorAt(i, col);
    });
    group.castShadow = true;
    group.computeBoundingSphere();
    scene.add(group);
  }
  return sun;
}
