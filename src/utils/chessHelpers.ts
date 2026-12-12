import { Chess, validateFen as chessJsValidateFen } from 'chess.js';
import type {
  BoardCell,
  BoardMatrix,
  BoardOrientation,
  FenValidationResult,
  HistoryEntry,
  PieceColor,
  PieceType,
} from '../types/chess';

export const START_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export interface PracticePreset {
  id: string;
  name: string;
  category: 'Opening' | 'Tactics' | 'Endgame' | 'Practice';
  description: string;
  fen: string;
}

export const PRACTICE_PRESETS: PracticePreset[] = [
  {
    id: 'start',
    name: 'Starting Position',
    category: 'Opening',
    description: 'Standard initial chess setup for full game study.',
    fen: START_FEN,
  },
  {
    id: 'italian-tactic',
    name: 'Fried Liver / Center Tension',
    category: 'Tactics',
    description: 'Sharp Italian Game tactical struggle in the center.',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
  },
  {
    id: 'fork-puzzle',
    name: 'Knight Fork Study',
    category: 'Practice',
    description: 'Practice spotting tactical forks and king safety threats.',
    fen: 'r2q1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P1b1/2NP1N2/PPP2PPP/R2Q1RK1 w - - 0 8',
  },
  {
    id: 'sicilian-najdorf',
    name: 'Sicilian Najdorf',
    category: 'Opening',
    description: 'Classic asymmetrical Sicilian battleground after 5...a6.',
    fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
  },
  {
    id: 'lucena-endgame',
    name: 'Rook Endgame Study',
    category: 'Endgame',
    description: 'Active rook and pawn promotion technique practice.',
    fen: '3k4/3P4/3K4/8/8/8/5r2/4R3 w - - 0 1',
  },
];

export function createEmptyMatrix(): BoardMatrix {
  return Array.from({ length: 8 }, () => Array<BoardCell | null>(8).fill(null));
}

export function fenToMatrix(fen: string): BoardMatrix {
  const boardPart = fen.trim().split(/\s+/)[0] || '';
  const rows = boardPart.split('/');
  if (rows.length !== 8) {
    return createEmptyMatrix();
  }

  const matrix = createEmptyMatrix();
  for (let r = 0; r < 8; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        c += Number(ch);
      } else if (c < 8) {
        const lower = ch.toLowerCase();
        if (['p', 'n', 'b', 'r', 'q', 'k'].includes(lower)) {
          matrix[r][c] = {
            type: lower as PieceType,
            color: ch === ch.toUpperCase() ? 'w' : 'b',
          };
        }
        c += 1;
      }
    }
  }
  return matrix;
}

export function sanitizeCastlingRights(
  matrix: BoardMatrix,
  requested: string
): string {
  let result = '';
  const wk = matrix[7]?.[4];
  const bk = matrix[0]?.[4];

  if (wk?.color === 'w' && wk.type === 'k') {
    if (
      requested.includes('K') &&
      matrix[7]?.[7]?.color === 'w' &&
      matrix[7]?.[7]?.type === 'r'
    ) {
      result += 'K';
    }
    if (
      requested.includes('Q') &&
      matrix[7]?.[0]?.color === 'w' &&
      matrix[7]?.[0]?.type === 'r'
    ) {
      result += 'Q';
    }
  }
  if (bk?.color === 'b' && bk.type === 'k') {
    if (
      requested.includes('k') &&
      matrix[0]?.[7]?.color === 'b' &&
      matrix[0]?.[7]?.type === 'r'
    ) {
      result += 'k';
    }
    if (
      requested.includes('q') &&
      matrix[0]?.[0]?.color === 'b' &&
      matrix[0]?.[0]?.type === 'r'
    ) {
      result += 'q';
    }
  }
  return result || '-';
}

export function matrixToFen(
  matrix: BoardMatrix,
  turn: PieceColor = 'w',
  castling = 'KQkq',
  enPassant = '-',
  halfmove = 0,
  fullmove = 1
): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let rowStr = '';
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const cell = matrix[r][c];
      if (!cell) {
        empty += 1;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
      }
    }
    if (empty > 0) {
      rowStr += String(empty);
    }
    rows.push(rowStr);
  }

  const cleanCastling = sanitizeCastlingRights(matrix, castling);
  const cleanEp = /^[a-h][36]$/.test(enPassant) ? enPassant : '-';
  return `${rows.join('/')} ${turn} ${cleanCastling} ${cleanEp} ${Math.max(0, halfmove)} ${Math.max(1, fullmove)}`;
}

