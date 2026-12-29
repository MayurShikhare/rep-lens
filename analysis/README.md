# Local video-analysis package

Server-side TypeScript analysis for short, single-lifter squat videos. No browser inference, manual clicks, Python application runtime, or inference API is required. This package returns evidence, not source-based pass/fail judgments. The Express app owns uploads, playback, and the separate skill-driven OpenAI assessment.

## Setup

Requirements: Node.js 22+, `ffmpeg` and `ffprobe` on PATH, and a CPU supported by the ONNX Runtime Node package. Tested locally on macOS. Initial npm/model downloads require internet; analysis then runs locally.

From the repository root:

```sh
npm ci --prefix analysis
npm run download-model --prefix analysis
npm test --prefix analysis
npm run typecheck --prefix analysis
npm run analyze --prefix analysis -- /absolute/path/to/video.mp4 /absolute/path/to/results
```

The download script verifies a pinned model hash. Model binaries, uploaded test videos, and generated results are excluded from source control. The common sample is not automatically downloaded by app startup.

## Integration

```ts
import { analyzeVideo } from './analysis/src/index.ts';
const evidence = await analyzeVideo(inputPath, {
  videoId: jobId,
  outputDir: jobFrameDirectory,
  maxDurationSeconds: 15,
  onProgress: ({ stage, progress, message }) => updateJob(progress, message),
});
```

`src/types.ts` is the contract. Positions are normalized to the decoded, display-oriented frame, with top-left origin. `video.width/height` describe these analysis frames, not the original encoded pixel dimensions. `timestamp` is in seconds relative to the first displayed video frame. `imagePath` is an absolute local evidence JPEG path for the backend; do not expose arbitrary filesystem paths as public URLs.

All body landmarks and plate positions are **estimates**. A bar sample is null when rejected; never connect a path across missing samples. Person/landmark confidence comes from the model. Plate confidence is a heuristic contrast score, not a calibrated probability. Coverage is the fraction of frames with an output, not accuracy or squat quality.

The caller should run CPU work in a job worker for a production service. The prototype processes a short clip sequentially; it has no cancellation API, durable queue, automatic evidence retention cleanup, or production resource isolation.

## Pipeline and choices

1. **FFprobe/FFmpeg:** reject unreadable, over-duration or over-4K inputs; decode display-oriented JPEG frames with their presentation times. The default nominal sampling cap is 10 fps, but actual selected spacing follows input timestamps (e.g. 65 frames from the 7.92-second common sample). No interpolated frames are fabricated.
2. **Sharp:** letterbox frames to 640 x 640 and prepare RGB pixels.
3. **ONNX Runtime + YOLOv8n-pose:** infer COCO's 17 joint landmarks. Candidate people below 0.35 confidence are discarded; box overlap NMS uses 0.45. Multiple surviving people yield no pose for that frame. A large frame-to-frame person-center jump is rejected. Landmark display cutoff is 0.35; measurements require 0.5.
4. **Automatic plate tracking:** grayscale circular-contrast search near estimated shoulders, using torso length to set the search scale. It requires a dark disk with a brighter surrounding rim, sustained coverage/motion, and locally consistent center and radius. It does not identify a bar semantically. It is intentionally limited to visible dark circular plates and can fail or misidentify similarly shaped objects. Physical bar identity, camera geometry, and the plate-center-to-bar-axis relationship remain unverified. No manual initialization is used.
5. **TypeScript rep logic:** median-filter hip height across neighboring samples, locate local bottom candidates, and require meaningful descent/return excursions. Missing signal is not bridged. Start/end estimates use the motion range; cropped boundaries are null when supported. Reps wholly outside the clip or with no visible reversal cannot be counted reliably.
6. **Measurements:** shoulder-to-hip inclination relative to image horizontal; horizontal range of available plate estimates. These are not spinal curvature, hip-crease depth, physical distance, force, or balance measurements. No source-defined pass/fail threshold is inferred from them.

OpenCV.js was considered but is not used. The initial plate experiment is small enough to implement directly over Sharp grayscale buffers, avoiding another runtime. Replacing it with a trained bar/plate detector is a likely next step for broader video coverage.

Engineering thresholds are recorded in `policies`, and their detailed implementation is in `src/bar.ts` and `src/reps.ts`. They are detection policies, never rules from the squat reference. No calibration across a representative video dataset has been performed.

## Model provenance

- Model: YOLOv8n-pose, 17 COCO keypoints; FP32 ONNX export provided by Xenova.
- Pinned artifact: https://huggingface.co/Xenova/yolov8n-pose/resolve/0519da91fe063cf87db40b97c51fc44740e5eae1/onnx/model.onnx
- SHA-256: `04f6d2416266f2aba6c5ba8b26de33ed9eba3279f972ac02e33f9f1366547586`
- Expected input `[1,3,640,640]`; output `[1,56,8400]`. The parser is model-specific, not a general ONNX pose adapter.
- Upstream model documentation/licensing: https://docs.ultralytics.com/tasks/pose/ and https://www.ultralytics.com/license
- Runtime dependencies are pinned in `package-lock.json`; the local audit after updating ONNX Runtime/Sharp reported zero vulnerabilities.

See `VERIFICATION.md` for observed results and limits. Source-grounded feedback and a rule-edit rerun require the app's configured OpenAI integration; analysis success alone does not verify that layer.
