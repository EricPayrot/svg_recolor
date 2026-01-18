// Data types and state management for SVG Recolor app

export interface DocumentState {
  version: number;
  inputSvgText: string | null;
  strippedSvgText: string | null;
  globals: {
    globalStrokeWidth: number;
    palette: string[];
  };
  layers: Layer[];
  ui: {
    expandedKeys: Record<string, boolean>;
  };
}

export interface Layer {
  id: string;
  name: string;
  enabled: boolean;
  selections: SelectionNode[];
  process: ProcessNode;
}

export type SelectionNode =
  | { type: 'random'; enabled: boolean; params: { percent: number; seed: number } }
  | { type: 'box'; enabled: boolean; params: { rect: null | { x: number; y: number; w: number; h: number } } }
  | { type: 'polygon'; enabled: boolean; params: { points: { x: number; y: number }[] } }
  | { type: 'preservePrevious'; enabled: boolean; params: {} }
  | { type: 'sizePercentile'; enabled: boolean; params: { lowerPct: number; upperPct: number } };

export type ProcessNode =
  | { type: 'none'; params: {} }
  | { type: 'fillSolid'; params: { color: string } }
  | { type: 'stroke'; params: { width: number; color: string } }
  | { type: 'fillGradient'; params: { angleDeg: number; stops: { t: number; color: string }[] } }
  | { type: 'fillFromImage'; params: { imageDataUrl: string | null } }
  | { type: 'fillFromPalette'; params: { mode: 'random'; seed: number } }
  | { type: 'fillVariations'; params: { seed: number; c1: string; c2: string; c3: string | null; c4: string | null } }
  | { type: 'hatch'; params: { spacing: number; lineWidth: number; angleDeg: number; strokeColor: string; fillColor: string; noFill: boolean } }
  | { type: 'dots'; params: { spacing: number; dotSize: number; angleDeg: number; dotColor: string; fillColor: string; noFill: boolean } };

export type Action =
  | { type: 'SET_INPUT_SVG_TEXT'; payload: string }
  | { type: 'SET_STRIPPED_SVG_TEXT'; payload: string }
  | { type: 'TOGGLE_EXPANDED'; payload: string }
  | { type: 'SET_GLOBAL_STROKE_WIDTH'; payload: number }
  | { type: 'ADD_LAYER'; payload: {} }
  | { type: 'DELETE_LAYER'; payload: { layerId: string } }
  | { type: 'DUPLICATE_LAYER'; payload: { layerId: string } }
  | { type: 'RENAME_LAYER'; payload: { layerId: string; name: string } }
  | { type: 'REORDER_LAYER'; payload: { layerId: string; direction: 'up' | 'down' } }
  | { type: 'SET_LAYER_ENABLED'; payload: { layerId: string; enabled: boolean } }
  | { type: 'ADD_SELECTION'; payload: { layerId: string; selectionType: SelectionNode['type'] } }
  | { type: 'DELETE_SELECTION'; payload: { layerId: string; selectionIndex: number } }
  | { type: 'REORDER_SELECTION'; payload: { layerId: string; selectionIndex: number; direction: 'up' | 'down' } }
  | { type: 'TOGGLE_SELECTION_ENABLED'; payload: { layerId: string; selectionIndex: number } }
  | { type: 'SET_SELECTION_PARAM'; payload: { layerId: string; selectionIndex: number; param: string; value: any } }
  | { type: 'SET_PROCESS_TYPE'; payload: { layerId: string; processType: ProcessNode['type'] } }
  | { type: 'SET_PROCESS_PARAM'; payload: { layerId: string; param: string; value: any } }
  | { type: 'LOAD_DOCUMENT'; payload: DocumentState };

function getDefaultSelectionParams(type: SelectionNode['type']): SelectionNode['params'] {
  switch (type) {
    case 'random':
      return { percent: 3, seed: Math.floor(Math.random() * 10000) };
    case 'box':
      return { rect: null };
    case 'polygon':
      return { points: [] };
    case 'preservePrevious':
      return {};
    case 'sizePercentile':
      return { lowerPct: 0, upperPct: 100 };
    default:
      return {};
  }
}

