export function createDomStubs() {
  class StubElement {
    constructor(attrs = {}) {
      this.id = attrs.id ?? '';
      this.tagName = (attrs.tagName ?? 'DIV').toUpperCase();
      this._attrs = attrs;
      this.parentNode = null;
      this.parentElement = null;
      this.children = [];
      this.shadowRoot = attrs.shadowRoot ?? null;
      this.isConnected = attrs.isConnected ?? true;
      this.inert = Boolean(attrs.inert);
      this.textContent = attrs.textContent ?? '';
      this.innerText = attrs.innerText ?? this.textContent;
      this.ownerDocument = null;
      this._opacity = attrs.opacity ?? '';
      this._clip = attrs.clip ?? '';
      this._clipPath = attrs.clipPath ?? '';
      this._overflow = attrs.overflow ?? '';
      this._overflowX = attrs.overflowX ?? '';
      this._overflowY = attrs.overflowY ?? '';
      if (attrs.width !== undefined || attrs.height !== undefined) {
        this._width = attrs.width ?? 0;
        this._height = attrs.height ?? 0;
        this.getClientRects = () =>
          this._width > 0 && this._height > 0
            ? [{ width: this._width, height: this._height }]
            : [];
      }
    }

    getAttribute(name) {
      return this._attrs[name] ?? null;
    }

    hasAttribute(name) {
      return name in this._attrs || (name === 'inert' && this.inert);
    }

    matches(selector) {
      if (selector === ':disabled') {
        return Boolean(this.disabled) || this.hasAttribute('disabled');
      }
      return false;
    }

    getRootNode() {
      let cur = this;
      while (cur.parentNode) cur = cur.parentNode;
      return cur;
    }

    append(...kids) {
      for (const kid of kids) {
        kid.parentNode = this;
        kid.parentElement = this instanceof StubShadowRoot ? null : this;
        this.children.push(kid);
      }
    }

    querySelectorAll(selector) {
      const out = [];
      const isPasswordQuery = selector === 'input[type="password"]';
      const isBlockerQuery =
        selector.includes('select') || selector.includes('contenteditable');
      const isButtonQuery = selector.includes('button');
      const walk = (node) => {
        for (const child of node.children ?? []) {
          if (selector === '*') {
            out.push(child);
          } else if (isPasswordQuery) {
            if (
              (child instanceof StubHTMLInputElement ||
                child.tagName === 'INPUT') &&
              (child.type ?? '').toLowerCase() === 'password'
            ) {
              out.push(child);
            }
          } else if (isBlockerQuery) {
            if (
              child instanceof StubHTMLInputElement ||
              child instanceof StubHTMLTextAreaElement ||
              child.tagName === 'SELECT' ||
              child.tagName === 'INPUT' ||
              child.tagName === 'TEXTAREA' ||
              child.hasAttribute('contenteditable')
            ) {
              out.push(child);
            }
          } else if (isButtonQuery) {
            if (
              child instanceof StubHTMLButtonElement ||
              child.tagName === 'BUTTON' ||
              child.getAttribute('role') === 'button' ||
              ((child instanceof StubHTMLInputElement ||
                child.tagName === 'INPUT') &&
                (child.type === 'submit' || child.type === 'button'))
            ) {
              out.push(child);
            }
          } else if (
            (selector.includes('input') &&
              child instanceof StubHTMLInputElement) ||
            (selector.includes('textarea') &&
              child instanceof StubHTMLTextAreaElement)
          ) {
            out.push(child);
          }
          walk(child);
        }
      };
      walk(this);
      return out;
    }
  }

  class StubShadowRoot extends StubElement {
    constructor(host) {
      super();
      this.host = host;
    }
  }

  class StubHTMLElement extends StubElement {
    constructor(attrs = {}) {
      super(attrs);
      this._width = attrs.width ?? 140;
      this._height = attrs.height ?? 32;
      this._display = attrs.display ?? 'block';
      this._visibility = attrs.visibility ?? 'visible';
      this.disabled = Boolean(attrs.disabled);
      this.clickedCount = 0;
      this._eventListeners = new Map();
    }

    getClientRects() {
      return this._width > 0 && this._height > 0
        ? [{ width: this._width, height: this._height }]
        : [];
    }

    addEventListener(type, fn) {
      let list = this._eventListeners.get(type);
      if (!list) {
        list = [];
        this._eventListeners.set(type, list);
      }
      list.push(fn);
    }

    removeEventListener(type, fn) {
      const list = this._eventListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    }

    click() {
      if (this.disabled || !this.isConnected) return;
      this.clickedCount += 1;
      const event = {
        type: 'click',
        target: this,
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
      };
      for (const fn of [...(this._eventListeners.get('click') ?? [])]) {
        fn(event);
      }
      if (
        !event.defaultPrevented &&
        this.form?.isConnected &&
        ((this instanceof StubHTMLButtonElement && this.type === 'submit') ||
          (this instanceof StubHTMLInputElement &&
            (this.type === 'submit' || this.type === 'image')))
      ) {
        this.form.requestSubmit(this);
      }
    }
  }

  class StubHTMLButtonElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super({ tagName: 'BUTTON', ...attrs });
      this.type = attrs.type ?? 'submit';
      this.value = attrs.value ?? '';
      this.form = attrs.form ?? null;
    }
  }

  class StubHTMLInputElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super({ tagName: 'INPUT', ...attrs });
      this.type = attrs.type ?? 'text';
      this.inputMode = attrs.inputMode ?? '';
      this.readOnly = Boolean(attrs.readOnly);
      this.maxLength = attrs.maxLength ?? -1;
      this.labels = attrs.labels ?? null;
      this._value = attrs.value ?? '';
      this._transform = attrs.transform ?? null;
      this.form = attrs.form ?? null;
      this.events = [];
      this._handlers = {};
    }

    get value() {
      return this._value;
    }

    set value(v) {
      this._value = this._transform ? this._transform(v) : v;
    }

    on(type, fn) {
      this._handlers[type] = fn;
    }

    dispatchEvent(event) {
      this.events.push(event.type);
      if (this._handlers[event.type]) this._handlers[event.type](event);
      return !event.defaultPrevented;
    }
  }

  class StubHTMLTextAreaElement extends StubHTMLElement {
    constructor(attrs = {}) {
      super({ tagName: 'TEXTAREA', ...attrs });
      this.readOnly = Boolean(attrs.readOnly);
      this.maxLength = attrs.maxLength ?? -1;
      this.labels = attrs.labels ?? null;
      this._value = attrs.value ?? '';
      this.form = attrs.form ?? null;
      this.events = [];
    }

    get value() {
      return this._value;
    }

    set value(v) {
      this._value = v;
    }

    dispatchEvent(event) {
      this.events.push(event.type);
      return true;
    }
  }

  class StubKeyboardEvent {
    constructor(type) {
      this.type = type;
      this.defaultPrevented = false;
    }
  }

  const createView = () => ({
    getComputedStyle: (el) => {
      const style = {
        display: el?._display ?? 'block',
        visibility: el?._visibility ?? 'visible',
        opacity: el?._opacity ?? '',
        clip: el?._clip ?? '',
        clipPath: el?._clipPath ?? '',
        overflow: el?._overflow ?? '',
        overflowX: el?._overflowX ?? '',
        overflowY: el?._overflowY ?? '',
      };
      return {
        ...style,
        getPropertyValue: (prop) => {
          if (prop === 'clip') return style.clip;
          if (prop === 'clip-path') return style.clipPath;
          if (prop === 'opacity') return style.opacity;
          if (prop === 'overflow') return style.overflow;
          if (prop === 'overflow-x') return style.overflowX;
          if (prop === 'overflow-y') return style.overflowY;
          if (prop === 'display') return style.display;
          if (prop === 'visibility') return style.visibility;
          return '';
        },
      };
    },
    InputEvent: class {
      constructor(type) {
        this.type = type;
      }
    },
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    KeyboardEvent: StubKeyboardEvent,
  });

  const bindDoc = (doc, node) => {
    node.ownerDocument = doc;
    if (node.shadowRoot && typeof node.shadowRoot === 'object') {
      bindDoc(doc, node.shadowRoot);
    }
    for (const child of node.children ?? []) bindDoc(doc, child);
  };

  const makeDoc = (root, active = null) => {
    const doc = {
      documentElement: root,
      body: root,
      activeElement: active,
      defaultView: createView(),
      getElementById: () => null,
      querySelectorAll: (sel) => root.querySelectorAll(sel),
    };
    bindDoc(doc, root);
    return doc;
  };

  const makeQueryDoc = (queryHandler, nodesToBind = []) => {
    const doc = {
      activeElement: null,
      defaultView: createView(),
      getElementById: () => null,
      querySelectorAll: queryHandler,
    };
    for (const node of nodesToBind) {
      if (node && typeof node === 'object') bindDoc(doc, node);
    }
    return doc;
  };

  const makeForm = (onSubmit = () => {}) => {
    const listeners = [];
    return {
      isConnected: true,
      elements: [],
      addEventListener(type, fn) {
        if (type === 'submit') listeners.push(fn);
      },
      removeEventListener(type, fn) {
        const idx = listeners.indexOf(fn);
        if (idx !== -1) listeners.splice(idx, 1);
      },
      fireSubmit() {
        for (const fn of [...listeners]) fn();
      },
      requestSubmit(submitter) {
        onSubmit(submitter);
        this.fireSubmit();
      },
    };
  };

  return {
    StubElement,
    StubShadowRoot,
    StubHTMLElement,
    StubHTMLButtonElement,
    StubHTMLInputElement,
    StubHTMLTextAreaElement,
    StubKeyboardEvent,
    createView,
    makeDoc,
    makeQueryDoc,
    makeForm,
  };
}

