// SVG import, parsing, stripping, and processing utilities

const SHAPE_ELEMENTS = ['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline', 'line'];

const ATTRIBUTES_TO_REMOVE = [
  'fill',
  'stroke',
  'stroke-width',
  'style',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
];

export interface SvgStats {
  layersCount: number;
  shapesCount: number;
}

export function processSvgImport(svgText: string): { strippedSvg: string; stats: SvgStats } {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');

    // Check for parser errors
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
      throw new Error('Invalid SVG format');
    }

    const svgElement = doc.documentElement;
    if (svgElement.tagName.toLowerCase() !== 'svg') {
      throw new Error('Root element is not SVG');
    }

    // Ensure preserveAspectRatio is set for proper scaling
    if (!svgElement.hasAttribute('preserveAspectRatio')) {
      svgElement.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    }

    // Find and process all shape elements
    let shapeIndex = 0;
    const shapeElements = doc.querySelectorAll(SHAPE_ELEMENTS.join(','));

    shapeElements.forEach((element) => {
      // Remove styling attributes
      ATTRIBUTES_TO_REMOVE.forEach(attr => {
        element.removeAttribute(attr);
      });

      // Set default styling: black stroke, no fill
      element.setAttribute('stroke', 'black');
      element.setAttribute('fill', 'none');

      // Assign stable ID if not present
      if (!element.hasAttribute('data-shape-id')) {
        element.setAttribute('data-shape-id', `s${shapeIndex++}`);
      }
    });

    // Serialize back to string
    const serializer = new XMLSerializer();
    const strippedSvg = serializer.serializeToString(doc);

    const stats: SvgStats = {
      layersCount: 1, // Phase 1: always 1 layer
      shapesCount: shapeElements.length,
    };

    return { strippedSvg, stats };
  } catch (error) {
    throw new Error(`SVG processing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}