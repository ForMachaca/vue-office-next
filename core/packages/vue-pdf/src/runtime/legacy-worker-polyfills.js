if (typeof Object.hasOwn !== 'function') {
    Object.defineProperty(Object, 'hasOwn', {
        configurable: true,
        writable: true,
        value: function hasOwn(object, key) {
            return Object.prototype.hasOwnProperty.call(object, key);
        }
    });
}

for (const { prototype } of [Array, String, Object.getPrototypeOf(Int8Array)]) {
    if (typeof prototype.at !== 'function') {
        Object.defineProperty(prototype, 'at', {
            configurable: true,
            writable: true,
            value: function at(index) {
                const offset = Math.trunc(index) || 0;
                const position = offset < 0 ? this.length + offset : offset;
                return position >= 0 && position < this.length ? this[position] : undefined;
            }
        });
    }
}

if (typeof String.prototype.replaceAll !== 'function') {
    Object.defineProperty(String.prototype, 'replaceAll', {
        configurable: true,
        writable: true,
        value: function replaceAll(searchValue, replaceValue) {
            if (searchValue instanceof RegExp) {
                if (!searchValue.flags.includes('g')) {
                    throw new TypeError('replaceAll must be called with a global RegExp');
                }
                return this.replace(searchValue, replaceValue);
            }
            const pattern = String(searchValue).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return this.replace(new RegExp(pattern, 'g'), replaceValue);
        }
    });
}
