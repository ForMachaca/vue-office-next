# vue-office-pdf-isolated

English | [中文](https://github.com/ForMachaca/vue-office-next/blob/master/core/packages/vue-pdf/README.zh-CN.md)

Vue 3 PDF preview component with a package-private PDF.js runtime.

## Runtime boundary

- Uses the PDF.js 5.7.284 legacy build and its matching module worker.
- Loads PDF.js only when the component starts a PDF preview or `loadPdfjs()` / `getDocument()` is called.
- Does not read or replace `window`/`globalThis.pdfjsLib` or `globalThis.pdfjsWorker`, including when PDF.js falls back to running the worker on the main thread.
- Keeps the PDF.js module, worker, CMaps, standard fonts, and WASM inside this package build with no default public CDN dependency.

## Usage

The default entry uses the modern build and automatically resolves bundled CMaps, standard fonts, and WASM relative to the package unless explicitly overridden via `options` or `staticFileUrl`:

```ts
import VueOfficePdf from 'vue-office-pdf-isolated'

app.component('VueOfficePdf', VueOfficePdf)
```

Use the independent compat entry for older Chromium based browsers (Chromium 80 and later, see the compat notes below):

```ts
import VueOfficePdf from 'vue-office-pdf-isolated/compat'

app.component('VueOfficePdf', VueOfficePdf)
```

The bundled worker and runtime assets resolve automatically in Vite (both default dependency pre-bundling without `optimizeDeps.exclude` and production builds), webpack 5, and direct browser ESM serving of the package directory. Plain Rollup 4 and esbuild can bundle the ESM entries directly without extra resolve plugins, but do not automatically emit assets referenced via `new URL(..., import.meta.url)`—use an asset plugin or deploy the package's `lib/compat/assets` directory at the expected relative path alongside the bundle so the generated worker and resource URLs can be loaded at runtime. This package targets browser runtimes; using the PDF.js subpaths in Node.js requires providing the browser globals PDF.js expects (such as `DOMMatrix`, `ImageData`, and `Path2D`, for example via `@napi-rs/canvas`), and when loading bundled `file://` resources, either a custom `BinaryDataFactory` or a `file://`-capable `fetch` for the default subpath (`vue-office-pdf-isolated/pdfjs`), or a `file://`-capable `fetch` for the `compat` subpath (`vue-office-pdf-isolated/compat/pdfjs`), which always enforces its built-in `BinaryDataFactory`.

The component supports `src`, `requestOptions`, `staticFileUrl`, `options`, `defaultScale`, `rendered`/`error` events, and exposes `numPages`, `currentPage`, `userScale`, `rotation`, `setScale`, `getScale`, `setRotation`, `getRotation`, `scrollToPage`, `setCurrentPage`, `rerender`, and `save`. `setCurrentPage(page)` updates `currentPage` without scrolling and clears the page-jump anchor left by `scrollToPage`; `currentPage` still follows later scrolling and relayout, so use it for a page that is already in view. `rendered` fires once per document, as soon as a rendered page is visible, including when the preview is moved into view without scrolling or resizing.

Override PDF.js document options through `options` when needed:

```vue
<VueOfficePdf
  :src="url"
  :options="{ wasmUrl: '/pdfjs/wasm/' }"
  @rendered="handleRendered"
  @error="handleError"
/>
```

For the default entry, any custom `wasmUrl` / `cMapUrl` / `standardFontDataUrl` directory must contain resources from `pdfjs-dist@5.7.284`. Resources that fall back to the bundled copies are loaded on the main thread with `useWorkerFetch: false`; pass all three directories, or your own `BinaryDataFactory`, to keep the PDF.js defaults. Bundled standard fonts are used when PDF.js requests standard font data (for example with `useSystemFonts: false`); other non-embedded fonts fall back to locally installed fonts.

With `useWorkerFetch: false` (bundled resources and the compat entry), PDF.js skips ICC color management (qcms) and renders ICC-based colors through their alternate color spaces. The package ships only the CMap, standard-font, and JBIG2/OpenJPEG WASM files that PDF.js loads in this mode; these WASM decoders, used for JBIG2, CCITT fax, and JPEG 2000 images, require WebAssembly SIMD (Chromium 91+). The compat entry also ships PDF.js's `*_nowasm_fallback.js` decoders transpiled for Chromium 80. When WASM decoding is unavailable (Chromium 80–90, `useWasm: false`, or a CSP that blocks WebAssembly), it imports the decoders directly from their bundled resource URLs. In the default entry, that no-WebAssembly mode still needs a custom `wasmUrl` directory that contains the `*_nowasm_fallback.js` files.

The compat entry's main module and `pdf.worker.legacy.min.js` are both built for Chromium 80 (`es2020`, `chrome80`), so hosts on Chromium 80–101 do not need to transpile the compat entry or provide main-thread PDF.js polyfills. When PDF.js is lazily loaded, the compat entry installs missing `Object.hasOwn`, `Array`/`String`/`TypedArray.prototype.at`, `Array`/`TypedArray.prototype.findLast`, and `String.prototype.replaceAll` polyfills on demand, and provides a module-scoped `structuredClone` fallback inside the bundled PDF.js chunk without modifying `globalThis.structuredClone`. PDF.js's main-thread fallback loads `pdf.worker.legacy.min.js` as well. The compat entry shares CMap, WASM, and standard-font resources with the default entry. It resolves them relative to itself, does not use a public CDN, and overrides `cMapUrl`, `standardFontDataUrl`, `wasmUrl`, `useWorkerFetch`, and `BinaryDataFactory` options to preserve that self-contained boundary.

Customize the viewer backdrop via the `--vue-office-pdf-bg` CSS custom property (defaults to `#f2f3f5`).

## Direct PDF.js API

If you also need to inspect or process PDFs directly (for example extracting text, reading outlines/metadata, or rendering thumbnails) without bundling a second copy of `pdfjs-dist`, use the controlled async API. It lazily loads and shares the same private PDF.js chunk, worker, and bundled resources as `<VueOfficePdf>`:

```ts
// From the Vue-free subpath:
import { loadPdfjs, getDocument } from 'vue-office-pdf-isolated/pdfjs'
// Or from the compat / component entries:
// import { loadPdfjs, getDocument } from 'vue-office-pdf-isolated/compat/pdfjs'
// import { loadPdfjs, getDocument } from 'vue-office-pdf-isolated'
// import { loadPdfjs, getDocument } from 'vue-office-pdf-isolated/compat'

const loadingTask = await getDocument('/files/report.pdf')
const pdf = await loadingTask.promise
const outline = await pdf.getOutline()

const pdfjs = await loadPdfjs()
const customTask = pdfjs.getDocument({ url: '/files/report.pdf', withCredentials: true })
```

- `loadPdfjs()` returns a frozen facade of the bundled `pdfjs-dist@5.7.284` runtime with a read-only `GlobalWorkerOptions` (`workerSrc` cannot be mutated, keeping `<VueOfficePdf>` isolated and safe).
- Both `getDocument(src)` and `pdfjs.getDocument(src)` accept standard PDF.js document sources and `DataView`, including views backed by a shared buffer. They automatically apply the package's bundled CMap, standard-font, and WASM configuration (modern allows overriding via options; compat enforces self-contained bundled resources).
- Exposed PDF.js APIs track the bundled `pdfjs-dist` version shipped inside this package.
- In the `compat` entry, Chromium 80 support covers `<VueOfficePdf>` rendering and core document/page APIs (`getDocument`, `getPage`, `render`, `getTextContent`, `getOutline`, `getMetadata`, `getData`). Optional PDF.js interactive UI layers exposed on `loadPdfjs()` (such as `TextLayerImages`, `AnnotationLayer`, and `AnnotationEditorLayer`) follow PDF.js's own browser API requirements (for example `WeakRef` in Chromium 84+ and `Element.prototype.replaceChildren` in Chromium 86+).

Vue 2 and CommonJS/UMD builds are not supported.
