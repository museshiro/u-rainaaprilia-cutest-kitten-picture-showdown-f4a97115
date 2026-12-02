// Nap in the Mitten — a tiny kitten asleep in a knitted mitten.
// Pure Node.js stdlib (node:fs, node:zlib). No network, no dependencies,
// no file reads. Draws a 1024x1024 flat-vector illustration with soft
// shading and writes it to /output/entry.png.

import * as fs from "node:fs";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const SS = 2; // supersampling factor for smooth edges
const SW = W * SS;
const SH = H * SS;
const buf = new Uint8Array(SW * SH * 3);

type RGB = [number, number, number];

function hex(h: string): RGB {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mix(c1: RGB, c2: RGB, t: number): RGB {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

// Blend one supersampled pixel.
function px(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= SW || y >= SH || a <= 0) return;
  const i = (y * SW + x) * 3;
  if (a >= 1) {
    buf[i] = c[0];
    buf[i + 1] = c[1];
    buf[i + 2] = c[2];
    return;
  }
  const ia = 1 - a;
  buf[i] = Math.round(buf[i] * ia + c[0] * a);
  buf[i + 1] = Math.round(buf[i + 1] * ia + c[1] * a);
  buf[i + 2] = Math.round(buf[i + 2] * ia + c[2] * a);
}

function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB, a = 1): void {
  const sx0 = Math.max(0, Math.floor(x0 * SS));
  const sy0 = Math.max(0, Math.floor(y0 * SS));
  const sx1 = Math.min(SW, Math.ceil(x1 * SS));
  const sy1 = Math.min(SH, Math.ceil(y1 * SS));
  for (let y = sy0; y < sy1; y++) {
    for (let x = sx0; x < sx1; x++) px(x, y, c, a);
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGB, a = 1): void {
  const sx0 = Math.max(0, Math.floor((cx - rx) * SS));
  const sx1 = Math.min(SW - 1, Math.ceil((cx + rx) * SS));
  const sy0 = Math.max(0, Math.floor((cy - ry) * SS));
  const sy1 = Math.min(SH - 1, Math.ceil((cy + ry) * SS));
  const rxs = rx * SS;
  const rys = ry * SS;
  const cxs = cx * SS;
  const cys = cy * SS;
  for (let y = sy0; y <= sy1; y++) {
    const dy = (y + 0.5 - cys) / rys;
    const d2 = 1 - dy * dy;
    if (d2 < 0) continue;
    const dx = rxs * Math.sqrt(d2);
    const xa = Math.max(sx0, Math.ceil(cxs - dx));
    const xb = Math.min(sx1, Math.floor(cxs + dx));
    for (let x = xa; x <= xb; x++) px(x, y, c, a);
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB, a = 1): void {
  fillEllipse(cx, cy, r, r, c, a);
}

// Scanline polygon fill. pts are [x, y] in 1024-space.
function fillPoly(pts: [number, number][], c: RGB, a = 1): void {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const y0 = Math.max(0, Math.floor(minY * SS));
  const y1 = Math.min(SH - 1, Math.ceil(maxY * SS));
  const n = pts.length;
  for (let y = y0; y <= y1; y++) {
    const yy = (y + 0.5) / SS;
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x1, y1p] = pts[i];
      const [x2, y2p] = pts[(i + 1) % n];
      if ((y1p <= yy && y2p > yy) || (y2p <= yy && y1p > yy)) {
        const t = (yy - y1p) / (y2p - y1p);
        xs.push(x1 + t * (x2 - x1));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k] * SS));
      const xb = Math.min(SW - 1, Math.floor(xs[k + 1] * SS));
      for (let x = xa; x <= xb; x++) px(x, y, c, a);
    }
  }
}

type Pt = [number, number];

function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 28): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

function quad(p0: Pt, p1: Pt, p2: Pt, steps = 20): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ]);
  }
  return out;
}

