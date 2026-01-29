// Blend mode calculations for SVG Recolor
// All formulas work in normalized 0..1 range per channel

import type { BlendMode } from './state.ts';

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

export function toRGB(hex: string): RGB {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return { r, g, b };
}

export function toHex(rgb: RGB): string {
  const r = Math.round(clamp01(rgb.r) * 255);
  const g = Math.round(clamp01(rgb.g) * 255);
  const b = Math.round(clamp01(rgb.b) * 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function lerpRGB(a: RGB, b: RGB, t: number): RGB {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function rgbToHsv(rgb: RGB): { h: number; s: number; v: number } {
  const r = clamp01(rgb.r);
  const g = clamp01(rgb.g);
  const b = clamp01(rgb.b);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  const s = max === 0 ? 0 : delta / max;
  const v = max;

  if (delta !== 0) {
    switch (max) {
      case r:
        h = ((g - b) / delta) % 6;
        break;
      case g:
        h = (b - r) / delta + 2;
        break;
      default:
        h = (r - g) / delta + 4;
        break;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return { h, s, v };
}

function hsvToRgb(hsv: { h: number; s: number; v: number }): RGB {
  const h = ((hsv.h % 360) + 360) % 360;
  const s = clamp01(hsv.s);
  const v = clamp01(hsv.v);
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) {
    r = c; g = x; b = 0;
  } else if (h < 120) {
    r = x; g = c; b = 0;
  } else if (h < 180) {
    r = 0; g = c; b = x;
  } else if (h < 240) {
    r = 0; g = x; b = c;
  } else if (h < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  return { r: r + m, g: g + m, b: b + m };
}

export function blend(mode: BlendMode, base: RGB, top: RGB): RGB {
  switch (mode) {
    case 'normal':
      return { r: top.r, g: top.g, b: top.b };

    case 'darken':
      return { r: Math.min(base.r, top.r), g: Math.min(base.g, top.g), b: Math.min(base.b, top.b) };

    case 'multiply':
      return { r: base.r * top.r, g: base.g * top.g, b: base.b * top.b };

    case 'colorBurn':
      return {
        r: top.r === 0 ? 0 : clamp01(1 - (1 - base.r) / top.r),
        g: top.g === 0 ? 0 : clamp01(1 - (1 - base.g) / top.g),
        b: top.b === 0 ? 0 : clamp01(1 - (1 - base.b) / top.b),
      };

    case 'linearBurn':
      return {
        r: clamp01(base.r + top.r - 1),
        g: clamp01(base.g + top.g - 1),
        b: clamp01(base.b + top.b - 1),
      };

    case 'lighten':
      return { r: Math.max(base.r, top.r), g: Math.max(base.g, top.g), b: Math.max(base.b, top.b) };

    case 'screen':
      return {
        r: 1 - (1 - base.r) * (1 - top.r),
        g: 1 - (1 - base.g) * (1 - top.g),
        b: 1 - (1 - base.b) * (1 - top.b),
      };

    case 'colorDodge':
      return {
        r: top.r === 1 ? 1 : clamp01(base.r / (1 - top.r)),
        g: top.g === 1 ? 1 : clamp01(base.g / (1 - top.g)),
        b: top.b === 1 ? 1 : clamp01(base.b / (1 - top.b)),
      };

    case 'linearDodge':
      return {
        r: clamp01(base.r + top.r),
        g: clamp01(base.g + top.g),
        b: clamp01(base.b + top.b),
      };

    case 'overlay':
      return {
        r: base.r < 0.5 ? 2 * base.r * top.r : 1 - 2 * (1 - base.r) * (1 - top.r),
        g: base.g < 0.5 ? 2 * base.g * top.g : 1 - 2 * (1 - base.g) * (1 - top.g),
        b: base.b < 0.5 ? 2 * base.b * top.b : 1 - 2 * (1 - base.b) * (1 - top.b),
      };

    case 'softLight':
      const softLightChannel = (base: number, top: number): number => {
        if (top <= 0.5) {
          return base - (1 - 2 * top) * base * (1 - base);
        } else {
          const d = base <= 0.25 ? ((16 * base - 12) * base + 4) * base : Math.sqrt(base);
          return base + (2 * top - 1) * (d - base);
        }
      };
      return {
        r: softLightChannel(base.r, top.r),
        g: softLightChannel(base.g, top.g),
        b: softLightChannel(base.b, top.b),
      };

    case 'hardLight':
      return {
        r: top.r < 0.5 ? 2 * base.r * top.r : 1 - 2 * (1 - base.r) * (1 - top.r),
        g: top.g < 0.5 ? 2 * base.g * top.g : 1 - 2 * (1 - base.g) * (1 - top.g),
        b: top.b < 0.5 ? 2 * base.b * top.b : 1 - 2 * (1 - base.b) * (1 - top.b),
      };

    case 'vividLight':
      const vividLightChannel = (base: number, top: number): number => {
        if (top < 0.5) {
          // colorBurn-like
          const burnTop = 2 * top;
          return burnTop === 0 ? 0 : clamp01(1 - (1 - base) / burnTop);
        } else {
          // colorDodge-like
          const dodgeTop = 2 * (top - 0.5);
          return dodgeTop === 1 ? 1 : clamp01(base / (1 - dodgeTop));
        }
      };
      return {
        r: vividLightChannel(base.r, top.r),
        g: vividLightChannel(base.g, top.g),
        b: vividLightChannel(base.b, top.b),
      };

    case 'linearLight':
      return {
        r: clamp01(base.r + 2 * top.r - 1),
        g: clamp01(base.g + 2 * top.g - 1),
        b: clamp01(base.b + 2 * top.b - 1),
      };

    case 'pinLight':
      const pinLightChannel = (base: number, top: number): number => {
        if (top < 0.5) {
          return Math.min(base, 2 * top);
        } else {
          return Math.max(base, 2 * (top - 0.5));
        }
      };
      return {
        r: pinLightChannel(base.r, top.r),
        g: pinLightChannel(base.g, top.g),
        b: pinLightChannel(base.b, top.b),
      };

    case 'hardMix':
      const hardMixChannel = (base: number, top: number): number => {
        // Apply vivid light, then threshold
        let result: number;
        if (top < 0.5) {
          const burnTop = 2 * top;
          result = burnTop === 0 ? 0 : clamp01(1 - (1 - base) / burnTop);
        } else {
          const dodgeTop = 2 * (top - 0.5);
          result = dodgeTop === 1 ? 1 : clamp01(base / (1 - dodgeTop));
        }
        return result < 0.5 ? 0 : 1;
      };
      return {
        r: hardMixChannel(base.r, top.r),
        g: hardMixChannel(base.g, top.g),
        b: hardMixChannel(base.b, top.b),
      };

    case 'hue': {
      const baseHsv = rgbToHsv(base);
      const topHsv = rgbToHsv(top);
      return hsvToRgb({ h: topHsv.h, s: baseHsv.s, v: baseHsv.v });
    }

    case 'difference':
      return {
        r: Math.abs(base.r - top.r),
        g: Math.abs(base.g - top.g),
        b: Math.abs(base.b - top.b),
      };

    case 'exclusion':
      return {
        r: base.r + top.r - 2 * base.r * top.r,
        g: base.g + top.g - 2 * base.g * top.g,
        b: base.b + top.b - 2 * base.b * top.b,
      };

    case 'subtract':
      return {
        r: Math.max(0, base.r - top.r),
        g: Math.max(0, base.g - top.g),
        b: Math.max(0, base.b - top.b),
      };

    case 'divide':
      return {
        r: top.r === 0 ? 1 : clamp01(base.r / top.r),
        g: top.g === 0 ? 1 : clamp01(base.g / top.g),
        b: top.b === 0 ? 1 : clamp01(base.b / top.b),
      };

    default:
      return { r: top.r, g: top.g, b: top.b };
  }
}
