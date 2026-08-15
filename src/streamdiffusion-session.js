const IMAGE_SIZE = 512;

export function normalizeHttpOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TypeError("Use an HTTP or HTTPS GPU server address.");
  }
  return url.origin;
}

export function websocketAddress(origin, id) {
  const url = new URL(`/api/ws/${id}`, origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.href;
}

export function pipelineSettings(prompt) {
  return {
    model_id: "stabilityai/sd-turbo",
    mode: "img2img",
    prompt: prompt.trim(),
    negative_prompt: "blurry, low quality, distorted, text, watermark",
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    acceleration: "none",
    t_index_list: [32, 45],
    guidance_scale: 1,
    delta: 1,
    num_inference_steps: 50,
    cfg_type: "self",
    use_taesd: true,
    enable_similar_image_filter: true,
    similar_image_filter_threshold: 0.98,
    similar_image_filter_max_skip_frame: 6,
  };
}

export function frameParameters() {
  return {
    resolution: `${IMAGE_SIZE}x${IMAGE_SIZE} (1:1)`,
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
  };
}

export class StreamDiffusionSession {
  constructor({
    fetcher = (...args) => fetch(...args),
    Socket = WebSocket,
    createId,
    createImage = () => new Image(),
  } = {}) {
    this.fetcher = fetcher;
    this.Socket = Socket;
    this.createId = createId ?? (() => crypto.randomUUID());
    this.createImage = createImage;
    this.socket = null;
    this.output = null;
    this.state = "off";
    this.sending = false;
  }

  announce(state, message) {
    this.state = state;
    this.onState?.({ state, message });
  }

  async connect({ origin, prompt, getFrame, onState }) {
    this.disconnect(false);
    this.origin = normalizeHttpOrigin(origin);
    this.getFrame = getFrame;
    this.onState = onState;
    this.announce("configuring", "Sending the AI settings.");
    try {
      await this.uploadSettings(prompt);
    } catch (error) {
      this.announce("error", error.message);
      throw error;
    }

    const id = this.createId();
    return new Promise((resolve, reject) => {
      let settled = false;
      const socket = new this.Socket(websocketAddress(this.origin, id));
      this.socket = socket;
      const timeout = setTimeout(() => {
        if (settled) return;
        const error = new Error("The AI connection timed out. Check the GPU server.");
        this.announce("error", error.message);
        socket.close();
        reject(error);
      }, 15_000);

      socket.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (message.status === "connected") {
          clearTimeout(timeout);
          settled = true;
          this.output = this.createImage();
          this.output.crossOrigin = "anonymous";
          this.output.onload = () => this.announce("ready", "AI output is ready.");
          this.output.onerror = () =>
            this.announce("error", "Unable to read the AI output stream.");
          this.output.src = `${this.origin}/api/stream/${id}`;
          this.announce("warming", "The AI model is warming up.");
          resolve();
        } else if (message.status === "send_frame") {
          void this.sendRequestedFrame();
        } else if (["timeout", "error"].includes(message.status)) {
          this.announce("error", message.message || "The AI session stopped.");
        }
      };
      socket.onerror = () => {
        clearTimeout(timeout);
        const error = new Error("Unable to connect to the GPU server.");
        this.announce("error", error.message);
        if (!settled) reject(error);
      };
      socket.onclose = () => {
        clearTimeout(timeout);
        if (!settled) reject(new Error("The GPU server closed the connection."));
        if (!["off", "error"].includes(this.state)) {
          this.announce("off", "AI is disconnected.");
        }
      };
    });
  }

  async uploadSettings(prompt) {
    const value = prompt.trim();
    if (!value) throw new TypeError("Enter a target description.");
    const data = new FormData();
    data.append(
      "file",
      new Blob([JSON.stringify(pipelineSettings(value), null, 2)], {
        type: "application/yaml",
      }),
      "gestureframe.yaml",
    );
    let response;
    try {
      response = await this.fetcher(`${this.origin}/api/controlnet/upload-config`, {
        method: "POST",
        body: data,
      });
    } catch {
      throw new Error("Unable to reach StreamDiffusion. Check the address and launcher.");
    }
    if (response.ok) return;
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || `AI setup failed (${response.status}).`);
  }

  async sendRequestedFrame() {
    if (this.sending || this.socket?.readyState !== this.Socket.OPEN) return;
    this.sending = true;
    try {
      const frame = await this.getFrame();
      if (this.socket?.readyState !== this.Socket.OPEN) return;
      this.socket.send(JSON.stringify({ status: "next_frame" }));
      this.socket.send(JSON.stringify(frameParameters()));
      this.socket.send(frame ?? new Blob([]));
    } catch (error) {
      this.announce("error", error.message || "Unable to send the active frame.");
    } finally {
      this.sending = false;
    }
  }

  async applyPrompt(prompt) {
    const value = prompt.trim();
    if (!value) throw new TypeError("Enter a target description.");
    if (!this.origin || !["warming", "ready"].includes(this.state)) {
      throw new Error("Connect AI before you apply a prompt.");
    }
    const response = await this.fetcher(`${this.origin}/api/blending`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt_list: [[value, 1]] }),
    });
    if (response.ok) return;
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || `Prompt update failed (${response.status}).`);
  }

  async fps() {
    if (!this.origin || !["warming", "ready"].includes(this.state)) return 0;
    const response = await this.fetcher(`${this.origin}/api/fps`);
    return response.ok ? Number((await response.json()).fps) || 0 : 0;
  }

  disconnect(announce = true) {
    if (this.socket) {
      this.socket.onclose = null;
      this.socket.close();
    }
    if (this.output) this.output.src = "";
    this.socket = null;
    this.output = null;
    this.sending = false;
    this.state = "off";
    if (announce) this.onState?.({ state: "off", message: "AI is disconnected." });
  }
}
