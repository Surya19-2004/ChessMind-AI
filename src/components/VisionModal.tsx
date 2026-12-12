import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Crop,
  RefreshCw,
  ShieldAlert,
  Upload,
  X,
  AlertTriangle,
} from 'lucide-react';
import type {
  BoardOrientation,
  NormalizedRect,
  PieceColor,
  RecognitionResult,
} from '../types/chess';
import { recognizeBoardFromImageElement } from '../services/boardVision';
import { StauntonPiece } from './StauntonPiece';

interface VisionModalProps {
  isOpen: boolean;
  initialMode: 'upload' | 'capture';
  onClose: () => void;
  onApplyPosition: (result: RecognitionResult) => void;
}

export const VisionModal: React.FC<VisionModalProps> = ({
  isOpen,
  initialMode,
  onClose,
  onApplyPosition,
}) => {
  const [mode, setMode] = useState<'upload' | 'capture'>(initialMode);
  const [fairPlayConfirmed, setFairPlayConfirmed] = useState(false);
  const [imageEl, setImageEl] = useState<HTMLImageElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [result, setResult] = useState<RecognitionResult | null>(null);
  const [cropRect, setCropRect] = useState<NormalizedRect | null>(null);
  const [orientation, setOrientation] = useState<BoardOrientation | undefined>(
    undefined
  );
  const [turn, setTurn] = useState<PieceColor>('w');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setError(null);
    }
  }, [isOpen, initialMode]);

  const runDetection = async (
    img: HTMLImageElement,
    rectOverride?: NormalizedRect,
    orientOverride?: BoardOrientation,
    turnOverride?: PieceColor
  ) => {
    setIsProcessing(true);
    setError(null);
    try {
      const { result: res, previewDataUrl } =
        await recognizeBoardFromImageElement(img, {
          boardRect: rectOverride,
          orientation: orientOverride,
          turn: turnOverride ?? turn,
        });
      setPreviewUrl(previewDataUrl);
      setResult(res);
      setCropRect(res.boardRect);
      if (!orientOverride) {
        setOrientation(res.orientationGuess);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to process chessboard image.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const loadImageSource = (src: string) => {
    const img = new Image();
    img.onload = () => {
      setImageEl(img);
      setOrientation(undefined);
      void runDetection(img, undefined, undefined, turn);
    };
    img.onerror = () => {
      setError('Unable to decode the selected image file.');
    };
    img.src = src;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid PNG, JPG, or WebP image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        loadImageSource(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please drop an image file (PNG, JPG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        loadImageSource(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePasteClipboard = async () => {
    setError(null);
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const url = URL.createObjectURL(blob);
          loadImageSource(url);
          return;
        }
      }
      setError('No image found in clipboard. Copy a board screenshot first.');
    } catch {
      setError(
        'Clipboard image read was blocked by browser permissions. Use file upload or drag-and-drop instead.'
      );
    }
  };

  const handleScreenCapture = async () => {
    if (!fairPlayConfirmed) {
      setError(
        'Please confirm this capture is for offline analysis, puzzles, or permitted computer practice.'
      );
      return;
    }
    setError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError(
        'Screen capture is not supported in this browser. Please upload a screenshot instead.'
      );
      return;
    }

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 1, max: 5 } },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();

      // Wait briefly for first rendered frame
      await new Promise((r) => setTimeout(r, 180));

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Unable to read captured frame.');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/png');
      loadImageSource(dataUrl);
    } catch (err) {
      setError(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Screen capture permission was cancelled.'
          : 'Could not capture screen frame. You can upload a screenshot instead.'
      );
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
    }
  };

  const handleReRun = (
    nextRect?: NormalizedRect,
    nextOrient?: BoardOrientation,
    nextTurn?: PieceColor
  ) => {
    if (!imageEl) return;
    void runDetection(
      imageEl,
      nextRect ?? cropRect ?? undefined,
      nextOrient ?? orientation,
      nextTurn ?? turn
    );
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl bg-[#0d1424] border border-slate-700/80 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              {mode === 'upload' ? (
                <Upload className="w-5 h-5" />
              ) : (
                <Camera className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Position Detection (Computer Vision → FEN)
              </h2>
              <p className="text-xs text-slate-400">
                Detect pieces from a board image and verify before analysis
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            aria-label="Close position detection modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Mode Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition cursor-pointer ${
                mode === 'upload'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              <Upload className="w-4 h-4" />
              Upload Screenshot
            </button>
            <button
              type="button"
              onClick={() => setMode('capture')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 border transition cursor-pointer ${
                mode === 'capture'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              <Camera className="w-4 h-4" />
              Capture Position (Permitted Practice)
            </button>
          </div>

          {/* Fair Play Banner */}
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-100/90 leading-relaxed">
              <span className="font-semibold text-amber-300">
                Fair-Play Policy:
              </span>{' '}
              Use position detection only for offline game review, puzzles,
              study diagrams, or permitted games against computer bots. Never
              use engine assistance during live rated human games.
            </div>
          </div>

          {/* Input Source Area */}
          {mode === 'upload' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className="rounded-2xl border-2 border-dashed border-slate-700 hover:border-emerald-500/50 bg-slate-900/50 p-6 text-center transition"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-slate-800 flex items-center justify-center text-emerald-400">
                  <Upload className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    Drop a chessboard screenshot here, or browse files
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Supports PNG, JPG, and WebP diagrams or full-screen board
                    captures
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition cursor-pointer"
                  >
                    Choose Image File
                  </button>
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs border border-slate-700 flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Paste from Clipboard
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={fairPlayConfirmed}
                  onChange={(e) => setFairPlayConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-600 bg-slate-800 text-emerald-500 focus:ring-emerald-500"
                />
                <span>
                  I confirm this capture is for offline analysis, puzzles, or
                  explicitly permitted computer-bot practice — not a live rated
                  human game.
                </span>
              </label>

              <button
                type="button"
                onClick={handleScreenCapture}
                disabled={!fairPlayConfirmed || isProcessing}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-xs flex items-center gap-2 transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Camera className="w-4 h-4" />
                Capture Window / Tab Snapshot
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/40 p-3 text-xs text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Detection Preview & Verification */}
          {previewUrl && result && cropRect && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-800">
              {/* Left: Source image with detected 8x8 grid overlay */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Crop className="w-3.5 h-3.5 text-emerald-400" />
                    Detected Board Grid
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const fullRect = { x: 0, y: 0, width: 1, height: 1 };
                      setCropRect(fullRect);
                      handleReRun(fullRect);
                    }}
                    className="text-[11px] text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer"
                  >
                    Use Full Image
                  </button>
                </div>

                <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                  <img
                    src={previewUrl}
                    alt="Uploaded chessboard preview"
                    className="w-full h-auto block"
                  />
                  {/* Grid overlay showing detected board region */}
                  <div
                    className="absolute border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] pointer-events-none grid grid-cols-8 grid-rows-8"
                    style={{
                      left: `${cropRect.x * 100}%`,
                      top: `${cropRect.y * 100}%`,
                      width: `${cropRect.width * 100}%`,
                      height: `${cropRect.height * 100}%`,
                    }}
                  >
                    {Array.from({ length: 64 }, (_, i) => (
                      <div
                        key={i}
                        className="border border-emerald-400/35"
                      />
                    ))}
                  </div>
                </div>

                {/* Fine-tune crop sliders */}
                <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-400 bg-slate-900/80 p-2.5 rounded-xl border border-slate-800">
                  <label className="space-y-1">
                    <span>Left ({Math.round(cropRect.x * 100)}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={Math.round(cropRect.x * 100)}
                      onChange={(e) => {
                        const x = Number(e.target.value) / 100;
                        const next = {
                          ...cropRect,
                          x: Math.min(x, 1 - cropRect.width),
                        };
                        setCropRect(next);
                        handleReRun(next);
                      }}
                      className="w-full accent-emerald-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Top ({Math.round(cropRect.y * 100)}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={60}
                      value={Math.round(cropRect.y * 100)}
                      onChange={(e) => {
                        const y = Number(e.target.value) / 100;
                        const next = {
                          ...cropRect,
                          y: Math.min(y, 1 - cropRect.height),
                        };
                        setCropRect(next);
                        handleReRun(next);
                      }}
                      className="w-full accent-emerald-500"
                    />
                  </label>
                  <label className="space-y-1">
                    <span>Size ({Math.round(cropRect.width * 100)}%)</span>
                    <input
                      type="range"
                      min={30}
                      max={100}
                      value={Math.round(cropRect.width * 100)}
                      onChange={(e) => {
                        const s = Number(e.target.value) / 100;
                        const next = {
                          x: Math.min(cropRect.x, 1 - s),
                          y: Math.min(cropRect.y, 1 - s),
                          width: s,
                          height: s,
                        };
                        setCropRect(next);
                        handleReRun(next);
                      }}
                      className="w-full accent-emerald-500"
                    />
                  </label>
                </div>
              </div>

              {/* Right: Recognized Mini Board + Validation + Controls */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Recognized Board (
                    {Math.round(result.overallConfidence * 100)}% Confidence)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleReRun()}
                    className="text-[11px] text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${isProcessing ? 'animate-spin' : ''}`}
                    />
                    Re-scan
                  </button>
                </div>

                <div className="w-full max-w-[290px] mx-auto aspect-square grid grid-cols-8 grid-rows-8 rounded-xl overflow-hidden border border-slate-700">
                  {result.matrix.map((row, r) =>
                    row.map((cell, c) => {
                      const isLight = (r + c) % 2 === 0;
                      const conf = result.confidenceGrid[r][c];
                      const lowConf = conf < 0.64;
                      return (
                        <div
                          key={`${r}-${c}`}
                          className={`relative flex items-center justify-center ${
                            isLight ? 'bg-[#e8edf2]' : 'bg-[#4b7399]'
                          } ${lowConf ? 'ring-2 ring-inset ring-amber-400' : ''}`}
                        >
                          {cell && (
                            <div className="w-[86%] h-[86%]">
                              <StauntonPiece
                                piece={`${cell.color}${cell.type}`}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Orientation & Turn Overrides */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5">
                    <span className="block text-[10px] uppercase text-slate-400 mb-1.5">
                      Board Orientation
                    </span>
                    <div className="flex gap-1">
                      {(['white', 'black'] as BoardOrientation[]).map((o) => (
                        <button
                          key={o}
                          type="button"
                          onClick={() => {
                            setOrientation(o);
                            handleReRun(undefined, o, turn);
                          }}
                          className={`flex-1 py-1 rounded-lg capitalize font-medium cursor-pointer ${
                            (orientation ?? result.orientationGuess) === o
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5">
                    <span className="block text-[10px] uppercase text-slate-400 mb-1.5">
                      Side to Move
                    </span>
                    <div className="flex gap-1">
                      {(['w', 'b'] as PieceColor[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setTurn(t);
                            handleReRun(undefined, orientation, t);
                          }}
                          className={`flex-1 py-1 rounded-lg font-medium cursor-pointer ${
                            turn === t
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {t === 'w' ? 'White' : 'Black'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Validation & Warnings */}
                <div
                  className={`rounded-xl p-3 text-xs border ${
                    result.validation.valid
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {result.validation.valid ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Valid chess position detected</span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>
                          Needs manual correction before analysis
                        </span>
                      </>
                    )}
                  </div>
                  {result.warnings.length > 0 && (
                    <ul className="mt-1.5 space-y-1 list-disc list-inside text-[11px] opacity-90">
                      {result.warnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Generated FEN */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                  <span className="block text-[10px] uppercase text-slate-500 mb-1">
                    Generated FEN
                  </span>
                  <code className="text-[11px] text-slate-300 break-all font-mono">
                    {result.fen}
                  </code>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onApplyPosition(result);
                      onClose();
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    {result.validation.valid &&
                    result.lowConfidenceSquares.length === 0
                      ? 'Load Position & Analyze'
                      : 'Load & Correct Manually'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
