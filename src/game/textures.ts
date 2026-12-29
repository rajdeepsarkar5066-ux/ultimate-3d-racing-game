import * as THREE from 'three';
import type { ThemePalette } from './types';

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.max(1, Math.min(maxAnisotropy, 16));
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deterministic periodic hash & smooth tileable 2D value noise (zero seams, zero stripes).
 */
function tileHash(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

function tileNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = tileHash(ix, iy, freq, seed);
  const b = tileHash(ix + 1, iy, freq, seed);
  const c = tileHash(ix, iy + 1, freq, seed);
  const d = tileHash(ix + 1, iy + 1, freq, seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function tileFbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tileNoise(u, v, freq, seed + i * 19.3);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Generates a crisp tangent-space normal map from a grayscale height canvas.
 */
function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.2): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d')!;
  const outImg = oCtx.createImageData(w, h);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const sx = (x + w) % w;
    const sy = (y + h) % h;
    return src[(sy * w + sx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y + 1);
      const hU = sample(x, y - 1);

      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  oCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

export function createRoadTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = 512;
  hCanvas.height = 512;
  const hCtx = hCanvas.getContext('2d')!;
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 512, 512);

  // Smooth modern studio-grade charcoal tarmac (zero harsh salt-and-pepper grain)
  const baseGrad = ctx.createLinearGradient(0, 0, w, 0);
  baseGrad.addColorStop(0.0, '#383d46');
  baseGrad.addColorStop(0.09, '#2e333b');
  baseGrad.addColorStop(0.28, '#282c34');
  baseGrad.addColorStop(0.5, '#2b3038');
  baseGrad.addColorStop(0.72, '#282c34');
  baseGrad.addColorStop(0.91, '#2e333b');
  baseGrad.addColorStop(1.0, '#383d46');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Smooth concrete shoulder drainage aprons
  const curbW = 46;
  const shoulderW = 84;
  const shL = ctx.createLinearGradient(curbW, 0, shoulderW, 0);
  shL.addColorStop(0, '#4d535e');
  shL.addColorStop(0.55, '#3b4049');
  shL.addColorStop(1, '#2e333b');
  ctx.fillStyle = shL;
  ctx.fillRect(curbW, 0, shoulderW - curbW, h);

  const shR = ctx.createLinearGradient(w - shoulderW, 0, w - curbW, 0);
  shR.addColorStop(0, '#2e333b');
  shR.addColorStop(0.45, '#3b4049');
  shR.addColorStop(1, '#4d535e');
  ctx.fillStyle = shR;
  ctx.fillRect(w - shoulderW, 0, shoulderW - curbW, h);

  // Soft longitudinal roller-compacted tonal bands (silky high-speed perspective flow)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 64; i++) {
    const bx = curbW + rand() * (w - curbW * 2);
    const bw = 14 + rand() * 38;
    const isLight = rand() > 0.5;
    const g = ctx.createLinearGradient(bx - bw, 0, bx + bw, 0);
    const alpha = 0.02 + rand() * 0.032;
    g.addColorStop(0, isLight ? 'rgba(92,98,110,0)' : 'rgba(10,12,16,0)');
    g.addColorStop(0.5, isLight ? `rgba(92,98,110,${alpha})` : `rgba(10,12,16,${alpha})`);
    g.addColorStop(1, isLight ? 'rgba(92,98,110,0)' : 'rgba(10,12,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(bx - bw, 0, bw * 2, h);
  }

  // Subtle blended micro-aggregate variation (isotropic dots — zero streaking/grain)
  for (let i = 0; i < 4200; i++) {
    const x = curbW + rand() * (w - curbW * 2);
    const y = rand() * h;
    const rad = 1.1 + rand() * 2.4;
    const v = 38 + Math.floor(rand() * 14);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.14)`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Soft tonal pavement patchiness so tarmac feels natural and weathered, never flat plastic
  for (let i = 0; i < 18; i++) {
    const px = curbW + 30 + rand() * (w - curbW * 2 - 60);
    const py = rand() * h;
    const rx = 55 + rand() * 90;
    const ry = 80 + rand() * 140;
    const pg = ctx.createRadialGradient(px, py, 6, px, py, ry);
    const lighter = rand() > 0.5;
    pg.addColorStop(0, lighter ? 'rgba(66,72,82,0.09)' : 'rgba(14,16,22,0.11)');
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle realistic compacted rubber tire tracks in every lane (matte, not wet-mirror)
  const usable = w - curbW * 2;
  const laneW = usable / 4;
  for (let lane = 0; lane < 4; lane++) {
    const cx = curbW + laneW * (lane + 0.5);
    const lg = ctx.createLinearGradient(cx - laneW * 0.4, 0, cx + laneW * 0.4, 0);
    lg.addColorStop(0.0, 'rgba(10,12,16,0)');
    lg.addColorStop(0.22, 'rgba(12,14,18,0.18)');
    lg.addColorStop(0.45, 'rgba(12,14,18,0.02)');
    lg.addColorStop(0.55, 'rgba(12,14,18,0.02)');
    lg.addColorStop(0.78, 'rgba(12,14,18,0.18)');
    lg.addColorStop(1.0, 'rgba(10,12,16,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(cx - laneW * 0.4, 0, laneW * 0.8, h);
  }

  // Subtle smooth repaired tar sealing ribbons (imperfections without grain)
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const sy = (i + 0.3) * (h / 5) + (rand() - 0.5) * 45;
    ctx.strokeStyle = 'rgba(14, 16, 20, 0.34)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(curbW + 40, sy);
    ctx.bezierCurveTo(
      w * 0.32,
      sy + (rand() - 0.5) * 26,
      w * 0.68,
      sy + (rand() - 0.5) * 26,
      w - curbW - 40,
      sy + (rand() - 0.5) * 14,
    );
    ctx.stroke();

    // Faint specular tar sheen edge
    ctx.strokeStyle = 'rgba(70, 76, 86, 0.16)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Subtle paved expansion joints (clean albedo + normal crease)
  ctx.fillStyle = 'rgba(14, 16, 22, 0.28)';
  ctx.fillRect(curbW, 0, usable, 4);
  ctx.fillRect(curbW, h / 2, usable, 3);
  hCtx.fillStyle = '#4f4f4f';
  hCtx.fillRect(0, 0, 512, 3);
  hCtx.fillRect(0, 256, 512, 2);

  // Smooth horizontal undulation in height map for realistic sunset specular breakup
  for (let i = 0; i < 240; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const rx = 18 + rand() * 34;
    const ry = 28 + rand() * 68;
    const hg = hCtx.createRadialGradient(x, y, 2, x, y, ry);
    const val = rand() > 0.5 ? 142 : 114;
    hg.addColorStop(0, `rgba(${val},${val},${val},0.22)`);
    hg.addColorStop(1, 'rgba(128,128,128,0)');
    hCtx.fillStyle = hg;
    hCtx.beginPath();
    hCtx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    hCtx.fill();
  }

  // Sleek beveled FIA-inspired red-and-white coastal apex curbing
  const stripes = 8;
  const stripeH = h / stripes;
  for (let i = 0; i < stripes; i++) {
    const isRed = i % 2 === 0;
    const lgL = ctx.createLinearGradient(0, 0, curbW, 0);
    lgL.addColorStop(0, isRed ? '#7f1d1d' : '#94a3b8');
    lgL.addColorStop(0.55, isRed ? '#dc2626' : '#f1f5f9');
    lgL.addColorStop(1, isRed ? '#881313' : '#cbd5e1');
    ctx.fillStyle = lgL;
    ctx.fillRect(0, i * stripeH, curbW, stripeH);

    const lgR = ctx.createLinearGradient(w - curbW, 0, w, 0);
    lgR.addColorStop(0, isRed ? '#881313' : '#cbd5e1');
    lgR.addColorStop(0.45, isRed ? '#dc2626' : '#f1f5f9');
    lgR.addColorStop(1, isRed ? '#7f1d1d' : '#94a3b8');
    ctx.fillStyle = lgR;
    ctx.fillRect(w - curbW, i * stripeH, curbW, stripeH);

    // Subtle divider bevel between curb blocks
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, i * stripeH, curbW, 2);
    ctx.fillRect(w - curbW, i * stripeH, curbW, 2);

    // Rumble curb raised block in normal height
    hCtx.fillStyle = '#d4d4d4';
    hCtx.fillRect(2, i * (512 / stripes) + 4, 20, 512 / stripes - 8);
    hCtx.fillRect(490, i * (512 / stripes) + 4, 20, 512 / stripes - 8);
  }

  // Smooth ambient occlusion shadow along both curb seams
  const aoL = ctx.createLinearGradient(curbW, 0, curbW + 30, 0);
  aoL.addColorStop(0, 'rgba(0,0,0,0.52)');
  aoL.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aoL;
  ctx.fillRect(curbW, 0, 30, h);

  const aoR = ctx.createLinearGradient(w - curbW - 30, 0, w - curbW, 0);
  aoR.addColorStop(0, 'rgba(0,0,0,0)');
  aoR.addColorStop(1, 'rgba(0,0,0,0.52)');
  ctx.fillStyle = aoR;
  ctx.fillRect(w - curbW - 30, 0, 30, h);

  // Crisp raised thermoplastic shoulder edge lines
  ctx.fillStyle = 'rgba(242, 246, 250, 0.94)';
  ctx.fillRect(curbW + 14, 0, 11, h);
  ctx.fillRect(w - curbW - 25, 0, 11, h);

  // Double warm-amber center highway lines
  const mid = w / 2;
  ctx.fillStyle = 'rgba(244, 184, 65, 0.96)';
  ctx.fillRect(mid - 11, 0, 8, h);
  ctx.fillRect(mid + 3, 0, 8, h);

  // Crisp rounded dashed lane dividers
  ctx.fillStyle = 'rgba(238, 242, 247, 0.92)';
  const dashPositions = [curbW + laneW, curbW + laneW * 3];
  for (const dx of dashPositions) {
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.roundRect(dx - 5, i * (h / 4) + 34, 10, 122, 3);
      ctx.fill();
    }
  }

  // Natural dry-to-satin calibrated roughness map (eliminates artificial glossy/mirror dry tarmac)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 512;
  rCanvas.height = 512;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = '#e0e0e0'; // ~0.88 realistic matte mineral asphalt
  rCtx.fillRect(0, 0, 512, 512);
  const rLaneW = (512 - 46) / 4;
  for (let lane = 0; lane < 4; lane++) {
    const cx = 23 + rLaneW * (lane + 0.5);
    const rg = rCtx.createLinearGradient(cx - rLaneW * 0.36, 0, cx + rLaneW * 0.36, 0);
    rg.addColorStop(0, '#e0e0e0');
    rg.addColorStop(0.24, '#bababa'); // ~0.73 slightly smoother compacted tire paths
    rg.addColorStop(0.5, '#d4d4d4');
    rg.addColorStop(0.76, '#bababa');
    rg.addColorStop(1, '#e0e0e0');
    rCtx.fillStyle = rg;
    rCtx.fillRect(cx - rLaneW * 0.36, 0, rLaneW * 0.72, 512);
  }
  // Very subtle broad tonal roughness variation (no fake puddle mirrors on clear dry roads)
  for (let i = 0; i < 14; i++) {
    const px = 40 + rand() * 432;
    const py = rand() * 512;
    const pr = 42 + rand() * 72;
    const pg = rCtx.createRadialGradient(px, py, 6, px, py, pr);
    pg.addColorStop(0, 'rgba(170,170,170,0.45)');
    pg.addColorStop(1, 'rgba(170,170,170,0)');
    rCtx.fillStyle = pg;
    rCtx.beginPath();
    rCtx.ellipse(px, py, pr * 0.85, pr * 1.25, 0, 0, Math.PI * 2);
    rCtx.fill();
  }
  rCtx.fillStyle = '#ececec';
  rCtx.fillRect(0, 0, 23, 512);
  rCtx.fillRect(489, 0, 23, 512);

  // Subtle normal relief so light grazes gently across road contours with zero aliasing
  const normalCanvas = heightToNormalCanvas(hCanvas, 0.95);

  return {
    map: configureTexture(canvas, true, 1, 12, maxAnisotropy),
    normalMap: configureTexture(normalCanvas, false, 1, 12, maxAnisotropy),
    roughnessMap: configureTexture(rCanvas, false, 1, 12, maxAnisotropy),
  };
}

export function createOceanTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = 256;
  hCanvas.height = 256;
  const hCtx = hCanvas.getContext('2d')!;

  ctx.fillStyle = '#125875';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, 256, 256);

  // Smooth multi-directional wave height field
  const img = hCtx.getImageData(0, 0, 256, 256);
  const d = img.data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const w1 = Math.sin(u * 4 + v * 2) * 0.35;
      const w2 = Math.cos(u * 7 - v * 5) * 0.25;
      const w3 = Math.sin(u * 13 + v * 11) * 0.14;
      const w4 = Math.cos(u * 3 - v * 9) * 0.18;
      const val = Math.max(0, Math.min(255, Math.round(128 + (w1 + w2 + w3 + w4) * 115)));
      const idx = (y * 256 + x) * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = val;
      d[idx + 3] = 255;
    }
  }
  hCtx.putImageData(img, 0, 0);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rw = 24 + rand() * 68;
    const rh = 3 + rand() * 6;
    const gr = ctx.createRadialGradient(x, y, 1, x, y, rw * 0.5);
    if (rand() > 0.45) {
      gr.addColorStop(0, 'rgba(130, 218, 248, 0.22)');
      gr.addColorStop(1, 'rgba(130, 218, 248, 0)');
    } else {
      gr.addColorStop(0, 'rgba(5, 32, 52, 0.34)');
      gr.addColorStop(1, 'rgba(5, 32, 52, 0)');
    }
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: configureTexture(canvas, true, 10, 14, maxAnisotropy),
    normalMap: configureTexture(heightToNormalCanvas(hCanvas, 2.8), false, 14, 18, maxAnisotropy),
  };
}

export function createCliffTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = 256;
  hCanvas.height = 256;
  const hCtx = hCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = 256;
  rCanvas.height = 256;
  const rCtx = rCanvas.getContext('2d')!;

  // Organic domain-warped fBM rocky terrain (zero repetitive horizontal stripes!)
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Domain warp prevents any linear banding or grid alignment
      const wx = (tileFbm(u, v, 4, 3, 1.7) - 0.5) * 0.28;
      const wy = (tileFbm(u + 0.37, v + 0.61, 4, 3, 9.3) - 0.5) * 0.28;
      const wu = u + wx;
      const wv = v + wy;

      const macro = tileFbm(wu, wv, 4, 4, 14.1);
      const ridgeRaw = tileFbm(wu + 0.13, wv - 0.21, 8, 3, 31.7);
      const ridge = 1.0 - Math.abs(ridgeRaw * 2.0 - 1.0); // natural rock fracture creases
      const micro = tileFbm(u, v, 16, 2, 57.2);
      const mossMask = THREE.MathUtils.clamp((tileFbm(u + 0.5, v + 0.25, 4, 3, 88.4) - 0.48) * 3.1, 0, 1);

      // Blend warm sandstone/granite base, dark fracture AO, and muted olive vegetation patches
      const lit = 0.68 + macro * 0.36 + (micro - 0.5) * 0.18 - Math.pow(ridge, 3.0) * 0.28;
      let r = 178 * lit;
      let g = 148 * lit;
      let b = 122 * lit;

      // Blend natural earthy olive/sage scrub in sheltered pockets
      const mossAmt = mossMask * THREE.MathUtils.clamp(1.2 - ridge * 0.9, 0, 0.85);
      r = THREE.MathUtils.lerp(r, 88 + macro * 26, mossAmt * 0.72);
      g = THREE.MathUtils.lerp(g, 108 + macro * 28, mossAmt * 0.78);
      b = THREE.MathUtils.lerp(b, 64 + macro * 18, mossAmt * 0.7);

      const idx = (y * size + x) * 4;
      d[idx] = Math.max(24, Math.min(255, Math.round(r)));
      d[idx + 1] = Math.max(24, Math.min(255, Math.round(g)));
      d[idx + 2] = Math.max(24, Math.min(255, Math.round(b)));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const hImg = hCtx.createImageData(256, 256);
  const hd = hImg.data;
  const rImg = rCtx.createImageData(256, 256);
  const rd = rImg.data;
  for (let y = 0; y < 256; y++) {
    const v = y / 256;
    for (let x = 0; x < 256; x++) {
      const u = x / 256;
      const wx = (tileFbm(u, v, 4, 3, 1.7) - 0.5) * 0.28;
      const wy = (tileFbm(u + 0.37, v + 0.61, 4, 3, 9.3) - 0.5) * 0.28;
      const macro = tileFbm(u + wx, v + wy, 4, 4, 14.1);
      const ridge = 1.0 - Math.abs(tileFbm(u + wx + 0.13, v + wy - 0.21, 8, 3, 31.7) * 2.0 - 1.0);
      const micro = tileFbm(u, v, 16, 2, 57.2);
      const hVal = Math.max(0, Math.min(255, Math.round((macro * 0.58 + (1 - ridge * 0.55) * 0.27 + micro * 0.15) * 255)));
      const roughVal = Math.max(195, Math.min(250, Math.round(212 + (1 - macro) * 28 + micro * 10)));
      const idx = (y * 256 + x) * 4;
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hVal;
      hd[idx + 3] = 255;
      rd[idx] = rd[idx + 1] = rd[idx + 2] = roughVal;
      rd[idx + 3] = 255;
    }
  }
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(canvas, true, 2, 5, maxAnisotropy),
    normalMap: configureTexture(heightToNormalCanvas(hCanvas, 2.8), false, 2, 5, maxAnisotropy),
    roughnessMap: configureTexture(rCanvas, false, 2, 5, maxAnisotropy),
  };
}

/**
 * Generates natural coastal beach / biome verge ground textures (subtle pebbles, ripples, damp edge).
 */
export function createSandTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  const img = ctx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const d = img.data;
  const hd = hImg.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileFbm(u, v, 4, 3, 21.5);
      const micro = tileFbm(u, v, 16, 2, 73.1);
      // Soft damp shoreline darkening on u < 0.25 (left water side)
      const damp = THREE.MathUtils.smoothstep(u, 0.0, 0.3);
      const shade = (0.76 + macro * 0.24 + (micro - 0.5) * 0.14) * (0.72 + damp * 0.28);
      const idx = (y * size + x) * 4;
      d[idx] = Math.min(255, Math.round(218 * shade));
      d[idx + 1] = Math.min(255, Math.round(202 * shade));
      d[idx + 2] = Math.min(255, Math.round(178 * shade));
      d[idx + 3] = 255;

      const hv = Math.round((macro * 0.55 + micro * 0.45) * 255);
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hv;
      hd[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  hCtx.putImageData(hImg, 0, 0);

  return {
    map: configureTexture(canvas, true, 1, 8, maxAnisotropy),
    normalMap: configureTexture(heightToNormalCanvas(hCanvas, 1.4), false, 1, 8, maxAnisotropy),
  };
}

export function createBarkTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  ctx.fillStyle = '#4e3929';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#7a7a7a';
  hCtx.fillRect(0, 0, size, size);

  let seed = 8080;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 2 + rand() * 7;
    const h = 18 + rand() * 52;
    const dark = rand() > 0.45;
    ctx.fillStyle = dark ? 'rgba(38, 25, 16, 0.55)' : 'rgba(105, 80, 58, 0.45)';
    ctx.fillRect(x, y, w, h);
    hCtx.fillStyle = dark ? '#383838' : '#c8c8c8';
    hCtx.fillRect(x, y, w, h);
  }

  return {
    map: configureTexture(canvas, true, 1, 2, maxAnisotropy),
    normalMap: configureTexture(heightToNormalCanvas(hCanvas, 2.4), false, 1, 2, maxAnisotropy),
  };
}

/**
 * Alpha-cutout photorealistic pine bough needle cluster texture.
 * Used on fanned curved branch planes to create lush, organic non-triangular pine trees.
 */
export function createPineBranchTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let seed = 31415;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Central dark woody twig running bottom-center upward
  ctx.strokeStyle = '#332216';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.quadraticCurveTo(size * 0.51, size * 0.52, size * 0.5, size * 0.08);
  ctx.stroke();

  // Secondary twigs + dense layered pine needle tufts with deep interior AO
  const sprigs = 18;
  for (let i = 0; i < sprigs; i++) {
    const t = i / (sprigs - 1);
    const by = size * (0.92 - t * 0.8);
    const spread = (1 - t * 0.72) * size * 0.44;
    const side = i % 2 === 0 ? -1 : 1;
    const tx = size * 0.5 + side * spread;
    const ty = by - 16 - rand() * 16;

    ctx.strokeStyle = '#3a2819';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    const needleCount = Math.floor(38 + (1 - t) * 40);
    for (let n = 0; n < needleCount; n++) {
      const nt = n / needleCount;
      const nx = THREE.MathUtils.lerp(size * 0.5, tx, nt);
      const ny = THREE.MathUtils.lerp(by, ty, nt);
      const ang = Math.atan2(ty - by, tx - size * 0.5) + (rand() - 0.5) * 1.9;
      const nLen = 14 + rand() * 22;
      // Rich interior AO darkening near stem, sunlit warm tips toward outer bough
      const tipLit = Math.pow(t * 0.4 + nt * 0.5 + rand() * 0.14, 1.15);

      const r = Math.round(18 + tipLit * 54);
      const g = Math.round(44 + tipLit * 82);
      const b = Math.round(20 + tipLit * 32);
      ctx.strokeStyle = `rgb(${r},${g},${b})`;
      ctx.lineWidth = 3.0 + rand() * 1.8;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(nx + Math.cos(ang) * nLen, ny + Math.sin(ang) * nLen);
      ctx.stroke();
    }
  }

  // Full crown needle tuft cluster at top tip
  for (let n = 0; n < 56; n++) {
    const ang = -Math.PI * 0.5 + (rand() - 0.5) * 1.8;
    const nLen = 14 + rand() * 26;
    ctx.strokeStyle = `rgb(${42 + Math.floor(rand() * 34)},${84 + Math.floor(rand() * 44)},${36 + Math.floor(rand() * 20)})`;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(size * 0.5 + (rand() - 0.5) * 18, size * 0.18 + (rand() - 0.5) * 12);
    ctx.lineTo(size * 0.5 + Math.cos(ang) * nLen, size * 0.16 + Math.sin(ang) * nLen);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Alpha-cutout lush rounded Mediterranean stone-pine / broadleaf foliage cluster texture
 * with overlapping leaf tufts, shaded interior core AO, and warm sunlit outer leaves.
 */
export function createUmbrellaCrownTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let seed = 65537;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle branching twig veins inside cluster
  ctx.strokeStyle = '#3b2b1e';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand() * 0.4;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.5);
    ctx.lineTo(size * 0.5 + Math.cos(a) * 68, size * 0.5 + Math.sin(a) * 62);
    ctx.stroke();
  }

  // Dense overlapping organic leaf/needle rosettes (dark interior, sunlit crown rim)
  for (let i = 0; i < 320; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.65) * 102;
    const x = size * 0.5 + Math.cos(ang) * rad;
    const y = size * 0.5 + Math.sin(ang) * rad * 0.88;
    const distNorm = THREE.MathUtils.clamp(rad / 102, 0, 1);
    const sunTop = THREE.MathUtils.clamp(1.0 - y / size, 0, 1);
    const lit = THREE.MathUtils.clamp(distNorm * 0.35 + sunTop * 0.45 + rand() * 0.25, 0, 1);

    const r = Math.round(24 + lit * 58);
    const g = Math.round(52 + lit * 78);
    const b = Math.round(24 + lit * 30);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, 9 + rand() * 14, 5 + rand() * 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 18, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.88)');
  grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.56)');
  grad.addColorStop(0.82, 'rgba(0, 0, 0, 0.16)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,232,185,0.78)');
  g.addColorStop(0.68, 'rgba(255,172,88,0.18)');
  g.addColorStop(1, 'rgba(255,172,88,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGantryBannerTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 86, 512, 10);

  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i % 2 === 0 ? accentHex : '#f8fafc';
    ctx.fillRect(14 + i * 16, 18, 8, 60);
    ctx.fillRect(490 - i * 16, 18, 8, 60);
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px Oxanium, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an equirectangular reflection map matching the active sunset/day/night sky
 * so clearcoat car paint, chrome rims, and glass reflect authentic warm-vs-cool lighting.
 */
export function createReflectionEnvTexture(theme: ThemePalette): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Soft warm-vs-cool sky reflection with balanced ground bounce for authentic metallic clearcoat
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, theme.skyTop);
  grad.addColorStop(0.28, theme.skyMid);
  grad.addColorStop(0.49, theme.skyHorizon);
  grad.addColorStop(0.515, theme.isNight ? '#121826' : '#4a4542');
  grad.addColorStop(0.75, theme.isNight ? '#0a0e18' : '#2a2828');
  grad.addColorStop(1.0, theme.isNight ? '#05070c' : '#18181b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle wide sky canopy specular highlight lobe for smooth car roofline reflections
  const boxG = ctx.createLinearGradient(0, 14, 0, 72);
  boxG.addColorStop(0, 'rgba(255,255,255,0)');
  boxG.addColorStop(0.5, theme.isNight ? 'rgba(130,175,255,0.38)' : 'rgba(255,244,228,0.58)');
  boxG.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = boxG;
  ctx.fillRect(40, 14, 432, 58);

  // Warm solar highlight lobe
  const sunX = (0.5 + theme.sunAzimuth * 0.4) * canvas.width;
  const sunY = (0.48 - theme.sunElevation * 0.35) * canvas.height;
  const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 108);
  sg.addColorStop(0, '#fffdf5');
  sg.addColorStop(0.24, theme.sunColor);
  sg.addColorStop(1, 'rgba(255,200,140,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Continuous horizon rim reflection ribbon (sculpts side fenders & doors cleanly)
  const rimG = ctx.createLinearGradient(0, 100, 0, 136);
  rimG.addColorStop(0, 'rgba(255,255,255,0)');
  rimG.addColorStop(0.5, theme.isNight ? 'rgba(140,190,255,0.48)' : 'rgba(255,222,180,0.68)');
  rimG.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = rimG;
  ctx.fillRect(0, 100, canvas.width, 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp reflective yellow/black roadside chevron curve warning sign texture.
 */
export function createChevronSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);

  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.moveTo(28, 16);
  ctx.lineTo(74, 16);
  ctx.lineTo(106, 64);
  ctx.lineTo(74, 112);
  ctx.lineTo(28, 112);
  ctx.lineTo(60, 64);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp green highway distance / speed sign texture for roadside immersion.
 */
export function createHighwaySignTexture(label = 'SPEED', value = '240'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#114d38';
  ctx.beginPath();
  ctx.roundRect(0, 0, 192, 128, 12);
  ctx.fill();
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(7, 7, 178, 114, 8);
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 26px Oxanium, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, 96, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 50px Oxanium, sans-serif';
  ctx.fillText(value, 96, 98);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Alpha-cutout Mediterranean coastal shrub/olive bush leaf cluster texture.
 */
export function createCoastalShrubTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 190; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.pow(rand(), 0.72) * 96;
    const x = size * 0.5 + Math.cos(ang) * rad;
    const y = size * 0.56 + Math.sin(ang) * rad * 0.72;
    const rx = 10 + rand() * 14;
    const ry = 6 + rand() * 9;
    const lit = THREE.MathUtils.clamp(1 - y / size + (rand() - 0.5) * 0.25, 0, 1);

    const r = Math.round(36 + lit * 56);
    const g = Math.round(62 + lit * 68);
    const b = Math.round(28 + lit * 26);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Alpha-cutout golden-olive coastal dune grass blade tuft texture.
 */
export function createGrassTuftTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  let seed = 777;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 34; i++) {
    const bx = size * (0.28 + rand() * 0.44);
    const lean = (bx - size * 0.5) * 1.45 + (rand() - 0.5) * 44;
    const bh = 95 + rand() * 128;
    const grad = ctx.createLinearGradient(bx, size, bx + lean, size - bh);
    const warm = rand() > 0.45;
    grad.addColorStop(0, '#3a4c28');
    grad.addColorStop(0.55, warm ? '#6e7b3f' : '#4e6f35');
    grad.addColorStop(1, warm ? '#b8a05d' : '#7b994c');

    ctx.strokeStyle = grad;
    ctx.lineWidth = 4.5 + rand() * 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, size);
    ctx.quadraticCurveTo(bx + lean * 0.35, size - bh * 0.6, bx + lean, size - bh);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft warm radial light pool projected on asphalt under coastal streetlamps.
 */
export function createLampPoolTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 124);
  g.addColorStop(0, 'rgba(255, 224, 168, 0.72)');
  g.addColorStop(0.35, 'rgba(255, 196, 118, 0.34)');
  g.addColorStop(0.7, 'rgba(255, 168, 84, 0.08)');
  g.addColorStop(1, 'rgba(255, 168, 84, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tileable performance tire tread diffuse + normal map (V-chevron ribs & rain channels).
 */
export function createTireTreadTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const cCtx = cCanvas.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = w;
  hCanvas.height = h;
  const hCtx = hCanvas.getContext('2d')!;

  // Matte vulcanized rubber base
  cCtx.fillStyle = '#1b1e24';
  cCtx.fillRect(0, 0, w, h);
  hCtx.fillStyle = '#b4b4b4';
  hCtx.fillRect(0, 0, w, h);

  // Micro rubber grain
  let rngState = 8842;
  const rand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };
  for (let i = 0; i < 1800; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = 22 + Math.floor(rand() * 14);
    cCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    cCtx.fillRect(x, y, 2, 2);
    const hv = 165 + Math.floor(rand() * 30);
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  // Deep circumferential rain grooves along Y (wrap around circumference)
  const grooves = [58, 108, 148, 198];
  for (const gx of grooves) {
    cCtx.fillStyle = '#090b0f';
    cCtx.fillRect(gx - 5, 0, 10, h);
    hCtx.fillStyle = '#202020';
    hCtx.fillRect(gx - 5, 0, 10, h);
  }

  // Directional angled V-chevron sipes tiled cleanly across h
  cCtx.strokeStyle = '#0c0e13';
  cCtx.lineWidth = 4;
  hCtx.strokeStyle = '#282828';
  hCtx.lineWidth = 4;
  for (let y = -32; y < h + 32; y += 24) {
    // Left shoulder chevrons
    cCtx.beginPath();
    cCtx.moveTo(108, y);
    cCtx.lineTo(14, y + 18);
    cCtx.stroke();
    hCtx.beginPath();
    hCtx.moveTo(108, y);
    hCtx.lineTo(14, y + 18);
    hCtx.stroke();

    // Right shoulder chevrons
    cCtx.beginPath();
    cCtx.moveTo(148, y);
    cCtx.lineTo(242, y + 18);
    cCtx.stroke();
    hCtx.beginPath();
    hCtx.moveTo(148, y);
    hCtx.lineTo(242, y + 18);
    hCtx.stroke();

    // Center rib micro-sipes
    cCtx.lineWidth = 2;
    hCtx.lineWidth = 2;
    cCtx.beginPath();
    cCtx.moveTo(116, y + 6);
    cCtx.lineTo(140, y + 14);
    cCtx.stroke();
    hCtx.beginPath();
    hCtx.moveTo(116, y + 6);
    hCtx.lineTo(140, y + 14);
    hCtx.stroke();
    cCtx.lineWidth = 4;
    hCtx.lineWidth = 4;
  }

  const nCanvas = heightToNormalCanvas(hCanvas, 2.2);
  return {
    map: configureTexture(cCanvas, true, 1, 2, maxAnisotropy),
    normalMap: configureTexture(nCanvas, false, 1, 2, maxAnisotropy),
  };
}

/**
 * Subtle tileable metallic automotive paint flake & clearcoat micro-normal map.
 */
export function createCarPaintNormalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const ctx = hCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Soft orange-peel undulation + crisp metallic micro-flake sparkle
      const peel = tileFbm(x / size, y / size, 6, 3, 912);
      const flake = tileHash(x, y, size, 4711);
      const v = Math.floor(110 + peel * 32 + (flake - 0.5) * 28);
      const c = Math.max(0, Math.min(255, v));
      const idx = (y * size + x) * 4;
      d[idx] = c;
      d[idx + 1] = c;
      d[idx + 2] = c;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const nCanvas = heightToNormalCanvas(hCanvas, 0.55);
  return configureTexture(nCanvas, false, 4, 4, maxAnisotropy);
}

/**
 * Tileable 2x2 twill carbon fiber weave texture for aero splitters, diffusers & spoilers.
 */
export function createCarbonWeaveTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const diag = ((x / cell) + (y / cell)) % 2 === 0;
      const g = diag
        ? ctx.createLinearGradient(x, y, x + cell, y + cell)
        : ctx.createLinearGradient(x + cell, y, x, y + cell);
      g.addColorStop(0, diag ? '#1e222b' : '#101318');
      g.addColorStop(0.5, diag ? '#2b313e' : '#191d25');
      g.addColorStop(1, diag ? '#141820' : '#0f1217');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, cell - 0.5, cell - 0.5);
    }
  }
  return configureTexture(canvas, true, 6, 6, maxAnisotropy);
}

/**
 * Drilled & slotted performance brake disc rotor texture.
 */
export function createBrakeRotorTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;

  const rad = ctx.createRadialGradient(cx, cy, 24, cx, cy, 124);
  rad.addColorStop(0, '#1e232b');
  rad.addColorStop(0.36, '#2a303a');
  rad.addColorStop(0.4, '#8b95a5');
  rad.addColorStop(0.75, '#a8b2c2');
  rad.addColorStop(1, '#6f7989');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  // Subtle radial brushed turning rings
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  for (let r = 56; r < 118; r += 4) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cross-drilled ventilation holes & angled cooling slots
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.strokeStyle = 'rgba(18,22,28,0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(60, 0);
    ctx.lineTo(114, 18);
    ctx.stroke();

    ctx.fillStyle = '#12161c';
    for (const hr of [68, 84, 100]) {
      ctx.beginPath();
      ctx.arc(hr, -18, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crisp coastal/Euro license plate texture for player and traffic cars.
 */
export function createLicensePlateTexture(plateText: string, accentHex = '#2563eb'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#edf2f7';
  ctx.fillRect(0, 0, 256, 64);

  // Left EU/Apex blue strip
  ctx.fillStyle = accentHex;
  ctx.fillRect(4, 4, 28, 56);
  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.arc(18, 22, 6, 0, Math.PI * 2);
  ctx.fill();

  // Outer dark metallic frame
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px "Oxanium", monospace, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(plateText.slice(0, 9), 144, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Sleek metallic rear emblem/manufacturer badge texture.
 */
export function createCarBadgeTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 192, 48);

  // Subtle metallic bevel pill emblem
  const grad = ctx.createLinearGradient(0, 6, 0, 42);
  grad.addColorStop(0, '#f8fafc');
  grad.addColorStop(0.5, '#cbd5e1');
  grad.addColorStop(1, '#64748b');
  ctx.fillStyle = grad;
  ctx.font = 'bold 24px "Oxanium", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 4;
  ctx.fillText(label.slice(0, 10), 96, 25);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Physically inspired automotive LED low-beam projector cutoff gobo map for SpotLight.map.
 * Wide horizontal road spread, controlled vertical height, sharp low-beam cutoff line
 * (zero sky bleed), slight right-shoulder step-up for roadside signs, and smooth outer falloff.
 */
export function createHeadlightPatternTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const smoothstep = (edge0: number, edge1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };

  for (let py = 0; py < size; py++) {
    const v = py / (size - 1); // 0 = top (sky), 1 = bottom (near bumper)
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1); // 0 = left, 1 = right
      const dx = (u - 0.5) * 2.0; // -1..1 horizontal

      // Slight right-shoulder ECE/DOT kick-up for illuminating signs & right curb
      const shoulderStep = smoothstep(-0.08, 0.32, dx) * 0.048;
      // Slight gentle downward arch at far left/right corners
      const cornerDrop = dx * dx * 0.06;
      const cutoffV = 0.49 - shoulderStep + cornerDrop;

      // Razor-controlled upper cutoff (strictly zero light in sky above cutoff)
      const topMask = smoothstep(cutoffV - 0.024, cutoffV + 0.032, v);

      // Soft lower fade near bumper so foreground doesn't whiteout
      const bottomMask = 1.0 - smoothstep(0.76, 0.96, v);

      // Wide elliptical horizontal fan envelope
      const horizMask = 1.0 - smoothstep(0.32, 0.98, Math.abs(dx));

      // Optical projector core hotspot positioned just below the cutoff line
      const dyHot = (v - (cutoffV + 0.075)) / 0.14;
      const dxHot = dx / 0.34;
      const hotspot = Math.exp(-(dxHot * dxHot + dyHot * dyHot));

      // Secondary wide low-beam road carpet wash
      const dyWide = (v - (cutoffV + 0.15)) / 0.24;
      const dxWide = dx / 0.72;
      const wideWash = Math.exp(-(dxWide * dxWide + dyWide * dyWide));

      // Combine with strict circular cone-edge mask so zero texture border artifacts occur
      const rEdge = Math.hypot(dx, (v - 0.5) * 2.0);
      const circleMask = 1.0 - smoothstep(0.84, 0.99, rEdge);

      const intensity =
        (wideWash * 0.56 + hotspot * 0.62) * topMask * bottomMask * horizMask * circleMask;

      // Subtle cool-white LED core (slightly warmer amber-white near far fringe)
      const val = Math.max(0, Math.min(1, intensity));
      const idx = (py * size + px) * 4;
      d[idx] = Math.round(val * 246);
      d[idx + 1] = Math.round(val * 250);
      d[idx + 2] = Math.round(val * 255);
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
