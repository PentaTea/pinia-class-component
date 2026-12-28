import { createPinia, defineStore, disposePinia } from 'pinia'
import { createPersistedState } from 'pinia-plugin-persistedstate'
import { createSSRApp, nextTick } from 'vue'
import { expect, it } from 'vitest'
import { fromClass, persist } from '../src/index.js'

class Cards {
  @persist favorites: string[] = []
  @persist sort = 'newest'
  query = ''
}

const useCards = defineStore('cards', fromClass(Cards))

it('only restores and writes marked fields, even with global persistence enabled', async () => {
  const records = new Map([
    ['cards', JSON.stringify({ favorites: ['a'], sort: 'title', query: 'old', obsolete: 1 })],
  ])
  const storage = {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
  }
  const pinia = createPinia().use(createPersistedState({ storage, auto: true }))
  createSSRApp({}).use(pinia)
  const cards = useCards(pinia)
  expect(cards.$state).toEqual({ favorites: ['a'], sort: 'title', query: '' })

  cards.query = 'session only'
  cards.favorites.push('b')
  await nextTick()
  expect(JSON.parse(records.get('cards')!)).toEqual({ favorites: ['a', 'b'], sort: 'title' })
  disposePinia(pinia)
})

it('works on the server without registering the persistence plugin', () => {
  const pinia = createPinia()
  createSSRApp({}).use(pinia)
  const cards = useCards(pinia)
  expect(cards.favorites).toEqual([])
  expect(cards).not.toHaveProperty('$persist')
  disposePinia(pinia)
})

it('leaves unmarked stores free of persistence options', () => {
  class Search { query = '' }
  expect(fromClass(Search)).not.toHaveProperty('persist')
})

it('rejects fields the plugin cannot safely select', () => {
  expect(() => class { @persist static count = 0 }).toThrow(/public instance field/)
  expect(() => class { @persist #count = 0 }).toThrow(/public instance field/)
  expect(() => class { @persist [Symbol.iterator] = 0 }).toThrow(/string name/)
  expect(() => class { @persist ['profile.name'] = '' }).toThrow(/dots/)
})

it('explains how to enable metadata before declaring the store', () => {
  const context = { kind: 'field', name: 'sort' } as ClassFieldDecoratorContext
  expect(() => persist(undefined, context)).toThrow(/Symbol.metadata before importing/)
})
