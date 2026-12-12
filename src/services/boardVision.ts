import type {
  BoardCell,
  BoardMatrix,
  BoardOrientation,
  NormalizedRect,
  PieceColor,
  PieceType,
  RecognitionResult,
} from '../types/chess';
import {
  createEmptyMatrix,
  indexToSquare,
  matrixToFen,
  validateFen,
} from '../utils/chessHelpers';

const TEMPLATE_SIZE = 24;
const PIECE_TYPES: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];

interface PieceFeatures {
  mask: Float32Array; // 24x24 normalized foreground mask (0..1)
  areaRatio: number; // filled pixels / 576
  bboxHeightRatio: number; // height / square size
  bboxWidthRatio: number; // width / square size
  symmetry: number; // horizontal mirror similarity (0..1)
  topWidth: number;
  midWidth: number;
  botWidth: number;
  topPeaks: number; // number of distinct horizontal runs near top (row 2..5)
  topCenterMass: number; // center vs side mass near top
}

// Staunton SVG path definitions on 45x45 viewBox used to build crisp canonical templates
const STAUNTON_SILHOUETTE_PATHS: Record<PieceType, string[]> = {
  p: [
    'm 22.5,9 c -2.21,0 -4,1.79 -4,4 0,0.89 0.29,1.71 0.78,2.38 C 17.33,16.5 16,18.59 16,21 c 0,2.03 0.94,3.84 2.41,5.03 C 15.41,27.09 11,31.58 11,39.5 H 34 C 34,31.58 29.59,27.09 26.59,26.03 28.06,24.84 29,23.03 29,21 29,18.59 27.67,16.5 25.72,15.38 26.21,14.71 26.5,13.89 26.5,13 c 0,-2.21 -1.79,-4 -4,-4 z',
  ],
  n: [
    'M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18',
    'M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10',
  ],
  b: [
    'M 9,36 C 12.39,35.03 19.11,36.43 22.5,34 C 25.89,36.43 32.61,35.03 36,36 C 36,36 37.65,36.54 39,38 C 38.32,38.97 37.35,38.99 36,38.5 C 32.61,37.53 25.89,38.96 22.5,37.5 C 19.11,38.96 12.39,37.53 9,38.5 C 7.646,38.99 6.677,38.97 6,38 C 7.354,36.06 9,36 9,36 z',
    'M 15,32 C 17.5,34.5 27.5,34.5 30,32 C 30.5,30.5 30,30 30,30 C 30,27.5 27.5,26 27.5,26 C 33,24.5 33.5,14.5 22.5,10.5 C 11.5,14.5 12,24.5 17.5,26 C 17.5,26 15,27.5 15,30 C 15,30 14.5,30.5 15,32 z',
    'M 22.5 5.5 A 2.5 2.5 0 1 0 22.5 10.5 A 2.5 2.5 0 1 0 22.5 5.5 z',
  ],
  r: [
    'M 9,39 L 36,39 L 36,36 L 9,36 L 9,39 z',
    'M 12,36 L 12,32 L 33,32 L 33,36 L 12,36 z',
    'M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14',
    'M 34,14 L 31,17 L 14,17 L 11,14',
    'M 31,17 L 31,29.5 L 14,29.5 L 14,17',
    'M 31,29.5 L 32.5,32 L 12.5,32 L 14,29.5',
  ],
  q: [
    'M 6,9.7 A 2.3 2.3 0 1 0 6,14.3 A 2.3 2.3 0 1 0 6,9.7 z',
    'M 14,6.7 A 2.3 2.3 0 1 0 14,11.3 A 2.3 2.3 0 1 0 14,6.7 z',
    'M 22.5,5.7 A 2.3 2.3 0 1 0 22.5,10.3 A 2.3 2.3 0 1 0 22.5,5.7 z',
    'M 31,6.7 A 2.3 2.3 0 1 0 31,11.3 A 2.3 2.3 0 1 0 31,6.7 z',
    'M 39,9.7 A 2.3 2.3 0 1 0 39,14.3 A 2.3 2.3 0 1 0 39,9.7 z',
    'M 9,26 C 17.5,24.5 30,24.5 36,26 L 38.5,13.5 L 31,25 L 30.7,10.9 L 25.5,24.5 L 22.5,10 L 19.5,24.5 L 14.3,10.9 L 14,25 L 6.5,13.5 L 9,26 z',
    'M 9,26 C 9,28 10.5,28 11.5,30 C 12.5,31.5 12.5,31 12,33.5 C 10.5,34.5 10.5,36 10.5,36 C 9,37.5 11,38.5 11,38.5 C 17.5,39.5 27.5,39.5 34,38.5 C 34,38.5 35.5,37.5 34,36 C 34,36 34.5,34.5 33,33.5 C 32.5,31 32.5,31.5 33.5,30 C 34.5,28 36,28 36,26 C 27.5,24.5 17.5,24.5 9,26 z',
  ],
  k: [
    'M 21.6,6 L 23.4,6 L 23.4,12 L 21.6,12 z',
    'M 20,7.1 L 25,7.1 L 25,8.9 L 20,8.9 z',
    'M 22.5,25 C 22.5,25 27,17.5 25.5,14.5 C 25.5,14.5 24.5,12 22.5,12 C 20.5,12 19.5,14.5 19.5,14.5 C 18,17.5 22.5,25 22.5,25',
    'M 11.5,37 C 17,40.5 27,40.5 32.5,37 L 32.5,30 C 32.5,30 41.5,25.5 38.5,19.5 C 34.5,13 25,16 22.5,23.5 L 22.5,27 L 22.5,23.5 C 19,16 9.5,13 6.5,19.5 C 3.5,25.5 11.5,29.5 11.5,29.5 L 11.5,37 z',
  ],
};

