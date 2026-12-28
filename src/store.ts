import { persistenceFor } from './persist.js'

export const classStore = Symbol.for('pinia-class-component/v1/store')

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

type StoreOptions<T> = {
  state: () => Omit<T, GetterKeys<T> | ActionKeys<T>>
  getters: { [K in GetterKeys<T>]: () => T[K] }
  actions: Pick<T, Exclude<ActionKeys<T>, GetterKeys<T>>>
}

function checkName(key: PropertyKey): asserts key is string {
  if (typeof key !== 'string' || key.startsWith('$') || key === '__proto__') {
    throw new TypeError(`Unsupported store member: ${String(key)}`)
  }
}

/** Translate a plain class to options for Pinia's native defineStore(). */
export function fromClass<T extends object>(Store: new () => T): StoreOptions<T> {
  const proto = Store.prototype
  if (Object.getPrototypeOf(proto) !== Object.prototype) {
    throw new TypeError('Use a standalone store class without inheritance.')
  }

  const actions: Record<string, Method> = {}
  const getters: Record<string, Method> = {}
  for (const key of Reflect.ownKeys(proto)) {
    if (key === 'constructor') continue
    checkName(key)
    const { get, set, value } = Object.getOwnPropertyDescriptor(proto, key)!
    if (set) throw new TypeError(`Use a read-only getter and an action instead of set ${key}.`)
    if (get) getters[key] = get
    else if (typeof value === 'function') actions[key] = value
  }

  // A fresh plain object per app and per reset. Pinia can skip this on hydration.
  function state() {
    const data = { ...new Store() }
    for (const key of Reflect.ownKeys(data)) {
      checkName(key)
      if (typeof Reflect.get(data, key) === 'function') {
        throw new TypeError(`Declare ${key} as a method, not a function-valued field.`)
      }
    }
    return data
  }

  const persist = persistenceFor(Store)
  return { [classStore]: true, state, getters, actions, ...(persist && { persist }) } as unknown as StoreOptions<T>
}
