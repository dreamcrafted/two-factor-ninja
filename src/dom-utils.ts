export function getRootNodeSafe(element: Element): Node | null {
  if (typeof element.getRootNode === 'function') {
    return element.getRootNode();
  }
  return null;
}

export function shadowHostOf(node: Node | null): Element | null {
  if (!node) return null;
  if (typeof ShadowRoot !== 'undefined' && node instanceof ShadowRoot) {
    return node.host;
  }
  if ('host' in node) {
    const host = (node as { host?: unknown }).host;
    if (typeof Element !== 'undefined' && host instanceof Element) {
      return host;
    }
  }
  return null;
}

export function isInert(element: Element): boolean {
  let current: Element | null = element;
  while (current) {
    if (
      (typeof current.hasAttribute === 'function' &&
        current.hasAttribute('inert')) ||
      (current as { inert?: boolean }).inert === true
    ) {
      return true;
    }
    const parent: Element | null =
      (current as { parentElement?: Element | null }).parentElement ?? null;
    current = parent ?? shadowHostOf(getRootNodeSafe(current));
  }
  return false;
}

export function isVisible(element: HTMLElement): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  if (isInert(element)) return false;
  const style = view.getComputedStyle(element);
  if (
    style.display === 'none' ||
    style.visibility === 'hidden' ||
    style.visibility === 'collapse'
  ) {
    return false;
  }
  const rects = Array.from(element.getClientRects());
  for (const rect of rects) {
    if (rect.width > 0 && rect.height > 0) return true;
  }
  return false;
}

export function isElementDisabled(element: HTMLElement): boolean {
  if ((element as { disabled?: boolean }).disabled) return true;
  if (
    typeof element.hasAttribute === 'function' &&
    element.hasAttribute('disabled')
  ) {
    return true;
  }
  if (element.getAttribute('aria-disabled') === 'true') return true;
  if (typeof element.matches === 'function' && element.matches(':disabled')) {
    return true;
  }
  return false;
}

export function deepActive(doc: Document): Element | null {
  let current: Element | null = doc.activeElement;
  while (current?.shadowRoot?.activeElement) {
    current = current.shadowRoot.activeElement;
  }
  return current;
}
