import { perInstance } from 'pinia-class-component/actions'

const active = new WeakMap<object, Map<string, number>>()

/**
 * Declare a boolean field such as saving = false and use @loading('saving').
 * Methods sharing that field share a counter. $reset() resets the field even
 * while requests are running, so wait for completion before resetting.
 */
export function loading<Key extends string>(key: Key) {
  return function <This extends Record<Key, boolean>, Args extends unknown[], Value>(
    method: (this: This, ...args: Args) => Promise<Value>,
    context: ClassMethodDecoratorContext<This, (...args: Args) => Promise<Value>>,
  ) {
    return perInstance<Args, Promise<Value>>((run, { store, onDispose }) => {
      const counts = active.get(store) ?? new Map<string, number>()
      active.set(store, counts)
      onDispose(() => {
        active.delete(store)
        if (counts.delete(key)) store[key] = false
      })

      return async (...args) => {
        counts.set(key, (counts.get(key) ?? 0) + 1)
        store[key] = true
        try {
          return await run(...args)
        } finally {
          const count = counts.get(key)
          if (count === 1) {
            counts.delete(key)
            store[key] = false
          } else if (count) {
            counts.set(key, count - 1)
          }
        }
      }
    })(method, context)
  }
}
