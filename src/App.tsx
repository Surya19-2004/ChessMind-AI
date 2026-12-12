import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Edit3,
  FileText,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Square as StopIcon,
  Upload,
} from 'lucide-react';
import type {
  AnalysisState,
  BoardOrientation,
  CandidateMove,
  HistoryEntry,
  MoveArrow,
  PieceCode,
  PieceColor,
  PieceType,
  RecognitionResult,
} from './types/chess';
import {
  START_FEN,
  createEmptyMatrix,
  fenToMatrix,
  importPgnText,
  matrixToFen,
  squareToMatrixIndices,
  validateFen,
} from './utils/chessHelpers';
import { StockfishAnalyzer } from './services/stockfishEngine';
import { ChessBoard } from './components/ChessBoard';
import { EvalBar } from './components/EvalBar';
import { RecommendationPanel } from './components/RecommendationPanel';
import { BoardEditorControls } from './components/BoardEditorControls';
import { BottomDashboard } from './components/BottomDashboard';
import { VisionModal } from './components/VisionModal';

const DEPTH_OPTIONS = [
  { value: 8, label: 'Depth 8 (Fast)' },
  { value: 12, label: 'Depth 12 (Balanced)' },
  { value: 15, label: 'Depth 15 (Strong)' },
  { value: 18, label: 'Depth 18 (Deep)' },
  { value: 20, label: 'Depth 20 (Master)' },
];

