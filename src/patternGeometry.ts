// Helper functions for generating pattern geometry (hatch, dots, grids, etc.)
// Uses explicit SVG geometry with clipping masks per shape for compatibility with Affinity/VectorStyler

export interface HatchBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HatchParams {
  spacing: number;
  lineWidth: number;
  angleDeg: number;
  strokeColor: string;
  fillColor: string;
  noFill: boolean;
}

/**
 * Compute an expanded bounding box for hatch patterns.
 * The expansion ensures full coverage at any rotation angle.
 */
export function computeExpandedHatchBox(bbox: DOMRect): HatchBox {
  const diag = Math.sqrt(bbox.width * bbox.width + bbox.height * bbox.height);
  const expand = diag;

  return {
    x: bbox.x - expand,
    y: bbox.y - expand,
    width: bbox.width + 2 * expand,
    height: bbox.height + 2 * expand,
  };
}

/**
 * Create a unique clip path for a shape.
 * Inserts the clipPath into the SVG's defs element (creating it if needed).
 * 
 * With clipPathUnits="userSpaceOnUse", the clipPath coordinates are interpreted
 * in the user space at the reference point (the element with clip-path attribute).
 * This means ancestor transforms are automatically accounted for - we should NOT
 * apply them to the clipPath, as that would cause double-transformation.
 */
export function createClipPathForShape(
  svgEl: SVGSVGElement,
  shapeEl: SVGGraphicsElement,
  clipId: string
): SVGClipPathElement {
  // Ensure defs element exists
  let defsEl = svgEl.querySelector('defs') as SVGDefsElement;
  if (!defsEl) {
    defsEl = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svgEl.insertBefore(defsEl, svgEl.firstChild);
  }

  // Create clipPath element
  const clipPathEl = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath');
  clipPathEl.id = clipId;
  clipPathEl.setAttribute('clipPathUnits', 'userSpaceOnUse');

  // DO NOT apply ANY transforms to clipPath!
  // userSpaceOnUse means clipPath coords are in the user space at the reference,
  // which already includes all ancestor transforms. Applying transforms to clipPath
  // causes double-transformation and misalignment.

  // Clone the shape and remove attributes that shouldn't be in clip path
  const shapeClone = shapeEl.cloneNode(true) as SVGGraphicsElement;
  shapeClone.removeAttribute('id');
  shapeClone.removeAttribute('fill');
  shapeClone.removeAttribute('stroke');
  shapeClone.removeAttribute('stroke-width');

  // Add the cloned shape to the clip path
  clipPathEl.appendChild(shapeClone);
  defsEl.appendChild(clipPathEl);

  return clipPathEl;
}

/**
 * Create a hatch pattern group with background fill and parallel lines.
 * The group will be clipped using the provided clipId.
 */
export function createHatchGroup(
  doc: Document,
  params: HatchParams,
  clipId: string,
  shapeBbox: DOMRect
): SVGGElement {
  // Outer group: clipped to the shape
  const outerGroup = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
  outerGroup.setAttribute('clip-path', `url(#${clipId})`);

  // Compute coverage box in user space
  const coverage = computeExpandedHatchBox(shapeBbox);

  // Inner group: contains the rotation transform, rotates around user-space bbox center
  const innerGroup = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
  const cx = shapeBbox.x + shapeBbox.width / 2;
  const cy = shapeBbox.y + shapeBbox.height / 2;
  innerGroup.setAttribute('transform', `rotate(${params.angleDeg}, ${cx}, ${cy})`);
  outerGroup.appendChild(innerGroup);

  // Add background fill if enabled - using coverage box in user space
  if (!params.noFill) {
    const backgroundRect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
    backgroundRect.setAttribute('x', coverage.x.toString());
    backgroundRect.setAttribute('y', coverage.y.toString());
    backgroundRect.setAttribute('width', coverage.width.toString());
    backgroundRect.setAttribute('height', coverage.height.toString());
    backgroundRect.setAttribute('fill', params.fillColor);
    innerGroup.appendChild(backgroundRect);
  }

  // Clamp parameters for safety
  const safeSpacing = Math.max(0.5, params.spacing);
  const safeLineWidth = Math.max(0.1, params.lineWidth);

  // Generate parallel hatch lines covering coverage box in user space
  for (let y = coverage.y; y <= coverage.y + coverage.height; y += safeSpacing) {
    const line = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', coverage.x.toString());
    line.setAttribute('y1', y.toString());
    line.setAttribute('x2', (coverage.x + coverage.width).toString());
    line.setAttribute('y2', y.toString());
    line.setAttribute('stroke', params.strokeColor);
    line.setAttribute('stroke-width', safeLineWidth.toString());
    line.setAttribute('stroke-linecap', 'butt');
    innerGroup.appendChild(line);
  }

  return outerGroup;
}