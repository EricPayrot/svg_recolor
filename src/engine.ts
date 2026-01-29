// SVG processing engine for Phase 4

import type { DocumentState, ProcessNode, BlendMode } from './state.ts';
import { blend, lerpRGB, toHex } from './blend.ts';
import { applySelectionNodes } from './selection';
import { decodeImage, getSvgUserBounds, sampleColorAtPoint, getCachedImage, releaseCachedImage } from './imageSampling';
import { parseHexColor } from './color';
import { createClipPathForShape, createHatchGroup, createDotsGroup } from './patternGeometry';

const SHAPE_ELEMENTS = ['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line'];

const layerImageUrlByLayer = new Map<string, string>();

function releaseLayerImage(layerId: string, currentUrl: string | null): void {
  const previousUrl = layerImageUrlByLayer.get(layerId) || null;
  if (previousUrl && previousUrl !== currentUrl) {
    releaseCachedImage(previousUrl);
    if (previousUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previousUrl);
    }
  }

  if (currentUrl) {
    layerImageUrlByLayer.set(layerId, currentUrl);
  } else {
    layerImageUrlByLayer.delete(layerId);
  }
}

export interface ProcessingStats {
  shapeCount: number;
  layerStats: { layerId: string; enabled: boolean; selectedCount: number }[];
}

export function parseSvg(text: string): SVGSVGElement {
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'image/svg+xml');

  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('Invalid SVG format');
  }

  const svgElement = doc.documentElement as unknown as SVGSVGElement;
  if (svgElement.tagName.toLowerCase() !== 'svg') {
    throw new Error('Root element is not SVG');
  }

  return svgElement;
}

export function serializeSvg(svgEl: SVGSVGElement): string {
  const serializer = new XMLSerializer();
  return serializer.serializeToString(svgEl);
}

export function collectShapes(svgEl: SVGSVGElement): {
  shapes: SVGGraphicsElement[];
  shapeIds: string[];
} {
  const shapes: SVGGraphicsElement[] = [];
  const shapeIds: string[] = [];
  let shapeIndex = 0;

  // Find all shape elements
  SHAPE_ELEMENTS.forEach(tagName => {
    const elements = svgEl.querySelectorAll(tagName);
    elements.forEach(element => {
      const shapeElement = element as SVGGraphicsElement;

      // Ensure every shape has a data-shape-id
      let shapeId: string;
      if (!shapeElement.hasAttribute('data-shape-id')) {
        shapeId = `s${shapeIndex++}`;
        shapeElement.setAttribute('data-shape-id', shapeId);
      } else {
        shapeId = shapeElement.getAttribute('data-shape-id')!;
      }

      shapes.push(shapeElement);
      shapeIds.push(shapeId);
    });
  });

  return { shapes, shapeIds };
}

export function applyLayersToSvg(
  strippedSvgText: string,
  state: DocumentState,
  requestRender?: () => void
): {
  svgText: string;
  stats: ProcessingStats;
} {
  // Parse the stripped SVG
  const svgElement = parseSvg(strippedSvgText);

  // Ensure preserveAspectRatio is set for viewer-friendly display
  if (!svgElement.hasAttribute('preserveAspectRatio')) {
    svgElement.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  }

  // Collect all shapes with their stable IDs
  const { shapes: allShapes, shapeIds } = collectShapes(svgElement);

  // Initialize current fill colors for each shape (start with white)
  const currentFillColors: { r: number; g: number; b: number }[] = new Array(allShapes.length).fill(null).map(() => ({
    r: 1, g: 1, b: 1  // White in 0-1 range
  }));

  // Process layers from bottom to top: bottom layers first, top layers last (top wins)
  // state.layers[0] is the top layer (most visible), so process it last
  const layerStats: { layerId: string; enabled: boolean; selectedCount: number }[] = [];

  // Track which shapes have been "touched" (processed) by previous layers
  // This is used by preservePrevious selection
  let previousTouchedMask = new Array(allShapes.length).fill(false);

  for (let i = state.layers.length - 1; i >= 0; i--) {
    const layer = state.layers[i];
    const isEnabled = layer.enabled;
    let selectedCount = 0;

    if (isEnabled) {
      // Phase 4: Apply selection logic to get which shapes this layer should process
      // For blending, we want layers to be able to process shapes regardless of previous layers
      // So we pass an empty touched mask to allow all selected shapes to be processed
      const blendTouchedMask = new Array(allShapes.length).fill(false);
      const selectionMask = applySelectionNodes(allShapes, shapeIds, blendTouchedMask, layer.selections);
      selectedCount = selectionMask.filter(Boolean).length;

      // Get the selected shapes based on the mask
      const selectedShapes = allShapes.filter((_, index) => selectionMask[index]);

      // Apply the process only to selected shapes
      const processingDeferred = applyProcessToShapes(
        selectedShapes,
        layer.process,
        svgElement,
        allShapes,
        layer.id,
        state.globals.randomization.imagePool,
        state.globals.palette,
        currentFillColors,
        layer.blendMode,
        layer.mix,
        requestRender
      );

      // Update touched mask: shapes that were selected AND had a process other than "none"
      // Skip if processing was deferred (async)
      const layerTouchedMask = processingDeferred ? new Array(allShapes.length).fill(false) :
        selectionMask.map((selected: boolean, _index: number) =>
          selected && layer.process.type !== 'none'
        );

      // Accumulate touched shapes for use by subsequent layers
      for (let j = 0; j < previousTouchedMask.length; j++) {
        previousTouchedMask[j] = previousTouchedMask[j] || layerTouchedMask[j];
      }
    } else {
      // Disabled layer contributes 0 selected shapes
      selectedCount = 0;
    }

    layerStats.push({
      layerId: layer.id,
      enabled: isEnabled,
      selectedCount,
    });
  }

  // Reverse layerStats to match state.layers order (not processing order)
  layerStats.reverse();

  // Check if shapes actually have fill attributes
  console.log('Checking fill attributes on processed shapes:');
  allShapes.slice(0, 5).forEach((shape, i) => {
    console.log(`Shape ${i} fill attribute:`, shape.getAttribute('fill'));
  });

  // Serialize the processed SVG
  const processedSvgText = serializeSvg(svgElement);

  return {
    svgText: processedSvgText,
    stats: {
      shapeCount: allShapes.length,
      layerStats,
    },
  };
}