let cachedTemplates: Record<PieceType, PieceFeatures> | null = null;

function computeMaskFeatures(
  binaryMask: Float32Array,
  bboxWidthRatio: number,
  bboxHeightRatio: number
): PieceFeatures {
  const N = TEMPLATE_SIZE;
  let area = 0;
  let symMatches = 0;
  let symTotal = 0;

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const v = binaryMask[y * N + x];
      const vm = binaryMask[y * N + (N - 1 - x)];
      if (v > 0.4) area++;
      if (v > 0.4 || vm > 0.4) {
        symTotal++;
        if (Math.abs(v - vm) < 0.35) symMatches++;
      }
    }
  }

  const rowWidth = (yStart: number, yEnd: number): number => {
    let sum = 0;
    let count = 0;
    for (let y = yStart; y < yEnd; y++) {
      let minX = N;
      let maxX = -1;
      for (let x = 0; x < N; x++) {
        if (binaryMask[y * N + x] > 0.4) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
      if (maxX >= minX) {
        sum += (maxX - minX + 1) / N;
        count++;
      }
    }
    return count > 0 ? sum / count : 0;
  };

  // Count distinct runs in the top crown/head region (rows 1..4)
  let maxPeaks = 0;
  for (let y = 1; y <= 4; y++) {
    let peaks = 0;
    let inRun = false;
    for (let x = 0; x < N; x++) {
      const on = binaryMask[y * N + x] > 0.4;
      if (on && !inRun) {
        peaks++;
        inRun = true;
      } else if (!on) {
        inRun = false;
      }
    }
    if (peaks > maxPeaks) maxPeaks = peaks;
  }

  let topCenter = 0;
  let topTotal = 0;
  for (let y = 0; y < 6; y++) {
    for (let x = 0; x < N; x++) {
      if (binaryMask[y * N + x] > 0.4) {
        topTotal++;
        if (x >= 8 && x <= 15) topCenter++;
      }
    }
  }

  return {
    mask: binaryMask,
    areaRatio: area / (N * N),
    bboxHeightRatio,
    bboxWidthRatio,
    symmetry: symTotal > 0 ? symMatches / symTotal : 1,
    topWidth: rowWidth(1, 6),
    midWidth: rowWidth(9, 15),
    botWidth: rowWidth(18, 23),
    topPeaks: maxPeaks,
    topCenterMass: topTotal > 0 ? topCenter / topTotal : 0,
  };
}

