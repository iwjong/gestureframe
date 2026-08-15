import { CameraSource } from "./camera-source.js";
import { EffectCanvas } from "./effect-canvas.js";
import {
  FrameSmoother,
  locateHandFrame,
  RateGate,
  RuntimeMeter,
} from "./hand-frame.js";
import { HandVision } from "./hand-vision.js";
import { StreamDiffusionSession } from "./streamdiffusion-session.js";

const elements = Object.fromEntries(
  [
    "camera-video",
    "studio-canvas",
    "preview",
    "empty-preview",
    "gesture-help",
    "record-time",
    "camera-chip",
    "camera-chip-label",
    "render-rate",
    "detect-rate",
    "detect-time",
    "ai-rate",
    "camera-button",
    "switch-button",
    "effect-select",
    "image-options",
    "image-input",
    "ai-options",
    "server-input",
    "prompt-input",
    "connect-button",
    "prompt-button",
    "ai-status",
    "record-button",
    "main-status",
  ].map((id) => [id, document.getElementById(id)]),
);

const camera = new CameraSource(elements["camera-video"]);
const effects = new EffectCanvas(elements["studio-canvas"]);
const smoother = new FrameSmoother();
const gate = new RateGate(24);
const meter = new RuntimeMeter();
const ai = new StreamDiffusionSession();

let vision = null;
let frameState = null;
let frameHandle = null;
let frameHandleType = null;
let localImage = null;
let recorder = null;
let recordChunks = [];
let recordStarted = 0;
let recordTimer = null;
let lastMetrics = 0;
let lastAiPoll = 0;
let aiPollActive = false;

function setCameraState(message, state = "off", label = "Camera off") {
  elements["main-status"].textContent = message;
  elements["camera-chip"].dataset.state = state;
  elements["camera-chip-label"].textContent = label;
}

function readableCameraError(error) {
  if (error?.name === "NotAllowedError") {
    return "Camera access was blocked. Allow camera access and try again.";
  }
  if (error?.name === "NotFoundError") return "No camera was found.";
  if (error?.name === "NotReadableError") {
    return "Another application is using the camera. Close that application and try again.";
  }
  if (error?.name === "NotSupportedError") return error.message;
  return "Unable to start the camera. Check the device and try again.";
}

function updateControls() {
  const live = Boolean(camera.stream);
  const aiSelected = elements["effect-select"].value === "ai";
  const aiConnected = ["configuring", "warming", "ready"].includes(ai.state);
  elements["camera-button"].textContent = live ? "Stop camera" : "Start camera";
  elements["camera-button"].classList.toggle("button-primary", !live);
  elements["switch-button"].disabled = !live;
  elements["record-button"].disabled = !live || !("MediaRecorder" in window);
  elements["connect-button"].disabled = !live || !aiSelected;
  elements["connect-button"].textContent = aiConnected ? "Disconnect AI" : "Connect AI";
  elements["prompt-button"].disabled = !live || !aiSelected || !["warming", "ready"].includes(ai.state);
  elements["server-input"].disabled = aiConnected;
}

function updateEffectOptions() {
  const value = elements["effect-select"].value;
  elements["image-options"].hidden = value !== "image";
  elements["ai-options"].hidden = value !== "ai";
  if (value !== "ai" && ai.state !== "off") ai.disconnect();
  updateControls();
}