function createGradient(
  svgElement: SVGSVGElement,
  gradId: string,
  color1RGB: { r: number; g: number; b: number },
  color2RGB: { r: number; g: number; b: number },
  angleDeg: number,
  shape: SVGGraphicsElement
): void {
  // Ensure defs element exists
  let defs = svgElement.querySelector('defs');
  if (!defs) {
    defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svgElement.insertBefore(defs, svgElement.firstChild);
  }

  // Remove existing gradient with same id
  const existingGrad = defs.querySelector(`#${gradId}`);
  if (existingGrad) {
    defs.removeChild(existingGrad);
  }

  // Get shape bounding box - need to temporarily attach to DOM for accurate bbox
  const originalParent = shape.parentNode;
  const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const bboxContainer = document.createElement('div');
  bboxContainer.style.cssText = 'position: absolute; left: -10000px; top: -10000px; width: 0; height: 0; overflow: hidden;';
  document.body.appendChild(bboxContainer);
  bboxContainer.appendChild(tempSvg);

  // Copy viewBox from original SVG
  const originalViewBox = svgElement.getAttribute('viewBox');
  if (originalViewBox) {
    tempSvg.setAttribute('viewBox', originalViewBox);
  }

  tempSvg.appendChild(shape);
  const bbox = shape.getBBox();


  // Restore original parent
  if (originalParent) {
    originalParent.appendChild(shape);
  } else {
    tempSvg.removeChild(shape);
  }

  // Clean up
  bboxContainer.removeChild(tempSvg);
  document.body.removeChild(bboxContainer);

  // Center of bbox (for transform)
  const cx = bbox.x + bbox.width / 2;
  const cy = bbox.y + bbox.height / 2;

  // Create linear gradient
  const grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
  grad.setAttribute('id', gradId);
  grad.setAttribute('gradientUnits', 'userSpaceOnUse');
  grad.setAttribute('x1', bbox.x.toString());
  grad.setAttribute('y1', (bbox.y + bbox.height / 2).toString());
  grad.setAttribute('x2', (bbox.x + bbox.width).toString());
  grad.setAttribute('y2', (bbox.y + bbox.height / 2).toString());

  // Apply rotation transform to the gradient
  if (angleDeg !== 0) {
    const transform = `rotate(${angleDeg} ${cx} ${cy})`;
    grad.setAttribute('gradientTransform', transform);
  }

  // Add stops
  const stop1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  stop1.setAttribute('offset', '0%');
  stop1.setAttribute('stop-color', toHex(color1RGB));
  grad.appendChild(stop1);

  const stop2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
  stop2.setAttribute('offset', '100%');
  stop2.setAttribute('stop-color', toHex(color2RGB));
  grad.appendChild(stop2);


  defs.appendChild(grad);
}