function getCanonicalTemplates(): Record<PieceType, PieceFeatures> | null {
  if (cachedTemplates) return cachedTemplates;
  if (typeof document === 'undefined' || typeof Path2D === 'undefined') {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 90;
  canvas.height = 90;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const templates = {} as Record<PieceType, PieceFeatures>;

  for (const type of PIECE_TYPES) {
    ctx.clearRect(0, 0, 90, 90);
    ctx.save();
    ctx.scale(2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    for (const d of STAUNTON_SILHOUETTE_PATHS[type]) {
      const p = new Path2D(d);
      ctx.fill(p);
      ctx.stroke(p);
    }
    ctx.restore();

    const img = ctx.getImageData(0, 0, 90, 90);
    const binary = new Uint8Array(90 * 90);
    let minX = 90;
    let maxX = -1;
    let minY = 90;
    let maxY = -1;

    for (let y = 0; y < 90; y++) {
      for (let x = 0; x < 90; x++) {
        const alpha = img.data[(y * 90 + x) * 4 + 3];
        if (alpha > 80) {
          binary[y * 90 + x] = 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const mask = resampleBoundingMask(binary, 90, 90, minX, minY, maxX, maxY);
    templates[type] = computeMaskFeatures(
      mask,
      (maxX - minX + 1) / 90,
      (maxY - minY + 1) / 90
    );
  }

  cachedTemplates = templates;
  return cachedTemplates;
}

function resampleBoundingMask(
  binary: Uint8Array,
  srcW: number,
  srcH: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): Float32Array {
  const N = TEMPLATE_SIZE;
  const out = new Float32Array(N * N);
  const bw = Math.max(1, maxX - minX + 1);
  const bh = Math.max(1, maxY - minY + 1);

  for (let ty = 0; ty < N; ty++) {
    const sy = Math.min(
      srcH - 1,
      Math.max(0, Math.floor(minY + ((ty + 0.5) / N) * bh))
    );
    for (let tx = 0; tx < N; tx++) {
      const sx = Math.min(
        srcW - 1,
        Math.max(0, Math.floor(minX + ((tx + 0.5) / N) * bw))
      );
      out[ty * N + tx] = binary[sy * srcW + sx];
    }
  }
  return out;
}

function luminance(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.floor(q * (sorted.length - 1)))
  );
  return sorted[idx];
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

/**
 * Evaluates how strongly a normalized candidate square region matches an 8x8 alternating checkerboard.
 */
function scoreCheckerboardCandidate(
  data: Uint8ClampedArray,
  imgW: number,
  imgH: number,
  x0: number,
  y0: number,
  size: number
): number {
  if (size < 64) return -1;
  const sq = size / 8;
  const lightSamples: [number, number, number][] = [];
  const darkSamples: [number, number, number][] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      // Sample 4 edge points inside each square (top-mid, left-mid, right-mid, bottom-mid near outer edge)
      const sx = x0 + c * sq;
      const sy = y0 + r * sq;
      const pts: [number, number][] = [
        [sx + sq * 0.5, sy + sq * 0.09],
        [sx + sq * 0.12, sy + sq * 0.5],
        [sx + sq * 0.88, sy + sq * 0.5],
        [sx + sq * 0.5, sy + sq * 0.91],
      ];
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      for (const [px, py] of pts) {
        const ix = Math.min(imgW - 1, Math.max(0, Math.round(px)));
        const iy = Math.min(imgH - 1, Math.max(0, Math.round(py)));
        const idx = (iy * imgW + ix) * 4;
        rs.push(data[idx]);
        gs.push(data[idx + 1]);
        bs.push(data[idx + 2]);
      }
      const med: [number, number, number] = [
        median(rs),
        median(gs),
        median(bs),
      ];
      if ((r + c) % 2 === 0) lightSamples.push(med);
      else darkSamples.push(med);
    }
  }

  const lightMed: [number, number, number] = [
    median(lightSamples.map((s) => s[0])),
    median(lightSamples.map((s) => s[1])),
    median(lightSamples.map((s) => s[2])),
  ];
  const darkMed: [number, number, number] = [
    median(darkSamples.map((s) => s[0])),
    median(darkSamples.map((s) => s[1])),
    median(darkSamples.map((s) => s[2])),
  ];

  const separation = colorDist(
    lightMed[0],
    lightMed[1],
    lightMed[2],
    darkMed[0],
    darkMed[1],
    darkMed[2]
  );

  if (separation < 22) return -1;

  // Measure how consistent light squares are with lightMed and dark squares with darkMed
  let consistent = 0;
  for (const s of lightSamples) {
    if (colorDist(s[0], s[1], s[2], lightMed[0], lightMed[1], lightMed[2]) < 28) {
      consistent++;
    }
  }
  for (const s of darkSamples) {
    if (colorDist(s[0], s[1], s[2], darkMed[0], darkMed[1], darkMed[2]) < 28) {
      consistent++;
    }
  }

  const consistencyRatio = consistent / 64;
  if (consistencyRatio < 0.72) return -1;

  // Measure internal grid transitions along BOTH vertical and horizontal lines (k = 1..7)
  let edgeHits = 0;
  const totalChecks = 7 * 8 * 2;
  for (let k = 1; k < 8; k++) {
    const gx = Math.round(x0 + k * sq);
    for (let r = 0; r < 8; r++) {
      const py = Math.min(imgH - 1, Math.max(0, Math.round(y0 + (r + 0.14) * sq)));
      const lx = Math.max(0, gx - 2);
      const rx = Math.min(imgW - 1, gx + 2);
      const li = (py * imgW + lx) * 4;
      const ri = (py * imgW + rx) * 4;
      if (
        colorDist(
          data[li],
          data[li + 1],
          data[li + 2],
          data[ri],
          data[ri + 1],
          data[ri + 2]
        ) > 20
      ) {
        edgeHits++;
      }
    }

    const gy = Math.round(y0 + k * sq);
    for (let c = 0; c < 8; c++) {
      const px = Math.min(imgW - 1, Math.max(0, Math.round(x0 + (c + 0.14) * sq)));
      const ty = Math.max(0, gy - 2);
      const by = Math.min(imgH - 1, gy + 2);
      const ti = (ty * imgW + px) * 4;
      const bi = (by * imgW + px) * 4;
      if (
        colorDist(
          data[ti],
          data[ti + 1],
          data[ti + 2],
          data[bi],
          data[bi + 1],
          data[bi + 2]
        ) > 20
      ) {
        edgeHits++;
      }
    }
  }
  const edgeRatio = edgeHits / totalChecks;

  // Prefer the full 8x8 board over an interior sub-crop
  const sizeBonus = (size / Math.min(imgW, imgH)) * 22;

  return (
    consistencyRatio * 100 +
    edgeRatio * 70 +
    Math.min(40, separation * 0.3) +
    sizeBonus
  );
}

/**
 * Automatically locates the 8x8 chessboard region inside an uploaded screenshot
 * using 1D periodic grid-line comb filtering followed by checkerboard parity verification.
 */
export function detectBoardRect(imageData: ImageData): NormalizedRect {
  const { width, height, data } = imageData;

  // First check if the image itself is already a tight square board
  const aspect = width / height;
  if (aspect > 0.94 && aspect < 1.06) {
    const fullScore = scoreCheckerboardCandidate(
      data,
      width,
      height,
      0,
      0,
      Math.min(width, height)
    );
    if (fullScore > 140) {
      return { x: 0, y: 0, width: 1, height: 1 };
    }
  }

  // Compute 1D luminance gradient profiles along X and Y
  const gray = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    gray[i] = luminance(data[idx], data[idx + 1], data[idx + 2]);
  }

  const colGrad = new Float32Array(width);
  const rowGrad = new Float32Array(height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      colGrad[x] += Math.abs(gray[y * width + x + 1] - gray[y * width + x - 1]);
      rowGrad[y] += Math.abs(gray[(y + 1) * width + x] - gray[(y - 1) * width + x]);
    }
  }

  // Helper: local max within +/- 2 pixels to handle anti-aliased borders
  const localPeak = (arr: Float32Array, pos: number): number => {
    const p = Math.round(pos);
    let m = 0;
    for (let d = -2; d <= 2; d++) {
      const idx = p + d;
      if (idx >= 0 && idx < arr.length && arr[idx] > m) {
        m = arr[idx];
      }
    }
    return m;
  };

  // Candidate square sizes from 35% to 100% of min(width, height)
  const minSize = Math.round(Math.min(width, height) * 0.35);
  const maxSize = Math.min(width, height);
  const candidates: { x: number; y: number; size: number; combScore: number }[] =
    [];

  for (let size = minSize; size <= maxSize; size += Math.max(4, Math.round((maxSize - minSize) / 60))) {
    const sq = size / 8;

    let bestX = 0;
    let bestXScore = -Infinity;
    for (let x0 = 0; x0 <= width - size; x0 += 2) {
      let gridSum = 0;
      let midSum = 0;
      for (let k = 0; k <= 8; k++) {
        const w = k === 0 || k === 8 ? 0.8 : 1.0;
        gridSum += w * localPeak(colGrad, x0 + k * sq);
      }
      for (let k = 0; k < 8; k++) {
        midSum += colGrad[Math.min(width - 1, Math.round(x0 + (k + 0.5) * sq))];
      }
      const s = gridSum - 0.5 * midSum;
      if (s > bestXScore) {
        bestXScore = s;
        bestX = x0;
      }
    }

    let bestY = 0;
    let bestYScore = -Infinity;
    for (let y0 = 0; y0 <= height - size; y0 += 2) {
      let gridSum = 0;
      let midSum = 0;
      for (let k = 0; k <= 8; k++) {
        const w = k === 0 || k === 8 ? 0.8 : 1.0;
        gridSum += w * localPeak(rowGrad, y0 + k * sq);
      }
      for (let k = 0; k < 8; k++) {
        midSum += rowGrad[Math.min(height - 1, Math.round(y0 + (k + 0.5) * sq))];
      }
      const s = gridSum - 0.5 * midSum;
      if (s > bestYScore) {
        bestYScore = s;
        bestY = y0;
      }
    }

    candidates.push({
      x: bestX,
      y: bestY,
      size,
      combScore: bestXScore + bestYScore,
    });
  }

  // Evaluate top 12 comb-filter candidates with full 2D checkerboard parity check
  candidates.sort((a, b) => b.combScore - a.combScore);
  const topCandidates = candidates.slice(0, 12);

  let bestScore = -1;
  let bestRect = {
    x: 0,
    y: 0,
    size: Math.min(width, height),
  };

  for (const cand of topCandidates) {
    const s = scoreCheckerboardCandidate(
      data,
      width,
      height,
      cand.x,
      cand.y,
      cand.size
    );
    if (s > bestScore) {
      bestScore = s;
      bestRect = { x: cand.x, y: cand.y, size: cand.size };
    }
  }

  // Fine local refinement (+/- 8px) around winning candidate
  const refineRadius = 8;
  const initX = bestRect.x;
  const initY = bestRect.y;
  const initS = bestRect.size;

  for (let ds = -refineRadius; ds <= refineRadius; ds += 2) {
    const size = Math.min(Math.min(width, height), Math.max(64, initS + ds));
    for (let dy = -refineRadius; dy <= refineRadius; dy += 2) {
      const y0 = Math.min(height - size, Math.max(0, initY + dy));
      for (let dx = -refineRadius; dx <= refineRadius; dx += 2) {
        const x0 = Math.min(width - size, Math.max(0, initX + dx));
        const s = scoreCheckerboardCandidate(data, width, height, x0, y0, size);
        if (s > bestScore) {
          bestScore = s;
          bestRect = { x: x0, y: y0, size };
        }
      }
    }
  }

  return {
    x: bestRect.x / width,
    y: bestRect.y / height,
    width: bestRect.size / width,
    height: bestRect.size / height,
  };
}

