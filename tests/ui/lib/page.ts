// The least of a page for code that only looks for something on it: `window` is the global, and a `document` that
//  makes elements nobody uses. For suites that want Node's own events, which `./dom` replaces.
Object.assign(globalThis, {
  window: globalThis,
  document: { createElement: (): object => ({}) },
});

export {};
