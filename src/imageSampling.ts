// Image sampling utilities for Phase 7: fillFromImage process

export interface DecodedImage {
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  imageData: ImageData;
  getPixel: (x: number, y: number) => { r: number; g: number; b: number; a: number };
}

// Global cache for decoded images - stores resolved images
const decodedImageCache = new Map<string, DecodedImage>();

// Cache for promises while decoding
const decodePromises = new Map<string, Promise<DecodedImage>>();

export function decodeImage(dataUrl: string): Promise<DecodedImage> {
  // Return cached decoded image if available
  if (decodedImageCache.has(dataUrl)) {
    return Promise.resolve(decodedImageCache.get(dataUrl)!);
  }

  // Check if we're already decoding this image
  if (decodePromises.has(dataUrl)) {
    return decodePromises.get(dataUrl)!;
  }

  // Start decoding
  const decodePromise = new Promise<DecodedImage>((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      try {
        // Create offscreen canvas
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;

        // Draw image to canvas
        ctx.drawImage(img, 0, 0);

        // Get pixel data once
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

        const decodedImage: DecodedImage = {
          width: canvas.width,
          height: canvas.height,
          canvas,
          ctx,
          imageData,
          getPixel: (x: number, y: number) => {
            const clampedX = Math.max(0, Math.min(canvas.width - 1, Math.floor(x)));
            const clampedY = Math.max(0, Math.min(canvas.height - 1, Math.floor(y)));
            const index = (clampedY * canvas.width + clampedX) * 4;
            return {
              r: imageData.data[index],
              g: imageData.data[index + 1],
              b: imageData.data[index + 2],
              a: imageData.data[index + 3]
            };
          }
        };

        // Cache the resolved image
        decodedImageCache.set(dataUrl, decodedImage);
        decodePromises.delete(dataUrl);
        resolve(decodedImage);
      } catch (error) {
        decodePromises.delete(dataUrl);
        reject(error);
      }
    };

    img.onerror = () => {
      decodePromises.delete(dataUrl);
      reject(new Error('Failed to load image'));
    };

    img.src = dataUrl;
  });

  // Cache the promise while decoding
  decodePromises.set(dataUrl, decodePromise);

  return decodePromise;
}

// Function to get cached decoded image synchronously
export function getCachedImage(dataUrl: string): DecodedImage | null {
  return decodedImageCache.get(dataUrl) || null;
}

export function releaseCachedImage(dataUrl: string): void {
  decodedImageCache.delete(dataUrl);
  decodePromises.delete(dataUrl);
}

export interface SvgBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

// Get SVG user-space bounds (viewBox if available, otherwise union of shape bboxes)
export function getSvgUserBounds(svgEl: SVGSVGElement, shapes: SVGGraphicsElement[]): SvgBounds {
  console.log('getSvgUserBounds called with', shapes.length, 'shapes');

  // Try to use viewBox first
  const viewBox = svgEl.viewBox.baseVal;
  console.log('SVG viewBox baseVal:', viewBox, 'width:', viewBox.width, 'height:', viewBox.height);

  if (viewBox.width > 0 && viewBox.height > 0) {
    const bounds = {
      x: viewBox.x,
      y: viewBox.y,
      width: viewBox.width,
      height: viewBox.height
    };
    console.log('Using viewBox bounds:', bounds);
    return bounds;
  }

  console.log('ViewBox not valid, falling back to shape union');

  // Fallback: union of shape bboxes (computed in sandbox like centers)
  if (shapes.length === 0) {
    return { x: 0, y: 0, width: 100, height: 100 }; // Safe fallback
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  // Use the same sandbox approach as geometry.ts
  const sandbox = document.createElement('div');
  sandbox.style.cssText = `
    position: absolute;
    left: -10000px;
    top: -10000px;
    width: 0;
    height: 0;
    overflow: hidden;
  `;
  document.body.appendChild(sandbox);

  const tempSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  sandbox.appendChild(tempSvg);

  shapes.forEach((shape, index) => {
    tempSvg.appendChild(shape);
    const bbox = shape.getBBox();
    console.log(`Shape ${index} bbox in sandbox:`, bbox);
    minX = Math.min(minX, bbox.x);
    minY = Math.min(minY, bbox.y);
    maxX = Math.max(maxX, bbox.x + bbox.width);
    maxY = Math.max(maxY, bbox.y + bbox.height);
    tempSvg.removeChild(shape);
  });

  sandbox.removeChild(tempSvg);
  document.body.removeChild(sandbox);

  const width = maxX - minX;
  const height = maxY - minY;

  const bounds = {
    x: minX,
    y: minY,
    width: width > 0 ? width : 100,
    height: height > 0 ? height : 100
  };

  console.log('Calculated bounds from shapes:', bounds);
  return bounds;
}

// Sample color from image at SVG user-space point (ALWAYS STRETCH mapping)
export function sampleColorAtPoint(
  svgPoint: { x: number; y: number },
  svgBounds: SvgBounds,
  decodedImage: DecodedImage
): string {
  // Normalize coordinates within SVG bounds
  const u = (svgPoint.x - svgBounds.x) / svgBounds.width;
  const v = (svgPoint.y - svgBounds.y) / svgBounds.height;

  // Map to image pixels (stretch)
  // Flip V coordinate to correct vertical orientation (SVG top = image bottom)
  const ix = u * decodedImage.width;
  const iy = (1 - v) * decodedImage.height;

  // Get pixel color
  const pixel = decodedImage.getPixel(ix, iy);

  // Blend against white for alpha
  const alpha = pixel.a / 255;
  const r = Math.round(pixel.r * alpha + 255 * (1 - alpha));
  const g = Math.round(pixel.g * alpha + 255 * (1 - alpha));
  const b = Math.round(pixel.b * alpha + 255 * (1 - alpha));

  // Return as hex
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}
