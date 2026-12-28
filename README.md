# pinia-class-component

Write a plain TypeScript class and get a native Pinia store. Fields hold state, getters compute values, and methods become actions.

This branch is a **1.0 preview**. Existing users can follow the [migration guide](MIGRATION.md). To try the local build, run `npm ci && npm pack` in this checkout, then install the resulting `.tgz` in a Vue 3.5 application with Pinia.

## A store in one class

```ts
import { defineStore } from 'pinia'
import { fromClass } from 'pinia-class-component'

class Cart {
  items: string[] = []

  get count() {
    return this.items.length
  }

  add(sku: string) {
    this.items.push(sku)
  }
}

export const useCart = defineStore('cart', fromClass(Cart))
```

Call the store in component setup after installing Pinia.

```ts
import { storeToRefs } from 'pinia'
import { useCart } from './cart'

const cart = useCart()
const { count } = storeToRefs(cart)
const { add } = cart

add('apple')        // count.value is 1
cart.$reset()       // count.value is 0
```

No decorators or extra plugins are required here. Pinia creates state lazily. Each instance and each reset gets fresh field initializers. For SSR, pass the request's Pinia instance to `useCart(pinia)` outside component setup.

## Optional decorators

Use **standard TypeScript decorators** with `experimentalDecorators` disabled. The following example opts into both action scheduling and persistence.

```ts
import { defineStore } from 'pinia'
import { debounce, fromClass, persist, singleFlight, throttle } from 'pinia-class-component'
import { api } from './api'

class Cards {
  @persist favorites: string[] = []
  query = ''
  offset = 0

  @debounce(300)
  filter(text: string) { this.query = text }

  @throttle(100)
  scroll(y: number) { this.offset = y }

  @singleFlight
  async load(id: string) { return api.card(id) }
}

export const useCards = defineStore('cards', fromClass(Cards))
```

Register only the plugins you use, once per app, before creating stores.

```ts
import { createPinia } from 'pinia'
import { classActions } from 'pinia-class-component'
import persistedstate from 'pinia-plugin-persistedstate'

const pinia = createPinia()
pinia.use(classActions)    // for action decorators
pinia.use(persistedstate)  // for @persist, in the browser
app.use(pinia)
```

| Decorator | Behavior |
| --- | --- |
| `@debounce(ms)` | Run the last call after a quiet interval. Synchronous `void` methods only. |
| `@throttle(ms)` | Run immediately and keep the last pending call for the next interval. Synchronous `void` methods only. |
| `@singleFlight` | Share a pending promise for one string ID. Release it on success or failure. Use for reads where the ID fully identifies the result. |
| `@persist` | Select this field for both saving and restoring via `pinia-plugin-persistedstate` v4. |

Use one scheduler per method. Components sharing a store also share its timers and pending reads. Pinia's `$onAction` observes actual executions. `$dispose()` cancels pending timers. Component unmount and `$reset()` do not. An in-flight request may still finish, so check that results are current before committing them.

### Persistence setup

Install the storage plugin separately. Use `pinia-plugin-persistedstate@4.2.0` with Pinia 2.3.1, or `4.7.1` with Pinia 3 or 4. Existing plugin registrations work. In SSR, skip the browser plugin on the server or provide request-local storage. Without the plugin the fields remain ordinary state. Unmarked stores follow your plugin's global defaults.

`@persist` needs decorator metadata at class definition time. Transforms that supply it directly need no setup. For `tsc` on a runtime without `Symbol.metadata`, import a small setup module **before** importing any decorated stores, on both client and server.

```ts
// metadata.ts
if (!('metadata' in Symbol)) {
  Object.defineProperty(Symbol, 'metadata', { value: Symbol.for('Symbol.metadata') })
}
```

Use an explicit native `persist` option instead of field decorators for per-store storage, migrations or custom serializers. Spreading options lets Pinia type-check plugin settings.

```ts
defineStore('cart', {
  ...fromClass(Cart),
  persist: { pick: ['items'], key: 'cart-v2' },
})
```

## Make a decorator

`perInstance` gives each store method its own wrapper around the bound Pinia action. A Lodash user can add a maximum wait without changing the store or the library.

```ts
import { debounce } from 'lodash-es'
import { perInstance } from 'pinia-class-component'

const settled = (ms: number) =>
  perInstance((run, { onDispose }) => {
    const task = debounce(run, ms, { maxWait: 3 * ms })
    onDispose(task.cancel)
    return task
  })
```

Use `@settled(300)` on a synchronous `void` action. A wrapper returning a value can declare its contract with `perInstance<[id: string], Promise<Card>>(...)`. The factory also receives `store`. Register cleanup during factory execution.

Copy the tested examples for [Lodash](examples/settled.ts), [queued writes](examples/serial.ts) or [concurrent loading indicators](examples/loading.ts). Each example states its disposal and concurrency rules.

## Class conventions

- Use a standalone class with public writable data fields, getter-only accessors and prototype methods. Keep initialization synchronous, repeatable and free of I/O. Hydration can skip construction.
- Reserve Pinia's `$` names and internal members. Avoid inheritance, arrow fields, setters, private members and Vue refs as fields. A getter can return a function for parameterized queries. Each invocation still runs that function.
- TypeScript represents a getter without a setter as a readonly property. Use writable fields for state. A `readonly` field would be typed as a getter even though it is data at runtime.
- Inside the class, `this` is typed as the business class. Access Pinia helpers such as `$reset()` on the returned store. Export the use function to keep callers from accidentally constructing a plain instance.
- For Vite HMR, keep the [native Pinia accept handler](https://pinia.vuejs.org/cookbook/hot-module-replacement.html). Action wrappers rebind using Pinia's development-only `_hotUpdate` when available. Reload after changing persistence fields or plugin configuration.

## Development

Use Node 24.11+ and npm. Run `npm ci`, then `npm run check` for strict type checks, runtime tests and ESM/CommonJS builds. The library has no bundled utility or storage dependency.

[MIT](LICENSE)
