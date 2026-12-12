export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PieceColor = 'w' | 'b';
export type PieceCode = `${PieceColor}${PieceType}`;

export type BoardOrientation = 'white' | 'black';

export interface BoardCell {
  type: PieceType;
  color: PieceColor;
}

export type BoardMatrix = (BoardCell | null)[][];

export interface MoveArrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
  label?: string;
}

export interface HistoryEntry {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  color: PieceColor;
  fen: string;
}

export interface MoveExplanation {
  summary: string;
  tags: string[];
  reasons: string[];
  opponentThreat: string;
}

export interface CandidateMove {
  rank: number;
  uci: string;
  san: string;
  from: string;
  to: string;
  promotion?: PieceType;
  piece: PieceType;
  pieceName: string;
  color: PieceColor;
  scoreCp?: number;
  scoreMate?: number;
  depth: number;
  nodes?: number;
  nps?: number;
  pvUci: string[];
  pvSan: string[];
  opponentReplySan?: string;
  opponentReplyUci?: string;
  explanation: MoveExplanation;
}

export type EngineStatus =
  | 'idle'
  | 'loading'
  | 'analyzing'
  | 'ready'
  | 'gameover'
  | 'error';

export interface AnalysisState {
  status: EngineStatus;
  fen: string | null;
  depth: number;
  targetDepth: number;
  candidates: CandidateMove[];
  bestMove: CandidateMove | null;
  error: string | null;
  gameOverReason?: string;
}

export interface FenValidationResult {
  valid: boolean;
  error?: string;
  warnings: string[];
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RecognitionResult {
  fen: string;
  matrix: BoardMatrix;
  confidenceGrid: number[][];
  overallConfidence: number;
  lowConfidenceSquares: string[];
  boardRect: NormalizedRect;
  orientationGuess: BoardOrientation;
  warnings: string[];
  validation: FenValidationResult;
}
