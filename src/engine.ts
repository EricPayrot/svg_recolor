// SVG processing engine for Phase 4

import type { DocumentState, ProcessNode, BlendMode } from './state.ts';
import { blend, lerpRGB, toHex } from './blend.ts';
import { applySelectionNodes } from './selection';
import { decodeImage, getSvgUserBounds, sampleColorAtPoint, getCachedImage } from './imageSampling';
import { parseHexColor } from './color';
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

function getLayerFillColorForShape(
  process: ProcessNode,
  shapeIndex: number,
  shape: SVGGraphicsElement,
  svgElement: SVGSVGElement
): { r: number; g: number; b: number } | null {
  switch (process.type) {
    case 'fillSolid':
      return { r: parseInt(process.params.color.slice(1, 3), 16) / 255,
               g: parseInt(process.params.color.slice(3, 5), 16) / 255,
               b: parseInt(process.params.color.slice(5, 7), 16) / 255 };

    case 'fillVariations':
      // For now, use a simple approach - could be enhanced to use the actual variation logic
      let seed = process.params.seed + shapeIndex;
      const rng = () => {
        let t = seed += 0x6D2B79F5;
        t = Math.imul(t ^ t >>> 15, t | 1);
        t ^= t + Math.imul(t ^ t >>> 7, t | 61);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };

      // Randomly select one of the defined colors
      const availableColors = [];
      if (process.params.c1) availableColors.push(process.params.c1);
      if (process.params.c2) availableColors.push(process.params.c2);
      if (process.params.c3) availableColors.push(process.params.c3);
      if (process.params.c4) availableColors.push(process.params.c4);

      if (availableColors.length > 0) {
        const selectedColor = availableColors[Math.floor(rng() * availableColors.length)];
        return { r: parseInt(selectedColor.slice(1, 3), 16) / 255,
                 g: parseInt(selectedColor.slice(3, 5), 16) / 255,
                 b: parseInt(selectedColor.slice(5, 7), 16) / 255 };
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
  currentFillColors: { r: number; g: number; b: number }[],
  blendMode: BlendMode,
  mix: number,
  requestRender?: () => void
): boolean { // Returns true if processing was deferred (async)
  // Blend functions are imported at the top of the file

  // Handle gradient process specially
  if (process.type === 'gradient') {
    // For gradient layers, apply blending to endpoints and create SVG gradient
    for (let shapeIndex = 0; shapeIndex < allShapes.length; shapeIndex++) {
      const shape = allShapes[shapeIndex];
      if (!shapes.includes(shape)) continue; // Only process selected shapes

      const baseRGB = currentFillColors[shapeIndex];

      // Get gradient colors and apply blending
      const color1RGB = {
        r: parseInt(process.params.color1.slice(1, 3), 16) / 255,
        g: parseInt(process.params.color1.slice(3, 5), 16) / 255,
        b: parseInt(process.params.color1.slice(5, 7), 16) / 255
      };
      const color2RGB = {
        r: parseInt(process.params.color2.slice(1, 3), 16) / 255,
        g: parseInt(process.params.color2.slice(3, 5), 16) / 255,
        b: parseInt(process.params.color2.slice(5, 7), 16) / 255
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

      const layerRGB = getLayerFillColorForShape(process, shapeIndex, allShapes[shapeIndex], svgElement);
      if (layerRGB) {
        layerFillColors[shapeIndex] = layerRGB;
      }
    }

    // Apply blending to current fill colors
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

      // Apply to the shape element
      const shape = allShapes[shapeIndex];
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

          // Fill colors are now handled by blending logic above
          break;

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

      // Fill colors are now handled by blending logic above
      break;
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