// The file a suite that plays a save and then loads it is given: `--save <file>` or `--load <file>`. Run without either,
//  it stops here, where it used to take the node binary for its file and try to write over it (#2131).

import { basename } from 'path';

export const saveFile = (): { mode: 'load' | 'save'; file: string } => {
  const [, script, ...args] = process.argv,
    mode = args.includes('--load') ? 'load' : 'save',
    at = args.indexOf(`--${mode}`),
    file = at === -1 ? undefined : args[at + 1];

  if (file === undefined || file.startsWith('--')) {
    process.stderr.write(
      `FAIL ${basename(
        script ?? 'suite'
      )}: needs --save <file> or --load <file>. Its own npm script gives it both.\n`
    );
    process.exit(1);
  }

  return { mode, file };
};

export default saveFile;
