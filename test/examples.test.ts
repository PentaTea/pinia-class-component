import { acceptHMRUpdate, createPinia, disposePinia } from 'pinia'
import { defineClassStore } from 'pinia-class-component'
import { classActions } from 'pinia-class-component/actions'
import { createApp } from 'vue'
import { expect, expectTypeOf, it, onTestFinished, vi } from 'vitest'
import { loading } from '../examples/loading.js'
import { serial } from '../examples/serial.js'
import { settled } from '../examples/settled.js'

class Draft {
  busy = false
  writes: string[] = []
  previews: string[] = []

  @serial
  async save(text: string, wait?: Promise<void>) {
    this.writes.push(text)
    await wait
    return text
  }

  @loading('busy')
  async load(wait?: Promise<void>) {
    await wait
    return 42
  }

  @loading('busy')
  async refresh() {
    throw new Error('offline')
  }

  @settled(100)
  preview(text: string) {
    this.previews.push(text)
  }
}

const useDraft = defineClassStore('draft', Draft)

function app() {
  const pinia = createPinia().use(classActions)
  createApp({}).use(pinia)
  onTestFinished(() => disposePinia(pinia))
  return pinia
}

function pending() {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { promise, resolve, reject }
}

it('queues writes per store and continues after a rejected write', async () => {
  const store = useDraft(app())
  const first = pending()
  const failed = store.save('one', first.promise)
  const next = store.save('two')
  expectTypeOf(next).toEqualTypeOf<Promise<string>>()

  await expect(useDraft(app()).save('independent')).resolves.toBe('independent')
  expect(store.writes).toEqual(['one'])
  first.reject(new Error('conflict'))
  await expect(failed).rejects.toThrow('conflict')
  await expect(next).resolves.toBe('two')
  expect(store.writes).toEqual(['one', 'two'])
})

it('lets the active write finish and drops queued writes on disposal', async () => {
  const store = useDraft(app())
  const first = pending()
  const running = store.save('one', first.promise)
  const queued = store.save('two')
  await Promise.resolve()
  store.$dispose()
  first.resolve()
  await expect(running).resolves.toBe('one')
  await expect(queued).rejects.toThrow(/disposed/)
  expect(store.writes).toEqual(['one'])
})

it('keeps a shared flag set through concurrent calls and failures', async () => {
  const store = useDraft(app())
  const first = pending()
  const running = store.load(first.promise)
  expectTypeOf(running).toEqualTypeOf<Promise<number>>()
  expect(store.busy).toBe(true)
  const other = useDraft(app())
  await expect(other.refresh()).rejects.toThrow('offline')
  expect(other.busy).toBe(false)
  await store.load()
  await expect(store.refresh()).rejects.toThrow('offline')
  expect(store.busy).toBe(true)
  first.resolve()
  await expect(running).resolves.toBe(42)
  expect(store.busy).toBe(false)
})

it('clears the flag on disposal and ignores completions from the old store', async () => {
  const pinia = app()
  const old = useDraft(pinia)
  const running = old.load()
  old.$dispose()
  expect(old.busy).toBe(false)

  const fresh = useDraft(pinia)
  const current = pending()
  const next = fresh.load(current.promise)
  await running
  expect(fresh.busy).toBe(true)
  current.resolve()
  await next
  expect(fresh.busy).toBe(false)
})

it('bounds the Lodash delay during continuous input and cancels on disposal', () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  const store = useDraft(app())
  store.preview('a')
  for (const text of ['b', 'c', 'd']) {
    vi.advanceTimersByTime(80)
    store.preview(text)
  }
  vi.advanceTimersByTime(59)
  expect(store.previews).toEqual([])
  vi.advanceTimersByTime(1)
  expect(store.previews).toEqual(['d'])
  store.preview('e')
  vi.advanceTimersByTime(100)
  store.preview('f')
  store.$dispose()
  vi.runAllTimers()
  expect(store.previews).toEqual(['d', 'e'])
})

class InvalidExamples {
  count = 0
  busy = false

  // @ts-expect-error Serial writes must return a promise.
  @serial
  write() {}

  // @ts-expect-error The flag must be a declared boolean.
  @loading('count')
  async load() {}

  // @ts-expect-error The flag must exist on the store.
  @loading('missing')
  async fetch() {}

  // @ts-expect-error Loading tracks a promise.
  @loading('busy')
  refresh() {}

  // @ts-expect-error A delayed method cannot return an async result.
  @settled(10)
  async preview() {}
}

it('keeps pending counts independent across hot updates of the same store', async () => {
  const store = useDraft(app())
  const previous = store.load()
  const update = acceptHMRUpdate(useDraft, { data: {} })
  update({ useDraft: defineClassStore('draft', Draft) })
  const current = pending()
  const next = store.load(current.promise)
  await previous
  expect(store.busy).toBe(true)
  current.resolve()
  await next
  expect(store.busy).toBe(false)
})
