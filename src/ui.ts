// DOM creation, rendering, and event handling for SVG Recolor app

import type { DocumentState, Action, Layer, SelectionNode, ProcessNode, BlendMode } from './state.ts';
import { processSvgImport, readFileAsText, type SvgStats } from './svg.ts';
import type { ProcessingStats } from './engine.ts';

export interface UiElements {
  app: HTMLElement;
  controlPanel: HTMLElement;
  viewer: HTMLElement;
  svgContainer: HTMLElement;
}

export function createApp(): UiElements {
  try {
    // First, clear any existing app
    const existingApp = document.getElementById('app');
    if (existingApp) {
      existingApp.remove();
    }

    const app = document.createElement('div');
    app.id = 'app';

    const controlPanel = document.createElement('div');
    controlPanel.id = 'control-panel';

    const viewer = document.createElement('div');
    viewer.id = 'viewer';

    const svgContainer = document.createElement('div');
    svgContainer.id = 'svg-container';

    viewer.appendChild(svgContainer);
    app.appendChild(controlPanel);
    app.appendChild(viewer);

    document.body.appendChild(app);

    return { app, controlPanel, viewer, svgContainer };
  } catch (error) {
    console.error('Error creating app:', error);
    throw error;
  }
}

export function renderControlPanel(
  state: DocumentState,
  dispatch: (action: Action) => void,
  stats: SvgStats | null,
  processedSvgText: string | null,
  processingStats: ProcessingStats | null
): void {
  const panel = document.getElementById('control-panel');
  if (!panel) {
    console.error('Control panel element not found');
    return;
  }

  try {
    // Clear and render
    panel.innerHTML = '';

    // Global section
    const globalNode = renderGlobalNode(state, dispatch, stats, processedSvgText);
    panel.appendChild(globalNode);

    // Randomization section
    const randomizationNode = renderRandomizationNode(state, dispatch);
    panel.appendChild(randomizationNode);

    // Layers section
    const layersNode = renderLayersNode(state, dispatch, processingStats);
    panel.appendChild(layersNode);
  } catch (error) {
    console.error('Error rendering control panel:', error);
    panel.innerHTML = '<div style="color: red; padding: 10px;">Error: ' + (error as Error).message + '</div>';
  }
}

export function renderSvgViewer(processedSvgText: string | null, dispatch: (action: Action) => void): void {
  const svgContainer = document.getElementById('svg-container');
  if (!svgContainer) {
    console.error('SVG container element not found');
    return;
  }

  console.log('renderSvgViewer called with SVG text length:', processedSvgText?.length);
  console.log('SVG text contains fills:', processedSvgText?.includes('fill='));

  try {
    if (processedSvgText) {
      // Inject processed SVG markup directly into DOM
      svgContainer.innerHTML = processedSvgText;
      console.log('SVG container updated with processed SVG');

      // Check if the SVG has style elements that might override fills
      const svgElement = svgContainer.querySelector('svg');
      if (svgElement) {
        const styleElements = svgElement.querySelectorAll('style');
        console.log('SVG has', styleElements.length, 'style elements');
        styleElements.forEach((style, i) => {
          console.log(`Style ${i} content:`, style.textContent?.substring(0, 100));
        });

        // Check for CSS rules that might affect fill
        const cssFillRules = svgElement.querySelectorAll('[style*="fill"], style');
        console.log('Elements with fill styles:', cssFillRules.length);
      }

      // Add overlay for interactive tools (Phase 5)
      addViewerOverlay(svgContainer, dispatch);

      // SVG styles are handled by CSS
    } else {
      const placeholder = document.createElement('div');
      placeholder.textContent = 'Import an SVG file to begin';
      placeholder.className = 'placeholder';
      svgContainer.appendChild(placeholder);
    }
  } catch (error) {
    console.error('Error rendering SVG viewer:', error);
    svgContainer.innerHTML = '<div style="color: red; padding: 10px;">Error: ' + (error as Error).message + '</div>';
  }
}

function createPaletteSwatchButton(
  color: string,
  onClick: () => void
): HTMLButtonElement {
  const swatch = document.createElement('button');
  swatch.className = 'palette-swatch';
  swatch.type = 'button';
  swatch.style.backgroundColor = color;
  swatch.addEventListener('click', onClick);
  return swatch;
}

function createPaletteSelect(
  palette: string[],
  selectedIndex: number,
  onChange: (nextIndex: number) => void
): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.className = 'palette-select';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'palette-select-button';

  const menu = document.createElement('div');
  menu.className = 'palette-select-menu';

  let isOpen = false;
  let currentIndex = selectedIndex;

  const setSelected = (index: number) => {
    currentIndex = index;
    const color = palette[Math.max(0, Math.min(palette.length - 1, index))] || '#000000';
    button.style.backgroundColor = color;
    button.title = color;
  };

  const closeMenu = () => {
    if (!isOpen) return;
    isOpen = false;
    menu.style.display = 'none';
    document.removeEventListener('click', handleOutsideClick);
  };

  const openMenu = () => {
    if (isOpen) return;
    isOpen = true;
    menu.style.display = 'block';
    document.addEventListener('click', handleOutsideClick);
  };

  const handleOutsideClick = (event: MouseEvent) => {
    if (!wrapper.contains(event.target as Node)) {
      closeMenu();
    }
  };

  button.addEventListener('click', (event) => {
    event.stopPropagation();
    if (isOpen) {
      closeMenu();
    } else {
      openMenu();
    }
  });

  palette.forEach((color, index) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'palette-select-item';
    item.addEventListener('click', () => {
      setSelected(index);
      closeMenu();
      onChange(index);
    });

    const swatch = document.createElement('span');
    swatch.className = 'palette-select-swatch';
    swatch.style.backgroundColor = color;
    item.appendChild(swatch);

    const label = document.createElement('span');
    label.className = 'palette-select-label';
    label.textContent = color;
    item.appendChild(label);

    menu.appendChild(item);
  });

  setSelected(currentIndex);
  menu.style.display = 'none';

  wrapper.appendChild(button);
  wrapper.appendChild(menu);

  return wrapper;
}

function extractPaletteColorsFromSvgText(svgText: string): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svgEl = doc.querySelector('svg');
  if (!svgEl) {
    return [];
  }

  const normalizeHex = (hex: string): string | null => {
    const trimmed = hex.trim();
    if (!trimmed.startsWith('#')) return null;
    if (trimmed.length === 4) {
      const r = trimmed[1];
      const g = trimmed[2];
      const b = trimmed[3];
      return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
    }
    if (trimmed.length === 7) {
      return trimmed.toLowerCase();
    }
    if (trimmed.length === 9) {
      return trimmed.slice(0, 7).toLowerCase();
    }
    return null;
  };

  const normalizeRgb = (raw: string): string | null => {
    const match = raw.match(/^rgba?\(([^)]+)\)$/i);
    if (!match) return null;
    const parts = match[1].split(',').map(part => part.trim());
    if (parts.length < 3) return null;
    const toByte = (value: string): number | null => {
      if (value.endsWith('%')) {
        const pct = parseFloat(value);
        if (Number.isNaN(pct)) return null;
        return Math.max(0, Math.min(255, Math.round(255 * (pct / 100))));
      }
      const num = parseFloat(value);
      if (Number.isNaN(num)) return null;
      return Math.max(0, Math.min(255, Math.round(num)));
    };
    const r = toByte(parts[0]);
    const g = toByte(parts[1]);
    const b = toByte(parts[2]);
    if (r === null || g === null || b === null) return null;
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
  };

  const parseFill = (value: string | null): string | null => {
    if (!value) return null;
    const trimmed = value.trim();
    if (!trimmed || trimmed === 'none' || trimmed === 'transparent' || trimmed === 'currentColor') return null;
    if (trimmed.startsWith('url(')) return null;
    return normalizeHex(trimmed) || normalizeRgb(trimmed);
  };

  const colors: string[] = [];
  const elements = Array.from(svgEl.querySelectorAll('*'));
  elements.forEach((element) => {
    const fillAttr = parseFill(element.getAttribute('fill'));
    if (fillAttr) {
      colors.push(fillAttr);
      return;
    }
    const styleAttr = element.getAttribute('style');
    if (!styleAttr) return;
    const styleParts = styleAttr.split(';');
    for (const part of styleParts) {
      const [key, value] = part.split(':').map(item => item.trim());
      if (key === 'fill') {
        const parsed = parseFill(value);
        if (parsed) {
          colors.push(parsed);
        }
        return;
      }
    }
  });

  return colors;
}

async function readSvgTextFromClipboard(): Promise<string | null> {
  const sanitize = (value: string | null): string | null => {
    if (!value) return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  try {
    const text = await navigator.clipboard.readText();
    if (sanitize(text)?.includes('<svg')) {
      return sanitize(text);
    }
  } catch (error) {
    console.warn('Clipboard readText failed:', error);
  }

  if (!navigator.clipboard.read) {
    return null;
  }

  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      if (item.types.includes('image/svg+xml')) {
        const blob = await item.getType('image/svg+xml');
        return sanitize(await blob.text());
      }
      if (item.types.includes('text/html')) {
        const blob = await item.getType('text/html');
        const html = await blob.text();
        const match = html.match(/<svg[\s\S]*<\/svg>/i);
        return sanitize(match ? match[0] : null);
      }
      if (item.types.includes('text/plain')) {
        const blob = await item.getType('text/plain');
        const plain = await blob.text();
        if (sanitize(plain)?.includes('<svg')) {
          return sanitize(plain);
        }
      }
    }
  } catch (error) {
    console.warn('Clipboard read failed:', error);
  }

  return null;
}

function renderGlobalNode(
  state: DocumentState,
  dispatch: (action: Action) => void,
  stats: SvgStats | null,
  processedSvgText: string | null
): HTMLElement {
  const node = createTreeNode('Global', 'global', 0, state.ui.expandedKeys['global']);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: 'global' }));

  // Add Export SVG button to header
  const headerControlsDiv = document.createElement('div');
  headerControlsDiv.className = 'tree-node-controls';
  headerControlsDiv.style.marginLeft = 'auto'; // Push the entire controls div to the far right

  const exportButton = document.createElement('button');
  exportButton.textContent = 'Export SVG';
  exportButton.className = 'tree-action-btn';
  exportButton.title = 'Export SVG';
  exportButton.disabled = !processedSvgText;
  exportButton.addEventListener('click', (e) => {
    e.stopPropagation(); // Prevent triggering header collapse toggle
    handleExportSvg(processedSvgText, state);
  });
  headerControlsDiv.appendChild(exportButton);

  header.appendChild(headerControlsDiv);

  const content = node.querySelector('.tree-node-content')!;

  // SVG Import
  const importButton = document.createElement('button');
  importButton.textContent = 'Import SVG';
  importButton.className = 'tree-button';
  importButton.addEventListener('click', () => handleSvgImport(dispatch));
  content.appendChild(importButton);

  // Stats
  if (stats) {
    const statsDiv = document.createElement('div');
    statsDiv.className = 'stats-panel';
    let statsHtml = `
      <div><strong>Shapes:</strong> ${stats.shapesCount}</div>
    `;


    statsDiv.innerHTML = statsHtml;
    content.appendChild(statsDiv);
  }

  // Global palette
  const paletteRow = document.createElement('div');
  paletteRow.className = 'parameter-row';

  const paletteLabel = document.createElement('label');
  paletteLabel.textContent = 'Palette:';
  paletteLabel.className = 'tree-label';
  paletteRow.appendChild(paletteLabel);

  const paletteControls = document.createElement('div');
  paletteControls.className = 'palette-controls';

  const paletteGrid = document.createElement('div');
  paletteGrid.className = 'palette-grid';

  state.globals.palette.forEach((color, index) => {
    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = color;
    colorInput.className = 'palette-color-input';

    const swatch = createPaletteSwatchButton(color, () => {
      colorInput.click();
    });
    swatch.title = `Palette color ${index + 1}`;

    colorInput.addEventListener('input', (e) => {
      const nextColor = (e.target as HTMLInputElement).value;
      swatch.style.backgroundColor = nextColor;
      dispatch({ type: 'SET_GLOBAL_PALETTE_COLOR', payload: { index, color: nextColor } });
    });

    swatch.appendChild(colorInput);
    paletteGrid.appendChild(swatch);
  });

  const pasteButton = document.createElement('button');
  pasteButton.textContent = 'Paste';
  pasteButton.className = 'tree-button';
  pasteButton.title = 'Paste palette from SVG in clipboard';
  pasteButton.addEventListener('click', async () => {
    try {
      const text = await readSvgTextFromClipboard();
      if (!text) {
        console.warn('No SVG text found in clipboard.');
        return;
      }
      const colors = extractPaletteColorsFromSvgText(text);
      if (colors.length === 0) {
        console.warn('No SVG fill colors found in clipboard text.');
        return;
      }
      const nextPalette = colors.slice(0, 8);
      while (nextPalette.length < 8) {
        nextPalette.push(state.globals.palette[nextPalette.length] || '#000000');
      }
      dispatch({ type: 'SET_GLOBAL_PALETTE', payload: { colors: nextPalette } });
    } catch (error) {
      console.error('Failed to read clipboard:', error);
    }
  });

  paletteControls.appendChild(paletteGrid);
  paletteControls.appendChild(pasteButton);
  paletteRow.appendChild(paletteControls);
  content.appendChild(paletteRow);

  // Save Document
  const saveButton = document.createElement('button');
  saveButton.textContent = 'Save Document';
  saveButton.className = 'tree-button';
  saveButton.addEventListener('click', () => handleSaveDocument(state));
  content.appendChild(saveButton);

  // Load Document
  const loadButton = document.createElement('button');
  loadButton.textContent = 'Load Document';
  loadButton.className = 'tree-button';
  loadButton.addEventListener('click', () => handleLoadDocument(dispatch));
  content.appendChild(loadButton);


  return node;
}

