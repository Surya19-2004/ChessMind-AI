import React, { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Activity,
  BookOpen,
  Check,
  Copy,
  History,
  Layers,
  Play,
} from 'lucide-react';
import type {
  AnalysisState,
  CandidateMove,
  FenValidationResult,
  HistoryEntry,
  PieceColor,
} from '../types/chess';
import {
  PRACTICE_PRESETS,
  fenToMatrix,
  formatEvalScore,
} from '../utils/chessHelpers';

interface BottomDashboardProps {
  fen: string;
  validation: FenValidationResult;
  sideToMove: PieceColor;
  analysis: AnalysisState;
  history: HistoryEntry[];
  historyIndex: number;
  onSelectHistoryIndex: (idx: number) => void;
  onPlayCandidate: (
    from: string,
    to: string,
    promotion?: CandidateMove['promotion']
  ) => void;
  onHoverCandidate?: (candidate: CandidateMove | null) => void;
  onLoadPreset: (fen: string) => void;
}

export const BottomDashboard: React.FC<BottomDashboardProps> = ({
  fen,
  validation,
  sideToMove,
  analysis,
  history,
  historyIndex,
  onSelectHistoryIndex,
  onPlayCandidate,
  onHoverCandidate,
  onLoadPreset,
}) => {
  const [copiedFen, setCopiedFen] = useState(false);

  const positionSummary = useMemo(() => {
    const matrix = fenToMatrix(fen);
    const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    let whiteMat = 0;
    let blackMat = 0;
    let totalPieces = 0;

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = matrix[r][c];
        if (!cell) continue;
        totalPieces++;
        if (cell.color === 'w') whiteMat += values[cell.type];
        else blackMat += values[cell.type];
      }
    }

    let inCheck = false;
    let legalMovesCount = 0;
    let castlingText = 'None';
    if (validation.valid) {
      try {
        const chess = new Chess(fen);
        inCheck = chess.inCheck();
        legalMovesCount = chess.moves().length;
        const cField = fen.split(/\s+/)[2] || '-';
        castlingText = cField === '-' ? 'None' : cField;
      } catch {
        // ignore
      }
    }

    const phase =
      totalPieces >= 24
        ? 'Opening / Early Middlegame'
        : totalPieces >= 12
          ? 'Middlegame'
          : 'Endgame';

    return {
      whiteMat,
      blackMat,
      matDiff: whiteMat - blackMat,
      phase,
      inCheck,
      legalMovesCount,
      castlingText,
    };
  }, [fen, validation.valid]);

  // Group move history into pairs (White move + Black move)
  const movePairs = useMemo(() => {
    const pairs: {
      moveNumber: number;
      white?: HistoryEntry & { index: number };
      black?: HistoryEntry & { index: number };
    }[] = [];

    for (let i = 0; i < history.length; i++) {
      const entry = history[i];
      if (entry.color === 'w' || pairs.length === 0) {
        pairs.push({
          moveNumber: Math.floor(i / 2) + 1,
          white: entry.color === 'w' ? { ...entry, index: i } : undefined,
          black: entry.color === 'b' ? { ...entry, index: i } : undefined,
        });
      } else {
        const last = pairs[pairs.length - 1];
        if (!last.black) {
          last.black = { ...entry, index: i };
        } else {
          pairs.push({
            moveNumber: pairs.length + 1,
            black: { ...entry, index: i },
          });
        }
      }
    }
    return pairs;
  }, [history]);

  const handleCopyFen = async () => {
    try {
      await navigator.clipboard.writeText(fen);
      setCopiedFen(true);
      setTimeout(() => setCopiedFen(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Candidate Moves Table */}
      <div className="lg:col-span-5 bg-[#0f172a]/90 border border-slate-800/90 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col">
        <div className="flex items-center justify-between mb-3.5">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            Candidate Moves
          </h3>
          <span className="text-[11px] text-slate-400 font-mono">
            Top {analysis.candidates.length || 0} Engine Lines
          </span>
        </div>

        {analysis.candidates.length === 0 ? (
          <div className="flex-1 flex items-center justify-center rounded-xl bg-slate-900/60 border border-slate-800/80 p-6 text-center text-xs text-slate-400">
            {analysis.status === 'analyzing'
              ? 'Evaluating candidate variations with Stockfish...'
              : 'Run position analysis to compare the top 3 candidate moves.'}
          </div>
        ) : (
          <div className="space-y-2.5 flex-1">
            {analysis.candidates.map((cand) => {
              const evalInfo = formatEvalScore(
                cand.scoreCp,
                cand.scoreMate,
                sideToMove
              );
              const isBest = cand.rank === 1;

              return (
                <div
                  key={`${cand.rank}-${cand.uci}`}
                  onMouseEnter={() => onHoverCandidate?.(cand)}
                  onMouseLeave={() => onHoverCandidate?.(null)}
                  className={`rounded-xl p-3 border transition ${
                    isBest
                      ? 'bg-emerald-500/10 border-emerald-500/40'
                      : 'bg-slate-900/70 border-slate-800 hover:border-sky-500/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          isBest
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-sky-300'
                        }`}
                      >
                        #{cand.rank}
                      </span>
                      <span className="text-sm font-bold font-mono text-white">
                        {cand.san}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        ({cand.from}→{cand.to})
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-md text-xs font-mono font-bold ${
                          isBest
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-800 text-slate-200'
                        }`}
                      >
                        {evalInfo.label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onPlayCandidate(cand.from, cand.to, cand.promotion)
                        }
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-slate-300 transition cursor-pointer"
                        title={`Play ${cand.san}`}
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 mt-1.5 truncate">
                    PV: {cand.pvSan.join(' ')}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Position Analysis & Practice Presets */}
      <div className="lg:col-span-4 bg-[#0f172a]/90 border border-slate-800/90 rounded-2xl p-4 sm:p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            Position Analysis
          </h3>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
              validation.valid
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
            }`}
          >
            {validation.valid ? 'Valid FEN' : 'Invalid FEN'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5">
            <span className="block text-[10px] uppercase text-slate-400">
              Turn & Phase
            </span>
            <span className="font-semibold text-white mt-0.5 block">
              {sideToMove === 'w' ? 'White' : 'Black'} •{' '}
              {positionSummary.phase.split(' ')[0]}
            </span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5">
            <span className="block text-[10px] uppercase text-slate-400">
              Material Balance
            </span>
            <span className="font-mono font-semibold text-white mt-0.5 block">
              {positionSummary.matDiff === 0
                ? 'Equal (0)'
                : positionSummary.matDiff > 0
                  ? `White +${positionSummary.matDiff}`
                  : `Black +${Math.abs(positionSummary.matDiff)}`}
            </span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5">
            <span className="block text-[10px] uppercase text-slate-400">
              Legal Moves
            </span>
            <span className="font-mono font-semibold text-white mt-0.5 block">
              {positionSummary.legalMovesCount}{' '}
              {positionSummary.inCheck ? '(In Check!)' : ''}
            </span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5">
            <span className="block text-[10px] uppercase text-slate-400">
              Castling Rights
            </span>
            <span className="font-mono font-semibold text-white mt-0.5 block">
              {positionSummary.castlingText}
            </span>
          </div>
        </div>

        {/* Copyable Current FEN */}
        <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Current FEN
            </span>
            <button
              type="button"
              onClick={handleCopyFen}
              className="text-[11px] text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
            >
              {copiedFen ? (
                <>
                  <Check className="w-3 h-3" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" /> Copy FEN
                </>
              )}
            </button>
          </div>
          <code className="text-[11px] font-mono text-slate-300 break-all block">
            {fen}
          </code>
        </div>

        {/* Quick Practice Study Positions */}
        <div className="space-y-1.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
            Practice & Study Positions
          </span>
          <div className="flex flex-wrap gap-1.5">
            {PRACTICE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onLoadPreset(preset.fen)}
                title={preset.description}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-emerald-500/15 border border-slate-800 hover:border-emerald-500/40 text-[11px] font-medium text-slate-300 hover:text-emerald-300 transition cursor-pointer"
              >
                {preset.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Move History */}
      <div className="lg:col-span-3 bg-[#0f172a]/90 border border-slate-800/90 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col">
        <div className="flex items-center justify-between mb-3.5">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <History className="w-4 h-4 text-emerald-400" />
            Move History
          </h3>
          <span className="text-[11px] text-slate-400 font-mono">
            {history.length} {history.length === 1 ? 'ply' : 'plies'}
          </span>
        </div>

        {history.length === 0 ? (
          <div className="flex-1 flex items-center justify-center rounded-xl bg-slate-900/60 border border-slate-800/80 p-6 text-center text-xs text-slate-400">
            Play moves on the board or import a PGN to view move history.
          </div>
        ) : (
          <div className="flex-1 max-h-[240px] overflow-y-auto pr-1 space-y-1">
            {movePairs.map((pair) => (
              <div
                key={pair.moveNumber}
                className="grid grid-cols-[2rem_1fr_1fr] items-center gap-1 text-xs font-mono"
              >
                <span className="text-slate-500 text-right pr-1.5">
                  {pair.moveNumber}.
                </span>
                {pair.white ? (
                  <button
                    type="button"
                    onClick={() => onSelectHistoryIndex(pair.white!.index)}
                    className={`text-left px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      historyIndex === pair.white.index
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {pair.white.san}
                  </button>
                ) : (
                  <span className="px-2.5 py-1 text-slate-600">...</span>
                )}

                {pair.black ? (
                  <button
                    type="button"
                    onClick={() => onSelectHistoryIndex(pair.black!.index)}
                    className={`text-left px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      historyIndex === pair.black.index
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {pair.black.san}
                  </button>
                ) : (
                  <span />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
