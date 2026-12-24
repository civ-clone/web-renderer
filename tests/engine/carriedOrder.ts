// A unit's order that one of the player's actions carries (#2088): a plugin's player action about a unit names the order
//  it leads to (`Contribution.unitOrders`), and the player can give it with the unit asleep, fortified or out of moves,
//  as `ActiveUnit` doesn't let them. Through the client itself, with a fixture plugin's action and order in the default
//  set's game: it's given, the unit is left as it was, the page is sent the unit, and keeps the actions of the unit it
//  has them for. Refused, changing nothing: another player's unit, an order the action doesn't carry, a choice not on
//  offer or none at all, and whatever the engine no longer offers, the player action or the unit's, asked again once
//  the talks under way are over.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
// The default set and its worker rules, as civ.one plays it.
import '../../src/js/plugins';
import {
  clearContributions,
  contribute,
} from '@civ-clone/ui-worker-client/contributions';
import { Greek, Roman } from '@civ-clone/civ1-civilization/Civilizations';
import { Warrior } from '@civ-clone/civ1-unit/Units';
import ActionRule from '@civ-clone/core-player/Rules/Action';
import AdditionalData from '@civ-clone/core-data-object/AdditionalData';
import { ActiveUnit } from '@civ-clone/library-unit/PlayerActions';
import Criterion from '@civ-clone/core-rule/Criterion';
import DataTransferClient from '@civ-clone/ui-worker-client/DataTransferClient';
import Effect from '@civ-clone/core-rule/Effect';
import FillGenerator from '@civ-clone/simple-world-generator/tests/lib/FillGenerator';
import { Fortify } from '@civ-clone/library-unit/Actions';
import { handleCarriedOrder } from '@civ-clone/ui-worker-client/Client/actions/carriedOrder';
import { Grassland } from '@civ-clone/civ1-world/Terrains';
import Player from '@civ-clone/core-player/Player';
import PlayerAction from '@civ-clone/core-player/PlayerAction';
import PlayerWorld from '@civ-clone/core-player-world/PlayerWorld';
import Tile from '@civ-clone/core-world/Tile';
import Unit from '@civ-clone/core-unit/Unit';
import UnitAction from '@civ-clone/core-unit/Action';
import {
  Action as UnitActionRule,
  isCurrentTile,
} from '@civ-clone/core-unit/Rules/Action';
import World from '@civ-clone/core-world/World';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';

const failures: string[] = [];
let checks = 0,
  finished = false;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