// Stroke a polyline by stamping circles; width may taper via widthFn(t).
// Points are subdivided so stamps overlap and the stroke stays solid.
function strokePath(pts: Pt[], width: number, c: RGB, a = 1, widthFn?: (t: number) => number): void {
  const dense: Pt[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(dist / 1.5));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      dense.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
    }
  }
  dense.push(pts[pts.length - 1]);
  const total = dense.length - 1;
  for (let i = 0; i < dense.length; i++) {
    const t = total === 0 ? 0 : i / total;
    const w = widthFn ? widthFn(t) : width;
    fillCircle(dense[i][0], dense[i][1], w / 2, c, a);
  }
}

// Soft radial glow: per-pixel falloff inside a bounding box.
function radialGlow(cx: number, cy: number, r: number, c: RGB, peak: number): void {
  const x0 = Math.max(0, Math.floor((cx - r) * SS));
  const x1 = Math.min(SW - 1, Math.ceil((cx + r) * SS));
  const y0 = Math.max(0, Math.floor((cy - r) * SS));
  const y1 = Math.min(SH - 1, Math.ceil((cy + r) * SS));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = (x + 0.5) / SS - cx;
      const dy = (y + 0.5) / SS - cy;
      const d = Math.sqrt(dx * dx + dy * dy) / r;
      if (d >= 1) continue;
      const f = (1 - d * d) * peak;
      px(x, y, c, f);
    }
  }
}

// ---------------------------------------------------------------- palette
const WALL_TOP = hex("#fbeed3");
const WALL_BOT = hex("#f2d6a8");
const GLOW = hex("#fff6d8");
const FLOOR_A = hex("#c9905e");
const FLOOR_B = hex("#d3a271");
const FLOOR_LINE = hex("#a96f42");
const MITTEN = hex("#cf5346");
const MITTEN_DARK = hex("#b8433a");
const MITTEN_LIGHT = hex("#dd6a58");
const MITTEN_SHADOW = hex("#7e2f26");
const CUFF = hex("#f8eeda");
const CUFF_RIB = hex("#e0c795");
const FUR = hex("#f3c489");
const FUR_LIGHT = hex("#fbe0b4");
const FUR_DARK = hex("#d99a55");
const FUR_DEEP = hex("#c07f3e");
const NOSE = hex("#e88a8a");
const INNER_EAR = hex("#f2a0a0");
const YARN = hex("#d84a38");
const YARN_DARK = hex("#a92f22");
const BLUSH = hex("#f0a0a0");
const WHISKER = hex("#fff6e0");
const HEART = hex("#f28b8b");

// ---------------------------------------------------------------- background
function drawBackground(): void {
  // Warm vertical wall gradient.
  for (let y = 0; y < SH; y++) {
    const t = y / SH;
    const c = mix(WALL_TOP, WALL_BOT, Math.pow(t, 1.15));
    for (let x = 0; x < SW; x++) px(x, y, c, 1);
  }
  // Morning sun glow, upper left.
  radialGlow(170, 130, 430, GLOW, 0.85);
  radialGlow(170, 130, 220, hex("#fffdf0"), 0.7);
  // Soft diagonal sunbeam.
  fillPoly(
    [
      [0, 60],
      [430, 0],
      [700, 0],
      [180, 760],
      [0, 760],
    ],
    hex("#fff8e2"),
    0.10
  );
  // Wooden floor.
  fillRect(0, 762, W, H, FLOOR_A);
  const plankTops = [762, 832, 902, 968];
  for (let i = 0; i < plankTops.length; i++) {
    const y0 = plankTops[i];
    const y1 = i + 1 < plankTops.length ? plankTops[i + 1] : H;
    fillRect(0, y0, W, y1, i % 2 === 0 ? FLOOR_A : FLOOR_B);
    fillRect(0, y0, W, y0 + 4, FLOOR_LINE, 0.85);
  }
  // Plank joints.
  fillRect(300, 832, 304, 902, FLOOR_LINE, 0.7);
  fillRect(700, 762, 704, 832, FLOOR_LINE, 0.7);
  fillRect(520, 902, 524, 968, FLOOR_LINE, 0.7);
  fillRect(180, 968, 184, H, FLOOR_LINE, 0.7);
  // Soft contact shadow under the mitten + yarn.
  fillEllipse(505, 905, 300, 34, hex("#8a5a30"), 0.28);
  fillEllipse(795, 928, 95, 20, hex("#8a5a30"), 0.25);
}