function renderRandomizationNode(state: DocumentState, dispatch: (action: Action) => void): HTMLElement {
  const node = createTreeNode('Randomization', 'section:randomization', 0, state.ui.expandedKeys['section:randomization']);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: 'section:randomization' }));

  // Add randomize button to header
  const controlsDiv = document.createElement('div');
  controlsDiv.className = 'tree-node-controls';

  const randomizeBtn = document.createElement('button');
  randomizeBtn.textContent = '🎲';
  randomizeBtn.className = 'tree-action-btn';
  randomizeBtn.title = 'Randomize all enabled layers';
  randomizeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dispatch({ type: 'RANDOMIZE_LAYERS', payload: { scope: 'all', generateNewSeed: true } });
  });
  controlsDiv.appendChild(randomizeBtn);

  header.appendChild(controlsDiv);

  const content = node.querySelector('.tree-node-content')!;

  // Seed input
  const seedRow = document.createElement('div');
  seedRow.className = 'parameter-row';

  const seedLabel = document.createElement('label');
  seedLabel.textContent = 'Seed:';
  seedLabel.className = 'tree-label';
  seedRow.appendChild(seedLabel);

  const seedInput = document.createElement('input');
  seedInput.type = 'number';
  seedInput.min = '1';
  seedInput.value = state.globals.randomization.seed.toString();
  seedInput.className = 'tree-input';
  seedInput.addEventListener('change', (e) => {
    const value = parseInt((e.target as HTMLInputElement).value);
    if (!isNaN(value) && value >= 1) {
      dispatch({ type: 'SET_RANDOMIZATION_SEED', payload: { seed: value } });
      // Immediately randomize with the new seed
      dispatch({ type: 'RANDOMIZE_LAYERS', payload: { scope: 'all' } });
    }
  });
  seedRow.appendChild(seedInput);
  content.appendChild(seedRow);

  // Randomization toggles
  const toggles = [
    { key: 'selections' as const, label: 'Randomize selections' },
    { key: 'processType' as const, label: 'Randomize process type' },
    { key: 'processColors' as const, label: 'Randomize process colors' },
    { key: 'processImage' as const, label: 'Randomize fillFromImage' },
    { key: 'processPatterns' as const, label: 'Randomize hatch/dots parameters' },
    { key: 'patternParams' as const, label: 'Randomize pattern parameters' },
    { key: 'blendMode' as const, label: 'Randomize blend mode' },
    { key: 'blendMix' as const, label: 'Randomize blend mix' },
  ];

  toggles.forEach(({ key, label }) => {
    const row = document.createElement('div');
    row.className = 'parameter-row';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = state.globals.randomization.enabled[key];
    checkbox.className = 'tree-checkbox';
    checkbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({ type: 'TOGGLE_RANDOMIZATION_FLAG', payload: { flag: key, enabled } });
    });

    const labelEl = document.createElement('label');
    labelEl.textContent = label;
    labelEl.className = 'tree-label';

    row.appendChild(checkbox);
    row.appendChild(labelEl);
    content.appendChild(row);
  });

  // Image pool section
  const imageRow = document.createElement('div');
  imageRow.className = 'parameter-row';

  const imageLabel = document.createElement('label');
  imageLabel.textContent = `Select folder with images (${state.globals.randomization.imagePool.length} available)`;
  imageLabel.className = 'tree-label';
  imageRow.appendChild(imageLabel);

  const imageInput = document.createElement('input');
  imageInput.type = 'file';
  imageInput.accept = 'image/*';
  imageInput.multiple = true;
  // Allow selecting entire folders (webkitdirectory for better folder support)
  imageInput.setAttribute('webkitdirectory', '');
  imageInput.setAttribute('directory', ''); // Standard directory attribute
  imageInput.className = 'tree-input';
  imageInput.addEventListener('change', async (e) => {
    const files = (e.target as HTMLInputElement).files;
    if (files && files.length > 0) {
      // Convert FileList to Array and filter for image files
      const imageFiles = Array.from(files).filter(file =>
        file.type.startsWith('image/')
      );

      if (imageFiles.length > 0) {
        dispatch({ type: 'ADD_RANDOMIZATION_IMAGES', payload: { files: imageFiles } });
      }
      // Reset input
      (e.target as HTMLInputElement).value = '';
    }
  });
  imageRow.appendChild(imageInput);
  content.appendChild(imageRow);

  return node;
}


function renderLayersNode(state: DocumentState, dispatch: (action: Action) => void, processingStats: ProcessingStats | null): HTMLElement {
  const node = createTreeNode('Layers', 'layers', 0, state.ui.expandedKeys['layers']);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: 'layers' }));

  const content = node.querySelector('.tree-node-content')!;

  // Add layer button
  const addLayerButton = document.createElement('button');
  addLayerButton.textContent = '+';
  addLayerButton.className = 'tree-button';
  addLayerButton.addEventListener('click', () => dispatch({ type: 'ADD_LAYER', payload: {} }));
  content.appendChild(addLayerButton);

  // Render each layer
  state.layers.forEach(layer => {
    const layerNode = renderLayerNode(layer, state, dispatch, processingStats);
    content.appendChild(layerNode);
  });

  return node;
}

function renderLayerThumbnail(layer: Layer, palette: string[]): HTMLElement {
  const thumbnail = document.createElement('div');
  thumbnail.className = 'layer-thumb';

  const process = layer.process;
  const getPaletteColor = (index: number): string => {
    if (palette.length === 0) return '#000000';
    const clamped = Math.max(0, Math.min(palette.length - 1, index));
    return palette[clamped];
  };

  switch (process.type) {
    case 'fillSolid':
      thumbnail.style.backgroundColor = process.params.usePalette
        ? getPaletteColor(process.params.paletteIndex)
        : process.params.color;
      break;

    case 'fillVariations':
      const colors = process.params.usePalette
        ? [
          getPaletteColor(process.params.i1),
          getPaletteColor(process.params.i2),
          process.params.i3 !== null ? getPaletteColor(process.params.i3) : null,
          process.params.i4 !== null ? getPaletteColor(process.params.i4) : null,
        ].filter(color => color !== null) as string[]
        : [process.params.c1, process.params.c2, process.params.c3, process.params.c4]
          .filter(color => color !== null);
      if (colors.length >= 2) {
        const stops = colors.map((color, i) =>
          `${color} ${(i / (colors.length - 1)) * 100}%`
        );
        thumbnail.style.background = `linear-gradient(to right, ${stops.join(', ')})`;
      } else {
        thumbnail.style.backgroundColor = '#ddd';
      }
      break;

    case 'fillFromImage':
      if (process.params.imageDataUrl) {
        thumbnail.style.backgroundImage = `url(${process.params.imageDataUrl})`;
        thumbnail.style.backgroundSize = '100% 100%';
        thumbnail.style.backgroundRepeat = 'no-repeat';
      } else {
        thumbnail.style.backgroundColor = '#ddd';
      }
      break;
    case 'gradient': {
      const color1 = process.params.usePalette
        ? getPaletteColor(process.params.color1Index)
        : process.params.color1;
      const color2 = process.params.usePalette
        ? getPaletteColor(process.params.color2Index)
        : process.params.color2;
      thumbnail.style.backgroundImage = `linear-gradient(${process.params.angleDeg}deg, ${color1}, ${color2})`;
      break;
    }

    case 'hatch':
      const params = process.params;
      const hatchStroke = process.params.usePalette
        ? getPaletteColor(process.params.strokePaletteIndex)
        : process.params.strokeColor;
      const hatchFill = process.params.usePalette
        ? getPaletteColor(process.params.fillPaletteIndex)
        : process.params.fillColor;
      if (!params.noFill) {
        thumbnail.style.backgroundColor = hatchFill;
      }
      // Approximate hatch lines using CSS repeating-linear-gradient
      // Scale down spacing for thumbnail to show more lines
      const angle = params.angleDeg;
      const lineWidth = Math.max(0.5, params.lineWidth / 4); // scale down for thumbnail
      const spacing = Math.max(1, params.spacing / 4); // scale down for thumbnail
      thumbnail.style.backgroundImage = `repeating-linear-gradient(${angle}deg, ${hatchStroke} 0, ${hatchStroke} ${lineWidth}px, transparent ${lineWidth}px, transparent ${spacing}px)`;
      break;

    case 'dots':
      const dotsParams = process.params;
      const dotsColor = process.params.usePalette
        ? getPaletteColor(process.params.dotPaletteIndex)
        : process.params.dotColor;
      const dotsFill = process.params.usePalette
        ? getPaletteColor(process.params.fillPaletteIndex)
        : process.params.fillColor;
      if (!dotsParams.noFill) {
        thumbnail.style.backgroundColor = dotsFill;
      }
      // Approximate dots using radial-gradient pattern
      // Scale down values for thumbnail to show more dots
      const dotRadius = Math.max(0.5, dotsParams.dotSize / 8); // scale down for thumbnail
      const dotSpacing = Math.max(2, dotsParams.spacing / 4); // scale down for thumbnail
      thumbnail.style.backgroundImage = `radial-gradient(circle, ${dotsColor} 0, ${dotsColor} ${dotRadius}px, transparent ${dotRadius + 0.5}px)`;
      thumbnail.style.backgroundSize = `${dotSpacing}px ${dotSpacing}px`;
      break;

    case 'symbolOnNodes': {
      const stroke = process.params.usePalette
        ? getPaletteColor(process.params.strokePaletteIndex)
        : process.params.strokeColor;
      const fill = process.params.usePalette
        ? getPaletteColor(process.params.fillPaletteIndex)
        : process.params.fillColor;
      const noFill = process.params.noFill;
      const scale = Math.max(0.1, process.params.scale);
      const size = Math.min(16, 4 * scale + 6);
      const half = size / 2;

      thumbnail.style.backgroundImage = 'none';
      thumbnail.style.backgroundColor = 'transparent';

      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 20 20');
      svg.setAttribute('width', '100%');
      svg.setAttribute('height', '100%');
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

      let shape: SVGElement;
      switch (process.params.symbolType) {
        case 'circle': {
          const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          circle.setAttribute('cx', '10');
          circle.setAttribute('cy', '10');
          circle.setAttribute('r', half.toString());
          shape = circle;
          break;
        }
        case 'square': {
          const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          rect.setAttribute('x', (10 - half).toString());
          rect.setAttribute('y', (10 - half).toString());
          rect.setAttribute('width', size.toString());
          rect.setAttribute('height', size.toString());
          shape = rect;
          break;
        }
        case 'triangle': {
          const tri = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
          const points = [
            `10 ${10 - half}`,
            `${10 - half} ${10 + half}`,
            `${10 + half} ${10 + half}`,
          ].join(' ');
          tri.setAttribute('points', points);
          shape = tri;
          break;
        }
        case 'hexagon':
        default: {
          const hex = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
          const points = [];
          for (let i = 0; i < 6; i++) {
            const angle = (Math.PI / 3) * i;
            const px = 10 + half * Math.cos(angle);
            const py = 10 + half * Math.sin(angle);
            points.push(`${px} ${py}`);
          }
          hex.setAttribute('points', points.join(' '));
          shape = hex;
          break;
        }
      }

      shape.setAttribute('stroke', stroke);
      shape.setAttribute('stroke-width', Math.max(1, process.params.strokeWidth).toString());
      shape.setAttribute('fill', noFill ? 'none' : fill);
      svg.appendChild(shape);
      thumbnail.appendChild(svg);
      break;
    }

    default:
      // Neutral placeholder with subtle diagonal stripes
      thumbnail.style.backgroundColor = '#ddd';
      thumbnail.style.backgroundImage = `linear-gradient(45deg, rgba(0,0,0,0.1) 25%, transparent 25%, transparent 75%, rgba(0,0,0,0.1) 75%)`;
      thumbnail.style.backgroundSize = '8px 8px';
      break;
  }

  return thumbnail;
}

