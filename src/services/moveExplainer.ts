import { Chess, type Square } from 'chess.js';
import type { MoveExplanation, PieceColor, PieceType } from '../types/chess';
import { PIECE_NAMES } from '../components/StauntonPiece';
import { parseUciMove } from '../utils/chessHelpers';

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3.25,
  r: 5,
  q: 9,
  k: 100,
};

const CORE_CENTER = new Set(['d4', 'd5', 'e4', 'e5']);
const EXTENDED_CENTER = new Set([
  'c3',
  'c4',
  'c5',
  'c6',
  'd3',
  'd6',
  'e3',
  'e6',
  'f3',
  'f4',
  'f5',
  'f6',
]);

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function getPieceValue(t: PieceType): number {
  return PIECE_VALUES[t] ?? 0;
}

function squareCoords(sq: string): [number, number] {
  return [FILES.indexOf(sq[0]), Number(sq[1]) - 1];
}

function coordsToSquare(f: number, r: number): Square | null {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return `${FILES[f]}${r + 1}` as Square;
}

/**
 * Computes squares attacked by a piece at `sq` on `chess` board (pseudo-legal attacks).
 */
function getAttackedTargets(
  chess: Chess,
  sq: Square,
  attackerColor: PieceColor
): { square: Square; type: PieceType; color: PieceColor }[] {
  const piece = chess.get(sq);
  if (!piece || piece.color !== attackerColor) return [];

  const [f0, r0] = squareCoords(sq);
  const targets: { square: Square; type: PieceType; color: PieceColor }[] = [];

  const addIfEnemy = (f: number, r: number): boolean => {
    const s = coordsToSquare(f, r);
    if (!s) return false;
    const occ = chess.get(s);
    if (occ) {
      if (occ.color !== attackerColor) {
        targets.push({ square: s, type: occ.type, color: occ.color });
      }
      return true; // stop ray
    }
    return false;
  };

  if (piece.type === 'p') {
    const dir = attackerColor === 'w' ? 1 : -1;
    addIfEnemy(f0 - 1, r0 + dir);
    addIfEnemy(f0 + 1, r0 + dir);
  } else if (piece.type === 'n') {
    const jumps = [
      [1, 2],
      [2, 1],
      [2, -1],
      [1, -2],
      [-1, -2],
      [-2, -1],
      [-2, 1],
      [-1, 2],
    ];
    for (const [df, dr] of jumps) {
      addIfEnemy(f0 + df, r0 + dr);
    }
  } else if (piece.type === 'k') {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        addIfEnemy(f0 + df, r0 + dr);
      }
    }
  } else {
    const dirs: [number, number][] = [];
    if (piece.type === 'b' || piece.type === 'q') {
      dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    }
    if (piece.type === 'r' || piece.type === 'q') {
      dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    }
    for (const [df, dr] of dirs) {
      for (let step = 1; step < 8; step++) {
        const f = f0 + df * step;
        const r = r0 + dr * step;
        if (f < 0 || f > 7 || r < 0 || r > 7) break;
        const blocked = addIfEnemy(f, r);
        if (blocked) break;
      }
    }
  }

  return targets;
}

function isFileOpenOrSemiOpen(
  chess: Chess,
  fileChar: string,
  color: PieceColor
): { open: boolean; semiOpen: boolean } {
  let ownPawns = 0;
  let enemyPawns = 0;
  for (let rank = 1; rank <= 8; rank++) {
    const sq = `${fileChar}${rank}` as Square;
    const p = chess.get(sq);
    if (p && p.type === 'p') {
      if (p.color === color) ownPawns++;
      else enemyPawns++;
    }
  }
  return {
    open: ownPawns === 0 && enemyPawns === 0,
    semiOpen: ownPawns === 0 && enemyPawns > 0,
  };
}

function describeOpponentReply(
  afterFen: string,
  opponentReplyUci?: string,
  opponentReplySan?: string
): string {
  if (!opponentReplyUci || !opponentReplySan) {
    try {
      const after = new Chess(afterFen);
      if (after.isCheckmate()) {
        return 'No legal replies remain — this move delivers immediate checkmate.';
      }
      if (after.isStalemate()) {
        return 'No legal replies remain — the game ends in stalemate.';
      }
    } catch {
      // ignore
    }
    return 'Opponent has several solid defensive continuations available.';
  }

  try {
    const after = new Chess(afterFen);
    const parsed = parseUciMove(opponentReplyUci);
    if (!parsed) {
      return `Opponent's strongest reply is ${opponentReplySan}.`;
    }
    const opponentColor = after.turn();
    const oppName = opponentColor === 'w' ? 'White' : 'Black';
    const move = after.move({
      from: parsed.from,
      to: parsed.to,
      promotion: parsed.promotion,
    });
    if (!move) {
      return `${oppName} is expected to play ${opponentReplySan}.`;
    }

    const pieceName = PIECE_NAMES[move.piece as PieceType];
    const details: string[] = [];

    if (after.isCheckmate()) {
      details.push('threatening an immediate checkmate');
    } else if (after.inCheck()) {
      details.push('delivering a counter-check');
    }
    if (move.captured) {
      const capName = PIECE_NAMES[move.captured as PieceType].toLowerCase();
      details.push(`capturing the ${capName} on ${move.to}`);
    } else if (move.san === 'O-O' || move.san === 'O-O-O') {
      details.push('castling to safeguard the king');
    } else if (CORE_CENTER.has(move.to)) {
      details.push(`contesting the central ${move.to} square`);
    } else if (
      (move.piece === 'n' || move.piece === 'b') &&
      ((opponentColor === 'w' && move.from[1] === '1') ||
        (opponentColor === 'b' && move.from[1] === '8'))
    ) {
      details.push(`developing the ${pieceName.toLowerCase()} to ${move.to}`);
    } else {
      details.push(`repositioning the ${pieceName.toLowerCase()} to ${move.to}`);
    }

    return `${oppName}'s strongest reply is ${move.san}, ${details.join(' and ')}.`;
  } catch {
    return `Opponent is likely to respond with ${opponentReplySan}.`;
  }
}

