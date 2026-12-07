// main.ts — "The World in One Day": a newspaper front page summing up
// Sunday 6 December 2026 in six verified stories, drawn from scratch with
// Node stdlib only (no image libraries, no pasted binary). Deterministic:
// the same run always produces the same PNG bytes.
//
// Run: mkdir -p /output && MAKEFUN_OUTPUT_DIR=/output node main.ts
// Output: $MAKEFUN_OUTPUT_DIR/entry.png (1024x1024 RGB PNG, <= 1 MiB)
//
// Stories (all 6 December 2026, verified):
//  - NROL-132: Falcon 9 lifts off from Vandenberg at 04:00 WIB, 16th batch
//    of NRO spy satellites; booster lands at sea; 81st Vandenberg launch.
//  - Beirut: clashes enter sixth day; 100 security staff hurt.
//  - Finland: Independence Day; President Stubb hosts 1,700 guests.
//  - F1 Abu Dhabi: Verstappen wins the finale, passing Piastri on lap 57
//    by 1.672s; Red Bull edges McLaren 485-484 for third.
//  - WCC Game 10: draw in 43 moves after Gukesh missed 25.a4;
//    Sindarov leads 6-4, four games left.
//  - Hormuz: IRGC claims five tankers on fire; AP could not verify;
//    UKMTO confirms one tanker hit off Fujairah; crew safe.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";
import * as crypto from "node:crypto";

// ---------------------------------------------------------------- gate ---
const W = 1024;
const H = 1024;
const MAX_BYTES = 1024 * 1024; // sealed gate: PNG at most 1 MiB

// -------------------------------------------------------------- palette ---
const CREAM: RGB = [247, 243, 232];
const NAVY: RGB = [27, 42, 74];
const INK: RGB = [24, 32, 52];
const GOLD: RGB = [217, 165, 33];
const GREY: RGB = [96, 102, 116];
const BLUE: RGB = [37, 99, 180];
const SKY: RGB = [70, 130, 200];
const RED: RGB = [178, 34, 34];
const TEAL: RGB = [15, 130, 120];
const ORANGE: RGB = [214, 110, 30];
const PURPLE: RGB = [110, 80, 160];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

type RGB = [number, number, number];