export function withDomStubs(fn) {
  const prev = {
    Element: globalThis.Element,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLButtonElement: globalThis.HTMLButtonElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    ShadowRoot: globalThis.ShadowRoot,
  };
  const stubs = createDomStubs();
  globalThis.Element = stubs.StubElement;
  globalThis.HTMLElement = stubs.StubHTMLElement;
  globalThis.HTMLInputElement = stubs.StubHTMLInputElement;
  globalThis.HTMLButtonElement = stubs.StubHTMLButtonElement;
  globalThis.HTMLTextAreaElement = stubs.StubHTMLTextAreaElement;
  globalThis.ShadowRoot = stubs.StubShadowRoot;
  const restore = () => {
    globalThis.Element = prev.Element;
    globalThis.HTMLElement = prev.HTMLElement;
    globalThis.HTMLInputElement = prev.HTMLInputElement;
    globalThis.HTMLButtonElement = prev.HTMLButtonElement;
    globalThis.HTMLTextAreaElement = prev.HTMLTextAreaElement;
    globalThis.ShadowRoot = prev.ShadowRoot;
  };
  let returned;
  try {
    returned = fn(stubs);
  } catch (err) {
    restore();
    throw err;
  }
  if (returned && typeof returned.then === 'function') {
    return returned.finally(restore);
  }
  restore();
  return returned;
}
