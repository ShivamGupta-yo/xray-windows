# X-ray Windows

A webcam page that runs entirely in the browser. You draw boxes in the air (or with the mouse), and inside each box your body shows as a glowing X-ray: a skull over your face that turns and opens its jaw with you, the bones of your hands, and a ribcage, spine, collarbones, arms, pelvis and legs over your body.

It was inspired by a screen recording of someone else's webcam app. Nothing from that app was copied: the name, the look of the skull and bones, the code and the layout here are our own.

- Started: 26 December 2026
- Status: 14 modes (list below). On 26 December Moon, Lilies and Kendama were removed at Shivam's request. An air drum kit (Drums) was added in their place, then removed the same day after Shivam tried it and found it poor. Constellation, which he picked from a list of ideas, replaced it.

## Modes

Tap the **Mode** button at the bottom left of the toolbar. A panel opens with every mode and a one-line description; the current mode is outlined. Tap a mode to switch and close the panel (or tap outside it, or press Esc). The panel also holds Tracking points, Mirror, Video file and Full screen, which on phones are not in the toolbar. Each mode shows its effect only inside the boxes you draw. The address remembers the mode (for example `.../xray-windows/#cloak`).

| Mode | What you see inside a box | Trackers it uses |
|---|---|---|
| Frame | The camera as it is; everything outside the boxes is dimmed | hands (for drawing boxes) |
| Tracking | The points the trackers follow: face points, hand joints, body joints | face, hands, body |
| X-ray | Skull, hand bones, ribs, spine, arms, pelvis and legs | face, hands, body |
| Face | A glowing wire mesh over the face, with eyes, brows and lips outlined | face, hands |
| Smoke | Smoke rising from your fingertips, and breathed out when you open your mouth | face, hands |
| Cloak | You turn invisible: the background learned while you move is drawn over you | person mask, hands |
| Clones | Fading copies of you follow a fraction of a second behind | person mask, hands |
| Cutouts | You as a paper cut-out with a white border on a coloured card | person mask, hands |
| Harp | Strings across the box that sound when a fingertip crosses them (pentatonic scale, made in the browser with Web Audio) | hands |
| Constellation | The box becomes a night sky with twinkling stars. Your hand joints and body points (from the pose tracker, including eyes, nose and mouth corners) are bright stars joined by faint lines. Stars grow brighter and fingertips leave sparkles when you move fast. With both hands in view, matching fingertips are joined by gold lines that get brighter as they come closer, and touching fingertips gives a small burst. With reduced motion turned on, there is no twinkling or sparkle. Not a game | hands, pose |
| Arm Flap | Feathered wings along your arms that follow them; fast flaps shed feathers | body, hands |
| Pinch Run | A small runner game: pinch (or tap the box) to jump over blocks. The jump reaches almost three times the height of the tallest block, and a pinch made just before landing still counts | hands |
| Hand Film | A film strip along the bottom of the box with the last few seconds of your hand | hands |
| Wall | A brick wall that your hands knock bricks out of; it rebuilds when it is gone | hands (body if visible) |

The hand tracker always runs, because boxes are drawn and moved with your hands. A mode only runs the other trackers it needs, so lighter modes run faster.

The original video's toolbar listed 18 names. The video only shows X-ray in use, so every other mode here is designed from its name alone; "Boxes" became "Tracking". Two names are not built: Huss, because the video gives no clue what it is, and ASL, because recognising sign language reliably is beyond what these trackers can do in a browser (at most a few still, fingerspelled letters).

## How to use it

1. Open the page and press **Turn on camera** (or **Use a video file** to try it on a recording).
2. The first load downloads about 31 MB (tracking models plus the tracking engine), so it can take a few seconds. The person-mask model (0.25 MB) loads the first time you pick Cloak, Clones or Cutouts.
3. One box is placed in the middle to start. Then:

