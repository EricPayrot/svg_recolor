// Selection engine for Phase 5: implements deterministic shape selection logic including box selection

import type { SelectionNode } from './state';
import { computeShapeCenters } from './geometry';

// Apply selection nodes to create a selection mask
// Returns a boolean array where true means the shape at that index is selected
export function applySelectionNodes(
  shapes: SVGGraphicsElement[],
  shapeIds: string[],
  previousTouchedMask: boolean[],
  selectionNodes: SelectionNode[]
): boolean[] {
  // Pre-compute shape centers for box selection (Phase 5)
  const shapeCenters = computeShapeCenters(shapes);

  // Start with all shapes selected (default selection)
  const mask = new Array(shapes.length).fill(true);

  // Apply each enabled selection node in order (AND combination)
  for (const selection of selectionNodes) {
    if (!selection.enabled) continue;

    const nodeMask = getSelectionMaskForNode(shapes, shapeIds, previousTouchedMask, selection, shapeCenters);

    // AND with current mask
    for (let i = 0; i < mask.length; i++) {
      mask[i] = mask[i] && nodeMask[i];
    }
  }

  return mask;
}

// Get selection mask for a single selection node
function getSelectionMaskForNode(
  shapes: SVGGraphicsElement[],
  _shapeIds: string[],
  previousTouchedMask: boolean[],
  selection: SelectionNode,
  shapeCenters: { x: number; y: number }[]
): boolean[] {
  const mask = new Array(shapes.length).fill(false);

  switch (selection.type) {
    case 'random':
      // Select approximately percent% of shapes deterministically
      // Use a simple seeded random approach based on shape index
      for (let i = 0; i < shapes.length; i++) {
        // Use Math.sin with a combination of seed and index for deterministic pseudo-random
        // This creates a good distribution and different seeds produce different results
        const combined = selection.params.seed * 1000 + i;
        const randomValue = (Math.sin(combined) + 1) / 2; // Normalize sin(-1..1) to (0..1)
        mask[i] = randomValue < (selection.params.percent / 100);
      }
      break;

    case 'preservePrevious':
      // Select shapes that were NOT touched by previous layers
      for (let i = 0; i < shapes.length; i++) {
        mask[i] = !previousTouchedMask[i];
      }
      break;

    case 'box':
      // Phase 5: Box selection - select shapes whose centers fall within the rectangle
      if (selection.params.rect) {
        const rect = selection.params.rect;

        // Get viewBox height to flip Y coordinates
        // The SVG content uses Y-up (mathematical) coordinates, but screen uses Y-down
        // So we need to flip the rectangle's Y to match the content coordinate system
        let viewBoxHeight = 4000; // Default fallback
        if (shapes.length > 0 && shapes[0].ownerSVGElement) {
          const svgEl = shapes[0].ownerSVGElement;
          const viewBox = svgEl.viewBox.baseVal;
          if (viewBox.height > 0) {
            viewBoxHeight = viewBox.height;
          } else {
            // Try parsing viewBox attribute
            const viewBoxAttr = svgEl.getAttribute('viewBox');
            if (viewBoxAttr) {
              const parts = viewBoxAttr.split(/\s+/);
              if (parts.length === 4) {
                viewBoxHeight = parseFloat(parts[3]);
              }
            }
          }
        }

        // Flip the rectangle's Y coordinates to match content coordinate system
        // Original: rect.y is top, rect.y + rect.h is bottom (in screen coords)
        // Flipped: viewBoxHeight - rect.y - rect.h is top, viewBoxHeight - rect.y is bottom (in content coords)
        const flippedRectTop = viewBoxHeight - rect.y - rect.h;
        const flippedRectBottom = viewBoxHeight - rect.y;

        console.log('Box selection: checking', shapes.length, 'shapes against rect:', rect);
        console.log('ViewBox height:', viewBoxHeight);
        console.log('Original rect Y bounds: top=', rect.y.toFixed(2), 'bottom=', (rect.y + rect.h).toFixed(2));
        console.log('Flipped rect Y bounds: top=', flippedRectTop.toFixed(2), 'bottom=', flippedRectBottom.toFixed(2));
        console.log('First 10 shape centers:', shapeCenters.slice(0, 10).map((c, i) => `Shape ${i}: (${c.x.toFixed(2)}, ${c.y.toFixed(2)})`));

        let selectedCount = 0;
        for (let i = 0; i < shapes.length; i++) {
          const center = shapeCenters[i];
          // Use flipped Y coordinates for comparison
          const isInside = center.x >= rect.x &&
                          center.x <= rect.x + rect.w &&
                          center.y >= flippedRectTop &&
                          center.y <= flippedRectBottom;

          mask[i] = isInside;

          if (isInside) {
            selectedCount++;
            if (selectedCount <= 20) {
              console.log(`Shape ${i} selected: center (${center.x.toFixed(2)}, ${center.y.toFixed(2)}) is inside flipped rect`);
            }
          }
        }
        console.log(`Box selection result: ${selectedCount} shapes selected out of ${shapes.length}`);
      } else {
        console.log('Box selection: no rectangle defined, selecting nothing');
      }
      // If rect is null, select nothing (all false)
      break;

    case 'polygon':
      // TODO: Phase 5 - polygon selection logic
      // For now, return all false (no selection)
      break;

    default:
      // Unknown selection type - select nothing
      break;
  }

  return mask;
}