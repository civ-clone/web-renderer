// The share of a suite run in parts that its command line asks for: `--part k/n`, the kth of n, or null without it,
//  for the whole. `--part=k/n` isn't read, so it's refused rather than running every share and printing a plain PASS
//  (#1710). `shares` is how many a suite's checks are in, where that's fixed.
export const partOf = (
  argv: readonly string[],
  shares?: number
): { k: number; n: number } | null => {
  const usage = `--part needs a share${
      shares === undefined ? '' : ` of ${shares}`
    }, as in --part 1/${shares ?? 4}`,
    joined = argv.find((argument) => argument.startsWith('--part='));

  if (joined !== undefined) {
    throw new TypeError(`${joined} isn’t read: ${usage}`);
  }

  const index = argv.indexOf('--part');

  if (index === -1) {
    return null;
  }

  const match = /^(\d+)\/(\d+)$/.exec(argv[index + 1] ?? ''),
    k = Number(match?.[1]),
    n = Number(match?.[2]);

  if (match === null || k < 1 || k > n || n !== (shares ?? n)) {
    throw new TypeError(usage);
  }

  return { k, n };
};