// -------------------------------------------------- proportional 5x7 font ---
// Every glyph is 7 rows of '#' (ink) and '.' (empty). A glyph's advance is
// its ink width + 1 unit, so narrow letters (i, l, t) take less room than
// wide ones (m, w) — a proportional font, not a fixed-width grid.
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  a: [".....", ".....", ".###.", "....#", ".####", "#...#", ".###."],
  b: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "####."],
  c: [".....", ".....", ".###.", "#....", "#....", "#....", ".###."],
  d: ["....#", "....#", ".####", "#...#", "#...#", "#...#", ".####"],
  e: [".....", ".....", ".###.", "#...#", "#####", "#....", ".###."],
  f: ["..##.", ".#...", ".#...", "####.", ".#...", ".#...", ".#..."],
  g: [".....", ".####", "#...#", "#...#", ".####", "....#", ".###."],
  h: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "#...#"],
  i: [".....", ".#...", ".....", "##...", ".#...", ".#...", "###.."],
  j: ["...#.", ".....", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  k: ["#....", "#....", "#..#.", "#.#..", "##...", "#.#..", "#..#."],
  l: ["##...", ".#...", ".#...", ".#...", ".#...", ".#...", "###.."],
  m: [".....", ".....", "##.#.", "#.#.#", "#.#.#", "#.#.#", "#.#.#"],
  n: [".....", ".....", "####.", "#...#", "#...#", "#...#", "#...#"],
  o: [".....", ".....", ".###.", "#...#", "#...#", "#...#", ".###."],
  p: [".....", "####.", "#...#", "#...#", "####.", "#....", "#...."],
  q: [".....", ".####", "#...#", "#...#", ".####", "....#", "....#"],
  r: [".....", ".....", "#.##.", "##..#", "#....", "#....", "#...."],
  s: [".....", ".....", ".####", "#....", ".###.", "....#", "####."],
  t: [".#...", ".#...", "####.", ".#...", ".#...", ".#...", "..##."],
  u: [".....", ".....", "#...#", "#...#", "#...#", "#..##", ".##.#"],
  v: [".....", ".....", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  w: [".....", ".....", "#...#", "#...#", "#.#.#", "#.#.#", ".#.#."],
  x: [".....", ".....", "#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
  y: [".....", ".....", "#...#", "#...#", ".####", "....#", ".###."],
  z: [".....", ".....", "#####", "...#.", "..#..", ".#...", "#####"],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "...#.", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".##..", ".##..", ".#..."],
  ";": [".....", ".##..", ".##..", ".....", ".##..", ".##..", ".#..."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  "!": [".#...", ".#...", ".#...", ".#...", ".#...", ".....", ".#..."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "'": [".#...", ".#...", ".#...", ".....", ".....", ".....", "....."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "/": ["....#", "....#", "...#.", "..#..", ".#...", "#....", "#...."],
};

for (const [ch, rows] of Object.entries(FONT)) {
  if (rows.length !== 7) throw new Error(`font: glyph ${ch} has ${rows.length} rows, want 7`);
}

function glyphWidth(ch: string): number {
  if (ch === " ") return 3;
  const rows = FONT[ch];
  if (!rows) return 3; // unknown character: blank, never a box
  let w = 0;
  for (const row of rows) {
    const last = row.lastIndexOf("#");
    if (last + 1 > w) w = last + 1;
  }
  return w;
}

function textWidth(text: string, scale: number): number {
  let total = 0;
  for (const ch of text) total += (glyphWidth(ch) + 1) * scale;
  return total - scale; // no trailing gap after the last glyph
}

function wrapText(text: string, maxWidth: number, scale: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const trial = line === "" ? word : line + " " + word;
    if (textWidth(trial, scale) <= maxWidth || line === "") {
      line = trial;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

// ---------------------------------------------------------------- canvas ---
class Page {
  buf: Buffer;
  constructor() {
    this.buf = Buffer.alloc(W * H * 3);
    for (let i = 0; i < W * H; i++) {
      this.buf[i * 3] = CREAM[0];
      this.buf[i * 3 + 1] = CREAM[1];
      this.buf[i * 3 + 2] = CREAM[2];
    }
  }
  px(x: number, y: number, c: RGB): void {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    const i = (y * W + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }
  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) this.px(xx, yy, c);
    }
  }
  hline(x: number, y: number, w: number, t: number, c: RGB): void {
    this.rect(x, y, w, t, c);
  }
  vline(x: number, y: number, h: number, t: number, c: RGB): void {
    this.rect(x, y, t, h, c);
  }
  frame(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
    this.hline(x, y, w, t, c);
    this.hline(x, y + h - t, w, t, c);
    this.vline(x, y, h, t, c);
    this.vline(x + w - t, y, h, t, c);
  }
  disc(cx: number, cy: number, r: number, c: RGB): void {
    for (let yy = cy - r; yy <= cy + r; yy++) {
      for (let xx = cx - r; xx <= cx + r; xx++) {
        const dx = xx - cx;
        const dy = yy - cy;
        if (dx * dx + dy * dy <= r * r) this.px(xx, yy, c);
      }
    }
  }
  // filled triangle, scanline rasterised
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    for (let y = minY; y <= maxY; y++) {
      const xs: number[] = [];
      for (const [ax, ay, bx, by] of [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]] as const) {
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
        }
      }
      if (xs.length >= 2) {
        const lo = Math.ceil(Math.min(...xs));
        const hi = Math.floor(Math.max(...xs));
        for (let x = lo; x <= hi; x++) this.px(x, y, c);
      }
    }
  }
  text(x: number, y: number, s: string, c: RGB, scale: number): void {
    let cx = x;
    for (const ch of s) {
      if (ch !== " ") {
        const rows = FONT[ch];
        if (rows) {
          for (let r = 0; r < 7; r++) {
            for (let col = 0; col < rows[r].length; col++) {
              if (rows[r][col] === "#") this.rect(cx + col * scale, y + r * scale, scale, scale, c);
            }
          }
        }
      }
      cx += (glyphWidth(ch) + 1) * scale;
    }
  }
  textCentered(cx: number, y: number, s: string, c: RGB, scale: number): void {
    this.text(cx - Math.floor(textWidth(s, scale) / 2), y, s, c, scale);
  }
}

// ----------------------------------------------------------------- icons ---
function drawRocket(p: Page, x: number, y: number): void {
  // body
  p.rect(x + 22, y + 18, 26, 52, BLUE);
  p.tri(x + 22, y + 18, x + 48, y + 18, x + 35, y + 2, BLUE);
  p.disc(x + 35, y + 34, 7, WHITE);
  p.disc(x + 35, y + 34, 4, SKY);
  // fins
  p.tri(x + 22, y + 52, x + 10, y + 74, x + 22, y + 70, BLUE);
  p.tri(x + 48, y + 52, x + 60, y + 74, x + 48, y + 70, BLUE);
  // flame
  p.tri(x + 28, y + 70, x + 42, y + 70, x + 35, y + 92, ORANGE);
  p.tri(x + 31, y + 70, x + 39, y + 70, x + 35, y + 82, GOLD);
  // sparks
  p.disc(x + 6, y + 10, 2, GOLD);
  p.disc(x + 64, y + 22, 2, GOLD);
  p.disc(x + 58, y + 44, 2, GOLD);
}

function drawAlert(p: Page, x: number, y: number): void {
  p.disc(x + 28, y + 28, 26, RED);
  p.text(x + 23, y + 10, "!", WHITE, 4);
}

function drawFlag(p: Page, x: number, y: number): void {
  p.frame(x, y, 64, 46, 2, BLUE);
  p.rect(x + 2, y + 2, 60, 42, WHITE);
  p.rect(x + 24, y + 2, 12, 42, BLUE);
  p.rect(x + 2, y + 16, 60, 12, BLUE);
}

function drawChequer(p: Page, x: number, y: number): void {
  p.frame(x, y, 64, 48, 2, INK);
  const cell = 15;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      if ((r + c) % 2 === 0) p.rect(x + 2 + c * cell, y + 2 + r * cell, cell, cell, INK);
    }
  }
  p.vline(x - 4, y + 48, 14, 3, INK);
}

