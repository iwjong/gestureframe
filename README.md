# GestureFrame

GestureFrame applies live effects inside a frame formed by two hands.
The browser handles the camera, local effects, and recording.

An optional StreamDiffusion server can transform only the active frame crop.
The local studio does not require the AI server.

## Requirements

- A current browser with camera and Canvas support
- Python for the static server
- An internet connection for MediaPipe files
- An NVIDIA CUDA environment for the optional AI effect

## Start the studio

1. Open PowerShell in this repository.
2. Start the static server:

```powershell
python -m http.server 3000
```

3. Open <http://localhost:3000>.
4. Select **Start camera**.
5. Allow camera access.
6. Show two open hands.
7. Point both index fingers and thumbs toward the center.

Use HTTPS for a public deployment. Browsers restrict camera access on insecure
addresses.

## Effects

The studio includes these effects:

- Prism shift
- Monochrome
- Neon trace
- Pixel mosaic
- Emoji drift
- Image portal
- AI diffusion

Image portal reads one local image. The browser does not upload this image.

## Start StreamDiffusion

GestureFrame uses the separate
[Daydream StreamDiffusion](https://github.com/daydreamlive/StreamDiffusion)
server. The included launcher starts its `realtime-img2img` demo on Windows.

### Prepare the server

1. Clone StreamDiffusion outside this repository.

```powershell
git clone https://github.com/daydreamlive/StreamDiffusion.git D:\StreamDiffusion_\StreamDiffusion
cd D:\StreamDiffusion_\StreamDiffusion
```

2. Create and activate a Python 3.10 virtual environment.

```powershell
py -3.10 -m venv .venv
.\.venv\Scripts\Activate.ps1
```

3. Install a CUDA version of PyTorch that matches the computer.

Use the command from the
[PyTorch installer](https://pytorch.org/get-started/locally/). Make sure that
`torch.cuda.is_available()` returns `True`.

```powershell
python -c "import torch; print(torch.cuda.is_available())"
```

4. Install StreamDiffusion and the demo requirements.

```powershell
pip install -e .
pip install -r .\demo\realtime-img2img\requirements.txt
```

5. Build the separate StreamDiffusion frontend.

```powershell
cd .\demo\realtime-img2img\frontend
npm install
npm run build
cd ..\..\..
```

The frontend build must create
`demo\realtime-img2img\frontend\public\index.html`.

### Start the server

Open PowerShell in the GestureFrame repository. Set the StreamDiffusion path:

```powershell
cd D:\GestureFrame
$env:STREAMDIFFUSION_ROOT = "D:\StreamDiffusion_\StreamDiffusion"
```

Start the server:

```powershell
.\scripts\start-streamdiffusion.ps1
```

You can also give the path and port directly:

```powershell
.\scripts\start-streamdiffusion.ps1 `
  -StreamDiffusionRoot "D:\StreamDiffusion_\StreamDiffusion" `
  -Port 7860
```

The launcher does these operations:

- Finds `.venv\Scripts\python.exe` or `venv\Scripts\python.exe`.
- Makes sure that CUDA and the required Python packages are available.
- Makes sure that the StreamDiffusion frontend build exists.
- Starts `main.py` at `http://127.0.0.1:7860`.

Keep the server window open while you use the AI effect.

### Connect GestureFrame

1. Start GestureFrame on port 3000.
2. Open <http://localhost:3000>.
3. Select **AI diffusion**.
4. Keep the server address as `http://127.0.0.1:7860`.
5. Select **Connect AI**.

Edit the target description after the server connects. Then select
**Apply prompt**. You can also press `Ctrl+Enter`.

Use target descriptions such as:

```text
adult woman portrait, long hair, cinematic studio lighting, photorealistic
```

```text
polished chrome astronaut, detailed helmet, dramatic rim lighting
```

## Privacy boundary

- Camera access starts only after a user action.
- Local effects stay in the browser.
- AI mode sends only the rectangular crop of the active hand frame.
- The client sends no complete preview frame.
- The AI server controls frame submission through backpressure.
- Stopping the camera releases all media tracks.

Keep the development GPU server on the local computer. Do not expose it
directly to the internet.

## Project structure

```text
index.html                          Studio structure
styles.css                         Responsive interface styles
src/app.js                         Application lifecycle
src/camera-source.js               Camera source
src/hand-vision.js                 MediaPipe task boundary
src/hand-frame.js                  Frame geometry and timing
src/effect-canvas.js               Canvas effects and crop output
src/streamdiffusion-session.js      Optional AI protocol client
scripts/start-streamdiffusion.ps1  Local GPU server launcher
```

## Project provenance

This repository contains a new implementation for GestureFrame. It does
not include code, media, or Git history from another camera application.

The application uses public MediaPipe and StreamDiffusion interfaces. Read
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for details.

## License

GestureFrame uses the MIT License. Copyright 2026 iwjong.
