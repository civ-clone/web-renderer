// Release notes for the in-app release window (`ReleaseWindow`), which fetches
// the copy of `changelog/releases.json` the build puts in `dist/` — so this
// runs *before* the build. The deploy workflow runs `--release` itself; the next commit on top of
// `main` commits what it generated. See `docs/build-and-release.md`.
//
//   node generate-changelog.mjs <sha>     one entry, printed
//   node generate-changelog.mjs --release every commit after the newest entry
//                                         in releases.json: writes
//                                         changelog/<sha>.json for each and
//                                         puts them at the top of
//                                         releases.json, newest first
//
// A GitHub token is needed for external commit logs: `GITHUB_TOKEN`, or
// whatever `gh auth token` prints.

import { execFileSync } from 'child_process';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { pathToFileURL } from 'url';

const git = (...args) =>
    execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).trim(),
    gitOrNull = (...args) => {
        try {
            return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
        }
        catch (e) {
            return null;
        }
    };

// A commit message as bullets.
//
// Written one change per line — every commit before 2026 — each line is a
// bullet, as it always was. Written as a subject, a blank line and a body, the
// subject is dropped and the body becomes the bullets: one per paragraph, with
// hard-wrapped lines joined back up and `- ` items kept as their own. A message
// that is a subject and nothing else keeps its subject.
//
// Trailers (`Co-Authored-By:` and the like) are not changes and are dropped,
// wherever they sit at the end of the message: after one blank line, several,
// or none (#475). A paragraph of nothing but trailers is dropped wherever it is:
// GitHub's squash of several commits leaves one after each of them, and a
// `---------` rule before its own trailers, which goes too. Only the keys in `TRAILERS` count: `Note: …` or `Warning: …`
// closing a body is a sentence for the player, and every conventional-commit
// subject (`release: …`, `docs: …`) has the same shape as a trailer too.
//
// A paragraph that only closes an issue (`Closes #46.`) says nothing to a
// player, so it is dropped rather than shown as a bullet of its own.
const TRAILERS = [
    'acked-by',
    'change-id',
    'claude-session',
    'co-authored-by',
    'helped-by',
    'reported-by',
    'reviewed-by',
    'signed-off-by',
    'suggested-by',
    'tested-by',
];

const isTrailer = (line) => {
    const match = /^([A-Za-z][\w-]*): \S/.exec(line.trim());

    return match !== null && TRAILERS.includes(match[1].toLowerCase());
};

const CLOSES_ONLY = /^(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?) #\d+\.?$/i;

// One squashed commit's subject, as GitHub lists it: `* feat: …`, `* fix(scope)!: …`.
const isSquashedSubject = (lines) => lines.length === 1 && /^\* [a-z]+(?:\([^)]*\))?!?: \S/.test(lines[0].trim());

export const toBullets = (message) => {
    const paragraphs = message.replace(/\r/g, '').trim().split(/\n(?:[ \t]*\n)+/)
        .map((paragraph) => paragraph.split('\n').filter((line) => line.trim() !== ''))
        .filter((lines) => lines.length > 0);

    // Trailing trailers, from the end of the message back; never the subject.
    while (paragraphs.length > 0) {
        const last = paragraphs[paragraphs.length - 1];

        while (last.length > (paragraphs.length === 1 ? 1 : 0) && isTrailer(last[last.length - 1])) {
            last.pop();
        }

        if (last.length > 0) {
            break;
        }

        paragraphs.pop();
    }

    // A paragraph of trailers (or a squash's `---------` rule) between others; never the subject.
    for (let index = paragraphs.length - 1; index > 0; index--) {
        if (paragraphs[index].every((line) => isTrailer(line) || /^-{3,}$/.test(line.trim()))) {
            paragraphs.splice(index, 1);
        }
    }

    // A GitHub squash lists each commit as `* <type>: <subject>` and then its body. Where a body follows that says
    //  something, it is the player's note and the subject only says the same thing again, so the subject goes. A
    //  commit with no body, or one that only closes an issue, keeps its subject, as it would unsquashed.
    //  Each subject is judged by what followed it in the message, before any is taken out, so taking one out never
    //  makes the next commit's body look like the one before's.
    const restated = paragraphs.map((lines, index) => {
        const next = paragraphs[index + 1];

        return index > 0 &&
            isSquashedSubject(lines) &&
            next !== undefined &&
            !isSquashedSubject(next) &&
            !next.every((line) => CLOSES_ONLY.test(line.trim()));
    });

    for (let index = paragraphs.length - 1; index > 0; index--) {
        if (restated[index]) {
            paragraphs.splice(index, 1);
        }
    }

    if (paragraphs.length === 1) {
        return paragraphs[0].map((line) => line.trim())
            .filter((line, index) => index === 0 || (!isTrailer(line) && !CLOSES_ONLY.test(line)));
    }

    const bullets = paragraphs.slice(1).flatMap((lines) => lines
        .reduce((items, line) => {
            const trimmed = line.trim();

            if (/^[-*] /.test(trimmed) || items.length === 0) {
                items.push(trimmed.replace(/^[-*] /, ''));
            }
            else {
                items[items.length - 1] += ' ' + trimmed;
            }

            return items;
        }, []))
        .filter((bullet) => !CLOSES_ONLY.test(bullet));

    return bullets.length > 0 ? bullets : paragraphs[0].map((line) => line.trim());
};

