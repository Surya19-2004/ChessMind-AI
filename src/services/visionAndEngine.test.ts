import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { createRequire } from 'node:module';
import { parseUciInfoLine } from './stockfishEngine';
import { generateMoveExplanation } from './moveExplainer';
import { pvUciToSan, validateFen } from '../utils/chessHelpers';
import {
  detectBoardRect,
  recognizeBoardFromImageData,
} from './boardVision';

const require = createRequire(import.meta.url);

/**
 * Helper: builds an RGBA ImageData-compatible object representing a chess screenshot
 * with optional dark sidebar margins around an 8x8 board.
 */
function createSyntheticBoardImageData(options: {
  width: number;
  height: number;
  boardX: number;
  boardY: number;
  boardSize: number;
  pieces: { r: number; c: number; color: 'w' | 'b'; kind: 'p' | 'n' | 'r' | 'q' | 'k' }[];
}): ImageData {
  const { width, height, boardX, boardY, boardSize, pieces } = options;
  const data = new Uint8ClampedArray(width * height * 4);

  // Fill background (dark navy UI chrome)
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = 15;
    data[i * 4 + 1] = 23;
    data[i * 4 + 2] = 42;
    data[i * 4 + 3] = 255;
  }

  const sq = boardSize / 8;
  // Paint 8x8 checkerboard
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const isLight = (r + c) % 2 === 0;
      const R = isLight ? 238 : 118;
      const G = isLight ? 238 : 150;
      const B = isLight ? 210 : 86;

      const x0 = Math.round(boardX + c * sq);
      const y0 = Math.round(boardY + r * sq);
      const x1 = Math.round(boardX + (c + 1) * sq);
      const y1 = Math.round(boardY + (r + 1) * sq);

      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = (y * width + x) * 4;
          data[idx] = R;
          data[idx + 1] = G;
          data[idx + 2] = B;
        }
      }
    }
  }

  // Paint simple piece silhouettes inside requested squares
  for (const p of pieces) {
    const x0 = boardX + p.c * sq;
    const y0 = boardY + p.r * sq;
    const fill = p.color === 'w' ? [250, 250, 250] : [25, 30, 38];

    const yMin = Math.round(y0 + sq * (p.kind === 'p' ? 0.34 : 0.16));
    const yMax = Math.round(y0 + sq * 0.86);
    const xMin = Math.round(x0 + sq * (p.kind === 'p' ? 0.3 : 0.22));
    const xMax = Math.round(x0 + sq * (p.kind === 'p' ? 0.7 : 0.78));

    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        const isBorder =
          y <= yMin + 1 || y >= yMax - 1 || x <= xMin + 1 || x >= xMax - 1;
        const idx = (y * width + x) * 4;
        if (isBorder && p.color === 'w') {
          data[idx] = 20;
          data[idx + 1] = 24;
          data[idx + 2] = 32;
        } else {
          data[idx] = fill[0];
          data[idx + 1] = fill[1];
          data[idx + 2] = fill[2];
        }
      }
    }
  }

  return {
    width,
    height,
    data,
    colorSpace: 'srgb',
  } as ImageData;
}

describe('Chess.js Official Rules Integration', () => {
  it('supports castling, en passant, and pawn promotion accurately', () => {
    // 1. Kingside & Queenside castling
    const castleBoard = new Chess(
      'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
    );
    const oo = castleBoard.move({ from: 'e1', to: 'g1' });
    expect(oo?.san).toBe('O-O');
    const ooo = castleBoard.move({ from: 'e8', to: 'c8' });
    expect(ooo?.san).toBe('O-O-O');

    // 2. En Passant
    const epBoard = new Chess(
      'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3'
    );
    const epMove = epBoard.move({ from: 'e5', to: 'd6' });
    expect(epMove?.san).toBe('exd6');
    expect(epMove?.captured).toBe('p');
    expect(epBoard.get('d5')).toBeUndefined();

    // 3. Pawn Promotion
    const promoBoard = new Chess('7k/4P3/8/8/8/8/8/4K3 w - - 0 1');
    const promoMove = promoBoard.move({
      from: 'e7',
      to: 'e8',
      promotion: 'q',
    });
    expect(promoMove?.san).toBe('e8=Q+');
    expect(promoBoard.get('e8')?.type).toBe('q');
  });
});

