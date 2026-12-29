import { createPinia, disposePinia } from 'pinia'
import { createApp } from 'vue'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { defineClassStore } from '../src/index.js'
import { classActions, debounce, singleFlight, throttle } from '../src/action-entry.js'

class Search {
  queries: string[] = []
  positions: number[] = []
  offline = false

  @debounce(100)
  search(text: string, page = 1) {
    this.queries.push(`${text}:${page}`)
  }

  @throttle(100)
  scroll(position: number) {
    this.positions.push(position)
  }

  @singleFlight
  async load(id: string) {
    if (this.offline) throw new Error('offline')
    return id
  }

  @singleFlight
  async preview(id: string) {
    return `preview:${id}`
  }
}

const useSearch = defineClassStore('search', Search)

function createSearch() {
  const pinia = createPinia().use(classActions)
  createApp({}).use(pinia)
  onTestFinished(() => disposePinia(pinia))
  return useSearch(pinia)
}

afterEach(() => {
  vi.useRealTimers()
})

it('debounces from the last call and reports only that action to Pinia', () => {
  vi.useFakeTimers()
  const store = createSearch()
  const action = vi.fn()
  store.$onAction(action)
  const { search } = store

  search('v')
  vi.advanceTimersByTime(80)
  search('vue', 2)
  vi.advanceTimersByTime(99)
  expect(action).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(store.queries).toEqual(['vue:2'])
  expect(action).toHaveBeenCalledTimes(1)
  expect(action).toHaveBeenCalledWith(expect.objectContaining({ name: 'search', args: ['vue', 2] }))
})

it('throttles immediately and keeps only the last call in each window', () => {
  vi.useFakeTimers()
  const store = createSearch()
  const action = vi.fn()
  store.$onAction(action)

  store.scroll(1)
  store.scroll(2)
  vi.advanceTimersByTime(99)
  store.scroll(3)
  expect(store.positions).toEqual([1])
  vi.advanceTimersByTime(1)
  store.scroll(4)
  expect(store.positions).toEqual([1, 3])
  vi.advanceTimersByTime(200)
  expect(store.positions).toEqual([1, 3, 4])
  expect(action).toHaveBeenCalledTimes(3)
  expect(vi.getTimerCount()).toBe(0)
})

it('cancels pending timers only for the disposed store', () => {
  vi.useFakeTimers()
  const first = createSearch()
  const second = createSearch()
  first.search('first')
  first.scroll(1)
  first.scroll(2)
  second.search('second')
  second.scroll(3)
  second.scroll(4)
  first.$dispose()
  expect(() => first.search('late')).toThrow(/disposed/)
  expect(vi.getTimerCount()).toBe(2)
  vi.runAllTimers()
  expect(first.queries).toEqual([])
  expect(first.positions).toEqual([1])
  expect(second.queries).toEqual(['second:1'])
  expect(second.positions).toEqual([3, 4])
})

it('shares a pending read only for the same store, method and id', async () => {
  const store = createSearch()
  const other = createSearch()
  const action = vi.fn()
  store.$onAction(action)

  const first = store.load('a')
  expect(store.load('a')).toBe(first)
  const second = store.load('b')
  const preview = store.preview('a')
  const independent = other.load('a')
  expect(independent).not.toBe(first)
  expect(action).toHaveBeenCalledTimes(3)
  expect(await Promise.all([first, second, preview, independent])).toEqual(['a', 'b', 'preview:a', 'a'])

  await store.load('a')
  expect(action).toHaveBeenCalledTimes(4)
})

it('shares rejections and permits an immediate retry', async () => {
  const store = createSearch()
  store.offline = true
  const failed = store.load('a')
  expect(store.load('a')).toBe(failed)
  await expect(failed).rejects.toThrow('offline')
  store.offline = false
  await expect(store.load('a')).resolves.toBe('a')
})

it('shares the first read even if a synchronous action listener re-enters it', async () => {
  const store = createSearch()
  let nested: Promise<string> | undefined
  const unsubscribe = store.$onAction(() => {
    unsubscribe()
    nested = store.load('a')
  })
  const first = store.load('a')
  expect(nested).toBe(first)
  await expect(first).resolves.toBe('a')
})
