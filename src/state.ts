// Data types and state management for SVG Recolor app

export interface DocumentState {
  version: number;
  inputSvgText: string | null;
  inputSvgFilename: string | null;
  strippedSvgText: string | null;
  globals: {
    palette: string[];
      randomization: {
        seed: number;
        enabled: {
          selections: boolean;
          processType: boolean;
          processColors: boolean;
          processImage: boolean;
          processPatterns: boolean;
          blendMode: boolean;
          blendMix: boolean;
          patternParams: boolean;
        };
        imagePool: File[];
      };
  };
  layers: Layer[];
  ui: {
    expandedKeys: Record<string, boolean>;
  };
}

export type BlendMode =
  | 'normal'
  | 'darken'
  | 'multiply'
  | 'colorBurn'
  | 'linearBurn'
  | 'lighten'
  | 'screen'
  | 'colorDodge'
  | 'linearDodge'
  | 'overlay'
  | 'softLight'
  | 'hardLight'
  | 'vividLight'
  | 'linearLight'
  | 'pinLight'
  | 'hardMix'
  | 'hue'
  | 'difference'
  | 'exclusion'
  | 'subtract'
  | 'divide';

export interface Layer {
  id: string;
  name: string;
  enabled: boolean;
  blendMode: BlendMode;
  mix: number;
  randomizationLocked: boolean;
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
  | { type: 'fillSolid'; params: { color: string; usePalette: boolean; paletteIndex: number; tint: boolean } }
  | { type: 'stroke'; params: { width: number; color: string; usePalette: boolean; paletteIndex: number } }
  | { type: 'gradient'; params: { color1: string; color2: string; angleDeg: number; usePalette: boolean; color1Index: number; color2Index: number } }
  | { type: 'fillGradient'; params: { angleDeg: number; stops: { t: number; color: string }[] } }
  | { type: 'fillFromImage'; params: { imageDataUrl: string | null; imagePoolIndex: number | null; imageLoading: boolean; imageLoadToken: number; tint: boolean } }
  | { type: 'fillFromPalette'; params: { mode: 'random'; seed: number } }
  | { type: 'fillVariations'; params: { seed: number; c1: string; c2: string; c3: string | null; c4: string | null; usePalette: boolean; i1: number; i2: number; i3: number | null; i4: number | null; tint: boolean } }
  | { type: 'hatch'; params: { spacing: number; lineWidth: number; angleDeg: number; strokeColor: string; fillColor: string; noFill: boolean; usePalette: boolean; strokePaletteIndex: number; fillPaletteIndex: number } }
  | { type: 'dots'; params: { spacing: number; dotSize: number; angleDeg: number; dotColor: string; fillColor: string; noFill: boolean; usePalette: boolean; dotPaletteIndex: number; fillPaletteIndex: number } }
  | { type: 'symbolOnNodes'; params: { symbolType: 'circle' | 'square' | 'triangle' | 'hexagon'; scale: number; strokeWidth: number; strokeColor: string; fillColor: string; noFill: boolean; usePalette: boolean; strokePaletteIndex: number; fillPaletteIndex: number } };

export type Action =
  | { type: 'SET_INPUT_SVG_TEXT'; payload: string }
  | { type: 'SET_INPUT_SVG_FILENAME'; payload: string }
  | { type: 'SET_STRIPPED_SVG_TEXT'; payload: string }
  | { type: 'TOGGLE_EXPANDED'; payload: string }
  | { type: 'SET_GLOBAL_PALETTE_COLOR'; payload: { index: number; color: string } }
  | { type: 'SET_GLOBAL_PALETTE'; payload: { colors: string[] } }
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
  | { type: 'SET_LAYER_BLEND_MODE'; payload: { layerId: string; blendMode: BlendMode } }
  | { type: 'SET_LAYER_MIX'; payload: { layerId: string; mix: number } }
  | { type: 'TOGGLE_LAYER_RANDOMIZATION_LOCKED'; payload: { layerId: string } }
  | { type: 'SET_RANDOMIZATION_SEED'; payload: { seed: number } }
  | { type: 'TOGGLE_RANDOMIZATION_FLAG'; payload: { flag: 'selections' | 'processType' | 'processColors' | 'processImage' | 'processPatterns' | 'blendMode' | 'blendMix' | 'patternParams'; enabled: boolean } }
  | { type: 'ADD_RANDOMIZATION_IMAGES'; payload: { files: File[] } }
  | { type: 'CLEAR_RANDOMIZATION_IMAGES'; payload: {} }
  | { type: 'RANDOMIZE_LAYERS'; payload: { scope: 'all' | { layerId: string }; generateNewSeed?: boolean } }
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
      return { color: '#ff0000', usePalette: true, paletteIndex: 0, tint: false };
    case 'stroke':
      return { width: 2, color: '#000000', usePalette: true, paletteIndex: 0 };
    case 'fillGradient':
      return { angleDeg: 0, stops: [{ t: 0, color: '#ffffff' }, { t: 1, color: '#000000' }] };
    case 'fillFromImage':
      return { imageDataUrl: null, imagePoolIndex: null, imageLoading: false, imageLoadToken: 0, tint: false };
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
        c4: null,
        usePalette: true,
        i1: 0,
        i2: 1,
        i3: null,
        i4: null,
        tint: false
      };
    }
    case 'hatch':
      return {
        spacing: 30,
        lineWidth: 2,
        angleDeg: 45,
        strokeColor: '#000000',
        fillColor: '#ffffff',
        noFill: true,
        usePalette: true,
        strokePaletteIndex: 0,
        fillPaletteIndex: 1
      };
    case 'dots':
      return {
        spacing: 30,
        dotSize: 5,
        angleDeg: 45,
        dotColor: '#000000',
        fillColor: '#ffffff',
        noFill: true,
        usePalette: true,
        dotPaletteIndex: 0,
        fillPaletteIndex: 1
      };
    case 'gradient':
      return {
        color1: '#ff0000',
        color2: '#0000ff',
        angleDeg: 0,
        usePalette: true,
        color1Index: 0,
        color2Index: 1
      };
    case 'symbolOnNodes':
      return {
        symbolType: 'circle',
        scale: 5,
        strokeWidth: 1,
        strokeColor: '#000000',
        fillColor: '#ffffff',
        noFill: false,
        usePalette: true,
        strokePaletteIndex: 0,
        fillPaletteIndex: 1
      };
    default:
      return {};
  }
}

