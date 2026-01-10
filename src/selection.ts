// Selection engine for Phase 4: implements deterministic shape selection logic

import type { SelectionNode } from './state';

// Apply selection nodes to create a selection mask
// Returns a boolean array where true means the shape at that index is selected
export function applySelectionNodes(
  shapes: SVGGraphicsElement[],
  shapeIds: string[],
  previousTouchedMask: boolean[],
  selectionNodes: SelectionNode[]
): boolean[] {
  // Start with all shapes selected (default selection)
  const mask = new Array(shapes.length).fill(true);

  // Apply each enabled selection node in order (AND combination)
  for (const selection of selectionNodes) {
    if (!selection.enabled) continue;

    const nodeMask = getSelectionMaskForNode(shapes, shapeIds, previousTouchedMask, selection);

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
  selection: SelectionNode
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
      // TODO: Phase 5 - box selection logic
      // For now, return all false (no selection)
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