| What | With your hands | With mouse or touch |
|---|---|---|
| Draw a box | Pinch thumb and index finger on both hands, pull them apart, then open both hands. The box keeps drawing through brief tracking gaps and is placed about a third of a second after you open your hands | Drag on an empty spot |
| Move a box | Pinch with one hand inside the box and move | Drag the box |
| Close a box | Pinch both hands together inside the box | Press its ✕, or double-click it |

Keys: `C` clears all boxes, `Backspace` removes the last one, `G` shows the tracking points, `M` mirrors the view, `F` goes full screen, `H` opens the help card.

To see the ribs and spine, step back so your shoulders and chest are in view.

While you draw, a pinch only ends when your fingers open well apart, and a hand that the tracker loses for up to 0.4 seconds keeps its pinch. In a test with simulated dropped and loose-looking frames, the box kept growing with the hands and was placed only after both hands opened.

## How it works

1. `app.js` reads the camera (or a video file) and, for each new frame, runs three MediaPipe trackers in the browser:
   - Face Landmarker: 478 points on the face (up to 2 faces)
   - Hand Landmarker: 21 points per hand (up to 2 hands)
   - Pose Landmarker (lite): 33 points on the body (1 person)
2. From the face points it builds a head frame: the line between the outer eye corners, the line from forehead to upper lip, and the direction the nose points. Their lengths give a scale in centimetres. The jaw angle comes from the gap between the inner lips.
3. `xray.js` draws the skull once, at load time, as two front-view pictures (cranium with upper teeth, and the lower jaw), using canvas paths only. No image files are used. Each picture is laid on a curved grid that roughly matches the depth of a head, and WebGL places that grid on the tracked head every frame. The lower jaw grid rotates around a hinge point by the jaw angle. Parts of the skull that face away from the camera fade out.
4. Hand and body bones are drawn every frame with canvas paths between the tracked points. Bone widths are scaled from the hand size (wrist to middle knuckle) and the shoulder width.
5. Inside each box the camera image is darkened, the flesh is darkened a bit more, and the bones are added on top with a soft glow.

If the trackers get slow (more than about 45 ms per frame together), the face and body trackers take turns on alternate frames while the hand tracker keeps running every frame.

## Files

| File | What it is |
|---|---|
| `index.html` | The page: start screen, toolbar, help card, styles |
| `app.js` | Camera and video input, tracking, boxes, gestures, drawing each frame |
| `xray.js` | Skull drawing and its WebGL placement, hand bones, body bones |
| `modes.js` | Frame, Tracking, Face, Smoke, Cloak, Clones and Cutouts |
| `modes2.js` | Harp, Constellation, Arm Flap, Pinch Run, Hand Film and Wall |
| `vendor/vision_bundle.mjs` | MediaPipe Tasks Vision 1.5.0 (JavaScript) |
| `vendor/wasm/vision_wasm_internal.js`, `.wasm` | MediaPipe Tasks Vision 1.5.0 (tracking engine) |
| `vendor/LICENSE-mediapipe.txt` | Apache License 2.0 text shipped with MediaPipe |
| `models/face_landmarker.task` | Face model |
| `models/hand_landmarker.task` | Hand model |
| `models/pose_landmarker_lite.task` | Body model (lite version) |
| `models/selfie_segmenter.tflite` | Person mask model (separates a person from the background) |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are |

## Third-party parts and licences

| Part | Source | Licence |
|---|---|---|
| MediaPipe Tasks Vision 1.5.0 | npm package `@mediapipe/tasks-vision@1.5.0` | Apache 2.0 (package `LICENSE`) |
| `face_landmarker.task` (float16, v1) | `storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/` | Apache 2.0, per the Face Mesh V2 model card |
| `hand_landmarker.task` (float16, v1) | `storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/` | Apache 2.0, per the Hand Tracking (Lite/Full) model card |
| `pose_landmarker_lite.task` (float16, v1) | `storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/` | Apache 2.0, per the BlazePose GHUM 3D model card |
| `selfie_segmenter.tflite` (float16, latest) | `storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/` | Apache 2.0, per the MediaPipe Selfie Segmentation model card |

