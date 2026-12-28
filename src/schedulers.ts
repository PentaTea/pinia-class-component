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
export function singleFlight<Store, Args extends unknown[], Result extends Promise<unknown>>(
  method: Method<Store, Args, Result>,
  context: [Args] extends [[string]] ? Context<Store, Args, Result> : never,
) {
  return perInstance<Args, Result>((run, { onDispose }) => {
    const pending = new Map<Args[0], Result>()
    onDispose(() => pending.clear())

    return (...args) => {
      const id = args[0]
      const existing = pending.get(id)
      if (existing) return existing

      const request = run(...args)
      pending.set(id, request)
      const clear = () => pending.delete(id)
      request.then(clear, clear)
      return request
    }
  })(method, context)
}
