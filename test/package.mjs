// Exercise the package export map and emitted files without the test runner's aliases.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createPinia, defineStore } from 'pinia'
import { createSSRApp } from 'vue'
import * as esm from 'pinia-class-component'

const cjs = createRequire(import.meta.url)('pinia-class-component')
assert.deepEqual(Object.keys(cjs).sort(), Object.keys(esm).sort())

for (const { fromClass } of [esm, cjs]) {
  class Counter {
    n = 0
    increment() { this.n++ }
  }
  const counter = defineStore('counter', fromClass(Counter))(createPinia())
  counter.increment()
  assert.equal(counter.n, 1)
  counter.$reset()
  assert.equal(counter.n, 0)
}

// A consumer and a component library can load different builds of this package.
const metadata = {}
class Cards { favorites = [] }
Object.defineProperty(Cards, Symbol.metadata ?? Symbol.for('Symbol.metadata'), { value: metadata })
cjs.persist(undefined, { kind: 'field', name: 'favorites', metadata })
assert.deepEqual(esm.fromClass(Cards).persist.pick, ['favorites'])

const pinia = createPinia().use(cjs.classActions)
createSSRApp({}).use(pinia)
class Reader {
  calls = 0
  async load(id) {
    this.calls++
    return id
  }
}
Reader.prototype.load = esm.singleFlight(Reader.prototype.load, { kind: 'method', name: 'load' })
const reader = defineStore('reader', esm.fromClass(Reader))(pinia)
await Promise.all([reader.load('a'), reader.load('a')])
assert.equal(reader.calls, 1)
reader.$dispose()
