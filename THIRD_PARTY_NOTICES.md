# Third-party notices

GestureFrame uses public interfaces from the following projects. This
repository does not include their source code or model files.

## MediaPipe

- Project: [MediaPipe](https://github.com/google-ai-edge/mediapipe)
- Package: `@mediapipe/tasks-vision`
- License: Apache License 2.0
- Use: Browser hand landmark detection

The browser downloads the MediaPipe JavaScript package, WASM files, and Hand
Landmarker model from their configured public addresses.

## StreamDiffusion

- Project: [Daydream StreamDiffusion](https://github.com/daydreamlive/StreamDiffusion)
- Upstream: [StreamDiffusion](https://github.com/cumulo-autumn/StreamDiffusion)
- License: Apache License 2.0
- Use: Optional local image-to-image server

GestureFrame implements a client for the public demo server protocol.
Install and operate StreamDiffusion as a separate project.

## SD-Turbo

- Model: [stabilityai/sd-turbo](https://huggingface.co/stabilityai/sd-turbo)
- Developer: Stability AI
- Use: Default model in the optional StreamDiffusion settings

Review the current model license, acceptable-use policy, and commercial terms
before you distribute or operate the model.