// ---------------------------------------------------------------- knit helpers
// One little "V" knit stitch.
function stitch(cx: number, cy: number, s: number, c: RGB, a: number): void {
  strokePath(
    [
      [cx - s * 0.55, cy - s * 0.35],
      [cx, cy + s * 0.4],
      [cx + s * 0.55, cy - s * 0.35],
    ],
    s * 0.22,
    c,
    a
  );
}

// ---------------------------------------------------------------- mitten
function drawMitten(): void {
  // Main body: domed mitten, thumb bulge on the left.
  const body: Pt[] = [
    ...cubic([348, 820], [326, 640], [352, 460], [468, 412], 22),
    ...cubic([468, 412], [592, 378], [672, 462], [680, 600], 22).slice(1),
    ...cubic([680, 600], [686, 700], [676, 780], [652, 820], 16).slice(1),
    [348, 820],
  ];
  fillPoly(body, MITTEN);
  // Soft top-light on the mitten.
  fillEllipse(500, 520, 130, 150, MITTEN_LIGHT, 0.35);
  // Thumb: a small distinct thumb sticking out low on the left, with a notch.
  const thumb: Pt[] = [
    ...cubic([352, 596], [296, 606], [276, 664], [296, 722], 18),
    ...cubic([296, 722], [308, 754], [340, 750], [356, 712], 14).slice(1),
    ...cubic([356, 712], [368, 668], [366, 628], [352, 596], 14).slice(1),
  ];
  fillPoly(thumb, MITTEN);
  fillEllipse(322, 668, 22, 44, MITTEN_LIGHT, 0.3);
  // Notch shadow between thumb and body.
  strokePath(cubic([356, 600], [364, 650], [362, 700], [352, 736], 16), 7, MITTEN_DARK, 0.55);
  // Knit stitches across the body.
  for (let row = 0; row < 9; row++) {
    const y = 462 + row * 38;
    const off = row % 2 === 0 ? 0 : 17;
    for (let col = 0; col < 8; col++) {
      const x = 390 + off + col * 34;
      if (x > 644) continue;
      // Skip stitches where the kitten's head/body will cover them.
      if (y < 560 && x > 380 && x < 620) continue;
      stitch(x, y, 17, MITTEN_DARK, 0.62);
      stitch(x + 3, y + 3, 17, MITTEN_LIGHT, 0.3);
    }
  }
  // A cable twist down the right side.
  strokePath(cubic([640, 470], [622, 560], [656, 660], [636, 760], 30), 10, MITTEN_DARK, 0.45);
  strokePath(cubic([640, 470], [622, 560], [656, 660], [636, 760], 30), 4, MITTEN_LIGHT, 0.4);
  // Dark opening of the mitten (the mouth the kitten sleeps in).
  fillEllipse(505, 486, 178, 66, MITTEN_SHADOW);
  fillEllipse(505, 480, 158, 54, hex("#96402f"));
}

