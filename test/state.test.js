const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createPinia, setActivePinia } = require("pinia");
const { Store, Pinia, createDecorator } = require("..");

test("class fields are lazy and isolated across Pinia instances and resets", () => {
  let calls = 0;
  class Cart extends Pinia {
    serial = ++calls;
    basket = { items: [] };
    add(item) {
      this.basket.items.push(item);
    }
    get size() {
      return this.basket.items.length;
    }
  }
  const UseCart = Store(Cart);
  assert.equal(calls, 0);

  setActivePinia(createPinia());
  const first = new UseCart();
  assert.equal(first.serial, 1);
  assert.equal(new UseCart(), first);
  first.add("apple");
  assert.equal(first.size, 1);

  setActivePinia(createPinia());
  const second = new UseCart();
  assert.equal(second.serial, 2);
  assert.notEqual(second.$state, first.$state);
  assert.notEqual(second.basket.items, first.basket.items);
  assert.equal(second.size, 0);
  second.add("pear");

  const oldItems = first.basket.items;
  first.$reset();
  assert.equal(first.serial, 3);
  assert.notEqual(first.basket.items, oldItems);
  assert.deepEqual(first.basket.items, []);
  assert.deepEqual(second.basket.items, ["pear"]);
});

test("custom decorators see initial fields once and can override state", () => {
  let calls = 0;
  class Counter extends Pinia {
    count = 1;
    history = [];
    transient = true;
  }
  createDecorator((options, key) => {
    calls++;
    options.state[key] += 2;
    delete options.state.transient;
    options.actions.record = function () {
      this.history.push(this.count);
    };
  })(Counter.prototype, "count");
  const UseCounter = Store({ id: "counter", state: { label: "total" } })(Counter);
  setActivePinia(createPinia());
  const counter = new UseCounter();
  assert.equal(counter.$id, "counter");
  assert.equal(counter.label, "total");
  counter.record();
  assert.deepEqual(counter.history, [3]);
  counter.count++;
  counter.$reset();
  assert.equal(counter.count, 3);
  assert.deepEqual(counter.history, []);
  assert.equal("transient" in counter.$state, false);
  assert.equal(calls, 1);
});

test("decorator assignments win even when equal to the first sampled value", () => {
  const { reactive } = require("vue");
  let mode = "default";
  class View extends Pinia {
    mode = mode;
    items = [];
  }
  createDecorator((options, key) => {
    options.state[key] = "default";
  })(View.prototype, "mode");
  const UseView = Store({ state: reactive({}) })(View);
  mode = "advanced";
  setActivePinia(createPinia());
  const view = new UseView();
  assert.equal(view.mode, "default");
  view.items.push(1);
  setActivePinia(createPinia());
  assert.deepEqual(new UseView().items, []);
  view.$reset();
  assert.deepEqual(view.items, []);
  assert.equal(view.mode, "default");
});
