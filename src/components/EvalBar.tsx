import React from 'react';
import type { BoardOrientation, PieceColor } from '../types/chess';
import { formatEvalScore } from '../utils/chessHelpers';

interface EvalBarProps {
  scoreCp?: number;
  scoreMate?: number;
  sideToMove: PieceColor;
  orientation: BoardOrientation;
  isAnalyzing?: boolean;
}

export const EvalBar: React.FC<EvalBarProps> = ({
  scoreCp,
  scoreMate,
  sideToMove,
  orientation,
  isAnalyzing = false,
}) => {
  const { label, whiteBarPercent, favored } = formatEvalScore(
    scoreCp,
    scoreMate,
    sideToMove
  );

  const blackPercent = 100 - whiteBarPercent;
  // When white is at the bottom (white orientation), white bar grows from bottom up.
  // When black is at the bottom (black orientation), black bar grows from bottom up.
  const whiteHeight = whiteBarPercent;
  const topIsWhite = orientation === 'black';

  return (
    <div
      className="flex flex-col items-center gap-1.5 h-full select-none"
      aria-label={`Position evaluation ${label}`}
    >
      <div className="relative w-7 sm:w-8 flex-1 min-h-[260px] rounded-lg overflow-hidden border border-slate-700/80 bg-slate-900 shadow-inner flex flex-col">
        {topIsWhite ? (
          <>
            <div
              className="w-full bg-slate-100 transition-all duration-500 ease-out"
              style={{ height: `${whiteHeight}%` }}
            />
            <div
              className="w-full bg-slate-900 transition-all duration-500 ease-out"
              style={{ height: `${blackPercent}%` }}
            />
          </>
        ) : (
          <>
            <div
              className="w-full bg-slate-900 transition-all duration-500 ease-out"
              style={{ height: `${blackPercent}%` }}
            />
            <div
              className="w-full bg-slate-100 transition-all duration-500 ease-out"
              style={{ height: `${whiteHeight}%` }}
            />
          </>
        )}

        {/* Center 0.00 marker */}
        <div className="absolute top-1/2 left-0 right-0 h-px bg-emerald-500/40 pointer-events-none" />

        {/* Evaluation Label */}
        <div
          className={`absolute left-0 right-0 text-center text-[10px] font-mono font-bold px-0.5 py-1 pointer-events-none ${
            favored === 'black'
              ? topIsWhite
                ? 'bottom-1 text-slate-100'
                : 'top-1 text-slate-100'
              : topIsWhite
                ? 'top-1 text-slate-900'
                : 'bottom-1 text-slate-900'
          }`}
        >
          {isAnalyzing && scoreCp === undefined && scoreMate === undefined
            ? '...'
            : label}
        </div>
      </div>

      <span className="text-[10px] font-mono font-semibold text-slate-400">
        {label}
      </span>
    </div>
  );
};