export function createDefaultState(): DocumentState {
  return {
    version: 1,
    inputSvgText: null,
    inputSvgFilename: null,
    strippedSvgText: null,
    globals: {
      palette: ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'],
      randomization: {
        seed: 1,
        enabled: {
          selections: true,
          processType: false,
          processColors: true,
          processImage: true,
          processPatterns: false,
          blendMode: true,
          blendMix: false,
          patternParams: false,
        },
        imagePool: [],
      },
    },
    layers: [
      {
        id: 'layer-1',
        name: 'Layer1',
        enabled: true,
        blendMode: 'normal' as BlendMode,
        mix: 1,
        randomizationLocked: false,
        selections: [{
          type: 'random',
          enabled: true,
          params: { percent: 3, seed: 12345 }
        }],
        process: {
          type: 'fillSolid',
          params: { color: '#ff6b35', usePalette: true, paletteIndex: 0, tint: false }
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

    case 'SET_INPUT_SVG_FILENAME':
      return { ...state, inputSvgFilename: action.payload };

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

    case 'SET_GLOBAL_PALETTE_COLOR': {
      const nextPalette = [...state.globals.palette];
      if (action.payload.index >= 0 && action.payload.index < nextPalette.length) {
        nextPalette[action.payload.index] = action.payload.color;
      }
      return {
        ...state,
        globals: {
          ...state.globals,
          palette: nextPalette,
        },
      };
    }

    case 'SET_GLOBAL_PALETTE': {
      const nextPalette = action.payload.colors.slice(0, 8);
      return {
        ...state,
        globals: {
          ...state.globals,
          palette: nextPalette,
        },
      };
    }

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
      const paletteSize = state.globals.palette.length;
      const randomPaletteIndex = paletteSize > 0
        ? Math.floor(Math.random() * paletteSize)
        : 0;
      const randomSeed = Math.floor(Math.random() * 10000);

      const newLayer: Layer = {
        id: newLayerId,
        name: makeLayerName(getNextLayerIndex(state.layers)),
        enabled: true,
        blendMode: 'normal' as BlendMode,
        mix: 1,
        randomizationLocked: false,
        selections: [{
          type: 'random',
          enabled: true,
          params: { percent: 3, seed: randomSeed }
        }],
        process: { type: 'fillSolid', params: { color: randomColor, usePalette: true, paletteIndex: randomPaletteIndex, tint: false } },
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
        blendMode: layerToDuplicate.blendMode,
        mix: layerToDuplicate.mix,
        randomizationLocked: layerToDuplicate.randomizationLocked,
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
          if (layer.process.type === 'fillFromImage' && action.payload.param === 'imageDataUrl') {
            return {
              ...layer,
              process: {
                ...layer.process,
                params: {
                  ...layer.process.params,
                  imageDataUrl: action.payload.value,
                  imagePoolIndex: null,
                  imageLoading: false,
                  imageLoadToken: 0,
                },
              } as ProcessNode,
            };
          }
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

    case 'SET_RANDOMIZATION_SEED':
      return {
        ...state,
        globals: {
          ...state.globals,
          randomization: {
            ...state.globals.randomization,
            seed: action.payload.seed,
          },
        },
      };

    case 'TOGGLE_RANDOMIZATION_FLAG':
      return {
        ...state,
        globals: {
          ...state.globals,
          randomization: {
            ...state.globals.randomization,
            enabled: {
              ...state.globals.randomization.enabled,
              [action.payload.flag]: action.payload.enabled,
            },
          },
        },
      };

    case 'ADD_RANDOMIZATION_IMAGES':
      return {
        ...state,
        globals: {
          ...state.globals,
          randomization: {
            ...state.globals.randomization,
            imagePool: [...state.globals.randomization.imagePool, ...action.payload.files],
          },
        },
      };

    case 'CLEAR_RANDOMIZATION_IMAGES':
      return {
        ...state,
        globals: {
          ...state.globals,
          randomization: {
            ...state.globals.randomization,
            imagePool: [],
          },
        },
      };

    case 'SET_LAYER_BLEND_MODE':
      return {
        ...state,
        layers: state.layers.map(layer =>
          layer.id === action.payload.layerId
            ? { ...layer, blendMode: action.payload.blendMode }
            : layer
        ),
      };

    case 'SET_LAYER_MIX':
      const clampedMix = Math.max(0, Math.min(1, action.payload.mix));
      return {
        ...state,
        layers: state.layers.map(layer =>
          layer.id === action.payload.layerId
            ? { ...layer, mix: clampedMix }
            : layer
        ),
      };

    case 'TOGGLE_LAYER_RANDOMIZATION_LOCKED':
      return {
        ...state,
        layers: state.layers.map(layer =>
          layer.id === action.payload.layerId
            ? { ...layer, randomizationLocked: !layer.randomizationLocked }
            : layer
        ),
      };

    case 'RANDOMIZE_LAYERS': {
      let updatedState = state;

      // Generate a new random seed only when explicitly requested (e.g., from randomize button)
      if (action.payload.generateNewSeed) {
        const newSeed = Math.floor(Math.random() * 1000000000) + 1;
        updatedState = {
          ...state,
          globals: {
            ...state.globals,
            randomization: {
              ...state.globals.randomization,
              seed: newSeed,
            },
          },
        };
      }

      const settings = updatedState.globals.randomization;
      const paletteSize = updatedState.globals.palette.length;

      // Filter layers to randomize based on scope, enabled status, and lock status
      let layersToRandomize: Layer[];
      if (action.payload.scope === 'all') {
        layersToRandomize = updatedState.layers.filter(layer => layer.enabled && !layer.randomizationLocked);
      } else {
        const scope = action.payload.scope as { layerId: string };
        const layer = updatedState.layers.find(l => l.id === scope.layerId);
        layersToRandomize = layer && layer.enabled && !layer.randomizationLocked ? [layer] : [];
      }

      if (layersToRandomize.length === 0) {
        return state; // No layers to randomize
      }

      // Helper functions for randomization
      const makeRng = (seed: number) => {
        return () => {
          let t = seed += 0x6D2B79F5;
          t = Math.imul(t ^ t >>> 15, t | 1);
          t ^= t + Math.imul(t ^ t >>> 7, t | 61);
          return ((t ^ t >>> 14) >>> 0) / 4294967296;
        };
      };

      const hashStringToInt = (str: string): number => {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
          const char = str.charCodeAt(i);
          hash = ((hash << 5) - hash) + char;
          hash = hash & hash;
        }
        return hash >>> 0;
      };

      const randomInt = (rng: () => number, min: number, max: number): number => {
        return Math.floor(rng() * (max - min + 1)) + min;
      };

      const randomColor = (rng: () => number): string => {
        const r = Math.floor(rng() * 256);
        const g = Math.floor(rng() * 256);
        const b = Math.floor(rng() * 256);
        return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
      };

      const randomChoice = <T>(rng: () => number, array: T[]): T | undefined => {
        if (array.length === 0) return undefined;
        const index = Math.floor(rng() * array.length);
        return array[index];
      };

      // Create new layers with randomization applied
      const newLayers = state.layers.map(layer => {
        if (!layersToRandomize.includes(layer)) {
          return layer; // Return unchanged layer
        }

        // Create RNG for this layer
        const layerHash = hashStringToInt(layer.id);
        const saltHash = hashStringToInt("layer");
        const derivedSeed = settings.seed ^ layerHash ^ saltHash;
        const layerRng = makeRng(derivedSeed);

        let newLayer = { ...layer };

        // Randomize selections if enabled
        if (settings.enabled.selections) {
          const newSelections = layer.selections.map((selection: SelectionNode) => {
            if (selection.enabled && selection.type === 'random') {
              const newSeed = randomInt(layerRng, 1, 1000000000);
              return {
                ...selection,
                params: {
                  ...selection.params,
                  seed: newSeed,
                },
              };
            }
            return selection;
          });
          newLayer = { ...newLayer, selections: newSelections };
        }

        // Randomize process if any process randomization is enabled
        if (settings.enabled.processType || settings.enabled.processColors || settings.enabled.processImage) {
          let newProcess = { ...layer.process };

          // Randomize process type first if enabled
          if (settings.enabled.processType) {
            const allowedTypes: ProcessNode['type'][] = ['fillSolid', 'stroke', 'fillFromImage', 'fillVariations', 'hatch', 'dots', 'gradient', 'symbolOnNodes'];
            const newType = randomChoice(layerRng, allowedTypes) || 'fillSolid';

            // Set default params for the new type
            switch (newType) {
              case 'fillSolid':
                newProcess = { type: 'fillSolid', params: { color: randomColor(layerRng), usePalette: true, paletteIndex: 0, tint: false } };
                break;
              case 'stroke':
                newProcess = { type: 'stroke', params: { width: 2, color: randomColor(layerRng), usePalette: true, paletteIndex: 0 } };
                break;
              case 'fillFromImage':
                newProcess = { type: 'fillFromImage', params: { imageDataUrl: null, imagePoolIndex: null, imageLoading: false, imageLoadToken: 0, tint: false } };
                break;
              case 'fillVariations':
                newProcess = { type: 'fillVariations', params: {
                  seed: randomInt(layerRng, 1, 1000000000),
                  c1: randomColor(layerRng),
                  c2: randomColor(layerRng),
                  c3: null,
                  c4: null,
                  usePalette: true,
                  i1: 0,
                  i2: 1,
                  i3: null,
                  i4: null,
                  tint: false,
                }};
                break;
              case 'hatch':
                newProcess = { type: 'hatch', params: {
                  spacing: 30,
                  lineWidth: 2,
                  angleDeg: 45,
                  strokeColor: randomColor(layerRng),
                  fillColor: randomColor(layerRng),
                  noFill: true,
                  usePalette: true,
                  strokePaletteIndex: 0,
                  fillPaletteIndex: 1,
                }};
                break;
              case 'dots':
                newProcess = { type: 'dots', params: {
                  spacing: 30,
                  dotSize: 5,
                  angleDeg: 45,
                  dotColor: randomColor(layerRng),
                  fillColor: randomColor(layerRng),
                  noFill: true,
                  usePalette: true,
                  dotPaletteIndex: 0,
                  fillPaletteIndex: 1,
                }};
                break;
              case 'gradient':
                newProcess = { type: 'gradient', params: {
                  color1: randomColor(layerRng),
                  color2: randomColor(layerRng),
                  angleDeg: 0,
                  usePalette: true,
                  color1Index: 0,
                  color2Index: 1,
                }};
                break;
              case 'symbolOnNodes':
                newProcess = { type: 'symbolOnNodes', params: {
                  symbolType: 'circle',
                  scale: 5,
                  strokeWidth: 1,
                  strokeColor: randomColor(layerRng),
                  fillColor: randomColor(layerRng),
                  noFill: false,
                  usePalette: true,
                  strokePaletteIndex: 0,
                  fillPaletteIndex: 1,
                }};
                break;
              default:
                // Keep existing process if type is not supported
                break;
            }
          }

          // Randomize colors if enabled
          if (settings.enabled.processColors) {
            switch (newProcess.type) {
              case 'fillSolid':
                if (newProcess.params.usePalette) {
                  newProcess.params.paletteIndex = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                } else {
                  newProcess.params.color = randomColor(layerRng);
                }
                break;
              case 'stroke':
                if (newProcess.params.usePalette) {
                  newProcess.params.paletteIndex = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                } else {
                  newProcess.params.color = randomColor(layerRng);
                }
                break;
              case 'fillVariations':
                if (newProcess.params.usePalette) {
                  newProcess.params.i1 = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                  newProcess.params.i2 = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                  if (newProcess.params.i3 !== null) newProcess.params.i3 = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                  if (newProcess.params.i4 !== null) newProcess.params.i4 = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                } else {
                  newProcess.params.c1 = randomColor(layerRng);
                  newProcess.params.c2 = randomColor(layerRng);
                  if (newProcess.params.c3 !== null) newProcess.params.c3 = randomColor(layerRng);
                  if (newProcess.params.c4 !== null) newProcess.params.c4 = randomColor(layerRng);
                }
                break;
              case 'hatch':
                if (newProcess.params.usePalette) {
                  newProcess.params.strokePaletteIndex = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                  newProcess.params.fillPaletteIndex = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                } else {
                  newProcess.params.strokeColor = randomColor(layerRng);
                  newProcess.params.fillColor = randomColor(layerRng);
                }
                break;
              case 'dots':
                if (newProcess.params.usePalette) {
                  newProcess.params.dotPaletteIndex = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                  newProcess.params.fillPaletteIndex = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                } else {
                  newProcess.params.dotColor = randomColor(layerRng);
                  newProcess.params.fillColor = randomColor(layerRng);
                }
                break;
              case 'gradient':
                if (newProcess.params.usePalette) {
                  newProcess.params.color1Index = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                  newProcess.params.color2Index = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                } else {
                  newProcess.params.color1 = randomColor(layerRng);
                  newProcess.params.color2 = randomColor(layerRng);
                }
                break;
              case 'symbolOnNodes':
                if (newProcess.params.usePalette) {
                  newProcess.params.strokePaletteIndex = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                  newProcess.params.fillPaletteIndex = randomInt(layerRng, 0, Math.max(0, paletteSize - 1));
                } else {
                  newProcess.params.strokeColor = randomColor(layerRng);
                  newProcess.params.fillColor = randomColor(layerRng);
                }
                break;
            }
          }


          // Randomize fillFromImage if applicable and enabled
          if (settings.enabled.processImage && newProcess.type === 'fillFromImage') {
            const poolSize = settings.imagePool.length;
            const selectedIndex = poolSize > 0 ? randomInt(layerRng, 0, poolSize - 1) : null;
            newProcess.params.imageDataUrl = null;
            newProcess.params.imagePoolIndex = selectedIndex;
            newProcess.params.imageLoading = false;
            newProcess.params.imageLoadToken = (newProcess.params.imageLoadToken || 0) + 1;
          }

          newLayer = { ...newLayer, process: newProcess };
        }

        // Randomize blend mode if enabled (independent of process randomization)
        if (settings.enabled.blendMode) {
          const blendModes: BlendMode[] = [
            'normal', 'darken', 'multiply', 'colorBurn', 'linearBurn',
            'lighten', 'screen', 'colorDodge', 'linearDodge', 'overlay',
            'softLight', 'hardLight', 'vividLight', 'linearLight', 'pinLight',
            'hardMix', 'hue', 'difference', 'exclusion', 'subtract', 'divide'
          ];
          newLayer = { ...newLayer, blendMode: randomChoice(layerRng, blendModes) || 'normal' };
        }

        // Randomize blend mix if enabled (independent of process randomization)
        if (settings.enabled.blendMix) {
          newLayer = { ...newLayer, mix: randomInt(layerRng, 50, 100) / 100 };  // 0.50 to 1.00
        }

        // Randomize hatch/dots parameters if enabled (independent of process type randomization)
        if (settings.enabled.processPatterns) {
          let newProcess = { ...newLayer.process };
          switch (newProcess.type) {
            case 'hatch':
              newProcess.params.spacing = randomInt(layerRng, 10, 50);      // 10-50 pixels
              newProcess.params.lineWidth = randomInt(layerRng, 1, 8);      // 1-8 pixels
              newProcess.params.angleDeg = randomInt(layerRng, 0, 179);     // 0-179 degrees
              break;
            case 'dots':
              newProcess.params.spacing = randomInt(layerRng, 8, 40);       // 8-40 pixels
              newProcess.params.dotSize = randomInt(layerRng, 2, 12);       // 2-12 pixels
              newProcess.params.angleDeg = randomInt(layerRng, 0, 179);     // 0-179 degrees
              break;
            case 'symbolOnNodes':
              const symbolTypes: ('circle' | 'square' | 'triangle' | 'hexagon')[] = ['circle', 'square', 'triangle', 'hexagon'];
              newProcess.params.symbolType = randomChoice(layerRng, symbolTypes) || 'circle';
              break;
          }
          newLayer = { ...newLayer, process: newProcess };
        }

        // Randomize pattern parameters (angles for all types) if enabled (independent of process type randomization)
        if (settings.enabled.patternParams) {
          let newProcess = { ...newLayer.process };
          switch (newProcess.type) {
            case 'hatch':
            case 'dots':
            case 'gradient':
              newProcess.params.angleDeg = randomInt(layerRng, 0, 359);     // 0-359 degrees
              break;
            case 'symbolOnNodes':
              newProcess.params.scale = randomInt(layerRng, 5, 30);         // 5 to 30 scale
              newProcess.params.strokeWidth = randomInt(layerRng, 1, 5);    // 1-5 stroke width
              break;
          }
          newLayer = { ...newLayer, process: newProcess };
        }

        return newLayer;
      });

      return {
        ...updatedState,
        layers: newLayers,
      };
    }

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
  const defaultPalette = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'];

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

  // Backfill missing fields for older documents
  if (parsed.inputSvgFilename === undefined) {
    parsed.inputSvgFilename = null;
  }

  // Backfill blend fields for layers
  if (parsed.layers) {
    parsed.layers = parsed.layers.map((layer: any) => ({
      blendMode: 'normal' as BlendMode,
      mix: 1,
      randomizationLocked: false,
      ...layer,
    }));
  }

  if (parsed.layers) {
    parsed.layers = parsed.layers.map((layer: any) => {
      if (layer.process?.type === 'fillFromImage') {
        layer.process.params = {
          imageDataUrl: null,
          imagePoolIndex: null,
          imageLoading: false,
          imageLoadToken: 0,
          tint: false,
          ...layer.process.params,
        };
      }
      if (layer.process?.type === 'fillSolidFromPalette') {
        const paletteIndex = layer.process.params?.paletteIndex ?? 0;
        layer.process = {
          type: 'fillSolid',
          params: {
            color: '#000000',
            usePalette: true,
            paletteIndex,
          },
        };
      }
      if (layer.process?.type === 'fillVariationsFromPalette') {
        const params = layer.process.params || {};
        layer.process = {
          type: 'fillVariations',
          params: {
            seed: params.seed ?? 1,
            c1: '#000000',
            c2: '#000000',
            c3: null,
            c4: null,
            usePalette: true,
            i1: params.i1 ?? 0,
            i2: params.i2 ?? 1,
            i3: params.i3 ?? null,
            i4: params.i4 ?? null,
          },
        };
      }
      if (layer.process?.type === 'gradientFromPalette') {
        const params = layer.process.params || {};
        layer.process = {
          type: 'gradient',
          params: {
            color1: '#000000',
            color2: '#000000',
            angleDeg: params.angleDeg ?? 0,
            usePalette: true,
            color1Index: params.color1Index ?? 0,
            color2Index: params.color2Index ?? 1,
          },
        };
      }
      if (layer.process?.type === 'fillSolid') {
        layer.process.params = {
          color: '#000000',
          usePalette: false,
          paletteIndex: 0,
          tint: false,
          ...layer.process.params,
        };
      }
      if (layer.process?.type === 'stroke') {
        layer.process.params = {
          width: 2,
          color: '#000000',
          usePalette: false,
          paletteIndex: 0,
          ...layer.process.params,
        };
      }
      if (layer.process?.type === 'hatch') {
        layer.process.params = {
          spacing: 30,
          lineWidth: 2,
          angleDeg: 45,
          strokeColor: '#000000',
          fillColor: '#ffffff',
          noFill: true,
          usePalette: false,
          strokePaletteIndex: 0,
          fillPaletteIndex: 1,
          ...layer.process.params,
        };
      }
      if (layer.process?.type === 'dots') {
        layer.process.params = {
          spacing: 30,
          dotSize: 5,
          angleDeg: 45,
          dotColor: '#000000',
          fillColor: '#ffffff',
          noFill: true,
          usePalette: false,
          dotPaletteIndex: 0,
          fillPaletteIndex: 1,
          ...layer.process.params,
        };
      }
      if (layer.process?.type === 'fillVariations') {
        layer.process.params = {
          seed: 1,
          c1: '#000000',
          c2: '#000000',
          c3: null,
          c4: null,
          usePalette: false,
          i1: 0,
          i2: 1,
          i3: null,
          i4: null,
          tint: false,
          ...layer.process.params,
        };
      }
      if (layer.process?.type === 'gradient') {
        layer.process.params = {
          color1: '#000000',
          color2: '#000000',
          angleDeg: 0,
          usePalette: false,
          color1Index: 0,
          color2Index: 1,
          ...layer.process.params,
        };
      }
      if (layer.process?.type === 'symbolOnNodes') {
        layer.process.params = {
          symbolType: 'circle',
          scale: 5,
          strokeWidth: 1,
          strokeColor: '#000000',
          fillColor: '#ffffff',
          noFill: false,
          usePalette: true,
          strokePaletteIndex: 0,
          fillPaletteIndex: 1,
          ...layer.process.params,
        };
      }
      return layer;
    });
  }

  if (!parsed.globals) {
    parsed.globals = {
      palette: [...defaultPalette],
      randomization: {
        seed: 1,
        enabled: {
          selections: true,
          processType: false,
          processColors: true,
          processImage: true,
          processPatterns: false,
          blendMode: true,
          blendMix: false,
          patternParams: false,
        },
        imagePool: [],
      },
    };
  } else {
    if (!parsed.globals.randomization) {
      parsed.globals.randomization = {
        seed: 1,
        enabled: {
          selections: true,
          processType: false,
          processColors: true,
          processImage: true,
          processPatterns: false,
          blendMode: false,
          blendMix: false,
          patternParams: false,
        },
        imagePool: [],
      };
    }
  }

  if (!Array.isArray(parsed.globals.palette)) {
    parsed.globals.palette = [...defaultPalette];
  } else if (parsed.globals.palette.length !== 8) {
    const nextPalette = [...parsed.globals.palette];
    for (let i = nextPalette.length; i < 8; i++) {
      nextPalette.push(defaultPalette[i % defaultPalette.length]);
    }
    parsed.globals.palette = nextPalette.slice(0, 8);
  }

  return parsed as DocumentState;
}
