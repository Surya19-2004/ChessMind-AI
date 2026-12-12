import { describe, expect, it } from 'vitest';
import {
  START_FEN,
  fenToMatrix,
  formatEvalScore,
  importPgnText,
  matrixToFen,
  pvUciToSan,
  validateFen,
} from './chessHelpers';
import { generateMoveExplanation } from '../services/moveExplainer';
import { parseUciInfoLine } from '../services/stockfishEngine';

describe('chessHelpers', () => {
  it('validates legal and illegal FEN positions accurately', () => {
    expect(validateFen(START_FEN).valid).toBe(true);

    // Missing Black King
    const missingKing = validateFen(
      'rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    );
    expect(missingKing.valid).toBe(false);
    expect(missingKing.error).toContain('Black King');

    // Pawn on rank 8
    const pawnOn8 = validateFen(
      'Pnbqkbnr/1ppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    );
    expect(pawnOn8.valid).toBe(false);
    expect(pawnOn8.error).toContain('1st or 8th rank');

    // Side not to move in check
    const illegalCheck = validateFen(
      'rnbqkbnr/ppppp1pp/8/5p1Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 1 2'
    );
    expect(illegalCheck.valid).toBe(false);
  });

  it('round-trips FEN to matrix and back cleanly', () => {
    const matrix = fenToMatrix(START_FEN);
    const rebuilt = matrixToFen(matrix, 'w', 'KQkq', '-', 0, 1);
    expect(rebuilt).toBe(START_FEN);
  });

  it('converts UCI PV into SAN and captures opponent reply', () => {
    const res = pvUciToSan(START_FEN, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
    expect(res.pvSan).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(res.firstMoveSan).toBe('e4');
    expect(res.opponentReplySan).toBe('e5');
  });

  it('formats evaluation scores from White perspective', () => {
    const wScore = formatEvalScore(145, undefined, 'w');
    expect(wScore.label).toBe('+1.45');
    expect(wScore.favored).toBe('white');

    const bScore = formatEvalScore(145, undefined, 'b');
    expect(bScore.label).toBe('-1.45');
    expect(bScore.favored).toBe('black');

    const mate = formatEvalScore(undefined, 2, 'w');
    expect(mate.label).toBe('+M2');
    expect(mate.isMate).toBe(true);
  });

  it('imports PGN sequences and builds move history', () => {
    const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6';
    const imported = importPgnText(pgn);
    expect(imported.ok).toBe(true);
    expect(imported.history).toHaveLength(6);
    expect(imported.history[2].san).toBe('Nf3');
    expect(imported.history[5].san).toBe('a6');
  });
});

describe('moveExplainer', () => {
  it('explains center control, development, castling, and checkmate', () => {
    const dev = generateMoveExplanation({
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      moveUci: 'g1f3',
      scoreCp: 35,
      opponentReplyUci: 'b8c6',
      opponentReplySan: 'Nc6',
    });
    expect(dev.tags).toContain('Development');
    expect(dev.tags).toContain('Center Control');
    expect(dev.opponentThreat).toContain('Nc6');

    const mate = generateMoveExplanation({
      fen: '6k1/5ppp/8/8/8/8/5QPP/6K1 w - - 0 1',
      moveUci: 'f2a7',
      scoreMate: 2,
    });
    expect(mate.tags).toContain('Forced Mate');
  });
});

describe('stockfish UCI parser', () => {
  it('parses multipv info lines accurately', () => {
    const line =
      'info depth 14 seldepth 20 multipv 2 score cp 28 nodes 45120 nps 312000 pv d2d4 d7d5 c2c4';
    const parsed = parseUciInfoLine(line);
    expect(parsed).not.toBeNull();
    expect(parsed?.depth).toBe(14);
    expect(parsed?.multipv).toBe(2);
    expect(parsed?.scoreCp).toBe(28);
    expect(parsed?.pvUci).toEqual(['d2d4', 'd7d5', 'c2c4']);
    expect(parsed?.isBound).toBe(false);
  });
});
