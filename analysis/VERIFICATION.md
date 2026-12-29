# Video-analysis verification — 30 November 2026

These checks verify the local evidence pipeline. They do not establish general tracking accuracy, clinical validity, or completed AI assessment validation.

## Common assignment sample

Source: https://www.youtube.com/shorts/TRvg083BrXY

Retrieved using yt-dlp for evaluation. Local input `fixtures/common-sample.mp4` is 7.921 seconds, 1080 x 1920, VP9 video with Opus audio. Application playback is separately normalized by the Express layer. No manual bar initialization, hand-entered landmarks, precomputed analysis responses, or training on this clip are used.

Final clean run: `output/common-final/analysis.json`.

| Observation | Result |
| --- | --- |
| Analyzed samples | 65 actual decoded frames with retained presentation times |
| Person output coverage | 65/65 frames; this does not prove all landmarks are correct |
| Plate proxy output coverage | 62/65 frames; this is availability, not accuracy |
| Detected movement cycles | 2 |
| Rep 1 | estimated start 0.567 s, candidate bottom 2.133 s, estimated end 3.300 s |
| Rep 2 | estimated start 4.533 s, candidate bottom 6.300 s, estimated end 7.533 s |
| Local analysis elapsed time | 3,832 ms in the recorded clean run; excludes upload, playback encoding and AI assessment |
| Inference API cost | None for local video analysis; electricity/hardware cost not measured |

Visual inspection: generated contact sheet `output/common-final/review.jpg` at 0.00, 0.93, 1.90, 2.13, 2.80, 4.17, 5.40, 6.30 and 7.17 seconds. The two candidate bottoms correspond to the two visually apparent bottom regions. Hip/knee/ankle tracks follow the visible leg movement in these selected frames. The foreground plate obscures shoulder/head anatomy, so upper-body estimates must not be treated as independently observed anatomy. The orange marker follows the foreground plate face across the selected frames, including both bottom regions. It is not the visible bar tip: perspective offsets that tip from the apparent disk center. Plate-center geometry and camera alignment remain unverified.

This is a selected-frame qualitative review, not a manually annotated accuracy benchmark or a frame-by-frame expert biomechanical assessment. No centimeter accuracy, depth verdict, calibrated confidence percentage or universal bar-drift allowance is claimed.

## Failure caught and corrected

The first plate detector used vertical shoulder-to-hip distance to size its search. That distance shrank when the torso leaned, causing plate detection to disappear near the bottoms (43/65 samples available). Replacing that scale with two-dimensional torso length recovered the bottom regions (62/65). The revised sample was rerun end to end and visually inspected. This fix uses anatomy-scaled geometry rather than hardcoded video coordinates, but the detector remains tuned and tested on a very small sample.

An initial orientation-test fixture used a rotation metadata field that this FFmpeg build did not actually write. Inspecting the fixture with ffprobe caught that test-fixture error. Replacing it with a real display-matrix rotation verified the decoder's automatic orientation handling.

## Unsuitable inputs

1. `fixtures/unsuitable-crop.mp4`: a deliberately severe upper-frame crop of the common sample, retaining only the top 35% and excluding the lifter's usable body evidence. This is a derived stress test, not an independently collected recording. Output: 65 frames, no detected person landmarks, no plate track, zero reps, explicit no-supported-repetition limitation. Recorded processing time: 2,512 ms.
2. `fixtures/blank.mp4`: generated two-second gray video as a negative control. Output: no pose, no plate, zero reps. Recorded processing time: 809 ms.

Neither input generates fictitious reps or a successful squat assessment. An independent difficult real-world video (e.g. another lifter, camera movement, colored plates, multiple people) remains desirable before making broader reliability claims.

## Automated checks

`npm test --prefix analysis`: six tests pass, covering two reps, stationary/jitter rejection, missing pose/ankles, missing bottom coverage, cropped boundary handling, actual rotated-video decoding, monotonically increasing presentation timestamps, and duration rejection. The final test combines the related video-decoding checks.

`npm run typecheck --prefix analysis`: passes.

`npm run download-model --prefix analysis`: verifies the installed artifact SHA-256.

The dependency audit after updating native runtime/image packages reported zero known vulnerabilities.

## Remaining assessment work

The app must actually call the selected OpenAI vision model with the loaded skill and evidence to validate source-grounded feedback. The user selected OpenAI and will configure the key locally. Until a live call and rule-edit rerun succeed, source-grounding and editable-skill behavior are **not verified** by these video tests. The app should show assessment unavailable rather than substitute fabricated judgments.

## Scope and limitations

- Fully automatic means no manual input is required; it does not mean every video is assessable.
- Pose landmarks are joint-center estimates, not the source's hip crease/top-of-kneecap landmarks.
- The plate detector only targets dark circular plates near the shoulder region; appearance confusion, equipment, glare, perspective and occlusion can cause errors.
- Camera stability, floor reference, squat variant and physical bar identity are not automatically verified.
- No foot-contact/stance-width/eye-gaze/breathing verdict is derived from COCO keypoints.
- Cropped reps without a visible reversal can remain undetected. The system is not a universal repetition counter.
- Short local prototype: 15-second input ceiling supports the requested approximately 10-second clips. Longer videos need deliberate resource/latency work.

## Build accounting

This video-analysis implementation and verification pass took approximately 30-35 minutes of wall-clock work, including dependency downloads, debugging, coordination and tool waits. Earlier design discussion and the parallel UI/assessment work are separate; do not sum overlapping chat durations as a single engineer's elapsed build time. No paid model call was made by this analysis package.
