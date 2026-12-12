import { Chess } from 'chess.js';
import type { AnalysisState, CandidateMove, PieceType } from '../types/chess';
import { PIECE_NAMES } from '../components/StauntonPiece';
import { parseUciMove, pvUciToSan, validateFen } from '../utils/chessHelpers';
import { generateMoveExplanation } from './moveExplainer';

export interface ParsedInfoLine {
  depth: number;
  multipv: number;
  scoreCp?: number;
  scoreMate?: number;
  nodes?: number;
  nps?: number;
  pvUci: string[];
  isBound: boolean;
}

export function parseUciInfoLine(line: string): ParsedInfoLine | null {
  if (!line.startsWith('info ')) return null;
  if (!line.includes(' pv ') || !line.includes(' score ')) return null;

  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let scoreCp: number | undefined;
  let scoreMate: number | undefined;
  let nodes: number | undefined;
  let nps: number | undefined;
  let pvUci: string[] = [];
  const isBound =
    tokens.includes('upperbound') || tokens.includes('lowerbound');

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'depth' && tokens[i + 1]) {
      depth = Number(tokens[++i]);
    } else if (tok === 'multipv' && tokens[i + 1]) {
      multipv = Number(tokens[++i]);
    } else if (tok === 'nodes' && tokens[i + 1]) {
      nodes = Number(tokens[++i]);
    } else if (tok === 'nps' && tokens[i + 1]) {
      nps = Number(tokens[++i]);
    } else if (tok === 'score' && tokens[i + 1]) {
      const kind = tokens[++i];
      if (kind === 'cp' && tokens[i + 1]) {
        scoreCp = Number(tokens[++i]);
      } else if (kind === 'mate' && tokens[i + 1]) {
        scoreMate = Number(tokens[++i]);
      }
    } else if (tok === 'pv') {
      pvUci = tokens.slice(i + 1);
      break;
    }
  }

  if (
    !depth ||
    pvUci.length === 0 ||
    (scoreCp === undefined && scoreMate === undefined)
  ) {
    return null;
  }

  return {
    depth,
    multipv,
    scoreCp,
    scoreMate,
    nodes,
    nps,
    pvUci,
    isBound,
  };
}

type StateListener = (state: AnalysisState) => void;

export class StockfishAnalyzer {
  private worker: Worker | null = null;
  private isInitialized = false;
  private initPromise: Promise<void> | null = null;
  private listener: StateListener | null = null;

  private activeRunId = 0;
  private isSearching = false;
  private pendingSearch: { runId: number; fen: string; depth: number } | null =
    null;
  private currentFen: string | null = null;
  private currentTargetDepth = 15;
  private slotMap = new Map<number, CandidateMove>();
  private maxObservedDepth = 0;
  private lastEmitTime = 0;

  private state: AnalysisState = {
    status: 'idle',
    fen: null,
    depth: 0,
    targetDepth: 15,
    candidates: [],
    bestMove: null,
    error: null,
  };

  public subscribe(listener: StateListener): () => void {
    this.listener = listener;
    listener(this.state);
    return () => {
      if (this.listener === listener) {
        this.listener = null;
      }
    };
  }

  private emit(partial: Partial<AnalysisState>) {
    this.state = { ...this.state, ...partial };
    this.listener?.(this.state);
  }

