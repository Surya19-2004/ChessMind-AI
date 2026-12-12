import React from 'react';
import {
  AlertTriangle,
  Check,
  Eraser,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { FenValidationResult, PieceCode, PieceColor } from '../types/chess';
import { StauntonPiece } from './StauntonPiece';

const PALETTE_WHITE: PieceCode[] = ['wk', 'wq', 'wr', 'wb', 'wn', 'wp'];
const PALETTE_BLACK: PieceCode[] = ['bk', 'bq', 'br', 'bb', 'bn', 'bp'];

interface BoardEditorControlsProps {
  selectedPiece: PieceCode | 'eraser';
  onSelectPiece: (piece: PieceCode | 'eraser') => void;
  turn: PieceColor;
  onChangeTurn: (turn: PieceColor) => void;
  castling: string;
  onToggleCastling: (flag: 'K' | 'Q' | 'k' | 'q') => void;
  onClearBoard: () => void;
  onResetStart: () => void;
  onDoneEditing: () => void;
  validation: FenValidationResult;
  lowConfidenceCount: number;
}

export const BoardEditorControls: React.FC<BoardEditorControlsProps> = ({
  selectedPiece,
  onSelectPiece,
  turn,
  onChangeTurn,
  castling,
  onToggleCastling,
  onClearBoard,
  onResetStart,
  onDoneEditing,
  validation,
  lowConfidenceCount,
}) => {
  return (
    <div className="rounded-2xl bg-slate-900/95 border border-amber-500/40 p-4 space-y-3.5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
            Manual Board Editor & Correction
          </h3>
          <p className="text-[11px] text-slate-400">
            Select a piece or eraser below, then click squares on the board.
            {lowConfidenceCount > 0
              ? ` ${lowConfidenceCount} uncertain square(s) highlighted in amber.`
              : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onDoneEditing}
          disabled={!validation.valid}
          className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed"
        >
          <Check className="w-3.5 h-3.5" />
          Apply & Analyze
        </button>
      </div>

      {/* Piece Palette */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {PALETTE_WHITE.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onSelectPiece(code)}
              className={`w-10 h-10 p-1 rounded-xl border transition cursor-pointer ${
                selectedPiece === code
                  ? 'bg-emerald-500/20 border-emerald-400 ring-2 ring-emerald-400/30'
                  : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
              }`}
              title={`Place ${code.toUpperCase()}`}
            >
              <StauntonPiece piece={code} />
            </button>
          ))}
          <div className="w-px h-7 bg-slate-700 mx-1 hidden sm:block" />
          {PALETTE_BLACK.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onSelectPiece(code)}
              className={`w-10 h-10 p-1 rounded-xl border transition cursor-pointer ${
                selectedPiece === code
                  ? 'bg-emerald-500/20 border-emerald-400 ring-2 ring-emerald-400/30'
                  : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
              }`}
              title={`Place ${code.toUpperCase()}`}
            >
              <StauntonPiece piece={code} />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onSelectPiece('eraser')}
            className={`px-3 h-10 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              selectedPiece === 'eraser'
                ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:border-slate-500'
            }`}
            title="Click any square to clear its piece"
          >
            <Eraser className="w-4 h-4" />
            Clear Square
          </button>
        </div>
      </div>

      {/* Turn, Castling & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => onChangeTurn('w')}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                turn === 'w'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              White to Move
            </button>
            <button
              type="button"
              onClick={() => onChangeTurn('b')}
              className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                turn === 'b'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Black to Move
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <span className="text-slate-400">Castling:</span>
            {(['K', 'Q', 'k', 'q'] as const).map((flag) => (
              <button
                key={flag}
                type="button"
                onClick={() => onToggleCastling(flag)}
                className={`w-6 h-6 rounded-md font-mono font-bold border cursor-pointer ${
                  castling.includes(flag)
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-500'
                }`}
              >
                {flag}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClearBoard}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Empty Board
          </button>
          <button
            type="button"
            onClick={onResetStart}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Start Setup
          </button>
        </div>
      </div>

      {/* Live Validation Feedback */}
      {!validation.valid && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{validation.error}</span>
        </div>
      )}
    </div>
  );
};
