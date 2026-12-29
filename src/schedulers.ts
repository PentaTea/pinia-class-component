import { perInstance } from './actions.js'

type Method<Store, Args extends unknown[], Result> = (this: Store, ...args: Args) => Result
type Context<Store, Args extends unknown[], Result> =
  ClassMethodDecoratorContext<Store, Method<Store, Args, Result>>

/** Run the last call once the action has been quiet for ms. */
export function debounce(ms: number) {
  return schedule('debounce', ms)
}

/** Run immediately, then at most one latest call per interval. */
export function throttle(ms: number) {
  return schedule('throttle', ms)
}

function schedule(mode: 'debounce' | 'throttle', ms: number) {
  return perInstance((run, { onDispose }) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let pending: Parameters<typeof run> | undefined

    function flush() {
      const args = pending
      pending = undefined
      // Start the next throttle window before run, which may call back into this action.
      timer = mode === 'throttle' && args ? setTimeout(flush, ms) : undefined
      if (args) run(...args)
    }

    onDispose(() => {
      clearTimeout(timer)
      pending = undefined
    })

    return (...args) => {
      pending = args
      if (mode === 'debounce') {
        clearTimeout(timer)
        timer = setTimeout(flush, ms)
      } else if (timer === undefined) {
        flush()
      }
    }
  })
}

/** Share a pending read for one string id until it fulfills or rejects. */
export function singleFlight<Store, Args extends [string, ...unknown[]], Value>(
  method: Method<Store, Args, Promise<Value>>,
  context: Args['length'] extends 1 ? Context<Store, Args, Promise<Value>> : never,
) {
  return perInstance<Args, Promise<Value>>((run, { onDispose }) => {
    const pending = new Map<Args[0], Promise<Value>>()
    onDispose(() => pending.clear())

    return (...args) => {
      const id = args[0]
      const existing = pending.get(id)
      if (existing) return existing

      // Pinia listeners and synchronous watchers can re-enter before run returns.
      let resolve!: (value: Promise<Value>) => void
      let reject!: (reason: unknown) => void
      const request = new Promise<Value>((ok, fail) => {
        resolve = ok
        reject = fail
      })
      pending.set(id, request)
      try {
        resolve(run(...args))
      } catch (error) {
        reject(error)
      }
      const clear = () => pending.delete(id)
      request.then(clear, clear)
      return request
    }
  })(method, context)
}
