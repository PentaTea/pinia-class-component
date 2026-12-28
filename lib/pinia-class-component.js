/**
  * pinia-class-component v0.9.4
  * (c) 2022-present PentaTea
  * @license MIT
  */
(function (global, factory) {
  typeof exports === 'object' && typeof module !== 'undefined' ? factory(exports, require('pinia')) :
  typeof define === 'function' && define.amd ? define(['exports', 'pinia'], factory) :
  (global = typeof globalThis !== 'undefined' ? globalThis : global || self, factory(global.PiniaClassComponent = {}, global.Pinia));
})(this, (function (exports, pinia) { 'use strict';

  function ownKeys(object, enumerableOnly) {
    var keys = Object.keys(object);

    if (Object.getOwnPropertySymbols) {
      var symbols = Object.getOwnPropertySymbols(object);
      enumerableOnly && (symbols = symbols.filter(function (sym) {
        return Object.getOwnPropertyDescriptor(object, sym).enumerable;
      })), keys.push.apply(keys, symbols);
    }

    return keys;
  }

  function _objectSpread2(target) {
    for (var i = 1; i < arguments.length; i++) {
      var source = null != arguments[i] ? arguments[i] : {};
      i % 2 ? ownKeys(Object(source), !0).forEach(function (key) {
        _defineProperty(target, key, source[key]);
      }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(target, Object.getOwnPropertyDescriptors(source)) : ownKeys(Object(source)).forEach(function (key) {
        Object.defineProperty(target, key, Object.getOwnPropertyDescriptor(source, key));
      });
    }

    return target;
  }

  function _defineProperty(obj, key, value) {
    if (key in obj) {
      Object.defineProperty(obj, key, {
        value: value,
        enumerable: true,
        configurable: true,
        writable: true
      });
    } else {
      obj[key] = value;
    }

    return obj;
  }

  function Store(options) {
    if (typeof options === "function") {
      return storeFactory(options);
    }

    return function (Store) {
      return storeFactory(Store, options);
    };
  }
  var $internalHooks = [];

  function storeFactory(Store) {
    var options = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : {};
    options = _objectSpread2({}, options);
    options.name = options.name || options.id || Store["name"];
    options.state || (options.state = {});
    options.actions || (options.actions = {});
    options.getters || (options.getters = {}); // prototype props.

    var proto = Store.prototype;
    Object.getOwnPropertyNames(proto).forEach(function (key) {
      if (key === "constructor") {
        return;
      } // hooks


      if ($internalHooks.indexOf(key) > -1) {
        options[key] = proto[key];
        return;
      }

      var descriptor = Object.getOwnPropertyDescriptor(proto, key);

      if (descriptor.value !== void 0) {
        // methods
        if (typeof descriptor.value === "function") {
          options.actions[key] = descriptor.value;
        } else {
          // typescript decorated data
          options.state[key] = descriptor.value;
        }
      } else if (descriptor.get) {
        // computed properties
        options.getters[key] = descriptor.get;
      }
    });
    var decorators = Store["__decorators__"];

    if (decorators && decorators.length) {
      // Legacy hooks run once and can inspect or replace initial field values.
      var fields = new Store();
      var preview = Object.assign({}, options.state, fields); // Assigning the sampled value still overrides a dynamic field initializer.

      var written = new Set();
      options.state = new Proxy(preview, {
        set: function set(target, key, value) {
          written.add(key);
          return Reflect.set(target, key, value);
        }
      });
      decorators.forEach(function (fn) {
        return fn(options);
      });
      delete Store["__decorators__"]; // Only keep explicit overrides. Recreate untouched fields on every reset.

      var overrides = Object.assign({}, options.state);
      var removed = [];
      Object.keys(fields).forEach(function (key) {
        if (!Object.prototype.hasOwnProperty.call(overrides, key)) {
          removed.push(key);
        } else if (!written.has(key) && Object.is(overrides[key], fields[key])) {
          delete overrides[key];
        }
      });

      options.state = function () {
        var state = Object.assign({}, new Store(), overrides);
        removed.forEach(function (key) {
          return delete state[key];
        });
        return state;
      };
    } else {
      var defaults = options.state;

      options.state = function () {
        return Object.assign({}, defaults, new Store());
      };
    }

    var useStore = pinia.defineStore(options.name, options);
    return function () {
      return useStore();
    };
  }

  function createDecorator(factory) {
    return function (target, key, index) {
      var Ctor = typeof target === "function" ? target : target.constructor;

      if (!Ctor.__decorators__) {
        Ctor.__decorators__ = [];
      }

      if (typeof index !== "number") {
        index = undefined;
      }

      Ctor.__decorators__.push(function (options) {
        return factory(options, key, index);
      });
    };
  }
  var Pinia = function Pinia() {};

  exports.Pinia = Pinia;
  exports.Store = Store;
  exports.createDecorator = createDecorator;

  Object.defineProperty(exports, '__esModule', { value: true });

}));
