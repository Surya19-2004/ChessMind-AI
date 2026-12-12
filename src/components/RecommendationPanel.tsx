import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  CheckCircle2,
  Cpu,
  Loader2,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import type {
  AnalysisState,
  CandidateMove,
  PieceCode,
  PieceColor,
} from '../types/chess';
import { formatEvalScore } from '../utils/chessHelpers';
import { StauntonPiece } from './StauntonPiece';

interface RecommendationPanelProps {
  analysis: AnalysisState;
  sideToMove: PieceColor;
  activeTab: 'best' | 'top3';
  onTabChange: (tab: 'best' | 'top3') => void;
  isPositionValid: boolean;
  validationError?: string;
  onPlayMove: (from: string, to: string, promotion?: CandidateMove['promotion']) => void;
  onHoverCandidate?: (candidate: CandidateMove | null) => void;
}

export const RecommendationPanel: React.FC<RecommendationPanelProps> = ({
  analysis,
  sideToMove,
  activeTab,
  onTabChange,
  isPositionValid,
  validationError,
  onPlayMove,
  onHoverCandidate,
}) => {
  const { status, depth, targetDepth, candidates, bestMove, error, gameOverReason } =
    analysis;

  const isAnalyzing = status === 'analyzing' || status === 'loading';
  const progressPercent =
    targetDepth > 0 ? Math.min(100, Math.round((depth / targetDepth) * 100)) : 0;

  return (
    <div className="bg-[#0f172a]/90 border border-slate-800/90 rounded-2xl shadow-xl flex flex-col h-full overflow-hidden">
      {/* Header + Tabs */}
      <div className="px-5 py-4 border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-3 bg-[#111b30]/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Brain className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white tracking-tight">
              AI Move Recommendation
            </h2>
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-3 h-3 text-emerald-400" />
              <span>
                Stockfish 19 NNUE{' '}
                {depth > 0 ? `• Depth ${depth}/${targetDepth}` : ''}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center bg-slate-900/90 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => onTabChange('best')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === 'best'
                ? 'bg-emerald-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Best Move
          </button>
          <button
            type="button"
            onClick={() => onTabChange('top3')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
              activeTab === 'top3'
                ? 'bg-emerald-500 text-slate-950 shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Top 3 Moves
          </button>
        </div>
      </div>

      {/* Loading Progress Bar */}
      {isAnalyzing && (
        <div className="px-5 py-2.5 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-emerald-300 font-medium">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>
              {status === 'loading'
                ? 'Initializing Stockfish WASM engine...'
                : `Analyzing position (depth ${depth}/${targetDepth})...`}
            </span>
          </div>
          <div className="w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-200"
              style={{ width: `${Math.max(10, progressPercent)}%` }}
            />
          </div>
        </div>
      )}

      {/* Body */}
      <div className="p-5 flex-1 overflow-y-auto space-y-5">
        {/* Invalid Position Gate */}
        {!isPositionValid ? (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 p-4 space-y-2">
            <div className="flex items-center gap-2 text-rose-300 font-semibold text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Invalid Board Position</span>
            </div>
            <p className="text-xs text-rose-200/85 leading-relaxed">
              {validationError ||
                'Correct the board position before running Stockfish analysis.'}
            </p>
          </div>
        ) : status === 'gameover' ? (
          <div className="rounded-2xl bg-slate-900 border border-slate-700 p-5 text-center space-y-2">
            <Trophy className="w-8 h-8 text-emerald-400 mx-auto" />
            <h3 className="text-sm font-bold text-white">Game Complete</h3>
            <p className="text-xs text-slate-300">{gameOverReason}</p>
          </div>
        ) : status === 'error' && error ? (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 p-4 text-xs text-rose-200 flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-rose-300">Engine Error</p>
              <p className="mt-1">{error}</p>
            </div>
          </div>
        ) : !bestMove ? (
          <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-6 text-center space-y-2">
            {isAnalyzing ? (
              <>
                <Loader2 className="w-7 h-7 text-emerald-400 animate-spin mx-auto" />
                <p className="text-sm font-semibold text-slate-200">
                  Calculating best moves...
                </p>
                <p className="text-xs text-slate-400">
                  Evaluating tactical lines and principal variations
                </p>
              </>
            ) : (
              <>
                <Sparkles className="w-7 h-7 text-emerald-400 mx-auto" />
                <p className="text-sm font-semibold text-slate-200">
                  Ready to Analyze
                </p>
                <p className="text-xs text-slate-400">
                  Click <span className="text-emerald-400 font-semibold">Analyse Position</span>{' '}
                  or make a move on the board to get real-time Stockfish recommendations.
                </p>
              </>
            )}
          </div>
        ) : activeTab === 'best' ? (
          <>
            {/* Best Move Hero Card */}
            <BestMoveCard
              move={bestMove}
              sideToMove={sideToMove}
              onPlayMove={onPlayMove}
            />

            {/* Explanation Section */}
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Why This Move Is Recommended
              </h3>

              <div className="flex flex-wrap gap-1.5">
                {bestMove.explanation.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <ul className="space-y-2">
                {bestMove.explanation.reasons.map((reason, idx) => (
                  <li
                    key={idx}
                    className="text-xs sm:text-[13px] text-slate-200 leading-relaxed bg-slate-900/70 border border-slate-800/80 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Expected Opponent Reply */}
            <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5 text-sky-400" />
                  What Opponent Could Play Next
                </span>
                {bestMove.opponentReplySan && (
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono text-xs font-bold">
                    {bestMove.opponentReplySan}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                {bestMove.explanation.opponentThreat}
              </p>
            </div>

            {/* Principal Variation */}
            <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-3.5 space-y-1.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Engine Principal Variation
              </span>
              <p className="text-xs font-mono text-emerald-300/90 leading-relaxed break-words">
                {bestMove.pvSan.join(' ')}
              </p>
            </div>

            {/* Alternative Candidate Moves Preview */}
            {candidates.length > 1 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Alternative Candidate Moves
                  </span>
                  <button
                    type="button"
                    onClick={() => onTabChange('top3')}
                    className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    Compare Top 3 →
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {candidates.slice(1, 3).map((alt) => {
                    const evalInfo = formatEvalScore(
                      alt.scoreCp,
                      alt.scoreMate,
                      sideToMove
                    );
                    return (
                      <button
                        key={alt.uci}
                        type="button"
                        onMouseEnter={() => onHoverCandidate?.(alt)}
                        onMouseLeave={() => onHoverCandidate?.(null)}
                        onClick={() =>
                          onPlayMove(alt.from, alt.to, alt.promotion)
                        }
                        className="text-left p-3 rounded-xl bg-slate-900/70 hover:bg-slate-800/90 border border-slate-800 hover:border-sky-500/40 transition cursor-pointer group"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-sky-400">
                              #{alt.rank}
                            </span>
                            <span className="text-sm font-bold text-white font-mono group-hover:text-sky-300">
                              {alt.san}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {alt.from}→{alt.to}
                            </span>
                          </div>
                          <span className="text-xs font-mono font-semibold text-slate-200 bg-slate-800 px-2 py-0.5 rounded-md">
                            {evalInfo.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">
                          {alt.explanation.reasons[0]}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          /* Top 3 Moves Comparison Tab */
          <div className="space-y-3">
            {candidates.map((cand) => {
              const evalInfo = formatEvalScore(
                cand.scoreCp,
                cand.scoreMate,
                sideToMove
              );
              const isFirst = cand.rank === 1;
              return (
                <div
                  key={`${cand.rank}-${cand.uci}`}
                  onMouseEnter={() => onHoverCandidate?.(cand)}
                  onMouseLeave={() => onHoverCandidate?.(null)}
                  className={`rounded-2xl p-4 border transition space-y-2.5 ${
                    isFirst
                      ? 'bg-emerald-500/10 border-emerald-500/45 shadow-lg shadow-emerald-950/30'
                      : 'bg-slate-900/70 border-slate-800 hover:border-sky-500/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center ${
                          isFirst
                            ? 'bg-emerald-500 text-slate-950'
                            : 'bg-slate-800 text-sky-300 border border-slate-700'
                        }`}
                      >
                        #{cand.rank}
                      </span>
                      <div className="w-7 h-7">
                        <StauntonPiece
                          piece={`${cand.color}${cand.piece}` as PieceCode}
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-extrabold text-white font-mono">
                            {cand.san}
                          </span>
                          <span className="text-xs text-slate-400 font-mono">
                            {cand.from} → {cand.to}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {cand.pieceName} • Depth {cand.depth}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold ${
                          isFirst
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-slate-800 text-slate-200'
                        }`}
                      >
                        {evalInfo.label}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onPlayMove(cand.from, cand.to, cand.promotion)
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          isFirst
                            ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            : 'bg-slate-800 hover:bg-slate-700 text-white'
                        }`}
                      >
                        Play
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {cand.explanation.reasons[0]}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70 text-[11px]">
                    <span className="font-mono text-slate-400 truncate max-w-[70%]">
                      Line: {cand.pvSan.slice(0, 6).join(' ')}
                    </span>
                    {cand.opponentReplySan && (
                      <span className="text-sky-300 font-mono">
                        Reply: {cand.opponentReplySan}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer Fair-Play Reminder */}
      <div className="px-5 py-2.5 border-t border-slate-800/80 bg-slate-950/50 flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          For offline study, puzzles & permitted bot practice
        </span>
        <span className="font-mono text-slate-500">UCI • MultiPV 3</span>
      </div>
    </div>
  );
};

const BestMoveCard: React.FC<{
  move: CandidateMove;
  sideToMove: PieceColor;
  onPlayMove: (from: string, to: string, promotion?: CandidateMove['promotion']) => void;
}> = ({ move, sideToMove, onPlayMove }) => {
  const evalInfo = formatEvalScore(move.scoreCp, move.scoreMate, sideToMove);

  return (
    <div className="rounded-2xl bg-gradient-to-br from-emerald-500/15 via-slate-900 to-slate-900 border border-emerald-500/40 p-4 shadow-lg">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <div className="w-14 h-14 rounded-2xl bg-slate-950/70 border border-emerald-500/30 p-1.5 flex items-center justify-center shrink-0">
            <StauntonPiece piece={`${move.color}${move.piece}` as PieceCode} />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-slate-950 text-[10px] font-extrabold uppercase tracking-wider">
                Best Move
              </span>
              <span className="text-xs text-slate-400 font-medium">
                {move.pieceName}
              </span>
            </div>

            <div className="flex items-baseline gap-2.5 mt-1">
              <span className="text-2xl sm:text-3xl font-extrabold text-white font-mono tracking-tight">
                {move.san}
              </span>
              <span className="text-xs sm:text-sm font-mono text-emerald-300 flex items-center gap-1">
                <span className="px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-200">
                  {move.from}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-emerald-400" />
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-500/30">
                  {move.to}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="px-3 py-1 rounded-xl bg-slate-950/80 border border-emerald-500/30 text-right">
            <span className="block text-[10px] uppercase text-slate-400">
              Eval
            </span>
            <span className="text-base font-mono font-extrabold text-emerald-300">
              {evalInfo.label}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onPlayMove(move.from, move.to, move.promotion)}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition shadow-md shadow-emerald-500/20 cursor-pointer"
          >
            Play Move
          </button>
        </div>
      </div>

      {/* Quick Metadata Strip */}
      <div className="grid grid-cols-3 gap-2 mt-3.5 pt-3 border-t border-emerald-500/20 text-center">
        <div className="bg-slate-950/50 rounded-lg py-1.5 px-2">
          <span className="block text-[10px] uppercase text-slate-400">
            Piece
          </span>
          <span className="text-xs font-semibold text-white">
            {move.pieceName}
          </span>
        </div>
        <div className="bg-slate-950/50 rounded-lg py-1.5 px-2">
          <span className="block text-[10px] uppercase text-slate-400">
            From Square
          </span>
          <span className="text-xs font-mono font-bold text-white">
            {move.from}
          </span>
        </div>
        <div className="bg-slate-950/50 rounded-lg py-1.5 px-2">
          <span className="block text-[10px] uppercase text-slate-400">
            To Square
          </span>
          <span className="text-xs font-mono font-bold text-emerald-300">
            {move.to}
          </span>
        </div>
      </div>
    </div>
  );
};
