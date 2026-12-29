# Upgrading to 1.0

## From 1.0.0-alpha.0

Existing `defineStore(id, fromClass(Model))` calls work unchanged. For stores without extra options, `defineClassStore(id, Model)` does the same thing.

| API | Import from |
| --- | --- |
| `defineClassStore`, `fromClass` | `pinia-class-component` |
| `classActions`, `perInstance`, `debounce`, `throttle`, `singleFlight` | `pinia-class-component/actions` |
| `classPersist`, `persist` | `pinia-class-component/persist` |

Keep `pinia.use(classActions)` if you use action decorators. For persistence, choose one path per store.

- **Keep field decorators.** Import `persist` from the new path and register `pinia.use(classPersist())` before creating stores. Remove the previous persistence plugin for these stores. Disable global options such as `auto: true` that could write every field. The default reads a JSON object from browser localStorage under the store ID. Check existing keys and stored values before deploying.
- **Keep your existing storage plugin.** Remove `@persist` and set its native options explicitly. For example, with `pinia-plugin-persistedstate` v4, use `defineStore('cart', { ...fromClass(Cart), persist: { pick: ['items'] } })`.

The package no longer needs `Symbol.metadata`. Remove any setup imported solely for this library. For the new subpaths, use `moduleResolution` set to `bundler` with Vite or `nodenext` with Node.js. See the [registration examples](README.md#optional-decorators).

## From 0.9.x

Version 1.0 replaces `@Store`, the `Pinia` base class and `createDecorator`. Stay on the 0.9 line while you migrate call sites.

### 1. Move calls behind a use function

Record each store's actual `$id` and persistence key. Version 0.9 resolves the ID from `name`, then `id`, then the class name. Keep it stable across the change.

```ts
// While still on 0.9, keep the existing decorated class.
export const useCart = () => new CartStore()
```

Replace `new CartStore()` with `useCart()` in components, routes and other actions. Move top-level calls into setup or request handlers. Check dynamic constructor registries, re-exports and test helpers separately.

### 2. Replace the definition

```ts
import { defineClassStore } from 'pinia-class-component'

class Cart {
  items: string[] = []
  get count() { return this.items.length }
  add(sku: string) { this.items.push(sku) }
}

export const useCart = defineClassStore('CartStore', Cart)
export type CartStore = ReturnType<typeof useCart>
```

Use your recorded ID in place of `'CartStore'`. Exporting the old name as a type makes remaining constructor calls fail at compile time. When migrating definitions gradually, use separate package aliases for the two versions and keep exactly one definition per ID.

### 3. Check behavior

- Keep plain TypeScript base classes. Remove library-specific base classes and decorators. A child override replaces a parent method's decorator. A parent field marked with `@persist` stays selected when its default changes.
- Keep field defaults local. Move fetching, storage access and listeners out of constructors. Test two Pinia instances and a reset.
- Port method decorators to [perInstance](README.md#make-a-decorator). If you still compile legacy decorators, migrate plain classes first and switch the compiler setting separately.
- Keep existing plugin settings by spreading `fromClass(Cart)` into native store options. Check both newly written and historical records. Changing the field selection does not erase existing records.
- For SSR, create Pinia and register plugins per request. Verify server rendering, client hydration and callbacks outside setup.