function resizeCanvas() {
  const video = elements["camera-video"];
  if (!video.videoWidth || !video.videoHeight) return;
  effects.resize(video.videoWidth, video.videoHeight);
  effects.canvas.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`;
}

function scheduleFrame() {
  if (!camera.stream) return;
  const video = elements["camera-video"];
  if ("requestVideoFrameCallback" in video) {
    frameHandleType = "video";
    frameHandle = video.requestVideoFrameCallback(renderFrame);
  } else {
    frameHandleType = "animation";
    frameHandle = requestAnimationFrame(renderFrame);
  }
}

function cancelFrame() {
  if (frameHandle === null) return;
  if (frameHandleType === "video") elements["camera-video"].cancelVideoFrameCallback(frameHandle);
  else cancelAnimationFrame(frameHandle);
  frameHandle = null;
}

function detect(now) {
  if (!gate.acquire(now)) return;
  const started = performance.now();
  try {
    const candidate = locateHandFrame(vision.detect(elements["camera-video"], now), {
      width: effects.canvas.width,
      height: effects.canvas.height,
      mirrored: camera.mirrored,
    });
    smoother.update(candidate, now);
  } catch (error) {
    console.error(error);
    setCameraState(
      "Hand detection stopped. Restart the camera to try again.",
      "error",
      "Detection error",
    );
  } finally {
    meter.markDetection(now, performance.now() - started);
    gate.release();
  }
}

async function updateMetrics(now) {
  if (now - lastMetrics < 500) return;
  lastMetrics = now;
  const values = meter.snapshot(now);
  elements["render-rate"].value = values.renderFps.toFixed(0);
  elements["detect-rate"].value = values.detectFps.toFixed(0);
  elements["detect-time"].value = values.detectMs.toFixed(0);
  if (
    !aiPollActive &&
    now - lastAiPoll >= 1000 &&
    ["warming", "ready"].includes(ai.state)
  ) {
    lastAiPoll = now;
    aiPollActive = true;
    try {
      elements["ai-rate"].value = (await ai.fps()).toFixed(1);
    } catch {
      elements["ai-rate"].value = "0";
    } finally {
      aiPollActive = false;
    }
  }
}

function renderFrame(now) {
  frameHandle = null;
  const video = elements["camera-video"];
  if (!camera.stream || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    scheduleFrame();
    return;
  }
  meter.markFrame(now);
  effects.drawSource(video, camera.mirrored);
  detect(now);
  frameState = smoother.sample(now);
  if (frameState) {
    effects.render({
      frame: frameState.points,
      opacity: frameState.opacity,
      effect: elements["effect-select"].value,
      now,
      image: localImage,
      aiImage: ai.output,
    });
  }
  elements["gesture-help"].hidden = Boolean(frameState);
  void updateMetrics(now);
  scheduleFrame();
}

async function startCamera() {
  if (!window.isSecureContext && location.hostname !== "localhost") {
    setCameraState("Camera access requires HTTPS.", "error", "HTTPS required");
    return;
  }
  elements["camera-button"].disabled = true;
  setCameraState("Starting the camera.", "off", "Starting camera");
  try {
    await camera.start();
    if (!vision) {
      setCameraState("Loading the hand detector.", "off", "Loading detector");
      vision = await HandVision.create();
    }
    resizeCanvas();
    smoother.reset();
    gate.reset();
    meter.reset();
    frameState = null;
    elements["empty-preview"].hidden = true;
    elements["gesture-help"].hidden = false;
    elements.preview.dataset.camera = "on";
    setCameraState(
      "Camera is live. Make a frame with both hands.",
      "live",
      "Camera live",
    );
    scheduleFrame();
  } catch (error) {
    camera.stop();
    elements["empty-preview"].hidden = false;
    elements["gesture-help"].hidden = true;
    elements.preview.dataset.camera = "off";
    setCameraState(readableCameraError(error), "error", "Camera error");
  } finally {
    elements["camera-button"].disabled = false;
    updateControls();
  }
}

function resetMetrics() {
  meter.reset();
  for (const id of ["render-rate", "detect-rate", "detect-time", "ai-rate"]) {
    elements[id].value = "0";
  }
}

function stopCamera(announce = true) {
  if (recorder?.state === "recording") recorder.stop();
  ai.disconnect(false);
  cancelFrame();
  camera.stop();
  smoother.reset();
  gate.reset();
  frameState = null;
  elements["empty-preview"].hidden = false;
  elements["gesture-help"].hidden = true;
  elements.preview.dataset.camera = "off";
  effects.context.clearRect(0, 0, effects.canvas.width, effects.canvas.height);
  elements["ai-status"].textContent = "AI is disconnected.";
  resetMetrics();
  updateControls();
  if (announce) setCameraState("Camera stopped.");
}

async function switchCamera() {
  cancelFrame();
  elements["switch-button"].disabled = true;
  try {
    await camera.switch();
    resizeCanvas();
    smoother.reset();
    scheduleFrame();
    setCameraState("Camera switched.", "live", "Camera live");
  } catch (error) {
    stopCamera(false);
    setCameraState(readableCameraError(error), "error", "Camera error");
  } finally {
    updateControls();
  }
}

async function loadLocalImage() {
  const file = elements["image-input"].files[0];
  if (!file) return;
  if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
    elements["image-input"].value = "";
    elements["main-status"].textContent = "Choose an image smaller than 20 MB.";
    return;
  }
  try {
    const next = await createImageBitmap(file);
    localImage?.close();
    localImage = next;
    elements["main-status"].textContent = "The local image is ready.";
  } catch {
    elements["main-status"].textContent = "Unable to read that image. Choose another file.";
  }
}

function handleAiState({ state, message }) {
  elements["ai-status"].textContent = message;
  if (state === "error") elements["main-status"].textContent = message;
  if (state === "off") elements["ai-rate"].value = "0";
  updateControls();
}

async function toggleAi() {
  if (["configuring", "warming", "ready"].includes(ai.state)) {
    ai.disconnect();
    updateControls();
    return;
  }
  elements["connect-button"].disabled = true;
  try {
    await ai.connect({
      origin: elements["server-input"].value,
      prompt: elements["prompt-input"].value,
      getFrame: () => (frameState ? effects.crop(frameState.points) : Promise.resolve(null)),
      onState: handleAiState,
    });
  } catch (error) {
    handleAiState({ state: "error", message: error.message });
  } finally {
    updateControls();
  }
}

async function applyPrompt() {
  elements["prompt-button"].disabled = true;
  try {
    await ai.applyPrompt(elements["prompt-input"].value);
    elements["ai-status"].textContent = "The prompt is active.";
  } catch (error) {
    handleAiState({ state: "error", message: error.message });
  } finally {
    updateControls();
  }
}

function recordingType() {
  return ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm"].find(
    (type) => MediaRecorder.isTypeSupported(type),
  );
}

function updateRecordTime() {
  const seconds = Math.floor((performance.now() - recordStarted) / 1000);
  elements["record-time"].value = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function finishRecording() {
  clearInterval(recordTimer);
  elements["record-time"].hidden = true;
  elements["record-button"].textContent = "Start recording";
  elements["camera-chip"].dataset.state = camera.stream ? "live" : "off";
  elements["camera-chip-label"].textContent = camera.stream ? "Camera live" : "Camera off";
  if (!recordChunks.length) {
    elements["main-status"].textContent = "The recording was too short. Record for longer.";
  } else {
    const type = recorder.mimeType || "video/webm";
    const extension = type.startsWith("video/mp4") ? "mp4" : "webm";
    const url = URL.createObjectURL(new Blob(recordChunks, { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `gestureframe-${new Date().toISOString().replace(/[:.]/g, "-")}.${extension}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
    elements["main-status"].textContent = "Recording saved to the downloads folder.";
  }
  recorder = null;
  recordChunks = [];
  updateControls();
}