function parsePathNodes(pathData: string): { x: number; y: number }[] {
  const tokens = pathData.match(/[a-zA-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  const nodes: { x: number; y: number }[] = [];
  let i = 0;
  let command = '';
  let current = { x: 0, y: 0 };
  let start = { x: 0, y: 0 };

  const isCommand = (token: string): boolean => /^[a-zA-Z]$/.test(token);
  const addNode = (x: number, y: number) => {
    const last = nodes[nodes.length - 1];
    if (!last || last.x !== x || last.y !== y) {
      nodes.push({ x, y });
    }
  };

  while (i < tokens.length) {
    const token = tokens[i];
    if (isCommand(token)) {
      command = token;
      i += 1;
      if (command === 'Z' || command === 'z') {
        current = { x: start.x, y: start.y };
        addNode(current.x, current.y);
        continue;
      }
    }

    if (!command) {
      i += 1;
      continue;
    }

    const cmdUpper = command.toUpperCase();
    const isRelative = command !== cmdUpper;
    const hasNumber = () => i < tokens.length && !isCommand(tokens[i]);
    const readNumber = () => parseFloat(tokens[i++]);

    switch (cmdUpper) {
      case 'M': {
        let first = true;
        while (hasNumber()) {
          const x = readNumber();
          const y = readNumber();
          if (Number.isNaN(x) || Number.isNaN(y)) break;
          current = isRelative ? { x: current.x + x, y: current.y + y } : { x, y };
          if (first) {
            start = { x: current.x, y: current.y };
            first = false;
          }
          addNode(current.x, current.y);
        }
        break;
      }
      case 'L':
        while (hasNumber()) {
          const x = readNumber();
          const y = readNumber();
          if (Number.isNaN(x) || Number.isNaN(y)) break;
          current = isRelative ? { x: current.x + x, y: current.y + y } : { x, y };
          addNode(current.x, current.y);
        }
        break;
      case 'H':
        while (hasNumber()) {
          const x = readNumber();
          if (Number.isNaN(x)) break;
          current = isRelative ? { x: current.x + x, y: current.y } : { x, y: current.y };
          addNode(current.x, current.y);
        }
        break;
      case 'V':
        while (hasNumber()) {
          const y = readNumber();
          if (Number.isNaN(y)) break;
          current = isRelative ? { x: current.x, y: current.y + y } : { x: current.x, y };
          addNode(current.x, current.y);
        }
        break;
      case 'C':
        while (hasNumber()) {
          if (i + 5 >= tokens.length) break;
          readNumber();
          readNumber();
          readNumber();
          readNumber();
          const x = readNumber();
          const y = readNumber();
          if (Number.isNaN(x) || Number.isNaN(y)) break;
          current = isRelative ? { x: current.x + x, y: current.y + y } : { x, y };
          addNode(current.x, current.y);
        }
        break;
      case 'S':
        while (hasNumber()) {
          if (i + 3 >= tokens.length) break;
          readNumber();
          readNumber();
          const x = readNumber();
          const y = readNumber();
          if (Number.isNaN(x) || Number.isNaN(y)) break;
          current = isRelative ? { x: current.x + x, y: current.y + y } : { x, y };
          addNode(current.x, current.y);
        }
        break;
      case 'Q':
        while (hasNumber()) {
          if (i + 3 >= tokens.length) break;
          readNumber();
          readNumber();
          const x = readNumber();
          const y = readNumber();
          if (Number.isNaN(x) || Number.isNaN(y)) break;
          current = isRelative ? { x: current.x + x, y: current.y + y } : { x, y };
          addNode(current.x, current.y);
        }
        break;
      case 'T':
        while (hasNumber()) {
          const x = readNumber();
          const y = readNumber();
          if (Number.isNaN(x) || Number.isNaN(y)) break;
          current = isRelative ? { x: current.x + x, y: current.y + y } : { x, y };
          addNode(current.x, current.y);
        }
        break;
      case 'A':
        while (hasNumber()) {
          if (i + 6 >= tokens.length) break;
          readNumber();
          readNumber();
          readNumber();
          readNumber();
          readNumber();
          const x = readNumber();
          const y = readNumber();
          if (Number.isNaN(x) || Number.isNaN(y)) break;
          current = isRelative ? { x: current.x + x, y: current.y + y } : { x, y };
          addNode(current.x, current.y);
        }
        break;
      default:
        break;
    }
  }

  return nodes;
}

type Matrix2D = {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

const IDENTITY_MATRIX: Matrix2D = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

function multiplyMatrix(left: Matrix2D, right: Matrix2D): Matrix2D {
  return {
    a: left.a * right.a + left.c * right.b,
    b: left.b * right.a + left.d * right.b,
    c: left.a * right.c + left.c * right.d,
    d: left.b * right.c + left.d * right.d,
    e: left.a * right.e + left.c * right.f + left.e,
    f: left.b * right.e + left.d * right.f + left.f,
  };
}

function parseTransformList(transformText: string): Matrix2D {
  let matrix = { ...IDENTITY_MATRIX };
  const regex = /(\w+)\(([^)]+)\)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(transformText)) !== null) {
    const type = match[1];
    const values = match[2]
      .trim()
      .split(/[\s,]+/)
      .map(value => parseFloat(value))
      .filter(value => !Number.isNaN(value));

    switch (type) {
      case 'matrix':
        if (values.length >= 6) {
          const [a, b, c, d, e, f] = values;
          matrix = multiplyMatrix(matrix, { a, b, c, d, e, f });
        }
        break;
      case 'translate': {
        const [tx, ty = 0] = values;
        matrix = multiplyMatrix(matrix, { a: 1, b: 0, c: 0, d: 1, e: tx, f: ty });
        break;
      }
      case 'scale': {
        const [sx, sy = sx] = values;
        matrix = multiplyMatrix(matrix, { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 });
        break;
      }
      case 'rotate': {
        const [angle, cx, cy] = values;
        const radians = (angle * Math.PI) / 180;
        const cos = Math.cos(radians);
        const sin = Math.sin(radians);
        const rotation: Matrix2D = { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
        if (cx !== undefined && cy !== undefined) {
          const translateTo = { a: 1, b: 0, c: 0, d: 1, e: cx, f: cy };
          const translateBack = { a: 1, b: 0, c: 0, d: 1, e: -cx, f: -cy };
          matrix = multiplyMatrix(matrix, translateTo);
          matrix = multiplyMatrix(matrix, rotation);
          matrix = multiplyMatrix(matrix, translateBack);
        } else {
          matrix = multiplyMatrix(matrix, rotation);
        }
        break;
      }
      default:
        break;
    }
  }

  return matrix;
}

function getAccumulatedTransform(element: Element, root: Element): Matrix2D {
  let matrix = { ...IDENTITY_MATRIX };
  let current: Element | null = element;

  while (current && current !== root) {
    const transform = current.getAttribute('transform');
    if (transform) {
      const localMatrix = parseTransformList(transform);
      matrix = multiplyMatrix(localMatrix, matrix);
    }
    current = current.parentElement;
  }

  return matrix;
}

function createSymbolElement(
  doc: Document,
  symbolType: 'circle' | 'square' | 'triangle' | 'hexagon',
  x: number,
  y: number,
  size: number,
  strokeWidth: number,
  strokeColor: string,
  fillColor: string,
  noFill: boolean
): SVGElement {
  const half = size / 2;
  let symbol: SVGElement;

  switch (symbolType) {
    case 'circle': {
      const circle = doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', x.toString());
      circle.setAttribute('cy', y.toString());
      circle.setAttribute('r', half.toString());
      symbol = circle;
      break;
    }
    case 'square': {
      const rect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x', (x - half).toString());
      rect.setAttribute('y', (y - half).toString());
      rect.setAttribute('width', size.toString());
      rect.setAttribute('height', size.toString());
      symbol = rect;
      break;
    }
    case 'triangle': {
      const tri = doc.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      const points = [
        `${x} ${y - half}`,
        `${x - half} ${y + half}`,
        `${x + half} ${y + half}`,
      ].join(' ');
      tri.setAttribute('points', points);
      symbol = tri;
      break;
    }
    case 'hexagon':
    default: {
      const hex = doc.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      const points = [];
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i;
        const px = x + half * Math.cos(angle);
        const py = y + half * Math.sin(angle);
        points.push(`${px} ${py}`);
      }
      hex.setAttribute('points', points.join(' '));
      symbol = hex;
      break;
    }
  }

  symbol.setAttribute('stroke', strokeColor);
  symbol.setAttribute('stroke-width', strokeWidth.toString());
  symbol.setAttribute('fill', noFill ? 'none' : fillColor);

  return symbol;
}