function drawChess(p: Page, x: number, y: number): void {
  const cell = 14;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      p.rect(x + c * cell, y + r * cell, cell, cell, (r + c) % 2 === 0 ? PURPLE : WHITE);
    }
  }
  p.frame(x, y, 56, 56, 2, PURPLE);
  // pawn
  p.disc(x + 28, y + 20, 7, INK);
  p.tri(x + 19, y + 42, x + 37, y + 42, x + 28, y + 26, INK);
  p.rect(x + 17, y + 42, 22, 6, INK);
}

function drawFlame(p: Page, x: number, y: number): void {
  // teardrop flame: stacked bars, symmetric about the centre column,
  // point at the top, widest near the base, rounded off at the bottom
  const cx = x + 35;
  const outer: Array<[number, number]> = [
    // [dy, halfWidth]
    [0, 2], [6, 5], [12, 9], [18, 13], [24, 16], [30, 18],
    [36, 19], [42, 19], [48, 18], [54, 16], [60, 12], [66, 7], [70, 3],
  ];
  for (const [dy, hw] of outer) p.rect(cx - hw, y + dy, hw * 2, 6, RED);
  // inner flame, orange, shorter and lower
  const inner: Array<[number, number]> = [
    [30, 2], [36, 5], [42, 8], [48, 10], [54, 10], [60, 8], [66, 5],
  ];
  for (const [dy, hw] of inner) p.rect(cx - hw, y + dy, hw * 2, 6, ORANGE);
  // hot core
  p.disc(cx, y + 62, 5, GOLD);
}

