#!/usr/bin/env node

// No rule is registered from inside an `Effect`, in anything the game is built from (#869): `tools/lib/lint.js`
// says why (a save can't carry such a rule, so a loaded game silently lacks it) and how it is found. `civ publish`
// runs the same check on a checkout before it is published; this runs it on what is installed, which is what
// civ.one is built with, and on the frontend's own packages.
//
// The check is first shown to work: a rule registered inside an effect, in both of the spellings it knows, is
// found, and one registered at import is not. A check that found nothing in anything would pass as well.

const fs = require('fs');
const os = require('os');
const path = require('path');

const { findings, sourcesIn } = require('./lib/lint');
const { isUiPackage, scope, webRenderer } = require('./lib/paths');

// Packages the renderer keeps out of every rule set (`civ-clone.excludes`): its own tooling and art, such as the asset
//  extractors and the hosted pixel art, which may ship no TypeScript at all.
const excluded = new Set(
  require(path.join(webRenderer, 'package.json'))['civ-clone'].excludes.map(
    (name) => `@civ-clone/${name}`
  )
);

const failures = [];

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rule-lint-'));

const found = (name, source) => {
  const file = path.join(directory, name);

  fs.writeFileSync(file, source);

  return findings(file).length;
};

const header = `
import Effect from '@civ-clone/core-rule/Effect';
import Started from '@civ-clone/core-science/Rules/Started';
`;

try {
  [
    [
      'a rule constructed inside an effect',
      'inline.ts',
      `${header}
export const rule = new Started(
  new Effect(() => ruleRegistry.register(new Started(new Effect(() => {}))))
);`,
      1,
    ],
    [
      'a rule bound first, then registered',
      'bound.ts',
      `${header}
export const rule = new Started(
  new Effect(() => {
    const onStarted = new Started(new Effect(() => {}));

    registry.register(onStarted);
  })
);`,
      1,
    ],
    [
      'a rule registered at import',
      'atImport.ts',
      `${header}
ruleRegistry.register(new Started(new Effect(() => {})));`,
      0,
    ],
  ].forEach(([what, name, source, expected]) => {
    const actual = found(name, source);

    if (actual !== expected) {
      failures.push(
        `the check itself: ${what} was found ${actual} time(s), not ${expected}`
      );
    }
  });
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}

// Each engine package as it is installed (with whatever `civ sync` has copied over it), the frontend's own, and
//  civ.one's entry points.
const roots = [
  ...fs
    .readdirSync(scope)
    // Not whatever else is in the folder (a `.DS_Store`).
    .filter(
      (name) =>
        !isUiPackage(name) &&
        fs.existsSync(path.join(scope, name, 'package.json'))
    )
    .map((name) => {
      const link = path.join(scope, name);

      try {
        return [`@civ-clone/${name}`, fs.realpathSync(link)];
      } catch (e) {
        failures.push(`@civ-clone/${name}: ${link} leads nowhere`);

        return null;
      }
    })
    .filter((root) => root !== null),
  ['packages', path.join(webRenderer, 'packages')],
  ['src/js', path.join(webRenderer, 'src', 'js')],
];

let files = 0;

// The JavaScript of a package written in it, as the Norman Conquest's chapters are, a few lines each: checked as it is.
//  What TypeScript compiles to always starts `"use strict"`, and isn't read: the check knows a rule by how it's written.
const writtenInJavaScript = (root) => {
  const scripts = fs
    .readdirSync(root)
    .filter((name) => name.endsWith('.js'))
    .map((name) => path.join(root, name));

  return scripts.some((file) =>
    fs.readFileSync(file, 'utf8').startsWith('"use strict"')
  )
    ? []
    : scripts;
};

roots.forEach(([label, root]) => {
  const typed = sourcesIn(root),
    sources = typed.length > 0 ? typed : writtenInJavaScript(root);

  // A package published without its TypeScript would otherwise go unchecked, and the suite still pass.
  if (sources.length === 0 && !excluded.has(label)) {
    failures.push(`${label}: no TypeScript was found to check`);
  }

  files += sources.length;

  sources.forEach((file) =>
    findings(file).forEach(({ line, text }) =>
      failures.push(`${label}/${path.relative(root, file)}:${line}  ${text}`)
    )
  );
});

if (failures.length > 0) {
  console.error(
    `FAIL rule-lint (a rule registered inside an Effect exists only in memory, so a save cannot carry it)\n  ${failures.join(
      '\n  '
    )}`
  );

  process.exit(1);
}

console.log(
  `PASS rule-lint (${files} files in ${
    roots.length - 2
  } engine packages and the frontend's own: no rule is registered inside an Effect)`
);
