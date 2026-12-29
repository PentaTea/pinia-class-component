import { debounce, perInstance, singleFlight, throttle } from '../src/action-entry.js'
import { defineClassStore } from '../src/index.js'

class InvalidSchedules {
  // @ts-expect-error Delayed actions cannot return a value to the caller.
  @debounce(10)
  count() { return 1 }

  // @ts-expect-error An async void action still returns a promise.
  @throttle(10)
  async save() {}

  // @ts-expect-error Even a conditional return value could be lost.
  @debounce(10)
  maybeCount(): number | void { return 1 }

  // @ts-expect-error A read requires an id.
  @singleFlight
  async list() {}

  // @ts-expect-error An id must be a string.
  @singleFlight
  async get(id: number) { return id }

  // @ts-expect-error An optional parameter could change the read for the same id.
  @singleFlight
  async localized(id: string, locale?: string) { return [id, locale] }

  // @ts-expect-error A rest parameter could change the read for the same id.
  @singleFlight
  async related(id: string, ...tags: string[]) { return [id, ...tags] }

  // @ts-expect-error A read must return a promise.
  @singleFlight
  cached(id: string) { return id }
}

const upper = perInstance<[string], void>(run => text => run(text.toUpperCase()))
class InvalidWrapper {
  // @ts-expect-error The wrapper cannot process numbers.
  @upper save(input: string | number) {}
  // @ts-expect-error The wrapper requires a string.
  @upper print(input?: string) {}
}

abstract class Repository<Id extends string, Item> {
  abstract read(id: Id): Promise<Item>

  @singleFlight
  async load(id: Id) { return this.read(id) }
}

class Users extends Repository<`user-${number}`, string> {
  async read(id: `user-${number}`) { return id.toUpperCase() }
}
const users = defineClassStore('users', Users)()
const result: Promise<string> = users.load('user-1')
// @ts-expect-error A subclass retains its specific ID type.
users.load('team-1')
