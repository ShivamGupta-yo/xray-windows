# X-ray Windows

A webcam page that runs entirely in the browser. You draw boxes in the air (or with the mouse), and inside each box your body shows as a glowing X-ray: a skull over your face that turns and opens its jaw with you, the bones of your hands, and a ribcage, spine, collarbones, arms, pelvis and legs over your body.

It was inspired by a screen recording of someone else's webcam app. Nothing from that app was copied: the name, the look of the skull and bones, the code and the layout here are our own.

- Started: 26 December 2026
- Status: preview. Only the **X-ray** mode exists so far. More modes are planned and will be added to this file as they land.

## How to use it

1. Open the page and press **Turn on camera** (or **Use a video file** to try it on a recording).
2. The first load downloads about 31 MB (tracking models plus the tracking engine), so it can take a few seconds.
3. One box is placed in the middle to start. Then:

| What | With your hands | With mouse or touch |
|---|---|---|
| Draw a box | Pinch thumb and index finger on both hands, pull them apart, let go | Drag on an empty spot |
| Move a box | Pinch with one hand inside the box and move | Drag the box |
| Close a box | Pinch both hands together inside the box | Press its ✕, or double-click it |

Keys: `C` clears all boxes, `Backspace` removes the last one, `G` shows the tracking points, `M` mirrors the view, `F` goes full screen, `H` opens the help card.

To see the ribs and spine, step back so your shoulders and chest are in view.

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
| `vendor/vision_bundle.mjs` | MediaPipe Tasks Vision 1.5.0 (JavaScript) |
| `vendor/wasm/vision_wasm_internal.js`, `.wasm` | MediaPipe Tasks Vision 1.5.0 (tracking engine) |
| `vendor/LICENSE-mediapipe.txt` | Apache License 2.0 text shipped with MediaPipe |
| `models/face_landmarker.task` | Face model |
| `models/hand_landmarker.task` | Hand model |
| `models/pose_landmarker_lite.task` | Body model (lite version) |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are |

## Third-party parts and licences

| Part | Source | Licence |
|---|---|---|
| MediaPipe Tasks Vision 1.5.0 | npm package `@mediapipe/tasks-vision@1.5.0` | Apache 2.0 (package `LICENSE`) |
| `face_landmarker.task` (float16, v1) | `storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/` | Apache 2.0, per the Face Mesh V2 model card |
| `hand_landmarker.task` (float16, v1) | `storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/` | Apache 2.0, per the Hand Tracking (Lite/Full) model card |
| `pose_landmarker_lite.task` (float16, v1) | `storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/` | Apache 2.0, per the BlazePose GHUM 3D model card |

The face bundle also holds a face detector and a blendshape model; their own model cards were not checked here. Google has not published a single licence file for the `.task` bundles; the statement above is what the model cards say.

SHA-256 of the files as downloaded on 26 December 2026:

```
64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff  models/face_landmarker.task
fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1  models/hand_landmarker.task
59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a  models/pose_landmarker_lite.task
19a52123f13011bc106556d5c40f5deda922e01220ebb9acca9b2c7292bd0122  vendor/wasm/vision_wasm_internal.wasm
67b4ad679449712b3711f2979a580f893980e05e6ccec74c89149094387ed8b4  vendor/wasm/vision_wasm_internal.js
```

`vision_bundle.mjs` has one change from the npm file: its last line, a link to a source map that is not included, was removed.

## Privacy

- The camera image is processed in the browser tab. The page does not upload it.
- MediaPipe's library contains code that sends usage statistics (which task ran and how long it took) to a Google address. `index.html` sets a Content Security Policy that only allows network requests to the site's own files, so those requests are blocked. The models and the engine are served from this repository, so the page does not depend on any outside server once it is loaded.

## Put it on GitHub Pages

1. Create a new repository (for example `xray-windows`) on GitHub. It must be public for GitHub Pages on a free account.
2. Upload every file and folder from this folder, keeping the folder structure (`vendor/`, `vendor/wasm/`, `models/`). All files are under GitHub's 25 MB limit for uploads in the browser; the largest is the 13.8 MB `.wasm` file.
3. In the repository, open **Settings → Pages**, set **Source** to "Deploy from a branch", pick `main` and `/ (root)`, and save.
4. After a minute or two the site is at `https://<your-user-name>.github.io/<repository-name>/`. Camera access needs HTTPS, which GitHub Pages provides.

To update it later, replace the changed files in the repository; Pages republishes by itself.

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
- Body tracking follows one person. Fast movement, dim light, or busy backgrounds make the tracking jump.
