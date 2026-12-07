// News-image REBUILD: draws the 6 December 2026 world-news front page
// (1024x1024 PNG). Node 22+, standard library only, no network. The program
// draws every pixel itself (proportional bitmap font + PNG encoder below)
// and writes /output/entry.png (or $MAKEFUN_OUTPUT_DIR/entry.png).
// Deterministic: two runs write identical bytes. Guard: the PNG must be
// 1024x1024 and at most 1 MiB or the program exits 1 without writing.
//
// Rebuild of v1 (submission 01a248f3, entry #85). v1 carried the F1 Abu Dhabi
// GP and WCC Game 10 as PREVIEWS because neither had run yet when v1 was
// built. Both results are now in, and both were dramatic, so this rebuild
// replaces those two preview cards with RESULT cards. Everything else keeps
// v1's four verified hard stories. No 7 December news enters.
//
// Stories — all verified 6 December 2026 (per-story source notes):
//  1. SpaceX Falcon 9 launches NROL-132 from Vandenberg, 5 Dec 21:00 UTC
//     = 6 Dec 04:00 WIB; 16th batch of NRO proliferated-architecture spy
//     satellites; booster B1088 lands on drone ship OCISLY; NRO confirms
//     deployment; 81st Vandenberg launch of 2026.
//     (Spaceflight Now, SpaceX, spacelaunchnow.app — verified for v1)
//  2. Beirut clashes enter their sixth day; Hezbollah supporters keep
//     protesting the explosives-case referral; 100 security staff hurt in
//     total (cumulative figure, per PM Salam, updated 6 Dec).
//     (The Times, MTV via nextnews24, Al Jazeera — verified for v1)
//  3. Finland marks Independence Day: President Stubb hosts ~1,700 guests
//     at the palace reception; torchlight procession in Helsinki.
//     (presidentti.fi — Office of the President of Finland — verified for v1)
//  4. F1 Abu Dhabi GP RESULT, 6 Dec, Yas Marina, 58 laps: Max Verstappen
//     (Red Bull) wins his 5th race of the season and 6th Abu Dhabi win,
//     passing Oscar Piastri (McLaren) on lap 57 at Turn 9, by +1.672s.
//     Top 5: VER 1:27:36.635, PIA +1.672, Antonelli +2.315, Russell
//     +9.533, Norris +13.790 (demoted P4 to P5 by a 5-sec penalty, lap 57).
//     Constructors: Red Bull and McLaren started TIED 456-456; final
//     Red Bull 485, McLaren 484 — Red Bull takes P3 by ONE point.
//     (Caveat: McLaren filed notice of intention to appeal the final
//     classification, so the card says "edges" and gives the points.)
//     (formula1.com, grandprix.com, autosport.com — verified 7 Dec 11:15 WIB)
//  5. World Chess Championship Game 10 RESULT, 6 Dec, Geneva: DRAW in
//     43 moves (Petroff Defence, Nimzowitsch Attack C42). Gukesh (White,
//     champion) sacrificed the exchange (17.Ng5), was objectively winning
//     for the first time in the match, but missed the one winning move
//     25.a4!! (played 25.f4 instead); Sindarov survived, the game ended
//     in perpetual check. Match score: Sindarov 6-4 Gukesh, 4 games left
//     (first to 7.5). (chess.com, chessworld.net — verified 7 Dec 11:15 WIB)
//  6. IRGC claims five oil tankers caught fire in the Strait of Hormuz,
//     first reported 6 Dec 00:34 CET; UKMTO confirms a tanker hit by a
//     projectile 18 nm east of Fujairah (fire out, crew safe); AP could
//     not independently verify the IRGC claim. (CDS News, Reuters/UKMTO,
//     AP — verified for v1)
//
// Typography change vs v1: the 5x7 bitmap font is now PROPORTIONAL — each
// glyph advances only as far as its ink reaches plus one unit of space,
// instead of a fixed 6 units. Same glyphs, tighter setting, closer to a
// typeset newspaper. The change is contained in glyphAdvance/drawChar;
// wrap() and all overflow checks measure with the same function, so a
// layout that passes here cannot overflow in the render.

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;
const MAX_BYTES = 1048576;

