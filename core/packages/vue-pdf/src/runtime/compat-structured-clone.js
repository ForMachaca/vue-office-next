const BUILTIN_ERRORS = new Map([
    ['EvalError', EvalError],
    ['RangeError', RangeError],
    ['ReferenceError', ReferenceError],
    ['SyntaxError', SyntaxError],
    ['TypeError', TypeError],
    ['URIError', URIError]
]);

function isInstanceOf(value, Ctor) {
    return typeof Ctor === 'function' && value instanceof Ctor;
}

function createCloneError(message) {
    if (typeof DOMException === 'function') {
        return new DOMException(message, 'DataCloneError');
    }
    return new TypeError(message);
}

function defineOwnProperty(target, key, value) {
    Object.defineProperty(target, key, {
        value,
        writable: true,
        enumerable: true,
        configurable: true
    });
}

export function compatStructuredClone(value, options) {
    const transferSet = options && options.transfer != null
        ? new Set(options.transfer)
        : null;
    const seen = new WeakMap();

    function clone(input) {
        if (input === null || typeof input !== 'object') {
            if (typeof input === 'function' || typeof input === 'symbol') {
                throw createCloneError('Value could not be cloned');
            }
            return input;
        }

        if (seen.has(input)) {
            return seen.get(input);
        }

        const transferring = transferSet?.has(input);
        if (
            input instanceof ArrayBuffer ||
            (transferring && Object.prototype.toString.call(input) === '[object ArrayBuffer]')
        ) {
            const copy = new Uint8Array(input).slice().buffer;
            seen.set(input, copy);
            return copy;
        }

        if (transferring) {
            seen.set(input, input);
            return input;
        }

        if (typeof SharedArrayBuffer === 'function' && input instanceof SharedArrayBuffer) {
            seen.set(input, input);
            return input;
        }

        if (ArrayBuffer.isView(input)) {
            const clonedBuffer = clone(input.buffer);
            const copy = input instanceof DataView
                ? new DataView(clonedBuffer, input.byteOffset, input.byteLength)
                : new input.constructor(clonedBuffer, input.byteOffset, input.length);
            seen.set(input, copy);
            return copy;
        }

        if (input instanceof Date) {
            const copy = new Date(input.getTime());
            seen.set(input, copy);
            return copy;
        }

        if (input instanceof RegExp) {
            const copy = new RegExp(input.source, input.flags);
            seen.set(input, copy);
            return copy;
        }

        if (input instanceof Map) {
            const copy = new Map();
            seen.set(input, copy);
            for (const [k, v] of input.entries()) {
                copy.set(clone(k), clone(v));
            }
            return copy;
        }

        if (input instanceof Set) {
            const copy = new Set();
            seen.set(input, copy);
            for (const item of input.values()) {
                copy.add(clone(item));
            }
            return copy;
        }

        if (Array.isArray(input)) {
            const copy = new Array(input.length);
            seen.set(input, copy);
            for (const key of Object.keys(input)) {
                defineOwnProperty(copy, key, clone(input[key]));
            }
            return copy;
        }

        if (typeof DOMException === 'function' && input instanceof DOMException) {
            const copy = new DOMException(input.message, input.name);
            seen.set(input, copy);
            return copy;
        }

        if (input instanceof Error) {
            const ErrorCtor = BUILTIN_ERRORS.get(input.name) || Error;
            const copy = new ErrorCtor(input.message);
            if (copy.name !== input.name) {
                copy.name = input.name;
            }
            if (typeof input.stack === 'string') {
                copy.stack = input.stack;
            }
            seen.set(input, copy);
            for (const key of Object.keys(input)) {
                defineOwnProperty(copy, key, clone(input[key]));
            }
            return copy;
        }

        if (typeof File === 'function' && input instanceof File) {
            const copy = new File([input], input.name, {
                type: input.type,
                lastModified: input.lastModified
            });
            seen.set(input, copy);
            return copy;
        }

        if (typeof Blob === 'function' && input instanceof Blob) {
            const copy = input.slice(0, input.size, input.type);
            seen.set(input, copy);
            return copy;
        }

        if (typeof ImageData === 'function' && input instanceof ImageData) {
            const copy = new ImageData(clone(input.data), input.width, input.height);
            seen.set(input, copy);
            return copy;
        }

        if (isInstanceOf(input, typeof ImageBitmap === 'function' ? ImageBitmap : null)) {
            if (input.width === 0 || input.height === 0) {
                throw createCloneError('ImageBitmap is detached and cannot be cloned');
            }
            if (typeof OffscreenCanvas === 'function') {
                const canvas = new OffscreenCanvas(input.width, input.height);
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(input, 0, 0);
                    const copy = canvas.transferToImageBitmap();
                    seen.set(input, copy);
                    return copy;
                }
            }
            throw createCloneError('ImageBitmap could not be cloned');
        }

        if (
            isInstanceOf(input, typeof OffscreenCanvas === 'function' ? OffscreenCanvas : null) ||
            isInstanceOf(input, typeof MessagePort === 'function' ? MessagePort : null)
        ) {
            throw createCloneError('Value must be transferred and cannot be cloned');
        }

        if (input instanceof Boolean || input instanceof Number || input instanceof String) {
            const copy = new input.constructor(input.valueOf());
            seen.set(input, copy);
            return copy;
        }

        const copy = {};
        seen.set(input, copy);
        for (const key of Object.keys(input)) {
            defineOwnProperty(copy, key, clone(input[key]));
        }
        return copy;
    }

    return clone(value);
}
