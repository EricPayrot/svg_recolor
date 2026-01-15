// Color utility functions for fillVariations process

export interface ColorRGB {
  r: number;
  g: number;
  b: number;
}

export function parseHexColor(hex: string): ColorRGB | null {
  if (!hex || !hex.startsWith('#') || hex.length !== 7) {
    return null;
  }

  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);

  if (isNaN(r) || isNaN(g) || isNaN(b)) {
    return null;
  }

  return { r, g, b };
}

export function toHex(color: ColorRGB): string {
  const r = Math.max(0, Math.min(255, Math.round(color.r)));
  const g = Math.max(0, Math.min(255, Math.round(color.g)));
  const b = Math.max(0, Math.min(255, Math.round(color.b)));

  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function interpolateColor(color1: ColorRGB, color2: ColorRGB, t: number): ColorRGB {
  return {
    r: lerp(color1.r, color2.r, t),
    g: lerp(color1.g, color2.g, t),
    b: lerp(color1.b, color2.b, t),
  };
}

export function sampleGradientAt(t: number, colors: ColorRGB[]): string {
  if (colors.length === 0) return '#000000';
  if (colors.length === 1) return toHex(colors[0]);

  // Clamp t to [0, 1]
  t = Math.max(0, Math.min(1, t));

  // Find the segment
  const N = colors.length;
  const segmentLength = 1 / (N - 1);

  for (let i = 0; i < N - 1; i++) {
    const p0 = i * segmentLength;
    const p1 = (i + 1) * segmentLength;

    if (t >= p0 && t <= p1) {
      const localT = (t - p0) / segmentLength;
      const interpolated = interpolateColor(colors[i], colors[i + 1], localT);
      return toHex(interpolated);
    }
  }

  // Fallback (should not reach here)
  return toHex(colors[colors.length - 1]);
}

// Improved deterministic hash function for better distribution
function hashString(str: string): number {
  let hash = 5381; // djb2 hash initialization
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) + hash) + char; // hash * 33 + char (djb2)
    hash = hash >>> 0; // Convert to unsigned 32-bit integer
  }
  return hash;
}

export function hashToUnitFloat(str: string): number {
  const hash = hashString(str);
  // Use golden ratio conjugate for better distribution
  const phi = (Math.sqrt(5) - 1) / 2;
  return (hash * phi) % 1;
}