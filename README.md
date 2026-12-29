# pinia-class-component

Write a TypeScript class and get a native Pinia store. Fields hold state, getters compute values, and methods become actions.

```sh
npm install pinia-class-component pinia
```

Use Vue 3.5.11+ with Pinia 2.3.1, 3 or 4. Upgrading from 0.9 or the 1.0 preview? See the [migration guide](MIGRATION.md).

## A store in one class

```ts
import { defineClassStore } from 'pinia-class-component'

class Cart {
  items: string[] = []

  get count() {
    return this.items.length
  }

  add(sku: string) {
    this.items.push(sku)
  }
}

export const useCart = defineClassStore('cart', Cart)
```

Install Pinia as usual. Call the store in component setup.

```ts
import { storeToRefs } from 'pinia'
import { useCart } from './cart'

const cart = useCart()
const { count } = storeToRefs(cart)
const { add } = cart

add('apple')        // count.value is 1
cart.$reset()       // count.value is 0
```

No decorators or extra plugins are required. Each Pinia instance and each reset gets fresh field defaults. For SSR, pass the request's Pinia instance to `useCart(pinia)` outside component setup.

## Inherit behavior

Use ordinary TypeScript base classes, including abstract and generic classes. Register only the concrete classes you want to use as stores.

```ts
import { defineClassStore } from 'pinia-class-component'

abstract class List<T> {
  items: T[] = []
  get count() { return this.items.length }
  add(item: T) { this.items.push(item) }
}

class Tags extends List<string> {
  override add(tag: string) {
    const name = tag.trim()
    if (name && !this.items.includes(name)) super.add(name)
  }
}

export const useTags = defineClassStore('tags', Tags)
```

The closest method or getter wins. Calls through `this` reach the override. A call to `super.add()` runs the parent implementation inside the current action. Give each store a distinct, stable ID to keep its state independent.

## Native Pinia options

`defineClassStore('cart', Cart)` is shorthand for `defineStore('cart', fromClass(Cart))`. Spread the options to add a Pinia plugin's own settings or a native option.

```ts
import { defineStore } from 'pinia'
import { fromClass } from 'pinia-class-component'

export const useCart = defineStore('cart', {
  ...fromClass(Cart),
  // Add plugin options here.
})
```

## Optional decorators

Use standard TypeScript decorators (TypeScript 5+ with `experimentalDecorators` disabled). No metadata setup is needed. For the subpath imports, use a module resolver that understands package exports, such as `bundler` with Vite or `nodenext` with Node.js.

Register the plugins you use once per Pinia instance, before creating stores.

```ts
import { createPinia } from 'pinia'
import { classActions } from 'pinia-class-component/actions'
import { classPersist } from 'pinia-class-component/persist'

const pinia = createPinia()
pinia.use(classActions)    // for action decorators
pinia.use(classPersist())  // for @persist
app.use(pinia)
```

```ts
import { defineClassStore } from 'pinia-class-component'
import { debounce, singleFlight, throttle } from 'pinia-class-component/actions'
import { persist } from 'pinia-class-component/persist'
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

export const useCards = defineClassStore('cards', Cards)
```

### Actions

| Decorator | Behavior |
| --- | --- |
| `@debounce(ms)` | Run the last call after a quiet interval. Synchronous `void` methods only. |
| `@throttle(ms)` | Run immediately and keep the last pending call for the next interval. Synchronous `void` methods only. |
| `@singleFlight` | Share a pending promise for one string ID. Release it on success or failure. Use for reads where the ID fully identifies the result. |

Decorators follow the method. An inherited method keeps its decorator. An override chooses its own, and `super` runs directly without a second timer or action event. Use one action decorator per method.

Components sharing a store share its timers and pending reads. Pinia's `$onAction` observes actual executions. `$dispose()` cancels pending timers. Component unmount and `$reset()` do not. A running request may still finish.

### Persistence

`@persist` selects a top-level field for saving and restoring. Inherited selections follow the field name, even when a subclass changes its default. Without `classPersist()`, the field behaves like ordinary state.

- The default is browser `localStorage` under the store ID. Pass a synchronous object with `getItem` and `setItem` to use other storage, for example `classPersist(sessionStorage)` in a browser.
- Use small, JSON-compatible values. Each selected field is restored as a whole, including every nested property. Use a separate field for data you want to keep in memory. The plugin does no schema validation.
- Nested edits are batched, `$reset()` restores defaults, and disposal flushes pending edits. Read, write and JSON errors produce a warning and leave the store usable.
- Preload a separate state snapshot, such as a deserialized SSR payload. It takes priority over storage. Avoid reusing the live object returned by a state factory. Subsequent edits are saved. The default plugin skips storage on the server.
- For custom serialization, migrations or other policies, use your preferred Pinia plugin through `fromClass`. Use one persistence mechanism per store.

### Make a decorator

`perInstance` gives each store method its own wrapper around the bound Pinia action. For example, use Lodash to set a maximum wait during continuous input.

```ts
import { debounce } from 'lodash-es'
import { perInstance } from 'pinia-class-component/actions'

const settled = (ms: number) =>
  perInstance((run, { onDispose }) => {
    const task = debounce(run, ms, { maxWait: 3 * ms })
    onDispose(task.cancel)
    return task
  })
```

Use `@settled(300)` on a synchronous `void` action. A wrapper returning a value can declare its contract with `perInstance<[id: string], Promise<Card>>(...)`. The factory also receives `store`. Register cleanup during factory execution.

See the tested examples for [Lodash](examples/settled.ts), [queued writes](examples/serial.ts) and [concurrent loading indicators](examples/loading.ts).

## Class conventions

- Use public writable data fields, getter-only accessors and prototype methods. Keep construction synchronous, repeatable and free of I/O. Pinia creates state lazily. With preloaded state, `classPersist` may construct once to discover field names.
- Initialize every state field. SSR payloads must preserve all top-level state keys so Pinia can create refs for them. Plain JSON drops `undefined`, so use a default such as `null` or a serializer that preserves it.
- Pinia supplies the store proxy as `this`. Avoid instance checks, private fields, arrow fields, setters, Vue refs as data and Pinia's reserved members. Access helpers such as `$reset()` on the returned store.
- TypeScript represents a getter without a setter as a readonly property. A `readonly` field would be typed as a getter even though it is data at runtime. Use writable fields for state.
- For Vite HMR, keep the [native Pinia accept handler](https://pinia.vuejs.org/cookbook/hot-module-replacement.html). Reload after changing persistence selections or plugin configuration.

## Development

Use Node 24.11+ and npm. Run `npm ci`, then `npm run check` for strict type checks, runtime tests and ESM/CommonJS builds.

[MIT](LICENSE)
