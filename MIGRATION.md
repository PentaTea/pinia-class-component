# From 0.9.x to 1.0

The 0.9.x maintenance branch fixes class field isolation and reset separately. Use it if you need the existing decorators and constructor syntax. The 1.0 preview replaces the old `@Store`, `Pinia` base and `createDecorator` exports.

## 1. Migrate calls while still on 0.9.x

Record the current store's **actual** `$id` and persistence key. Version 0.9 resolves the ID from `name`, then `id`, then the class name. Keep it stable across the change.

```ts
// In the existing module, keep the old decorated class for now.
export const useCart = () => new CartStore()
```

Replace `new CartStore()` with `useCart()` in components, routes and other actions. Move top-level calls into setup or request handlers. Check dynamic constructor registries, re-exports and test helpers separately. This step changes the call sites only.

## 2. Replace the definition

```ts
import { defineStore } from 'pinia'
import { fromClass } from 'pinia-class-component'

class Cart {
  items: string[] = []
  get count() { return this.items.length }
  add(sku: string) { this.items.push(sku) }
}

export const useCart = defineStore('CartStore', fromClass(Cart))
export type CartStore = ReturnType<typeof useCart>
```

Use your recorded ID in place of `'CartStore'`. Only export the instance type under the old class name. Leftover constructor calls will now fail to compile. When migrating definitions gradually, use separate package aliases for the two versions and keep exactly one definition per ID.

## 3. Move behavior deliberately

- Keep field defaults local, for example `items: string[] = []`. Move fetching, storage access and listeners out of constructors. Test two Pinia instances and a reset.
- Replace inherited helpers with ordinary functions or call another store inside an action. Use a method for parameterized lookups, or a getter that returns a query function.
- Port method decorators to [perInstance](README.md#make-a-decorator). New decorators use standard TypeScript semantics. If your project still compiles legacy decorators, migrate the plain classes first and switch the compiler setting separately.
- Keep existing plugin options by spreading `fromClass(Cart)` into the options object. To adopt `@persist`, migrate to the supported v4 plugin first. Check both new writes and old records. Version 3's `paths` option can still restore unselected historical fields. Changing the selection does not erase old records.
- In an SSR app, create Pinia and register plugins for each request. Validate the production render, client hydration and callbacks outside setup. Keep the store ID stable across server and client.