const refusal = (run: () => unknown): string | null => {
  try {
    run();

    return null;
  } catch (e) {
    return (e as Error).message;
  }
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL carriedOrder: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

// The plugin: a blessing owed to some units, taken by name, one of those on offer. Its player action carries the order,
//  as Promotions' does.
class BlessingOwed extends PlayerAction<Unit> {}

class TakeBlessing extends UnitAction {
  perform(choice?: unknown): void {
    taken.push(`${this.unit().id()}: ${String(choice)}`);
    owed.set(this.unit(), (owed.get(this.unit()) ?? 0) - 1);
  }
}

// An order of the same plugin's that its player action doesn't carry, and one it carries that offers no choice.
class LoseBlessing extends UnitAction {
  perform(): void {
    taken.push(`${this.unit().id()}: lost`);
  }
}
class HumOwed extends PlayerAction<Unit> {}
class Hum extends UnitAction {
  perform(...args: unknown[]): void {
    taken.push(`${this.unit().id()}: hum ${args.length}`);
  }
}

const taken: string[] = [],
  owed = new Map<Unit, number>(),
  offersAction = new Set<Unit>(),
  isOwed = (unit: Unit): boolean => (owed.get(unit) ?? 0) > 0;

// The game starts once its world is built, which these bare players can't take a turn in.
const emit = engine.emit.bind(engine);

(engine as any).emit = (event: string, ...args: any[]): void => {
  if (event !== 'game:start') {
    emit(event, ...args);
  }
};

const run = async (): Promise<void> => {
  class Fill extends FillGenerator {}

  const { rules } = defaultGame,
    world = await new World(
      new Fill(20, 20, Grassland),
      rules,
      defaultGame.landMasses
    ).build(),
    [us, them] = [new Roman(), new Greek()].map((civilization) => {
      const player = new Player(rules),
        playerWorld = new PlayerWorld(player, world, rules);

      defaultGame.playerWorlds.register(playerWorld);
      player.setCivilization(civilization);
      playerWorld.register(world.get(5, 5), world.get(6, 5));

      return player;
    }) as [Player, Player],
    unitAt = (player: Player, x: number): Unit => {
      const unit = new Warrior(null, player, world.get(x, 5), rules);

      defaultGame.units.register(unit);

      return unit;
    },
    spent = unitAt(us, 5),
    active = unitAt(us, 6),
    // Out of sight, so nobody is met, which would start talks.
    rival = unitAt(them, 15);

  spent.moves().set(0);
  active.moves().set(1);

  rules.register(
    // Offered for every unit owed one, whoever's it is: the client is the one that must not take it for another's.
    new ActionRule(
      new Effect((player: Player): PlayerAction[] =>
        [spent, active, rival]
          .filter((unit) => offersAction.has(unit))
          .flatMap((unit) => [
            new BlessingOwed(player, unit),
            new HumOwed(player, unit),
          ])
      )
    ),
    ...[TakeBlessing, LoseBlessing, Hum].map(
      (Order) =>
        new UnitActionRule(
          isCurrentTile,
          new Criterion(isOwed),
          new Effect(
            (unit: Unit, to: Tile, from: Tile): UnitAction =>
              new Order(from, to, unit, rules)
          )
        )
    )
  );
  defaultGame.additionalData.register(
    new AdditionalData(TakeBlessing, 'targets', (action: TakeBlessing) =>
      isOwed(action.unit()) ? ['Hope', 'Charity'] : []
    )
  );

  const name = '@civ-clone/ui-blessings';

  expect(
    "what isn't a player's action and a unit's action is refused, as is one the client acts on by name",
    [
      refusal(() =>
        contribute(name, { unitOrders: [[Unit as any, TakeBlessing]] })
      ),
      refusal(() =>
        contribute(name, { unitOrders: [[BlessingOwed, Unit as any]] })
      ),
      refusal(() => contribute(name, { unitOrders: ['BlessingOwed' as any] })),
      refusal(() =>
        contribute(name, {
          actionHandlers: [
            [class CarriedOrder extends PlayerAction {}, async () => false],
          ],
        })
      ),
    ],
    [
      ...Array(3).fill(
        `${name}'s unit orders must each be a player's action and the unit's action it carries.`
      ),
      `${name} can't act on CarriedOrder: something else already does.`,
    ]
  );

  contribute(name, {
    unitOrders: [
      [BlessingOwed, TakeBlessing],
      [HumOwed, Hum],
    ],
  });

  // The client, with a stand-in for the page's end.
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    replies = new Map<number, any>(),
    patched: any[] = [],
    receive = (channel: string, handler: (data: any, meta?: any) => void) => {
      receivers.set(channel, handler);

      return () => receivers.delete(channel);
    },
    transport: any = {
      receive,
      receiveOnce: receive,
      reply: (channel: string, data: any, id: number) => replies.set(id, data),
      send: (channel: string, data: any) => {
        if (channel === 'gameDataPatch') {
          patched.push(...data);
        }
      },
    },
    client = new DataTransferClient(us, transport);
  let asked = 0;

  const ask = (unit: unknown, order: unknown): any => {
      const id = ++asked;

      receivers.get('carriedOrders')!({ unit, order }, { id });

      const reply = replies.get(id);

      return reply === null ? null : reconstituteData(reply);
    },
    offers = (unit: Unit, order = 'TakeBlessing'): unknown =>
      ask(unit.id(), order)?.map((action: any) => [action._, action.targets]) ??
      null,
    give = async (action: {
      id: unknown;
      unitAction: unknown;
      choice?: unknown;
    }): Promise<string[]> => {
      const over = await client.handleAction({
        name: 'CarriedOrder',
        ...action,
      });

      return [...taken.splice(0), ...(over ? ['turn over'] : [])];
    },
    asTold = console.log;

  // What's refused says so.
  console.log = () => {};

  // Nothing owed, then owed with no player action offered.
  expect(
    "an order no plugin's action carries is none of its business; one that is carried, but not offered, says so",
    [
      offers(spent, 'Fortify'),
      offers(spent, 'LoseBlessing'),
      offers(spent),
      ask(undefined, undefined),
    ],
    [null, null, [], null]
  );

  owed.set(spent, 2);

  expect(
    "offered by the unit alone, with no player's action to carry it, it's refused",
    [
      offers(spent),
      await give({
        id: spent.id(),
        unitAction: 'TakeBlessing',
        choice: 'Hope',
      }),
    ],
    [[], []]
  );

  // A message the page didn't write (#2107): refused, without the refusal failing on what it can't put in words.
  const unwritable = Object.create(null);

  expect(
    'an order or a tile that is no string is refused, and nothing fails',
    [
      await give({ id: spent.id(), unitAction: unwritable }),
      await client.handleAction({
        name: 'ActiveUnit',
        id: active.id(),
        unitAction: 'Fortify',
        target: unwritable,
      }),
      await client.handleAction({
        name: 'ActiveUnit',
        id: active.id(),
        unitAction: unwritable,
        target: active.tile().id(),
      }),
    ],
    [[], false, false]
  );

  offersAction.add(spent);

  expect(
    'a unit with no moves left can be given it, and no other order',
    [
      us
        .actions()
        .some(
          (action) => action instanceof ActiveUnit && action.value() === spent
        ),
      offers(spent),
      // Its tiles say only where.
      ((order) => [order.from, order.to].map(({ x, y }: any) => [x, y]))(
        ask(spent.id(), 'TakeBlessing')[0]
      ),
    ],
    [
      false,
      [['TakeBlessing', ['Hope', 'Charity']]],
      [
        [5, 5],
        [5, 5],
      ],
    ]
  );

  // The page has the active unit's actions.
  receivers.get('unitActions')!(active.id());
  patched.splice(0);

  expect(
    'given, it takes the choice',
    await give({ id: spent.id(), unitAction: 'TakeBlessing', choice: 'Hope' }),
    [`${spent.id()}: Hope`]
  );
  client.flush();

  const patchesOf = (unit: Unit): any[] =>
    patched
      .flatMap((patch) => Object.entries(patch))
      .filter(([id]) => id === unit.id())
      .map(([, { value }]: any) => value);

  expect(
    'the unit still has no moves, and is as active as it was; the page is sent it, and no word of the active unit',
    [
      spent.moves().value(),
      spent.active(),
      patchesOf(spent).length,
      patchesOf(active).length,
    ],
    [0, true, 1, 0]
  );
  expect(
    'a second one owed is offered again, until none is',
    [
      offers(spent),
      await give({
        id: spent.id(),
        unitAction: 'TakeBlessing',
        choice: 'Charity',
      }),
      offers(spent),
      await give({
        id: spent.id(),
        unitAction: 'TakeBlessing',
        choice: 'Charity',
      }),
    ],
    [
      [['TakeBlessing', ['Hope', 'Charity']]],
      [`${spent.id()}: Charity`],
      [],
      [],
    ]
  );

  // The unit the page has the actions of, active: it's sent with those it has now.
  owed.set(active, 1);
  offersAction.add(active);
  receivers.get('unitActions')!(active.id());
  client.flush();
  patched.splice(0);

  const given = await give({
    id: active.id(),
    unitAction: 'TakeBlessing',
    choice: 'Hope',
  });

  client.flush();

  expect(
    'the active unit takes it too, and is sent with its other orders, the one taken no longer among them',
    [
      given,
      active.active(),
      patchesOf(active).map((value) => [
        /"_":"Fortify"/.test(JSON.stringify(value)),
        /"_":"TakeBlessing"/.test(JSON.stringify(value)),
      ]),
    ],
    [[`${active.id()}: Hope`], true, [[true, false]]]
  );

  // Fortified, with moves.
  owed.set(active, 9);
  offersAction.add(active);
  active.moves().set(1);
  active
    .actions(active.tile())
    .find((action) => action instanceof Fortify)!
    .perform();

  const before = [active.active(), active.busy()?.constructor.name ?? null];

  expect(
    'a fortified unit takes it, and is still fortified',
    [
      before[0],
      before[1] !== null,
      await give({
        id: active.id(),
        unitAction: 'TakeBlessing',
        choice: 'Hope',
      }),
      JSON.stringify([
        active.active(),
        active.busy()?.constructor.name ?? null,
      ]) === JSON.stringify(before),
    ],
    [false, true, [`${active.id()}: Hope`], true]
  );

  // Forged.
  owed.set(spent, 1);
  owed.set(rival, 1);
  offersAction.add(rival);

  expect(
    "another player's unit, one that isn't there, an order not carried, one of no name, a choice not on offer, and none, are refused",
    [
      offers(rival),
      await give({
        id: rival.id(),
        unitAction: 'TakeBlessing',
        choice: 'Hope',
      }),
      await give({ id: 'none', unitAction: 'TakeBlessing', choice: 'Hope' }),
      await give({ id: spent.id(), unitAction: 'LoseBlessing' }),
      await give({ id: spent.id(), unitAction: 'Fortify' }),
      await give({ id: spent.id(), unitAction: undefined }),
      await give({
        id: spent.id(),
        unitAction: 'TakeBlessing',
        choice: 'Riches',
      }),
      await give({
        id: spent.id(),
        unitAction: 'TakeBlessing',
        choice: ['Hope'],
      }),
      await give({ id: spent.id(), unitAction: 'TakeBlessing' }),
      owed.get(spent),
    ],
    [[], [], [], [], [], [], [], [], [], 1]
  );
  expect(
    "named as the player's action that carries it, or as `ActiveUnit`, it isn't given either",
    [
      await client.handleAction({
        name: 'BlessingOwed',
        id: spent.id(),
        unitAction: 'TakeBlessing',
        choice: 'Hope',
      }),
      await client.handleAction({
        name: 'ActiveUnit',
        id: spent.id(),
        unitAction: 'TakeBlessing',
        choice: 'Hope',
      }),
      taken.splice(0),
    ],
    [false, false, []]
  );
  expect(
    'one that offers no choice is given with none, and refused with one',
    [
      await give({ id: spent.id(), unitAction: 'Hum' }),
      await give({ id: spent.id(), unitAction: 'Hum', choice: 'Hope' }),
    ],
    [[`${spent.id()}: hum 0`], []]
  );

  // Read once the talks under way are over: what they settle may leave nothing to give.
  {
    let end = (): void => {},
      underWay = true;

    const pending = new Promise<void>((resolve) => {
        end = () => {
          underWay = false;
          resolve();
        };
      }),
      patches = { unit: () => {}, city: () => {}, onTiles: () => {} },
      order = handleCarriedOrder(
        {
          player: () => us,
          patches,
          talks: {
            get underWay() {
              return underWay;
            },
            pending,
            talkAfterAction: async () => {},
          },
        } as any,
        { id: spent.id(), unitAction: 'TakeBlessing', choice: 'Hope' }
      );

    await Promise.resolve();
    offersAction.delete(spent);
    end();
    await order;

    expect(
      "waiting on talks that leave the player's action no longer offered, it isn't given",
      taken.splice(0),
      []
    );
  }

  console.log = asTold;
  clearContributions();

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(`FAIL carriedOrder\n  ${failures.join('\n  ')}\n`);
    process.exit(1);
  }

  process.stdout.write(`PASS carriedOrder: ${checks} checks\n`);
  process.exit(0);
};

run().catch((error) => {
  process.stderr.write(`FAIL carriedOrder: ${error.stack}\n`);
  process.exit(1);
});