// -------------------------------------------------------------- stories ---
interface Story {
  kicker: string;
  kickerColor: RGB;
  headline: string;
  body: string;
  ruleColor: RGB;
  icon: "rocket" | "alert" | "flag" | "chequer" | "chess" | "flame";
}

const LEAD: Story = {
  kicker: "UNITED STATES - SPACE",
  kickerColor: BLUE,
  headline: "SPACEX LAUNCHES NRO SPY SATELLITES",
  body: "Falcon 9 lifts off from Vandenberg at 04:00 WIB today with the 16th batch of NRO spy satellites; the booster lands at sea. The NRO confirms deployment - the 81st Vandenberg launch of 2026.",
  ruleColor: BLUE,
  icon: "rocket",
};

const GRID: Story[] = [
  {
    kicker: "LEBANON - CONFLICT",
    kickerColor: RED,
    headline: "BEIRUT CLASHES ENTER SIXTH DAY",
    body: "Hezbollah supporters keep protesting over an explosives case; 100 security staff hurt.",
    ruleColor: RED,
    icon: "alert",
  },
  {
    kicker: "FINLAND - EUROPE",
    kickerColor: TEAL,
    headline: "FINLAND MARKS INDEPENDENCE DAY",
    body: "President Stubb hosts 1,700 guests at the palace reception as torchlight fills Helsinki.",
    ruleColor: TEAL,
    icon: "flag",
  },
  {
    kicker: "ABU DHABI - SPORT",
    kickerColor: ORANGE,
    headline: "VERSTAPPEN WINS THE FINALE",
    body: "Passed Piastri on lap 57 to win by 1.672s; Red Bull edges McLaren 485-484 for third.",
    ruleColor: ORANGE,
    icon: "chequer",
  },
  {
    kicker: "GENEVA - CHESS",
    kickerColor: PURPLE,
    headline: "GUKESH MISSES THE WIN",
    body: "Draw in 43 moves after the missed 25.a4; Sindarov leads 6-4, four games left.",
    ruleColor: PURPLE,
    icon: "chess",
  },
];

const BANNER: Story = {
  kicker: "STRAIT OF HORMUZ - ENERGY",
  kickerColor: RED,
  headline: "IRGC SAYS FIVE TANKERS ON FIRE IN HORMUZ",
  body: "Iran claims five tankers caught fire; AP could not verify the claim. UKMTO confirms a tanker hit off Fujairah; crew safe.",
  ruleColor: RED,
  icon: "flame",
};

function drawIcon(p: Page, kind: Story["icon"], x: number, y: number): void {
  if (kind === "rocket") drawRocket(p, x, y);
  else if (kind === "alert") drawAlert(p, x, y);
  else if (kind === "flag") drawFlag(p, x, y);
  else if (kind === "chequer") drawChequer(p, x, y);
  else if (kind === "chess") drawChess(p, x, y);
  else drawFlame(p, x, y);
}