function classifyPieceType(
  features: PieceFeatures,
  templates: Record<PieceType, PieceFeatures> | null
): { type: PieceType; confidence: number } {
  const scores: Record<PieceType, number> = {
    p: 0,
    n: 0,
    b: 0,
    r: 0,
    q: 0,
    k: 0,
  };

  if (templates) {
    for (const type of PIECE_TYPES) {
      const tmpl = templates[type];
      let intersection = 0;
      let union = 0;
      for (let i = 0; i < features.mask.length; i++) {
        const a = features.mask[i] > 0.4 ? 1 : 0;
        const b = tmpl.mask[i] > 0.4 ? 1 : 0;
        if (a && b) intersection++;
        if (a || b) union++;
      }
      const iou = union > 0 ? intersection / union : 0;

      // Combine IoU with structural closeness
      const areaDiff = Math.abs(features.areaRatio - tmpl.areaRatio);
      const symDiff = Math.abs(features.symmetry - tmpl.symmetry);
      const topDiff = Math.abs(features.topWidth - tmpl.topWidth);
      const midDiff = Math.abs(features.midWidth - tmpl.midWidth);

      const structural =
        1 -
        Math.min(
          1,
          areaDiff * 1.6 + symDiff * 1.4 + topDiff * 0.9 + midDiff * 0.9
        );

      scores[type] = iou * 0.68 + structural * 0.32;
    }
  } else {
    // Pure geometric fallback (e.g., headless environments without Path2D)
    // Symmetry & width profile heuristics
    if (features.symmetry < 0.72) scores.n += 0.75;
    else {
      scores.n += 0.2;
    }

    if (features.bboxHeightRatio < 0.66 && features.topWidth < 0.42) {
      scores.p += 0.7;
    } else {
      scores.p += 0.25;
    }

    if (
      features.topWidth > 0.48 &&
      features.midWidth > 0.45 &&
      features.topPeaks >= 2
    ) {
      scores.r += 0.62;
    }
    if (features.topPeaks >= 3 || (features.topWidth > 0.58 && features.bboxHeightRatio > 0.68)) {
      scores.q += 0.68;
    }
    if (features.topCenterMass > 0.45 && features.topWidth < 0.48 && features.bboxHeightRatio > 0.65) {
      scores.b += 0.62;
    }
    if (features.bboxHeightRatio > 0.72 && features.midWidth > 0.48 && features.topCenterMass > 0.35) {
      scores.k += 0.64;
    }
  }

  // Structural tie-breaking nudges
  if (features.symmetry < 0.68) {
    scores.n += 0.14;
  }
  if (features.bboxHeightRatio < 0.62 && features.topWidth < 0.44) {
    scores.p += 0.08;
  }
  if (features.topPeaks >= 3) {
    scores.q += 0.08;
  }

  const sorted = PIECE_TYPES.map((t) => ({ type: t, score: scores[t] })).sort(
    (a, b) => b.score - a.score
  );

  const best = sorted[0];
  const second = sorted[1];
  const margin = Math.max(0, best.score - second.score);
  const confidence = Math.min(
    0.98,
    Math.max(0.35, best.score * 0.85 + margin * 1.2)
  );

  return { type: best.type, confidence };
}