export function validateFen(fen: string): FenValidationResult {
  const trimmed = fen.trim();
  const warnings: string[] = [];

  if (!trimmed) {
    return { valid: false, error: 'FEN string is empty.', warnings };
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length < 4) {
    return {
      valid: false,
      error:
        'Incomplete FEN. Expected at least 4 fields: board, turn, castling, and en passant.',
      warnings,
    };
  }

  const matrix = fenToMatrix(trimmed);
  let whiteKings = 0;
  let blackKings = 0;
  let whitePieces = 0;
  let blackPieces = 0;
  let pawnsOnEdgeRanks = false;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = matrix[r][c];
      if (!cell) continue;
      if (cell.color === 'w') whitePieces++;
      else blackPieces++;
      if (cell.type === 'k') {
        if (cell.color === 'w') whiteKings++;
        else blackKings++;
      }
      if (cell.type === 'p' && (r === 0 || r === 7)) {
        pawnsOnEdgeRanks = true;
      }
    }
  }

  if (whiteKings !== 1) {
    return {
      valid: false,
      error: `Position must have exactly 1 White King (found ${whiteKings}).`,
      warnings,
    };
  }
  if (blackKings !== 1) {
    return {
      valid: false,
      error: `Position must have exactly 1 Black King (found ${blackKings}).`,
      warnings,
    };
  }
  if (pawnsOnEdgeRanks) {
    return {
      valid: false,
      error: 'Pawns cannot be placed on the 1st or 8th rank.',
      warnings,
    };
  }

  const syntaxCheck = chessJsValidateFen(trimmed);
  if (!syntaxCheck.ok) {
    return {
      valid: false,
      error: syntaxCheck.error || 'Invalid FEN syntax.',
      warnings,
    };
  }

  try {
    const chess = new Chess(trimmed);
    // Check if opponent king is already under capture (illegal position)
    const activeTurn = chess.turn();
    const flippedTurn = activeTurn === 'w' ? 'b' : 'w';
    const flippedParts = trimmed.split(/\s+/);
    flippedParts[1] = flippedTurn;
    flippedParts[3] = '-';
    try {
      const oppCheck = new Chess(flippedParts.join(' '));
      if (oppCheck.inCheck()) {
        return {
          valid: false,
          error:
            'Illegal position: the side not to move is already in check.',
          warnings,
        };
      }
    } catch {
      // ignore if flipped check fails
    }

    if (whitePieces > 16 || blackPieces > 16) {
      warnings.push('Unusual piece count (>16 pieces on one side).');
    }
    if (chess.isGameOver()) {
      if (chess.isCheckmate()) {
        warnings.push('Position is already checkmate.');
      } else if (chess.isStalemate()) {
        warnings.push('Position is stalemate.');
      } else {
        warnings.push('Position is already a draw / game over.');
      }
    }

    return { valid: true, warnings };
  } catch (err) {
    return {
      valid: false,
      error:
        err instanceof Error ? err.message : 'Position failed chess rule validation.',
      warnings,
    };
  }
}

export function parseUciMove(uci: string): {
  from: string;
  to: string;
  promotion?: PieceType;
} | null {
  const clean = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][nbrq]?$/.test(clean)) {
    return null;
  }
  return {
    from: clean.slice(0, 2),
    to: clean.slice(2, 4),
    promotion: clean[4] ? (clean[4] as PieceType) : undefined,
  };
}

export function pvUciToSan(
  fen: string,
  pvUci: string[],
  maxPlies = 8
): {
  pvSan: string[];
  firstMoveSan?: string;
  firstMovePiece?: PieceType;
  firstMoveColor?: PieceColor;
  opponentReplySan?: string;
  opponentReplyUci?: string;
} {
  try {
    const chess = new Chess(fen);
    const pvSan: string[] = [];
    let firstMoveSan: string | undefined;
    let firstMovePiece: PieceType | undefined;
    let firstMoveColor: PieceColor | undefined;
    let opponentReplySan: string | undefined;
    let opponentReplyUci: string | undefined;

    for (let i = 0; i < Math.min(pvUci.length, maxPlies); i++) {
      const parsed = parseUciMove(pvUci[i]);
      if (!parsed) break;
      const move = chess.move({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion,
      });
      if (!move) break;
      pvSan.push(move.san);
      if (i === 0) {
        firstMoveSan = move.san;
        firstMovePiece = move.piece as PieceType;
        firstMoveColor = move.color as PieceColor;
      } else if (i === 1) {
        opponentReplySan = move.san;
        opponentReplyUci = pvUci[i];
      }
    }

    return {
      pvSan,
      firstMoveSan,
      firstMovePiece,
      firstMoveColor,
      opponentReplySan,
      opponentReplyUci,
    };
  } catch {
    return { pvSan: [] };
  }
}

