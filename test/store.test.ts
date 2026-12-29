import { acceptHMRUpdate, createPinia, defineStore, disposePinia, storeToRefs } from 'pinia'
import { createSSRApp } from 'vue'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { defineClassStore, fromClass } from '../src/index.js'
import { classActions, debounce, perInstance, throttle } from '../src/action-entry.js'

function app() {
  const pinia = createPinia().use(classActions)
  createSSRApp({}).use(pinia)
  onTestFinished(() => disposePinia(pinia))
  return pinia
}

afterEach(() => { vi.useRealTimers() })

it('constructs fresh state lazily and preserves native getters, actions and refs', () => {
  let created = 0
  class Cart {
    instance = ++created
    basket = { items: [] as string[] }
    get count() { return this.basket.items.length }
    add(sku: string) { this.basket.items.push(sku) }
    addAll(items: string[]) { items.forEach(item => this.add(item)) }
  }
  const useCart = defineStore('cart', fromClass(Cart))
  expect(created).toBe(0)
  const first = createPinia()
  const cart = useCart(first)
  const refs = storeToRefs(cart)
  const { addAll } = cart
  addAll(['a', 'b'])
  expect(cart).toBe(useCart(first))
  expect(refs.count.value).toBe(2)
  expect(Object.getPrototypeOf(cart.$state)).toBe(Object.prototype)
  expect(Object.keys(cart.$state)).toEqual(['instance', 'basket'])
  const other = useCart(createPinia())
  expect(other.count).toBe(0)
  expect(other.instance).toBe(2)
  const old = cart.basket
  cart.$reset()
  expect(cart.instance).toBe(3)
  expect(refs.count.value).toBe(0)
  expect(refs.basket.value).not.toBe(old)
  expect(other.basket).not.toBe(cart.basket)
})

it('uses server state without creating a second initial instance', () => {
  const create = vi.fn(() => 1)
  class Counter {
    n = create()
    get double() { return 2 * this.n }
    increment() { this.n++ }
  }
  const pinia = createPinia()
  pinia.state.value.counter = { n: 20 }
  const counter = defineStore('counter', fromClass(Counter))(pinia)
  counter.increment()
  expect(counter.double).toBe(42)
  expect(create).not.toHaveBeenCalled()
  counter.$reset()
  expect(counter.n).toBe(1)
})

it('inherits state and behavior with native this, super and independent store IDs', () => {
  class Parent {
    protected _name = ''
    get name() { return this._name }
    setName(name: string) { this._name = this.format(name) }
    format(name: string) { return name.trim() }
  }
  class Child extends Parent {}
  class Grandchild extends Child {
    override format(name: string) { return super.format(name).toUpperCase() }
    override get name() { return '@' + super.name }
  }

  const p = createPinia()
  const parent = defineClassStore('parent', Parent)(p)
  const child = defineClassStore('child', Child)(p)
  const grandchild = defineClassStore('grandchild', Grandchild)(p)
  const { setName } = child
  setName('AnyName')
  grandchild.setName(' lin ')
  expect(child.name).toBe('AnyName')
  expect(storeToRefs(grandchild).name.value).toBe('@LIN')
  expect(parent.name).toBe('')
  grandchild.$reset()
  expect(grandchild.name).toBe('@')
  expect(child.name).toBe('AnyName')
})

it('rejects fields that hide inherited methods', () => {
  class Parent { save() {} }
  class Child extends Parent {
    constructor() {
      super()
      Object.defineProperty(this, 'save', { value: 1, enumerable: true })
    }
  }
  expect(() => fromClass(Child).state()).toThrow(/save.*shadows/)
})

it('rejects unsupported members where they first become visible', () => {
  expect(() => fromClass(class { set count(n: number) {} })).toThrow(/getter/)
  expect(() => fromClass(class { $reset() {} })).toThrow(/\$reset/)
  expect(() => fromClass(class { action = () => 1 }).state()).toThrow(/method/)
  expect(() => fromClass(class { $state = 1 }).state()).toThrow(/\$state/)
  expect(() => class { @debounce(1) @throttle(1) search() {} }).toThrow(/one action/)
})

it('diagnoses missing registration and invalidates old callbacks on disposal', () => {
  class Draft { @debounce(10) save() {} }
  const useDraft = defineStore('draft', fromClass(Draft))
  expect(() => useDraft(createPinia()).save()).toThrow(/pinia.use\(classActions\)/)
  const pinia = app()
  const draft = useDraft(pinia)
  const { save } = draft
  draft.$dispose()
  expect(save).toThrow(/disposed/)
  expect(useDraft(pinia)).not.toBe(draft)
})

it('keeps method state independent and cleans up on application disposal', () => {
  const cleanup = vi.fn()
  const once = perInstance<[], void>((run, { onDispose }) => {
    let called = false
    onDispose(cleanup)
    return () => {
      if (!called) run()
      called = true
    }
  })
  class Counter {
    n = 0
    @once increment() { this.n++ }
    @once double() { this.n *= 2 }
  }
  const pinia = createPinia().use(classActions)
  createSSRApp({}).use(pinia)
  const counter = defineStore('counter', fromClass(Counter))(pinia)
  counter.increment()
  counter.increment()
  counter.double()
  expect(counter.n).toBe(2)
  disposePinia(pinia)
  expect(cleanup).toHaveBeenCalledTimes(2)
})

it('replaces scheduled actions during Pinia HMR and cancels the old timer', () => {
  vi.useFakeTimers()
  class Before {
    n = 1
    @debounce(10) step() { this.n++ }
  }
  class After {
    n = 0
    @debounce(5) step() { this.n += 10 }
  }
  const useStep = defineClassStore('step', Before)
  const store = useStep(app())
  const { step } = store
  step()
  const update = acceptHMRUpdate(useStep, { data: {} })
  update({ useStep: defineClassStore('step', After) })
  store.step()
  step()
  vi.runAllTimers()
  expect(store.n).toBe(11)
  store.step()
  store.$dispose()
  expect(vi.getTimerCount()).toBe(0)
})

it('rolls back partial registration if a custom factory fails', () => {
  const cleanup = vi.fn()
  const broken = perInstance<[], void>((run, { onDispose }) => {
    onDispose(cleanup)
    throw new Error('factory failed')
  })
  class Faulty { @broken run() {} }
  const pinia = app()
  const useFaulty = defineStore('faulty', fromClass(Faulty))
  expect(() => useFaulty(pinia)).toThrow('factory failed')
  expect(() => useFaulty(pinia)).toThrow('factory failed')
  expect(cleanup).toHaveBeenCalledTimes(2)
})
