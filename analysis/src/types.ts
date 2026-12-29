/** Coordinates are normalized [0,1], origin top-left of display-oriented video. */
export interface Point { x: number; y: number; confidence: number; }
export interface Landmark extends Point { name: string; kind: 'estimated'; }
export interface BarPoint extends Point { kind: 'estimated'; proxy: 'plate_center'; method: string; }
export interface FrameEvidence {
  id: string; timestamp: number; landmarks: Landmark[]; bar: BarPoint | null;
  imagePath?: string; personConfidence: number | null; limitations: string[];
}
export interface Measurement {
  id: string; value: number; unit: 'degrees' | 'normalized_image_width';
  timestamp: number; evidenceIds: string[]; method: string; limitations: string[];
}
export interface RepEvidence {
  id: string; start: number | null; bottom: number; end: number | null;
  bottomStatus: 'candidate'; incomplete: boolean; evidenceIds: string[];
  measurements: Measurement[]; limitations: string[];
}
export interface AnalysisResult {
  version: '0.1.0'; videoId: string;
  video: { duration: number; width: number; height: number; sampleFps: number; timebase: 'original_video_seconds'; };
  frames: FrameEvidence[]; reps: RepEvidence[];
  quality: { poseCoverage: number; barCoverage: number; view: 'unverified'; limitations: string[]; };
  variant: { observed: 'unknown'; limitations: string[]; };
  policies: { id: string; settings: Record<string, string | number | boolean>; limitations: string[]; }[];
  provenance: { poseModel: string; poseModelSha256: string; barMethod: string; elapsedMs: number; };
}
export interface AnalyzeOptions {
  videoId?: string; outputDir?: string; modelPath?: string; sampleFps?: number;
  maxDurationSeconds?: number;
  onProgress?: (progress: { stage: 'decoding' | 'pose' | 'tracking' | 'reps'; progress: number; message: string }) => void;
}