export default function App() {
  const [rootFen, setRootFen] = useState<string>(START_FEN);
  const [currentFen, setCurrentFen] = useState<string>(START_FEN);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [orientation, setOrientation] = useState<BoardOrientation>('white');
  const [depth, setDepth] = useState<number>(14);
  const [activeTab, setActiveTab] = useState<'best' | 'top3'>('best');
  const [autoAnalyze, setAutoAnalyze] = useState<boolean>(true);

  // Inputs & Modals
  const [fenInput, setFenInput] = useState<string>(START_FEN);
  const [fenError, setFenError] = useState<string | null>(null);
  const [showPgnPanel, setShowPgnPanel] = useState<boolean>(false);
  const [pgnInput, setPgnInput] = useState<string>('');
  const [pgnError, setPgnError] = useState<string | null>(null);

  // Vision & Manual Editor State
  const [visionModalOpen, setVisionModalOpen] = useState<boolean>(false);
  const [visionMode, setVisionMode] = useState<'upload' | 'capture'>('upload');
  const [editMode, setEditMode] = useState<boolean>(false);
  const [selectedPalettePiece, setSelectedPalettePiece] = useState<
    PieceCode | 'eraser'
  >('wp');
  const [lowConfidenceSquares, setLowConfidenceSquares] = useState<string[]>(
    []
  );

  // Hover highlight for alternative candidate arrows
  const [hoveredCandidate, setHoveredCandidate] =
    useState<CandidateMove | null>(null);

  // Real Stockfish Analyzer
  const engineRef = useRef<StockfishAnalyzer | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisState>({
    status: 'idle',
    fen: null,
    depth: 0,
    targetDepth: 14,
    candidates: [],
    bestMove: null,
    error: null,
  });

  useEffect(() => {
    const analyzer = new StockfishAnalyzer();
    engineRef.current = analyzer;
    const unsubscribe = analyzer.subscribe(setAnalysis);

    // Trigger initial analysis of starting position
    void analyzer.analyze(START_FEN, 14);

    return () => {
      unsubscribe();
      analyzer.terminate();
      engineRef.current = null;
    };
  }, []);

  const validation = useMemo(() => validateFen(currentFen), [currentFen]);

  const sideToMove: PieceColor = useMemo(() => {
    const parts = currentFen.trim().split(/\s+/);
    return parts[1] === 'b' ? 'b' : 'w';
  }, [currentFen]);

  const castlingRights: string = useMemo(() => {
    const parts = currentFen.trim().split(/\s+/);
    return parts[2] || '-';
  }, [currentFen]);

  const lastMove = useMemo(() => {
    if (historyIndex >= 0 && history[historyIndex]) {
      return {
        from: history[historyIndex].from,
        to: history[historyIndex].to,
      };
    }
    return null;
  }, [history, historyIndex]);

  const triggerAnalysis = useCallback(
    (targetFen: string, targetDepth: number) => {
      const check = validateFen(targetFen);
      if (!check.valid) {
        engineRef.current?.clear();
        return;
      }
      void engineRef.current?.analyze(targetFen, targetDepth);
    },
    []
  );

  const loadCustomFenPosition = useCallback(
    (newFen: string, keepEditMode = false) => {
      const trimmed = newFen.trim();
      setRootFen(trimmed);
      setCurrentFen(trimmed);
      setFenInput(trimmed);
      setHistory([]);
      setHistoryIndex(-1);
      setFenError(null);
      setHoveredCandidate(null);
      if (!keepEditMode) {
        setEditMode(false);
        setLowConfidenceSquares([]);
      }

      const check = validateFen(trimmed);
      if (check.valid && autoAnalyze && !keepEditMode) {
        triggerAnalysis(trimmed, depth);
      } else if (!check.valid || keepEditMode) {
        engineRef.current?.clear();
      }
    },
    [autoAnalyze, depth, triggerAnalysis]
  );

  // Play legal move via chess.js
  const handleMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (editMode) return false;
      try {
        const chess = new Chess(currentFen);
        const move = chess.move({ from, to, promotion });
        if (!move) return false;

        const nextFen = chess.fen();
        const entry: HistoryEntry = {
          ply: historyIndex + 2,
          san: move.san,
          uci: `${move.from}${move.to}${move.promotion ?? ''}`,
          from: move.from,
          to: move.to,
          color: move.color as PieceColor,
          fen: nextFen,
        };

        const truncated = history.slice(0, historyIndex + 1);
        const nextHistory = [...truncated, entry];

        setHistory(nextHistory);
        setHistoryIndex(nextHistory.length - 1);
        setCurrentFen(nextFen);
        setFenInput(nextFen);
        setFenError(null);
        setHoveredCandidate(null);

        if (autoAnalyze) {
          triggerAnalysis(nextFen, depth);
        } else {
          engineRef.current?.clear();
        }
        return true;
      } catch {
        return false;
      }
    },
    [currentFen, editMode, history, historyIndex, autoAnalyze, depth, triggerAnalysis]
  );

  // Undo / Redo / History Navigation
  const jumpToHistoryIndex = useCallback(
    (idx: number) => {
      if (idx < -1 || idx >= history.length) return;
      const targetFen = idx === -1 ? rootFen : history[idx].fen;
      setHistoryIndex(idx);
      setCurrentFen(targetFen);
      setFenInput(targetFen);
      setFenError(null);
      setHoveredCandidate(null);
      if (autoAnalyze) {
        triggerAnalysis(targetFen, depth);
      } else {
        engineRef.current?.clear();
      }
    },
    [history, rootFen, autoAnalyze, depth, triggerAnalysis]
  );

  const handleUndo = () => {
    if (historyIndex >= 0) {
      jumpToHistoryIndex(historyIndex - 1);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      jumpToHistoryIndex(historyIndex + 1);
    }
  };

  const handleResetBoard = () => {
    setLowConfidenceSquares([]);
    setEditMode(false);
    loadCustomFenPosition(START_FEN);
  };

  // Manual FEN Import
  const handleLoadFenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateFen(fenInput);
    if (!check.valid) {
      setFenError(check.error || 'Invalid FEN position.');
      engineRef.current?.clear();
      return;
    }
    setFenError(null);
    loadCustomFenPosition(fenInput);
  };

  // PGN Import
  const handleImportPgn = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = importPgnText(pgnInput);
    if (!parsed.ok) {
      setPgnError(parsed.error || 'Could not parse PGN.');
      return;
    }
    setPgnError(null);
    setRootFen(parsed.startFen);
    setCurrentFen(parsed.currentFen);
    setFenInput(parsed.currentFen);
    setHistory(parsed.history);
    setHistoryIndex(parsed.history.length - 1);
    setEditMode(false);
    setLowConfidenceSquares([]);
    setShowPgnPanel(false);
    if (autoAnalyze) {
      triggerAnalysis(parsed.currentFen, depth);
    }
  };

  // Manual Board Editor Handlers
  const handleEditSquare = (square: string, piece: PieceCode | 'eraser') => {
    const matrix = fenToMatrix(currentFen);
    const { row, col } = squareToMatrixIndices(square);
    if (row < 0 || row > 7 || col < 0 || col > 7) return;

    if (piece === 'eraser') {
      matrix[row][col] = null;
    } else {
      const existing = matrix[row][col];
      const nextColor = piece[0] as PieceColor;
      const nextType = piece[1] as PieceType;
      // Clicking with same piece toggles it off for rapid editing
      if (
        existing &&
        existing.color === nextColor &&
        existing.type === nextType
      ) {
        matrix[row][col] = null;
      } else {
        matrix[row][col] = { color: nextColor, type: nextType };
      }
    }

    const updatedFen = matrixToFen(matrix, sideToMove, castlingRights, '-', 0, 1);
    setRootFen(updatedFen);
    setCurrentFen(updatedFen);
    setFenInput(updatedFen);
    setHistory([]);
    setHistoryIndex(-1);
    setLowConfidenceSquares((prev) => prev.filter((sq) => sq !== square));
  };

  const handleEditorTurnChange = (nextTurn: PieceColor) => {
    const matrix = fenToMatrix(currentFen);
    const updatedFen = matrixToFen(matrix, nextTurn, castlingRights, '-', 0, 1);
    loadCustomFenPosition(updatedFen, true);
  };

  const handleToggleCastling = (flag: 'K' | 'Q' | 'k' | 'q') => {
    const matrix = fenToMatrix(currentFen);
    const set = new Set(
      castlingRights === '-' ? [] : castlingRights.split('')
    );
    if (set.has(flag)) set.delete(flag);
    else set.add(flag);
    const ordered = ['K', 'Q', 'k', 'q'].filter((f) => set.has(f)).join('');
    const updatedFen = matrixToFen(matrix, sideToMove, ordered || '-', '-', 0, 1);
    loadCustomFenPosition(updatedFen, true);
  };

  const handleClearEditorBoard = () => {
    const emptyFen = matrixToFen(createEmptyMatrix(), 'w', '-', '-', 0, 1);
    loadCustomFenPosition(emptyFen, true);
  };

  const handleFinishEditing = () => {
    if (!validation.valid) return;
    setEditMode(false);
    setLowConfidenceSquares([]);
    triggerAnalysis(currentFen, depth);
  };

  // Apply Vision Result
  const handleApplyVisionResult = (res: RecognitionResult) => {
    setOrientation(res.orientationGuess);
    setLowConfidenceSquares(res.lowConfidenceSquares);
    const needsReview =
      !res.validation.valid || res.lowConfidenceSquares.length > 0;
    loadCustomFenPosition(res.fen, needsReview);
    if (!needsReview) {
      triggerAnalysis(res.fen, depth);
    }
  };

  // Visual Arrows on Chessboard (clear distinction between best move & alternatives)
  const boardArrows: MoveArrow[] = useMemo(() => {
    if (!validation.valid || editMode) return [];
    if (analysis.fen && analysis.fen !== currentFen) return [];

    const arrows: MoveArrow[] = [];
    if (activeTab === 'top3') {
      analysis.candidates.forEach((cand, idx) => {
        if (idx === 0) {
          arrows.push({
            from: cand.from,
            to: cand.to,
            color: '#10b981', // Emerald best move
            opacity: 0.92,
          });
        } else {
          arrows.push({
            from: cand.from,
            to: cand.to,
            color: idx === 1 ? '#38bdf8' : '#a78bfa', // Sky / Violet alternatives
            opacity: 0.65,
          });
        }
      });
    } else if (analysis.bestMove) {
      arrows.push({
        from: analysis.bestMove.from,
        to: analysis.bestMove.to,
        color: '#10b981',
        opacity: 0.92,
      });
      if (
        hoveredCandidate &&
        hoveredCandidate.uci !== analysis.bestMove.uci
      ) {
        arrows.push({
          from: hoveredCandidate.from,
          to: hoveredCandidate.to,
          color: '#38bdf8',
          opacity: 0.85,
        });
      }
    }

    return arrows;
  }, [
    validation.valid,
    editMode,
    analysis,
    currentFen,
    activeTab,
    hoveredCandidate,
  ]);

  const isAnalyzing =
    analysis.status === 'analyzing' || analysis.status === 'loading';

  const bestEval =
    analysis.fen === currentFen ? analysis.bestMove : null;

  return (
    <div className="min-h-screen bg-[#080d1a] text-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0a1020]/90 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Logo */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950 font-black flex items-center justify-center shadow-lg shadow-emerald-500/20 text-lg">
              ♞
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                  ChessMind <span className="text-emerald-400">AI</span>
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  <ShieldCheck className="w-3 h-3" />
                  Study & Bot Practice
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                Real-Time Stockfish WASM Analysis • Computer Vision FEN • Plain-Language Explanations
              </p>
            </div>
          </div>

          {/* Primary Vision & Edit Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setVisionMode('upload');
                setVisionModalOpen(true);
              }}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-100 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              Upload Screenshot
            </button>

            <button
              type="button"
              onClick={() => {
                setVisionMode('capture');
                setVisionModalOpen(true);
              }}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-100 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-400" />
              Capture Position
            </button>

            <button
              type="button"
              onClick={() => {
                if (editMode) {
                  handleFinishEditing();
                } else {
                  setEditMode(true);
                  engineRef.current?.clear();
                }
              }}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition cursor-pointer ${
                editMode
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              {editMode ? 'Editing Board' : 'Edit Board'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Top Analysis Controls Bar */}
        <section className="rounded-2xl bg-[#0f172a]/90 border border-slate-800/90 p-3.5 sm:p-4 shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Engine Actions */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => triggerAnalysis(currentFen, depth)}
                disabled={!validation.valid || editMode}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Analyse Position
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.stop()}
                disabled={!isAnalyzing}
                className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 disabled:bg-slate-900 disabled:text-slate-600 text-rose-300 border border-rose-500/35 disabled:border-slate-800 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed"
              >
                <StopIcon className="w-3.5 h-3.5 fill-current" />
                Stop Analysis
              </button>

              <button
                type="button"
                onClick={handleResetBoard}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Board
              </button>

              <button
                type="button"
                onClick={() => setShowPgnPanel((v) => !v)}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  showPgnPanel
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                PGN Import
              </button>
            </div>

            {/* Depth & Auto-Analyze */}
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAnalyze}
                  onChange={(e) => setAutoAnalyze(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-800 text-emerald-500 focus:ring-emerald-500"
                />
                <span>Auto-Analyze Moves</span>
              </label>

              <div className="flex items-center gap-2">
                <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                <select
                  aria-label="Analysis depth"
                  value={depth}
                  onChange={(e) => {
                    const nextDepth = Number(e.target.value);
                    setDepth(nextDepth);
                    if (validation.valid && !editMode) {
                      triggerAnalysis(currentFen, nextDepth);
                    }
                  }}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-100 focus:outline-none focus:border-emerald-500 cursor-pointer"
                >
                  {DEPTH_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* FEN Input Bar */}
          <form
            onSubmit={handleLoadFenSubmit}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-800/80"
          >
            <div className="flex-1 flex items-center bg-slate-950/90 border border-slate-800 focus-within:border-emerald-500/70 rounded-xl px-3 py-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-2.5 shrink-0">
                FEN
              </span>
              <input
                type="text"
                value={fenInput}
                onChange={(e) => {
                  setFenInput(e.target.value);
                  if (fenError) setFenError(null);
                }}
                placeholder="Paste a FEN string to load any position..."
                aria-label="FEN input"
                className="w-full bg-transparent text-xs font-mono text-slate-200 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 border border-slate-700 text-xs font-bold text-slate-100 transition cursor-pointer shrink-0"
            >
              Load FEN
            </button>
          </form>

          {fenError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{fenError}</span>
            </div>
          )}

          {/* Collapsible PGN Import Drawer */}
          {showPgnPanel && (
            <form
              onSubmit={handleImportPgn}
              className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-200">
                  Paste PGN Game or Move Sequence
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setPgnInput(
                      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7'
                    )
                  }
                  className="text-[11px] text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  Insert Sample Ruy Lopez
                </button>
              </div>
              <textarea
                rows={3}
                value={pgnInput}
                onChange={(e) => {
                  setPgnInput(e.target.value);
                  if (pgnError) setPgnError(null);
                }}
                placeholder="e.g. 1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6"
                className="w-full rounded-xl bg-slate-900 border border-slate-700 p-2.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
              />
              {pgnError && (
                <p className="text-xs text-rose-300">{pgnError}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPgnPanel(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300 hover:text-white cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Import PGN
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Core Two-Column Workspace: Left = Board + Eval Bar, Right = Best Move Recommendation */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Section: Chessboard + Eval Bar + Board Controls */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-[#0f172a]/90 border border-slate-800/90 rounded-2xl p-3 sm:p-5 shadow-2xl">
              {/* Top Player Strip */}
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-3 h-3 rounded-full border ${
                      orientation === 'white'
                        ? 'bg-slate-900 border-slate-500'
                        : 'bg-white border-slate-300'
                    }`}
                  />
                  <span className="text-xs font-semibold text-slate-300">
                    {orientation === 'white' ? 'Black' : 'White'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 ${
                      sideToMove === 'w'
                        ? 'bg-slate-100 text-slate-900'
                        : 'bg-slate-800 text-slate-100 border border-slate-600'
                    }`}
                  >
                    <Sparkles className="w-3 h-3 text-emerald-500" />
                    {sideToMove === 'w' ? 'White to Move' : 'Black to Move'}
                  </span>
                </div>
              </div>

              {/* Eval Bar + Interactive Chessboard */}
              <div className="flex items-stretch gap-2.5 sm:gap-3.5 max-w-[620px] mx-auto">
                <EvalBar
                  scoreCp={bestEval?.scoreCp}
                  scoreMate={bestEval?.scoreMate}
                  sideToMove={sideToMove}
                  orientation={orientation}
                  isAnalyzing={isAnalyzing}
                />

                <div className="flex-1 min-w-0">
                  <ChessBoard
                    fen={currentFen}
                    orientation={orientation}
                    onMove={handleMove}
                    lastMove={lastMove}
                    arrows={boardArrows}
                    editMode={editMode}
                    selectedPalettePiece={selectedPalettePiece}
                    onEditSquare={handleEditSquare}
                    lowConfidenceSquares={lowConfidenceSquares}
                  />
                </div>
              </div>

              {/* Bottom Player Strip & Navigation Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-3 border-t border-slate-800/80">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-3 h-3 rounded-full border ${
                      orientation === 'white'
                        ? 'bg-white border-slate-300'
                        : 'bg-slate-900 border-slate-500'
                    }`}
                  />
                  <span className="text-xs font-semibold text-slate-300">
                    {orientation === 'white' ? 'White' : 'Black'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={historyIndex < 0 || editMode}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center gap-1 transition cursor-pointer disabled:cursor-not-allowed"
                    title="Undo move"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={handleRedo}
                    disabled={historyIndex >= history.length - 1 || editMode}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center gap-1 transition cursor-pointer disabled:cursor-not-allowed"
                    title="Redo move"
                  >
                    Redo
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setOrientation((o) => (o === 'white' ? 'black' : 'white'))
                    }
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
                    title="Flip board orientation"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-emerald-400" />
                    Flip ({orientation === 'white' ? 'White' : 'Black'})
                  </button>
                </div>
              </div>
            </div>

            {/* Manual Board Editor Controls */}
            {editMode && (
              <BoardEditorControls
                selectedPiece={selectedPalettePiece}
                onSelectPiece={setSelectedPalettePiece}
                turn={sideToMove}
                onChangeTurn={handleEditorTurnChange}
                castling={castlingRights}
                onToggleCastling={handleToggleCastling}
                onClearBoard={handleClearEditorBoard}
                onResetStart={handleResetBoard}
                onDoneEditing={handleFinishEditing}
                validation={validation}
                lowConfidenceCount={lowConfidenceSquares.length}
              />
            )}
          </div>

          {/* Right Section: Best Move Recommendation Panel */}
          <div className="lg:col-span-5 lg:sticky lg:top-20">
            <RecommendationPanel
              analysis={analysis}
              sideToMove={sideToMove}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              isPositionValid={validation.valid}
              validationError={validation.error}
              onPlayMove={(from, to, promo) => handleMove(from, to, promo)}
              onHoverCandidate={setHoveredCandidate}
            />
          </div>
        </section>

        {/* Below: Candidate Moves, Position Analysis & Move History */}
        <BottomDashboard
          fen={currentFen}
          validation={validation}
          sideToMove={sideToMove}
          analysis={analysis}
          history={history}
          historyIndex={historyIndex}
          onSelectHistoryIndex={jumpToHistoryIndex}
          onPlayCandidate={(from, to, promo) => handleMove(from, to, promo)}
          onHoverCandidate={setHoveredCandidate}
          onLoadPreset={(fen) => loadCustomFenPosition(fen)}
        />
      </main>

      {/* Computer Vision Upload & Capture Modal */}
      <VisionModal
        isOpen={visionModalOpen}
        initialMode={visionMode}
        onClose={() => setVisionModalOpen(false)}
        onApplyPosition={handleApplyVisionResult}
      />
    </div>
  );
}