The face bundle also holds a face detector and a blendshape model; their own model cards were not checked here. Google has not published a single licence file for the `.task` bundles; the statement above is what the model cards say.

SHA-256 of the files as downloaded on 26 December 2026:

```
64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff  models/face_landmarker.task
fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1  models/hand_landmarker.task
59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a  models/pose_landmarker_lite.task
191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b  models/selfie_segmenter.tflite
19a52123f13011bc106556d5c40f5deda922e01220ebb9acca9b2c7292bd0122  vendor/wasm/vision_wasm_internal.wasm
67b4ad679449712b3711f2979a580f893980e05e6ccec74c89149094387ed8b4  vendor/wasm/vision_wasm_internal.js
```

`vision_bundle.mjs` has one change from the npm file: its last line, a link to a source map that is not included, was removed.

## Privacy

- The camera image is processed in the browser tab. The page does not upload it.
- MediaPipe's library contains code that sends usage statistics (which task ran and how long it took) to a Google address. `index.html` sets a Content Security Policy that only allows network requests to the site's own files, so those requests are blocked. The models and the engine are served from this repository, so the page does not depend on any outside server once it is loaded.

## Where it is hosted

- Live site: https://shivamgupta-yo.github.io/xray-windows/
- Repository: https://github.com/ShivamGupta-yo/xray-windows (public)
- GitHub Pages publishes the `gh-pages` branch. The `main` branch holds the same files.

To update the site, change the files on `main`, then copy the same commit to `gh-pages` (for example `git push origin main:gh-pages`). Pages republishes within a minute or two. GitHub Pages lets browsers keep files for up to 10 minutes, so after each change bump the version string (`?v=...`) on `app.js` in `index.html` and on the `modes.js`, `modes2.js` and `xray.js` imports in `app.js`, and the `Version` line on the start screen. The start screen shows which version a browser has loaded. Camera access needs HTTPS, which GitHub Pages provides.

To host a copy somewhere else, upload every file and folder from this repository, keeping the folder structure (`vendor/`, `vendor/wasm/`, `models/`). All files are under GitHub's 25 MB limit for browser uploads; the largest is the 13.8 MB `.wasm` file.

## Run it on your own computer

Browsers only give camera access to pages on HTTPS or on `localhost`, so opening `index.html` by double-clicking it will not work. From this folder run:

```
python3 -m http.server 8000
```

and open `http://localhost:8000` in Chrome, Edge or Safari.

## Known limits

- Tested only in a headless Chrome with software graphics, using a recorded clip as a fake camera. It has not yet been tested on a real webcam, on a phone, or in Safari or Firefox. Frame rates measured there say nothing about real devices.
- Phones will be slower than laptops, because three trackers run on every frame.
- The skull is a front-view drawing laid on a curved surface, not a 3D model. It follows nods, tilts and moderate turns; at large head turns (roughly beyond 45 degrees) the far side fades and the side of the skull looks flat.
- The ribcage, spine and pelvis are drawn from the shoulder and hip points, so they show where the bones are roughly, not the person's real anatomy. When the hips are out of view, their position is guessed from the shoulder width.
- Constellation: tested on Shivam's recorded clip (body and hand stars follow him) and with simulated hands (sparkles on fast moves, hand-to-hand links, a burst when fingertips touch, stars fading out when hands leave). Not yet tried on a live webcam.
- Harp only makes sound after you have tapped or clicked something on the page (browsers block sound until then), and with the device's sound turned on.
- In Pinch Run, pinching with one hand inside a box jumps instead of moving the box. In a simulation with 0.1 to 0.3 seconds of tracking delay, pinching about half a second before a block reaches the runner cleared every block for 90 seconds; it has not been tried with a real camera.
- Arm Flap needs your elbows and wrists in view, so step back from the camera.
- Cloak needs a moment to learn what is behind you. Until you have moved a little, parts of you stay visible.
- The person mask is 256 by 256 pixels, so its edges look soft or blocky on a large screen, and it sometimes picks up objects near you.
- Body tracking follows one person. Fast movement, dim light, or busy backgrounds make the tracking jump.
