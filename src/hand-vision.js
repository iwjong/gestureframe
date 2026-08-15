const MODULE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/+esm";
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export class HandVision {
  constructor(task) {
    this.task = task;
  }

  static async create() {
    const { FilesetResolver, HandLandmarker } = await import(MODULE_URL);
    const files = await FilesetResolver.forVisionTasks(WASM_URL);
    const options = {
      baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.58,
      minHandPresenceConfidence: 0.58,
      minTrackingConfidence: 0.58,
    };
    try {
      return new HandVision(await HandLandmarker.createFromOptions(files, options));
    } catch {
      options.baseOptions.delegate = "CPU";
      return new HandVision(await HandLandmarker.createFromOptions(files, options));
    }
  }

  detect(video, timestamp) {
    return this.task.detectForVideo(video, timestamp).landmarks ?? [];
  }

  close() {
    this.task.close();
  }
}