function getLayerFillColorForShape(
  process: ProcessNode,
  shapeIndex: number,
  shape: SVGGraphicsElement,
  svgElement: SVGSVGElement,
  palette: string[]
): { r: number; g: number; b: number } | null {
  const getPaletteColor = (index: number): string => {
    if (palette.length === 0) return '#000000';
    const clamped = Math.max(0, Math.min(palette.length - 1, index));
    return palette[clamped];
  };

  switch (process.type) {
    case 'fillSolid':
      const solidColor = process.params.usePalette
        ? getPaletteColor(process.params.paletteIndex)
        : process.params.color;
      return { r: parseInt(solidColor.slice(1, 3), 16) / 255,
               g: parseInt(solidColor.slice(3, 5), 16) / 255,
               b: parseInt(solidColor.slice(5, 7), 16) / 255 };

    case 'fillVariations':
      // For now, use a simple approach - could be enhanced to use the actual variation logic
      let seed = process.params.seed + shapeIndex;
      const rng = () => {
        let t = seed += 0x6D2B79F5;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };

      const availableColors: { r: number; g: number; b: number }[] = [];
      const toRgb = (hex: string | null): { r: number; g: number; b: number } | null => {
        if (!hex) return null;
        return {
          r: parseInt(hex.slice(1, 3), 16) / 255,
          g: parseInt(hex.slice(3, 5), 16) / 255,
          b: parseInt(hex.slice(5, 7), 16) / 255,
        };
      };

      if (process.params.usePalette) {
        const colors = [
          getPaletteColor(process.params.i1),
          getPaletteColor(process.params.i2),
          process.params.i3 !== null ? getPaletteColor(process.params.i3) : null,
          process.params.i4 !== null ? getPaletteColor(process.params.i4) : null,
        ];
        colors.forEach(color => {
          const rgb = toRgb(color);
          if (rgb) availableColors.push(rgb);
        });
      } else {
        const colors = [process.params.c1, process.params.c2, process.params.c3, process.params.c4];
        colors.forEach(color => {
          const rgb = toRgb(color);
          if (rgb) availableColors.push(rgb);
        });
      }

      if (availableColors.length > 0) {
        if (availableColors.length === 1) {
          return availableColors[0];
        }

        const t = rng() * (availableColors.length - 1);
        const idx = Math.floor(t);
        const frac = t - idx;
        const c1 = availableColors[idx];
        const c2 = availableColors[Math.min(idx + 1, availableColors.length - 1)];
        return {
          r: c1.r + (c2.r - c1.r) * frac,
          g: c1.g + (c2.g - c1.g) * frac,
          b: c1.b + (c2.b - c1.b) * frac,
        };
      }
      break;

    case 'fillFromImage':
      if (process.params.imageDataUrl) {
        // Sample the image at the shape's position
        const cachedImage = getCachedImage(process.params.imageDataUrl);
        if (cachedImage) {
          try {
            // Get SVG bounds for sampling
            const svgBounds = getSvgUserBounds(svgElement, [shape]);

            // Temporarily attach shape to DOM to get proper bbox
            const originalParent = shape.parentNode;
            const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            const bboxContainer = document.createElement('div');
            bboxContainer.style.cssText = 'position: absolute; left: -10000px; top: -10000px; width: 0; height: 0; overflow: hidden;';
            document.body.appendChild(bboxContainer);
            bboxContainer.appendChild(tempSvg);

            // Copy viewBox from original SVG
            const originalViewBox = svgElement.getAttribute('viewBox');
            if (originalViewBox) {
              tempSvg.setAttribute('viewBox', originalViewBox);
            }

            tempSvg.appendChild(shape);
            const bbox = shape.getBBox();
            const center = {
              x: bbox.x + bbox.width / 2,
              y: bbox.y + bbox.height / 2
            };

            // Restore original parent
            if (originalParent) {
              originalParent.appendChild(shape);
            } else {
              tempSvg.removeChild(shape);
            }

            // Clean up
            bboxContainer.removeChild(tempSvg);
            document.body.removeChild(bboxContainer);

            // Sample color from image
            const hexColor = sampleColorAtPoint(center, svgBounds, cachedImage);
            const color = parseHexColor(hexColor);
            if (color) {
              return {
                r: color.r / 255,
                g: color.g / 255,
                b: color.b / 255
              };
            }
          } catch (error) {
            console.error('Error sampling image for fillFromImage:', error);
            return { r: 0.5, g: 0.5, b: 0.5 }; // fallback to gray
          }
        }
      }
      break;

    // hatch and dots use patterns, not simple fills, so return null to skip blending
    case 'hatch':
    case 'dots':
      return null;

    default:
      return null;
  }

  return null;
}

