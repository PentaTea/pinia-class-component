import { acceptHMRUpdate, createPinia, disposePinia } from 'pinia'
import { createSSRApp } from 'vue'
import { expect, it, onTestFinished, vi } from 'vitest'
import { defineClassStore } from '../src/index.js'
import { classActions, debounce, perInstance } from '../src/action-entry.js'

function app() {
  const pinia = createPinia().use(classActions)
  createSSRApp({}).use(pinia)
  onTestFinished(() => disposePinia(pinia))
  return pinia
}

class Search {
  queries: string[] = []
  normalize(text: string) { return text.trim() }

  @debounce(100)
  search(text: string) { this.queries.push(this.normalize(text)) }
}

class People extends Search {
  override normalize(text: string) { return super.normalize(text).replace(/^@/, '') }
}

class Quick extends People {
  @debounce(10)
  override search(text: string) { super.search(text) }
}

it('uses only the selected action scheduler and dispatches this calls to the child', () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  class Direct extends People {
    override search(text: string) { super.search(text) }
  }
  const pinia = app()
  const inherited = defineClassStore('people', People)(pinia)
  const direct = defineClassStore('direct', Direct)(pinia)
  const quick = defineClassStore('quick', Quick)(pinia)
  const names: string[] = []
  quick.$onAction(({ name }) => names.push(name))

  for (const store of [inherited, direct, quick]) {
    store.search('@a')
    store.search(' @ada ')
  }
  expect(direct.queries).toEqual(['a', 'ada'])
  expect(names).toEqual([])
  vi.advanceTimersByTime(10)
  expect(quick.queries).toEqual(['ada'])
  expect(names).toEqual(['search', 'normalize'])
  expect(inherited.queries).toEqual([])
  vi.advanceTimersByTime(90)
  expect(inherited.queries).toEqual(['ada'])
  expect(vi.getTimerCount()).toBe(0)
})

it('isolates a custom decorator even when two stores share the same method', () => {
  const once = perInstance(run => {
    let called = false
    return (...args) => {
      if (called) return
      called = true
      run(...args)
    }
  })
  class Parent {
    count = 0
    @once increment() { this.count++ }
  }
  class Child extends Parent {}
  const pinia = app()
  const parent = defineClassStore('parent', Parent)(pinia)
  const child = defineClassStore('child', Child)(pinia)
  parent.increment()
  parent.increment()
  child.increment()
  child.increment()
  expect([parent.count, child.count]).toEqual([1, 1])
})

it('restores the inherited scheduler when a hot update removes an override', () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  const usePeople = defineClassStore('people', Quick)
  const store = usePeople(app())
  const { search } = store
  search('stale')
  const update = acceptHMRUpdate(usePeople, { data: {} })
  update({ usePeople: defineClassStore('people', People) })
  search('@ada')
  vi.advanceTimersByTime(99)
  expect(store.queries).toEqual([])
  vi.advanceTimersByTime(1)
  expect(store.queries).toEqual(['ada'])
})
