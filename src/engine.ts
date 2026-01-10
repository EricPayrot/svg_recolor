// SVG processing engine for Phase 4

import type { DocumentState, ProcessNode } from './state.ts';
import { applySelectionNodes } from './selection';

const SHAPE_ELEMENTS = ['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line'];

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

export function applyLayersToSvg(strippedSvgText: string, state: DocumentState): {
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
      const selectionMask = applySelectionNodes(allShapes, shapeIds, previousTouchedMask, layer.selections);
      selectedCount = selectionMask.filter(Boolean).length;

      // Get the selected shapes based on the mask
      const selectedShapes = allShapes.filter((_, index) => selectionMask[index]);

      // Apply the process only to selected shapes
      applyProcessToShapes(selectedShapes, layer.process);

      // Update touched mask: shapes that were selected AND had a process other than "none"
      const layerTouchedMask = selectionMask.map((selected: boolean, _index: number) =>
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

function applyProcessToShapes(shapes: SVGGraphicsElement[], process: ProcessNode): void {
  switch (process.type) {
    case 'none':
      // Do nothing
      break;

    case 'fillSolid':
      // Set fill attribute, don't remove stroke
      shapes.forEach(shape => {
        shape.setAttribute('fill', process.params.color);
      });
      break;

    case 'stroke':
      // Set stroke attributes, don't remove fill
      shapes.forEach(shape => {
        shape.setAttribute('stroke', process.params.color);
        shape.setAttribute('stroke-width', process.params.width.toString());
      });
      break;

    default:
      // Other processes not implemented in Phase 3
      break;
  }
}