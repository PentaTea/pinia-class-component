// Exercise the package export map and emitted files without the test runner's aliases.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createPinia, defineStore } from 'pinia'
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