function applyProcessToShapes(
  shapes: SVGGraphicsElement[],
  process: ProcessNode,
  svgElement: SVGSVGElement,
  allShapes: SVGGraphicsElement[],
  layerId: string,
  imagePool: File[],
  palette: string[],
  currentFillColors: { r: number; g: number; b: number }[],
  blendMode: BlendMode,
  mix: number,
  requestRender?: () => void
): boolean { // Returns true if processing was deferred (async)
  // Blend functions are imported at the top of the file
  if (process.type === 'fillFromImage') {
    const params = process.params as { imageDataUrl: string | null };
    releaseLayerImage(layerId, params.imageDataUrl);
  } else {
    releaseLayerImage(layerId, null);
  }
  if (process.type !== 'symbolOnNodes') {
    svgElement.querySelectorAll(`[data-symbol-layer="${layerId}"]`).forEach(node => node.remove());
  }

  // Handle gradient process specially
  if (process.type === 'gradient') {
    // For gradient layers, apply blending to endpoints and create SVG gradient
    for (let shapeIndex = 0; shapeIndex < allShapes.length; shapeIndex++) {
      const shape = allShapes[shapeIndex];
      if (!shapes.includes(shape)) continue; // Only process selected shapes

      const baseRGB = currentFillColors[shapeIndex];

      const resolvePaletteColor = (index: number): string => {
        if (palette.length === 0) return '#000000';
        const clamped = Math.max(0, Math.min(palette.length - 1, index));
        return palette[clamped];
      };

      const color1Hex = process.params.usePalette
        ? resolvePaletteColor(process.params.color1Index)
        : process.params.color1;
      const color2Hex = process.params.usePalette
        ? resolvePaletteColor(process.params.color2Index)
        : process.params.color2;

      // Get gradient colors and apply blending
      const color1RGB = {
        r: parseInt(color1Hex.slice(1, 3), 16) / 255,
        g: parseInt(color1Hex.slice(3, 5), 16) / 255,
        b: parseInt(color1Hex.slice(5, 7), 16) / 255
      };
      const color2RGB = {
        r: parseInt(color2Hex.slice(1, 3), 16) / 255,
        g: parseInt(color2Hex.slice(3, 5), 16) / 255,
        b: parseInt(color2Hex.slice(5, 7), 16) / 255
      };

      // Apply blend mode to both endpoints
      const blended1RGB = blend(blendMode, baseRGB, color1RGB);
      const blended2RGB = blend(blendMode, baseRGB, color2RGB);

      // Apply mix
      const final1RGB = lerpRGB(baseRGB, blended1RGB, mix);
      const final2RGB = lerpRGB(baseRGB, blended2RGB, mix);

      // Create SVG gradient
      const gradId = `grad-${layerId}-${shapeIndex}`;
      createGradient(svgElement, gradId, final1RGB, final2RGB, process.params.angleDeg, shape);

      // Set shape fill to gradient
      shape.setAttribute('fill', `url(#${gradId})`);

      // Update representative base color for subsequent layers (use color1)
      currentFillColors[shapeIndex] = final1RGB;
    }
  } else {
    // Handle solid fills as before
    // Get layer fill colors for each shape without applying them yet
    const layerFillColors: ({ r: number; g: number; b: number } | null)[] = new Array(allShapes.length).fill(null);

    for (let shapeIndex = 0; shapeIndex < allShapes.length; shapeIndex++) {
      const shape = allShapes[shapeIndex];
      if (!shapes.includes(shape)) continue; // Only process selected shapes

      const layerRGB = getLayerFillColorForShape(process, shapeIndex, allShapes[shapeIndex], svgElement, palette);
      if (layerRGB) {
        layerFillColors[shapeIndex] = layerRGB;
      }
    }

    // Apply blending to current fill colors
    const shouldTintOnly = process.type === 'fillSolid' || process.type === 'fillVariations' || process.type === 'fillFromImage'
      ? (process.params as { tint?: boolean }).tint === true
      : false;

    for (let shapeIndex = 0; shapeIndex < allShapes.length; shapeIndex++) {
      const layerRGB = layerFillColors[shapeIndex];
      if (!layerRGB) continue; // Skip if this layer doesn't produce a fill for this shape

      const baseRGB = currentFillColors[shapeIndex];

      // Apply blend mode
      const blendedRGB = blend(blendMode, baseRGB, layerRGB);

      // Apply mix
      const finalRGB = lerpRGB(baseRGB, blendedRGB, mix);

      // Update current fill color
      currentFillColors[shapeIndex] = finalRGB;

      const shape = allShapes[shapeIndex];

      if (shouldTintOnly) {
        let handledTint = false;

        // If the shape is using a gradient, tint its stops to preserve type.
        const fillAttr = shape.getAttribute('fill');
        const match = fillAttr ? fillAttr.match(/^url\(#([^)]+)\)$/) : null;
        if (match) {
          const gradient = svgElement.querySelector(`#${match[1]}`);
          const tag = gradient?.tagName?.toLowerCase();
          if (gradient && (tag === 'lineargradient' || tag === 'radialgradient')) {
            const stops = gradient.querySelectorAll('stop');
            stops.forEach(stop => {
              const stopColor = stop.getAttribute('stop-color');
              const parsed = stopColor ? parseHexColor(stopColor) : null;
              if (!parsed) return;
              const stopRGB = { r: parsed.r / 255, g: parsed.g / 255, b: parsed.b / 255 };
              const blendedStop = lerpRGB(stopRGB, blend(blendMode, stopRGB, layerRGB), mix);
              stop.setAttribute('stop-color', toHex(blendedStop));
            });
            handledTint = true;
          }
        }

        // If this shape has hatch/dots groups, tint their colors.
        const shapeId = shape.getAttribute('data-shape-id');
        if (shapeId) {
          const hatchGroups = svgElement.querySelectorAll(`g[data-hatch-shape="${shapeId}"]`);
          if (hatchGroups.length > 0) {
            handledTint = true;
          }
          hatchGroups.forEach(hatchGroup => {
            hatchGroup.querySelectorAll('[stroke]').forEach(node => {
              const stroke = node.getAttribute('stroke');
              const parsed = stroke ? parseHexColor(stroke) : null;
              if (!parsed) return;
              const strokeRGB = { r: parsed.r / 255, g: parsed.g / 255, b: parsed.b / 255 };
              const blendedStroke = lerpRGB(strokeRGB, blend(blendMode, strokeRGB, layerRGB), mix);
              node.setAttribute('stroke', toHex(blendedStroke));
            });
            hatchGroup.querySelectorAll('[fill]').forEach(node => {
              const fill = node.getAttribute('fill');
              if (!fill || fill === 'none') return;
              const parsed = parseHexColor(fill);
              if (!parsed) return;
              const fillRGB = { r: parsed.r / 255, g: parsed.g / 255, b: parsed.b / 255 };
              const blendedFill = lerpRGB(fillRGB, blend(blendMode, fillRGB, layerRGB), mix);
              node.setAttribute('fill', toHex(blendedFill));
            });
          });

          const dotsGroups = svgElement.querySelectorAll(`g[data-dots-shape="${shapeId}"]`);
          if (dotsGroups.length > 0) {
            handledTint = true;
          }
          dotsGroups.forEach(dotsGroup => {
            dotsGroup.querySelectorAll('[stroke]').forEach(node => {
              const stroke = node.getAttribute('stroke');
              const parsed = stroke ? parseHexColor(stroke) : null;
              if (!parsed) return;
              const strokeRGB = { r: parsed.r / 255, g: parsed.g / 255, b: parsed.b / 255 };
              const blendedStroke = lerpRGB(strokeRGB, blend(blendMode, strokeRGB, layerRGB), mix);
              node.setAttribute('stroke', toHex(blendedStroke));
            });
            dotsGroup.querySelectorAll('[fill]').forEach(node => {
              const fill = node.getAttribute('fill');
              if (!fill || fill === 'none') return;
              const parsed = parseHexColor(fill);
              if (!parsed) return;
              const fillRGB = { r: parsed.r / 255, g: parsed.g / 255, b: parsed.b / 255 };
              const blendedFill = lerpRGB(fillRGB, blend(blendMode, fillRGB, layerRGB), mix);
              node.setAttribute('fill', toHex(blendedFill));
            });
            const patternRect = dotsGroup.querySelector('rect[fill^="url("]');
            if (patternRect) {
              const fillRef = patternRect.getAttribute('fill') || '';
              const patternMatch = fillRef.match(/^url\(#([^)]+)\)$/);
              if (patternMatch) {
                const pattern = svgElement.querySelector(`#${patternMatch[1]}`);
                if (pattern) {
                  pattern.querySelectorAll('circle').forEach(circle => {
                    const fill = circle.getAttribute('fill');
                    const parsed = fill ? parseHexColor(fill) : null;
                    if (!parsed) return;
                    const fillRGB = { r: parsed.r / 255, g: parsed.g / 255, b: parsed.b / 255 };
                    const blendedFill = lerpRGB(fillRGB, blend(blendMode, fillRGB, layerRGB), mix);
                    circle.setAttribute('fill', toHex(blendedFill));
                  });
                }
              }
            }
          });
        }

        if (!handledTint) {
          // Fallback for solid fills: apply blended color directly.
          const hexColor = toHex(finalRGB);
          shape.setAttribute('fill', hexColor);
        }
        continue;
      }

      // Apply to the shape element
      const hexColor = toHex(finalRGB);
      shape.setAttribute('fill', hexColor);
    }
  }

  switch (process.type) {
    case 'none':
      // Do nothing
      break;

    case 'fillSolid':
      // Fill colors are now handled by blending logic above
      break;

    case 'stroke':
      // Set stroke attributes, don't remove fill
      shapes.forEach(shape => {
        const strokeColor = process.params.usePalette
          ? palette[Math.max(0, Math.min(palette.length - 1, process.params.paletteIndex))] || '#000000'
          : process.params.color;
        shape.setAttribute('stroke', strokeColor);
        shape.setAttribute('stroke-width', process.params.width.toString());
      });
      break;

    case 'fillFromImage': {
      const imageInfo = process.params.imageDataUrl
        ? `${process.params.imageDataUrl.startsWith('blob:') ? 'blob' : 'data'}:${process.params.imageDataUrl.length}`
        : 'none';
      console.log('Processing fillFromImage:', { imageInfo, imagePoolLength: imagePool.length, imagePoolIndex: process.params.imagePoolIndex });

      if (!process.params.imageDataUrl) {
        if (process.params.imageLoading) {
          return true;
        }

        if (process.params.imagePoolIndex === null || process.params.imagePoolIndex === undefined) {
          console.log('Skipping fillFromImage: no image selected for this layer');
          break;
        }

        const selectedFile = imagePool[process.params.imagePoolIndex];
        if (!selectedFile) {
          console.log('Skipping fillFromImage: selected image not found in pool');
          process.params.imagePoolIndex = null;
          break;
        }

        try {
          process.params.imageLoading = true;
          const loadToken = process.params.imageLoadToken;
          const loadIndex = process.params.imagePoolIndex;
          const objectUrl = URL.createObjectURL(selectedFile);
          if (process.params.imageLoadToken === loadToken && process.params.imagePoolIndex === loadIndex) {
            process.params.imageDataUrl = objectUrl;
            process.params.imageLoading = false;
            console.log('fillFromImage: image selected, requesting re-render');
            if (requestRender) {
              requestRender();
            }
            return true;
          } else {
            URL.revokeObjectURL(objectUrl);
          }
        } catch (error) {
          console.error('Error selecting image:', error);
          process.params.imageLoading = false;
        }
        break;
      }

      // Check if image is already decoded and cached
      const cachedImage = getCachedImage(process.params.imageDataUrl);
      if (cachedImage) {
        // Image is cached, process synchronously
        console.log('fillFromImage: image cached, processing synchronously');

        try {
          // Get SVG bounds
          const svgBounds = getSvgUserBounds(svgElement, allShapes);
          console.log('SVG bounds for sampling:', svgBounds);

          // Apply fill to each shape - need to get proper bboxes by attaching to DOM
          const bboxContainer = document.createElement('div');
          bboxContainer.style.cssText = `
            position: absolute;
            left: -10000px;
            top: -10000px;
            width: 0;
            height: 0;
            overflow: hidden;
          `;
          document.body.appendChild(bboxContainer);

          const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          const originalViewBox = svgElement.getAttribute('viewBox');
          if (originalViewBox) {
            tempSvg.setAttribute('viewBox', originalViewBox);
          }
          bboxContainer.appendChild(tempSvg);

          // Fill colors are now handled by blending logic above
          // Clean up
          bboxContainer.removeChild(tempSvg);
          document.body.removeChild(bboxContainer);

          console.log('fillFromImage: completed synchronous processing');
        } catch (error) {
          console.warn('Failed to process image for fillFromImage:', error);
        }
      } else {
        // Image is not cached, start decode and defer processing
        console.log('fillFromImage: image not cached, deferring processing');
        const decodePromise = decodeImage(process.params.imageDataUrl);

        if (requestRender) {
          decodePromise.then(() => {
            console.log('fillFromImage: deferred image now ready, requesting re-render');
            requestRender();
          }).catch(error => {
            console.warn('Failed to decode deferred image for fillFromImage:', error);
          });
        }

        // Return true to indicate processing was deferred
        return true;
      }
      break;
    }

    case 'fillVariations':
      // Collect defined colors
      const definedColors: import('./color').ColorRGB[] = [];
      const colorKeys = ['c1', 'c2', 'c3', 'c4'] as const;
      for (const key of colorKeys) {
        const colorStr = (process.params as any)[key] as string | null;
        if (colorStr && typeof colorStr === 'string') {
          const parsed = parseHexColor(colorStr);
          if (parsed) {
            definedColors.push(parsed);
          }
        }
      }

      // Need at least 2 colors
      if (definedColors.length < 2) {
        console.log('fillVariations: need at least 2 defined colors, got', definedColors.length);
        break;
      }

      const params = process.params as { seed: number; c1: string; c2: string; c3: string | null; c4: string | null };
      console.log('fillVariations: applying with', definedColors.length, 'colors, seed:', params.seed);

      // Fill colors are now handled by blending logic above
      break;
      break;

    case 'symbolOnNodes': {
      svgElement.querySelectorAll(`[data-symbol-layer="${layerId}"]`).forEach(node => node.remove());
      let symbolsGroup = svgElement.querySelector(`g[data-symbol-layer="${layerId}"]`) as SVGGElement | null;
      if (!symbolsGroup) {
        symbolsGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        symbolsGroup.setAttribute('data-symbol-layer', layerId);
        svgElement.appendChild(symbolsGroup);
      } else {
        symbolsGroup.innerHTML = '';
      }
      const strokeColor = process.params.usePalette
        ? palette[Math.max(0, Math.min(palette.length - 1, process.params.strokePaletteIndex))] || '#000000'
        : process.params.strokeColor;
      const fillColor = process.params.usePalette
        ? palette[Math.max(0, Math.min(palette.length - 1, process.params.fillPaletteIndex))] || '#ffffff'
        : process.params.fillColor;
      const scale = Math.max(0.1, process.params.scale);
      const size = 6 * scale;

      shapes.forEach(shape => {
        if (shape.tagName.toLowerCase() !== 'path') return;
        const d = shape.getAttribute('d');
        if (!d) return;
        const nodes = parsePathNodes(d);
        if (nodes.length === 0) return;
        const transformMatrix = getAccumulatedTransform(shape, svgElement);
        nodes.forEach(node => {
          let x = node.x;
          let y = node.y;
          if (transformMatrix) {
            x = transformMatrix.a * node.x + transformMatrix.c * node.y + transformMatrix.e;
            y = transformMatrix.b * node.x + transformMatrix.d * node.y + transformMatrix.f;
          }
          const symbol = createSymbolElement(
            document,
            process.params.symbolType,
            x,
            y,
            size,
            process.params.strokeWidth,
            strokeColor,
            fillColor,
            process.params.noFill
          );
          symbolsGroup.appendChild(symbol);
        });
      });
      break;
    }

    case 'hatch':
      console.log('Applying hatch to', shapes.length, 'shapes');

      // Create a temporary container for bbox calculations
      const hatchBboxContainer = document.createElement('div');
      hatchBboxContainer.style.cssText = `
        position: absolute;
        left: -10000px;
        top: -10000px;
        width: 0;
        height: 0;
        overflow: hidden;
      `;
      document.body.appendChild(hatchBboxContainer);

      const tempHatchSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const originalHatchViewBox = svgElement.getAttribute('viewBox');
      if (originalHatchViewBox) {
        tempHatchSvg.setAttribute('viewBox', originalHatchViewBox);
      }
      hatchBboxContainer.appendChild(tempHatchSvg);

      shapes.forEach((shape, index) => {
        // Get shape bbox by temporarily attaching to DOM
        const originalParent = shape.parentNode;
        tempHatchSvg.appendChild(shape);

        const bbox = shape.getBBox();

        // Skip shapes with invalid bboxes
        if (bbox.width <= 0 || bbox.height <= 0) {
          if (originalParent) {
            originalParent.appendChild(shape);
          } else {
            tempHatchSvg.removeChild(shape);
          }
          return;
        }

        // No longer need expanded hatch box - using actual bounding box

        // Restore original parent
        if (originalParent) {
          originalParent.appendChild(shape);
        } else {
          tempHatchSvg.removeChild(shape);
        }

        // Create unique clip path ID
        const clipId = `hatch-clip-${layerId}-${index}`;

        // Create clip path for this shape
        createClipPathForShape(svgElement, shape, clipId);

        const shapeIndex = allShapes.indexOf(shape);
        const baseRGB = currentFillColors[shapeIndex] || { r: 1, g: 1, b: 1 };
        const rawStroke = process.params.usePalette
          ? palette[Math.max(0, Math.min(palette.length - 1, process.params.strokePaletteIndex))] || '#000000'
          : process.params.strokeColor;
        const rawFill = process.params.usePalette
          ? palette[Math.max(0, Math.min(palette.length - 1, process.params.fillPaletteIndex))] || '#ffffff'
          : process.params.fillColor;
        const strokeParsed = parseHexColor(rawStroke) || { r: 0, g: 0, b: 0 };
        const fillParsed = parseHexColor(rawFill) || { r: 255, g: 255, b: 255 };
        const strokeRGB = {
          r: strokeParsed.r / 255,
          g: strokeParsed.g / 255,
          b: strokeParsed.b / 255,
        };
        const fillRGB = {
          r: fillParsed.r / 255,
          g: fillParsed.g / 255,
          b: fillParsed.b / 255,
        };
        const blendedStroke = toHex(lerpRGB(baseRGB, blend(blendMode, baseRGB, strokeRGB), mix));
        const blendedFill = toHex(lerpRGB(baseRGB, blend(blendMode, baseRGB, fillRGB), mix));
        const hatchParams = {
          ...process.params,
          strokeColor: blendedStroke,
          fillColor: blendedFill,
        };

        // Create hatch group positioned at the bounding box coordinates
        // Since both shape and hatch group inherit the same ancestor transforms,
        const hatchGroup = createHatchGroup(document, hatchParams as any, clipId, bbox);
        const shapeId = shape.getAttribute('data-shape-id');
        if (shapeId) {
          hatchGroup.setAttribute('data-hatch-shape', shapeId);
        }

        // Insert the hatch group immediately after the shape
        const parent = shape.parentNode;
        if (parent) {
          parent.insertBefore(hatchGroup, shape.nextSibling);
        }
      });

      // Clean up temporary container
      hatchBboxContainer.removeChild(tempHatchSvg);
      document.body.removeChild(hatchBboxContainer);

      console.log('Hatch processing complete');
      break;

    case 'dots':
      console.log('Applying dots to', shapes.length, 'shapes');

      // Create a temporary container for bbox calculations
      const dotsBboxContainer = document.createElement('div');
      dotsBboxContainer.style.cssText = `
        position: absolute;
        left: -10000px;
        top: -10000px;
        width: 0;
        height: 0;
        overflow: hidden;
      `;
      document.body.appendChild(dotsBboxContainer);

      const tempDotsSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const originalDotsViewBox = svgElement.getAttribute('viewBox');
      if (originalDotsViewBox) {
        tempDotsSvg.setAttribute('viewBox', originalDotsViewBox);
      }
      dotsBboxContainer.appendChild(tempDotsSvg);

      shapes.forEach((shape, index) => {
        // Get shape bbox by temporarily attaching to DOM
        const originalParent = shape.parentNode;
        tempDotsSvg.appendChild(shape);

        const bbox = shape.getBBox();

        // Skip shapes with invalid bboxes
        if (bbox.width <= 0 || bbox.height <= 0) {
          if (originalParent) {
            originalParent.appendChild(shape);
          } else {
            tempDotsSvg.removeChild(shape);
          }
          return;
        }

        // Restore original parent
        if (originalParent) {
          originalParent.appendChild(shape);
        } else {
          tempDotsSvg.removeChild(shape);
        }

        // Create unique clip path ID
        const clipId = `dots-clip-${layerId}-${index}`;

        // Create clip path for this shape
        createClipPathForShape(svgElement, shape, clipId);

        const shapeIndex = allShapes.indexOf(shape);
        const baseRGB = currentFillColors[shapeIndex] || { r: 1, g: 1, b: 1 };
        const rawDot = process.params.usePalette
          ? palette[Math.max(0, Math.min(palette.length - 1, process.params.dotPaletteIndex))] || '#000000'
          : process.params.dotColor;
        const rawFill = process.params.usePalette
          ? palette[Math.max(0, Math.min(palette.length - 1, process.params.fillPaletteIndex))] || '#ffffff'
          : process.params.fillColor;
        const dotParsed = parseHexColor(rawDot) || { r: 0, g: 0, b: 0 };
        const fillParsed = parseHexColor(rawFill) || { r: 255, g: 255, b: 255 };
        const dotRGB = {
          r: dotParsed.r / 255,
          g: dotParsed.g / 255,
          b: dotParsed.b / 255,
        };
        const fillRGB = {
          r: fillParsed.r / 255,
          g: fillParsed.g / 255,
          b: fillParsed.b / 255,
        };
        const blendedDot = toHex(lerpRGB(baseRGB, blend(blendMode, baseRGB, dotRGB), mix));
        const blendedFill = toHex(lerpRGB(baseRGB, blend(blendMode, baseRGB, fillRGB), mix));
        const dotsParams = {
          ...process.params,
          dotColor: blendedDot,
          fillColor: blendedFill,
        };

        // Create dots group positioned at the bounding box coordinates
        // Since both shape and dots group inherit the same ancestor transforms,
        const dotsGroup = createDotsGroup(svgElement, document, dotsParams as any, clipId, bbox);
        const shapeId = shape.getAttribute('data-shape-id');
        if (shapeId) {
          dotsGroup.setAttribute('data-dots-shape', shapeId);
        }

        // Insert the dots group immediately after the shape
        const parent = shape.parentNode;
        if (parent) {
          parent.insertBefore(dotsGroup, shape.nextSibling);
        }
      });

      // Clean up temporary container
      dotsBboxContainer.removeChild(tempDotsSvg);
      document.body.removeChild(dotsBboxContainer);

      console.log('Dots processing complete');
      break;

    default:
      // Other processes not implemented
      break;
  }

  return false; // Processing was not deferred
}