export function formatEvalScore(
  scoreCp?: number,
  scoreMate?: number,
  sideToMove: PieceColor = 'w'
): {
  label: string;
  whiteAdvantageCp: number;
  whiteBarPercent: number;
  isMate: boolean;
  favored: 'white' | 'black' | 'equal';
} {
  const sign = sideToMove === 'w' ? 1 : -1;

  if (scoreMate !== undefined) {
    const whiteMate = scoreMate * sign;
    const label =
      whiteMate > 0 ? `+M${whiteMate}` : `-M${Math.abs(whiteMate)}`;
    return {
      label,
      whiteAdvantageCp: whiteMate > 0 ? 10000 : -10000,
      whiteBarPercent: whiteMate > 0 ? 97 : 3,
      isMate: true,
      favored: whiteMate > 0 ? 'white' : 'black',
    };
  }

  const whiteCp = (scoreCp ?? 0) * sign;
  const pawns = whiteCp / 100;
  const formatted =
    Math.abs(whiteCp) < 15
      ? '0.00'
      : `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;

  // Lichess-style smooth sigmoid win probability bar
  const winProb = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * whiteCp)) - 1);
  const clampedPercent = Math.min(96, Math.max(4, winProb));

  return {
    label: formatted,
    whiteAdvantageCp: whiteCp,
    whiteBarPercent: clampedPercent,
    isMate: false,
    favored:
      Math.abs(whiteCp) < 25
        ? 'equal'
        : whiteCp > 0
          ? 'white'
          : 'black',
  };
}

export function squareToCoords(
  square: string,
  orientation: BoardOrientation
): { x: number; y: number } {
  const fileIdx = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankNum = Number(square[1]); // 1..8
  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'white' ? 8 - rankNum : rankNum - 1;
  return {
    x: col * 12.5 + 6.25,
    y: row * 12.5 + 6.25,
  };
}

export function indexToSquare(
  row: number,
  col: number,
  orientation: BoardOrientation = 'white'
): string {
  const fileIdx = orientation === 'white' ? col : 7 - col;
  const rankIdx = orientation === 'white' ? row : 7 - row;
  return `${FILES[fileIdx]}${RANKS[rankIdx]}`;
}

export function squareToMatrixIndices(square: string): {
  row: number;
  col: number;
} {
  const col = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const row = RANKS.indexOf(square[1] as (typeof RANKS)[number]);
  return { row, col };
}

export function importPgnText(pgnText: string): {
  ok: boolean;
  error?: string;
  startFen: string;
  currentFen: string;
  history: HistoryEntry[];
  headers: Record<string, string>;
} {
  const trimmed = pgnText.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Please paste PGN moves or a full PGN game.',
      startFen: START_FEN,
      currentFen: START_FEN,
      history: [],
      headers: {},
    };
  }

  try {
    const chess = new Chess();
    chess.loadPgn(trimmed);
    const headers = chess.getHeaders();
    const startFen = headers.FEN || START_FEN;
    const verboseMoves = chess.history({ verbose: true });

    const replay = new Chess(startFen);
    const history: HistoryEntry[] = verboseMoves.map((m, idx) => {
      replay.move({
        from: m.from,
        to: m.to,
        promotion: m.promotion,
      });
      return {
        ply: idx + 1,
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion ?? ''}`,
        from: m.from,
        to: m.to,
        color: m.color as PieceColor,
        fen: replay.fen(),
      };
    });

    return {
      ok: true,
      startFen,
      currentFen: replay.fen(),
      history,
      headers,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not parse PGN. Ensure moves are valid SAN notation.',
      startFen: START_FEN,
      currentFen: START_FEN,
      history: [],
      headers: {},
    };
  }
}

export function describeSquareRole(square: string): string {
  if (['d4', 'd5', 'e4', 'e5'].includes(square)) return 'central';
  if (['c3', 'c4', 'c5', 'c6', 'd3', 'd6', 'e3', 'e6', 'f3', 'f4', 'f5', 'f6'].includes(square)) {
    return 'extended-center';
  }
  if (square[1] === '1' || square[1] === '8') return 'back-rank';
  return 'flank';
}