// What's recorded of each package installed: the newest, where several versions are installed at once, as that is what
// a release note means by "updated to".
const recorder = (resolved) => (name, ref) => {
    if (!(name in resolved) || compareRefs(ref, resolved[name]) > 0) {
        resolved[name] = ref;
    }
};

// `@civ-clone` package → what a `pnpm-lock.yaml` resolved it to: a version, or a commit hash for a `github:`
// dependency, with the repository it came from (`repo`). A plugin's packages are in one repository, under other names
// than theirs (`plugin-religion`'s `packages/base-yield-faith`), so that is read from the tarball's URL (#1970).
export const installedIn = (pnpm) => {
    const resolved = {},
        record = recorder(resolved),
        packages = pnpm.slice(pnpm.indexOf('\npackages:'), pnpm.indexOf('\nsnapshots:') === -1 ? undefined : pnpm.indexOf('\nsnapshots:'));

    for (const [, name, spec] of packages.matchAll(/^  '@civ-clone\/([a-z\d-]+)@([^']+)':$/gim)) {
        const [, hash] = spec.match(/\b([0-9a-f]{40})\b/) || [],
            [, repo] = spec.match(/^https:\/\/codeload\.github\.com\/civ-clone\/([\w.-]+)\/tar\.gz\//) || [];

        record(name, hash ? { hash, repo: repo ?? name } : { version: spec, repo: name });
    }

    return resolved;
};

// The packages installed at a commit, as `installedIn` has them. From `pnpm-lock.yaml`
// where there is one (b529bae onwards) and `yarn.lock` before that, so the
// commit that switched between them compares the two honestly.
const resolvedAt = (rev) => {
    const pnpm = gitOrNull('show', `${rev}:pnpm-lock.yaml`);

    if (pnpm !== null) {
        return installedIn(pnpm);
    }

    const resolved = {},
        record = recorder(resolved),
        yarn = gitOrNull('show', `${rev}:yarn.lock`) ?? '';

    for (const [, name, spec] of yarn.matchAll(/^\s+resolution: "@civ-clone\/([a-z\d-]+)@([^"]+)"$/gim)) {
        const [, hash] = spec.match(/commit=([0-9a-f]{40})/) || [],
            [, version] = spec.match(/^npm:(\d+\.\d+\.\d+)$/) || [];

        if (hash || version) {
            record(name, hash ? { hash, repo: name } : { version, repo: name });
        }
    }

    return resolved;
};