function renderLayerNode(layer: Layer, state: DocumentState, dispatch: (action: Action) => void, processingStats: ProcessingStats | null): HTMLElement {
  const node = createTreeNode('', `layer:${layer.id}`, 1, state.ui.expandedKeys[`layer:${layer.id}`]);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: `layer:${layer.id}` }));

  // Add layer controls to header
  const controlsDiv = document.createElement('div');
  controlsDiv.className = 'tree-node-controls';

  // Layer thumbnail
  const thumbnail = renderLayerThumbnail(layer, state.globals.palette);
  controlsDiv.appendChild(thumbnail);

  // Layer name (plain text, not editable)
  const nameSpan = document.createElement('span');
  nameSpan.className = 'layer-name';

  // Get layer index from position in layers array (1-based)
  const layerIndex = state.layers.findIndex(l => l.id === layer.id) + 1;

  // Get selected count from processing stats
  const layerStat = processingStats?.layerStats.find(stat => stat.layerId === layer.id);
  const selectedCount = layerStat?.selectedCount || 0;

  nameSpan.textContent = `L${layerIndex} (${selectedCount})`;
  controlsDiv.appendChild(nameSpan);

  // Visibility toggle
  const enabledCheckbox = document.createElement('input');
  enabledCheckbox.type = 'checkbox';
  enabledCheckbox.checked = layer.enabled;
  enabledCheckbox.className = 'tree-checkbox';
  enabledCheckbox.addEventListener('click', (e) => {
    e.stopPropagation();
    // Toggle the enabled state
    const newEnabled = !layer.enabled;
    dispatch({
      type: 'SET_LAYER_ENABLED',
      payload: { layerId: layer.id, enabled: newEnabled }
    });
  });
  controlsDiv.appendChild(enabledCheckbox);

  // Dice button for layer randomization
  const diceBtn = document.createElement('button');
  diceBtn.className = 'tree-action-btn layer-dice';
  diceBtn.title = layer.randomizationLocked ? 'Randomization locked (Alt-click to unlock)' : 'Randomize this layer';

  // Create dice icon container
  const diceIcon = document.createElement('span');
  diceIcon.textContent = '🎲';
  diceIcon.style.position = 'relative';
  diceIcon.style.display = 'inline-block';

  // Add diagonal slash for locked state
  if (layer.randomizationLocked) {
    const slash = document.createElement('span');
    slash.textContent = '❌';
    slash.style.position = 'absolute';
    slash.style.top = '-2px';
    slash.style.left = '-2px';
    slash.style.fontSize = '8px';
    slash.style.color = '#ff6b35';
    diceIcon.appendChild(slash);
  }

  diceBtn.appendChild(diceIcon);

  diceBtn.addEventListener('click', (e) => {
    e.stopPropagation();

    if (e.altKey) {
      // Alt-click: toggle randomization lock
      dispatch({ type: 'TOGGLE_LAYER_RANDOMIZATION_LOCKED', payload: { layerId: layer.id } });
    } else {
      // Normal click: randomize if not locked
      if (!layer.randomizationLocked) {
        dispatch({ type: 'RANDOMIZE_LAYERS', payload: { scope: { layerId: layer.id }, generateNewSeed: true } });
      }
      // If locked, do nothing silently
    }
  });

  controlsDiv.appendChild(diceBtn);

  // Action buttons
  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'tree-actions';

  const duplicateBtn = document.createElement('button');
  duplicateBtn.textContent = '⧉';
  duplicateBtn.className = 'tree-action-btn';
  duplicateBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dispatch({ type: 'DUPLICATE_LAYER', payload: { layerId: layer.id } });
  });
  actionsDiv.appendChild(duplicateBtn);

  const deleteBtn = document.createElement('button');
  deleteBtn.textContent = '🗑';
  deleteBtn.className = 'tree-action-btn';
  deleteBtn.disabled = state.layers.length <= 1;
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dispatch({ type: 'DELETE_LAYER', payload: { layerId: layer.id } });
  });
  actionsDiv.appendChild(deleteBtn);

  const upBtn = document.createElement('button');
  upBtn.textContent = '↑';
  upBtn.className = 'tree-action-btn';
  upBtn.disabled = state.layers.indexOf(layer) === 0;
  upBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dispatch({ type: 'REORDER_LAYER', payload: { layerId: layer.id, direction: 'up' } });
  });
  actionsDiv.appendChild(upBtn);

  const downBtn = document.createElement('button');
  downBtn.textContent = '↓';
  downBtn.className = 'tree-action-btn';
  downBtn.disabled = state.layers.indexOf(layer) === state.layers.length - 1;
  downBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dispatch({ type: 'REORDER_LAYER', payload: { layerId: layer.id, direction: 'down' } });
  });
  actionsDiv.appendChild(downBtn);

  controlsDiv.appendChild(actionsDiv);
  header.appendChild(controlsDiv);

  const content = node.querySelector('.tree-node-content')!;

  // Selections container
  const selectionsNode = renderSelectionsContainer(layer, state, dispatch);
  content.appendChild(selectionsNode);

  // Process node
  const processNode = renderProcessNode(layer, state, dispatch);
  content.appendChild(processNode);

  return node;
}

function renderSelectionsContainer(layer: Layer, state: DocumentState, dispatch: (action: Action) => void): HTMLElement {
  const node = createTreeNode('Selections', `layer:${layer.id}:selections`, 2, state.ui.expandedKeys[`layer:${layer.id}:selections`]);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: `layer:${layer.id}:selections` }));

  // Add selection button
  const addBtn = document.createElement('button');
  addBtn.textContent = '+';
  addBtn.className = 'tree-add-btn';
  addBtn.addEventListener('click', (e) => {
    e.stopPropagation();

    // Create popup menu
    const popup = document.createElement('div');
    popup.className = 'selection-popup';
    popup.style.cssText = `
      position: absolute;
      background: white;
      border: 1px solid #ccc;
      border-radius: 4px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.15);
      z-index: 1000;
      min-width: 120px;
    `;

    const selectionTypes = [
      { value: 'random', label: 'Random' },
      { value: 'box', label: 'Box' },
      { value: 'sizePercentile', label: 'Size (percentile)' }
    ];

    selectionTypes.forEach(type => {
      const option = document.createElement('div');
      option.textContent = type.label;
      option.style.cssText = `
        padding: 8px 12px;
        cursor: pointer;
        border-bottom: 1px solid #eee;
      `;
      option.style.borderBottom = type.value === 'sizePercentile' ? 'none' : '1px solid #eee';

      option.addEventListener('mouseenter', () => {
        option.style.backgroundColor = '#f5f5f5';
      });
      option.addEventListener('mouseleave', () => {
        option.style.backgroundColor = 'white';
      });

      option.addEventListener('click', () => {
        dispatch({ type: 'ADD_SELECTION', payload: { layerId: layer.id, selectionType: type.value as SelectionNode['type'] } });
        document.body.removeChild(popup);
      });

      popup.appendChild(option);
    });

    // Position popup
    const btnRect = addBtn.getBoundingClientRect();
    popup.style.left = btnRect.left + 'px';
    popup.style.top = (btnRect.bottom + 2) + 'px';

    document.body.appendChild(popup);

    // Close popup when clicking outside
    const closePopup = (event: MouseEvent) => {
      if (!popup.contains(event.target as Node) && event.target !== addBtn) {
        document.body.removeChild(popup);
        document.removeEventListener('click', closePopup);
      }
    };
    setTimeout(() => document.addEventListener('click', closePopup), 0);
  });

  header.appendChild(addBtn);

  const content = node.querySelector('.tree-node-content')!;

  // Render each selection
  layer.selections.forEach((selection, index) => {
    const selectionNode = renderSelectionNode(layer.id, selection, index, state, dispatch);
    content.appendChild(selectionNode);
  });

  return node;
}

function renderSelectionNode(layerId: string, selection: SelectionNode, index: number, state: DocumentState, dispatch: (action: Action) => void): HTMLElement {
  const node = createTreeNode(`${selection.type}${selection.enabled ? '' : ' (disabled)'}`, `layer:${layerId}:selection:${index}`, 3, state.ui.expandedKeys[`layer:${layerId}:selection:${index}`]);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: `layer:${layerId}:selection:${index}` }));

  // Actions container
  const actionsContainer = document.createElement('div');
  actionsContainer.className = 'tree-actions';

  // Enable/disable toggle
  const toggleBtn = document.createElement('button');
  toggleBtn.textContent = selection.enabled ? '✓' : '✗';
  toggleBtn.className = 'tree-toggle-btn';
  toggleBtn.title = selection.enabled ? 'Disable selection' : 'Enable selection';
  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dispatch({ type: 'TOGGLE_SELECTION_ENABLED', payload: { layerId, selectionIndex: index } });
  });
  actionsContainer.appendChild(toggleBtn);

  // Delete button
  const deleteBtn = document.createElement('button');
  deleteBtn.textContent = '🗑';
  deleteBtn.className = 'tree-delete-btn';
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dispatch({ type: 'DELETE_SELECTION', payload: { layerId, selectionIndex: index } });
  });
  actionsContainer.appendChild(deleteBtn);

  header.appendChild(actionsContainer);

  const content = node.querySelector('.tree-node-content')!;

  // Parameter controls based on selection type
  switch (selection.type) {
    case 'random':
      renderRandomSelectionParams(content as HTMLElement, layerId, index, selection, dispatch);
      break;
    case 'preservePrevious':
      renderPreservePreviousParams(content as HTMLElement);
      break;
    case 'box':
      renderBoxSelectionParams(content as HTMLElement, layerId, index, selection, dispatch);
      break;
    case 'sizePercentile':
      renderSizePercentileSelectionParams(content as HTMLElement, layerId, index, selection, dispatch);
      break;
  }

  return node;
}

function renderRandomSelectionParams(
  container: HTMLElement,
  layerId: string,
  selectionIndex: number,
  selection: SelectionNode & { type: 'random' },
  dispatch: (action: Action) => void
): void {
  // Percent parameter row
  const percentRow = document.createElement('div');
  percentRow.className = 'parameter-row';

  const percentLabel = document.createElement('label');
  percentLabel.textContent = 'Percent:';
  percentLabel.className = 'tree-label';
  percentRow.appendChild(percentLabel);

  const percentInput = document.createElement('input');
  percentInput.type = 'number';
  percentInput.min = '0';
  percentInput.max = '100';
  percentInput.value = selection.params.percent.toString();
  percentInput.className = 'tree-input';
  percentInput.addEventListener('change', (e) => {
    const value = parseFloat((e.target as HTMLInputElement).value);
    if (!isNaN(value) && value >= 0 && value <= 100) {
      dispatch({
        type: 'SET_SELECTION_PARAM',
        payload: { layerId, selectionIndex, param: 'percent', value }
      });
    }
  });

  percentInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0 && value <= 100) {
        dispatch({
          type: 'SET_SELECTION_PARAM',
          payload: { layerId, selectionIndex, param: 'percent', value }
        });
      }
    }
  });
  percentRow.appendChild(percentInput);
  container.appendChild(percentRow);

  // Seed parameter row
  const seedRow = document.createElement('div');
  seedRow.className = 'parameter-row';

  const seedLabel = document.createElement('label');
  seedLabel.textContent = 'Seed:';
  seedLabel.className = 'tree-label';
  seedRow.appendChild(seedLabel);

  const seedInput = document.createElement('input');
  seedInput.type = 'number';
  seedInput.value = selection.params.seed.toString();
  seedInput.className = 'tree-input';
  seedInput.addEventListener('change', (e) => {
    const value = parseInt((e.target as HTMLInputElement).value);
    if (!isNaN(value)) {
      dispatch({
        type: 'SET_SELECTION_PARAM',
        payload: { layerId, selectionIndex, param: 'seed', value }
      });
    }
  });

  seedInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const value = parseInt((e.target as HTMLInputElement).value);
      if (!isNaN(value)) {
        dispatch({
          type: 'SET_SELECTION_PARAM',
          payload: { layerId, selectionIndex, param: 'seed', value }
        });
      }
    }
  });
  seedRow.appendChild(seedInput);
  container.appendChild(seedRow);
}

function renderPreservePreviousParams(container: HTMLElement): void {
  const description = document.createElement('div');
  description.className = 'selection-description';
  description.textContent = 'Excludes shapes that were modified by any previous enabled layer.';
  container.appendChild(description);
}

function renderSizePercentileSelectionParams(
  container: HTMLElement,
  layerId: string,
  selectionIndex: number,
  selection: SelectionNode & { type: 'sizePercentile' },
  dispatch: (action: Action) => void
): void {
  // Lower percentile parameter row
  const lowerRow = document.createElement('div');
  lowerRow.className = 'parameter-row';

  const lowerLabel = document.createElement('label');
  lowerLabel.textContent = 'Lower Pct:';
  lowerLabel.className = 'tree-label';
  lowerRow.appendChild(lowerLabel);

  const lowerInput = document.createElement('input');
  lowerInput.type = 'number';
  lowerInput.min = '0';
  lowerInput.max = '100';
  lowerInput.step = '1';
  lowerInput.value = selection.params.lowerPct.toString();
  lowerInput.className = 'tree-input';
  lowerInput.addEventListener('change', (e) => {
    const value = parseFloat((e.target as HTMLInputElement).value);
    if (!isNaN(value) && value >= 0 && value <= 100) {
      dispatch({
        type: 'SET_SELECTION_PARAM',
        payload: { layerId, selectionIndex, param: 'lowerPct', value }
      });
    }
  });

  lowerInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0 && value <= 100) {
        dispatch({
          type: 'SET_SELECTION_PARAM',
          payload: { layerId, selectionIndex, param: 'lowerPct', value }
        });
      }
    }
  });
  lowerRow.appendChild(lowerInput);
  container.appendChild(lowerRow);

  // Upper percentile parameter row
  const upperRow = document.createElement('div');
  upperRow.className = 'parameter-row';

  const upperLabel = document.createElement('label');
  upperLabel.textContent = 'Upper Pct:';
  upperLabel.className = 'tree-label';
  upperRow.appendChild(upperLabel);

  const upperInput = document.createElement('input');
  upperInput.type = 'number';
  upperInput.min = '0';
  upperInput.max = '100';
  upperInput.step = '1';
  upperInput.value = selection.params.upperPct.toString();
  upperInput.className = 'tree-input';
  upperInput.addEventListener('change', (e) => {
    const value = parseFloat((e.target as HTMLInputElement).value);
    if (!isNaN(value) && value >= 0 && value <= 100) {
      dispatch({
        type: 'SET_SELECTION_PARAM',
        payload: { layerId, selectionIndex, param: 'upperPct', value }
      });
    }
  });

  upperInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0 && value <= 100) {
        dispatch({
          type: 'SET_SELECTION_PARAM',
          payload: { layerId, selectionIndex, param: 'upperPct', value }
        });
      }
    }
  });
  upperRow.appendChild(upperInput);
  container.appendChild(upperRow);

  // Hint text
  const hint = document.createElement('div');
  hint.className = 'selection-description';
  hint.textContent = '0–10 selects smallest 10%, 90–100 selects largest 10%';
  container.appendChild(hint);
}

// Phase 5: Viewer overlay for interactive tools
let activeBoxTarget: { layerId: string; selectionIndex: number } | null = null;
let isDragging = false;
let dragStartSvgPoint: { x: number; y: number } | null = null;
let dragCurrentSvgPoint: { x: number; y: number } | null = null;

