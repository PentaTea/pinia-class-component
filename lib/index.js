import { defineStore } from "pinia";
export function Store(options) {
    if (typeof options === "function") {
        return storeFactory(options);
    }
    return function (Store) {
        return storeFactory(Store, options);
    };
}
const $internalHooks = [];
function storeFactory(Store, options = {}) {
    options = Object.assign({}, options);
    options.name = options.name || options.id || Store["name"];
    options.state || (options.state = {});
    options.actions || (options.actions = {});
    options.getters || (options.getters = {});
    // prototype props.
    const proto = Store.prototype;
    Object.getOwnPropertyNames(proto).forEach(function (key) {
        if (key === "constructor") {
            return;
        }
        // hooks
        if ($internalHooks.indexOf(key) > -1) {
            options[key] = proto[key];
            return;
        }
        const descriptor = Object.getOwnPropertyDescriptor(proto, key);
        if (descriptor.value !== void 0) {
            // methods
            if (typeof descriptor.value === "function") {
                options.actions[key] = descriptor.value;
            }
            else {
                // typescript decorated data
                options.state[key] = descriptor.value;
            }
        }
        else if (descriptor.get) {
            // computed properties
            options.getters[key] = descriptor.get;
        }
    });
    const decorators = Store["__decorators__"];
    if (decorators && decorators.length) {
        // Legacy hooks run once and can inspect or replace initial field values.
        const fields = new Store();
        const preview = Object.assign({}, options.state, fields);
        // Assigning the sampled value still overrides a dynamic field initializer.
        const written = new Set();
        options.state = new Proxy(preview, {
            set(target, key, value) {
                written.add(key);
                return Reflect.set(target, key, value);
            },
        });
        decorators.forEach((fn) => fn(options));
        delete Store["__decorators__"];
        // Only keep explicit overrides. Recreate untouched fields on every reset.
        const overrides = Object.assign({}, options.state);
        const removed = [];
        Object.keys(fields).forEach((key) => {
            if (!Object.prototype.hasOwnProperty.call(overrides, key)) {
                removed.push(key);
            }
            else if (!written.has(key) && Object.is(overrides[key], fields[key])) {
                delete overrides[key];
            }
        });
        options.state = () => {
            const state = Object.assign({}, new Store(), overrides);
            removed.forEach((key) => delete state[key]);
            return state;
        };
    }
    else {
        const defaults = options.state;
        options.state = () => Object.assign({}, defaults, new Store());
    }
    const useStore = defineStore(options.name, options);
    return function () {
        return useStore();
    };
}
export function createDecorator(factory) {
    return (target, key, index) => {
        const Ctor = typeof target === "function" ? target : target.constructor;
        if (!Ctor.__decorators__) {
            Ctor.__decorators__ = [];
        }
        if (typeof index !== "number") {
            index = undefined;
        }
        Ctor.__decorators__.push((options) => factory(options, key, index));
    };
}
export const Pinia = function () { };