  public async ensureReady(): Promise<void> {
    if (this.isInitialized && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.emit({ status: 'loading', error: null });

    this.initPromise = new Promise<void>((resolve, reject) => {
      try {
        const worker = new Worker('/stockfish/stockfish-19-lite-single.js');
        this.worker = worker;

        let uciOk = false;
        const timeout = window.setTimeout(() => {
          if (!this.isInitialized) {
            this.emit({
              status: 'error',
              error: 'Stockfish WASM engine timed out while initializing.',
            });
            reject(new Error('Stockfish initialization timeout'));
          }
        }, 20000);

        worker.onerror = (err) => {
          window.clearTimeout(timeout);
          const msg = err.message || 'Failed to load Stockfish Web Worker.';
          this.emit({ status: 'error', error: msg });
          reject(new Error(msg));
        };

        worker.onmessage = (ev: MessageEvent<string>) => {
          const raw = typeof ev.data === 'string' ? ev.data : String(ev.data);
          const lines = raw.split(/\r?\n/);

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;

            if (!uciOk && trimmed === 'uciok') {
              uciOk = true;
              worker.postMessage('setoption name MultiPV value 3');
              worker.postMessage('isready');
            } else if (!this.isInitialized && trimmed === 'readyok') {
              this.isInitialized = true;
              window.clearTimeout(timeout);
              resolve();
            } else if (this.isInitialized) {
              this.handleEngineLine(trimmed);
            }
          }
        };

        worker.postMessage('uci');
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to start Stockfish WASM.';
        this.emit({ status: 'error', error: msg });
        reject(err);
      }
    });

    return this.initPromise;
  }

  private handleEngineLine(line: string) {
    if (line.startsWith('bestmove ')) {
      this.isSearching = false;

      // If another search was queued after a stop, start it immediately
      if (this.pendingSearch) {
        const next = this.pendingSearch;
        this.pendingSearch = null;
        this.startWorkerSearch(next.runId, next.fen, next.depth);
        return;
      }

      if (this.state.status === 'analyzing' && this.currentFen) {
        const candidates = this.buildSortedCandidates();
        this.emit({
          status: 'ready',
          depth: Math.max(this.maxObservedDepth, this.state.depth),
          candidates,
          bestMove: candidates[0] ?? null,
        });
      }
      return;
    }

    if (!this.isSearching || !this.currentFen || this.pendingSearch) {
      return;
    }

    const parsed = parseUciInfoLine(line);
    if (!parsed) return;
    if (parsed.isBound && this.slotMap.has(parsed.multipv)) {
      // Avoid overwriting clean PV with temporary aspiration bound
      return;
    }

    const uciMove = parsed.pvUci[0];
    const moveParts = parseUciMove(uciMove);
    if (!moveParts) return;

    const {
      pvSan,
      firstMoveSan,
      firstMovePiece,
      firstMoveColor,
      opponentReplySan,
      opponentReplyUci,
    } = pvUciToSan(this.currentFen, parsed.pvUci, 8);

    if (!firstMoveSan || !firstMovePiece || !firstMoveColor) {
      // Stale line from previous FEN before stop took effect
      return;
    }

    const prevSlot = this.slotMap.get(parsed.multipv);
    if (prevSlot && prevSlot.depth > parsed.depth) {
      return;
    }

    const explanation = generateMoveExplanation({
      fen: this.currentFen,
      moveUci: uciMove,
      scoreCp: parsed.scoreCp,
      scoreMate: parsed.scoreMate,
      opponentReplyUci,
      opponentReplySan,
    });

    const candidate: CandidateMove = {
      rank: parsed.multipv,
      uci: uciMove,
      san: firstMoveSan,
      from: moveParts.from,
      to: moveParts.to,
      promotion: moveParts.promotion,
      piece: firstMovePiece,
      pieceName: PIECE_NAMES[firstMovePiece as PieceType],
      color: firstMoveColor,
      scoreCp: parsed.scoreCp,
      scoreMate: parsed.scoreMate,
      depth: parsed.depth,
      nodes: parsed.nodes,
      nps: parsed.nps,
      pvUci: parsed.pvUci,
      pvSan,
      opponentReplySan,
      opponentReplyUci,
      explanation,
    };

    this.slotMap.set(parsed.multipv, candidate);
    this.maxObservedDepth = Math.max(this.maxObservedDepth, parsed.depth);

    const now = performance.now();
    if (
      now - this.lastEmitTime > 120 ||
      parsed.depth >= this.currentTargetDepth
    ) {
      this.lastEmitTime = now;
      const candidates = this.buildSortedCandidates();
      this.emit({
        status: 'analyzing',
        depth: this.maxObservedDepth,
        candidates,
        bestMove: candidates[0] ?? null,
      });
    }
  }