// ---------------------------------------------------------------- kitten
function drawKitten(): void {
  // Tail: hangs down outside the mitten on the right, tip curled.
  const tailPts = cubic([618, 660], [690, 700], [706, 780], [678, 836], 30);
  strokePath(tailPts, 50, FUR, 1, (t) => 50 - 22 * t);
  const tailTip = tailPts[tailPts.length - 1];
  fillCircle(tailTip[0], tailTip[1], 14, FUR_LIGHT);
  // Tail stripes.
  strokePath(cubic([656, 700], [682, 736], [692, 772], [690, 806], 20), 8, FUR_DARK, 0.9);
  strokePath(cubic([668, 736], [686, 762], [690, 790], [686, 812], 16), 7, FUR_DARK, 0.85);

  // Curled body: a warm ball tucked into the mitten mouth.
  fillEllipse(500, 585, 168, 118, FUR);
  fillEllipse(468, 612, 104, 72, FUR_LIGHT, 0.9);
  // Back stripes on the curled haunch, following the body's curve.
  strokePath(quad([386, 536], [416, 500], [468, 490], 16), 9, FUR_DARK, 0.85);
  strokePath(quad([392, 574], [428, 542], [478, 530], 16), 9, FUR_DARK, 0.8);

  // Ears (behind the head): wide, tall, clearly feline.
  const earL: Pt[] = [
    ...quad([386, 402], [372, 330], [402, 306], 14),
    ...quad([402, 306], [440, 332], [466, 398], 12).slice(1),
  ];
  const earR: Pt[] = [
    ...quad([578, 402], [592, 330], [562, 306], 14),
    ...quad([562, 306], [524, 332], [498, 398], 12).slice(1),
  ];
  fillPoly(earL, FUR);
  fillPoly(earR, FUR);
  fillPoly(
    [
      ...quad([400, 390], [392, 342], [410, 326], 10),
      ...quad([410, 326], [432, 344], [448, 388], 8).slice(1),
    ],
    INNER_EAR
  );
  fillPoly(
    [
      ...quad([564, 390], [572, 342], [554, 326], 10),
      ...quad([554, 326], [532, 344], [516, 388], 8).slice(1),
    ],
    INNER_EAR
  );

  // Head.
  fillEllipse(482, 446, 140, 116, FUR);
  fillEllipse(482, 472, 100, 72, FUR_LIGHT, 0.85);
  // Forehead stripes, kept inside the head outline.
  strokePath(quad([452, 372], [460, 388], [464, 402], 10), 8, FUR_DARK, 0.9);
  strokePath(quad([482, 368], [482, 386], [482, 400], 10), 8, FUR_DARK, 0.9);
  strokePath(quad([512, 372], [504, 388], [500, 402], 10), 8, FUR_DARK, 0.9);

  // Closed, contented eyes (peaceful sleeping curves).
  strokePath(quad([414, 448], [432, 462], [450, 448], 14), 7, FUR_DEEP, 1);
  strokePath(quad([514, 448], [532, 462], [550, 448], 14), 7, FUR_DEEP, 1);
  // Tiny lashes.
  strokePath([[420, 458], [414, 468]], 4, FUR_DEEP, 0.9);
  strokePath([[544, 458], [550, 468]], 4, FUR_DEEP, 0.9);

  // Pink nose + little mouth.
  fillPoly(
    [
      [468, 482],
      [496, 482],
      [482, 500],
    ],
    NOSE
  );
  fillCircle(482, 486, 7, NOSE);
  strokePath(quad([482, 500], [472, 512], [462, 508], 10), 5, FUR_DEEP, 0.95);
  strokePath(quad([482, 500], [492, 512], [502, 508], 10), 5, FUR_DEEP, 0.95);

  // Blush.
  fillEllipse(408, 498, 22, 13, BLUSH, 0.4);
  fillEllipse(556, 498, 22, 13, BLUSH, 0.4);

  // Whiskers, in a warm tan that reads on light fur.
  for (const [x0, y0, x1, y1] of [
    [392, 486, 326, 470],
    [394, 500, 330, 500],
    [396, 512, 338, 530],
    [572, 486, 638, 470],
    [570, 500, 634, 500],
    [568, 512, 626, 530],
  ] as [number, number, number, number][]) {
    strokePath([[x0, y0], [x1, y1]], 4.5, hex("#c9a06a"), 0.9);
  }

  // Front paw draped over the mitten's front right edge.
  fillEllipse(652, 668, 36, 27, FUR_LIGHT);
  strokePath([[642, 680], [642, 692]], 4, FUR_DARK, 0.8);
  strokePath([[654, 682], [654, 694]], 4, FUR_DARK, 0.8);
  // Little paw tucked under the chin.
  fillEllipse(424, 544, 32, 21, FUR_LIGHT);
  strokePath([[416, 554], [416, 564]], 4, FUR_DARK, 0.75);
  strokePath([[428, 555], [428, 565]], 4, FUR_DARK, 0.75);
}

