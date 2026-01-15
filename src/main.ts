// Main entry point for SVG Recolor app

import './styles.css';
import { createDefaultState, reducer, type DocumentState, type Action } from './state.ts';
import { processSvgImport } from './svg.ts';
import { createApp, renderControlPanel, renderSvgViewer } from './ui.ts';
import { applyLayersToSvg, type ProcessingStats } from './engine.ts';

// Global app state
let state: DocumentState = createDefaultState();
let stats: { layersCount: number; shapesCount: number } | null = null;
let processedSvgText: string | null = null;
let processingStats: ProcessingStats | null = null;

// Dispatch function
function dispatch(action: Action): void {
  state = reducer(state, action);

  // Update stats and processed SVG when SVG or layers change
  updateProcessing();

  render();
}

function updateProcessing(): void {
  if (state.strippedSvgText) {
    try {
      // Update basic stats
      const result = processSvgImport(state.strippedSvgText);
      stats = result.stats;

      // Apply layer processing
      const processingResult = applyLayersToSvg(state.strippedSvgText, state, () => {
        console.log('Requesting re-render due to async processing completion');
        updateProcessing();
        render();
      });
      processedSvgText = processingResult.svgText;
      processingStats = processingResult.stats;
    } catch (error) {
      stats = null;
      processedSvgText = null;
      processingStats = null;
      console.error('Failed to process SVG:', error);
    }
  } else {
    stats = null;
    processedSvgText = null;
    processingStats = null;
  }
}

// Render function
function render(): void {
  console.log('Render called with processedSvgText length:', processedSvgText?.length);
  renderControlPanel(state, dispatch, stats, processedSvgText, processingStats);
  renderSvgViewer(processedSvgText, dispatch);
}

// Initialize app
function init(): void {
  createApp();
  updateProcessing(); // Initial processing
  render();
}

// Start the app when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
