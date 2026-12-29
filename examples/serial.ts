import { perInstance } from 'pinia-class-component/actions'

/**
 * Queue writes in call order, starting on the next microtask.
 * Arguments are kept by reference. Pass a snapshot if the draft may change.
 * Disposal lets a running write finish and rejects queued writes at their turn.
 */
export function serial<This, Args extends unknown[], Value>(
  method: (this: This, ...args: Args) => Promise<Value>,
  context: ClassMethodDecoratorContext<This, (...args: Args) => Promise<Value>>,
) {
  return perInstance<Args, Promise<Value>>((run, { onDispose }) => {
    let tail: Promise<unknown> = Promise.resolve()
    let disposed = false
    onDispose(() => { disposed = true })

    return (...args) => {
      const result = tail.then(() => {
        if (disposed) throw new Error('Store disposed before write started.')
        return run(...args)
      })
      // Only the queue absorbs the failure. The caller still gets the rejection.
      tail = result.catch(() => undefined)
      return result
    }
  })(method, context)
}
