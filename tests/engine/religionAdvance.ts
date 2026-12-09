// The Religion advance is `ReligionAdvance` (#1825), leaving `Religion` to the Religion plugin's faiths. A save made
//  before the rename names it `Religion`, which still loads as the advance, and a save made now names it by its new
//  name. Civ1's rules, which import it as `Religion`, have the same class.

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';

import { Religion } from '@civ-clone/library-science/Advances';
import ReligionAdvance from '@civ-clone/base-science-advance-religion/ReligionAdvance';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as advanceRegistryInstance } from '@civ-clone/core-science/AdvanceRegistry';
import { registerClasses } from '@civ-clone/core-save-game/registerClasses';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

const failures: string[] = [];
let checks = 0;

const check = (label: string, ok: boolean): void => {
  checks++;

  if (!ok) {
    failures.push(label);
  }
};

import('../../src/js/plugins')
  .then(() => {
    registerClasses(defaultGame);

    check(
      'the advance registered is ReligionAdvance',
      advanceRegistryInstance.entries().includes(ReligionAdvance)
    );
    check(
      'the rules importing it as Religion have the same class',
      Religion === ReligionAdvance
    );
    check(
      'a save made now names it ReligionAdvance',
      typeNameOf(ReligionAdvance) === 'ReligionAdvance' &&
        defaultGame.classes.get('ReligionAdvance') === ReligionAdvance
    );
    check(
      'a save made before the rename, naming Religion, loads it',
      defaultGame.classes.get('Religion') === ReligionAdvance
    );

    if (failures.length > 0) {
      process.stdout.write(`FAIL religionAdvance: ${failures.join('; ')}\n`);
      process.exit(1);
    }

    process.stdout.write(`PASS religionAdvance (${checks} checks)\n`);
    process.exit(0);
  })
  .catch((error) => {
    process.stdout.write(`FAIL religionAdvance: ${error.stack ?? error}\n`);
    process.exit(1);
  });
