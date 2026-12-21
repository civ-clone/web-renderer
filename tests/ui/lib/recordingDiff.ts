// Shared recording serialisation and diff helpers for render-geometry checks (#552).

const wrapSteps = (steps: unknown): unknown[] =>
  Array.isArray(steps) ? steps : [steps];

// One line per step, so a difference reads as the step it is in.
export const serialise = (recording: { [key: string]: unknown }): string =>
  `{\n${Object.entries(recording)
    .map(
      ([key, steps]) =>
        `${JSON.stringify(key)}: [\n${wrapSteps(steps)
          .map((step) => JSON.stringify(step))
          .join(',\n')}\n]`
    )
    .join(',\n')}\n}\n`;

// The first few places two recordings differ, by path.
export const compare = (
  expected: unknown,
  actual: unknown,
  at: string = '',
  differences: string[] = []
): string[] => {
  if (differences.length >= 5) {
    return differences;
  }

  if (
    expected !== null &&
    actual !== null &&
    typeof expected === 'object' &&
    typeof actual === 'object'
  ) {
    const keys = [
      ...new Set([
        ...Object.keys(expected as object),
        ...Object.keys(actual as object),
      ]),
    ];

    keys.forEach((key) =>
      compare(
        (expected as Record<string, unknown>)[key],
        (actual as Record<string, unknown>)[key],
        `${at}${Array.isArray(expected) ? `[${key}]` : `.${key}`}`,
        differences
      )
    );

    return differences;
  }

  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    differences.push(
      `  ${at}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }

  return differences;
};

// Apply serialise's top-level wrapping (and JSON normalisation) to both sides
// so non-array entries never report false differences against a parsed fixture.
export const compareRecordings = (
  expected: { [key: string]: unknown },
  actual: { [key: string]: unknown }
): string[] =>
  compare(JSON.parse(serialise(expected)), JSON.parse(serialise(actual)));
