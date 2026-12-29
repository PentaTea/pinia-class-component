import { acceptHMRUpdate, createPinia, defineStore, disposePinia } from 'pinia'
import { createSSRApp, nextTick } from 'vue'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { defineClassStore } from '../src/index.js'
import { classPersist, persist } from '../src/persist.js'
import { classStore } from '../src/store.js'

function memory() {
  const records = new Map<string, string>()
  return {
    records,
    getItem: vi.fn((key: string) => records.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { records.set(key, value) }),
  }
}

function app(storage?: ReturnType<typeof memory>) {
  const pinia = createPinia().use(classPersist(storage))
  createSSRApp({}).use(pinia)
  onTestFinished(() => disposePinia(pinia))
  return pinia
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

class Cards {
  @persist favorites: string[] = []
  @persist sort = 'newest'
  query = ''
}
const useCards = defineClassStore('cards', Cards)

it('restores only marked fields, tracks nested changes and batches writes', async () => {
  const storage = memory()
  storage.records.set('cards', JSON.stringify({ favorites: ['a'], sort: 'title', query: 'old', obsolete: 1 }))
  vi.stubGlobal('window', { localStorage: storage })
  const cards = useCards(app())
  expect(cards.$state).toEqual({ favorites: ['a'], sort: 'title', query: '' })
  cards.query = 'session only'
  await nextTick()
  expect(storage.setItem).not.toHaveBeenCalled()

  cards.favorites.push('b')
  await nextTick()
  expect(JSON.parse(storage.records.get('cards')!)).toEqual({ favorites: ['a', 'b'], sort: 'title' })
  cards.$patch({ sort: 'date' })
  cards.$patch({ sort: 'title' })
  cards.favorites.splice(0, 1)
  await nextTick()
  expect(storage.setItem).toHaveBeenCalledTimes(2)
  expect(JSON.parse(storage.records.get('cards')!)).toEqual({ favorites: ['b'], sort: 'title' })
})

it('inherits field selection without sharing state or changing sibling stores', async () => {
  class List { @persist pageSize = 20 }
  class Team extends List {
    override pageSize = 10
    @persist onlineOnly = false
  }
  class Guests extends List {}
  const storage = memory()
  const pinia = app(storage)
  const useTeam = defineClassStore('team', Team)
  const team = useTeam(pinia)
  const guests = defineClassStore('guests', Guests)(pinia)
  team.onlineOnly = true
  team.pageSize = 50
  guests.pageSize = 40
  await nextTick()
  expect(JSON.parse(storage.records.get('team')!)).toEqual({ pageSize: 50, onlineOnly: true })
  expect(JSON.parse(storage.records.get('guests')!)).toEqual({ pageSize: 40 })
  expect(useTeam(app(storage)).pageSize).toBe(50)
  team.$reset()
  await nextTick()
  expect(JSON.parse(storage.records.get('team')!)).toEqual({ pageSize: 10, onlineOnly: false })
  expect(guests.pageSize).toBe(40)
})

it('honors preloaded state even on first use, then persists edits', async () => {
  const created = vi.fn(() => 1)
  class Page { @persist page = created() }
  const usePage = defineClassStore('page', Page)
  const storage = memory()
  storage.records.set('page', '{"page":4}')
  for (const page of [2, 3]) {
    const pinia = app(storage)
    pinia.state.value.page = { page }
    const store = usePage(pinia)
    expect(store.page).toBe(page)
    expect(storage.getItem).not.toHaveBeenCalled()
    store.page++
    await nextTick()
    expect(JSON.parse(storage.records.get('page')!)).toEqual({ page: page + 1 })
  }
  expect(created).toHaveBeenCalledTimes(1)
})

it('skips server storage and field discovery when no browser is available', () => {
  const created = vi.fn(() => 1)
  class Page { @persist page = created() }
  const pinia = app()
  pinia.state.value.page = { page: 8 }
  expect(defineClassStore('page', Page)(pinia).page).toBe(8)
  expect(created).not.toHaveBeenCalled()
})

it('ignores unmarked, native and old class stores', async () => {
  const storage = memory()
  const pinia = app(storage)
  class Search { query = '' }
  defineClassStore('search', Search)(pinia).query = 'test'
  defineStore('native', { state: () => ({ n: 1 }) })(pinia).n++
  const old = { [classStore]: true, state: () => ({ n: 1 }) }
  defineStore('old', old)(pinia).n++
  await nextTick()
  expect(storage.getItem).not.toHaveBeenCalled()
  expect(storage.setItem).not.toHaveBeenCalled()
})

it('flushes a pending change on disposal and stops listening', async () => {
  const storage = memory()
  const cards = useCards(app(storage))
  cards.sort = 'title'
  cards.$dispose()
  expect(JSON.parse(storage.records.get('cards')!).sort).toBe('title')
  cards.sort = 'date'
  await nextTick()
  expect(storage.setItem).toHaveBeenCalledTimes(1)
})

it('continues tracking selected fields when hot updates replace the state', async () => {
  const storage = memory()
  const useBefore = defineClassStore('hot', Cards)
  const cards = useBefore(app(storage))
  const update = acceptHMRUpdate(useBefore, { data: {} })
  update({ useCards: defineClassStore('hot', class extends Cards { extra = true }) })
  cards.sort = 'title'
  await nextTick()
  expect(JSON.parse(storage.records.get('hot')!)).toEqual({ favorites: [], sort: 'title' })
  expect(storage.getItem).toHaveBeenCalledTimes(1)
})

it('keeps the store usable when reads or writes fail', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const storage = memory()
  storage.records.set('cards', 'broken JSON')
  storage.setItem.mockImplementationOnce(() => { throw new Error('quota exceeded') })
  const cards = useCards(app(storage))
  expect(cards.sort).toBe('newest')
  cards.sort = 'title'
  await nextTick()
  expect(cards.sort).toBe('title')
  expect(warn).toHaveBeenCalledTimes(2)
  cards.sort = 'date'
  await nextTick()
  expect(JSON.parse(storage.records.get('cards')!).sort).toBe('date')
})

it('handles blocked access to the browser storage property', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('window', { get localStorage() { throw new Error('denied') } })
  expect(useCards(app()).sort).toBe('newest')
  expect(warn).toHaveBeenCalledOnce()
})

it('treats field names as literal keys, including dots', async () => {
  class Profile {
    @persist ['user.name'] = ''
    user = { name: 'private' }
  }
  const storage = memory()
  storage.records.set('profile', '{"user.name":"Ada","user":{"name":"old"}}')
  const profile = defineClassStore('profile', Profile)(app(storage))
  expect(profile['user.name']).toBe('Ada')
  expect(profile.user.name).toBe('private')
  profile['user.name'] = 'Lin'
  await nextTick()
  expect(storage.records.get('profile')).toBe('{"user.name":"Lin"}')
})

it('rejects unsupported fields', () => {
  expect(() => class { @persist static count = 0 }).toThrow(/public instance field/)
  expect(() => class { @persist #count = 0 }).toThrow(/public instance field/)
  expect(() => class { @persist [Symbol.iterator] = 0 }).toThrow(/string name/)
})
