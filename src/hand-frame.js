const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const MIDDLE_MCP = 9;
const LANDMARK_COUNT = 21;

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function cross(origin, a, b) {
  return (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
}

export function convexHull(points) {
  if (points.length < 3) return [...points];
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const lower = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper = [];
  for (const point of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

export function polygonArea(points) {
  return Math.abs(
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point.x * next.y - point.y * next.x;
    }, 0) / 2,
  );
}

export function canonicalFrame(points) {
  const hull = convexHull(points);
  if (hull.length !== 4) return null;
  const start = hull.reduce(
    (best, point, index) =>
      point.y < hull[best].y || (point.y === hull[best].y && point.x < hull[best].x)
        ? index
        : best,
    0,
  );
  return [...hull.slice(start), ...hull.slice(0, start)];
}

function pixelPoint(landmark, width, height, mirrored) {
  return {
    x: (mirrored ? 1 - landmark.x : landmark.x) * width,
    y: landmark.y * height,
  };
}

export function locateHandFrame(
  hands,
  { width, height, mirrored = false, minAperture = 0.56, minArea = 0.007 },
) {
  if (hands.length !== 2 || hands.some((hand) => hand.length !== LANDMARK_COUNT)) return null;

  const tips = [];
  for (const hand of hands) {
    const wrist = pixelPoint(hand[WRIST], width, height, mirrored);
    const middle = pixelPoint(hand[MIDDLE_MCP], width, height, mirrored);
    const thumb = pixelPoint(hand[THUMB_TIP], width, height, mirrored);
    const index = pixelPoint(hand[INDEX_TIP], width, height, mirrored);
    const palmScale = Math.max(distance(wrist, middle), 1);
    if (distance(thumb, index) / palmScale < minAperture) return null;
    tips.push(thumb, index);
  }

  const frame = canonicalFrame(tips);
  if (!frame || polygonArea(frame) < width * height * minArea) return null;
  return frame;
}

export class FrameSmoother {
  constructor({ holdMs = 320, fadeMs = 260, response = 0.42 } = {}) {
    this.holdMs = holdMs;
    this.fadeMs = fadeMs;
    this.response = response;
    this.reset();
  }

  reset() {
    this.points = null;
    this.lastSeen = -Infinity;
    this.opacity = 0;
  }

  update(candidate, now) {
    if (candidate) {
      this.points = this.points
        ? this.points.map((point, index) => ({
            x: point.x + (candidate[index].x - point.x) * this.response,
            y: point.y + (candidate[index].y - point.y) * this.response,
          }))
        : candidate.map((point) => ({ ...point }));
      this.lastSeen = now;
      this.opacity = Math.min(1, this.opacity + 0.22);
    }
    return this.sample(now);
  }

  sample(now) {
    if (this.points) {
      const missingFor = now - this.lastSeen;
      if (missingFor > this.holdMs) {
        this.opacity = Math.max(0, 1 - (missingFor - this.holdMs) / this.fadeMs);
        if (this.opacity === 0) this.reset();
      }
    }

    return this.points && this.opacity > 0
      ? { points: this.points, opacity: this.opacity }
      : null;
  }
}

export class RateGate {
  constructor(maxPerSecond = 24) {
    this.interval = 1000 / maxPerSecond;
    this.reset();
  }

  reset() {
    this.nextTime = 0;
    this.busy = false;
  }

  acquire(now) {
    if (this.busy || now < this.nextTime) return false;
    this.busy = true;
    this.nextTime = now + this.interval;
    return true;
  }

  release() {
    this.busy = false;
  }
}

export class RuntimeMeter {
  constructor(windowMs = 2000) {
    this.windowMs = windowMs;
    this.reset();
  }

  reset() {
    this.frames = [];
    this.detections = [];
    this.latencies = [];
  }

  trim(values, now) {
    while (values.length && values[0] < now - this.windowMs) values.shift();
  }

  markFrame(now) {
    this.frames.push(now);
    this.trim(this.frames, now);
  }

  markDetection(now, latency) {
    this.detections.push(now);
    this.latencies.push(latency);
    this.trim(this.detections, now);
    if (this.latencies.length > 30) this.latencies.shift();
  }

  snapshot(now) {
    this.trim(this.frames, now);
    this.trim(this.detections, now);
    const rate = (values) =>
      values.length < 2 ? 0 : ((values.length - 1) * 1000) / (values.at(-1) - values[0]);
    const latency = this.latencies.length
      ? this.latencies.reduce((sum, value) => sum + value, 0) / this.latencies.length
      : 0;
    return {
      renderFps: rate(this.frames),
      detectFps: rate(this.detections),
      detectMs: latency,
    };
  }
}
