#!/usr/bin/env node

// `toBullets` turns a commit message into the bullets `ReleaseWindow` lists
// (#51), and `changedRepositories` says which repositories' commits go with
// them, from what the lockfile installed before and after (#1970). No bundling:
// `generate-changelog.mjs` is plain ESM with no imports beyond node's own, so a
// dynamic `import()` is enough.

const path = require('path');
const { pathToFileURL } = require('url');

const { webRenderer } = require('./lib/paths');

const cases = [
  [
    'a subject and trailers keeps the subject',
    'release: a save from a game under way loads again\n' +
      '\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>\n' +
      'Claude-Session: https://claude.ai/code/session_x',
    ['release: a save from a game under way loads again'],
  ],
  [
    'a subject and nothing else keeps the subject',
    'docs: mark the render hot-path caching item done',
    ['docs: mark the render hot-path caching item done'],
  ],
  [
    'a subject with no conventional-commit prefix is kept too',
    'Ensure city names render at the bottom of the map',
    ['Ensure city names render at the bottom of the map'],
  ],
  [
    'trailers glued to the subject are still dropped',
    'fix: a thing\nCo-Authored-By: Claude Opus 5 <noreply@anthropic.com>',
    ['fix: a thing'],
  ],
  [
    'a body replaces the subject, one bullet per paragraph',
    'fix: a thing\n' +
      '\n' +
      'The thing was broken\n' +
      'and is now fixed.\n' +
      '\n' +
      'Something else changed.\n' +
      '\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>',
    ['The thing was broken and is now fixed.', 'Something else changed.'],
  ],
  [
    'a `- ` list in the body is one bullet per item',
    'fix: a thing\n\n- one\n- two wrapped\n  over two lines\n- three',
    ['one', 'two wrapped over two lines', 'three'],
  ],
  [
    'one change per line — every commit before 2026 — is one bullet each',
    'Change one\nChange two\nChange three',
    ['Change one', 'Change two', 'Change three'],
  ],
  [
    'a trailer after two blank lines is still a trailer (#475)',
    'fix: a thing\n' +
      '\n' +
      'Jobs take as long as Civ1 says (#261).\n' +
      '\n' +
      '\n' +
      'Claude-Session: https://claude.ai/code/session_x',
    ['Jobs take as long as Civ1 says (#261).'],
  ],
  [
    'a trailer straight after the body, with no blank line, is dropped',
    'feat: X\n' +
      '\n' +
      'You can now do X.\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>',
    ['You can now do X.'],
  ],
  [
    'trailers split over several paragraphs are all dropped',
    'fix: a thing\n' +
      '\n' +
      'Fixed.\n' +
      '\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>\n' +
      '\n' +
      'Claude-Session: https://claude.ai/code/session_x',
    ['Fixed.'],
  ],
  [
    "a squash of several commits drops each commit's trailers, and each subject its body says again",
    'feat: a thing (#35)\n' +
      '\n' +
      '* feat: a thing\n' +
      '\n' +
      'It does a thing.\n' +
      '\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>\n' +
      '\n' +
      '* perf: faster\n' +
      '\n' +
      'It is faster.\n' +
      '\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>\n' +
      '\n' +
      '---------\n' +
      '\n' +
      'Co-authored-by: Claude Opus 5 <noreply@anthropic.com>',
    ['It does a thing.', 'It is faster.'],
  ],
  [
    'a squashed commit with no body keeps its subject, as it would unsquashed',
    'feat: things (#36)\n' +
      '\n' +
      '* feat: a thing\n' +
      '\n' +
      'It does a thing.\n' +
      '\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>\n' +
      '\n' +
      '* test: cover the thing\n' +
      '\n' +
      '* chore: tidy\n' +
      '\n' +
      '---------\n' +
      '\n' +
      'Co-authored-by: Claude Opus 5 <noreply@anthropic.com>',
    ['It does a thing.', 'test: cover the thing', 'chore: tidy'],
  ],
  [
    'a squashed commit with no body keeps its subject when the next one has a body',
    'feat: x (#1)\n\n* chore: a\n\nCo-Authored-By: Claude Opus 5 <noreply@anthropic.com>\n\n* feat: b\n\nB happens.',
    ['chore: a', 'B happens.'],
  ],
  [
    'a squashed commit whose body only closes an issue keeps its subject',
    'feat: x (#1)\n\n* fix: a\n\nCloses #12.\n\n* chore: b',
    ['fix: a', 'chore: b'],
  ],
  [
    "a body's own list of changes is kept, prefix or not",
    'feat: things\n\n* One change.\n\nAnother paragraph.',
    ['One change.', 'Another paragraph.'],
  ],
  [
    'a last paragraph such as `Note: …` is part of the notes',
    'fix: a thing\n' +
      '\n' +
      'Fixed.\n' +
      '\n' +
      'Note: saves from before this still load.\n' +
      '\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>',
    ['Fixed.', 'Note: saves from before this still load.'],
  ],
  [
    'so is `Warning: …` with nothing after it',
    'fix: a thing\n\nFixed.\n\nWarning: older saves lose their notes.',
    ['Fixed.', 'Warning: older saves lose their notes.'],
  ],
  [
    'a paragraph that only closes an issue is not a bullet',
    'fix: a thing\n' +
      '\n' +
      'The window opens again.\n' +
      '\n' +
      'Closes #46.\n' +
      '\n' +
      'Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>',
    ['The window opens again.'],
  ],
  [
    'a body that only closes an issue leaves the subject',
    'fix: the window opens again\n\nFixes #46',
    ['fix: the window opens again'],
  ],
  [
    'closing an issue inside a sentence keeps the sentence',
    'fix: a thing\n\nCloses #51. The window lists every release.',
    ['Closes #51. The window lists every release.'],
  ],
];

