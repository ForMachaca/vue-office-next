# Third-party notices

This package bundles Mozilla PDF.js 5.7.284.

PDF.js is licensed under the Apache License 2.0. The full license text is
included in LICENSE-PDFJS.

The default bundled PDF.js main module and lib/compat/assets/pdf.worker.min.js
are modified only to stop reading and writing the globalThis.pdfjsLib and
globalThis.pdfjsWorker globals.

The compat bundled PDF.js main module additionally replaces the top-level await
in PDFWorker._createCDNWrapper with a static module import, binds a
module-scoped structuredClone fallback when native structuredClone is absent,
and is transpiled for Chromium 80.

lib/compat/assets/pdf.worker.legacy.min.js is that worker prefixed with
Object.hasOwn, at, findLast, and String.prototype.replaceAll polyfills,
changed to import the JBIG2/OpenJPEG no-WebAssembly fallbacks directly from
bundled resource URLs, and transpiled for Chromium 80.

Both entries use the PDF.js CMap, JBIG2/OpenJPEG WASM, and standard-font
runtime files published under lib/compat/assets. The compat entry also ships
the PDF.js jbig2_nowasm_fallback.js and openjpeg_nowasm_fallback.js files there,
transpiled for Chromium 80. Their accompanying license
files are retained under lib/compat/assets/cmaps, lib/compat/assets/wasm, and
lib/compat/assets/standard_fonts in the npm package.