// ---- palette (warm paper, navy ink) ----
const PAPER: RGB = [250, 246, 238];
const INK: RGB = [22, 35, 63];
const GOLD: RGB = [201, 162, 39];
const GREY: RGB = [90, 90, 90];
const LIGHT_GREY: RGB = [180, 175, 165];
const CRIMSON: RGB = [165, 30, 30];
const TEAL: RGB = [42, 157, 143];
const SAFFRON: RGB = [214, 110, 45];
const BLUE: RGB = [46, 95, 163];
const PURPLE: RGB = [108, 79, 161];
const WHITE: RGB = [255, 255, 255];
const DARK: RGB = [40, 40, 40];
const ORANGE: RGB = [232, 120, 40];

type RGB = [number, number, number];

// ---- CRC32 (PNG chunk checksums) ----
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

// Encode an RGB buffer as a PNG (color type 2, 8-bit, filter 0 per row).
function pngEncode(rgb: Buffer, w: number, h: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    rgb.copy(raw, y * (1 + w * 3) + 1, y * w * 3, (y + 1) * w * 3);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- 5x7 bitmap font: each glyph is 7 rows of 5 bits (MSB = left column) ----
const GLYPHS: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 6, 8, 16, 31], '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  a: [0, 0, 14, 1, 15, 17, 15], b: [16, 16, 30, 17, 17, 17, 30],
  c: [0, 0, 14, 17, 16, 17, 14], d: [1, 1, 15, 17, 17, 17, 15],
  e: [0, 0, 14, 17, 31, 16, 14], f: [6, 9, 8, 30, 8, 8, 8],
  g: [0, 15, 17, 17, 15, 1, 14], h: [16, 16, 30, 17, 17, 17, 17],
  i: [4, 0, 12, 4, 4, 4, 14], j: [2, 0, 6, 2, 2, 18, 12],
  k: [16, 16, 18, 20, 24, 20, 18], l: [12, 4, 4, 4, 4, 4, 14],
  m: [0, 0, 26, 21, 21, 21, 21], n: [0, 0, 30, 17, 17, 17, 17],
  o: [0, 0, 14, 17, 17, 17, 14], p: [0, 0, 30, 17, 30, 16, 16],
  q: [0, 0, 15, 17, 15, 1, 1], r: [0, 0, 22, 25, 16, 16, 16],
  s: [0, 0, 15, 16, 14, 1, 30], t: [8, 8, 28, 8, 8, 9, 6],
  u: [0, 0, 17, 17, 17, 19, 13], v: [0, 0, 17, 17, 17, 10, 4],
  w: [0, 0, 17, 21, 21, 21, 10], x: [0, 0, 17, 10, 4, 10, 17],
  y: [0, 0, 17, 17, 15, 1, 14], z: [0, 0, 31, 2, 4, 8, 31],
  ' ': [0, 0, 0, 0, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12],
  ',': [0, 0, 0, 0, 12, 4, 8], '-': [0, 0, 0, 14, 0, 0, 0],
  "'": [4, 4, 8, 0, 0, 0, 0], '!': [4, 4, 4, 4, 4, 0, 4],
  '?': [14, 17, 1, 2, 4, 0, 4], ':': [0, 12, 12, 0, 12, 12, 0],
  ';': [0, 12, 12, 0, 12, 4, 8], '(': [2, 4, 8, 8, 8, 4, 2],
  ')': [8, 4, 2, 2, 2, 4, 8], '/': [1, 2, 2, 4, 8, 8, 16],
  '%': [25, 26, 2, 4, 8, 22, 19], '+': [0, 4, 4, 31, 4, 4, 0],
  '=': [0, 0, 31, 0, 31, 0, 0], _: [0, 0, 0, 0, 0, 0, 31],
  '*': [0, 21, 14, 31, 14, 21, 0], '<': [2, 4, 8, 16, 8, 4, 2],
  '>': [8, 4, 2, 1, 2, 4, 8], $: [4, 15, 20, 14, 5, 30, 4],
};