function getDefaultProcessParams(type: ProcessNode['type']): ProcessNode['params'] {
  switch (type) {
    case 'none':
      return {};
    case 'fillSolid':
      return { color: '#ff0000' };
    case 'stroke':
      return { width: 2, color: '#000000' };
    case 'fillGradient':
      return { angleDeg: 0, stops: [{ t: 0, color: '#ffffff' }, { t: 1, color: '#000000' }] };
    case 'fillFromImage':
      return { imageDataUrl: null };
    case 'fillFromPalette':
      return { mode: 'random' as const, seed: Math.floor(Math.random() * 10000) };
    case 'fillVariations': {
      // Generate random colors for variety
      const randomColor = () => '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');
      return {
        seed: 1,
        c1: randomColor(),
        c2: randomColor(),
        c3: null,
        c4: null
      };
    }
    case 'hatch':
      return {
        spacing: 30,
        lineWidth: 2,
        angleDeg: 45,
        strokeColor: '#000000',
        fillColor: '#ffffff',
        noFill: true
      };
    case 'dots':
      return {
        spacing: 30,
        dotSize: 5,
        angleDeg: 45,
        dotColor: '#000000',
        fillColor: '#ffffff',
        noFill: true
      };
    default:
      return {};
  }
}

export function createDefaultState(): DocumentState {
  return {
    version: 1,
    inputSvgText: null,
    strippedSvgText: null,
    globals: {
      globalStrokeWidth: 1,
      palette: ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff'],
    },
    layers: [
      {
        id: 'layer-1',
        name: 'Layer1',
        enabled: true,
        selections: [{
          type: 'random',
          enabled: true,
          params: { percent: 3, seed: 12345 }
        }],
        process: {
          type: 'fillSolid',
          params: { color: '#ff6b35' }
        },
      },
    ],
    ui: {
      expandedKeys: {
        'global': true,
        'layers': true,
        'layer:layer-1': true,
        'layer:layer-1:selections': true,
        'layer:layer-1:process': true,
      },
    },
  };
}