function toggleRecording() {
  if (recorder?.state === "recording") {
    recorder.stop();
    return;
  }
  const type = recordingType();
  recorder = new MediaRecorder(effects.canvas.captureStream(30), {
    ...(type ? { mimeType: type } : {}),
    videoBitsPerSecond: 8_000_000,
  });
  recordChunks = [];
  recorder.addEventListener("dataavailable", ({ data }) => {
    if (data.size) recordChunks.push(data);
  });
  recorder.addEventListener("stop", finishRecording, { once: true });
  recorder.start();
  recordStarted = performance.now();
  updateRecordTime();
  recordTimer = setInterval(updateRecordTime, 1000);
  elements["record-time"].hidden = false;
  elements["record-button"].textContent = "Stop recording";
  setCameraState("Recording the composed camera output.", "recording", "Recording");
}

elements["camera-button"].addEventListener("click", () => {
  if (camera.stream) stopCamera();
  else void startCamera();
});
elements["switch-button"].addEventListener("click", () => void switchCamera());
elements["effect-select"].addEventListener("change", updateEffectOptions);
elements["image-input"].addEventListener("change", () => void loadLocalImage());
elements["connect-button"].addEventListener("click", () => void toggleAi());
elements["prompt-button"].addEventListener("click", () => void applyPrompt());
elements["prompt-input"].addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
    event.preventDefault();
    if (!elements["prompt-button"].disabled) void applyPrompt();
  }
});
elements["record-button"].addEventListener("click", toggleRecording);
elements["camera-video"].addEventListener("resize", resizeCanvas);
window.addEventListener("beforeunload", () => {
  localImage?.close();
  vision?.close();
  stopCamera(false);
});

updateEffectOptions();
updateControls();
