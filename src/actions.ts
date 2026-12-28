import type { PiniaPluginContext, StoreGeneric } from 'pinia'
import { effectScope, onScopeDispose, toRaw } from 'vue'
import { classStore } from './store.js'

type Action<Args extends unknown[], Result> = (...args: Args) => Result
type ActionContext = { store: StoreGeneric; onDispose(cleanup: () => void): void }
type Wrapper<Args extends unknown[], Result> = (
  run: Action<Args, Result>,
  context: ActionContext,
) => Action<Args, Result>

// A reusable scheduler accepts any parameters. Only void methods can be delayed.
type Trigger = <This, Args extends unknown[], Result>(
  method: (this: This, ...args: Args) => Result,
  context: [Result] extends [void] ? ClassMethodDecoratorContext<This, Action<Args, Result>> : never,
) => (this: This, ...args: Args) => void
type Decorator<Args extends unknown[], Result> = <This>(
  method: (this: This, ...args: Args) => Result,
  context: ClassMethodDecoratorContext<This, Action<Args, Result>>,
) => (this: This, ...args: Args) => Result

const wrap = Symbol('wrap')
const installed = new WeakSet<object>()

/** Create a method decorator with independent state for each store and method. */
export function perInstance(factory: <Args extends unknown[]>(
  run: Action<Args, void>, context: ActionContext,
) => Action<Args, void>): Trigger
export function perInstance<Args extends unknown[], Result>(factory: Wrapper<Args, Result>): Decorator<Args, Result>
export function perInstance<Args extends unknown[], Result>(factory: Wrapper<Args, Result>) {
  return function <This>(
    method: (this: This, ...args: Args) => Result,
    context: ClassMethodDecoratorContext<This, Action<Args, Result>>,
  ): (this: This, ...args: Args) => Result {
    if (context?.kind !== 'method' || context.static || context.private || typeof context.name !== 'string') {
      throw new TypeError('Action decorators require a public instance method.')
    }
    if (wrap in method) throw new TypeError('Use one action decorator per method.')

    function action(this: This, ...args: Args) {
      if (!installed.has(toRaw(this) as object)) {
        throw new Error('Register pinia.use(classActions) before creating the store.')
      }
      return method.apply(this, args)
    }
    return Object.assign(action, { [wrap]: factory })
  }
}

// Keep all wrappers in one scope so disposal and hot replacement clean up identically.
function bindActions(store: StoreGeneric, actions: Record<string, unknown>) {
  const scope = effectScope(true)
  scope.run(() => {
    for (const [key, method] of Object.entries(actions)) {
      if (typeof method !== 'function' || !(wrap in method)) continue
      const factory = method[wrap]
      if (typeof factory !== 'function') continue
      const invoke = factory(store[key], { store, onDispose: onScopeDispose })
      store[key] = (...args: unknown[]) => {
        if (!scope.active) throw new Error('The store is disposed.')
        return invoke(...args)
      }
    }
  })
  return scope
}

/** Wrap bound actions so $onAction sees only real executions. */
export function classActions({ store, options, pinia }: PiniaPluginContext) {
  // Pinia builds a temporary store for HMR. Its actions must stay unbound.
  if (!(classStore in options) || !(store.$id in pinia.state.value)) return
  const raw = toRaw(store)
  if (installed.has(raw)) return
  installed.add(raw)
  let scope = bindActions(store, options.actions)
  onScopeDispose(() => {
    installed.delete(raw)
    scope.stop()
  })

  // The dev-only hook runs after Pinia and its devtools replace the bound actions.
  const hotUpdate = store._hotUpdate
  if (typeof hotUpdate === 'function') {
    store._hotUpdate = (next: StoreGeneric) => {
      scope.stop()
      hotUpdate(next)
      scope = bindActions(store, toRaw(next))
    }
  }
}