export function reducer(state: DocumentState, action: Action): DocumentState {
  switch (action.type) {
    case 'SET_INPUT_SVG_TEXT':
      return { ...state, inputSvgText: action.payload };

    case 'SET_STRIPPED_SVG_TEXT':
      return { ...state, strippedSvgText: action.payload };

    case 'TOGGLE_EXPANDED':
      const newExpandedKeys = { ...state.ui.expandedKeys };
      const isExpanding = !state.ui.expandedKeys[action.payload];

      // If expanding a main layer (not a subsection), collapse all other layer-related keys
      if (isExpanding && action.payload.startsWith('layer:') && action.payload.split(':').length === 2) {
        // This is a main layer key like 'layer:layer-1', not a subsection like 'layer:layer-1:selections'
        Object.keys(newExpandedKeys).forEach(key => {
          if (key.startsWith('layer:') && key !== action.payload) {
            // Collapse all other layer-related keys
            newExpandedKeys[key] = false;
          }
        });
      }

      newExpandedKeys[action.payload] = isExpanding;

      // If expanding a main layer, also expand its subsections and all sub-subsections
      if (isExpanding && action.payload.startsWith('layer:') && action.payload.split(':').length === 2) {
        const layerId = action.payload.split(':')[1];
        const layer = state.layers.find(l => l.id === layerId);

        if (layer) {
          // Expand selections section and all individual selection nodes
          newExpandedKeys[action.payload + ':selections'] = true;
          layer.selections.forEach((_, index) => {
            newExpandedKeys[`${action.payload}:selection:${index}`] = true;
          });

          // Expand process section
          newExpandedKeys[action.payload + ':process'] = true;
        }
      }
      return {
        ...state,
        ui: {
          ...state.ui,
          expandedKeys: newExpandedKeys,
        },
      };

    case 'SET_GLOBAL_STROKE_WIDTH':
      return {
        ...state,
        globals: {
          ...state.globals,
          globalStrokeWidth: action.payload,
        },
      };

    case 'SET_LAYER_ENABLED':
      return {
        ...state,
        layers: state.layers.map(layer =>
          layer.id === action.payload.layerId
            ? { ...layer, enabled: action.payload.enabled }
            : layer
        ),
      };

    case 'ADD_LAYER':
      const newLayerId = `layer-${Date.now()}`;
      // Generate random values for the new layer
      const randomColor = '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');
      const randomSeed = Math.floor(Math.random() * 10000);

      const newLayer: Layer = {
        id: newLayerId,
        name: makeLayerName(getNextLayerIndex(state.layers)),
        enabled: true,
        selections: [{
          type: 'random',
          enabled: true,
          params: { percent: 3, seed: randomSeed }
        }],
        process: { type: 'fillSolid', params: { color: randomColor } },
      };
      // Collapse all existing layer keys when adding a new layer
      const collapsedKeys = { ...state.ui.expandedKeys };
      Object.keys(collapsedKeys).forEach(key => {
        if (key.startsWith('layer:')) {
          collapsedKeys[key] = false;
        }
      });

      return {
        ...state,
        layers: [newLayer, ...state.layers],
        ui: {
          ...state.ui,
          expandedKeys: {
            ...collapsedKeys,
            [`layer:${newLayerId}`]: true,
            [`layer:${newLayerId}:selections`]: true,
            [`layer:${newLayerId}:selection:0`]: true, // Expand the default random selection
            [`layer:${newLayerId}:process`]: true,
          },
        },
      } as DocumentState;

    case 'DELETE_LAYER':
      if (state.layers.length <= 1) return state; // Must have at least one layer
      return {
        ...state,
        layers: state.layers.filter(layer => layer.id !== action.payload.layerId),
      };

    case 'DUPLICATE_LAYER':
      const layerToDuplicate = state.layers.find(layer => layer.id === action.payload.layerId);
      if (!layerToDuplicate) return state;

      const layerIndex = state.layers.findIndex(layer => layer.id === action.payload.layerId);
      const duplicatedLayer: Layer = {
        id: `layer-${Date.now()}`,
        name: makeLayerName(getNextLayerIndex(state.layers)),
        enabled: layerToDuplicate.enabled,
        selections: layerToDuplicate.selections.map(sel => ({ ...sel })) as SelectionNode[],
        process: { ...layerToDuplicate.process } as ProcessNode,
      };

      const duplicatedLayerId = duplicatedLayer.id;

      return {
        ...state,
        layers: [
          ...state.layers.slice(0, layerIndex + 1),
          duplicatedLayer,
          ...state.layers.slice(layerIndex + 1),
        ],
        ui: {
          ...state.ui,
          expandedKeys: {
            ...state.ui.expandedKeys,
            [`layer:${duplicatedLayerId}`]: true,
            [`layer:${duplicatedLayerId}:selections`]: true,
            // Expand all selection nodes in the duplicated layer
            ...duplicatedLayer.selections.reduce((acc, _, index) => {
              acc[`layer:${duplicatedLayerId}:selection:${index}`] = true;
              return acc;
            }, {} as Record<string, boolean>),
            [`layer:${duplicatedLayerId}:process`]: true,
          },
        },
      } as DocumentState;

    case 'RENAME_LAYER':
      return {
        ...state,
        layers: state.layers.map(layer =>
          layer.id === action.payload.layerId
            ? { ...layer, name: action.payload.name }
            : layer
        ),
      };

    case 'REORDER_LAYER':
      const currentIndex = state.layers.findIndex(layer => layer.id === action.payload.layerId);
      if (currentIndex === -1) return state;

      const newIndex = action.payload.direction === 'up'
        ? Math.max(0, currentIndex - 1)
        : Math.min(state.layers.length - 1, currentIndex + 1);

      if (newIndex === currentIndex) return state;

      const newLayers = [...state.layers];
      const [movedLayer] = newLayers.splice(currentIndex, 1);
      newLayers.splice(newIndex, 0, movedLayer);

      return {
        ...state,
        layers: newLayers,
      };

    case 'ADD_SELECTION':
      // Find the layer to get the current selection count
      const targetLayer = state.layers.find(layer => layer.id === action.payload.layerId);
      const newSelectionIndex = targetLayer ? targetLayer.selections.length : 0;
      const newSelectionKey = `layer:${action.payload.layerId}:selection:${newSelectionIndex}`;

      return {
        ...state,
        layers: state.layers.map(layer => {
          if (layer.id !== action.payload.layerId) return layer;

          const defaultParams = getDefaultSelectionParams(action.payload.selectionType);
          const newSelection = {
            type: action.payload.selectionType,
            enabled: true,
            params: defaultParams,
          } as any;

          return {
            ...layer,
            selections: [...layer.selections, newSelection],
          };
        }) as Layer[],
        ui: {
          ...state.ui,
          expandedKeys: {
            ...state.ui.expandedKeys,
            [newSelectionKey]: true, // Expand the new selection by default
          },
        },
      } as DocumentState;

    case 'DELETE_SELECTION':
      return {
        ...state,
        layers: state.layers.map(layer => {
          if (layer.id !== action.payload.layerId) return layer;
          return {
            ...layer,
            selections: layer.selections.filter((_, index) => index !== action.payload.selectionIndex),
          };
        }),
      };

    case 'REORDER_SELECTION':
      return {
        ...state,
        layers: state.layers.map(layer => {
          if (layer.id !== action.payload.layerId) return layer;

          const { selectionIndex, direction } = action.payload;
          const newIndex = direction === 'up'
            ? Math.max(0, selectionIndex - 1)
            : Math.min(layer.selections.length - 1, selectionIndex + 1);

          if (newIndex === selectionIndex) return layer;

          const newSelections = [...layer.selections];
          const [movedSelection] = newSelections.splice(selectionIndex, 1);
          newSelections.splice(newIndex, 0, movedSelection);

          return {
            ...layer,
            selections: newSelections,
          };
        }),
      };

    case 'TOGGLE_SELECTION_ENABLED':
      return {
        ...state,
        layers: state.layers.map(layer => {
          if (layer.id !== action.payload.layerId) return layer;
          return {
            ...layer,
            selections: layer.selections.map((selection, index) => {
              if (index !== action.payload.selectionIndex) return selection;
              return {
                ...selection,
                enabled: !selection.enabled,
              } as SelectionNode;
            }),
          };
        }),
      };

    case 'SET_SELECTION_PARAM':
      return {
        ...state,
        layers: state.layers.map(layer => {
          if (layer.id !== action.payload.layerId) return layer;
          return {
            ...layer,
            selections: layer.selections.map((selection, index) => {
              if (index !== action.payload.selectionIndex) return selection;
              return {
                ...selection,
                params: {
                  ...selection.params,
                  [action.payload.param]: action.payload.value,
                },
              } as SelectionNode;
            }),
          };
        }),
      };

    case 'SET_PROCESS_TYPE':
      return {
        ...state,
        layers: state.layers.map(layer => {
          if (layer.id !== action.payload.layerId) return layer;
          const defaultParams = getDefaultProcessParams(action.payload.processType);
          return {
            ...layer,
            process: {
              type: action.payload.processType,
              params: defaultParams,
            } as any,
          };
        }),
      } as DocumentState;

    case 'SET_PROCESS_PARAM':
      return {
        ...state,
        layers: state.layers.map(layer => {
          if (layer.id !== action.payload.layerId) return layer;
          return {
            ...layer,
            process: {
              ...layer.process,
              params: {
                ...layer.process.params,
                [action.payload.param]: action.payload.value,
              },
            } as ProcessNode,
          };
        }),
      };

    case 'LOAD_DOCUMENT':
      return action.payload;

    default:
      return state;
  }
}