export function generateMoveExplanation(params: {
  fen: string;
  moveUci: string;
  scoreCp?: number;
  scoreMate?: number;
  opponentReplyUci?: string;
  opponentReplySan?: string;
}): MoveExplanation {
  const { fen, moveUci, scoreCp, scoreMate, opponentReplyUci, opponentReplySan } =
    params;

  const parsed = parseUciMove(moveUci);
  if (!parsed) {
    return {
      summary: 'Engine-recommended continuation based on deep tactical search.',
      tags: ['Positional'],
      reasons: ['Improves overall piece coordination according to Stockfish search.'],
      opponentThreat: describeOpponentReply(fen, opponentReplyUci, opponentReplySan),
    };
  }

  try {
    const before = new Chess(fen);
    const moverColor = before.turn();
    const opponentColor: PieceColor = moverColor === 'w' ? 'b' : 'w';
    const wasInCheck = before.inCheck();

    const wasFromAttacked = before.isAttacked(
      parsed.from as Square,
      opponentColor
    );
    const pieceBefore = before.get(parsed.from as Square);

    const after = new Chess(fen);
    const move = after.move({
      from: parsed.from,
      to: parsed.to,
      promotion: parsed.promotion,
    });

    if (!move) {
      return {
        summary: 'Strong engine choice maintaining positional balance.',
        tags: ['Positional'],
        reasons: ['Selected by Stockfish as the highest-scoring continuation.'],
        opponentThreat: describeOpponentReply(fen, opponentReplyUci, opponentReplySan),
      };
    }

    const pieceName = PIECE_NAMES[move.piece as PieceType];
    const reasons: string[] = [];
    const tags = new Set<string>();

    // 1. Checkmate Opportunities
    if (after.isCheckmate()) {
      tags.add('Checkmate');
      reasons.push(
        `Delivers immediate checkmate on ${move.to}, leaving the enemy king with no escape.`
      );
    } else if (scoreMate !== undefined && scoreMate > 0) {
      tags.add('Forced Mate');
      reasons.push(
        `Initiates a forced checkmate sequence in ${scoreMate} ${scoreMate === 1 ? 'move' : 'moves'}.`
      );
    }

    // 2. Material Gain & Promotion
    if (move.promotion) {
      tags.add('Promotion');
      const promoName = PIECE_NAMES[move.promotion as PieceType].toLowerCase();
      reasons.push(
        `Promotes the pawn on ${move.to} into a ${promoName}, creating decisive material advantage.`
      );
    }

    if (move.captured) {
      const capType = move.captured as PieceType;
      const capName = PIECE_NAMES[capType].toLowerCase();
      const moverVal = getPieceValue(move.piece as PieceType);
      const capVal = getPieceValue(capType);
      const targetDefended = after.isAttacked(move.to as Square, opponentColor);

      tags.add('Material Gain');
      if (!targetDefended) {
        reasons.push(
          `Captures an undefended ${capName} on ${move.to}, winning material cleanly.`
        );
      } else if (capVal > moverVal) {
        reasons.push(
          `Wins material by trading a ${pieceName.toLowerCase()} for a higher-value ${capName} on ${move.to}.`
        );
      } else {
        reasons.push(
          `Captures the ${capName} on ${move.to} to eliminate an active enemy defender and gain initiative.`
        );
      }
    }

    // 3. King Safety
    if (move.san === 'O-O' || move.san === 'O-O-O') {
      tags.add('King Safety');
      reasons.push(
        `${move.san === 'O-O' ? 'Kingside' : 'Queenside'} castling tucks the king safely behind pawn cover while bringing the rook into active play.`
      );
    } else if (wasInCheck) {
      tags.add('Threat Prevention');
      tags.add('King Safety');
      reasons.push(
        `Resolves the check against your king${move.captured ? ' by removing the checking piece' : ''}.`
      );
    }

    // 4. Tactical Opportunities (Checks, Forks, Discovered Threats)
    if (after.inCheck() && !after.isCheckmate()) {
      tags.add('Tactics');
      reasons.push(
        `Gives check on ${move.to}, seizing the initiative and forcing the opponent to defend their king.`
      );
    }

    const attackedByMovedPiece = getAttackedTargets(
      after,
      move.to as Square,
      moverColor
    );
    const highValueTargets = attackedByMovedPiece.filter(
      (t) =>
        t.type === 'k' ||
        t.type === 'q' ||
        t.type === 'r' ||
        !after.isAttacked(t.square, opponentColor)
    );

    if (highValueTargets.length >= 2) {
      tags.add('Tactics');
      const targetDesc = highValueTargets
        .slice(0, 2)
        .map((t) => `${PIECE_NAMES[t.type].toLowerCase()} on ${t.square}`)
        .join(' and ');
      reasons.push(
        `Creates a tactical double attack (fork), simultaneously threatening the ${targetDesc}.`
      );
    } else if (
      highValueTargets.length === 1 &&
      !move.captured &&
      highValueTargets[0].type !== 'k'
    ) {
      const target = highValueTargets[0];
      if (
        getPieceValue(target.type) > getPieceValue(move.piece as PieceType) ||
        !after.isAttacked(target.square, opponentColor)
      ) {
        tags.add('Tactics');
        reasons.push(
          `Targets the enemy ${PIECE_NAMES[target.type].toLowerCase()} on ${target.square}, forcing a defensive reaction.`
        );
      }
    }

    // 5. Threat Prevention (escaping attack)
    if (
      wasFromAttacked &&
      pieceBefore &&
      pieceBefore.type !== 'p' &&
      pieceBefore.type !== 'k' &&
      !after.isAttacked(move.to as Square, opponentColor)
    ) {
      tags.add('Threat Prevention');
      reasons.push(
        `Moves the threatened ${pieceName.toLowerCase()} off ${move.from} to a safer square on ${move.to}, preventing material loss.`
      );
    }

    // 6. Control of the Centre
    if (CORE_CENTER.has(move.to)) {
      tags.add('Center Control');
      if (move.piece === 'p') {
        reasons.push(
          `Claims central space on ${move.to}, restricting enemy minor pieces and opening lines for development.`
        );
      } else {
        reasons.push(
          `Centralizes the ${pieceName.toLowerCase()} on ${move.to}, maximizing influence across both flanks.`
        );
      }
    } else if (
      attackedByMovedPiece.some((t) => CORE_CENTER.has(t.square)) ||
      (move.piece === 'n' && EXTENDED_CENTER.has(move.to))
    ) {
      tags.add('Center Control');
      reasons.push(
        `Controls key central squares around ${move.to}, strengthening grip on the center.`
      );
    }

    // 7. Piece Development & Rook Activity
    const homeRank = moverColor === 'w' ? '1' : '8';
    if (
      (move.piece === 'n' || move.piece === 'b') &&
      move.from[1] === homeRank &&
      move.to[1] !== homeRank
    ) {
      tags.add('Development');
      reasons.push(
        `Develops the ${pieceName.toLowerCase()} from the back rank toward active squares and helps prepare castling.`
      );
    } else if (move.piece === 'r') {
      const fileStatus = isFileOpenOrSemiOpen(after, move.to[0], moverColor);
      if (fileStatus.open || fileStatus.semiOpen) {
        tags.add('Development');
        reasons.push(
          `Places the rook on the ${fileStatus.open ? 'open' : 'semi-open'} ${move.to[0]}-file to exert long-range pressure.`
        );
      }
    }

    // Passed or advanced pawn push
    if (
      move.piece === 'p' &&
      !move.promotion &&
      ((moverColor === 'w' && Number(move.to[1]) >= 6) ||
        (moverColor === 'b' && Number(move.to[1]) <= 3))
    ) {
      tags.add('Passed Pawn');
      reasons.push(
        `Advances a dangerous pawn deep into enemy territory toward promotion.`
      );
    }

    // Fallback positional reason if nothing specific triggered
    if (reasons.length === 0) {
      tags.add('Positional');
      if (scoreCp !== undefined && scoreCp > 80) {
        reasons.push(
          `Maintains a clear positional advantage by improving ${pieceName.toLowerCase()} coordination on ${move.to}.`
        );
      } else {
        reasons.push(
          `Improves piece harmony and keeps your position flexible with ${move.san}.`
        );
      }
    }

    // Deduplicate tags (cap at 4)
    const tagList = Array.from(tags).slice(0, 4);
    const summary = `${move.san} (${pieceName} ${move.from} → ${move.to}) — ${reasons[0]}`;

    return {
      summary,
      tags: tagList,
      reasons: reasons.slice(0, 4),
      opponentThreat: describeOpponentReply(
        after.fen(),
        opponentReplyUci,
        opponentReplySan
      ),
    };
  } catch {
    return {
      summary: `Recommended move ${moveUci} based on Stockfish evaluation.`,
      tags: ['Engine Best'],
      reasons: ['Provides the highest evaluation across candidate variations.'],
      opponentThreat: describeOpponentReply(fen, opponentReplyUci, opponentReplySan),
    };
  }
}
