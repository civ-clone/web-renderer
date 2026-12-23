# web-renderer

## Commit messages are the release notes

Every commit message on `main` is shown to players as civ.one's release notes. `generate-changelog.mjs` (`toBullets`) keeps the subject only when there is no body. Otherwise it drops the subject, turns each body paragraph into a bullet, and drops trailers such as `Co-Authored-By:`. A squash merge works the same way: each squashed commit's `* type: subject` line is dropped where that commit has a body, and kept where it doesn't.

So write each message for a player when you commit, not at release time. Once commits are on `main` they can't be reworded without rewriting history.

- **The body says what a player will notice,** one short paragraph per change, with issue references inline: "When choosing your civilization, you can now pick Random (#15)."
- **Never put `Closes #nn.` in a paragraph of its own.** It becomes a bullet on its own. Put it inside a sentence instead, "…stopped working (closes #46).", which still closes the issue.
- **Implementation detail** (root cause, internals, tests added) goes in the issue or PR, not the commit body.
- **Dev-only commits** (`chore:`, `test:`, `docs:`) can be a subject line alone. That subject then becomes the bullet, so keep it readable.
- **Check before pushing** by running the message through `toBullets`. Amend the latest commit if it reads badly.

## Releasing

`docs/build-and-release.md` has the full sequence. Pushing to `main` deploys to civ.one, and the deploy build generates the release notes itself. There is no release commit. The next commit made on top of `main` carries the generated `changelog/` files: run `npm run release:changelog` on an up-to-date `main` and include them in that commit, usually the first commit of the next branch.

## Security settings: never change them quietly

- **Never turn off, loosen or work round a security check as a side step of other work.** This covers pnpm's
  `minimumReleaseAge`, `minimumReleaseAgeStrict`, `blockExoticSubdeps` and `strictDepBuilds`/`allowBuilds`, lockfile
  pinning, `npm audit`, tokens and their scopes, Actions permissions and branch protection. Pinning engine commits back
  by hand in the lockfile (see Lockfile drag-ins) is tightening, not loosening, and is fine.
- **If one is in your way, stop and ask me in a message of its own,** starting with "SECURITY:". Say what the check
  protects, what changing it would expose, and the narrowest change that would do (for example, exempting only
  `@civ-clone/*` rather than turning a check off). Don't tuck it into a list of other questions, a PR body or a commit.
- **Once I've agreed, make it visible:** say so in the PR title and body, and leave a comment in the code saying what
  is relaxed and why.
- **Don't copy a relaxation you find.** Flag it to me, the same way, rather than spreading it to new repos, unless it's
  on the list of known ones below.
- **The rule I want for pnpm's wait:** pnpm waits a day before installing any new release, strictly
  (`minimumReleaseAge: 1440`, `minimumReleaseAgeStrict: true`), and only our own packages are exempt
  (`minimumReleaseAgeExclude: ['@civ-clone/*']`). New work never uses `minimumReleaseAge: 0` or
  `--config.minimum-release-age=0`.
- **Known relaxations, which need no flag:**
  - None for the wait itself: #2312, #2313 and #2314 replaced every `minimumReleaseAge: 0`,
    `--config.minimum-release-age=0` and the plugins' `--ignore-workspace` they found (2026-12-23). Flag any you find.
  - `blockExoticSubdeps: false` (`--config.block-exotic-subdeps=false`) is agreed: several `@civ-clone` packages depend
    on each other as `github:` URLs.
  - `strict-dep-builds=false` in the engine and plugin CI is agreed for now: nothing there needs a dependency's build
    script.
  - web-renderer's `allowBuilds` has `esbuild: true`, which is needed and known: esbuild's install fetches its platform binary.
    Adding an entry set to `false` is fine. Setting a new one to `true` lets that package run code at install time,
    so ask first.

## Working practice

- **Work in a worktree,** never in the shared checkout, as several sessions work in this repository at once. To run
  `npm run release:changelog` on an up-to-date `main`, use a worktree on a detached `origin/main`.
- **Every change goes through a PR,** reviewed before it merges:
  - Copilot reviews each PR automatically. Also have a fresh agent, with none of your context, review the work.
  - High-severity findings, or anything particularly high-impact, need fixing and then another fresh review.
  - Medium findings are fixed before going on.
  - Low findings may be raised as issues instead.
  - Merging is blocked until every review thread is resolved.
  - `main` asks for a code owner's approval too. Once the reviews above are done and CI is green on the exact head,
    merge with `gh pr merge --squash --admin --match-head-commit <sha>`: you act as me, so there is nobody else to
    approve. `--admin` is for that approval only, never to pass a failing check or an unresolved thread.
- **Fix problems you come across as part of the work.** A failing build, a broken test, a stale fixture or an error
  you hit along the way gets fixed in the same piece of work, even when your change didn't cause it, rather than worked
  round, skipped or left for later.
  - If it belongs to another session's work, tell that session and agree who fixes it. If that session has been quiet
    for over an hour, fix it yourself.
  - A flaky test counts too: rerunning it alone tells you whether your change broke it, and a known flake is still
    fixed or raised as an issue.
  - If the fix needs a go these rules ask for (a security check, a release, a beta deploy), ask first.
  - Only something too big to fix alongside is raised as an issue instead, and the PR says so.
- **Write as dom111.** You act as my account, so PRs, issues, comments and docs speak in the first person and don't
  refer to me in the third person.
- **Don't avoid bumping dependencies.** When a bump makes the work easier or better, weigh it against the cost of
  working round the old version, and remember that the library will probably need bumping eventually anyway.
- **Talk to the other sessions** working on web-renderer before releasing, so release notes aren't lost or doubled
  (see Releasing), and before running regression tests or other heavy CPU or GPU work, so the machine isn't overrun.
  - **Only those active in the last hour:** check `lastActivityAt` in the session list, or whether `ListAgents` shows
    the session busy. Activity that only answered your own message doesn't count. If you can't tell, treat it as quiet.
  - **Don't message or wait on sessions that have been quiet for longer,** whether you're asking first or sending a
    base or merge SHA. If none is active, carry on.
  - **A quiet session's open PR doesn't hold you up:** whichever branch merges first carries the notes `main` owes,
    and the other's session drops its copy at its next rebase.
- **Merge order:** the branch that merges next carries the notes `main` owes. Before merging, tell the sessions
  active in the last hour (see above) your base SHA and wait for no objection; after merging, send them the merge SHA.
  Otherwise it's first ready, first merged.
- **Lockfile drag-ins:** `github:` dependencies and `pnpm update` pull in other sessions' newer engine commits. Read the
  lockfile diff for packages you didn't change, and either agree with their owner to take them, or pin them back by hand
  and check with `pnpm install --frozen-lockfile`. Keep one copy of each (`npm run civ -- duplicates`), and keep the
  root's ranges matching the workspace packages' peer ranges (`test:packages`).
- **Run the tests you need,** a targeted suite (`npm test -- --for <path>` or `npm run test:<name>`) rather than all
  ~230. Some suites (music, goToArrival, diplomats) are flaky under load, so rerun one alone before blaming a change.
