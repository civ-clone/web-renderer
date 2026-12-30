// The UI packages installed (#1819, #1823): a package with `civ-clone.ui` in its `package.json` brings the frontend
//  parts of a plugin, and is part of any game that has every package its `civ-clone.when` names. Each part is a path
//  in the package, any of them left out:
//  - `worker`, which the worker imports after the set's worker rules;
//  - `page`, whose default export the page calls with the game's scope (`GameScope`) as a game with it starts;
//  - `campaigns`, whose default export is how its campaigns are told (`StoryStyle`, or a list of them), which the page
//    takes in as it starts, before there is a game;
//  - `styles`, a stylesheet the page's own takes in (`src/css/_plugins.scss`);
//  - `translations`, a directory whose `*.ts` the page loads with its own (`src/js/uiPackages.ts`).
//  A UI package is no engine plugin: it is in no set, no manifest and no save.

const fsModule = require('fs');
const path = require('path');

const PARTS = ['worker', 'page', 'campaigns', 'styles', 'translations'];

/**
 * Each UI package among `directories` (package directories, as the plugin glob finds them) that brings any part, sorted
 *  by name, with the absolute path of each part it has (`entrypoint` its worker part's, or null; `page`,
 *  `campaigns`, `styles` and `translations`, each or null), and what stops one being used: a part that isn't a path or isn't there, a `when`
 *  that names nothing, or names a package `installed` says isn't installed.
 */
const uiPackagesIn = (directories, installed, fs = fsModule) => {
  const packages = [],
    problems = [];

  directories.forEach((directory) => {
    let details;

    try {
      details = JSON.parse(
        fs.readFileSync(path.join(directory, 'package.json'), 'utf8')
      );
    } catch (e) {
      return;
    }

    const config = details['civ-clone'] ?? {},
      ui = config.ui;

    if (ui === null || typeof ui !== 'object') {
      return;
    }

    const given = PARTS.filter((part) => part in ui);

    if (given.length === 0) {
      return;
    }

    const when = config.when ?? [],
      label =
        typeof details.name === 'string' && details.name !== ''
          ? details.name
          : directory;

    if (label === directory) {
      problems.push(`${directory} brings UI parts but has no name`);

      return;
    }

    if (
      !Array.isArray(when) ||
      when.length === 0 ||
      when.some((name) => typeof name !== 'string')
    ) {
      problems.push(
        `${label} brings UI parts but has no \`civ-clone.when\`: it would be in no game`
      );

      return;
    }

    const missing = when.filter((name) => !installed(name));

    missing.forEach((name) =>
      problems.push(`${label} waits for ${name}, which isn't installed`)
    );

    if (missing.length > 0) {
      return;
    }

    const parts = {};
    let usable = true;

    given.forEach((part) => {
      const value = ui[part],
        resolved =
          typeof value === 'string' ? path.resolve(directory, value) : null;

      if (resolved === null) {
        problems.push(`${label}'s ${part} part isn't a path`);
        usable = false;

        return;
      }

      if (!fs.existsSync(resolved)) {
        problems.push(`${label}'s ${part} part, ${value}, does not exist`);
        usable = false;

        return;
      }

      if (part === 'translations' && !fs.statSync(resolved).isDirectory()) {
        problems.push(`${label}'s translations, ${value}, isn't a directory`);
        usable = false;

        return;
      }

      parts[part] = resolved;
    });

    if (!usable) {
      return;
    }

    packages.push({
      name: details.name,
      when: [...when],
      entrypoint: parts.worker ?? null,
      page: parts.page ?? null,
      campaigns: parts.campaigns ?? null,
      styles: parts.styles ?? null,
      translations: parts.translations ?? null,
    });
  });

  return {
    packages: packages.sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    ),
    problems,
  };
};

// A part's path as an import names it: the very file the package names, extension and all, which TypeScript takes as
//  `allowImportingTsExtensions` is set. Without its extension, the page's build takes a compiled `page.js` beside a
//  `page.ts` before it, and a published package ships both.
const importPath = (file) => file;

/**
 * What `buildPluginList.js` writes for `packages` (#1823): `pageParts`, the page's lists of their page parts and of
 *  their campaigns' looks (written to `src/js/uiPackages.ts`), and `styles`, the stylesheet that takes in theirs
 *  (`src/css/_plugins.scss`), with each path relative to `cssDir`, where it's written. Each stylesheet is used under a
 *  namespace of its own, so two packages can both have a `styles.scss`.
 */
const uiPackageFiles = (packages, cssDir) => {
  const withPage = packages.filter(({ page }) => page !== null),
    withCampaigns = packages.filter(({ campaigns }) => campaigns !== null),
    withStyles = packages.filter(({ styles }) => styles !== null);

  return {
    pageParts: `// Written by \`buildPluginList.js\` (#1823): the UI packages' page parts, which \`frontend.ts\` hands the game,
//  and how their campaigns are told, which it hands the menus.
${[
  "import { UiPagePart } from '@civ-clone/ui-game/lib/uiPackages';",
  "import { CampaignLooks } from '@civ-clone/ui-client/lib/campaignLooks';",
  ...withPage.map(
    ({ page }, index) => `import page${index} from '${importPath(page)}';`
  ),
  ...withCampaigns.map(
    ({ campaigns }, index) =>
      `import campaigns${index} from '${importPath(campaigns)}';`
  ),
].join('\n')}

export const uiPageParts: { [name: string]: UiPagePart } = {${withPage
      .map(({ name }, index) => `\n  ${JSON.stringify(name)}: page${index},`)
      .join('')}${withPage.length > 0 ? '\n' : ''}};

export const uiCampaignLooks: { [name: string]: CampaignLooks } = {${withCampaigns
      .map(
        ({ name }, index) => `\n  ${JSON.stringify(name)}: campaigns${index},`
      )
      .join('')}${withCampaigns.length > 0 ? '\n' : ''}};

export default uiPageParts;
`,
    styles: `// Written by \`buildPluginList.js\` (#1823): each UI package's styles, taken into the page's own.${withStyles
      .map(
        ({ styles }, index) =>
          `\n@use '${path
            .relative(cssDir, styles)
            .split(path.sep)
            .join('/')}' as ui-package-${index};`
      )
      .join('')}
`,
  };
};

/** The loader key of a UI package's worker part, beside its engine packages' in `pluginSets.ts`. */
const workerKey = (name) => `${name}#worker`;

/**
 * The loaders of the UI packages' worker parts, for `pluginSets.ts`: each package that has one, by its `workerKey`,
 *  with the path its `import()` names.
 */
const workerLoaders = (packages) =>
  packages
    .filter(({ entrypoint }) => entrypoint !== null)
    .map(({ name, entrypoint }) => [workerKey(name), importPath(entrypoint)]);

module.exports = { uiPackageFiles, uiPackagesIn, workerKey, workerLoaders };