// Track active box tool buttons for direct updates
let activeBoxButtons: Map<string, HTMLButtonElement> = new Map();

function updateBoxToolButtons(): void {
  activeBoxButtons.forEach((button, key) => {
    const [layerId, selectionIndexStr] = key.split(':');
    const selectionIndex = parseInt(selectionIndexStr);

    const isActive = activeBoxTarget &&
      activeBoxTarget.layerId === layerId &&
      activeBoxTarget.selectionIndex === selectionIndex;

    if (isActive) {
      button.textContent = 'Drawing...';
      button.style.backgroundColor = '#007bff';
      button.style.color = 'white';
    } else {
      button.textContent = 'Draw Box';
      button.style.backgroundColor = '';
      button.style.color = '';
    }
  });
}

function addViewerOverlay(container: HTMLElement, dispatch: (action: Action) => void): void {
  const svgElement = container.querySelector('svg');
  if (!svgElement) {
    console.log('No SVG element found in container');
    return;
  }

      console.log('SVG element found:', svgElement, 'is in DOM:', document.contains(svgElement));
  const viewBox = svgElement.getAttribute('viewBox');
  console.log('SVG viewBox:', viewBox);
  console.log('SVG dimensions:', svgElement.clientWidth, 'x', svgElement.clientHeight);
  console.log('SVG getBBox:', svgElement.getBBox());
  const ctm = svgElement.getScreenCTM();
  console.log('SVG getScreenCTM:', ctm);
  if (ctm) {
    console.log('CTM matrix:', ctm.a, ctm.b, ctm.c, ctm.d, ctm.e, ctm.f);
    console.log('CTM translation (e,f):', ctm.e, ctm.f);
    console.log('CTM scale (a,d):', ctm.a, ctm.d);
    // Check if Y is flipped (d < 0 means Y increases upward)
    console.log('Y axis direction:', ctm.d >= 0 ? 'increases downward (normal)' : 'increases upward (flipped)');
  }

  // Check SVG positioning
  const svgRect = svgElement.getBoundingClientRect();
  console.log('SVG screen position:', 'left=', svgRect.left, 'top=', svgRect.top, 'width=', svgRect.width, 'height=', svgRect.height);

  // Create overlay DIV for drawing tools (not SVG, to avoid coordinate issues)
  const overlayDiv = document.createElement('div');
  overlayDiv.classList.add('viewer-overlay');
  overlayDiv.style.cssText = `
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 10;
    background: transparent;
  `;

  console.log('Created overlay div:', overlayDiv);
  console.log('Container dimensions:', container.clientWidth, 'x', container.clientHeight);
  console.log('Overlay initial pointer-events:', overlayDiv.style.pointerEvents);

  // Add rectangle for drawing feedback (using DIV instead of SVG)
  const drawRect = document.createElement('div');
  drawRect.style.cssText = `
    position: absolute;
    border: 2px dashed #007bff;
    background: transparent;
    display: none;
    pointer-events: none;
  `;
  overlayDiv.appendChild(drawRect);

  container.style.position = 'relative';
  container.appendChild(overlayDiv);

  // Event listeners for box drawing - use document-level events for reliability
  const handlePointerDown = (e: PointerEvent) => {
    console.log('Document pointer down event received, activeBoxTarget:', activeBoxTarget);
    if (!activeBoxTarget) return;

    console.log('Pointer down - starting box draw at screen:', e.clientX, e.clientY);
    e.preventDefault();
    isDragging = true;

    console.log('Pointer down - screen coords:', e.clientX, e.clientY);
    const svgPoint = screenToSvgPoint(svgElement, e.clientX, e.clientY);
    console.log('Pointer down - SVG point:', svgPoint);
    console.log('SVG viewBox for reference:', svgElement.getAttribute('viewBox'));
    dragStartSvgPoint = { ...svgPoint }; // Clone to avoid reference issues
    dragCurrentSvgPoint = { ...svgPoint }; // Clone to avoid reference issues

    updateDrawRect(drawRect, container);
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (!isDragging || !activeBoxTarget) return;

    console.log('Document pointer move - screen:', e.clientX, e.clientY);
    e.preventDefault();

    const svgPoint = screenToSvgPoint(svgElement, e.clientX, e.clientY);
    console.log('Pointer move - SVG point:', svgPoint);
    dragCurrentSvgPoint = { ...svgPoint }; // Clone to avoid reference issues

    updateDrawRect(drawRect, container);
  };

  const handlePointerUp = (e: PointerEvent) => {
    if (!isDragging || !activeBoxTarget) return;

    console.log('Document pointer up - finishing box draw');
    e.preventDefault();
    isDragging = false;

    // Capture the final drag points locally to avoid any global variable issues
    const finalStartPoint = dragStartSvgPoint ? { ...dragStartSvgPoint } : null;
    const finalCurrentPoint = dragCurrentSvgPoint ? { ...dragCurrentSvgPoint } : null;

    if (finalStartPoint && finalCurrentPoint) {
      // Create normalized rectangle - commented out duplicate
      // const rect = {
      //   x: Math.min(dragStartSvgPoint.x, dragCurrentSvgPoint.x),
      //   y: Math.min(dragStartSvgPoint.y, dragCurrentSvgPoint.y),
      //   w: Math.abs(dragCurrentSvgPoint.x - dragStartSvgPoint.x),
      //   h: Math.abs(dragCurrentSvgPoint.y - dragStartSvgPoint.y)
      // };

      console.log('About to calculate rectangle with local points:');
      console.log('start:', finalStartPoint);
      console.log('current:', finalCurrentPoint);

      // Check drag direction
      const yDiff = finalCurrentPoint!.y - finalStartPoint!.y;
      console.log('Drag direction - Y difference:', yDiff, yDiff > 0 ? '(dragged down)' : '(dragged up)');

      // Create normalized rectangle
      const rect = {
        x: Math.min(finalStartPoint!.x, finalCurrentPoint!.x),
        y: Math.min(finalStartPoint!.y, finalCurrentPoint!.y),
        w: Math.abs(finalCurrentPoint!.x - finalStartPoint!.x),
        h: Math.abs(finalCurrentPoint!.y - finalStartPoint!.y)
      };

      console.log('Created rectangle:', rect);
      console.log('Rectangle bounds: left=', rect.x, 'right=', rect.x + rect.w, 'top=', rect.y, 'bottom=', rect.y + rect.h);

      // Only save if rectangle has meaningful size (> 1e-6)
      console.log('Rectangle size check: w > 1e-6:', rect.w > 1e-6, 'h > 1e-6:', rect.h > 1e-6, 'activeBoxTarget exists:', !!activeBoxTarget);
      if (rect.w > 1e-6 && rect.h > 1e-6 && activeBoxTarget) {
        console.log('Saving rectangle to', activeBoxTarget, 'rect:', rect);

        // Create a copy of the rectangle to ensure it's serializable
        const rectToSave = {
          x: Number(rect.x),
          y: Number(rect.y),
          w: Number(rect.w),
          h: Number(rect.h)
        };

        console.log('Dispatching SET_SELECTION_PARAM with rect:', rectToSave);

        try {
          // Dispatch action to save rectangle
          dispatch({
            type: 'SET_SELECTION_PARAM',
            payload: {
              layerId: activeBoxTarget.layerId,
              selectionIndex: activeBoxTarget.selectionIndex,
              param: 'rect',
              value: rectToSave
            }
          });
          console.log('SET_SELECTION_PARAM dispatched successfully for rect:', rectToSave);
        } catch (error) {
          console.error('Error dispatching SET_SELECTION_PARAM:', error);
        }
      } else {
        console.log('Rectangle too small or no active target, not saving. rect:', rect, 'activeBoxTarget:', activeBoxTarget);
      }
    }

    // Hide drawing rect and reset
    drawRect.style.display = 'none';
    dragStartSvgPoint = null;
    dragCurrentSvgPoint = null;

    // Auto-deactivate tool after drawing
    activeBoxTarget = null;
    overlayDiv.style.pointerEvents = 'none';
    svgElement.style.pointerEvents = ''; // Re-enable SVG pointer events
    document.removeEventListener('pointermove', handlePointerMove);
    document.removeEventListener('pointerup', handlePointerUp);
    updateBoxToolButtons();
    console.log('Box tool deactivated');
  };

  // Attach event listeners to overlay for initial capture, then move to document
  overlayDiv.addEventListener('pointerdown', (e) => {
    if (!activeBoxTarget) return;
    e.preventDefault();

    // Start listening on document for the drag
    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerup', handlePointerUp);

    handlePointerDown(e);
  });
}

function updateDrawRect(rectElement: HTMLElement, container: HTMLElement): void {
  if (!dragStartSvgPoint || !dragCurrentSvgPoint) return;

  // Convert SVG coordinates back to screen coordinates for the DIV overlay
  const svgElement = container.querySelector('svg') as SVGSVGElement;
  if (!svgElement) return;

  const startScreen = svgToScreenPoint(svgElement, dragStartSvgPoint);
  const currentScreen = svgToScreenPoint(svgElement, dragCurrentSvgPoint);

  const x = Math.min(startScreen.x, currentScreen.x);
  const y = Math.min(startScreen.y, currentScreen.y);
  const w = Math.abs(currentScreen.x - startScreen.x);
  const h = Math.abs(currentScreen.y - startScreen.y);

  rectElement.style.left = x + 'px';
  rectElement.style.top = y + 'px';
  rectElement.style.width = w + 'px';
  rectElement.style.height = h + 'px';
  rectElement.style.display = 'block';
}

function svgToScreenPoint(svgElement: SVGSVGElement, svgPoint: { x: number; y: number }): { x: number; y: number } {
  const pt = svgElement.createSVGPoint();
  pt.x = svgPoint.x;
  pt.y = svgPoint.y;
  const ctm = svgElement.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };

  const screenPoint = pt.matrixTransform(ctm);

  // Get the SVG container position for correct relative positioning
  const svgContainer = document.querySelector('#svg-container') as HTMLElement;
  if (svgContainer) {
    const containerRect = svgContainer.getBoundingClientRect();
    const relativePoint = {
      x: screenPoint.x - containerRect.left,
      y: screenPoint.y - containerRect.top
    };
    console.log('svgToScreenPoint: SVG(', svgPoint.x.toFixed(2), ',', svgPoint.y.toFixed(2), ') -> screen(', screenPoint.x.toFixed(2), ',', screenPoint.y.toFixed(2), ') -> relative(', relativePoint.x.toFixed(2), ',', relativePoint.y.toFixed(2), ')');
    return relativePoint;
  }

  // Fallback
  const overlay = document.querySelector('.viewer-overlay') as HTMLElement;
  if (overlay) {
    const overlayRect = overlay.getBoundingClientRect();
    return {
      x: screenPoint.x - overlayRect.left,
      y: screenPoint.y - overlayRect.top
    };
  }

  return { x: screenPoint.x, y: screenPoint.y };
}

function screenToSvgPoint(svgElement: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } {
  const pt = svgElement.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = svgElement.getScreenCTM();

  if (!ctm) return { x: 0, y: 0 };

  const svgPoint = pt.matrixTransform(ctm.inverse());

  // Check if Y needs to be flipped based on CTM
  let finalY = svgPoint.y;
  if (ctm.d < 0) {
    // Y increases upward in SVG coordinates, flip it
    const viewBox = svgElement.viewBox.baseVal;
    if (viewBox.height > 0) {
      finalY = viewBox.height - svgPoint.y;
      console.log('Y flipped from', svgPoint.y, 'to', finalY, '(viewBox height:', viewBox.height, ')');
    }
  }

  return { x: svgPoint.x, y: finalY };
}

function renderBoxSelectionParams(
  container: HTMLElement,
  layerId: string,
  selectionIndex: number,
  selection: SelectionNode & { type: 'box' },
  _dispatch: (action: Action) => void
): void {
  const buttonKey = `${layerId}:${selectionIndex}`;

  // Activate box tool button
  const activateBtn = document.createElement('button');
  activateBtn.textContent = activeBoxTarget &&
    activeBoxTarget.layerId === layerId &&
    activeBoxTarget.selectionIndex === selectionIndex
    ? 'Drawing...' : 'Draw Box';
  activateBtn.className = 'tree-button';
  activateBtn.style.marginBottom = '8px';

  // Visual feedback for active tool
  const isActive = activeBoxTarget &&
    activeBoxTarget.layerId === layerId &&
    activeBoxTarget.selectionIndex === selectionIndex;
  if (isActive) {
    activateBtn.style.backgroundColor = '#007bff';
    activateBtn.style.color = 'white';
  }

  // Register button for direct updates
  activeBoxButtons.set(buttonKey, activateBtn);

  activateBtn.addEventListener('click', () => {
    const currentlyActive = activeBoxTarget &&
      activeBoxTarget.layerId === layerId &&
      activeBoxTarget.selectionIndex === selectionIndex;

    if (currentlyActive) {
      // Deactivate tool
      activeBoxTarget = null;
      const overlay = document.querySelector('.viewer-overlay') as HTMLElement;
      const svgElement = document.querySelector('#svg-container svg') as SVGSVGElement;
      if (overlay) {
        overlay.style.pointerEvents = 'none';
        if (svgElement) {
          svgElement.style.pointerEvents = ''; // Re-enable SVG pointer events
        }
        console.log('Box tool deactivated');
      }
      updateBoxToolButtons();
    } else {
      // Deactivate any other active box tool first
      if (activeBoxTarget) {
        activeBoxTarget = null;
        updateBoxToolButtons();
      }

      // Activate tool
      activeBoxTarget = { layerId, selectionIndex };
      const overlay = document.querySelector('.viewer-overlay') as HTMLElement;
      const svgElement = document.querySelector('#svg-container svg') as SVGSVGElement;
      if (overlay) {
        overlay.style.pointerEvents = 'auto';
        if (svgElement) {
          svgElement.style.pointerEvents = 'none'; // Disable SVG pointer events
        }
        console.log('Box tool activated for', layerId, selectionIndex);
        console.log('Overlay pointer-events set to:', overlay.style.pointerEvents);
        console.log('SVG pointer-events set to:', svgElement?.style.pointerEvents);
        updateBoxToolButtons();
      } else {
        console.warn('No overlay found - make sure SVG is loaded first');
        alert('Please load an SVG file first before using the box tool.');
      }
    }
  });
  container.appendChild(activateBtn);

  // Display current rect values
  if (selection.params.rect) {
    const rect = selection.params.rect;
    console.log('Box selection params - displaying saved rectangle:', rect, 'selection:', selection);
    const rectDisplay = document.createElement('div');
    rectDisplay.className = 'selection-description';
    rectDisplay.textContent = `Rectangle: x=${rect.x.toFixed(1)}, y=${rect.y.toFixed(1)}, w=${rect.w.toFixed(1)}, h=${rect.h.toFixed(1)}`;
    container.appendChild(rectDisplay);
  } else {
    console.log('Box selection params - no rectangle defined for selection:', selection);
    const noRectDisplay = document.createElement('div');
    noRectDisplay.className = 'selection-description';
    noRectDisplay.textContent = 'No rectangle defined (will select nothing)';
    container.appendChild(noRectDisplay);
  }
}