// ---------------------------------------------------------------- cuff + yarn
function drawCuff(): void {
  // Cream ribbed cuff across the mitten's lower front, rounded corners.
  const cuff: Pt[] = [
    [352, 800],
    [648, 800],
    ...cubic([648, 800], [668, 830], [666, 872], [646, 892], 12).slice(1),
    [354, 892],
    ...cubic([354, 892], [334, 872], [332, 830], [352, 800], 12).slice(1),
  ];
  fillPoly(cuff, CUFF);
  // Rib lines.
  for (let i = 0; i < 11; i++) {
    const x = 372 + i * 26;
    strokePath(
      [
        [x, 804],
        [x - 4, 890],
      ],
      7,
      CUFF_RIB,
      0.8
    );
  }
  // Cuff top + bottom edge shading.
  fillRect(348, 800, 652, 812, hex("#fffaf0"), 0.8);
  fillRect(340, 884, 660, 896, CUFF_RIB, 0.5);
}

function drawYarn(): void {
  // Loose strand curving from the ball to the mitten.
  strokePath(cubic([742, 912], [690, 940], [640, 928], [600, 900], 26), 6, YARN_DARK, 0.95);
  // Ball of red yarn.
  fillCircle(800, 892, 54, YARN);
  fillEllipse(782, 872, 34, 22, hex("#e8604a"), 0.8);
  // Wound strands across the ball.
  strokePath(quad([752, 862], [790, 884], [838, 868], 18), 7, YARN_DARK, 0.85);
  strokePath(quad([750, 892], [796, 912], [846, 894], 18), 7, YARN_DARK, 0.85);
  strokePath(quad([762, 922], [800, 936], [836, 920], 16), 6, YARN_DARK, 0.8);
  strokePath(quad([786, 842], [806, 880], [800, 922], 16), 6, YARN_DARK, 0.7);
}

// Small floating hearts + dust motes in the sunbeam.
function drawAccents(): void {
  const heart = (cx: number, cy: number, s: number, a: number): void => {
    const left: Pt[] = [
      ...cubic([cx, cy + s * 0.9], [cx - s * 1.1, cy + s * 0.1], [cx - s * 0.7, cy - s * 0.7], [cx, cy - s * 0.15], 14),
      ...cubic([cx, cy - s * 0.15], [cx + s * 0.7, cy - s * 0.7], [cx + s * 1.1, cy + s * 0.1], [cx, cy + s * 0.9], 14).slice(1),
    ];
    fillPoly(left, HEART, a);
  };
  heart(712, 330, 20, 0.9);
  heart(756, 396, 13, 0.75);
  fillCircle(250, 300, 5, hex("#fff8dc"), 0.8);
  fillCircle(300, 210, 4, hex("#fff8dc"), 0.7);
  fillCircle(150, 420, 4, hex("#fff8dc"), 0.6);
}

// ---------------------------------------------------------------- PNG encode
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function encodePNG(): Buffer {
  // Downsample the 2x supersampled buffer to 1024x1024 RGB rows.
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    const rowOff = y * (1 + W * 3);
    raw[rowOff] = 0; // filter: None
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) {
          const i = (((y * SS + dy) * SW + (x * SS + dx)) * 3);
          r += buf[i];
          g += buf[i + 1];
          b += buf[i + 2];
        }
      }
      const o = rowOff + 1 + x * 3;
      raw[o] = Math.round(r / (SS * SS));
      raw[o + 1] = Math.round(g / (SS * SS));
      raw[o + 2] = Math.round(b / (SS * SS));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------- main
function main(): void {
  drawBackground();
  drawMitten();
  drawKitten();
  drawCuff();
  drawYarn();
  drawAccents();
  const png = encodePNG();
  fs.mkdirSync("/output", { recursive: true });
  fs.writeFileSync("/output/entry.png", png);
  console.log(`wrote /output/entry.png ${png.length} bytes ${W}x${H}`);
}

main();