// Helper functions for layer naming
export function getNextLayerIndex(layers: Layer[]): number {
  const usedIndices = new Set<number>();

  // Extract indices from existing layer names that match "Layer{n}"
  for (const layer of layers) {
    const match = layer.name.match(/^Layer(\d+)$/i);
    if (match) {
      const index = parseInt(match[1], 10);
      if (!isNaN(index) && index > 0) {
        usedIndices.add(index);
      }
    }
  }

  // Find the smallest unused positive integer
  let index = 1;
  while (usedIndices.has(index)) {
    index++;
  }

  return index;
}

export function makeLayerName(index: number): string {
  return `Layer${index}`;
}

export function serializeDocument(state: DocumentState): string {
  return JSON.stringify(state, null, 2);
}

export function parseDocument(jsonText: string): DocumentState {
  const parsed = JSON.parse(jsonText);

  // Basic validation
  if (parsed.version !== 1) {
    throw new Error('Unsupported document version');
  }

  if (typeof parsed.inputSvgText !== 'string' && parsed.inputSvgText !== null) {
    throw new Error('Invalid inputSvgText');
  }

  if (typeof parsed.strippedSvgText !== 'string' && parsed.strippedSvgText !== null) {
    throw new Error('Invalid strippedSvgText');
  }

  if (!Array.isArray(parsed.layers)) {
    throw new Error('Invalid layers');
  }

  return parsed as DocumentState;
}