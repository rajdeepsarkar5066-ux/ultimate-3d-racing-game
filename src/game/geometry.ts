import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Builds a smooth, naturally layered domain-warped fBM-sculpted mountain range ridge
 * with proper UVs, sharp eroded arêtes, valley AO, and vegetation-to-rock elevation blending.
 */
export function createOrganicMountainRange(
  radius: number,
  arcStart: number,
  arcEnd: number,
  segments = 112,
  rings = 20,
  heightScale = 64,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const colorValley = new THREE.Color(0x3a373d);
  const colorFoothill = new THREE.Color(0x525742);
  const colorRock = new THREE.Color(0x7e6b62);
  const colorPeak = new THREE.Color(0xbe957c);
  const tmpColor = new THREE.Color();

  // Deterministic pseudo-random ridge helper (no horizontal stripes)
  const hash2 = (x: number, y: number) => {
    const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return h - Math.floor(h);
  };
  const vNoise = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
  const fbmRidge = (x: number, y: number) => {
    let val = 0;
    let amp = 0.54;
    let freq = 1.0;
    for (let i = 0; i < 4; i++) {
      const n = vNoise(x * freq + i * 7.3, y * freq - i * 4.1);
      const r = 1.0 - Math.abs(n * 2.0 - 1.0); // ridged multifractal peak creases
      val += r * r * amp;
      freq *= 2.08;
      amp *= 0.48;
    }
    return val;
  };

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings; // 0 = front skirt, 1 = back ridge fading down
    const dist = radius + (rt - 0.35) * 112;
    const ridgeProfile = Math.pow(Math.sin(rt * Math.PI), 0.85);

    for (let s = 0; s <= segments; s++) {
      const st = s / segments;
      const angle = THREE.MathUtils.lerp(arcStart, arcEnd, st);

      const warpX = vNoise(st * 5.0 + 1.2, rt * 3.0 + 0.5) * 0.85;
      const warpY = vNoise(st * 4.2 + 7.1, rt * 3.6 + 2.8) * 0.75;
      const ridge = fbmRidge(st * 6.4 + warpX + radius * 0.017, rt * 2.6 + warpY);
      const macro = 0.45 + 0.55 * vNoise(st * 3.1 + radius * 0.011, rt * 1.4);

      const taper = Math.sin(st * Math.PI);
      const y = -10 + ridge * macro * ridgeProfile * taper * heightScale * 1.28;
      const x = Math.cos(angle) * dist + 78;
      const z = Math.sin(angle) * (dist * 0.74) - 96;
      positions.push(x, y, z);
      uvs.push(st * 5.5, rt * 2.5);

      // Elevation & AO vertex tinting (valley shadow -> vegetated foothill -> craggy rock -> sunlit ridge)
      const hNorm = THREE.MathUtils.clamp((y + 6) / (heightScale * 0.92), 0, 1);
      const ao = THREE.MathUtils.clamp(0.68 + ridge * 0.42, 0.55, 1.08);
      if (hNorm < 0.25) {
        tmpColor.copy(colorValley).lerp(colorFoothill, hNorm / 0.25);
      } else if (hNorm < 0.58) {
        tmpColor.copy(colorFoothill).lerp(colorRock, (hNorm - 0.25) / 0.33);
      } else {
        tmpColor.copy(colorRock).lerp(colorPeak, (hNorm - 0.58) / 0.42);
      }
      tmpColor.multiplyScalar(ao);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * (segments + 1) + s;
      const b = a + 1;
      const c = (r + 1) * (segments + 1) + s;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic natural weathered coastal boulder with smooth organic normals.
 */
export function createSmoothBoulderGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.15, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const n =
      Math.sin(x * 2.1 + y * 1.6) * 0.16 +
      Math.cos(z * 2.4 - x * 1.5) * 0.13 +
      Math.sin(y * 3.8 + z * 2.9) * 0.06;
    const scale = 1.0 + n;
    x *= scale * 1.18;
    y *= scale * 0.72; // natural wider coastal rock seating
    z *= scale * 1.06;
    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic tapered pine trunk with subtle flared roots and organic primary woody branches.
 */
export function createPineTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const profile = [
    new THREE.Vector2(0.5, 0),
    new THREE.Vector2(0.35, 0.6),
    new THREE.Vector2(0.25, 2.3),
    new THREE.Vector2(0.18, 4.9),
    new THREE.Vector2(0.12, 7.2),
    new THREE.Vector2(0.05, 9.2),
  ];
  const trunk = new THREE.LatheGeometry(profile, 10);
  parts.push(trunk.index ? trunk.toNonIndexed() : trunk);
  trunk.dispose();

  // 6 organic woody lower/mid branches emerging visibly beneath the foliage boughs
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.25;
    const by = 2.6 + (i % 3) * 1.15;
    const reach = 1.65 - (by - 2.6) * 0.24;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, by, 0),
      new THREE.Vector3(Math.cos(a) * reach * 0.55, by + 0.14, Math.sin(a) * reach * 0.55),
      new THREE.Vector3(Math.cos(a) * reach, by - 0.18, Math.sin(a) * reach),
    ]);
    const branch = new THREE.TubeGeometry(curve, 6, 0.068, 5, false);
    parts.push(branch.index ? branch.toNonIndexed() : branch);
    branch.dispose();
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Failed to merge pine trunk geometry');
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a lush, organic, multi-tiered conifer canopy composed of 34 curved radiating
 * drooping branch cards + interior cross-fill planes for rich volume from every viewing angle.
 */