// ---- proportional metrics: a glyph's ink span, in columns ----
// leftmost/rightmost set column over the 7 rows; advance = ink width + 1
// unit of space. A blank glyph (space) advances 3 units.
function glyphSpan(ch: string): [number, number] {
  const g = GLYPHS[ch];
  if (!g) throw new Error(`no glyph for ${JSON.stringify(ch)}`);
  let lo = 5;
  let hi = -1;
  for (const row of g) {
    for (let col = 0; col < 5; col++) {
      if ((row >> (4 - col)) & 1) {
        if (col < lo) lo = col;
        if (col > hi) hi = col;
      }
    }
  }
  return [lo, hi];
}

function glyphAdvance(ch: string): number {
  if (ch === ' ') return 3;
  const [lo, hi] = glyphSpan(ch);
  if (hi < 0) return 3;
  return hi - lo + 2; // ink width + 1 unit of trailing space
}

// ---- canvas ----
class Canvas {
  buf: Buffer;
  w: number;
  h: number;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 3);
    this.fillRect(0, 0, w, h, bg);
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0]!;
    this.buf[i + 1] = c[1]!;
    this.buf[i + 2] = c[2]!;
  }
  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(this.w, Math.round(x + w));
    const y1 = Math.min(this.h, Math.round(y + h));
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) this.set(xx, yy, c);
    }
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, width: number): void {
    this.fillRect(x, y, w, width, c);
    this.fillRect(x, y + h - width, w, width, c);
    this.fillRect(x, y, width, h, c);
    this.fillRect(x + w - width, y, width, h, c);
  }
  hline(x: number, y: number, w: number, c: RGB, width = 1): void {
    this.fillRect(x, y - Math.floor(width / 2), w, width, c);
  }
  vline(x: number, y: number, h: number, c: RGB, width = 1): void {
    this.fillRect(x - Math.floor(width / 2), y, width, h, c);
  }
  // Thick line: square brush stepped along Bresenham. Coordinates are rounded
  // to integers first: with fractional endpoints the x===x1 test never fires.
  line(x0: number, y0: number, x1: number, y1: number, c: RGB, width = 1): void {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    let x = x0;
    let y = y0;
    const r = Math.floor(width / 2);
    for (;;) {
      this.fillRect(x - r, y - r, width, width, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  }
  disc(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      const dy = y - cy;
      const dx = Math.sqrt(Math.max(0, r * r - dy * dy));
      for (let x = Math.ceil(cx - dx); x <= Math.floor(cx + dx); x++) this.set(x, y, c);
    }
  }
  ring(cx: number, cy: number, r: number, c: RGB, width: number): void {
    for (let y = Math.floor(cy - r - width); y <= Math.ceil(cy + r + width); y++) {
      for (let x = Math.floor(cx - r - width); x <= Math.ceil(cx + r + width); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d >= r - width / 2 && d <= r + width / 2) this.set(x, y, c);
      }
    }
  }
  // Even-odd scanline fill (works for the convex polygons used here).
  polygon(pts: [number, number][], c: RGB): void {
    const ys = pts.map((p) => p[1]);
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(this.h - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i]!;
        const [bx, by] = pts[(i + 1) % pts.length]!;
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil(xs[k]!); x <= Math.floor(xs[k + 1]!); x++) this.set(x, y, c);
      }
    }
  }
  // ---- proportional text ----
  // Width of a string in pixels at a scale: sum of per-glyph advances.
  textWidth(text: string, scale: number): number {
    let w = 0;
    for (const ch of text) w += glyphAdvance(ch) * scale;
    return w;
  }
  drawChar(x: number, y: number, ch: string, scale: number, c: RGB): number {
    const g = GLYPHS[ch];
    if (!g) throw new Error(`no glyph for ${JSON.stringify(ch)}`);
    if (ch === ' ') return glyphAdvance(ch) * scale;
    const [lo] = glyphSpan(ch);
    for (let r = 0; r < 7; r++) {
      const row = g[r]!;
      for (let col = 0; col < 5; col++) {
        if ((row >> (4 - col)) & 1) {
          this.fillRect(x + (col - lo) * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    return glyphAdvance(ch) * scale;
  }
  drawText(x: number, y: number, text: string, scale: number, c: RGB): void {
    let cx = x;
    for (const ch of text) cx += this.drawChar(cx, y, ch, scale, c);
  }
  drawTextCentered(cx: number, y: number, text: string, scale: number, c: RGB): void {
    this.drawText(cx - Math.floor(this.textWidth(text, scale) / 2), y, text, scale, c);
  }
  wrap(text: string, maxW: number, scale: number): string[] {
    const lines: string[] = [];
    let cur = '';
    for (const word of text.split(' ')) {
      const trial = cur ? `${cur} ${word}` : word;
      if (this.textWidth(trial, scale) <= maxW) {
        cur = trial;
      } else {
        if (cur) lines.push(cur);
        cur = word;
      }
    }
    if (cur) lines.push(cur);
    return lines;
  }
}

// One story block: kicker, headline (up to maxHeadLines), summary (up to
// maxSumLines). Throws on overflow so a broken layout never ships.
function drawBlock(
  cv: Canvas, x: number, y: number, maxW: number,
  kicker: string, kickerColor: RGB,
  headline: string, headlineScale: number,
  summary: string, summaryScale: number,
  maxHeadLines: number, maxSumLines: number,
): number {
  cv.drawText(x, y, kicker, 2, kickerColor);
  y += 30;
  const hl = cv.wrap(headline, maxW, headlineScale);
  if (hl.length > maxHeadLines) throw new Error(`headline overflow: ${headline} -> ${hl.length} lines`);
  for (const line of hl) {
    cv.drawText(x, y, line, headlineScale, INK);
    y += headlineScale * 7 + 6;
  }
  y += 4;
  const sl = cv.wrap(summary, maxW, summaryScale);
  if (sl.length > maxSumLines) throw new Error(`summary overflow: ${summary} -> ${sl.length} lines`);
  for (const line of sl) {
    cv.drawText(x, y, line, summaryScale, DARK);
    y += summaryScale * 7 + 5;
  }
  return y;
}

// ---- icons (simple shapes, drawn in the story's accent color) ----
function iconRocket(cv: Canvas, x: number, y: number, s: number, c: RGB): void {
  const cx = x + s / 2;
  // flame
  cv.polygon([[cx - s * 0.10, y + s * 0.82], [cx + s * 0.10, y + s * 0.82], [cx, y + s * 0.98]], ORANGE);
  // body
  cv.fillRect(cx - s * 0.13, y + s * 0.22, s * 0.26, s * 0.60, c);
  // nose
  cv.polygon([[cx - s * 0.13, y + s * 0.22], [cx + s * 0.13, y + s * 0.22], [cx, y + s * 0.02]], c);
  // fins
  cv.polygon([[cx - s * 0.13, y + s * 0.62], [cx - s * 0.30, y + s * 0.84], [cx - s * 0.13, y + s * 0.84]], c);
  cv.polygon([[cx + s * 0.13, y + s * 0.62], [cx + s * 0.30, y + s * 0.84], [cx + s * 0.13, y + s * 0.84]], c);
  // window
  cv.disc(cx, y + s * 0.40, s * 0.07, WHITE);
  cv.ring(cx, y + s * 0.40, s * 0.07, c, 2);
  // stars
  cv.disc(x + s * 0.08, y + s * 0.12, 3, GOLD);
  cv.disc(x + s * 0.92, y + s * 0.28, 3, GOLD);
  cv.disc(x + s * 0.86, y + s * 0.06, 2, GOLD);
}

function iconExclaim(cv: Canvas, x: number, y: number, s: number, c: RGB): void {
  const cx = x + s / 2;
  const cy = y + s / 2;
  // alert disc
  cv.disc(cx, cy, s * 0.44, c);
  cv.ring(cx, cy, s * 0.44, WHITE, 2);
  // exclamation mark: bar + dot
  cv.fillRect(cx - s * 0.06, cy - s * 0.26, s * 0.12, s * 0.30, WHITE);
  cv.disc(cx, cy + s * 0.24, s * 0.07, WHITE);
}

function iconFinlandFlag(cv: Canvas, x: number, y: number, s: number): void {
  cv.fillRect(x, y, s, s, WHITE);
  cv.rect(x, y, s, s, BLUE, 3);
  cv.fillRect(x + s * 0.36, y, s * 0.16, s, BLUE);
  cv.fillRect(x, y + s * 0.42, s, s * 0.16, BLUE);
}

function iconCheckers(cv: Canvas, x: number, y: number, s: number): void {
  const n = 4;
  const cell = s / n;
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if ((r + col) % 2 === 0) cv.fillRect(x + col * cell, y + r * cell, cell, cell, INK);
    }
  }
  cv.rect(x, y, s, s, INK, 3);
  cv.vline(x - 4, y, s, INK, 4);
}

function iconChessboard(cv: Canvas, x: number, y: number, s: number): void {
  const n = 4;
  const cell = s / n;
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if ((r + col) % 2 === 0) cv.fillRect(x + col * cell, y + r * cell, cell, cell, PURPLE);
    }
  }
  cv.rect(x, y, s, s, PURPLE, 3);
  // a pawn on the board
  const px = x + s * 0.5;
  const py = y + s * 0.42;
  cv.disc(px, py, s * 0.10, INK);
  cv.polygon([[px - s * 0.16, y + s * 0.78], [px + s * 0.16, y + s * 0.78], [px + s * 0.07, py + s * 0.06], [px - s * 0.07, py + s * 0.06]], INK);
}

