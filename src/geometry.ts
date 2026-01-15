// Geometry utilities for Phase 5: Box selection requires shape center calculations

// Hidden container for bbox computation (shapes must be in DOM for getBBox to work)
let bboxContainer: HTMLElement | null = null;

function getBboxContainer(): HTMLElement {
  if (!bboxContainer) {
    bboxContainer = document.createElement('div');
    bboxContainer.style.cssText = `
      position: absolute;
      left: -10000px;
      top: -10000px;
      width: 0;
      height: 0;
      overflow: hidden;
      pointer-events: none;
    `;
    document.body.appendChild(bboxContainer);
  }
  return bboxContainer;
}

export function getShapeCenter(shape: SVGGraphicsElement): { x: number; y: number } {
  // Temporarily attach shape to DOM for bbox computation
  const container = getBboxContainer();
  const originalParent = shape.parentNode;

  // Create a temporary SVG with the same viewBox as the original
  const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const originalSvg = shape.ownerSVGElement;
  if (originalSvg) {
    const viewBox = originalSvg.getAttribute('viewBox');
    if (viewBox) {
      tempSvg.setAttribute('viewBox', viewBox);
    }
  }

  container.appendChild(tempSvg);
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

  container.removeChild(tempSvg);

  return center;
}

export function computeShapeCenters(shapes: SVGGraphicsElement[]): { x: number; y: number }[] {
  return shapes.map(getShapeCenter);
}