export function createPineFoliageGeometry(): THREE.BufferGeometry {
  const branchParts: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 2.55, scale: 3.15, count: 7, droop: 0.86 },
    { y: 3.85, scale: 2.75, count: 7, droop: 0.76 },
    { y: 5.1, scale: 2.35, count: 6, droop: 0.66 },
    { y: 6.3, scale: 1.92, count: 5, droop: 0.54 },
    { y: 7.4, scale: 1.48, count: 4, droop: 0.42 },
    { y: 8.35, scale: 1.05, count: 3, droop: 0.28 },
  ];

  let angleSeed = 0;
  for (const tier of tiers) {
    for (let i = 0; i < tier.count; i++) {
      const jitter = (((angleSeed * 17) % 10) - 5) * 0.04;
      const ang = (i / tier.count) * Math.PI * 2 + angleSeed * 0.47 + jitter;
      angleSeed += 1;

      const sizeMult = 0.92 + ((angleSeed * 13) % 7) * 0.04;
      const plane = new THREE.PlaneGeometry(tier.scale * sizeMult, tier.scale * 1.18 * sizeMult, 2, 3);
      const pos = plane.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const px = pos.getX(v);
        const py = pos.getY(v) + tier.scale * 0.54;
        const t = THREE.MathUtils.clamp(py / (tier.scale * 1.18), 0, 1);
        const droopZ = -t * t * tier.scale * 0.36;
        const cupZ = Math.abs(px) * 0.16;
        pos.setXYZ(v, px, py, droopZ + cupZ);
      }

      plane.rotateX(tier.droop + ((angleSeed % 3) - 1) * 0.09);
      plane.rotateY(ang);
      plane.translate(Math.sin(ang) * 0.16, tier.y + ((angleSeed % 5) - 2) * 0.12, Math.cos(ang) * 0.16);
      plane.computeVertexNormals();
      branchParts.push(plane);
    }
  }

  // Crossed top crown + mid-trunk interior volume sprays (eliminates thin edge-on silhouettes)
  for (let i = 0; i < 2; i++) {
    const top = new THREE.PlaneGeometry(1.65, 2.5, 1, 2);
    top.translate(0, 8.75, 0);
    top.rotateY((i * Math.PI) / 2 + 0.35);
    top.computeVertexNormals();
    branchParts.push(top);

    const core = new THREE.PlaneGeometry(2.6, 5.2, 1, 2);
    core.translate(0, 5.4, 0);
    core.rotateY((i * Math.PI) / 2 + 0.78);
    core.computeVertexNormals();
    branchParts.push(core);
  }

  const merged = mergeGeometries(branchParts, false);
  for (const g of branchParts) g.dispose();
  if (!merged) {
    throw new Error('Failed to merge pine foliage geometry');
  }
  return merged;
}

/**
 * Builds a sleek arching curved coastal swan-neck streetlamp pole.
 */
export function createCurvedLampPoleGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 4.8, 0),
    new THREE.Vector3(0, 6.8, 0),
    new THREE.Vector3(-0.35, 7.65, 0),
    new THREE.Vector3(-1.15, 7.85, 0),
    new THREE.Vector3(-1.65, 7.72, 0),
  ]);
  return new THREE.TubeGeometry(curve, 18, 0.095, 8, false);
}

/**
 * Custom GLSL atmospheric sunset/day/night sky dome with smooth color scattering,
 * radiant sun corona, and animated volumetric fBM clouds lit from behind by the sun.
 */
