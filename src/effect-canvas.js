const EMOJI = ["✨", "🌿", "🪩", "🌈", "💎", "🫧"];

export function frameBounds(points, width, height) {
  const left = Math.max(0, Math.min(width, Math.floor(Math.min(...points.map((p) => p.x)))));
  const top = Math.max(0, Math.min(height, Math.floor(Math.min(...points.map((p) => p.y)))));
  const right = Math.max(left, Math.min(width, Math.ceil(Math.max(...points.map((p) => p.x)))));
  const bottom = Math.max(top, Math.min(height, Math.ceil(Math.max(...points.map((p) => p.y)))));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function coverRect(sourceWidth, sourceHeight, targetWidth, targetHeight) {
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = targetWidth / targetHeight;
  if (sourceRatio > targetRatio) {
    const width = sourceHeight * targetRatio;
    return { x: (sourceWidth - width) / 2, y: 0, width, height: sourceHeight };
  }
  const height = sourceWidth / targetRatio;
  return { x: 0, y: (sourceHeight - height) / 2, width: sourceWidth, height };
}

function trace(context, points) {
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) context.lineTo(point.x, point.y);
  context.closePath();
}

function drawCover(context, source, bounds) {
  const width = source.videoWidth || source.naturalWidth || source.width;
  const height = source.videoHeight || source.naturalHeight || source.height;
  if (!width || !height || !bounds.width || !bounds.height) return false;
  const crop = coverRect(width, height, bounds.width, bounds.height);
  context.drawImage(
    source,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    bounds.x,
    bounds.y,
    bounds.width,
    bounds.height,
  );
  return true;
}

export class EffectCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d", { alpha: false });
    this.sourceCanvas = document.createElement("canvas");
    this.sourceContext = this.sourceCanvas.getContext("2d", { alpha: false });
    this.pixelCanvas = document.createElement("canvas");
    this.cropCanvas = document.createElement("canvas");
  }

  resize(width, height) {
    for (const canvas of [this.canvas, this.sourceCanvas]) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  drawSource(video, mirrored) {
    const context = this.sourceContext;
    context.save();
    context.clearRect(0, 0, this.sourceCanvas.width, this.sourceCanvas.height);
    if (mirrored) {
      context.translate(this.sourceCanvas.width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(video, 0, 0, this.sourceCanvas.width, this.sourceCanvas.height);
    context.restore();
    this.context.drawImage(this.sourceCanvas, 0, 0);
  }

  render({ frame, effect, opacity, now, image, aiImage }) {
    const bounds = frameBounds(frame, this.canvas.width, this.canvas.height);
    const context = this.context;
    context.save();
    trace(context, frame);
    context.clip();
    context.globalAlpha = opacity;

    if (effect === "mono") {
      context.filter = "grayscale(1) contrast(1.35) brightness(1.08)";
      context.drawImage(this.sourceCanvas, 0, 0);
    } else if (effect === "neon") {
      context.filter = "saturate(2.2) contrast(1.45) hue-rotate(18deg)";
      context.drawImage(this.sourceCanvas, 0, 0);
      context.globalCompositeOperation = "screen";
      context.globalAlpha = opacity * 0.38;
      context.filter = "hue-rotate(145deg) blur(2px)";
      context.drawImage(this.sourceCanvas, 5, 0);
    } else if (effect === "mosaic") {
      this.drawMosaic(bounds);
    } else if (effect === "emoji") {
      context.filter = "saturate(1.25)";
      context.drawImage(this.sourceCanvas, 0, 0);
      context.filter = "none";
      this.drawEmoji(bounds, now);
    } else if (effect === "image") {
      if (!image || !drawCover(context, image, bounds)) context.drawImage(this.sourceCanvas, 0, 0);
    } else if (effect === "ai") {
      if (!aiImage || !drawCover(context, aiImage, bounds)) {
        context.filter = "saturate(1.2) contrast(1.08)";
        context.drawImage(this.sourceCanvas, 0, 0);
      }
    } else {
      context.globalCompositeOperation = "screen";
      context.filter = "saturate(1.8) contrast(1.1) hue-rotate(70deg)";
      context.drawImage(this.sourceCanvas, -4, 0);
      context.filter = "saturate(1.5) hue-rotate(220deg)";
      context.globalAlpha = opacity * 0.52;
      context.drawImage(this.sourceCanvas, 4, 0);
    }
    context.restore();
    this.drawOutline(frame, opacity);
  }

  drawMosaic(bounds) {
    this.pixelCanvas.width = Math.max(10, Math.round(bounds.width / 18));
    this.pixelCanvas.height = Math.max(8, Math.round(bounds.height / 18));
    const pixel = this.pixelCanvas.getContext("2d", { alpha: false });
    pixel.drawImage(
      this.sourceCanvas,
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
      0,
      0,
      this.pixelCanvas.width,
      this.pixelCanvas.height,
    );
    this.context.imageSmoothingEnabled = false;
    this.context.drawImage(this.pixelCanvas, bounds.x, bounds.y, bounds.width, bounds.height);
    this.context.imageSmoothingEnabled = true;
  }

  drawEmoji(bounds, now) {
    const size = Math.max(22, Math.min(62, bounds.width / 7));
    this.context.font = `${size}px "Segoe UI Emoji", sans-serif`;
    this.context.textAlign = "center";
    this.context.textBaseline = "middle";
    EMOJI.forEach((symbol, index) => {
      const x = bounds.x + bounds.width * (0.12 + ((index * 0.17) % 0.78));
      const progress = ((now / 2200 + index * 0.16) % 1 + 1) % 1;
      const y = bounds.y + bounds.height * (1.08 - progress * 1.16);
      this.context.fillText(symbol, x, y);
    });
  }

  drawOutline(frame, opacity) {
    const context = this.context;
    context.save();
    context.globalAlpha = opacity;
    trace(context, frame);
    context.lineWidth = Math.max(3, this.canvas.width / 360);
    context.strokeStyle = "#70f0a6";
    context.shadowColor = "rgb(8 22 14 / 70%)";
    context.shadowBlur = 10;
    context.stroke();
    context.restore();
  }

  crop(frame, size = 512) {
    const bounds = frameBounds(frame, this.sourceCanvas.width, this.sourceCanvas.height);
    if (bounds.width < 2 || bounds.height < 2) return Promise.resolve(null);
    this.cropCanvas.width = size;
    this.cropCanvas.height = size;
    const context = this.cropCanvas.getContext("2d", { alpha: false });
    context.drawImage(
      this.sourceCanvas,
      bounds.x,
      bounds.y,
      bounds.width,
      bounds.height,
      0,
      0,
      size,
      size,
    );
    return new Promise((resolve) => this.cropCanvas.toBlob(resolve, "image/jpeg", 0.86));
  }
}