describe('Computer Vision Board Localization & Recognition', () => {
  it('detects board region inside a screenshot with UI margins and classifies piece colors & occupancy', () => {
    const img = createSyntheticBoardImageData({
      width: 640,
      height: 480,
      boardX: 80,
      boardY: 40,
      boardSize: 400,
      pieces: [
        { r: 0, c: 4, color: 'b', kind: 'k' }, // e8
        { r: 1, c: 4, color: 'b', kind: 'p' }, // e7
        { r: 6, c: 4, color: 'w', kind: 'p' }, // e2
        { r: 7, c: 4, color: 'w', kind: 'k' }, // e1
      ],
    });

    const rect = detectBoardRect(img);
    // Board is at x=80/640=0.125, y=40/480=0.083, width=400/640=0.625
    expect(rect.x).toBeGreaterThan(0.08);
    expect(rect.x).toBeLessThan(0.18);
    expect(rect.width).toBeGreaterThan(0.55);
    expect(rect.width).toBeLessThan(0.7);

    const recognized = recognizeBoardFromImageData(img, {
      boardRect: { x: 80 / 640, y: 40 / 480, width: 400 / 640, height: 400 / 480 },
      orientation: 'white',
      turn: 'w',
    });

    expect(recognized.matrix[0][4]?.color).toBe('b');
    expect(recognized.matrix[1][4]?.color).toBe('b');
    expect(recognized.matrix[6][4]?.color).toBe('w');
    expect(recognized.matrix[7][4]?.color).toBe('w');
    expect(recognized.matrix[3][3]).toBeNull();
    expect(recognized.matrix[4][4]).toBeNull();
    expect(recognized.orientationGuess).toBe('white');
    expect(recognized.fen).toContain(' w ');
  });
});

describe('Real Stockfish 19 WASM UCI Engine', () => {
  it('computes real MultiPV=3 analysis and Mate-in-1 detection via Stockfish WASM', async () => {
    const initStockfish = require('stockfish');

    const mateInOneFen = '6k1/5ppp/8/8/8/8/4QPPP/6K1 w - - 0 1';
    expect(validateFen(mateInOneFen).valid).toBe(true);

    const lines: string[] = [];
    let bestMoveLine = '';

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Stockfish WASM test timed out'));
      }, 15000);

      const sf = initStockfish('lite-single', (line: string) => {
        lines.push(line);
        if (line.startsWith('bestmove ')) {
          bestMoveLine = line;
          clearTimeout(timeout);
          try {
            sf.terminate?.();
          } catch {
            // ignore
          }
          resolve();
        }
      });

      sf.processCommand('uci');
      sf.processCommand('setoption name MultiPV value 3');
      sf.processCommand('isready');
      sf.processCommand(`position fen ${mateInOneFen}`);
      sf.processCommand('go depth 6');
    });

    expect(bestMoveLine).toMatch(/^bestmove e2e8/);

    const parsedInfos = lines
      .map(parseUciInfoLine)
      .filter((x): x is NonNullable<typeof x> => x !== null);
    expect(parsedInfos.length).toBeGreaterThan(0);

    const topMate = parsedInfos.find(
      (i) => i.multipv === 1 && i.pvUci[0] === 'e2e8'
    );
    expect(topMate?.scoreMate).toBe(1);

    const { pvSan } = pvUciToSan(mateInOneFen, topMate!.pvUci);
    expect(pvSan[0]).toBe('Qe8#');

    const explanation = generateMoveExplanation({
      fen: mateInOneFen,
      moveUci: 'e2e8',
      scoreMate: 1,
    });
    expect(explanation.tags).toContain('Checkmate');
  });
});
