// Just enough of a WebGL2 context for three.js to make a renderer and draw with under node, nothing drawn: every
//  shader compiles and links, with no uniforms or attributes, and every other call does nothing (#1575). `told` has
//  each of those by its name, with what it's given: a constant as its name, where it's one.
export const fakeWebGL = (
  told: (
    call: string,
    given: unknown[],
    named: (value: unknown) => string
  ) => void = () => {}
): unknown => {
  const constants = new Map<string, number>(),
    names = new Map<number, string>(),
    constant = (name: string): number => {
      let value = constants.get(name);

      if (value === undefined) {
        value = constants.size + 1;
        constants.set(name, value);
        names.set(value, name);
      }

      return value;
    },
    calls: { [name: string]: (...args: number[]) => unknown } = {
      getParameter: (parameter) => {
        const name = names.get(parameter!) ?? '';

        return name === 'VERSION'
          ? 'WebGL 2.0'
          : name === 'SCISSOR_BOX' || name === 'VIEWPORT'
          ? [0, 0, 1, 1]
          : 16384;
      },
      getShaderPrecisionFormat: () => ({
        precision: 23,
        rangeMin: 127,
        rangeMax: 127,
      }),
      getExtension: () => null,
      getSupportedExtensions: () => [],
      getContextAttributes: () => ({}),
      getShaderInfoLog: () => '',
      getProgramInfoLog: () => '',
      getShaderParameter: () => true,
      getProgramParameter: (_, parameter) =>
        ['ACTIVE_UNIFORMS', 'ACTIVE_ATTRIBUTES'].includes(
          names.get(parameter!) ?? ''
        )
          ? 0
          : true,
      checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    };

  return new Proxy(
    {},
    {
      get: (_, key) => {
        const name = String(key);

        if (/^[A-Z][A-Z0-9_]*$/.test(name)) {
          return constant(name);
        }

        // A `create…` hands back an object of its own; the rest, nothing.
        return (
          calls[name] ??
          (name.startsWith('create')
            ? () => ({})
            : (...given: unknown[]) =>
                told(name, given, (value) => names.get(value as number) ?? ''))
        );
      },
    }
  );
};