/**
 * Recognizes chess pieces from an ImageData buffer and returns a validated FEN + confidence grid.
 */
export function recognizeBoardFromImageData(
  imageData: ImageData,
  options?: {
    boardRect?: NormalizedRect;
    orientation?: BoardOrientation;
    turn?: PieceColor;
  }
): RecognitionResult {
  const { width, height, data } = imageData;
  const boardRect = options?.boardRect ?? detectBoardRect(imageData);

  const bx = Math.round(boardRect.x * width);
  const by = Math.round(boardRect.y * height);
  const bw = Math.max(32, Math.round(boardRect.width * width));
  const bh = Math.max(32, Math.round(boardRect.height * height));

  const sqW = bw / 8;
  const sqH = bh / 8;

  // Step 1: Estimate light and dark square background colors from border annulus
  const lightRgb: [number[], number[], number[]] = [[], [], []];
  const darkRgb: [number[], number[], number[]] = [[], [], []];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const target = (r + c) % 2 === 0 ? lightRgb : darkRgb;
      const xStart = Math.round(bx + c * sqW);
      const yStart = Math.round(by + r * sqH);
      const pts: [number, number][] = [
        [xStart + sqW * 0.5, yStart + sqH * 0.07],
        [xStart + sqW * 0.08, yStart + sqH * 0.5],
        [xStart + sqW * 0.92, yStart + sqH * 0.5],
        [xStart + sqW * 0.5, yStart + sqH * 0.93],
      ];
      for (const [px, py] of pts) {
        const ix = Math.min(width - 1, Math.max(0, Math.round(px)));
        const iy = Math.min(height - 1, Math.max(0, Math.round(py)));
        const idx = (iy * width + ix) * 4;
        target[0].push(data[idx]);
        target[1].push(data[idx + 1]);
        target[2].push(data[idx + 2]);
      }
    }
  }

  const lightBg: [number, number, number] = [
    median(lightRgb[0]),
    median(lightRgb[1]),
    median(lightRgb[2]),
  ];
  const darkBg: [number, number, number] = [
    median(darkRgb[0]),
    median(darkRgb[1]),
    median(darkRgb[2]),
  ];
  const bgContrast = colorDist(
    lightBg[0],
    lightBg[1],
    lightBg[2],
    darkBg[0],
    darkBg[1],
    darkBg[2]
  );

  const fgDistThreshold = Math.max(20, Math.min(32, bgContrast * 0.28));
  const templates = getCanonicalTemplates();

  const rawMatrix = createEmptyMatrix();
  const confidenceGrid: number[][] = Array.from({ length: 8 }, () =>
    Array<number>(8).fill(1)
  );

  // Step 2: Classify every square
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const bg = (r + c) % 2 === 0 ? lightBg : darkBg;
      const x0 = Math.round(bx + (c + 0.08) * sqW);
      const y0 = Math.round(by + (r + 0.08) * sqH);
      const pw = Math.max(8, Math.round(sqW * 0.84));
      const ph = Math.max(8, Math.round(sqH * 0.84));

      const fgMask = new Uint8Array(pw * ph);
      const fgLum: number[] = [];
      let fgCount = 0;
      let minX = pw;
      let maxX = -1;
      let minY = ph;
      let maxY = -1;

      for (let py = 0; py < ph; py++) {
        const iy = Math.min(height - 1, Math.max(0, y0 + py));
        for (let px = 0; px < pw; px++) {
          const ix = Math.min(width - 1, Math.max(0, x0 + px));
          const idx = (iy * width + ix) * 4;
          const R = data[idx];
          const G = data[idx + 1];
          const B = data[idx + 2];
          const dist = colorDist(R, G, B, bg[0], bg[1], bg[2]);
          if (dist > fgDistThreshold) {
            fgMask[py * pw + px] = 1;
            fgCount++;
            fgLum.push(luminance(R, G, B));
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
        }
      }

      const fgRatio = fgCount / (pw * ph);
      // Empty square check
      if (fgRatio < 0.055 || maxX < minX || maxY < minY) {
        rawMatrix[r][c] = null;
        confidenceGrid[r][c] = fgRatio < 0.02 ? 0.98 : 0.84;
        continue;
      }

      // Color classification: White pieces have high-luminance interior fill
      const q75 = quantile(fgLum, 0.75);
      const q50 = quantile(fgLum, 0.5);
      const brightCount = fgLum.filter((l) => l > 175).length;
      const darkCount = fgLum.filter((l) => l < 100).length;
      const pieceColor: PieceColor =
        q75 > 148 || (q50 > 132 && brightCount > darkCount) ? 'w' : 'b';

      const colorScore = Math.abs(q75 - 148) / 80;
      const colorConf = Math.min(0.99, Math.max(0.55, 0.65 + colorScore * 0.34));

      // Piece type classification
      const normMask = resampleBoundingMask(
        fgMask,
        pw,
        ph,
        minX,
        minY,
        maxX,
        maxY
      );
      const features = computeMaskFeatures(
        normMask,
        (maxX - minX + 1) / pw,
        (maxY - minY + 1) / ph
      );
      const { type, confidence: shapeConf } = classifyPieceType(
        features,
        templates
      );

      rawMatrix[r][c] = { type, color: pieceColor };
      confidenceGrid[r][c] = Math.min(colorConf, shapeConf);
    }
  }

  // Step 3: Orientation guess (are White pieces mostly at the bottom?)
  let whiteTop = 0;
  let whiteBot = 0;
  let blackTop = 0;
  let blackBot = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = rawMatrix[r][c];
      if (!cell) continue;
      if (r <= 2) {
        if (cell.color === 'w') whiteTop++;
        else blackTop++;
      } else if (r >= 5) {
        if (cell.color === 'w') whiteBot++;
        else blackBot++;
      }
    }
  }

  const orientationGuess: BoardOrientation =
    options?.orientation ??
    (whiteTop + blackBot > whiteBot + blackTop + 1 ? 'black' : 'white');

  // Rotate 180 degrees if board is viewed from Black's perspective
  const finalMatrix: BoardMatrix = createEmptyMatrix();
  const finalConfGrid: number[][] = Array.from({ length: 8 }, () =>
    Array<number>(8).fill(1)
  );

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const srcR = orientationGuess === 'black' ? 7 - r : r;
      const srcC = orientationGuess === 'black' ? 7 - c : c;
      finalMatrix[r][c] = rawMatrix[srcR][srcC];
      finalConfGrid[r][c] = confidenceGrid[srcR][srcC];
    }
  }

  const lowConfidenceSquares: string[] = [];
  let confSum = 0;
  let occupiedCount = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const conf = finalConfGrid[r][c];
      if (finalMatrix[r][c]) {
        confSum += conf;
        occupiedCount++;
      }
      if (conf < 0.64) {
        lowConfidenceSquares.push(indexToSquare(r, c, 'white'));
      }
    }
  }

  const overallConfidence =
    occupiedCount > 0 ? confSum / occupiedCount : bgContrast > 25 ? 0.9 : 0.4;

  const turn = options?.turn ?? 'w';
  const fen = matrixToFen(finalMatrix, turn, 'KQkq', '-', 0, 1);
  const validation = validateFen(fen);

  const warnings: string[] = [...validation.warnings];
  if (bgContrast < 25) {
    warnings.push(
      'Low contrast between light and dark squares — adjust the crop box around the 8x8 board.'
    );
  }
  if (lowConfidenceSquares.length > 0) {
    warnings.push(
      `${lowConfidenceSquares.length} square(s) had lower recognition confidence and are highlighted for manual review.`
    );
  }
  if (!validation.valid && validation.error) {
    warnings.push(validation.error);
  }

  return {
    fen,
    matrix: finalMatrix,
    confidenceGrid: finalConfGrid,
    overallConfidence,
    lowConfidenceSquares,
    boardRect,
    orientationGuess,
    warnings,
    validation,
  };
}