export function createAtmosphericSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uZenithColor: { value: new THREE.Color('#192f63') },
      uMidColor: { value: new THREE.Color('#c25d52') },
      uHorizonColor: { value: new THREE.Color('#f7b16a') },
      uSunColor: { value: new THREE.Color('#ffe2a8') },
      uCloudColor: { value: new THREE.Color('#ffcca0') },
      uCloudShadowColor: { value: new THREE.Color('#5a3d58') },
      uSunDir: { value: new THREE.Vector3(-0.42, 0.16, -0.89).normalize() },
      uCloudOpacity: { value: 0.72 },
      uStarStrength: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform float uTime;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uCloudColor;
      uniform vec3 uCloudShadowColor;
      uniform vec3 uSunDir;
      uniform float uCloudOpacity;
      uniform float uStarStrength;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.03 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, -0.2, 1.0);

        // Smooth Rayleigh atmospheric gradient with subtle rose-violet twilight transition
        float tMid = smoothstep(-0.03, 0.22, elev);
        float tTop = smoothstep(0.16, 0.8, elev);
        vec3 col = mix(uHorizonColor, uMidColor, tMid);
        col = mix(col, uZenithColor, tTop);

        // Soft luminous horizon haze band blending seamlessly into distant terrain fog
        float horizonBand = exp(-abs(dir.y) * 10.5);
        col = mix(col, uHorizonColor * 1.06, horizonBand * 0.52);

        // Mie scattering solar glow + soft realistic sun disc corona
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float mieWide = pow(sunDot, 4.5) * 0.36;
        float mieTight = pow(sunDot, 38.0) * 0.58;
        float sunDisc = smoothstep(0.9968, 0.9993, sunDot);
        col += uSunColor * (mieWide + mieTight) + uSunColor * sunDisc * 1.65;

        // Subtle crisp starfield at midnight
        if (uStarStrength > 0.01 && dir.y > 0.04) {
          vec2 starUv = dir.xz / (dir.y + 0.15) * 48.0;
          vec2 cell = floor(starUv);
          float h = hash(cell);
          if (h > 0.985) {
            vec2 f = fract(starUv) - 0.5;
            float star = smoothstep(0.24, 0.02, length(f));
            col += vec3(0.9, 0.95, 1.0) * star * uStarStrength * smoothstep(0.04, 0.28, dir.y);
          }
        }

        // Animated volumetric multi-layer clouds with soft backlit silver lining
        if (dir.y > 0.012 && uCloudOpacity > 0.01) {
          vec2 cloudUv = dir.xz / (dir.y + 0.2) * 1.32;
          cloudUv.x += uTime * 0.01;
          cloudUv.y += uTime * 0.004;

          float baseNoise = fbm(cloudUv * 1.42);
          float detailNoise = fbm(cloudUv * 3.05 - vec2(uTime * 0.006, 0.0));
          float density = smoothstep(0.45, 0.82, baseNoise * 0.78 + detailNoise * 0.25);

          vec2 sunStep = normalize(uSunDir.xz + vec2(0.0001)) * 0.2;
          float litNoise = fbm((cloudUv + sunStep) * 1.42);
          float sunLit = clamp((baseNoise - litNoise) * 3.0 + 0.52 + pow(sunDot, 3.5) * 0.62, 0.0, 1.0);

          vec3 cloudCol = mix(uCloudShadowColor, uCloudColor, sunLit);
          float silverRim = smoothstep(0.32, 0.68, density) * (1.0 - density) * pow(sunDot, 6.0) * 1.1;
          cloudCol += uSunColor * silverRim;
          float fade = smoothstep(0.012, 0.2, dir.y) * smoothstep(0.98, 0.34, dir.y);
          col = mix(col, cloudCol, density * fade * uCloudOpacity);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Builds a sculptural forked Mediterranean stone/umbrella pine trunk
 * with organic leaning curve and 6 spreading crooked upper limbs.
 */
export function createUmbrellaPineTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.14, 2.2, -0.08),
    new THREE.Vector3(0.28, 4.6, 0.06),
    new THREE.Vector3(0.18, 6.7, 0.02),
  ]);
  parts.push(new THREE.TubeGeometry(mainCurve, 12, 0.3, 8, false));

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.32;
    const hBase = 4.9 + (i % 2) * 0.6;
    const reach = 2.0 + (i % 3) * 0.35;
    const limb = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.22, hBase, 0.04),
      new THREE.Vector3(Math.cos(a) * reach * 0.58, hBase + 1.1, Math.sin(a) * reach * 0.58),
      new THREE.Vector3(Math.cos(a) * reach, hBase + 2.05, Math.sin(a) * reach),
    ]);
    parts.push(new THREE.TubeGeometry(limb, 7, 0.125, 6, false));
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Failed to merge umbrella pine trunk');
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds a broad, volumetric Mediterranean umbrella pine crown using 28 arched
 * cluster cards + side skirt fill cards so silhouettes look lush from road level.
 */
export function createUmbrellaPineFoliageGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const rings = [
    { y: 6.65, radius: 2.55, size: 3.35, count: 9, tilt: 0.96 },
    { y: 7.38, radius: 1.72, size: 3.1, count: 8, tilt: 1.2 },
    { y: 7.98, radius: 0.72, size: 2.65, count: 5, tilt: 1.4 },
  ];

  let idx = 0;
  for (const r of rings) {
    for (let i = 0; i < r.count; i++) {
      const a = (i / r.count) * Math.PI * 2 + idx * 0.37;
      idx += 1;
      const p = new THREE.PlaneGeometry(r.size, r.size * 0.94, 2, 2);
      const pos = p.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        const px = pos.getX(v);
        const py = pos.getY(v);
        const dome = -(px * px + py * py) * 0.1;
        pos.setZ(v, dome);
      }
      p.rotateX(r.tilt + ((idx % 3) - 1) * 0.1);
      p.rotateY(a);
      p.translate(Math.cos(a) * r.radius + 0.16, r.y + ((idx % 4) - 1.5) * 0.12, Math.sin(a) * r.radius);
      p.computeVertexNormals();
      parts.push(p);
    }
  }

  // Subtle vertical side-rim cluster cards for thick natural crown profile at low viewing angles
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    const s = new THREE.PlaneGeometry(3.2, 1.9, 2, 1);
    const pos = s.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      pos.setZ(v, -Math.abs(pos.getX(v)) * 0.18);
    }
    s.rotateY(a + Math.PI / 2);
    s.rotateX(-0.22);
    s.translate(Math.cos(a) * 2.15 + 0.16, 7.05, Math.sin(a) * 2.15);
    s.computeVertexNormals();
    parts.push(s);
  }

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Failed to merge umbrella pine canopy');
  return merged;
}

/**
 * Dense organic coastal shrub cluster composed of 6 intersecting curved alpha-cutout domes.
 */
export function createBushClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI + 0.2;
    const w = 1.95 + (i % 2) * 0.45;
    const h = 1.35 + (i % 3) * 0.22;
    const p = new THREE.PlaneGeometry(w, h, 2, 2);
    const pos = p.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const px = pos.getX(v);
      const py = pos.getY(v) + h * 0.42;
      pos.setY(v, py);
      pos.setZ(v, -(px * px) * 0.16 - Math.max(0, py - 0.5) * 0.12);
    }
    p.rotateY(a);
    p.rotateX(-0.2 + (i % 2) * 0.4);
    p.computeVertexNormals();
    parts.push(p);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Failed to merge bush cluster');
  return merged;
}

/**
 * Crossed trio of gently arching coastal dune grass blades.
 */
export function createGrassTuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(1.15, 0.92, 1, 2);
    const pos = p.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const py = pos.getY(v) + 0.44;
      pos.setY(v, py);
      pos.setZ(v, py * py * 0.16);
    }
    p.rotateY((i * Math.PI) / 3);
    p.computeVertexNormals();
    parts.push(p);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) throw new Error('Failed to merge grass tuft');
  return merged;
}

/**
 * Single-draw-call GLSL coastal ocean shader with distance-attenuated rotated swells,
 * shallow aquamarine surf, sky-gradient Fresnel reflections, dual-lobe golden sunset
 * glitter trail, seamless horizon blending, and biome modes (lava / desert dunes).
 */