// A lockfile with `packages` in it, as pnpm writes their keys.
const lockfile = (...packages) =>
  `lockfileVersion: '9.0'\n\npackages:\n\n${packages
    .map((spec) => `  '@civ-clone/${spec}':\n    resolution: {}\n`)
    .join('\n')}\nsnapshots:\n\n  '@civ-clone/not-a-package@9.9.9':\n`;

const [a, b, c] = ['a', 'b', 'c'].map((letter) => letter.repeat(40)),
  tarball = (repo, hash) =>
    `https://codeload.github.com/civ-clone/${repo}/tar.gz/${hash}`,
  // One of a plugin's packages, which its repository isn't named after.
  ofPlugin = (name, repo, hash) =>
    `${name}@${tarball(repo, hash)}#path:/packages/${name}`;

// What two lockfiles say has changed: one entry for each repository, with the commits to list (#1970).
const changes = [
  [
    "a plugin's packages are one entry, by its repository, from the commit it was at",
    [
      ofPlugin('religion', 'plugin-religion', a),
      ofPlugin('base-yield-faith', 'plugin-religion', a),
      ofPlugin('culture', 'plugin-culture', c),
    ],
    [
      ofPlugin('religion', 'plugin-religion', b),
      ofPlugin('base-yield-faith', 'plugin-religion', b),
      ofPlugin('religion-new', 'plugin-religion', b),
      ofPlugin('culture', 'plugin-culture', c),
    ],
    [['plugin-religion', 'updated', [[a, b]]]],
  ],
  [
    'a plugin newly installed is one entry, with the log up to its commit',
    [],
    [
      ofPlugin('religion', 'plugin-religion', a),
      ofPlugin('base-yield-faith', 'plugin-religion', a),
    ],
    [['plugin-religion', 'added', [[null, a]]]],
  ],
  [
    'one more package of a plugin at the same commit is no change, nor one fewer',
    [
      ofPlugin('religion', 'plugin-religion', a),
      ofPlugin('culture', 'plugin-culture', a),
      ofPlugin('culture-old', 'plugin-culture', a),
    ],
    [
      ofPlugin('religion', 'plugin-religion', a),
      ofPlugin('base-yield-faith', 'plugin-religion', a),
      ofPlugin('culture', 'plugin-culture', a),
    ],
    [],
  ],
  [
    "a plugin taken out is one entry, and one whose packages went elsewhere isn't",
    [
      ofPlugin('religion', 'plugin-religion', a),
      ofPlugin('base-yield-faith', 'plugin-religion', a),
      ofPlugin('culture', 'plugin-culture', a),
    ],
    ['culture@0.1.0'],
    [
      ['culture', 'updated', []],
      ['plugin-religion', 'removed', []],
    ],
  ],
  [
    "a package in a repository of its own goes by its name, at a version or a commit, the newest where there's more than one",
    [
      'core-unit@0.1.9',
      `civ1-unit@${tarball('civ1-unit', a)}`,
      'core-city@0.1.1',
      'core-old@0.1.0',
    ],
    [
      'core-unit@0.1.9',
      'core-unit@0.1.10',
      `civ1-unit@${tarball('civ1-unit', b)}`,
      'core-city@0.1.1',
      'core-new@0.1.0',
    ],
    [
      ['civ1-unit', 'updated', [[a, b]]],
      ['core-new', 'added', [[null, '0.1.0']]],
      ['core-old', 'removed', []],
      ['core-unit', 'updated', [['0.1.9', '0.1.10']]],
    ],
  ],
];