export async function recognizeBoardFromImageElement(
  img: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  options?: {
    boardRect?: NormalizedRect;
    orientation?: BoardOrientation;
    turn?: PieceColor;
  }
): Promise<{ result: RecognitionResult; previewDataUrl: string }> {
  const natW =
    img instanceof HTMLImageElement
      ? img.naturalWidth || img.width
      : img instanceof HTMLVideoElement
        ? img.videoWidth
        : img.width;
  const natH =
    img instanceof HTMLImageElement
      ? img.naturalHeight || img.height
      : img instanceof HTMLVideoElement
        ? img.videoHeight
        : img.height;

  // Cap processing resolution at 960px for crisp piece detail + fast scanning
  const scale = Math.min(1, 960 / Math.max(natW, natH));
  const w = Math.max(64, Math.round(natW * scale));
  const h = Math.max(64, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for CV analysis.');
  }
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  const result = recognizeBoardFromImageData(imageData, options);
  const previewDataUrl = canvas.toDataURL('image/png');
  return { result, previewDataUrl };
}

/**
 * Helper to create a clean 2D screenshot canvas of any BoardCell matrix (useful for testing CV).
 */
export function renderMatrixToCanvasForTest(
  matrix: BoardMatrix,
  size = 480
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const sq = size / 8;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#eeeed2' : '#769656';
      ctx.fillRect(c * sq, r * sq, sq, sq);
      const cell: BoardCell | null = matrix[r][c];
      if (cell) {
        ctx.save();
        ctx.translate(c * sq, r * sq);
        ctx.scale(sq / 45, sq / 45);
        ctx.fillStyle = cell.color === 'w' ? '#ffffff' : '#1f2937';
        ctx.strokeStyle = cell.color === 'w' ? '#111827' : '#030712';
        ctx.lineWidth = 1.5;
        for (const d of STAUNTON_SILHOUETTE_PATHS[cell.type]) {
          const p = new Path2D(d);
          ctx.fill(p);
          ctx.stroke(p);
        }
        ctx.restore();
      }
    }
  }
  return canvas;
}
