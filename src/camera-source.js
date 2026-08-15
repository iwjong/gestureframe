export class CameraSource {
  constructor(video) {
    this.video = video;
    this.facingMode = "user";
    this.stream = null;
  }

  get mirrored() {
    return this.facingMode === "user";
  }

  async start() {
    this.stop();
    this.stream = await this.startCamera();
    this.video.srcObject = this.stream;
    await this.video.play();
    await this.waitForSize();
    return this.stream;
  }

  async startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException("Camera access is not supported.", "NotSupportedError");
    }
    return navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: this.facingMode },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  }

  waitForSize() {
    if (this.video.videoWidth && this.video.videoHeight) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.video.addEventListener("loadedmetadata", resolve, { once: true });
      this.video.addEventListener("error", () => reject(this.video.error), { once: true });
    });
  }

  async switch() {
    this.facingMode = this.facingMode === "user" ? "environment" : "user";
    return this.start();
  }

  stop() {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
}