// Entries that shipped with a trailer in them before #475, kept as they were
// released.
const SHIPPED_WITH_TRAILERS = ['0.1.0@f9a75f1'];

(async () => {
  const { changedRepositories, installedIn, toBullets } = await import(
    pathToFileURL(path.join(webRenderer, 'generate-changelog.mjs')).href
  );

  const failures = [];

  cases.forEach(([description, message, expected]) => {
    const actual = toBullets(message);

    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push(
        `${description}\n    expected: ${JSON.stringify(expected)}\n` +
          `    actual:   ${JSON.stringify(actual)}`
      );
    }
  });

  changes.forEach(([description, before, after, expected]) => {
    const actual = changedRepositories(
      ...[before, after].map((packages) => installedIn(lockfile(...packages)))
    ).map(({ repo, status, ranges }) => [
      repo,
      status,
      ranges.map((range) =>
        range.map((ref) => ref?.hash ?? ref?.version ?? null)
      ),
    ]);

    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      failures.push(
        `${description}\n    expected: ${JSON.stringify(expected)}\n` +
          `    actual:   ${JSON.stringify(actual)}`
      );
    }
  });

  // Nothing empty may reach the window: an entry with no local and no external
  // changes renders as a heading above an empty block.
  const releases = require(path.join(
      webRenderer,
      'changelog',
      'releases.json'
    )),
    empty = releases.filter(
      (release) =>
        release.localChanges.length === 0 &&
        Object.keys(release.externalChanges).length === 0
    );

  if (empty.length > 0) {
    failures.push(
      `${empty.length} empty entr${
        empty.length === 1 ? 'y' : 'ies'
      } in changelog/releases.json\n    ${empty
        .map((release) => release.version)
        .join(', ')}`
    );
  }

  // No trailer may reach the window, and no bullet may start with the space a
  // trailer glued onto the line before leaves behind (#475).
  releases
    .filter((release) => !SHIPPED_WITH_TRAILERS.includes(release.version))
    .forEach((release) => {
      [
        ...release.localChanges,
        ...Object.values(release.externalChanges).flatMap(
          (change) => change.log ?? []
        ),
      ]
        .filter(
          (bullet) =>
            /^\s/.test(bullet) ||
            /(^|\s)(Co-Authored-By|Claude-Session): \S/i.test(bullet)
        )
        .forEach((bullet) =>
          failures.push(
            `a trailer in changelog/releases.json\n    ${
              release.version
            }: ${JSON.stringify(bullet)}`
          )
        );
    });

  if (failures.length) {
    console.error(`FAIL changelog\n  ${failures.join('\n  ')}`);

    process.exit(1);
  }

  console.log(
    `PASS changelog (${cases.length} messages, ${changes.length} lockfile changes; ${releases.length} entries, none empty)`
  );
})();
