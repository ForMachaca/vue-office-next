import { installLegacyEsPolyfills } from './legacy-es-polyfills.js';
import { withDocumentOptions } from './document-options.js';

let pdfjsLibPromise;
let resourceUrlsPromise;

function resolveAssetModule(mod) {
    return typeof mod.default === 'function' ? mod.default() : mod.default;
}

function loadResourceUrls() {
    if (!resourceUrlsPromise) {
        resourceUrlsPromise = import('virtual:pdfjs-resources')
            .then(resolveAssetModule)
            .catch((error) => {
                resourceUrlsPromise = null;
                throw error;
            });
    }

    return resourceUrlsPromise;
}

export class CompatBinaryDataFactory {
    async fetch({ kind, filename, urlOnly }) {
        const resourceUrls = await loadResourceUrls();
        const url = resourceUrls[kind]?.[filename];
        if (typeof url !== 'string') {
            throw new Error(`Unknown PDF.js compat resource: ${kind}/${filename}`);
        }
        if (urlOnly) {
            return url;
        }

        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Unable to load PDF.js compat resource: ${kind}/${filename}`);
        }
        return new Uint8Array(await response.arrayBuffer());
    }
}

export function loadPdfjsLib() {
    if (!pdfjsLibPromise) {
        installLegacyEsPolyfills();
        pdfjsLibPromise = Promise.all([
            import('pdfjs-dist/legacy/build/pdf.mjs'),
            import('virtual:pdfjs-worker-url').then(resolveAssetModule)
        ]).then(([pdfjsLib, workerSrc]) => {
            pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
            return pdfjsLib;
        }).catch((error) => {
            pdfjsLibPromise = null;
            throw error;
        });
    }

    return pdfjsLibPromise;
}

export function createDocumentOptions(options) {
    return withDocumentOptions(options, {
        cMapUrl: null,
        cMapPacked: true,
        standardFontDataUrl: null,
        wasmUrl: null,
        useWorkerFetch: false,
        BinaryDataFactory: CompatBinaryDataFactory
    });
}
