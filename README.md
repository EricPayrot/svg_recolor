# SVG Recolor - Phase 1

A browser-first SVG recoloring application built with Vite and TypeScript.

## Features (Phase 1)

- **SVG Import**: Import SVG files and automatically strip all styling from shapes
- **Shape Processing**: Assigns stable IDs to shapes and counts them
- **Document Persistence**: Save and load complete session state as JSON files
- **SVG Export**: Export processed SVG files
- **Split Layout**: Left control panel and right SVG viewer with proper aspect ratio scaling

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Open your browser to the displayed URL (usually `http://localhost:5173`)

## Usage

1. **Import SVG**: Click "Import SVG" to load an SVG file
2. **View Stats**: See the number of layers and shapes in your SVG
3. **Adjust Settings**: Modify global stroke width (placeholder for Phase 1)
4. **Save Document**: Save the entire session state as a JSON file
5. **Load Document**: Restore a previously saved session
6. **Export SVG**: Download the processed (stripped) SVG file

## Project Structure

```
src/
├── main.ts          # Application entry point and render loop
├── state.ts         # Data types, state management, and serialization
├── svg.ts           # SVG processing and import utilities
├── ui.ts            # DOM creation, rendering, and event handling
└── styles.css       # Application styling
```

## Technical Details

- **Framework**: Plain TypeScript with Vite (no UI frameworks)
- **State Management**: Tiny reducer pattern with immutable state updates
- **SVG Processing**: Uses DOMParser/XMLSerializer for reliable SVG manipulation
- **File Operations**: Browser File API for import/export operations
- **Persistence**: JSON-based document format with validation

## Screenshots
<img width="3242" height="1249" alt="image" src="https://github.com/user-attachments/assets/883ac0be-a18a-49b7-96e3-0d77a6e35a01" />
<img width="337" height="540" alt="image" src="https://github.com/user-attachments/assets/1cf25386-9485-4213-b33a-a621f4fd6519" />
<img width="340" height="761" alt="image" src="https://github.com/user-attachments/assets/4bc1f105-643c-4abd-9ab5-388f7fcaf610" />



Requires modern browsers with support for:
- ES2020 features
- File API
- DOMParser/XMLSerializer
- CSS Grid/Flexbox
