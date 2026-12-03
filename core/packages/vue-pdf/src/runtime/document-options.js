export function withDocumentOptions(options, overrides) {
    return Object.create(
        new Proxy(options, { get: (target, key) => Reflect.get(target, key) }),
        Object.getOwnPropertyDescriptors(overrides)
    );
}