function renderProcessNode(layer: Layer, state: DocumentState, dispatch: (action: Action) => void): HTMLElement {
  const node = createTreeNode('Process', `layer:${layer.id}:process`, 2, state.ui.expandedKeys[`layer:${layer.id}:process`]);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: `layer:${layer.id}:process` }));

  const content = node.querySelector('.tree-node-content')!;

  // Blend mode controls at the top
  const blendRow = document.createElement('div');
  blendRow.className = 'parameter-row';

  const blendLabel = document.createElement('label');
  blendLabel.textContent = 'Blend:';
  blendLabel.className = 'tree-label';
  blendRow.appendChild(blendLabel);

  const blendSelect = document.createElement('select');
  blendSelect.className = 'tree-select';
  const blendModes = [
    'normal', 'darken', 'multiply', 'colorBurn', 'linearBurn',
    'lighten', 'screen', 'colorDodge', 'linearDodge', 'overlay',
    'softLight', 'hardLight', 'vividLight', 'linearLight', 'pinLight',
    'hardMix', 'hue', 'difference', 'exclusion', 'subtract', 'divide'
  ];
  blendModes.forEach(mode => {
    const option = document.createElement('option');
    option.value = mode;
    option.textContent = mode;
    option.selected = layer.blendMode === mode;
    blendSelect.appendChild(option);
  });
  blendSelect.addEventListener('change', (e) => {
    dispatch({ type: 'SET_LAYER_BLEND_MODE', payload: { layerId: layer.id, blendMode: (e.target as HTMLSelectElement).value as BlendMode } });
  });
  blendRow.appendChild(blendSelect);
  content.appendChild(blendRow);

  // Mix control
  const mixRow = document.createElement('div');
  mixRow.className = 'parameter-row';

  const mixLabel = document.createElement('label');
  mixLabel.textContent = 'Mix:';
  mixLabel.className = 'tree-label';
  mixRow.appendChild(mixLabel);

  const mixInput = document.createElement('input');
  mixInput.type = 'number';
  mixInput.min = '0';
  mixInput.max = '1';
  mixInput.step = '0.01';
  mixInput.value = layer.mix.toString();
  mixInput.className = 'tree-input';
  mixInput.addEventListener('change', (e) => {
    const value = parseFloat((e.target as HTMLInputElement).value);
    if (!isNaN(value)) {
      dispatch({ type: 'SET_LAYER_MIX', payload: { layerId: layer.id, mix: value } });
    }
  });
  mixRow.appendChild(mixInput);
  content.appendChild(mixRow);

  // Process type dropdown
  const typeRow = document.createElement('div');
  typeRow.className = 'parameter-row';

  const typeLabel = document.createElement('label');
  typeLabel.textContent = 'Type:';
  typeLabel.className = 'tree-label';
  typeRow.appendChild(typeLabel);

  const typeSelect = document.createElement('select');
  typeSelect.className = 'tree-select';
  const processTypes = ['fillSolid', 'stroke', 'fillFromImage', 'fillVariations', 'hatch', 'dots', 'gradient', 'symbolOnNodes'];
  processTypes.forEach(type => {
    const option = document.createElement('option');
    option.value = type;
    option.textContent = type;
    option.selected = layer.process.type === type;
    typeSelect.appendChild(option);
  });
  typeSelect.addEventListener('change', (e) => {
    dispatch({
      type: 'SET_PROCESS_TYPE',
      payload: { layerId: layer.id, processType: (e.target as HTMLSelectElement).value as ProcessNode['type'] }
    });
  });
  typeRow.appendChild(typeSelect);
  content.appendChild(typeRow);

  // Parameter controls based on process type
  if (layer.process.type === 'fillSolid') {
    const params = layer.process.params as { color: string; usePalette: boolean; paletteIndex: number; tint: boolean };
    const palette = state.globals.palette;

    const usePaletteRow = document.createElement('div');
    usePaletteRow.className = 'parameter-row';

    const usePaletteLabel = document.createElement('label');
    usePaletteLabel.textContent = 'Use palette:';
    usePaletteLabel.className = 'tree-label';
    usePaletteRow.appendChild(usePaletteLabel);

    const usePaletteCheckbox = document.createElement('input');
    usePaletteCheckbox.type = 'checkbox';
    usePaletteCheckbox.checked = params.usePalette;
    usePaletteCheckbox.className = 'tree-checkbox';
    usePaletteCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'usePalette', value: enabled }
      });
    });
    usePaletteRow.appendChild(usePaletteCheckbox);
    content.appendChild(usePaletteRow);

    const tintRow = document.createElement('div');
    tintRow.className = 'parameter-row';

    const tintLabel = document.createElement('label');
    tintLabel.textContent = 'Tint:';
    tintLabel.className = 'tree-label';
    tintRow.appendChild(tintLabel);

    const tintCheckbox = document.createElement('input');
    tintCheckbox.type = 'checkbox';
    tintCheckbox.checked = params.tint;
    tintCheckbox.className = 'tree-checkbox';
    tintCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'tint', value: enabled }
      });
    });
    tintRow.appendChild(tintCheckbox);
    content.appendChild(tintRow);

    if (params.usePalette) {
      const paletteRow = document.createElement('div');
      paletteRow.className = 'parameter-row';

      const paletteLabel = document.createElement('label');
      paletteLabel.textContent = 'Color:';
      paletteLabel.className = 'tree-label';
      paletteRow.appendChild(paletteLabel);

      const select = createPaletteSelect(palette, params.paletteIndex, (nextIndex) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'paletteIndex', value: nextIndex }
        });
      });
      paletteRow.appendChild(select);
      content.appendChild(paletteRow);
    } else {
      const colorRow = document.createElement('div');
      colorRow.className = 'parameter-row';

      const colorLabel = document.createElement('label');
      colorLabel.textContent = 'Color:';
      colorLabel.className = 'tree-label';
      colorRow.appendChild(colorLabel);

      // Custom color picker that stays open
      const colorButton = document.createElement('button');
      colorButton.className = 'color-picker-button';
      colorButton.style.cssText = `
        background: ${params.color};
        border: 1px solid #ccc;
        border-radius: 3px;
        width: 30px;
        height: 20px;
        cursor: pointer;
        display: inline-block;
        position: relative;
      `;
      colorButton.title = 'Click to open color picker';

      // Color input positioned over the button
      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.value = params.color;
      colorInput.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 30px;
        height: 20px;
        opacity: 0;
        cursor: pointer;
        border: none;
      `;
      colorInput.className = 'tree-input color-input';

      const updateColor = (newColor: string) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'color', value: newColor }
        });
        // Update button and swatch preview
        colorButton.style.background = newColor;
        colorInput.value = newColor;
      };

      colorInput.addEventListener('input', (e) => {
        const newColor = (e.target as HTMLInputElement).value;
        updateColor(newColor);
      });

      // Close picker when clicking outside
      const handleOutsideClick = (e: MouseEvent) => {
        if (!colorButton.contains(e.target as Node)) {
          document.removeEventListener('click', handleOutsideClick);
        }
      };

      colorInput.addEventListener('focus', () => {
        // Listen for outside clicks to close
        setTimeout(() => document.addEventListener('click', handleOutsideClick), 10);
      });

      colorButton.appendChild(colorInput);
      colorRow.appendChild(colorButton);
      content.appendChild(colorRow);
    }
  } else if (layer.process.type === 'stroke') {
    const params = layer.process.params as { width: number; color: string; usePalette: boolean; paletteIndex: number };
    const palette = state.globals.palette;

    const widthRow = document.createElement('div');
    widthRow.className = 'parameter-row';

    const widthLabel = document.createElement('label');
    widthLabel.textContent = 'Width:';
    widthLabel.className = 'tree-label';
    widthRow.appendChild(widthLabel);

    const widthInput = document.createElement('input');
    widthInput.type = 'number';
    widthInput.min = '0';
    widthInput.step = '0.1';
    widthInput.value = layer.process.params.width.toString();
    widthInput.className = 'tree-input';
    widthInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value)) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'width', value: value }
        });
      }
    });

    widthInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const value = parseFloat((e.target as HTMLInputElement).value);
        if (!isNaN(value)) {
          dispatch({
            type: 'SET_PROCESS_PARAM',
            payload: { layerId: layer.id, param: 'width', value: value }
          });
        }
      }
    });
    widthRow.appendChild(widthInput);
    content.appendChild(widthRow);

    const usePaletteRow = document.createElement('div');
    usePaletteRow.className = 'parameter-row';

    const usePaletteLabel = document.createElement('label');
    usePaletteLabel.textContent = 'Use palette:';
    usePaletteLabel.className = 'tree-label';
    usePaletteRow.appendChild(usePaletteLabel);

    const usePaletteCheckbox = document.createElement('input');
    usePaletteCheckbox.type = 'checkbox';
    usePaletteCheckbox.checked = params.usePalette;
    usePaletteCheckbox.className = 'tree-checkbox';
    usePaletteCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'usePalette', value: enabled }
      });
    });
    usePaletteRow.appendChild(usePaletteCheckbox);
    content.appendChild(usePaletteRow);

    const colorRow = document.createElement('div');
    colorRow.className = 'parameter-row';

    const colorLabel = document.createElement('label');
    colorLabel.textContent = 'Color:';
    colorLabel.className = 'tree-label';
    colorRow.appendChild(colorLabel);

    if (params.usePalette) {
      const select = createPaletteSelect(palette, params.paletteIndex, (nextIndex) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'paletteIndex', value: nextIndex }
        });
      });
      colorRow.appendChild(select);
    } else {
      const colorButton = document.createElement('button');
      colorButton.className = 'color-picker-button';
      colorButton.style.cssText = `
        background: ${params.color};
        border: 1px solid #ccc;
        border-radius: 3px;
        width: 30px;
        height: 20px;
        cursor: pointer;
        display: inline-block;
        position: relative;
      `;
      colorButton.title = 'Click to open color picker';

      const colorInput = document.createElement('input');
      colorInput.type = 'color';
      colorInput.value = params.color;
      colorInput.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 30px;
        height: 20px;
        opacity: 0;
        cursor: pointer;
        border: none;
      `;
      colorInput.className = 'tree-input color-input';

      const updateColor = (newColor: string) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'color', value: newColor }
        });
        colorButton.style.background = newColor;
        colorInput.value = newColor;
      };

      colorInput.addEventListener('input', (e) => {
        const newColor = (e.target as HTMLInputElement).value;
        updateColor(newColor);
      });

      const handleOutsideClick = (e: MouseEvent) => {
        if (!colorButton.contains(e.target as Node)) {
          document.removeEventListener('click', handleOutsideClick);
        }
      };

      colorInput.addEventListener('focus', () => {
        setTimeout(() => document.addEventListener('click', handleOutsideClick), 10);
      });

      colorButton.appendChild(colorInput);
      colorRow.appendChild(colorButton);
    }

    content.appendChild(colorRow);
  } else if (layer.process.type === 'fillFromImage') {
    const params = layer.process.params as { tint: boolean };

    const tintRow = document.createElement('div');
    tintRow.className = 'parameter-row';

    const tintLabel = document.createElement('label');
    tintLabel.textContent = 'Tint:';
    tintLabel.className = 'tree-label';
    tintRow.appendChild(tintLabel);

    const tintCheckbox = document.createElement('input');
    tintCheckbox.type = 'checkbox';
    tintCheckbox.checked = params.tint;
    tintCheckbox.className = 'tree-checkbox';
    tintCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'tint', value: enabled }
      });
    });
    tintRow.appendChild(tintCheckbox);
    content.appendChild(tintRow);

    // Image drop zone
    const imageRow = document.createElement('div');
    imageRow.className = 'parameter-row';

    const imageLabel = document.createElement('label');
    imageLabel.textContent = 'Image:';
    imageLabel.className = 'tree-label';
    imageRow.appendChild(imageLabel);

    // Drop zone container
    const dropZone = document.createElement('div');
    dropZone.className = 'image-drop-zone';
    dropZone.style.cssText = `
      border: 2px dashed #ccc;
      border-radius: 4px;
      padding: 20px;
      text-align: center;
      cursor: pointer;
      background: #f9f9f9;
      margin-top: 8px;
      min-height: 60px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    `;

    // Preview image (if exists)
    if (layer.process.params.imageDataUrl) {
      const previewImg = document.createElement('img');
      previewImg.src = layer.process.params.imageDataUrl;
      previewImg.style.cssText = `
        max-width: 100px;
        max-height: 60px;
        object-fit: contain;
        margin-bottom: 8px;
      `;
      dropZone.appendChild(previewImg);
    }

    // Drop zone text
    const dropText = document.createElement('div');
    dropText.textContent = layer.process.params.imageDataUrl ? 'Drop new image or click to choose' : 'Drop image here or click to choose';
    dropText.style.cssText = `
      font-size: 12px;
      color: #666;
      pointer-events: none;
    `;
    dropZone.appendChild(dropText);

    // Hidden file input
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';

    // File reading function
    const readFile = (file: File) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target!.result as string;
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'imageDataUrl', value: dataUrl }
        });
      };
      reader.readAsDataURL(file);
    };

    // Click handler
    dropZone.addEventListener('click', () => {
      fileInput.click();
    });

    fileInput.addEventListener('change', (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        readFile(file);
      }
    });

    // Drag and drop handlers
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.style.borderColor = '#007bff';
      dropZone.style.backgroundColor = '#e7f3ff';
    });

    dropZone.addEventListener('dragleave', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.style.borderColor = '#ccc';
      dropZone.style.backgroundColor = '#f9f9f9';
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropZone.style.borderColor = '#ccc';
      dropZone.style.backgroundColor = '#f9f9f9';

      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        const file = files[0];
        if (file.type.startsWith('image/')) {
          readFile(file);
        }
      }
    });

    imageRow.appendChild(dropZone);
    imageRow.appendChild(fileInput);
    content.appendChild(imageRow);
  } else if (layer.process.type === 'fillVariations') {
    const params = layer.process.params as {
      seed: number;
      c1: string;
      c2: string;
      c3: string | null;
      c4: string | null;
      usePalette: boolean;
      i1: number;
      i2: number;
      i3: number | null;
      i4: number | null;
      tint: boolean;
    };
    const palette = state.globals.palette;

    const seedRow = document.createElement('div');
    seedRow.className = 'parameter-row';

    const seedLabel = document.createElement('label');
    seedLabel.textContent = 'Seed:';
    seedLabel.className = 'tree-label';
    seedRow.appendChild(seedLabel);

    const seedInput = document.createElement('input');
    seedInput.type = 'number';
    seedInput.value = params.seed.toString();
    seedInput.className = 'tree-input';
    seedInput.addEventListener('change', (e) => {
      const value = parseInt((e.target as HTMLInputElement).value);
      if (!isNaN(value)) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'seed', value }
        });
      }
    });
    seedRow.appendChild(seedInput);
    content.appendChild(seedRow);

    const usePaletteRow = document.createElement('div');
    usePaletteRow.className = 'parameter-row';

    const usePaletteLabel = document.createElement('label');
    usePaletteLabel.textContent = 'Use palette:';
    usePaletteLabel.className = 'tree-label';
    usePaletteRow.appendChild(usePaletteLabel);

    const usePaletteCheckbox = document.createElement('input');
    usePaletteCheckbox.type = 'checkbox';
    usePaletteCheckbox.checked = params.usePalette;
    usePaletteCheckbox.className = 'tree-checkbox';
    usePaletteCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'usePalette', value: enabled }
      });
    });
    usePaletteRow.appendChild(usePaletteCheckbox);
    content.appendChild(usePaletteRow);

    const tintRow = document.createElement('div');
    tintRow.className = 'parameter-row';

    const tintLabel = document.createElement('label');
    tintLabel.textContent = 'Tint:';
    tintLabel.className = 'tree-label';
    tintRow.appendChild(tintLabel);

    const tintCheckbox = document.createElement('input');
    tintCheckbox.type = 'checkbox';
    tintCheckbox.checked = params.tint;
    tintCheckbox.className = 'tree-checkbox';
    tintCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'tint', value: enabled }
      });
    });
    tintRow.appendChild(tintCheckbox);
    content.appendChild(tintRow);

    if (params.usePalette) {
      const paletteKeys = ['i1', 'i2', 'i3', 'i4'] as const;
      paletteKeys.forEach((key, index) => {
        const row = document.createElement('div');
        row.className = 'parameter-row';

        const label = document.createElement('label');
        label.textContent = `${key.toUpperCase()}:`;
        label.className = 'tree-label';
        row.appendChild(label);

        const currentIndex = params[key];
        const allowUnset = index >= 2;

        if (currentIndex === null && allowUnset) {
          const addBtn = document.createElement('button');
          addBtn.textContent = '+';
          addBtn.className = 'tree-button';
          addBtn.title = 'Add this color';
          addBtn.addEventListener('click', () => {
            dispatch({
              type: 'SET_PROCESS_PARAM',
              payload: { layerId: layer.id, param: key, value: 0 }
            });
          });
          row.appendChild(addBtn);
        } else {
          const indexValue = currentIndex === null ? 0 : currentIndex;
          const select = createPaletteSelect(palette, indexValue, (nextIndex) => {
            dispatch({
              type: 'SET_PROCESS_PARAM',
              payload: { layerId: layer.id, param: key, value: nextIndex }
            });
          });
          row.appendChild(select);

          if (allowUnset) {
            const unsetBtn = document.createElement('button');
            unsetBtn.textContent = '×';
            unsetBtn.className = 'tree-button';
            unsetBtn.style.marginLeft = '4px';
            unsetBtn.title = 'Unset this color';
            unsetBtn.addEventListener('click', () => {
              dispatch({
                type: 'SET_PROCESS_PARAM',
                payload: { layerId: layer.id, param: key, value: null }
              });
            });
            row.appendChild(unsetBtn);
          }
        }

        content.appendChild(row);
      });
    } else {
      const colors = ['c1', 'c2', 'c3', 'c4'] as const;
      colors.forEach((colorKey, index) => {
        const colorRow = document.createElement('div');
        colorRow.className = 'parameter-row';

        const colorLabel = document.createElement('label');
        colorLabel.textContent = `${colorKey.toUpperCase()}:`;
        colorLabel.className = 'tree-label';
        colorRow.appendChild(colorLabel);

        const currentColor = params[colorKey];

        if (currentColor) {
          // Custom color picker that stays open
          const colorButton = document.createElement('button');
          colorButton.className = 'color-picker-button';
          colorButton.style.cssText = `
            background: ${currentColor};
            border: 1px solid #ccc;
            border-radius: 3px;
            width: 30px;
            height: 20px;
            cursor: pointer;
            display: inline-block;
            position: relative;
          `;
          colorButton.title = 'Click to open color picker';

          // Color input positioned over the button
          const colorInput = document.createElement('input');
          colorInput.type = 'color';
          colorInput.value = currentColor;
          colorInput.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            width: 30px;
            height: 20px;
            opacity: 0;
            cursor: pointer;
            border: none;
          `;
          colorInput.className = 'tree-input color-input';

          const updateColor = (newColor: string) => {
            dispatch({
              type: 'SET_PROCESS_PARAM',
              payload: { layerId: layer.id, param: colorKey, value: newColor }
            });
            // Update button preview
            colorButton.style.background = newColor;
            colorInput.value = newColor;
          };

          colorInput.addEventListener('input', (e) => {
            const newColor = (e.target as HTMLInputElement).value;
            updateColor(newColor);
          });

          // Close picker when clicking outside
          const handleOutsideClick = (e: MouseEvent) => {
            if (!colorButton.contains(e.target as Node)) {
              document.removeEventListener('click', handleOutsideClick);
            }
          };

          colorInput.addEventListener('focus', () => {
            // Listen for outside clicks to close
            setTimeout(() => document.addEventListener('click', handleOutsideClick), 10);
          });

          colorButton.appendChild(colorInput);
          colorRow.appendChild(colorButton);

          // Unset button (except for c1, c2 which are required)
          if (index >= 2) {
            const unsetBtn = document.createElement('button');
            unsetBtn.textContent = '×';
            unsetBtn.className = 'tree-button';
            unsetBtn.style.marginLeft = '4px';
            unsetBtn.title = 'Unset this color';
            unsetBtn.addEventListener('click', () => {
              dispatch({
                type: 'SET_PROCESS_PARAM',
                payload: { layerId: layer.id, param: colorKey, value: null }
              });
            });
            colorRow.appendChild(unsetBtn);
          }
        } else {
          // Add button for unset optional colors
          if (index >= 2) {
            const addBtn = document.createElement('button');
            addBtn.textContent = '+';
            addBtn.className = 'tree-button';
            addBtn.title = 'Add this color';
            addBtn.addEventListener('click', () => {
              dispatch({
                type: 'SET_PROCESS_PARAM',
                payload: { layerId: layer.id, param: colorKey, value: '#ffffff' }
              });
            });
            colorRow.appendChild(addBtn);
          }
        }

        content.appendChild(colorRow);
      });
    }
  } else if (layer.process.type === 'symbolOnNodes') {
    const params = layer.process.params as {
      symbolType: 'circle' | 'square' | 'triangle' | 'hexagon';
      scale: number;
      strokeWidth: number;
      strokeColor: string;
      fillColor: string;
      noFill: boolean;
      usePalette: boolean;
      strokePaletteIndex: number;
      fillPaletteIndex: number;
    };
    const palette = state.globals.palette;

    const symbolRow = document.createElement('div');
    symbolRow.className = 'parameter-row';

    const symbolLabel = document.createElement('label');
    symbolLabel.textContent = 'Symbol:';
    symbolLabel.className = 'tree-label';
    symbolRow.appendChild(symbolLabel);

    const symbolSelect = document.createElement('select');
    symbolSelect.className = 'tree-select';
    ['circle', 'square', 'triangle', 'hexagon'].forEach(type => {
      const option = document.createElement('option');
      option.value = type;
      option.textContent = type;
      option.selected = params.symbolType === type;
      symbolSelect.appendChild(option);
    });
    symbolSelect.addEventListener('change', (e) => {
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'symbolType', value: (e.target as HTMLSelectElement).value }
      });
    });
    symbolRow.appendChild(symbolSelect);
    content.appendChild(symbolRow);

    const scaleRow = document.createElement('div');
    scaleRow.className = 'parameter-row';

    const scaleLabel = document.createElement('label');
    scaleLabel.textContent = 'Scale:';
    scaleLabel.className = 'tree-label';
    scaleRow.appendChild(scaleLabel);

    const scaleInput = document.createElement('input');
    scaleInput.type = 'number';
    scaleInput.min = '0.1';
    scaleInput.step = '0.1';
    scaleInput.value = params.scale.toString();
    scaleInput.className = 'tree-input';
    scaleInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value > 0) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'scale', value }
        });
      }
    });
    scaleRow.appendChild(scaleInput);
    content.appendChild(scaleRow);

    const strokeWidthRow = document.createElement('div');
    strokeWidthRow.className = 'parameter-row';

    const strokeWidthLabel = document.createElement('label');
    strokeWidthLabel.textContent = 'Stroke Width:';
    strokeWidthLabel.className = 'tree-label';
    strokeWidthRow.appendChild(strokeWidthLabel);

    const strokeWidthInput = document.createElement('input');
    strokeWidthInput.type = 'number';
    strokeWidthInput.min = '0';
    strokeWidthInput.step = '0.1';
    strokeWidthInput.value = params.strokeWidth.toString();
    strokeWidthInput.className = 'tree-input';
    strokeWidthInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'strokeWidth', value }
        });
      }
    });
    strokeWidthRow.appendChild(strokeWidthInput);
    content.appendChild(strokeWidthRow);

    const noFillRow = document.createElement('div');
    noFillRow.className = 'parameter-row';

    const noFillLabel = document.createElement('label');
    noFillLabel.textContent = 'No Fill:';
    noFillLabel.className = 'tree-label';
    noFillRow.appendChild(noFillLabel);

    const noFillCheckbox = document.createElement('input');
    noFillCheckbox.type = 'checkbox';
    noFillCheckbox.checked = params.noFill;
    noFillCheckbox.className = 'tree-checkbox';
    noFillCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'noFill', value: enabled }
      });
    });
    noFillRow.appendChild(noFillCheckbox);
    content.appendChild(noFillRow);

    const usePaletteRow = document.createElement('div');
    usePaletteRow.className = 'parameter-row';

    const usePaletteLabel = document.createElement('label');
    usePaletteLabel.textContent = 'Use palette:';
    usePaletteLabel.className = 'tree-label';
    usePaletteRow.appendChild(usePaletteLabel);

    const usePaletteCheckbox = document.createElement('input');
    usePaletteCheckbox.type = 'checkbox';
    usePaletteCheckbox.checked = params.usePalette;
    usePaletteCheckbox.className = 'tree-checkbox';
    usePaletteCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'usePalette', value: enabled }
      });
    });
    usePaletteRow.appendChild(usePaletteCheckbox);
    content.appendChild(usePaletteRow);

    const strokeRow = document.createElement('div');
    strokeRow.className = 'parameter-row';

    const strokeLabel = document.createElement('label');
    strokeLabel.textContent = 'Stroke:';
    strokeLabel.className = 'tree-label';
    strokeRow.appendChild(strokeLabel);

    if (params.usePalette) {
      const select = createPaletteSelect(palette, params.strokePaletteIndex, (nextIndex) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'strokePaletteIndex', value: nextIndex }
        });
      });
      strokeRow.appendChild(select);
    } else {
      const strokeButton = document.createElement('button');
      strokeButton.className = 'color-picker-button';
      strokeButton.style.cssText = `
        background: ${params.strokeColor};
        border: 1px solid #ccc;
        border-radius: 3px;
        width: 30px;
        height: 20px;
        cursor: pointer;
        display: inline-block;
        position: relative;
      `;
      strokeButton.title = 'Click to open color picker';

      const strokeInput = document.createElement('input');
      strokeInput.type = 'color';
      strokeInput.value = params.strokeColor;
      strokeInput.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 30px;
        height: 20px;
        opacity: 0;
        cursor: pointer;
        border: none;
      `;
      strokeInput.className = 'tree-input color-input';

      strokeInput.addEventListener('input', (e) => {
        const newColor = (e.target as HTMLInputElement).value;
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'strokeColor', value: newColor }
        });
        strokeButton.style.background = newColor;
        strokeInput.value = newColor;
      });

      const handleStrokeOutsideClick = (e: MouseEvent) => {
        if (!strokeButton.contains(e.target as Node)) {
          document.removeEventListener('click', handleStrokeOutsideClick);
        }
      };

      strokeInput.addEventListener('focus', () => {
        setTimeout(() => document.addEventListener('click', handleStrokeOutsideClick), 10);
      });

      strokeButton.appendChild(strokeInput);
      strokeRow.appendChild(strokeButton);
    }
    content.appendChild(strokeRow);

    const fillRow = document.createElement('div');
    fillRow.className = 'parameter-row';

    const fillLabel = document.createElement('label');
    fillLabel.textContent = 'Fill:';
    fillLabel.className = 'tree-label';
    fillRow.appendChild(fillLabel);

    if (!params.noFill) {
      if (params.usePalette) {
        const select = createPaletteSelect(palette, params.fillPaletteIndex, (nextIndex) => {
          dispatch({
            type: 'SET_PROCESS_PARAM',
            payload: { layerId: layer.id, param: 'fillPaletteIndex', value: nextIndex }
          });
        });
        fillRow.appendChild(select);
      } else {
        const fillButton = document.createElement('button');
        fillButton.className = 'color-picker-button';
        fillButton.style.cssText = `
          background: ${params.fillColor};
          border: 1px solid #ccc;
          border-radius: 3px;
          width: 30px;
          height: 20px;
          cursor: pointer;
          display: inline-block;
          position: relative;
        `;
        fillButton.title = 'Click to open color picker';

        const fillInput = document.createElement('input');
        fillInput.type = 'color';
        fillInput.value = params.fillColor;
        fillInput.style.cssText = `
          position: absolute;
          top: 0;
          left: 0;
          width: 30px;
          height: 20px;
          opacity: 0;
          cursor: pointer;
          border: none;
        `;
        fillInput.className = 'tree-input color-input';

        fillInput.addEventListener('input', (e) => {
          const newColor = (e.target as HTMLInputElement).value;
          dispatch({
            type: 'SET_PROCESS_PARAM',
            payload: { layerId: layer.id, param: 'fillColor', value: newColor }
          });
          fillButton.style.background = newColor;
          fillInput.value = newColor;
        });

        const handleFillOutsideClick = (e: MouseEvent) => {
          if (!fillButton.contains(e.target as Node)) {
            document.removeEventListener('click', handleFillOutsideClick);
          }
        };

        fillInput.addEventListener('focus', () => {
          setTimeout(() => document.addEventListener('click', handleFillOutsideClick), 10);
        });

        fillButton.appendChild(fillInput);
        fillRow.appendChild(fillButton);
      }
      content.appendChild(fillRow);
    }
  } else if (layer.process.type === 'hatch') {
    const params = layer.process.params as {
      spacing: number;
      lineWidth: number;
      angleDeg: number;
      strokeColor: string;
      fillColor: string;
      noFill: boolean;
      usePalette: boolean;
      strokePaletteIndex: number;
      fillPaletteIndex: number;
    };
    const palette = state.globals.palette;

    // Spacing input
    const spacingRow = document.createElement('div');
    spacingRow.className = 'parameter-row';

    const spacingLabel = document.createElement('label');
    spacingLabel.textContent = 'Spacing:';
    spacingLabel.className = 'tree-label';
    spacingRow.appendChild(spacingLabel);

    const spacingInput = document.createElement('input');
    spacingInput.type = 'number';
    spacingInput.min = '0.5';
    spacingInput.step = '0.5';
    spacingInput.value = params.spacing.toString();
    spacingInput.className = 'tree-input';
    spacingInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0.5) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'spacing', value }
        });
      }
    });
    spacingRow.appendChild(spacingInput);
    content.appendChild(spacingRow);

    // Line width input
    const lineWidthRow = document.createElement('div');
    lineWidthRow.className = 'parameter-row';

    const lineWidthLabel = document.createElement('label');
    lineWidthLabel.textContent = 'Line Width:';
    lineWidthLabel.className = 'tree-label';
    lineWidthRow.appendChild(lineWidthLabel);

    const lineWidthInput = document.createElement('input');
    lineWidthInput.type = 'number';
    lineWidthInput.min = '0.1';
    lineWidthInput.step = '0.1';
    lineWidthInput.value = params.lineWidth.toString();
    lineWidthInput.className = 'tree-input';
    lineWidthInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0.1) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'lineWidth', value }
        });
      }
    });
    lineWidthRow.appendChild(lineWidthInput);
    content.appendChild(lineWidthRow);

    // Angle input
    const angleRow = document.createElement('div');
    angleRow.className = 'parameter-row';

    const angleLabel = document.createElement('label');
    angleLabel.textContent = 'Angle:';
    angleLabel.className = 'tree-label';
    angleRow.appendChild(angleLabel);

    const angleInput = document.createElement('input');
    angleInput.type = 'number';
    angleInput.min = '-180';
    angleInput.max = '180';
    angleInput.step = '15';
    angleInput.value = params.angleDeg.toString();
    angleInput.className = 'tree-input';
    angleInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value)) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'angleDeg', value }
        });
      }
    });
    angleRow.appendChild(angleInput);
    content.appendChild(angleRow);

    const usePaletteRow = document.createElement('div');
    usePaletteRow.className = 'parameter-row';

    const usePaletteLabel = document.createElement('label');
    usePaletteLabel.textContent = 'Use palette:';
    usePaletteLabel.className = 'tree-label';
    usePaletteRow.appendChild(usePaletteLabel);

    const usePaletteCheckbox = document.createElement('input');
    usePaletteCheckbox.type = 'checkbox';
    usePaletteCheckbox.checked = params.usePalette;
    usePaletteCheckbox.className = 'tree-checkbox';
    usePaletteCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'usePalette', value: enabled }
      });
    });
    usePaletteRow.appendChild(usePaletteCheckbox);
    content.appendChild(usePaletteRow);

    // Stroke color input
    const strokeColorRow = document.createElement('div');
    strokeColorRow.className = 'parameter-row';

    const strokeColorLabel = document.createElement('label');
    strokeColorLabel.textContent = 'Line Color:';
    strokeColorLabel.className = 'tree-label';
    strokeColorRow.appendChild(strokeColorLabel);

    if (params.usePalette) {
      const select = createPaletteSelect(palette, params.strokePaletteIndex, (nextIndex) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'strokePaletteIndex', value: nextIndex }
        });
      });
      strokeColorRow.appendChild(select);
    } else {
      const strokeColorButton = document.createElement('button');
      strokeColorButton.className = 'color-picker-button';
      strokeColorButton.style.cssText = `
        background: ${params.strokeColor};
        border: 1px solid #ccc;
        border-radius: 3px;
        width: 30px;
        height: 20px;
        cursor: pointer;
        display: inline-block;
        position: relative;
      `;
      strokeColorButton.title = 'Click to open color picker';

      const strokeColorInput = document.createElement('input');
      strokeColorInput.type = 'color';
      strokeColorInput.value = params.strokeColor;
      strokeColorInput.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 30px;
        height: 20px;
        opacity: 0;
        cursor: pointer;
        border: none;
      `;
      strokeColorInput.className = 'tree-input color-input';

      strokeColorInput.addEventListener('input', (e) => {
        const newColor = (e.target as HTMLInputElement).value;
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'strokeColor', value: newColor }
        });
        strokeColorButton.style.background = newColor;
        strokeColorInput.value = newColor;
      });

      const handleStrokeOutsideClick = (e: MouseEvent) => {
        if (!strokeColorButton.contains(e.target as Node)) {
          document.removeEventListener('click', handleStrokeOutsideClick);
        }
      };

      strokeColorInput.addEventListener('focus', () => {
        setTimeout(() => document.addEventListener('click', handleStrokeOutsideClick), 10);
      });

      strokeColorButton.appendChild(strokeColorInput);
      strokeColorRow.appendChild(strokeColorButton);
    }
    content.appendChild(strokeColorRow);

    // No fill checkbox
    const noFillRow = document.createElement('div');
    noFillRow.className = 'parameter-row';

    const noFillLabel = document.createElement('label');
    noFillLabel.textContent = 'No Background:';
    noFillLabel.className = 'tree-label';
    noFillRow.appendChild(noFillLabel);

    const noFillCheckbox = document.createElement('input');
    noFillCheckbox.type = 'checkbox';
    noFillCheckbox.checked = params.noFill;
    noFillCheckbox.className = 'tree-input';
    noFillCheckbox.addEventListener('change', (e) => {
      const value = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'noFill', value }
      });
    });
    noFillRow.appendChild(noFillCheckbox);
    content.appendChild(noFillRow);

    // Fill color input (only if noFill is false)
    if (!params.noFill) {
      const fillColorRow = document.createElement('div');
      fillColorRow.className = 'parameter-row';

      const fillColorLabel = document.createElement('label');
      fillColorLabel.textContent = 'Background:';
      fillColorLabel.className = 'tree-label';
      fillColorRow.appendChild(fillColorLabel);

      if (params.usePalette) {
        const select = createPaletteSelect(palette, params.fillPaletteIndex, (nextIndex) => {
          dispatch({
            type: 'SET_PROCESS_PARAM',
            payload: { layerId: layer.id, param: 'fillPaletteIndex', value: nextIndex }
          });
        });
        fillColorRow.appendChild(select);
      } else {
        const fillColorButton = document.createElement('button');
        fillColorButton.className = 'color-picker-button';
        fillColorButton.style.cssText = `
          background: ${params.fillColor};
          border: 1px solid #ccc;
          border-radius: 3px;
          width: 30px;
          height: 20px;
          cursor: pointer;
          display: inline-block;
          position: relative;
        `;
        fillColorButton.title = 'Click to open color picker';

        const fillColorInput = document.createElement('input');
        fillColorInput.type = 'color';
        fillColorInput.value = params.fillColor;
        fillColorInput.style.cssText = `
          position: absolute;
          top: 0;
          left: 0;
          width: 30px;
          height: 20px;
          opacity: 0;
          cursor: pointer;
          border: none;
        `;
        fillColorInput.className = 'tree-input color-input';

        fillColorInput.addEventListener('input', (e) => {
          const newColor = (e.target as HTMLInputElement).value;
          dispatch({
            type: 'SET_PROCESS_PARAM',
            payload: { layerId: layer.id, param: 'fillColor', value: newColor }
          });
          fillColorButton.style.background = newColor;
          fillColorInput.value = newColor;
        });

        const handleFillOutsideClick = (e: MouseEvent) => {
          if (!fillColorButton.contains(e.target as Node)) {
            document.removeEventListener('click', handleFillOutsideClick);
          }
        };

        fillColorInput.addEventListener('focus', () => {
          setTimeout(() => document.addEventListener('click', handleFillOutsideClick), 10);
        });

        fillColorButton.appendChild(fillColorInput);
        fillColorRow.appendChild(fillColorButton);
      }
      content.appendChild(fillColorRow);
    }
  } else if (layer.process.type === 'dots') {
    const params = layer.process.params as {
      spacing: number;
      dotSize: number;
      angleDeg: number;
      dotColor: string;
      fillColor: string;
      noFill: boolean;
      usePalette: boolean;
      dotPaletteIndex: number;
      fillPaletteIndex: number;
    };
    const palette = state.globals.palette;

    // Dot size input
    const dotSizeRow = document.createElement('div');
    dotSizeRow.className = 'parameter-row';

    const dotSizeLabel = document.createElement('label');
    dotSizeLabel.textContent = 'Dot Size:';
    dotSizeLabel.className = 'tree-label';
    dotSizeRow.appendChild(dotSizeLabel);

    const dotSizeInput = document.createElement('input');
    dotSizeInput.type = 'number';
    dotSizeInput.min = '0.1';
    dotSizeInput.step = '0.1';
    dotSizeInput.value = params.dotSize.toString();
    dotSizeInput.className = 'tree-input';
    dotSizeInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0.1) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'dotSize', value }
        });
      }
    });
    dotSizeRow.appendChild(dotSizeInput);
    content.appendChild(dotSizeRow);

    // Spacing input
    const spacingRow = document.createElement('div');
    spacingRow.className = 'parameter-row';

    const spacingLabel = document.createElement('label');
    spacingLabel.textContent = 'Spacing:';
    spacingLabel.className = 'tree-label';
    spacingRow.appendChild(spacingLabel);

    const spacingInput = document.createElement('input');
    spacingInput.type = 'number';
    spacingInput.min = '0.5';
    spacingInput.step = '0.5';
    spacingInput.value = params.spacing.toString();
    spacingInput.className = 'tree-input';
    spacingInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0.5) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'spacing', value }
        });
      }
    });
    spacingRow.appendChild(spacingInput);
    content.appendChild(spacingRow);

    // Angle input
    const angleRow = document.createElement('div');
    angleRow.className = 'parameter-row';

    const angleLabel = document.createElement('label');
    angleLabel.textContent = 'Angle:';
    angleLabel.className = 'tree-label';
    angleRow.appendChild(angleLabel);

    const angleInput = document.createElement('input');
    angleInput.type = 'number';
    angleInput.min = '-180';
    angleInput.max = '180';
    angleInput.step = '1';
    angleInput.value = params.angleDeg.toString();
    angleInput.className = 'tree-input';
    angleInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value)) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'angleDeg', value }
        });
      }
    });
    angleRow.appendChild(angleInput);
    content.appendChild(angleRow);

    const usePaletteRow = document.createElement('div');
    usePaletteRow.className = 'parameter-row';

    const usePaletteLabel = document.createElement('label');
    usePaletteLabel.textContent = 'Use palette:';
    usePaletteLabel.className = 'tree-label';
    usePaletteRow.appendChild(usePaletteLabel);

    const usePaletteCheckbox = document.createElement('input');
    usePaletteCheckbox.type = 'checkbox';
    usePaletteCheckbox.checked = params.usePalette;
    usePaletteCheckbox.className = 'tree-checkbox';
    usePaletteCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'usePalette', value: enabled }
      });
    });
    usePaletteRow.appendChild(usePaletteCheckbox);
    content.appendChild(usePaletteRow);

    // Dot color input
    const dotColorRow = document.createElement('div');
    dotColorRow.className = 'parameter-row';

    const dotColorLabel = document.createElement('label');
    dotColorLabel.textContent = 'Dot Color:';
    dotColorLabel.className = 'tree-label';
    dotColorRow.appendChild(dotColorLabel);

    if (params.usePalette) {
      const select = createPaletteSelect(palette, params.dotPaletteIndex, (nextIndex) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'dotPaletteIndex', value: nextIndex }
        });
      });
      dotColorRow.appendChild(select);
    } else {
      const dotColorButton = document.createElement('button');
      dotColorButton.className = 'color-picker-button';
      dotColorButton.style.cssText = `
        background: ${params.dotColor};
        border: 1px solid #ccc;
        border-radius: 3px;
        width: 30px;
        height: 20px;
        cursor: pointer;
        display: inline-block;
        position: relative;
      `;
      dotColorButton.title = 'Click to open color picker';

      const dotColorInput = document.createElement('input');
      dotColorInput.type = 'color';
      dotColorInput.value = params.dotColor;
      dotColorInput.style.cssText = `
        position: absolute;
        top: 0;
        left: 0;
        width: 30px;
        height: 20px;
        opacity: 0;
        cursor: pointer;
        border: none;
      `;
      dotColorInput.className = 'tree-input color-input';

      dotColorInput.addEventListener('input', (e) => {
        const newColor = (e.target as HTMLInputElement).value;
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'dotColor', value: newColor }
        });
        dotColorButton.style.background = newColor;
        dotColorInput.value = newColor;
      });

      const handleDotOutsideClick = (e: MouseEvent) => {
        if (!dotColorButton.contains(e.target as Node)) {
          document.removeEventListener('click', handleDotOutsideClick);
        }
      };

      dotColorInput.addEventListener('focus', () => {
        setTimeout(() => document.addEventListener('click', handleDotOutsideClick), 10);
      });

      dotColorButton.appendChild(dotColorInput);
      dotColorRow.appendChild(dotColorButton);
    }
    content.appendChild(dotColorRow);

    // No fill checkbox
    const noFillRow = document.createElement('div');
    noFillRow.className = 'parameter-row';

    const noFillLabel = document.createElement('label');
    noFillLabel.textContent = 'No Background:';
    noFillLabel.className = 'tree-label';
    noFillRow.appendChild(noFillLabel);

    const noFillCheckbox = document.createElement('input');
    noFillCheckbox.type = 'checkbox';
    noFillCheckbox.checked = params.noFill;
    noFillCheckbox.className = 'tree-input';
    noFillCheckbox.addEventListener('change', (e) => {
      const value = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'noFill', value }
      });
    });
    noFillRow.appendChild(noFillCheckbox);
    content.appendChild(noFillRow);

    // Fill color input (only if noFill is false)
    if (!params.noFill) {
      const fillColorRow = document.createElement('div');
      fillColorRow.className = 'parameter-row';

      const fillColorLabel = document.createElement('label');
      fillColorLabel.textContent = 'Background:';
      fillColorLabel.className = 'tree-label';
      fillColorRow.appendChild(fillColorLabel);

      if (params.usePalette) {
        const select = createPaletteSelect(palette, params.fillPaletteIndex, (nextIndex) => {
          dispatch({
            type: 'SET_PROCESS_PARAM',
            payload: { layerId: layer.id, param: 'fillPaletteIndex', value: nextIndex }
          });
        });
        fillColorRow.appendChild(select);
      } else {
        const fillColorButton = document.createElement('button');
        fillColorButton.className = 'color-picker-button';
        fillColorButton.style.cssText = `
          background: ${params.fillColor};
          border: 1px solid #ccc;
          border-radius: 3px;
          width: 30px;
          height: 20px;
          cursor: pointer;
          display: inline-block;
          position: relative;
        `;
        fillColorButton.title = 'Click to open color picker';

        const fillColorInput = document.createElement('input');
        fillColorInput.type = 'color';
        fillColorInput.value = params.fillColor;
        fillColorInput.style.cssText = `
          position: absolute;
          top: 0;
          left: 0;
          width: 30px;
          height: 20px;
          opacity: 0;
          cursor: pointer;
          border: none;
        `;
        fillColorInput.className = 'tree-input color-input';

        fillColorInput.addEventListener('input', (e) => {
          const newColor = (e.target as HTMLInputElement).value;
          dispatch({
            type: 'SET_PROCESS_PARAM',
            payload: { layerId: layer.id, param: 'fillColor', value: newColor }
          });
          fillColorButton.style.background = newColor;
          fillColorInput.value = newColor;
        });

        const handleFillOutsideClick = (e: MouseEvent) => {
          if (!fillColorButton.contains(e.target as Node)) {
            document.removeEventListener('click', handleFillOutsideClick);
          }
        };

        fillColorInput.addEventListener('focus', () => {
          setTimeout(() => document.addEventListener('click', handleFillOutsideClick), 10);
        });

        fillColorButton.appendChild(fillColorInput);
        fillColorRow.appendChild(fillColorButton);
      }
      content.appendChild(fillColorRow);
    }
  } else if (layer.process.type === 'gradient') {
    const params = layer.process.params as { color1: string; color2: string; angleDeg: number; usePalette: boolean; color1Index: number; color2Index: number };
    const palette = state.globals.palette;

    const usePaletteRow = document.createElement('div');
    usePaletteRow.className = 'parameter-row';

    const usePaletteLabel = document.createElement('label');
    usePaletteLabel.textContent = 'Use palette:';
    usePaletteLabel.className = 'tree-label';
    usePaletteRow.appendChild(usePaletteLabel);

    const usePaletteCheckbox = document.createElement('input');
    usePaletteCheckbox.type = 'checkbox';
    usePaletteCheckbox.checked = params.usePalette;
    usePaletteCheckbox.className = 'tree-checkbox';
    usePaletteCheckbox.addEventListener('change', (e) => {
      const enabled = (e.target as HTMLInputElement).checked;
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'usePalette', value: enabled }
      });
    });
    usePaletteRow.appendChild(usePaletteCheckbox);
    content.appendChild(usePaletteRow);

    if (params.usePalette) {
      const color1Row = document.createElement('div');
      color1Row.className = 'parameter-row';

      const color1Label = document.createElement('label');
      color1Label.textContent = 'Color 1:';
      color1Label.className = 'tree-label';
      color1Row.appendChild(color1Label);

      const color1Select = createPaletteSelect(palette, params.color1Index, (nextIndex) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'color1Index', value: nextIndex }
        });
      });
      color1Row.appendChild(color1Select);
      content.appendChild(color1Row);

      const color2Row = document.createElement('div');
      color2Row.className = 'parameter-row';

      const color2Label = document.createElement('label');
      color2Label.textContent = 'Color 2:';
      color2Label.className = 'tree-label';
      color2Row.appendChild(color2Label);

      const color2Select = createPaletteSelect(palette, params.color2Index, (nextIndex) => {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'color2Index', value: nextIndex }
        });
      });
      color2Row.appendChild(color2Select);
      content.appendChild(color2Row);
    } else {
      const color1Row = document.createElement('div');
      color1Row.className = 'parameter-row';

      const color1Label = document.createElement('label');
      color1Label.textContent = 'Color 1:';
      color1Label.className = 'tree-label';
      color1Row.appendChild(color1Label);

      const color1Input = document.createElement('input');
      color1Input.type = 'color';
      color1Input.value = params.color1;
      color1Input.className = 'tree-input';
      color1Input.addEventListener('input', (e) => {
        const value = (e.target as HTMLInputElement).value;
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'color1', value }
        });
      });
      color1Row.appendChild(color1Input);
      content.appendChild(color1Row);

      const color2Row = document.createElement('div');
      color2Row.className = 'parameter-row';

      const color2Label = document.createElement('label');
      color2Label.textContent = 'Color 2:';
      color2Label.className = 'tree-label';
      color2Row.appendChild(color2Label);

      const color2Input = document.createElement('input');
      color2Input.type = 'color';
      color2Input.value = params.color2;
      color2Input.className = 'tree-input';
      color2Input.addEventListener('input', (e) => {
        const value = (e.target as HTMLInputElement).value;
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'color2', value }
        });
      });
      color2Row.appendChild(color2Input);
      content.appendChild(color2Row);
    }

    const angleRow = document.createElement('div');
    angleRow.className = 'parameter-row';

    const angleLabel = document.createElement('label');
    angleLabel.textContent = 'Angle:';
    angleLabel.className = 'tree-label';
    angleRow.appendChild(angleLabel);

    const angleInput = document.createElement('input');
    angleInput.type = 'number';
    angleInput.min = '0';
    angleInput.max = '360';
    angleInput.step = '1';
    angleInput.value = params.angleDeg.toString();
    angleInput.className = 'tree-input';
    angleInput.addEventListener('change', (e) => {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value) && value >= 0 && value <= 360) {
        dispatch({
          type: 'SET_PROCESS_PARAM',
          payload: { layerId: layer.id, param: 'angleDeg', value }
        });
      }
    });
    angleRow.appendChild(angleInput);
    content.appendChild(angleRow);
  } else {
    // Placeholder parameter controls for other processes
    const paramsDiv = document.createElement('div');
    paramsDiv.className = 'process-params';
    paramsDiv.textContent = `Params: ${JSON.stringify(layer.process.params)}`;
    content.appendChild(paramsDiv);
  }

  return node;
}

function createTreeNode(label: string, _key: string, depth: number, expanded: boolean): HTMLElement {
  const node = document.createElement('div');
  node.className = 'tree-node';

  const header = document.createElement('div');
  header.className = 'tree-node-header';
  header.style.paddingLeft = `${depth * 4}px`;

  // Wrap caret and label together for proper alignment
  const labelContainer = document.createElement('div');
  labelContainer.className = 'tree-label-container';

  const caret = document.createElement('span');
  caret.className = 'tree-caret';
  caret.textContent = '▶';
  caret.style.transform = expanded ? 'rotate(90deg)' : 'rotate(0deg)';
  labelContainer.appendChild(caret);

  if (label) {
    const labelSpan = document.createElement('span');
    labelSpan.className = 'tree-label';
    labelSpan.textContent = label;
    labelContainer.appendChild(labelSpan);
  }

  header.appendChild(labelContainer);

  const content = document.createElement('div');
  content.className = 'tree-node-content';
  content.style.paddingLeft = `${(depth + 1) * 4}px`;
  content.style.display = expanded ? 'block' : 'none';

  node.appendChild(header);
  node.appendChild(content);

  return node;
}


async function handleSvgImport(dispatch: (action: Action) => void): Promise<void> {
  try {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.svg';

    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      try {
        const svgText = await readFileAsText(file);
        const { strippedSvg } = processSvgImport(svgText);

        dispatch({ type: 'SET_INPUT_SVG_TEXT', payload: svgText });
        dispatch({ type: 'SET_INPUT_SVG_FILENAME', payload: file.name });
        dispatch({ type: 'SET_STRIPPED_SVG_TEXT', payload: strippedSvg });
      } catch (error) {
        alert(`Failed to import SVG: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    };

    input.click();
  } catch (error) {
    alert(`Import failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

function generateFilename(state: DocumentState, extension: string): string {
  // Get base name from imported SVG filename (without extension)
  let baseName = 'document';
  if (state.inputSvgFilename) {
    // Remove .svg extension if present
    baseName = state.inputSvgFilename.replace(/\.svg$/i, '');
  }

  // Get current date/time to the minute
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');

  const dateTime = `${year}${month}${day}_${hours}${minutes}`;

  return `${baseName}_${dateTime}.${extension}`;
}

function handleSaveDocument(state: DocumentState): void {
  import('./state.ts').then(({ serializeDocument }) => {
    const jsonText = serializeDocument(state);
    const filename = generateFilename(state, 'json');
    downloadText(filename, jsonText, 'application/json');
  });
}

async function handleLoadDocument(dispatch: (action: Action) => void): Promise<void> {
  try {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';

    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      try {
        const jsonText = await readFileAsText(file);
        const { parseDocument } = await import('./state.ts');
        const documentState = parseDocument(jsonText);
        dispatch({ type: 'LOAD_DOCUMENT', payload: documentState });
      } catch (error) {
        alert(`Failed to load document: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    };

    input.click();
  } catch (error) {
    alert(`Load failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

function handleExportSvg(processedSvgText: string | null, state: DocumentState): void {
  if (!processedSvgText) return;
  const filename = generateFilename(state, 'svg');
  downloadText(filename, processedSvgText, 'image/svg+xml');
}

function downloadText(filename: string, text: string, mimeType: string): void {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}
