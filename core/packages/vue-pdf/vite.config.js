import { defineConfig, transformWithEsbuild } from 'vite';
import vue from '@vitejs/plugin-vue';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { installLegacyEsPolyfills } from './src/runtime/legacy-es-polyfills.js';

const require = createRequire(import.meta.url);
const pdfjsDirectory = dirname(require.resolve('pdfjs-dist/package.json'));
const pdfWorkerPath = require.resolve(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs'
);
const pdfWorkerVirtualId = 'virtual:pdfjs-worker-url';
const resolvedPdfWorkerVirtualId = '\0' + pdfWorkerVirtualId;
const pdfResourcesVirtualId = 'virtual:pdfjs-resources';
const resolvedPdfResourcesVirtualId = '\0' + pdfResourcesVirtualId;
const workerUrlJsFile = 'chunks/pdfjs-worker-url.js';
const workerUrlJsxFile = 'chunks/pdfjs-worker-url.jsx';
const resourceUrlsJsFile = 'chunks/pdfjs-resource-urls.js';
const resourceUrlsJsxFile = 'chunks/pdfjs-resource-urls.jsx';
const externalAssetUrlFiles = [
  workerUrlJsFile,
  workerUrlJsxFile,
  resourceUrlsJsFile,
  resourceUrlsJsxFile
];
const viteOptimizedDepPattern = '/\\/\\.vite\\/deps\\/|\\/deps\\/[^/?#]+\\.js\\?(?:[^#]*&)?v=/';
const resourceDirectories = {
  cMapUrl: 'cmaps',
  standardFontDataUrl: 'standard_fonts',
  wasmUrl: 'wasm'
};
const runtimeResourcePattern = /\.(bcmap|pfb|ttf)$|^(jbig2|openjpeg)\.wasm$/;
const compatRuntimeResourcePattern = /\.(bcmap|pfb|ttf)$|^(jbig2|openjpeg)(\.wasm|_nowasm_fallback\.js)$/;
const runtimeLicensePattern = /^LICENSE(_FOXIT|_LIBERATION|(_PDFJS)?_(JBIG2|OPENJPEG))?$/;
const compatTransformOptions = {
  target: ['es2020', 'chrome80'],
  format: 'esm',
  keepNames: true,
  minifySyntax: true,
  minifyWhitespace: true
};
const hostWorkerRead = 'globalThis.pdfjsWorker?.WorkerMessageHandler';
const hostWorkerWrite = 'globalThis.pdfjsWorker={WorkerMessageHandler};';
const cdnWorkerTopLevelAwait = 'const wrapper = `await import("${url}");`;';
const cdnWorkerStaticImport = 'const wrapper = `import "${url}";`;';
const compatStructuredCloneVirtualId = 'virtual:vue-office-pdf-structured-clone';
const wasmDecoderSetOptions = /static setOptions\(\{handler:e,useWasm:t,useWorkerFetch:n,wasmUrl:a\}\)\{this\.#C=t;this\.#_=n;this\.#I=a;n\|\|\(this\.#D=e\)\}/g;
const noWasmFallbackLoader = /const t=`\$\{this\.#I\}((?:jbig2|openjpeg)_nowasm_fallback\.js)`;let n=null;try\{n=\(await import\(\n\/\*webpackIgnore: true\*\/\n\/\*@vite-ignore\*\/\nt\)\)/g;
const wasmBinaryFetch = /this\.#D\.sendWithPromise\("FetchBinaryData",\{kind:"wasmUrl",filename:a\}\)/g;
const workerTerminateHandler = /h\.on\("Terminate",async function\(e\)\{/g;
const workerMessageHandlerDestroy = /destroy\(\)\{this\.#Ut\?\.abort\(\);this\.#Ut=null\}/g;
const compatWasmHandlerPreamble = [
  'const __vueOfficeWasmHandlers = new Set();',
  'const __vueOfficeWasmRejectors = new WeakMap();',
  'function __vueOfficeRegisterWasmHandler(handler) {',
  '  if (handler) {',
  '    __vueOfficeWasmHandlers.add(handler);',
  '  }',
  '}',
  'function __vueOfficeUnregisterWasmHandler(handler) {',
  '  __vueOfficeWasmHandlers.delete(handler);',
  '  const rejectors = __vueOfficeWasmRejectors.get(handler);',
  '  if (rejectors) {',
  '    __vueOfficeWasmRejectors.delete(handler);',
  '    for (const reject of rejectors) {',
  '      reject(new Error("PDF.js worker handler was terminated"));',
  '    }',
  '  }',
  '}',
  'async function __vueOfficeFetchWasm(preferredHandler, data) {',
  '  const tried = new Set();',
  '  while (true) {',
  '    let handler = null;',
  '    if (preferredHandler && __vueOfficeWasmHandlers.has(preferredHandler) && !tried.has(preferredHandler)) {',
  '      handler = preferredHandler;',
  '    } else {',
  '      for (const candidate of __vueOfficeWasmHandlers) {',
  '        if (!tried.has(candidate)) {',
  '          handler = candidate;',
  '          break;',
  '        }',
  '      }',
  '    }',
  '    if (!handler) {',
  '      throw new Error("No active PDF.js handler for " + data.filename);',
  '    }',
  '    tried.add(handler);',
  '    let rejectors = __vueOfficeWasmRejectors.get(handler);',
  '    if (!rejectors) {',
  '      rejectors = new Set();',
  '      __vueOfficeWasmRejectors.set(handler, rejectors);',
  '    }',
  '    let onTerminate;',
  '    try {',
  '      return await new Promise((resolve, reject) => {',
  '        onTerminate = reject;',
  '        rejectors.add(onTerminate);',
  '        handler.sendWithPromise("FetchBinaryData", data).then(resolve, reject);',
  '      });',
  '    } catch (error) {',
  '      if (__vueOfficeWasmHandlers.has(handler)) {',
  '        throw error;',
  '      }',
  '    } finally {',
  '      rejectors.delete(onTerminate);',
  '    }',
  '  }',
  '}',
  ''
].join('\n');
const compatStructuredClonePreamble = [
  `import { compatStructuredClone as __vueOfficeCompatStructuredClone } from '${compatStructuredCloneVirtualId}';`,
  "const structuredClone = typeof globalThis.structuredClone === 'function' ? globalThis.structuredClone : __vueOfficeCompatStructuredClone;",
  ''
].join('\n');

function isPdfjsModule(id) {
  return id.split('?')[0].endsWith('/pdfjs-dist/legacy/build/pdf.mjs');
}

function isolatePdfjsModule(code) {
  const globalStart = code.lastIndexOf('\n{\n  globalThis._pdfjsTestingUtils = {');
  const exportStart = code.indexOf('\nexport {', globalStart);
  if (globalStart === -1 || exportStart === -1 || !code.includes(hostWorkerRead)) {
    throw new Error('pdfjs-dist@5.7.284 global access points were not found');
  }
  return (code.slice(0, globalStart) + code.slice(exportStart)).replace(hostWorkerRead, 'null');
}

function patchCompatPdfjsModule(code) {
  if (!code.includes(cdnWorkerTopLevelAwait)) {
    throw new Error('pdfjs-dist@5.7.284 CDN worker wrapper was not found');
  }
  return compatStructuredClonePreamble + code.replace(cdnWorkerTopLevelAwait, cdnWorkerStaticImport);
}

function isolatePdfjsWorker(code) {
  if (!code.includes(hostWorkerWrite)) {
    throw new Error('pdfjs-dist@5.7.284 worker global assignment was not found');
  }
  return code.replace(hostWorkerWrite, '');
}

function patchCompatPdfjsWorker(code) {
  if (
    code.match(wasmDecoderSetOptions)?.length !== 2 ||
    code.match(noWasmFallbackLoader)?.length !== 2 ||
    code.match(wasmBinaryFetch)?.length !== 2 ||
    code.match(workerTerminateHandler)?.length !== 1 ||
    code.match(workerMessageHandlerDestroy)?.length !== 1
  ) {
    throw new Error('pdfjs-dist@5.7.284 compat worker patch points were not found');
  }
  return compatWasmHandlerPreamble + code
    .replace(
      wasmDecoderSetOptions,
      'static setOptions({handler:e,useWasm:t,useWorkerFetch:n,wasmUrl:a}){this.#C=t;this.#_=n;this.#I=a;if(!n){this.#D=e;__vueOfficeRegisterWasmHandler(e);}}'
    )
    .replace(
      noWasmFallbackLoader,
      'let n=null;try{const t=await __vueOfficeFetchWasm(this.#D,{kind:"wasmUrl",filename:"$1",urlOnly:true});n=(await import(/* @vite-ignore */ t))'
    )
    .replace(
      wasmBinaryFetch,
      '__vueOfficeFetchWasm(this.#D,{kind:"wasmUrl",filename:a})'
    )
    .replace(
      workerTerminateHandler,
      'h.on("Terminate",async function(e){__vueOfficeUnregisterWasmHandler(h);'
    )
    .replace(
      workerMessageHandlerDestroy,
      'destroy(){__vueOfficeUnregisterWasmHandler(this);this.#Ut?.abort();this.#Ut=null}'
    );
}

function assetUrl(assetFileName) {
  return `new URL(${JSON.stringify(`../${assetFileName}`)}, import.meta.url).href`;
}

function assetUrlLoaderSource(jsFile, jsxFile) {
  return [
    'export default () => (',
    `  ${viteOptimizedDepPattern}.test(import.meta.url)`,
    `    ? import(${JSON.stringify(resolve(import.meta.dirname, jsxFile))})`,
    `    : import(${JSON.stringify(resolve(import.meta.dirname, jsFile))})`,
    ').then((mod) => mod.default);'
  ].join('\n');
}

function emitTypes() {
  return {
    name: 'emit-vue-office-pdf-types',
    apply: 'build',
    generateBundle() {
      for (const fileName of ['index.d.ts', 'pdfjs.d.ts']) {
        this.emitFile({
          type: 'asset',
          fileName,
          source: readFileSync(resolve(import.meta.dirname, fileName), 'utf8')
        });
      }
    }
  };
}

function emitPdfWorker(assetBaseDir, isCompat = false) {
  const fileName = isCompat ? 'pdf.worker.legacy.min.js' : 'pdf.worker.min.js';
  const assetFileName = assetBaseDir && `${assetBaseDir}/${fileName}`;
  let workerReferenceId;

  return {
    name: 'emit-pdfjs-worker',
    apply: 'build',
    async buildStart() {
      let source = isolatePdfjsWorker(readFileSync(pdfWorkerPath, 'utf8'));
      if (isCompat) {
        const polyfills = `(${installLegacyEsPolyfills.toString()})();\n`;
        const { code } = await transformWithEsbuild(
          polyfills + patchCompatPdfjsWorker(source),
          fileName,
          compatTransformOptions
        );
        source = code;
      }
      workerReferenceId = this.emitFile({
        type: 'asset',
        ...(assetFileName ? { fileName: assetFileName } : { name: fileName }),
        source
      });
      if (assetFileName) {
        const urlModuleSource = `export default ${assetUrl(assetFileName)};\n`;
        for (const urlFileName of [workerUrlJsFile, workerUrlJsxFile]) {
          this.emitFile({
            type: 'asset',
            fileName: urlFileName,
            source: urlModuleSource
          });
        }
      }
    },
    resolveId(id) {
      if (id === pdfWorkerVirtualId) {
        return resolvedPdfWorkerVirtualId;
      }
      if (assetFileName && (id === resolve(import.meta.dirname, workerUrlJsFile) || id === resolve(import.meta.dirname, workerUrlJsxFile))) {
        return { id, external: true };
      }
      return null;
    },
    load(id) {
      if (id !== resolvedPdfWorkerVirtualId) {
        return null;
      }
      if (assetFileName) {
        return assetUrlLoaderSource(workerUrlJsFile, workerUrlJsxFile);
      }
      return (
        'export default import.meta.ROLLUP_FILE_URL_' +
        workerReferenceId +
        ';'
      );
    }
  };
}

function emitPdfResources(assetBaseDir, isCompat = false) {
  const resourcePattern = isCompat ? compatRuntimeResourcePattern : runtimeResourcePattern;

  return {
    name: 'emit-pdfjs-resources',
    apply: 'build',
    async buildStart() {
      const entries = await Promise.all(Object.entries(resourceDirectories).map(async ([kind, directoryName]) => {
        const directory = resolve(pdfjsDirectory, directoryName);
        const files = readdirSync(directory);
        const emit = async (filename) => {
          const fileName = `${assetBaseDir}/${directoryName}/${filename}`;
          const source = readFileSync(resolve(directory, filename));
          this.emitFile({
            type: 'asset',
            fileName,
            source: filename.endsWith('.js')
              ? (await transformWithEsbuild(source.toString(), filename, compatTransformOptions)).code
              : source
          });
          return fileName;
        };
        await Promise.all(files.filter((filename) => runtimeLicensePattern.test(filename)).map(emit));
        const urls = await Promise.all(
          files
            .filter((filename) => resourcePattern.test(filename))
            .map(async (filename) => `${JSON.stringify(filename)}: ${assetUrl(await emit(filename))}`)
        );
        return `${JSON.stringify(kind)}: {${urls.join(',')}}`;
      }));
      const urlModuleSource = `export default {${entries.join(',')}};\n`;
      for (const urlFileName of [resourceUrlsJsFile, resourceUrlsJsxFile]) {
        this.emitFile({
          type: 'asset',
          fileName: urlFileName,
          source: urlModuleSource
        });
      }
    },
    resolveId(id) {
      if (id === pdfResourcesVirtualId) {
        return resolvedPdfResourcesVirtualId;
      }
      if (id === resolve(import.meta.dirname, resourceUrlsJsFile) || id === resolve(import.meta.dirname, resourceUrlsJsxFile)) {
        return { id, external: true };
      }
      return null;
    },
    load(id) {
      if (id !== resolvedPdfResourcesVirtualId) {
        return null;
      }
      return assetUrlLoaderSource(resourceUrlsJsFile, resourceUrlsJsxFile);
    }
  };
}

function isolatePdfjsGlobal(isCompat = false) {
  let transformed = false;

  return {
    name: 'isolate-pdfjs-global',
    enforce: 'pre',
    transform(code, id) {
      if (!isPdfjsModule(id)) {
        return null;
      }
      transformed = true;
      let nextCode = isolatePdfjsModule(code);
      if (isCompat) {
        nextCode = patchCompatPdfjsModule(nextCode);
      }
      return { code: nextCode, map: null };
    },
    buildEnd(error) {
      if (!error && !transformed) {
        this.error('pdfjs-dist@5.7.284 was not transformed into an isolated module');
      }
    }
  };
}

export function vueOfficePdfSource() {
  const imports = [];
  const resources = Object.entries(resourceDirectories).map(([kind, directoryName]) => {
    const directory = resolve(pdfjsDirectory, directoryName);
    const files = readdirSync(directory).filter((filename) => runtimeResourcePattern.test(filename)).map((filename) => {
      const name = `resource${imports.length}`;
      imports.push(`import ${name} from ${JSON.stringify(`${resolve(directory, filename)}?url`)};`);
      return `${JSON.stringify(filename)}: ${name}`;
    });
    return `${JSON.stringify(kind)}: {${files.join(',')}}`;
  });
  const resourcesModule = `${imports.join('\n')}\nexport default {${resources.join(',')}};`;

  return [
    emitPdfWorker(),
    {
      name: 'vue-office-pdf-source-worker',
      apply: 'serve',
      resolveId(id) {
        return id === pdfWorkerVirtualId ? resolvedPdfWorkerVirtualId : null;
      },
      load(id) {
        return id === resolvedPdfWorkerVirtualId
          ? `export { default } from ${JSON.stringify(`${pdfWorkerPath}?url`)};`
          : null;
      },
      transform(code, id) {
        const [file, query] = id.split('?');
        return file.endsWith('/pdfjs-dist/legacy/build/pdf.worker.min.mjs') && !new URLSearchParams(query).has('url')
          ? { code: isolatePdfjsWorker(code), map: null }
          : null;
      }
    },
    {
      name: 'vue-office-pdf-source',
      enforce: 'pre',
      config: () => ({ optimizeDeps: { exclude: ['pdfjs-dist'] } }),
      resolveId(id) {
        if (id === 'virtual:vue-office-pdf-runtime') {
          return resolve(import.meta.dirname, 'src/runtime/modern.js');
        }
        return id === pdfResourcesVirtualId ? resolvedPdfResourcesVirtualId : null;
      },
      load(id) {
        return id === resolvedPdfResourcesVirtualId ? resourcesModule : null;
      },
      transform(code, id) {
        return isPdfjsModule(id) ? { code: isolatePdfjsModule(code), map: null } : null;
      }
    }
  ];
}

export default defineConfig(({ mode }) => {
  const isCompat = mode === 'compat';

  return {
    base: './',
    resolve: {
      alias: {
        'virtual:vue-office-pdf-runtime': resolve(
          import.meta.dirname,
          isCompat ? 'src/runtime/compat.js' : 'src/runtime/modern.js'
        ),
        ...(isCompat
          ? {
              [compatStructuredCloneVirtualId]: resolve(
                import.meta.dirname,
                'src/runtime/compat-structured-clone.js'
              )
            }
          : {})
      }
    },
    plugins: [
      emitPdfWorker(isCompat ? 'assets' : 'compat/assets', isCompat),
      emitPdfResources(isCompat ? 'assets' : 'compat/assets', isCompat),
      emitTypes(),
      isolatePdfjsGlobal(isCompat),
      vue()
    ],
    build: {
      target: isCompat ? ['es2020', 'chrome80'] : 'es2020',
      outDir: isCompat ? 'lib/compat' : 'lib',
      emptyOutDir: !isCompat,
      lib: {
        entry: {
          index: resolve(import.meta.dirname, isCompat ? 'compat.js' : 'index.js'),
          pdfjs: resolve(import.meta.dirname, 'pdfjs.js')
        },
        formats: ['es'],
        fileName: (_format, entryName) => `${entryName}.js`
      },
      rollupOptions: {
        external: ['vue'],
        makeAbsoluteExternalsRelative: true,
        output: {
          // Keep .js for standard ESM / Node / browsers and .jsx externalized under Vite dev pre-bundling.
          paths: Object.fromEntries(externalAssetUrlFiles.map((fileName) => [
            resolve(import.meta.dirname, fileName),
            fileName
          ])),
          chunkFileNames: 'chunks/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]'
        }
      }
    }
  };
});
