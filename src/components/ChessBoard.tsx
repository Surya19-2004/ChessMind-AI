import React, { useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type {
  BoardMatrix,
  BoardOrientation,
  MoveArrow,
  PieceCode,
  PieceColor,
  PieceType,
} from '../types/chess';
import {
  fenToMatrix,
  indexToSquare,
  squareToCoords,
  squareToMatrixIndices,
} from '../utils/chessHelpers';
import { StauntonPiece } from './StauntonPiece';

interface ChessBoardProps {
  fen: string;
  orientation: BoardOrientation;
  onMove: (from: string, to: string, promotion?: PieceType) => boolean;
  lastMove?: { from: string; to: string } | null;
  arrows?: MoveArrow[];
  editMode?: boolean;
  selectedPalettePiece?: PieceCode | 'eraser';
  onEditSquare?: (square: string, piece: PieceCode | 'eraser') => void;
  lowConfidenceSquares?: string[];
  disabled?: boolean;
}

interface PendingPromotion {
  from: string;
  to: string;
  color: PieceColor;
}

interface DragState {
  fromSquare: string;
  piece: PieceCode;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  active: boolean;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation,
  onMove,
  lastMove,
  arrows = [],
  editMode = false,
  selectedPalettePiece = 'eraser',
  onEditSquare,
  lowConfidenceSquares = [],
  disabled = false,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] =
    useState<PendingPromotion | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  const matrix: BoardMatrix = useMemo(() => fenToMatrix(fen), [fen]);

  // Compute legal moves and check square safely via chess.js
  const { legalTargetsMap, checkSquare, activeTurn } = useMemo(() => {
    const map = new Map<string, { isCapture: boolean; isPromotion: boolean }>();
    let inCheckSq: string | null = null;
    let turn: PieceColor = 'w';

    if (editMode) {
      return { legalTargetsMap: map, checkSquare: null, activeTurn: turn };
    }

    try {
      const chess = new Chess(fen);
      turn = chess.turn();

      if (chess.inCheck()) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const cell = matrix[r][c];
            if (cell && cell.type === 'k' && cell.color === turn) {
              inCheckSq = indexToSquare(r, c, 'white');
              break;
            }
          }
        }
      }

      if (selectedSquare) {
        const moves = chess.moves({
          square: selectedSquare as Square,
          verbose: true,
        });
        for (const m of moves) {
          const existing = map.get(m.to);
          map.set(m.to, {
            isCapture: existing?.isCapture || Boolean(m.captured),
            isPromotion: existing?.isPromotion || Boolean(m.promotion),
          });
        }
      }
    } catch {
      // Invalid FEN while editing/importing; legal moves simply empty
    }

    return { legalTargetsMap: map, checkSquare: inCheckSq, activeTurn: turn };
  }, [fen, selectedSquare, editMode, matrix]);

  const lowConfSet = useMemo(
    () => new Set(lowConfidenceSquares),
    [lowConfidenceSquares]
  );

  const getSquareAtPoint = (clientX: number, clientY: number): string | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const col = Math.min(
      7,
      Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8))
    );
    const row = Math.min(
      7,
      Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8))
    );
    return indexToSquare(row, col, orientation);
  };

  const tryExecuteMove = (from: string, to: string) => {
    if (from === to) return false;
    try {
      const chess = new Chess(fen);
      const matchingMoves = chess
        .moves({ square: from as Square, verbose: true })
        .filter((m) => m.to === to);

      if (matchingMoves.length === 0) {
        return false;
      }

      const needsPromotion = matchingMoves.some((m) => Boolean(m.promotion));
      if (needsPromotion) {
        setPendingPromotion({
          from,
          to,
          color: chess.turn(),
        });
        return true;
      }

      const ok = onMove(from, to);
      if (ok) {
        setSelectedSquare(null);
      }
      return ok;
    } catch {
      return false;
    }
  };

  const handleSquareClick = (square: string) => {
    if (disabled) return;

    if (editMode) {
      onEditSquare?.(square, selectedPalettePiece);
      return;
    }

    if (pendingPromotion) return;

    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    if (selectedSquare && legalTargetsMap.has(square)) {
      const moved = tryExecuteMove(selectedSquare, square);
      if (moved) return;
    }

    const { row, col } = squareToMatrixIndices(square);
    const cell = matrix[row]?.[col];
    if (cell && cell.color === activeTurn) {
      setSelectedSquare(square);
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    square: string,
    cell: { type: PieceType; color: PieceColor } | null
  ) => {
    if (disabled || pendingPromotion) return;
    if (e.button !== 0) return;

    if (editMode) {
      onEditSquare?.(square, selectedPalettePiece);
      return;
    }

    if (!cell || cell.color !== activeTurn) {
      // Allow click handler to complete capture move if target square
      return;
    }

    const pieceCode = `${cell.color}${cell.type}` as PieceCode;
    try {
      boardRef.current?.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore in synthetic test environments
    }
    setDragState({
      fromSquare: square,
      piece: pieceCode,
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      active: false,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    const movedEnough = dragState.active || Math.hypot(dx, dy) > 6;
    if (movedEnough && selectedSquare !== dragState.fromSquare) {
      setSelectedSquare(dragState.fromSquare);
    }
    setDragState((prev) =>
      prev
        ? {
            ...prev,
            currentX: e.clientX,
            currentY: e.clientY,
            active: movedEnough,
          }
        : null
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const wasActiveDrag = dragState.active;
    const fromSq = dragState.fromSquare;
    setDragState(null);

    if (!wasActiveDrag) {
      // Treated as normal click
      return;
    }

    const targetSquare = getSquareAtPoint(e.clientX, e.clientY);
    if (targetSquare && targetSquare !== fromSq) {
      tryExecuteMove(fromSq, targetSquare);
    }
  };

  const handlePromotionChoice = (piece: PieceType) => {
    if (!pendingPromotion) return;
    onMove(pendingPromotion.from, pendingPromotion.to, piece);
    setPendingPromotion(null);
    setSelectedSquare(null);
  };

  const squareSizePx = boardRef.current
    ? boardRef.current.getBoundingClientRect().width / 8
    : 64;

  return (
    <div className="relative select-none w-full aspect-square">
      <div
        ref={boardRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setDragState(null)}
        className={`relative w-full h-full grid grid-cols-8 grid-rows-8 rounded-xl overflow-hidden border-2 shadow-2xl transition-colors ${
          editMode
            ? 'border-amber-400/80 ring-2 ring-amber-400/30'
            : 'border-slate-700/80 ring-1 ring-white/5'
        }`}
      >
        {Array.from({ length: 64 }, (_, idx) => {
          const row = Math.floor(idx / 8);
          const col = idx % 8;
          const square = indexToSquare(row, col, orientation);
          const { row: matRow, col: matCol } = squareToMatrixIndices(square);
          const cell = matrix[matRow]?.[matCol] ?? null;

          const isLightSquare = (matRow + matCol) % 2 === 0;
          const isSelected = selectedSquare === square;
          const isLastFrom = lastMove?.from === square;
          const isLastTo = lastMove?.to === square;
          const legalInfo = legalTargetsMap.get(square);
          const isCheck = checkSquare === square;
          const isLowConf = editMode && lowConfSet.has(square);

          const isBeingDragged =
            dragState?.active && dragState.fromSquare === square;

          // Classic Chess.com / Lichess Tournament Green-Cream Palette
          let bgClass = isLightSquare
            ? 'bg-[#e8edf2]'
            : 'bg-[#4b7399]';

          if (isSelected) {
            bgClass = isLightSquare ? 'bg-[#bae6fd]' : 'bg-[#0284c7]';
          } else if (isLastFrom || isLastTo) {
            bgClass = isLightSquare ? 'bg-[#d9f99d]' : 'bg-[#65a30d]';
          }

          const showRankLabel = col === 0;
          const showFileLabel = row === 7;
          const labelColor = isLightSquare
            ? 'text-slate-600'
            : 'text-slate-100/90';

          return (
            <div
              key={square}
              data-square={square}
              onClick={() => handleSquareClick(square)}
              onPointerDown={(e) => handlePointerDown(e, square, cell)}
              className={`relative flex items-center justify-center cursor-pointer transition-colors duration-100 ${bgClass} ${
                isLowConf
                  ? 'ring-2 ring-inset ring-amber-400 bg-amber-500/20'
                  : ''
              }`}
            >
              {/* King in Check Glow */}
              {isCheck && (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(220,38,38,0.45) 55%, rgba(220,38,38,0) 80%)',
                  }}
                />
              )}

              {/* Rank Coordinate (1-8) */}
              {showRankLabel && (
                <span
                  className={`absolute top-0.5 left-1 text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none ${labelColor}`}
                >
                  {square[1]}
                </span>
              )}

              {/* File Coordinate (a-h) */}
              {showFileLabel && (
                <span
                  className={`absolute bottom-0.5 right-1 text-[10px] sm:text-[11px] font-bold leading-none pointer-events-none ${labelColor}`}
                >
                  {square[0]}
                </span>
              )}

              {/* Low-confidence badge in edit mode */}
              {isLowConf && (
                <span
                  title={`Low CV confidence on ${square}`}
                  className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-amber-400 shadow pointer-events-none"
                />
              )}

              {/* Chess Piece */}
              {cell && !isBeingDragged && (
                <div className="w-[86%] h-[86%] z-10 transition-transform duration-150 hover:scale-[1.04] pointer-events-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.35)]">
                  <StauntonPiece piece={`${cell.color}${cell.type}` as PieceCode} />
                </div>
              )}

              {/* Legal Move Indicator */}
              {legalInfo && !editMode && (
                <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
                  {legalInfo.isCapture || cell ? (
                    <div className="w-[84%] h-[84%] rounded-full border-[5px] border-emerald-500/75 shadow-inner" />
                  ) : (
                    <div className="w-[28%] h-[28%] rounded-full bg-emerald-600/75 shadow-sm" />
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* SVG Arrows Overlay */}
        {!editMode && arrows.length > 0 && (
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 w-full h-full pointer-events-none z-30"
          >
            <defs>
              {arrows.map((arrow, i) => (
                <marker
                  key={`marker-${i}`}
                  id={`arrowhead-${i}`}
                  markerWidth="3.6"
                  markerHeight="3.6"
                  refX="2.3"
                  refY="1.8"
                  orient="auto"
                >
                  <polygon
                    points="0 0, 3.6 1.8, 0 3.6"
                    fill={arrow.color}
                  />
                </marker>
              ))}
            </defs>
            {arrows.map((arrow, i) => {
              const start = squareToCoords(arrow.from, orientation);
              const end = squareToCoords(arrow.to, orientation);
              const dx = end.x - start.x;
              const dy = end.y - start.y;
              const len = Math.hypot(dx, dy) || 1;
              // Shorten slightly at tip & tail so arrow sits cleanly on square centers
              const startOffset = 2.0;
              const endOffset = 3.2;
              const x1 = start.x + (dx / len) * startOffset;
              const y1 = start.y + (dy / len) * startOffset;
              const x2 = end.x - (dx / len) * endOffset;
              const y2 = end.y - (dy / len) * endOffset;
              const isPrimary = i === 0;

              return (
                <g key={`${arrow.from}-${arrow.to}-${i}`} opacity={arrow.opacity ?? 0.88}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={arrow.color}
                    strokeWidth={isPrimary ? 2.35 : 1.6}
                    strokeLinecap="round"
                    markerEnd={`url(#arrowhead-${i})`}
                  />
                </g>
              );
            })}
          </svg>
        )}

        {/* Pawn Promotion Picker Overlay */}
        {pendingPromotion && (
          <div className="absolute inset-0 z-40 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl p-4 shadow-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-300 text-center mb-3">
                Promote Pawn ({pendingPromotion.from} → {pendingPromotion.to})
              </p>
              <div className="flex items-center gap-2">
                {(['q', 'r', 'b', 'n'] as PieceType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handlePromotionChoice(type)}
                    className="w-14 h-14 p-2 rounded-xl bg-slate-800 hover:bg-emerald-500/20 border border-slate-700 hover:border-emerald-400 transition cursor-pointer"
                    title={`Promote to ${type.toUpperCase()}`}
                  >
                    <StauntonPiece
                      piece={`${pendingPromotion.color}${type}` as PieceCode}
                    />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setPendingPromotion(null);
                    setSelectedSquare(null);
                  }}
                  className="ml-2 px-3 py-2 text-xs text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating Drag Ghost */}
      {dragState?.active && (
        <div
          className="fixed z-50 pointer-events-none drop-shadow-2xl"
          style={{
            left: dragState.currentX - squareSizePx * 0.48,
            top: dragState.currentY - squareSizePx * 0.48,
            width: squareSizePx * 0.96,
            height: squareSizePx * 0.96,
          }}
        >
          <StauntonPiece piece={dragState.piece} />
        </div>
      )}
    </div>
  );
};
