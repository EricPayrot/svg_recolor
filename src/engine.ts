// SVG processing engine for Phase 4

import type { DocumentState, ProcessNode } from './state.ts';
import { applySelectionNodes } from './selection';
import { decodeImage, getSvgUserBounds, sampleColorAtPoint, getCachedImage } from './imageSampling';
import { parseHexColor, sampleGradientAt, hashToUnitFloat } from './color';
import { createClipPathForShape, createHatchGroup, createDotsGroup } from './patternGeometry';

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
      console.log(`Layer ${layer.id} (${layer.process.type}): selected ${selectedShapes.length} shapes for processing`);
      const processingDeferred = applyProcessToShapes(selectedShapes, layer.process, svgElement, allShapes, layer.id, state.globals.randomization.imagePool, requestRender);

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
  console.log('Processed SVG text length:', processedSvgText.length);
  console.log('Processed SVG contains fill=', processedSvgText.includes('fill='));

  // Check a sample of the SVG text
  const fillMatches = processedSvgText.match(/fill="[^"]*"/g);
  console.log('Fill attributes in SVG text:', fillMatches?.slice(0, 5));

  return {
    svgText: processedSvgText,
    stats: {
      shapeCount: allShapes.length,
      layerStats,
    },
  };
}

function applyProcessToShapes(
  shapes: SVGGraphicsElement[],
  process: ProcessNode,
  svgElement: SVGSVGElement,
  allShapes: SVGGraphicsElement[],
  layerId: string,
  imagePool: File[],
  requestRender?: () => void
): boolean { // Returns true if processing was deferred (async)
  switch (process.type) {
    case 'none':
      // Do nothing
      break;

    case 'fillSolid':
      // Set fill attribute, don't remove stroke
      console.log('fillSolid processing', shapes.length, 'shapes with color', process.params.color);
      shapes.forEach((shape, i) => {
        shape.setAttribute('fill', process.params.color);
        if (i < 3) console.log(`fillSolid shape ${i} set to`, process.params.color);
      });
      break;

    case 'stroke':
      // Set stroke attributes, don't remove fill
      shapes.forEach(shape => {
        shape.setAttribute('stroke', process.params.color);
        shape.setAttribute('stroke-width', process.params.width.toString());
      });
      break;

    case 'fillFromImage':
      console.log('Processing fillFromImage:', process.params, 'imagePool length:', imagePool.length);

      if (!process.params.imageDataUrl) {
        // Check if we have images available to randomly select from
        if (imagePool.length > 0) {
          // Randomly select an image and load it
          const selectedIndex = Math.floor(Math.random() * imagePool.length);
          const selectedFile = imagePool[selectedIndex];

          try {
            console.log('fillFromImage: starting async image loading');

            // Load the image asynchronously
            const reader = new FileReader();
            reader.onload = (e) => {
              const dataUrl = e.target?.result as string;
              if (dataUrl) {
                process.params.imageDataUrl = dataUrl;
                console.log('fillFromImage: image loaded successfully, requesting re-render');
                // Request re-processing with the loaded image
                if (requestRender) {
                  requestRender();
                }
              }
            };
            reader.onerror = () => {
              console.error('Failed to load randomly selected image');
              process.params.imageDataUrl = null;
              if (requestRender) {
                requestRender();
              }
            };
            reader.readAsDataURL(selectedFile);

            // Return true to indicate processing is deferred
            return true;
          } catch (error) {
            console.error('Error setting up image loading:', error);
          }
        } else {
          console.log('Skipping fillFromImage: no images available in pool');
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

          shapes.forEach((shape, index) => {
            if (index < 3) console.log(`fillFromImage processing shape ${index}, original fill:`, shape.getAttribute('fill'));

            // Temporarily attach shape to get proper bbox
            const originalParent = shape.parentNode;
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

            // Sample color from image
            const color = sampleColorAtPoint(center, svgBounds, cachedImage);

            // Set fill the same way as fillSolid
            shape.setAttribute('fill', color);
            if (index < 3) console.log(`Shape ${index} fill set to:`, color, 'final fill attr:', shape.getAttribute('fill'));
          });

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

      shapes.forEach((shape, index) => {
        // Get shape ID for deterministic sampling
        // Use multiple attributes to create more diverse identifiers
        const shapeId = shape.getAttribute('data-shape-id') ||
                        shape.getAttribute('id') ||
                        `${shape.tagName}-${index}-${shape.getAttribute('cx') || ''}-${shape.getAttribute('cy') || ''}-${shape.getAttribute('x') || ''}-${shape.getAttribute('y') || ''}`;

        // Generate deterministic t value with more entropy
        const hashStr = `${params.seed}:${shapeId}:${index}`;
        const t = hashToUnitFloat(hashStr);

        // Sample gradient color
        const color = sampleGradientAt(t, definedColors);

        // Set fill
        shape.setAttribute('fill', color);
      });
      break;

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

        // Create hatch group positioned at the bounding box coordinates
        // Since both shape and hatch group inherit the same ancestor transforms,
        const hatchGroup = createHatchGroup(document, process.params as any, clipId, bbox);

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

        // Create dots group positioned at the bounding box coordinates
        // Since both shape and dots group inherit the same ancestor transforms,
        const dotsGroup = createDotsGroup(svgElement, document, process.params as any, clipId, bbox);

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