  private buildSortedCandidates(): CandidateMove[] {
    return Array.from(this.slotMap.values())
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 3);
  }

  private startWorkerSearch(runId: number, fen: string, depth: number) {
    if (!this.worker || runId !== this.activeRunId) return;

    this.currentFen = fen;
    this.currentTargetDepth = depth;
    this.slotMap.clear();
    this.maxObservedDepth = 0;
    this.lastEmitTime = 0;
    this.isSearching = true;

    this.emit({
      status: 'analyzing',
      fen,
      depth: 0,
      targetDepth: depth,
      candidates: [],
      bestMove: null,
      error: null,
      gameOverReason: undefined,
    });

    try {
      const chess = new Chess(fen);
      const legalCount = Math.min(3, Math.max(1, chess.moves().length));
      this.worker.postMessage(`setoption name MultiPV value ${legalCount}`);
    } catch {
      this.worker.postMessage('setoption name MultiPV value 3');
    }
    this.worker.postMessage('ucinewgame');
    this.worker.postMessage(`position fen ${fen}`);
    this.worker.postMessage(`go depth ${depth}`);
  }

  public async analyze(fen: string, depth = 15): Promise<void> {
    const validation = validateFen(fen);
    if (!validation.valid) {
      this.stop();
      this.emit({
        status: 'error',
        fen,
        candidates: [],
        bestMove: null,
        error: validation.error || 'Invalid chess position.',
      });
      return;
    }

    const chess = new Chess(fen);
    if (chess.isGameOver()) {
      this.stop();
      let reason = 'Game is already over.';
      if (chess.isCheckmate()) {
        reason = `Checkmate! ${chess.turn() === 'w' ? 'Black' : 'White'} has won.`;
      } else if (chess.isStalemate()) {
        reason = 'Stalemate — no legal moves available (draw).';
      } else if (chess.isInsufficientMaterial()) {
        reason = 'Draw by insufficient material.';
      } else if (chess.isThreefoldRepetition()) {
        reason = 'Draw by threefold repetition.';
      } else if (chess.isDraw()) {
        reason = 'Draw by 50-move rule.';
      }
      this.emit({
        status: 'gameover',
        fen,
        depth: 0,
        targetDepth: depth,
        candidates: [],
        bestMove: null,
        error: null,
        gameOverReason: reason,
      });
      return;
    }

    this.activeRunId += 1;
    const runId = this.activeRunId;

    await this.ensureReady();
    if (runId !== this.activeRunId || !this.worker) return;

    if (this.isSearching) {
      this.pendingSearch = { runId, fen, depth };
      this.emit({
        status: 'analyzing',
        fen,
        depth: 0,
        targetDepth: depth,
        candidates: [],
        bestMove: null,
        error: null,
        gameOverReason: undefined,
      });
      this.worker.postMessage('stop');
    } else {
      this.startWorkerSearch(runId, fen, depth);
    }
  }

  public stop(): void {
    this.activeRunId += 1;
    this.pendingSearch = null;
    if (this.worker && this.isSearching) {
      this.worker.postMessage('stop');
    }
    this.isSearching = false;
    if (this.state.status === 'analyzing') {
      const candidates = this.buildSortedCandidates();
      this.emit({
        status: candidates.length > 0 ? 'ready' : 'idle',
        candidates,
        bestMove: candidates[0] ?? null,
      });
    }
  }

  public clear(): void {
    this.stop();
    this.currentFen = null;
    this.slotMap.clear();
    this.emit({
      status: 'idle',
      fen: null,
      depth: 0,
      candidates: [],
      bestMove: null,
      error: null,
      gameOverReason: undefined,
    });
  }

  public terminate(): void {
    this.activeRunId += 1;
    this.pendingSearch = null;
    this.isSearching = false;
    this.worker?.terminate();
    this.worker = null;
    this.isInitialized = false;
    this.initPromise = null;
  }
}
