import type { PiniaPluginContext, StoreGeneric } from 'pinia'
import { effectScope, onScopeDispose, toRaw, type EffectScope } from 'vue'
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
// Method parameters are bivariant in TS. Check that the wrapper handles every call.
type Decorator<Args extends unknown[], Result> =
  <This, M extends (this: This, ...args: Args) => Result>(
    method: M,
    context: [Parameters<M>] extends [Args] ? ClassMethodDecoratorContext<This, M> : never,
  ) => (this: This, ...args: Args) => Result

const wrap = Symbol.for('pinia-class-component/v1/wrap')
const installed = Symbol.for('pinia-class-component/v1/installed')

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
      if (!(installed in (this as object))) {
        throw new Error('Register pinia.use(classActions) before creating the store.')
      }
      return method.apply(this, args)
    }
    return Object.assign(action, { [wrap]: factory })
  }
}

function bindActions(store: StoreGeneric, actions: Record<string, unknown>, scope: EffectScope) {
  for (const [key, method] of Object.entries(actions)) {
    if (typeof method !== 'function' || !(wrap in method)) continue
    const factory = method[wrap]
    if (typeof factory !== 'function') continue
    const invoke = factory(store[key], { store, onDispose: onScopeDispose })
    store[key] = function scheduled(...args: unknown[]) {
      if (scope.active) return invoke(...args)
      // An action destructured before HMR should call its replacement.
      if (installed in store && store[key] !== scheduled) return store[key](...args)
      throw new Error('The store is disposed.')
    }
  }
}

/** Wrap bound actions so $onAction sees only real executions. */
export function classActions({ store, options, pinia }: PiniaPluginContext) {
  // Pinia builds a temporary store for HMR. Its actions must stay unbound.
  if (!(classStore in options) || !(store.$id in pinia.state.value) || installed in store) return
  const raw = toRaw(store)
  Object.defineProperty(raw, installed, { configurable: true, value: true })
  let scope = effectScope(true)
  onScopeDispose(() => {
    Reflect.deleteProperty(raw, installed)
    scope.stop()
  })

  function install(actions: Record<string, unknown>) {
    try {
      scope.run(() => bindActions(store, actions, scope))
    } catch (error) {
      // Pinia has already cached the store. Never leave partial wrappers behind.
      store.$dispose()
      throw error
    }
  }
  install(options.actions)

  // Rebind after Pinia and its devtools finish replacing the actions in development.
  const hotUpdate = store._hotUpdate
  if (typeof hotUpdate === 'function') {
    store._hotUpdate = (next: StoreGeneric) => {
      scope.stop()
      hotUpdate(next)
      scope = effectScope(true)
      install(toRaw(next))
    }
  }
}
