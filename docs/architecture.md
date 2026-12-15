# Source architecture

Calcout uses Feature-Sliced Design with Astro, React, CSS Modules, CodeMirror 6, Math.js, IndexedDB, and Effect. A layer imports only from the layers below it.

```text
app > views > features > entities > shared
```

- Import each slice through its `index.ts`.
- Do not import a feature from a different feature.
- Run `bun run boundaries` to check the imports.

## Layers

| Location | Contents |
| --- | --- |
| [pages](../src/pages) | Astro routes for Calcout, Help, and Privacy |
| [app](../src/app) | The document head and the page layout |
| [views](../src/views) | Calcout, Help, and Privacy |
| [features](../src/features) | Library controls and About |
| [entities](../src/entities) | The Sheet and Library models |
| [shared](../src/shared) | The engine, storage helpers, UI components, styles, and small libraries |

## Slices

The [Library store](../src/entities/library) holds:

- the Sheets and the selected Sheet
- the IndexedDB storage of Sheets
- updates from other tabs through a `BroadcastChannel`
- Conflict copies

The [Sheet entity](../src/entities/sheet) holds the Sheet model, the Demo Sheet, Export Files, and Share link encoding.

[shared/storage](../src/shared/storage) holds `localStorage` helpers. It does not know about Sheets.

The [Calcout view](../src/views/sheet-editor) holds the route layout, the Toasts, and the Sheet controls. It also holds the CodeMirror adapter, the Result widgets, export, copy, Share link import, and the Update Toast. Only this route uses these parts, so keep them in the view.

The [Help view](../src/views/help) renders Help at build time. Help and Privacy use the inline Theme script from the app layout.

## Async work

All async work uses [Effect](https://effect.website).

- A slice that does async work exports functions that return an `Effect` with tagged errors (`Data.TaggedError`). UI code maps each `_tag` to a message in an exhaustive `switch`.
- A service and its layer go in the slice that does the work. Add a service only when there is a second adapter, such as a test fake.
- [app-runtime.ts](../src/views/sheet-editor/app-runtime.ts) builds the one app runtime. The route root provides it. Add each new layer there.
- [shared/lib/effect](../src/shared/lib/effect) holds the runtime factory, the React provider, and `useEffectTask`. Only this folder imports `ManagedRuntime`.
- `useEffectTask` runs one task at a time. A new run, `reset()`, or unmount interrupts the current run. Expected errors arrive as `Failure`. Other errors arrive as `Defect`.
- A browser call that needs user activation, such as a clipboard write, must start in the event handler. Start the call first, then return an Effect that waits for it.
- The Library store runs its storage work as fibers on the default runtime, not on the app runtime. Keep the IndexedDB compare-and-write in one `async` function. A scheduler yield between requests lets the transaction commit too early.
- The engine and the CodeMirror state update are synchronous. They do not use Effect.

## Engine

The [engine](../src/shared/engine) takes source text. It returns Results, diagnostics, and Semantic highlight tokens.

- The engine does not know about Sheet identity, the Library, storage, or the DOM.
- The parser makes one tree. Evaluation and highlighting use the same tree.
- Math.js uses BigNumber with 64 significant digits. The build includes only the Math.js functions that the engine imports.
- The formatter shows up to 15 significant digits, and integers in full up to 21 digits. Money Mode shows two decimal places.

## Editor

CodeMirror shows each Result as a widget at the end of its Line. Widgets are not part of the document text or the undo history.

## Build and offline

The [PWA build script](../scripts/build-pwa.mjs) runs the Astro build. Then it writes the asset list for the [service worker](../scripts/service-worker.js). The service worker caches the app, Help, and Privacy.
