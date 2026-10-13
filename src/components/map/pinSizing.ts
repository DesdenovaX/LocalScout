function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function getPlacePinDiameter(zoom: number) {
  const safeZoom = Number.isFinite(zoom) ? zoom : 16;
  const zoomProgress = clamp((safeZoom - 15.5) / (20 - 15.5), 0, 1);
  return Math.round(19 + zoomProgress * 12);
}

export function getClusterPinHeight(zoom: number) {
  const safeZoom = Number.isFinite(zoom) ? zoom : 15;
  return Math.round(clamp(26 + (safeZoom - 8) * 0.85, 26, 34));
}
