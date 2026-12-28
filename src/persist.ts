const fields = new WeakMap<object, Set<string>>()

/** Include a public instance field in pinia-plugin-persistedstate v4's pick list. */
export function persist(_: undefined, context: ClassFieldDecoratorContext) {
  if (
    context?.kind !== 'field' || context.static || context.private ||
    typeof context.name !== 'string' || context.name.includes('.')
  ) {
    throw new TypeError('@persist requires a public instance field with a string name without dots.')
  }

  const { metadata, name } = context
  if (!metadata) {
    throw new Error('@persist needs decorator metadata. Polyfill Symbol.metadata before importing your stores.')
  }

  const names = fields.get(metadata) ?? new Set<string>()
  names.add(name)
  fields.set(metadata, names)
}

export function persistenceFor(Store: new () => object) {
  const metadata = Reflect.get(Store, Symbol.metadata ?? Symbol.for('Symbol.metadata'))
  const names = fields.get(metadata)
  if (!names) return
  return {
    pick: [...names],
    // v3 ignores pick. Reject it before it restores or subscribes to the entire store.
    beforeRestore({ store }: { store: { $dispose(): void } }) {
      store.$dispose()
      throw new Error('@persist requires pinia-plugin-persistedstate v4. Upgrade from v3 before using this store.')
    },
  }
}