export function createOceanWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uScrollZ: { value: 0 },
      uDeepColor: { value: new THREE.Color('#0c3e5e') },
      uShallowColor: { value: new THREE.Color('#1d8ca0') },
      uSkyColor: { value: new THREE.Color('#f4a668') },
      uSkyZenithColor: { value: new THREE.Color('#1d3261') },
      uSunColor: { value: new THREE.Color('#ffe4aa') },
      uSunDir: { value: new THREE.Vector3(-0.45, 0.15, -0.88).normalize() },
      uFogColor: { value: new THREE.Color('#e6a165') },
      uFogNear: { value: 82 },
      uFogFar: { value: 270 },
      uLavaMode: { value: 0.0 },
      uDesertMode: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      uniform float uTime;
      uniform float uScrollZ;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uSkyZenithColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform float uLavaMode;
      uniform float uDesertMode;

      // Smooth multi-directional rotated swell height field (zero axis-aligned stripes)
      float wave(vec2 p, float detailFade) {
        vec2 d1 = vec2(0.86, 0.51);
        vec2 d2 = vec2(-0.42, 0.91);
        vec2 d3 = vec2(0.31, -0.95);
        vec2 d4 = vec2(-0.92, -0.39);
        float w = sin(dot(p, d1) * 0.21 + uTime * 1.05) * 0.42;
        w += sin(dot(p, d2) * 0.31 - uTime * 0.88) * 0.28;
        w += cos(dot(p, d3) * 0.62 + uTime * 1.55) * 0.16 * detailFade;
        w += sin(dot(p, d4) * 1.24 - uTime * 2.05) * 0.07 * detailFade;
        return w;
      }

      void main() {
        float dist = length(vWorldPos - cameraPosition);
        // Attenuate high-frequency wave ripples smoothly toward horizon (zero shimmering!)
        float detailFade = 1.0 - smoothstep(45.0, 210.0, dist);
        vec2 wp = vec2(vWorldPos.x, vWorldPos.z - uScrollZ);

        float eps = 0.55;
        float h0 = wave(wp, detailFade);
        float hx = wave(wp + vec2(eps, 0.0), detailFade);
        float hz = wave(wp + vec2(0.0, eps), detailFade);
        float normStrength = mix(0.38, 0.18, uDesertMode);
        vec3 n = normalize(vec3((h0 - hx) * normStrength, 1.0, (h0 - hz) * normStrength));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = clamp(dot(n, viewDir), 0.0, 1.0);
        // Schlick Fresnel calibrated for calm ocean surface
        float fresnel = 0.03 + 0.97 * pow(1.0 - ndotv, 4.0);

        // Water depth & subtle wave trough darkening
        float shallowMask = smoothstep(0.72, 0.99, vUv.x);
        float troughAO = clamp(0.84 + h0 * 0.22, 0.65, 1.15);
        vec3 waterCol = mix(uDeepColor, uShallowColor, shallowMask * 0.78) * troughAO;

        // Horizon-to-zenith sky dome reflection modulated by Fresnel
        vec3 reflDir = reflect(-viewDir, n);
        float skyElev = clamp(reflDir.y * 1.6, 0.0, 1.0);
        vec3 skyRefl = mix(uSkyColor, uSkyZenithColor, pow(skyElev, 0.72));
        float reflWeight = mix(0.82, 0.18, max(uDesertMode, uLavaMode * 0.72));
        waterCol = mix(waterCol, skyRefl, clamp(fresnel * reflWeight, 0.0, 0.85));

        // Dual-lobe golden sunset reflection shimmer trail
        vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
        float ndoth = max(dot(n, halfVec), 0.0);
        float specCore = pow(ndoth, mix(140.0, 32.0, uDesertMode)) * mix(1.45, 0.22, uDesertMode);
        float specGlow = pow(ndoth, 20.0) * mix(0.34, 0.14, uDesertMode);
        waterCol += uSunColor * (specCore + specGlow);

        // Glowing magma fissure veins on Volcano map
        if (uLavaMode > 0.01) {
          float crack = smoothstep(0.28, 0.68, h0 + 0.25 * sin(wp.x * 0.18 + wp.y * 0.15 - uTime * 0.6));
          vec3 magma = mix(vec3(0.95, 0.22, 0.04), vec3(1.0, 0.72, 0.18), crack);
          waterCol = mix(waterCol, magma, crack * 0.88 * uLavaMode);
        }

        // Animated lacy white surf edge (disabled on desert dunes)
        if (uDesertMode < 0.5 && uLavaMode < 0.5) {
          float surfLine = vUv.x + sin(wp.y * 0.12 + uTime * 1.7) * 0.011 + h0 * 0.01;
          float foamBand = smoothstep(0.94, 0.992, surfLine);
          float foamLace = 0.58 + 0.42 * sin(wp.y * 0.36 - uTime * 2.2 + wp.x * 0.24);
          waterCol = mix(waterCol, vec3(0.93, 0.97, 1.0), clamp(foamBand * foamLace * 0.82, 0.0, 0.82));
        }

        // Soft seamless horizon blend matching sky/fog color
        float fogFactor = smoothstep(uFogNear * 0.85, uFogFar * 1.02, dist);
        vec3 finalCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}
