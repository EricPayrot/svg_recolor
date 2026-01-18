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

export interface DotsParams {
  spacing: number;
  dotSize: number;
  angleDeg: number;
  dotColor: string;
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

/**
 * Ensure defs element exists in SVG and return it.
 */
function ensureDefs(svgEl: SVGSVGElement): SVGDefsElement {
  let defsEl = svgEl.querySelector('defs') as SVGDefsElement;
  if (!defsEl) {
    defsEl = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    svgEl.insertBefore(defsEl, svgEl.firstChild);
  }
  return defsEl;
}

/**
 * Simple hash function for generating stable pattern IDs.
 */
function simpleHash(str: string): string {
  let hash = 2166136261; // FNV-1a offset basis
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Get or create a dots pattern in the SVG defs.
 * Returns the pattern ID for use in fill="url(#patternId)".
 */
function getOrCreateDotsPattern(svgEl: SVGSVGElement, params: DotsParams): string {
  const safeSpacing = Math.max(0.5, params.spacing);
  const safeRadius = Math.max(0.05, params.dotSize / 2);

  // Create a stable key for this pattern configuration
  const key = `dots_s${safeSpacing}_r${safeRadius}_c${params.dotColor}`;
  const patternId = `p_${simpleHash(key)}`;

  const defsEl = ensureDefs(svgEl);

  // Check if pattern already exists
  if (defsEl.querySelector(`#${patternId}`)) {
    return patternId;
  }

  // Create new pattern
  const patternEl = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
  patternEl.id = patternId;
  patternEl.setAttribute('patternUnits', 'userSpaceOnUse');
  patternEl.setAttribute('x', '0');
  patternEl.setAttribute('y', '0');
  patternEl.setAttribute('width', safeSpacing.toString());
  patternEl.setAttribute('height', safeSpacing.toString());

  // Add a single circle at the center of each tile
  const circleEl = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  circleEl.setAttribute('cx', (safeSpacing / 2).toString());
  circleEl.setAttribute('cy', (safeSpacing / 2).toString());
  circleEl.setAttribute('r', safeRadius.toString());
  circleEl.setAttribute('fill', params.dotColor);

  patternEl.appendChild(circleEl);
  defsEl.appendChild(patternEl);

  return patternId;
}

/**
 * Create a dots pattern group with background fill and tiled pattern.
 * Uses a single outer group with clip-path; rotation applied directly to rect elements.
 */
export function createDotsGroup(
  svgEl: SVGSVGElement,
  doc: Document,
  params: DotsParams,
  clipId: string,
  shapeBbox: DOMRect
): SVGGElement {
  // Outer group: clipped to the shape
  const outerGroup = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
  outerGroup.setAttribute('clip-path', `url(#${clipId})`);

  // Compute coverage box in user space
  const coverage = computeExpandedHatchBox(shapeBbox);

  // Compute rotation transform for user-space bbox center
  const cx = shapeBbox.x + shapeBbox.width / 2;
  const cy = shapeBbox.y + shapeBbox.height / 2;
  const rotateTransform = `rotate(${params.angleDeg}, ${cx}, ${cy})`;

  // Add background fill if enabled - using coverage box in user space
  if (!params.noFill) {
    const backgroundRect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
    backgroundRect.setAttribute('x', coverage.x.toString());
    backgroundRect.setAttribute('y', coverage.y.toString());
    backgroundRect.setAttribute('width', coverage.width.toString());
    backgroundRect.setAttribute('height', coverage.height.toString());
    backgroundRect.setAttribute('fill', params.fillColor);
    backgroundRect.setAttribute('transform', rotateTransform);
    outerGroup.appendChild(backgroundRect);
  }

  // Get or create the dots pattern
  const patternId = getOrCreateDotsPattern(svgEl, params);

  // Create a single rect filled with the pattern
  const dotsRect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
  dotsRect.setAttribute('x', coverage.x.toString());
  dotsRect.setAttribute('y', coverage.y.toString());
  dotsRect.setAttribute('width', coverage.width.toString());
  dotsRect.setAttribute('height', coverage.height.toString());
  dotsRect.setAttribute('fill', `url(#${patternId})`);
  dotsRect.setAttribute('transform', rotateTransform);
  outerGroup.appendChild(dotsRect);

  return outerGroup;
}