// ---------------------------------------------------------------- layout ---
function drawPage(): Page {
  const p = new Page();
  // double frame
  p.frame(10, 10, W - 20, H - 20, 2, NAVY);
  p.frame(18, 18, W - 36, H - 36, 1, NAVY);

  // ---- masthead ----
  p.rect(28, 28, 968, 150, NAVY);
  p.textCentered(512, 48, "THE WORLD IN ONE DAY", GOLD, 4);
  p.textCentered(512, 100, "SUNDAY, 6 DECEMBER 2026", WHITE, 5);

  // ---- subhead ----
  p.textCentered(512, 196, "Six stories that defined the day - from Abu Dhabi to Geneva", GREY, 1);

  // ---- lead story ----
  const leadTop = 218;
  const leadBottom = 392;
  p.vline(28, leadTop, leadBottom - leadTop, 7, BLUE);
  p.text(46, leadTop + 6, LEAD.kicker, BLUE, 2);
  const leadHead = wrapText(LEAD.headline, 996 - 46 - 130, 3);
  if (leadHead.length > 2) throw new Error("layout: lead headline overflows");
  let y = leadTop + 30;
  for (const line of leadHead) {
    p.text(46, y, line, INK, 3);
    y += 26;
  }
  const leadBody = wrapText(LEAD.body, 996 - 46 - 130, 2);
  if (leadBody.length > 3) throw new Error("layout: lead body overflows");
  y += 6;
  for (const line of leadBody) {
    p.text(46, y, line, INK, 2);
    y += 18;
  }
  if (y > leadBottom) throw new Error("layout: lead card overflows");
  drawIcon(p, LEAD.icon, 896, leadTop + 24);

  // ---- 2x2 grid ----
  const cols = [28, 519];
  const colW = 477;
  const rowsTop = [408, 612];
  const cellH = 188;
  for (let i = 0; i < GRID.length; i++) {
    const s = GRID[i];
    const cx = cols[i % 2];
    const cy = rowsTop[Math.floor(i / 2)];
    p.hline(cx, cy, colW, 3, s.ruleColor);
    p.text(cx, cy + 12, s.kicker, s.kickerColor, 2);
    const head = wrapText(s.headline, colW - 96, 3);
    if (head.length > 2) throw new Error(`layout: headline overflows in ${s.kicker}`);
    let yy = cy + 34;
    for (const line of head) {
      p.text(cx, yy, line, INK, 3);
      yy += 26;
    }
    const body = wrapText(s.body, colW - 96, 2);
    if (body.length > 3) throw new Error(`layout: body overflows in ${s.kicker}`);
    yy += 4;
    for (const line of body) {
      p.text(cx, yy, line, INK, 2);
      yy += 18;
    }
    if (yy > cy + cellH) throw new Error(`layout: cell overflows in ${s.kicker}`);
    drawIcon(p, s.icon, cx + colW - 72, cy + 14);
  }

  // ---- bottom banner ----
  const banTop = 820;
  const banBottom = 948;
  p.vline(28, banTop, banBottom - banTop, 7, RED);
  p.text(46, banTop + 8, BANNER.kicker, RED, 2);
  const banHead = wrapText(BANNER.headline, 996 - 46 - 130, 3);
  if (banHead.length > 1) throw new Error("layout: banner headline overflows");
  p.text(46, banTop + 32, banHead[0], INK, 3);
  const banBody = wrapText(BANNER.body, 996 - 46 - 130, 2);
  if (banBody.length > 2) throw new Error("layout: banner body overflows");
  let by = banTop + 62;
  for (const line of banBody) {
    p.text(46, by, line, INK, 2);
    by += 18;
  }
  if (by > banBottom) throw new Error("layout: banner overflows");
  drawIcon(p, BANNER.icon, 896, banTop + 18);

  // ---- footer ----
  p.textCentered(512, 972, "Sunday 6 December 2026 - the day in six stories", GREY, 1);

  return p;
}

// ------------------------------------------------------------ PNG encode ---
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePNG(p: Page): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  // filter 0 on every scanline: raw rows, fully deterministic
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    p.buf.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

// ------------------------------------------------------------------ main ---
function main(): void {
  const page = drawPage();
  const png = encodePNG(page);
  // sealed gate, enforced BEFORE any directory or file is touched
  if (png.length > MAX_BYTES) {
    throw new Error(`gate: PNG is ${png.length} bytes, must be at most ${MAX_BYTES}`);
  }
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  const outPath = path.join(outDir, "entry.png");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outPath, png);
  const sha = crypto.createHash("sha256").update(png).digest("hex");
  console.log(`wrote ${outPath} (${png.length} bytes, 1024x1024, sha256 ${sha})`);
}

main();
