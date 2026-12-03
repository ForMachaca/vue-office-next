import { createDocumentOptions, loadPdfjsLib } from 'virtual:vue-office-pdf-runtime';
import { withDocumentOptions } from './document-options.js';

export function normalizeDocumentSource(src) {
    if (src == null) {
        return {};
    }
    if (typeof src === 'string' || src instanceof URL) {
        return { url: src };
    }
    if (src instanceof ArrayBuffer || ArrayBuffer.isView(src)) {
        return { data: src };
    }
    if (typeof src === 'object') {
        return src;
    }
    return {};
}

export function createPublicPdfjsApi({
    loadPdfjsLib: loadRuntimePdfjsLib,
    createDocumentOptions: buildDocumentOptions
}) {
    let cachedRawLib = null;
    let cachedPublicLib = null;

    function getOrCreatePublicLib(pdfjsLib) {
        if (cachedRawLib === pdfjsLib && cachedPublicLib) {
            return cachedPublicLib;
        }

        const readonlyWorkerOptions = Object.freeze({
            workerSrc: pdfjsLib.GlobalWorkerOptions?.workerSrc ?? ''
        });

        const controlledGetDocument = (src) => {
            const options = normalizeDocumentSource(src);
            const { data } = options;
            let documentData = data;
            if (ArrayBuffer.isView(data) && Object.prototype.toString.call(data) === '[object DataView]') {
                documentData = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
            }
            if (
                documentData instanceof Uint8Array &&
                Object.prototype.toString.call(documentData.buffer) === '[object SharedArrayBuffer]'
            ) {
                documentData = new Uint8Array(documentData);
            }
            const documentOptions = Object.is(documentData, data)
                ? options
                : withDocumentOptions(options, { data: documentData });
            return pdfjsLib.getDocument(buildDocumentOptions(documentOptions));
        };

        const publicLib = Object.freeze({
            ...pdfjsLib,
            GlobalWorkerOptions: readonlyWorkerOptions,
            getDocument: controlledGetDocument
        });

        cachedRawLib = pdfjsLib;
        cachedPublicLib = publicLib;
        return publicLib;
    }

    async function loadPdfjs() {
        const pdfjsLib = await loadRuntimePdfjsLib();
        return getOrCreatePublicLib(pdfjsLib);
    }

    async function getDocument(src) {
        const pdfjs = await loadPdfjs();
        return pdfjs.getDocument(src);
    }

    return {
        loadPdfjs,
        getDocument
    };
}

export const { loadPdfjs, getDocument } = createPublicPdfjsApi({
    loadPdfjsLib,
    createDocumentOptions
});
