import { defineStore, type StoreDefinition } from 'pinia'

// Shared across ESM and CommonJS copies. The symbols never enter Pinia state.
export const classStore = Symbol.for('pinia-class-component/v1/store')
export const fields = Symbol.for('pinia-class-component/v1/fields')

export type ClassInfo = {
  fields(): readonly string[]
  fresh: WeakSet<object>
}

type Method = (...args: never[]) => unknown

// TypeScript exposes a getter without a setter as a readonly property.
type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends (<T>() => T extends Y ? 1 : 2) ? true : false

type GetterKeys<T> = {
  [K in keyof T]-?: Equal<Pick<T, K>, Readonly<Pick<T, K>>> extends true ? K : never
}[keyof T]

type ActionKeys<T> = {
  // Untyped data (e.g. JSON.parse) is assignable to functions too. Keep it in state.
  [K in keyof T]-?: unknown extends T[K] ? never : T[K] extends Method ? K : never
}[keyof T]

type State<T> = Omit<T, GetterKeys<T> | ActionKeys<T>>
type Getters<T> = { [K in GetterKeys<T>]: () => T[K] }
type Actions<T> = Pick<T, Exclude<ActionKeys<T>, GetterKeys<T>>>
type StoreOptions<T> = {
  state: () => State<T>
  getters: Getters<T>
  actions: Actions<T>
}

function checkName(key: PropertyKey): asserts key is string {
  if (typeof key !== 'string' || key.startsWith('$') || key === '__proto__') {
    throw new TypeError(`Unsupported store member: ${String(key)}`)
  }
}

/** Define a native Pinia store from a concrete class and a stable store ID. */
export function defineClassStore<Id extends string, T extends object>(
  id: Id, Model: new () => T,
): StoreDefinition<Id, State<T>, Getters<T>, Actions<T>> {
  return defineStore(id, fromClass(Model))
}

/** Build native options for use with defineStore and other Pinia plugins. */
export function fromClass<T extends object>(Model: new () => T): StoreOptions<T> {
  const actions: Record<string, Method> = {}
  const getters: Record<string, Method> = {}
  const seen = new Set<PropertyKey>()

  // Select the nearest declaration once, keeping the original functions for super.
  for (let proto = Model.prototype; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    for (const key of Reflect.ownKeys(proto)) {
      if (key === 'constructor' || seen.has(key)) continue
      checkName(key)
      seen.add(key)
      const { get, set, value } = Object.getOwnPropertyDescriptor(proto, key)!
      if (set) throw new TypeError(`Use a read-only getter and an action instead of set ${key}.`)
      if (get) getters[key] = get
      else if (typeof value === 'function') actions[key] = value
    }
  }

  // Field decorators run during construction. Cache names only, never instance values.
  let names: readonly string[] | undefined
  function create() {
    const model: T & { [fields]?: Set<string> } = new Model()
    names ??= [...(model[fields] ?? [])]
    return model
  }

  const info: ClassInfo = {
    fresh: new WeakSet(),
    fields() {
      // Pinia skips state() for preloaded state. Probe only if a plugin asks.
      if (!names) create()
      return names!
    },
  }

  function state() {
    const data = { ...create() }
    for (const key of Reflect.ownKeys(data)) {
      checkName(key)
      if (seen.has(key)) throw new TypeError(`State field ${key} shadows a store method or getter.`)
      if (typeof Reflect.get(data, key) === 'function') {
        throw new TypeError(`Declare ${key} as a method, not a function-valued field.`)
      }
    }
    info.fresh.add(data)
    return data
  }

  return { [classStore]: info, state, getters, actions } as unknown as StoreOptions<T>
}
