# Pinia Class Component

ECMAScript / TypeScript decorator for class-style Pinia store.

## Getting Started

```shell
npm install pinia-class-component || yarn add pinia-class-component
```

## Document

```ts
import { Store, Pinia } from 'pinia-class-component'
@Store
export class User extends Pinia {
  userInfo = {
    name: '',
    avatar: '',
    token: '',
  }

  get token() {
    return this.userInfo.token
  }

  async login(form) {
    // let data = await axios.get...
    // this.userInfo = data
  }
}

// usage
const user = new User()
user.login(...)
```

It be equal to:

```ts
import { defineStore } from 'pinia'

export const useUser = defineStore('User', {
  state: () => ({
    userInfo: {
      name: '',
      avatar: '',
      token: '',
    },
  }),
  getters: {
    token(state) {
      return state.userInfo.token
    },
  },
  actions: {
    async login(form) {
      // ...
    },
  },
})

// usage
const user = useUser()
user.login(...)
```

## State and resets

Create mutable values in class field initializers, such as `items = []`. Each
Pinia instance gets fresh field values, and `$reset()` runs the initializers
again. Keep constructors free of side effects. Ordinary stores run the
constructor only when Pinia requests initial state.

For compatibility, classes using `createDecorator` also run the constructor
once during decoration so hooks can inspect initial fields. Hooks run once.
They can add, replace or remove top-level state properties. In-place changes
to a nested field during decoration are lost when the field is recreated.

The `state` object passed to `@Store({ state: ... })` and values supplied by
hooks are copied shallowly. Nested objects and arrays supplied this way can
still be shared across Pinia instances and resets.

## Development

Use Node.js 18+ and Yarn 1. Run `yarn install --frozen-lockfile` and then
`npm test` to rebuild the package and run the Pinia 2 tests.

Inspired by [vue-class-component](https://github.com/vuejs/vue-class-component)

## License

[MIT](http://opensource.org/licenses/MIT)
