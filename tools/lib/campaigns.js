// The campaigns installed: each an ordered collection of scenarios (`tools/lib/pluginSets.js`), played one after
//  another. A package says it in its own `package.json`, whatever else the package is (a plugin, a library or a UI
//  package):
//
//   "civ-clone": { "campaign": { "id": "…", "chapters": [{ "id": "…", "set": "…", "seat": "…" }, …] } }
//
//  A chapter is a game of `set`, a set that is a scenario, played in `seat`: the class name of a civilization among that
//  scenario's seats that a person may play (`choosable`). Two chapters may have one set, the same map from both sides.
//  Ids are what a set's are: they are parts of translation keys (`Campaign.<id>.chapters.<chapter>.title`), and of the
//  topics its looks are found by.

const fsModule = require('fs');
const path = require('path');
const { SET_ID, SET_ID_RULE } = require('./pluginSets');

const isRecord = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

// What is wrong with `chapters`, each said whole, given every set there is: none for chapters that can be played.
const chapterProblems = (label, chapters, sets) => {
  const problems = [],
    seen = new Set();

  chapters.forEach((chapter, index) => {
    if (
      !isRecord(chapter) ||
      ['id', 'set', 'seat'].some(
        (key) => typeof chapter[key] !== 'string' || chapter[key] === ''
      )
    ) {
      problems.push(
        `${label} has a chapter ${JSON.stringify(chapter)} (its number ${
          index + 1
        }), which isn't \`{ "id": "…", "set": "…", "seat": "…" }\``
      );

      return;
    }

    const { id, set: setId, seat } = chapter,
      set = sets.find(({ id }) => id === setId);

    if (!SET_ID.test(id)) {
      problems.push(
        `${label} has a chapter with the id ${JSON.stringify(
          id
        )}, ${SET_ID_RULE}`
      );
    }

    if (seen.has(id)) {
      problems.push(`${label} has two chapters with the id ${id}`);
    }

    seen.add(id);

    if (set === undefined) {
      problems.push(
        `${label}'s chapter ${id} is played on the set ${JSON.stringify(
          setId
        )}, which isn't installed`
      );

      return;
    }

    if (set.scenario === null) {
      problems.push(
        `${label}'s chapter ${id} is played on the set ${setId}, which isn't a scenario (\`scenario\`)`
      );

      return;
    }

    const place = set.scenario.seats.find(
      ({ civilization }) => civilization === seat
    );

    if (place === undefined) {
      problems.push(
        `${label}'s chapter ${id} is played as ${JSON.stringify(
          seat
        )}, which has no seat in the scenario ${setId}`
      );
    } else if (!place.choosable) {
      problems.push(
        `${label}'s chapter ${id} is played as ${seat}, a seat of the scenario ${setId} that a person may not play (\`choosable\`)`
      );
    }
  });

  return problems;
};

/**
 * The campaigns the packages in `directories` declare, sorted by id, given every set there is (`resolvePluginSets`),
 *  and what stops one being used.
 */
const campaignsIn = (directories, sets, fs = fsModule) => {
  const campaigns = [],
    problems = [],
    declaredBy = new Map();

  directories.forEach((directory) => {
    let details;

    try {
      details = JSON.parse(
        fs.readFileSync(path.join(directory, 'package.json'), 'utf8')
      );
    } catch (e) {
      return;
    }

    const config = details['civ-clone'] ?? {};

    if (!('campaign' in config)) {
      return;
    }

    const { campaign } = config,
      name = details.name ?? directory;

    if (
      !isRecord(campaign) ||
      typeof campaign.id !== 'string' ||
      !Array.isArray(campaign.chapters)
    ) {
      problems.push(
        `${name} has \`civ-clone.campaign\` ${JSON.stringify(
          campaign
        )}, which isn't \`{ "id": "…", "chapters": [ … ] }\``
      );

      return;
    }

    const { id, chapters } = campaign,
      label = `campaign ${id} (${name})`;

    if (!SET_ID.test(id)) {
      problems.push(
        `${name} declares a campaign with the id ${JSON.stringify(
          id
        )}, ${SET_ID_RULE}`
      );

      return;
    }

    if (declaredBy.has(id)) {
      problems.push(
        `the campaign ${id} is declared twice, by ${declaredBy.get(
          id
        )} and by ${name}`
      );

      return;
    }

    declaredBy.set(id, name);

    if (chapters.length === 0) {
      problems.push(`${label} has no chapters`);

      return;
    }

    const wrong = chapterProblems(label, chapters, sets);

    if (wrong.length > 0) {
      problems.push(...wrong);

      return;
    }

    campaigns.push({
      id,
      // What the page reads, and nothing else a declaration happens to hold.
      chapters: chapters.map(({ id, set, seat }) => ({ id, set, seat })),
    });
  });

  return {
    campaigns: campaigns.sort((a, b) => (a.id < b.id ? -1 : 1)),
    problems,
  };
};

module.exports = { campaignsIn };
