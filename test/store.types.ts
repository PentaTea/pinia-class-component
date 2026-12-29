import { defineStore, storeToRefs } from 'pinia'
import { defineClassStore, fromClass } from '../src/index.js'
import { debounce, singleFlight } from '../src/action-entry.js'

class Cart {
  items: { sku: string }[] = []
  label = ''
  get count() { return this.items.length }
  get find() { return (sku: string) => this.items.find(item => item.sku === sku) }
  add(sku: string) { this.items.push({ sku }) }
  @debounce(100)
  rename(label: string) { this.label = label }
  @singleFlight
  async lookup(sku: string) { return this.find(sku) }
}
const useCart = defineClassStore('cart', Cart)
const literalId: 'cart' = useCart.$id
const cart = useCart()
const refs = storeToRefs(cart)
const count: number = refs.count.value
const found: Promise<{ sku: string } | undefined> = cart.lookup('apple')
const items: { sku: string }[] = refs.items.value
cart.add('apple')
cart.rename('food')
cart.$state.label = 'fruit'
cart.$patch({ items: [] })
cart.$reset()
// @ts-expect-error An action keeps its parameter type.
cart.add(123)
// @ts-expect-error A decorated action keeps its parameter type.
cart.rename(123)
// @ts-expect-error Actions are not state.
cart.$state.add
// @ts-expect-error Getters are not state.
cart.$state.count
// @ts-expect-error No methods in refs.
refs.lookup
// @ts-expect-error Computed refs are readonly.
refs.count.value = 1
// @ts-expect-error Read-only getter.
cart.count = 1
// @ts-expect-error The class must support construction without parameters.
fromClass(class { constructor(public name: string) {} })

// JSON.parse returns any. The field must still be present in state and refs.
class Envelope { payload = JSON.parse('{}') }
const envelope = defineStore('envelope', fromClass(Envelope))()
envelope.$state.payload
storeToRefs(envelope).payload.value

abstract class Collection<T> {
  items: T[] = []
  abstract get visible(): T[]
  add(value: T) { this.items.push(value) }
}
class Names extends Collection<string> {
  get visible() { return this.items.filter(Boolean) }
}
const useNames = defineClassStore('names', Names)
const native: typeof useNames = defineStore('names', fromClass(Names))
const names = useNames()
const visible: string[] = names.visible
names.add('Lin')
// @ts-expect-error Concrete generic arguments are preserved.
names.add(1)
// @ts-expect-error Only concrete classes can be registered.
defineClassStore('abstract', Collection)
// @ts-expect-error The concrete class must support construction without arguments.
defineClassStore('required', class { constructor(public name: string) {} })
