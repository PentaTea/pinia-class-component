import type { PiniaPlugin } from 'pinia'
import { onScopeDispose, toRaw, watch } from 'vue'
import { classStore, fields, type ClassInfo } from './store.js'

/** Select an instance field for classPersist. Base and derived initializers share the same instance. */
export function persist<This extends object>(_: undefined, context: ClassFieldDecoratorContext<This>) {
  if (context?.kind !== 'field' || context.static || context.private || typeof context.name !== 'string') {
    throw new TypeError('@persist requires a public instance field with a string name.')
  }

  const { name } = context
  context.addInitializer(function () {
    if (!Object.hasOwn(this, fields)) {
      Object.defineProperty(this, fields, { value: new Set<string>() })
    }
    const names = Reflect.get(this, fields) as Set<string>
    names.add(name)
  })
}

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

/** Restore and save selected JSON fields under the store ID. */
export function classPersist(storage?: StorageLike): PiniaPlugin {
  return ({ store, options, pinia }) => {
    const id = store.$id
    const info = Reflect.get(options, classStore) as ClassInfo | undefined
    if (typeof info?.fields !== 'function' || !(id in pinia.state.value)) return
    if (!storage && typeof window === 'undefined') return
    const names = info.fields()
    if (!names.length) return

    const warn = (error: unknown) => console.warn(`[classPersist] Store "${id}"`, error)
    let target: StorageLike
    try {
      target = storage ?? window.localStorage
    } catch (error) {
      warn(error)
      return
    }

    // Existing Pinia state, including an SSR payload, takes priority over storage.
    const state = store.$state
    if (info.fresh.delete(toRaw(state))) {
      try {
        const saved = JSON.parse(target.getItem(id) ?? 'null')
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
          for (const key of names) if (Object.hasOwn(saved, key)) state[key] = saved[key]
        }
      } catch (error) {
        warn(error)
      }
    }

    // Track only selected values, following Pinia when HMR replaces the state.
    function snapshot() {
      try {
        const current = store.$state
        return JSON.stringify(Object.fromEntries(names.map(key => [key, current[key]])))
      } catch (error) {
        warn(error)
      }
    }
    let last = snapshot()
    function save(value: string | undefined) {
      if (value === undefined || value === last) return
      try {
        target.setItem(id, value)
        last = value
      } catch (error) {
        warn(error)
      }
    }
    watch(snapshot, save)
    onScopeDispose(() => save(snapshot()))
  }
}
