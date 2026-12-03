// NOTE: vite.config.js serializes this function via `installLegacyEsPolyfills.toString()`
// to prepend it to `pdf.worker.legacy.min.js`. Keep the function body completely self-contained
// without referencing any module-level helpers or constants.
export function installLegacyEsPolyfills() {
    if (typeof Object.hasOwn !== 'function') {
        Object.defineProperty(Object, 'hasOwn', {
            configurable: true,
            writable: true,
            value: function hasOwn(object, key) {
                if (object == null) {
                    throw new TypeError('Cannot convert undefined or null to object');
                }
                return Object.prototype.hasOwnProperty.call(Object(object), key);
            }
        });
    }

    const typedArrayPrototype = Object.getPrototypeOf(Int8Array.prototype);
    const toLength = (value) => Math.min(Math.max(Math.trunc(value) || 0, 0), Number.MAX_SAFE_INTEGER);

    for (const prototype of [Array.prototype, String.prototype, typedArrayPrototype]) {
        if (typeof prototype.at !== 'function') {
            Object.defineProperty(prototype, 'at', {
                configurable: true,
                writable: true,
                value: function at(index) {
                    if (this == null) {
                        throw new TypeError('at called on null or undefined');
                    }
                    const len = toLength(this.length);
                    const offset = Math.trunc(index) || 0;
                    const position = offset < 0 ? len + offset : offset;
                    return position >= 0 && position < len ? this[position] : undefined;
                }
            });
        }
    }

    for (const prototype of [Array.prototype, typedArrayPrototype]) {
        if (typeof prototype.findLast !== 'function') {
            Object.defineProperty(prototype, 'findLast', {
                configurable: true,
                writable: true,
                value: function findLast(predicate, thisArg) {
                    if (this == null) {
                        throw new TypeError('findLast called on null or undefined');
                    }
                    if (typeof predicate !== 'function') {
                        throw new TypeError('predicate must be a function');
                    }
                    const list = Object(this);
                    const len = toLength(list.length);
                    for (let i = len - 1; i >= 0; i -= 1) {
                        const value = list[i];
                        if (predicate.call(thisArg, value, i, list)) {
                            return value;
                        }
                    }
                    return undefined;
                }
            });
        }
    }

    if (typeof String.prototype.replaceAll !== 'function') {
        const getRegExpGlobal = Object.getOwnPropertyDescriptor(RegExp.prototype, 'global').get;
        Object.defineProperty(String.prototype, 'replaceAll', {
            configurable: true,
            writable: true,
            value: function replaceAll(searchValue, replaceValue) {
                if (this == null) {
                    throw new TypeError('String.prototype.replaceAll called on null or undefined');
                }
                if (searchValue != null && (typeof searchValue === 'object' || typeof searchValue === 'function')) {
                    let isRegExp = searchValue[Symbol.match];
                    if (isRegExp === undefined) {
                        try {
                            isRegExp = getRegExpGlobal.call(searchValue) !== undefined;
                        } catch {
                            isRegExp = false;
                        }
                    }
                    if (isRegExp) {
                        const { flags } = searchValue;
                        if (flags == null || !`${flags}`.includes('g')) {
                            throw new TypeError('replaceAll must be called with a global RegExp');
                        }
                    }
                    const replace = searchValue[Symbol.replace];
                    if (replace != null) {
                        return Reflect.apply(replace, searchValue, [this, replaceValue]);
                    }
                }
                const str = String(this);
                const search = String(searchValue);
                if (search === '') {
                    if (typeof replaceValue === 'function') {
                        let result = String(replaceValue('', 0, str));
                        for (let i = 0; i < str.length; i += 1) {
                            result += str[i] + String(replaceValue('', i + 1, str));
                        }
                        return result;
                    }
                    return str.replace(/(?:)/g, replaceValue);
                }
                const pattern = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                return str.replace(new RegExp(pattern, 'g'), replaceValue);
            }
        });
    }
}