function iconFlame(cv: Canvas, x: number, y: number, s: number, c: RGB): void {
  const cx = x + s / 2;
  // outer flame: teardrop
  cv.polygon(
    [[cx - s * 0.30, y + s * 0.90], [cx - s * 0.32, y + s * 0.55],
     [cx, y + s * 0.04], [cx + s * 0.32, y + s * 0.55], [cx + s * 0.30, y + s * 0.90]],
    c,
  );
  // inner flame
  cv.polygon(
    [[cx - s * 0.15, y + s * 0.88], [cx - s * 0.16, y + s * 0.60],
     [cx, y + s * 0.42], [cx + s * 0.16, y + s * 0.60], [cx + s * 0.15, y + s * 0.88]],
    ORANGE,
  );
  cv.disc(cx, y + s * 0.78, s * 0.05, GOLD);
}

function main(): void {
  const cv = new Canvas(W, H, PAPER);
  // double border
  cv.rect(10, 10, W - 20, H - 20, INK, 3);
  cv.rect(18, 18, W - 36, H - 36, INK, 1);

  // ---- masthead ----
  cv.fillRect(28, 28, 968, 124, INK);
  cv.drawTextCentered(512, 40, 'THE WORLD IN ONE DAY', 4, GOLD);
  cv.drawTextCentered(512, 84, 'SUNDAY, 6 DECEMBER 2026', 6, WHITE);

  // tagline
  cv.drawTextCentered(512, 164, 'Six stories that defined the day - from Abu Dhabi to Geneva', 2, GREY);

  // ---- lead story: NROL-132 ----
  cv.fillRect(28, 196, 8, 180, BLUE);
  iconRocket(cv, 884, 212, 96, BLUE);
  const leadEnd = drawBlock(cv, 52, 204, 812,
    'UNITED STATES - SPACE', BLUE,
    'SPACEX LAUNCHES NRO SPY SATELLITES', 3,
    'Falcon 9 lifts off from Vandenberg at 04:00 WIB today with the 16th batch of NRO spy satellites; the booster lands at sea. The NRO confirms deployment - the 81st Vandenberg launch of 2026.', 2,
    1, 3);
  if (leadEnd > 376) throw new Error(`lead overflow: ends ${leadEnd}`);

  cv.hline(28, 390, 968, LIGHT_GREY, 1);

  // ---- 2x2 grid ----
  const cells: {
    x: number; y: number; kicker: string; color: RGB;
    headline: string; summary: string; icon: (cv: Canvas, x: number, y: number, s: number) => void;
  }[] = [
    { x: 28, y: 398, kicker: 'LEBANON - CONFLICT', color: CRIMSON,
      headline: 'BEIRUT CLASHES ENTER SIXTH DAY',
      summary: 'Hezbollah supporters keep protesting over an explosives case; 100 security staff hurt.',
      icon: (c, x, y, s) => iconExclaim(c, x, y, s, CRIMSON) },
    { x: 526, y: 398, kicker: 'FINLAND - EUROPE', color: TEAL,
      headline: 'FINLAND MARKS INDEPENDENCE DAY',
      summary: 'President Stubb hosts 1,700 guests at the palace reception as torchlight fills Helsinki.',
      icon: (c, x, y, s) => iconFinlandFlag(c, x, y, s) },
    { x: 28, y: 607, kicker: 'ABU DHABI - SPORT', color: SAFFRON,
      headline: 'VERSTAPPEN WINS THE FINALE',
      summary: 'Passed Piastri on lap 57 to win by 1.672s; Red Bull edges McLaren 485-484 for third.',
      icon: (c, x, y, s) => iconCheckers(c, x, y, s) },
    { x: 526, y: 607, kicker: 'GENEVA - CHESS', color: PURPLE,
      headline: 'GUKESH MISSES THE WIN',
      summary: 'Draw in 43 moves after the missed 25.a4; Sindarov leads 6-4, four games left.',
      icon: (c, x, y, s) => iconChessboard(c, x, y, s) },
  ];
  for (const cell of cells) {
    cv.fillRect(cell.x, cell.y, 470, 3, cell.color);
    cell.icon(cv, cell.x + 408, cell.y + 14, 56);
    const end = drawBlock(cv, cell.x, cell.y + 14, 392,
      cell.kicker, cell.color, cell.headline, 3, cell.summary, 2, 2, 3);
    if (end > cell.y + 193) throw new Error(`grid overflow: ${cell.headline} ends ${end}, cell ends ${cell.y + 193}`);
  }

  cv.hline(28, 814, 968, LIGHT_GREY, 1);

  // ---- bottom strip: Hormuz tanker fires ----
  cv.fillRect(28, 830, 8, 130, CRIMSON);
  iconFlame(cv, 884, 844, 96, CRIMSON);
  const bottomEnd = drawBlock(cv, 52, 838, 812,
    'STRAIT OF HORMUZ - ENERGY', CRIMSON,
    'IRGC SAYS FIVE TANKERS ON FIRE IN HORMUZ', 3,
    'Iran claims five tankers caught fire; AP could not verify the claim. UKMTO confirms a tanker hit off Fujairah; crew safe.', 2,
    1, 2);
  if (bottomEnd > 960) throw new Error(`bottom overflow: ends ${bottomEnd}`);

  // ---- footer ----
  cv.drawTextCentered(512, 972, 'Sunday 6 December 2026 - the day in six stories', 2, GREY);

  const png = pngEncode(cv.buf, W, H);
  // ---- sealed gate guard: 1024x1024 PNG, at most 1 MiB ----
  if (png.length > MAX_BYTES) {
    throw new Error(`gate: PNG is ${png.length} bytes, must be at most ${MAX_BYTES}`);
  }
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, 'entry.png');
  writeFileSync(outPath, png);
  const sha = createHash('sha256').update(png).digest('hex');
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H}, sha256 ${sha})`);
}

main();
