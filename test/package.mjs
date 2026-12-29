// Exercise the public export map and built files without the test runner's aliases.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createPinia, defineStore } from 'pinia'
import { createSSRApp, nextTick } from 'vue'
import * as esm from 'pinia-class-component'
import * as actions from 'pinia-class-component/actions'
import * as persistence from 'pinia-class-component/persist'

const require = createRequire(import.meta.url)
const cjs = require('pinia-class-component')
const cjsActions = require('pinia-class-component/actions')
const cjsPersistence = require('pinia-class-component/persist')

for (const api of [esm, cjs]) {
  assert.deepEqual(Object.keys(api).sort(), ['defineClassStore', 'fromClass'])
  class Base {
    n = 0
    increment() { this.n++ }
  }
  class Counter extends Base {
    increment() { super.increment(); super.increment() }
  }
  for (const useCounter of [
    api.defineClassStore('counter', Counter),
    defineStore('counter', api.fromClass(Counter)),
  ]) {
    const counter = useCounter(createPinia())
    counter.increment()
    assert.equal(counter.n, 2)
    counter.$reset()
    assert.equal(counter.n, 0)
  }
}

for (const api of [actions, cjsActions]) {
  assert.deepEqual(Object.keys(api).sort(), ['classActions', 'debounce', 'perInstance', 'singleFlight', 'throttle'])
}
for (const api of [persistence, cjsPersistence]) {
  assert.deepEqual(Object.keys(api).sort(), ['classPersist', 'persist'])
}

// A component library and its consumer can load different builds of the package.
let initialize
cjsPersistence.persist(undefined, {
  kind: 'field', name: 'favorites', addInitializer(fn) { initialize = fn },
})
class Cards {
  favorites = []
  calls = 0
  constructor() { initialize.call(this) }
  async load(id) {
    this.calls++
    return id
  }
}
Cards.prototype.load = actions.singleFlight(Cards.prototype.load, { kind: 'method', name: 'load' })
const data = new Map([['cards', '{"favorites":["a"],"calls":42}']])
const pinia = createPinia().use(cjsActions.classActions).use(persistence.classPersist({
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
}))
createSSRApp({}).use(pinia)
const cards = esm.defineClassStore('cards', Cards)(pinia)
assert.deepEqual(cards.favorites, ['a'])
await Promise.all([cards.load('a'), cards.load('a')])
assert.equal(cards.calls, 1)
cards.$reset()
await nextTick()
assert.equal(data.get('cards'), '{"favorites":[]}')
cards.$dispose()