const compareRefs = (a, b) => {
    if (!a.version || !b.version) {
        return a.version ? -1 : 1;
    }

    const [x, y] = [a, b].map(({ version }) => version.split('.').map(Number));

    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

const refName = (ref) => ref.version ?? ref.hash.slice(0, 7);

// Each repository's refs in `installed`, once each: a plugin's packages are normally all at one commit.
const refsByRepository = (installed) => {
    const repositories = new Map();

    Object.values(installed).forEach((ref) => {
        const refs = repositories.get(ref.repo) ?? new Map();

        repositories.set(ref.repo, refs.set(ref.hash ?? ref.version, ref));
    });

    return repositories;
};

/**
 * What changed between two sets of packages (`installedIn`), one entry for each repository (#1970), in name order:
 * `ranges` are the `[from, to]` refs whose commits are its log, `from` being `null` for one that wasn't installed.
 */
export const changedRepositories = (before, after) => {
    const [had, has] = [before, after].map(refsByRepository),
        // Whether one of `repo`'s packages in `installed` is in `others` too: it has only moved between repositories.
        moved = (repo, installed, others) => Object.keys(installed)
            .some((name) => installed[name].repo === repo && name in others);

    return [...new Set([...had.keys(), ...has.keys()])].sort().flatMap((repo) => {
        const from = had.get(repo) ?? new Map(),
            to = has.get(repo) ?? new Map(),
            news = [...to].filter(([key]) => !from.has(key)).map(([, ref]) => ref);

        if (to.size === 0) {
            return moved(repo, before, after) ? [] : [{ repo, status: 'removed', ranges: [] }];
        }

        if (news.length === 0) {
            return [];
        }

        if (from.size === 0) {
            // Moved here from another repository, it has no commit there to count from.
            return moved(repo, after, before)
                ? [{ repo, status: 'updated', ranges: [] }]
                : [{ repo, status: 'added', ranges: news.map((ref) => [null, ref]) }];
        }

        // From what's no longer installed, where there is one.
        const [last] = [...[...from].filter(([key]) => !to.has(key)), ...from];

        return [{ repo, status: 'updated', ranges: news.map((ref) => [last[1], ref]) }];
    });
};

let githubToken = process.env.GITHUB_TOKEN ?? null;

const github = async (path) => {
    if (githubToken === null) {
        try {
            githubToken = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        }
        catch (e) {
            console.error('No GitHub token: set GITHUB_TOKEN, or log in with `gh auth login`.');
            process.exit(1);
        }
    }

    const response = await fetch(`https://api.github.com${path}`, {
        headers: { Authorization: `Bearer ${githubToken}`, Accept: 'application/vnd.github+json' },
    });

    return response.ok ? response.json() : null;
};

// Memoised for the whole run: a `--release` over many commits asks for the same
// tags and ranges again and again.
const memo = new Map(),
    once = (key, produce) => {
        if (!memo.has(key)) {
            memo.set(key, produce());
        }

        return memo.get(key);
    };

// The commit a version was published from. `civ publish` tags `v0.1.21`; tags
// from before it are bare `0.1.2`, and a repo can have both, so try each. A
// version with no tag at all still reports as updated, with no log, rather
// than stopping the whole run as a missing tag used to.
const commitForRef = (repo, ref) => ref.hash
    ? Promise.resolve(ref.hash)
    : once(`tag:${repo}@${ref.version}`, async () => {
        for (const tag of [`v${ref.version}`, ref.version]) {
            const found = await github(`/repos/civ-clone/${repo}/git/refs/tags/${tag}`);

            if (!found) {
                continue;
            }

            if (found.object.type === 'commit') {
                return found.object.sha;
            }

            const annotated = await github(`/repos/civ-clone/${repo}/git/tags/${found.object.sha}`);

            if (annotated) {
                return annotated.object.sha;
            }
        }

        console.warn(`  no tag for civ-clone/${repo} ${ref.version}; recording it without a log`);

        return null;
    });

// What an engine commit's message got wrong, put right for the player: such a message can't be reworded once it's on
// that repository's `master`. The bullet as written → what it should have said.
export const CORRECTED = new Map([
    [
        // civ2-unit#44
        "Under Civilization II's rules, a unit disbanded in a city gives half its cost to what the city is building (civ-clone/web-renderer#2438). An attack on a computer player's first strike and other small differences from the original are gone (civ-clone/web-renderer#2440).",
        "Under Civilization II's rules, a unit disbanded in a city gives half its cost to what the city is building (civ-clone/web-renderer#2438). A nuclear blast can destroy the fortress, railroad, mine and irrigation on the tiles around it, Nuclear Power lets your ships move one tile further, and an attack on a person's unit counts double if you've met and aren't at war (civ-clone/web-renderer#2440).",
    ],
    [
        // civ2-diplomacy#32: nobody is offered it yet
        "In Civilization II, a leader set to be bold is much slower to settle for peace with another computer player, and a cautious one quicker (civ-clone/web-renderer#2361).",
        "Leaders set trait by trait, not offered yet: in Civilization II, a bold one is much slower to settle for peace with another computer player, and a cautious one quicker (civ-clone/web-renderer#2361).",
    ],
    [
        // civ2-civilization#13: nor this
        "In Civilization II, a leader set to build puts up more improvements and founds more cities, without giving up its army (civ-clone/web-renderer#2361).",
        "Leaders set trait by trait, not offered yet: in Civilization II, one set to build puts up more improvements and founds more cities, without giving up its army (civ-clone/web-renderer#2361).",
    ],
    [
        // civ1-civilization#14: nor this, and no whole games were played with it
        "In Civilization, a leader set to build puts up more improvements and founds more cities, without giving up its army (civ-clone/web-renderer#2361).",
        "Leaders set trait by trait, not offered yet: in Civilization, the cities of one set to build favour improvements and Settlers more (civ-clone/web-renderer#2361).",
    ],
    [
        // civ2-civilization#14: nor this
        "In Civilization II, a leader set to keep a large army builds more units and keeps far more of them ready to attack, and one set to keep a small army fewer (civ-clone/web-renderer#2361).",
        "Leaders set trait by trait, not offered yet: in Civilization II, one set to keep a large army builds more units and keeps far more of them ready to attack, and one with a small army fewer (civ-clone/web-renderer#2361).",
    ],
    [
        // civ1-civilization#15: nor this
        "In Civilization, a leader set to keep a large army wants more units ready to attack, and its cities favour them more; one set to keep a small army, the other way round (civ-clone/web-renderer#2361).",
        "Leaders set trait by trait, not offered yet: in Civilization, one set to keep a large army wants more units ready to attack, and its cities favour them more; one with a small army, the other way round (civ-clone/web-renderer#2361).",
    ],
    [
        // base-leader-personality#11: nor this, and it named the rule
        "Adds `OverseasRoom`: how many more sites for cities a leader's home may still have when the founders it sends overseas early set off (civ-clone/web-renderer#2361). With none registered, nothing changes.",
        "Leaders set trait by trait, not offered yet: a game's rules can say how much room for cities a leader leaves at home before it settles overseas (civ-clone/web-renderer#2361).",
    ],
    [
        // simple-ai-client#140: nor this, and it named the rule
        "A leader set to seafaring sends founders overseas while there's still room at home, once it has three cities, from the landmass most of its cities are on (civ-clone/web-renderer#2361). With no `OverseasRoom` rule, nothing changes.",
        "Leaders set trait by trait, not offered yet: once it has three cities, one set to seafaring sends Settlers overseas from the landmass most of its cities are on, while there's still room at home (civ-clone/web-renderer#2361).",
    ],
    [
        // civ1-civilization#16: nor this
        "In Civilization, a leader set to seafaring settles overseas while there's still room at home, and one set to learning leans twice as far towards science and keeps enough Settlers (civ-clone/web-renderer#2361).",
        "Leaders set trait by trait, not offered yet: in Civilization, one set to seafaring settles overseas while there's still room at home, and one set to learning leans twice as far towards science, with its cities favouring Settlers as much more as they do Libraries (civ-clone/web-renderer#2361).",
    ],
    [
        // plugin-deals#36: only Civilization III's rules have it, and nobody is offered them yet
        "Two people can offer each other all that a leader's table has, and a peace that breaks an alliance says so",
        "Civilization III, not offered yet: two people can offer each other all that they could a leader, and a peace that breaks an alliance says so",
    ],
    [
        // plugin-deals#36: nor this
        "What is offered between two people says what it is and what it breaks, before it's accepted",
        "Civilization III, not offered yet: an offer from another person says what it breaks, before it's accepted",
    ],
    [
        // plugin-deals#36: nor this
        "What a deal breaks is read out with the button that agrees to it",
        "Civilization III, not offered yet: screen readers say what a deal breaks with the button that agrees to it",
    ],
]);

// Oldest first, as the window lists them. `compare` pages past its first 250
// commits; an added package has no base, so it gets its most recent hundred —
// the same cap the original used.
const externalLog = (repo, from, to) => once(`log:${repo}:${from}:${to}`, async () => {
    const messages = [];

    if (from === null) {
        const commits = (await github(`/repos/civ-clone/${repo}/commits?sha=${to}&per_page=100`)) ?? [];

        messages.push(...commits.reverse().map(({ commit }) => commit.message));
    }
    else {
        for (let page = 1; page <= 20; page++) {
            const compared = await github(`/repos/civ-clone/${repo}/compare/${from}...${to}?per_page=100&page=${page}`);

            if (!compared || compared.commits.length === 0) {
                break;
            }

            messages.push(...compared.commits.map(({ commit }) => commit.message));

            if (messages.length >= compared.total_commits) {
                break;
            }
        }
    }

    // `npm version patch` commits with the bare version as its message, so every
    // published package would otherwise list `0.1.5` among its changes.
    return messages.flatMap(toBullets)
        .filter((bullet) => !/^v?\d+\.\d+\.\d+$/.test(bullet))
        .map((bullet) => CORRECTED.get(bullet) ?? bullet);
});

const externalChanges = async (sha) => {
    const lockfiles = ['pnpm-lock.yaml', 'yarn.lock'],
        changed = gitOrNull('diff', '--name-only', `${sha}^`, sha, '--', ...lockfiles);

    if (!changed || changed.trim() === '') {
        return {};
    }

    const modules = {};

    for (const { repo, status, ranges } of changedRepositories(resolvedAt(`${sha}^`), resolvedAt(sha))) {
        const log = [];
        let same = ranges.length > 0;

        for (const [from, to] of ranges) {
            const toHash = await commitForRef(repo, to),
                fromHash = from ? await commitForRef(repo, from) : null;

            // A version published from the commit that was installed already.
            if (from && toHash && fromHash === toHash) {
                continue;
            }

            same = false;

            console.warn(`  ${repo}: ${from ? refName(from) : '(new)'} → ${refName(to)}`);

            log.push(...(toHash ? await externalLog(repo, fromHash, toHash) : []));
        }

        if (same) {
            continue;
        }

        modules[repo] = status === 'removed' ? { status } : { status, log: [...new Set(log)] };
    }

    return modules;
};

// A commit whose package.json does not parse (d3c88eb was merged with conflict
// markers in it) must not stop every later deploy from generating its notes:
// fall back to the nearest earlier commit whose package.json does parse, and say so.
const packageJsonAt = (hash) => {
    try {
        return JSON.parse(git('show', `${hash}:package.json`));
    } catch (e) {
        console.warn(`  ${hash}: package.json does not parse (${e.message.split('\n')[0]}); using ${hash}^'s`);

        return packageJsonAt(`${hash}^`);
    }
};

export const entryFor = async (rev) => {
    const hash = git('log', '--format=%h', '-n', '1', rev),
        { version } = packageJsonAt(hash);

    return {
        version: `${version}@${hash}`,
        date: new Date(git('log', '--format=%aI', '-n', '1', hash)).toISOString(),
        localChanges: toBullets(git('log', '--format=%B', '-n', '1', hash)),
        externalChanges: await externalChanges(hash),
    };
};

// Newest entries at the top, existing bytes untouched below them. Rebuilding
// the file from `git log` — what generate-changelog-combined.sh did — cannot
// reproduce it: the last entry, `0.0.0`, was written by hand and exists nowhere
// else, and the shell loop also left a trailing comma for someone to remove.
const release = async () => {
    const target = 'changelog/releases.json',
        existing = readFileSync(target, 'utf8'),
        [newest] = JSON.parse(existing),
        since = newest.version.split('@')[1],
        commits = git('log', '--format=%h', `${since}..HEAD`).split('\n').filter(Boolean);

    if (commits.length === 0) {
        console.warn(`Nothing to add: ${newest.version} is already the newest entry.`);

        return;
    }

    console.warn(`${commits.length} commit(s) after ${since}.`);

    const entries = [];

    // Oldest first, so the memo fills in the order ranges build on each other.
    for (const hash of [...commits].reverse()) {
        const file = `changelog/${hash}.json`;

        console.warn(`${hash}...`);

        const entry = existsSync(file) && !process.argv.includes('--force')
            ? JSON.parse(readFileSync(file, 'utf8'))
            : await entryFor(hash);

        writeFileSync(file, JSON.stringify(entry));
        entries.unshift(entry);
    }

    const body = existing.replace(/^\[\n/, '');

    if (body === existing) {
        throw new Error(`${target} does not start with "[\\n"; refusing to guess where entries go.`);
    }

    const updated = '[\n' + entries.map((entry) => JSON.stringify(entry)).join('\n,\n') + '\n,\n' + body;

    JSON.parse(updated);
    writeFileSync(target, updated);

    console.warn(`${target}: ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'} added above ${newest.version}.`);
};

// Only when run, not when imported — a script importing `toBullets` should not
// generate an entry for whatever its own first argument happens to be. There is
// no `argv[1]` under `node -e`, or `node --import`, so guard that too.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    if (process.argv.includes('--release')) {
        await release();
    }
    else {
        const [, , targetCommit] = process.argv;

        console.log(JSON.stringify(await entryFor(targetCommit ?? 'HEAD')));
    }
}
