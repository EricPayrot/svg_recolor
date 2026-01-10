// DOM creation, rendering, and event handling for SVG Recolor app

import type { DocumentState, Action, Layer, SelectionNode, ProcessNode } from './state.ts';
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
    const globalNode = renderGlobalNode(state, dispatch, stats, processedSvgText, processingStats);
    panel.appendChild(globalNode);

    // Layers section
    const layersNode = renderLayersNode(state, dispatch);
    panel.appendChild(layersNode);
  } catch (error) {
    console.error('Error rendering control panel:', error);
    panel.innerHTML = '<div style="color: red; padding: 10px;">Error: ' + (error as Error).message + '</div>';
  }
}

export function renderSvgViewer(processedSvgText: string | null): void {
  const svgContainer = document.getElementById('svg-container');
  if (!svgContainer) {
    console.error('SVG container element not found');
    return;
  }

  try {
    if (processedSvgText) {
      // Inject processed SVG markup directly into DOM
      svgContainer.innerHTML = processedSvgText;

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

function renderGlobalNode(
  state: DocumentState,
  dispatch: (action: Action) => void,
  stats: SvgStats | null,
  processedSvgText: string | null,
  processingStats: ProcessingStats | null
): HTMLElement {
  const node = createTreeNode('Global', 'global', 0, state.ui.expandedKeys['global']);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: 'global' }));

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
      <div><strong>Layers:</strong> ${stats.layersCount}</div>
      <div><strong>Shapes:</strong> ${stats.shapesCount}</div>
    `;

    // Add per-layer selected counts
    if (processingStats && processingStats.layerStats.length > 0) {
      statsHtml += '<div><strong>Layer Selections:</strong></div>';
      processingStats.layerStats.forEach(layerStat => {
        const layer = state.layers.find(l => l.id === layerStat.layerId);
        const layerName = layer ? layer.name : layerStat.layerId;
        statsHtml += `<div style="margin-left: 8px;">${layerName}: ${layerStat.selectedCount} shapes</div>`;
      });
    }

    statsDiv.innerHTML = statsHtml;
    content.appendChild(statsDiv);
  }

  // Global stroke width
  const strokeWidthRow = document.createElement('div');
  strokeWidthRow.className = 'parameter-row';

  const strokeWidthLabel = document.createElement('label');
  strokeWidthLabel.textContent = 'Global Stroke Width:';
  strokeWidthLabel.className = 'tree-label';
  strokeWidthRow.appendChild(strokeWidthLabel);

  const strokeWidthInput = document.createElement('input');
  strokeWidthInput.type = 'number';
  strokeWidthInput.min = '0';
  strokeWidthInput.step = '0.1';
  strokeWidthInput.value = state.globals.globalStrokeWidth.toString();
  strokeWidthInput.className = 'tree-input';
  strokeWidthInput.addEventListener('change', (e) => {
    const value = parseFloat((e.target as HTMLInputElement).value);
    if (!isNaN(value)) {
      dispatch({ type: 'SET_GLOBAL_STROKE_WIDTH', payload: value });
    }
  });

  strokeWidthInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const value = parseFloat((e.target as HTMLInputElement).value);
      if (!isNaN(value)) {
        dispatch({ type: 'SET_GLOBAL_STROKE_WIDTH', payload: value });
      }
    }
  });
  strokeWidthRow.appendChild(strokeWidthInput);
  content.appendChild(strokeWidthRow);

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

  // Export SVG
  const exportButton = document.createElement('button');
  exportButton.textContent = 'Export SVG';
  exportButton.disabled = !processedSvgText;
  exportButton.className = 'tree-button';
  exportButton.addEventListener('click', () => handleExportSvg(processedSvgText));
  content.appendChild(exportButton);

  return node;
}

function renderLayersNode(state: DocumentState, dispatch: (action: Action) => void): HTMLElement {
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
    const layerNode = renderLayerNode(layer, state, dispatch);
    content.appendChild(layerNode);
  });

  return node;
}

function renderLayerNode(layer: Layer, state: DocumentState, dispatch: (action: Action) => void): HTMLElement {
  const node = createTreeNode('', `layer:${layer.id}`, 1, state.ui.expandedKeys[`layer:${layer.id}`]);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: `layer:${layer.id}` }));

  // Add layer controls to header
  const controlsDiv = document.createElement('div');
  controlsDiv.className = 'tree-node-controls';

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

  // Layer name input
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.value = layer.name;
  nameInput.className = 'tree-input tree-input-inline';
  nameInput.addEventListener('change', (e) => {
    e.stopPropagation();
    const newName = (e.target as HTMLInputElement).value.trim();
    if (newName && newName !== layer.name) {
      dispatch({
        type: 'RENAME_LAYER',
        payload: { layerId: layer.id, name: newName }
      });
    }
  });
  nameInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      const newName = (e.target as HTMLInputElement).value.trim();
      if (newName && newName !== layer.name) {
        dispatch({
          type: 'RENAME_LAYER',
          payload: { layerId: layer.id, name: newName }
        });
      }
    }
  });
  nameInput.addEventListener('click', (e) => {
    e.stopPropagation();
  });
  controlsDiv.appendChild(nameInput);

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
    // Show selection type dropdown
    const type = 'random'; // Default for now
    dispatch({ type: 'ADD_SELECTION', payload: { layerId: layer.id, selectionType: type } });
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
    case 'polygon':
      // TODO: Phase 5 - interactive selection UI
      const placeholder = document.createElement('div');
      placeholder.className = 'selection-params';
      placeholder.textContent = `${selection.type} selection (not implemented in Phase 4)`;
      content.appendChild(placeholder);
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

function renderProcessNode(layer: Layer, state: DocumentState, dispatch: (action: Action) => void): HTMLElement {
  const node = createTreeNode('Process', `layer:${layer.id}:process`, 2, state.ui.expandedKeys[`layer:${layer.id}:process`]);
  const header = node.querySelector('.tree-node-header')!;
  header.addEventListener('click', () => dispatch({ type: 'TOGGLE_EXPANDED', payload: `layer:${layer.id}:process` }));

  const content = node.querySelector('.tree-node-content')!;

  // Process type dropdown
  const typeRow = document.createElement('div');
  typeRow.className = 'parameter-row';

  const typeLabel = document.createElement('label');
  typeLabel.textContent = 'Type:';
  typeLabel.className = 'tree-label';
  typeRow.appendChild(typeLabel);

  const typeSelect = document.createElement('select');
  typeSelect.className = 'tree-select';
  const processTypes = ['none', 'fillSolid', 'stroke', 'fillGradient', 'fillFromImage', 'fillFromPalette'];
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
    const colorRow = document.createElement('div');
    colorRow.className = 'parameter-row';

    const colorLabel = document.createElement('label');
    colorLabel.textContent = 'Color:';
    colorLabel.className = 'tree-label';
    colorRow.appendChild(colorLabel);

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = layer.process.params.color;
    colorInput.className = 'tree-input';
    colorInput.addEventListener('input', (e) => {
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'color', value: (e.target as HTMLInputElement).value }
      });
    });
    colorRow.appendChild(colorInput);
    content.appendChild(colorRow);
  } else if (layer.process.type === 'stroke') {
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

    const colorRow = document.createElement('div');
    colorRow.className = 'parameter-row';

    const colorLabel = document.createElement('label');
    colorLabel.textContent = 'Color:';
    colorLabel.className = 'tree-label';
    colorRow.appendChild(colorLabel);

    const colorInput = document.createElement('input');
    colorInput.type = 'color';
    colorInput.value = layer.process.params.color;
    colorInput.className = 'tree-input';
    colorInput.addEventListener('input', (e) => {
      dispatch({
        type: 'SET_PROCESS_PARAM',
        payload: { layerId: layer.id, param: 'color', value: (e.target as HTMLInputElement).value }
      });
    });
    colorRow.appendChild(colorInput);
    content.appendChild(colorRow);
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

  const caret = document.createElement('span');
  caret.className = 'tree-caret';
  caret.textContent = '▶';
  caret.style.transform = expanded ? 'rotate(90deg)' : 'rotate(0deg)';
  header.appendChild(caret);

  if (label) {
    const labelSpan = document.createElement('span');
    labelSpan.className = 'tree-label';
    labelSpan.textContent = label;
    header.appendChild(labelSpan);
  }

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

function handleSaveDocument(state: DocumentState): void {
  import('./state.ts').then(({ serializeDocument }) => {
    const jsonText = serializeDocument(state);
    downloadText('document.json', jsonText, 'application/json');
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

function handleExportSvg(processedSvgText: string | null): void {
  if (!processedSvgText) return;
  downloadText('exported.svg', processedSvgText, 'image/svg+xml');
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