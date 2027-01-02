import { Opened, closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import { Spaceship } from '@civ-clone/ui-protocol/types';
import { Registry } from '@civ-clone/ui-platform/lib/registry';
import Transport from '../Transport';
import { gameWindows } from './gameWindows';
import { instance as localeProviderInstance } from '@civ-clone/ui-platform/LocaleProvider';
import plainText from '@civ-clone/ui-platform/lib/plainText';

// The player's spaceship (#177), as what's to be shown of it (#2237): its parts, what they count for, and Launch. All of it
//  is text, in the player's language.

/** One kind of part. */
export type ShownPart = {
  label: string;
  /** How many there are that work. */
  count: string;
  /** What's said of those that don't, where there are any. */
  inactive: string | null;
};

export type ShownSpaceship = {
  title: string;
  parts: ShownPart[];
  facts: { label: string; value: string }[];
  launch: {
    label: string;
    /** Whether it can be, now. */
    offered: boolean;
    /** Launches it, and closes what it was launched from. */
    does(): void;
  };
};

/** What a game's ship is shown as, where it isn't built of the six kinds of part Civilization's is. */
export type SpaceshipLook = {
  /** Its parts' class names, in the order they're listed. */
  parts: string[];
  /** Which of the figures say anything of it (`Actions.Spaceship.<name>`), of those there are. */
  facts: string[];
};

/** A game's own ship, brought by its page part: the last registered is shown. */
export const spaceshipLooks = new Registry<SpaceshipLook>(
  'spaceship looks',
  (look, id): void => {
    if (!Array.isArray(look?.parts) || !Array.isArray(look?.facts)) {
      throw new TypeError(`${id} must list the ship's parts and its facts.`);
    }
  }
);

const defaultParts = [
    'Structural',
    'Fuel',
    'Propulsion',
    'Habitation',
    'LifeSupport',
    'Power',
  ],
  ownLook = (): SpaceshipLook | null =>
    spaceshipLooks.entries().slice(-1)[0]?.[1] ?? null,
  countOf = (parts: Spaceship['activeParts'], name: string): number =>
    parts.filter((part) => part._ === name).length;

// What the parts make of `name`, and what they need of it.
const made = ({ yields }: Spaceship, name: string): [number, number] =>
  yields
    .filter((spaceshipYield) => spaceshipYield._ === name)
    .reduce<[number, number]>(
      ([gives, needs], { value }) =>
        value < 0 ? [gives, needs + Math.abs(value)] : [gives + value, needs],
      [0, 0]
    );

const factsOf = (spaceship: Spaceship): ShownSpaceship['facts'] => {
  const { flight, supply } = spaceship,
    percent = (value: number): string => localeProviderInstance.percent(value),
    fact = (name: string, value: string) => ({
      name,
      label: plainText(`Actions.Spaceship.${name}`),
      value,
    }),
    shown = ownLook()?.facts,
    share = (name: string): number => {
      const [gives, needs] = made(spaceship, name);

      return needs > 0 ? gives / needs : 0;
    };

  return [
    fact('chance-of-success', percent(spaceship.chanceOfSuccess)),
    // In years, but for a game that counts a flight in turns: what's left of it, once the ship has gone.
    flight === undefined
      ? fact(
          'flight-time',
          localeProviderInstance.number(spaceship.flightTime, {
            style: 'unit',
            unit: 'year',
            unitDisplay: 'long',
          })
        )
      : {
          ...fact(
            'flight-time',
            plainText('Progress.turns', { count: flight.left ?? flight.turns })
          ),
          ...(flight.left === null
            ? {}
            : { label: plainText('Actions.Spaceship.arrives-in') }),
        },
    fact(
      'has-launched',
      plainText(spaceship.launched ? 'Generic.yes' : 'Generic.no')
    ),
    fact(
      'mass',
      // Under Civ2's rules, the mass of every part built, which the ship flies with (M2e).
      localeProviderInstance.number(
        (supply?.mass ?? made(spaceship, 'Mass')[0]) * 1000,
        { style: 'unit', unit: 'kilogram' }
      )
    ),
    fact(
      'population',
      localeProviderInstance.number(made(spaceship, 'Population')[0])
    ),
    // Under rules whose parts carry no energy or life support yields (Civ2's, M2e), the rule set's own figures for them,
    //  and the fuel for the propulsion.
    fact('energy', percent(supply?.energy ?? share('Energy'))),
    fact('life-support', percent(supply?.lifeSupport ?? share('LifeSupport'))),
    ...(supply === undefined ? [] : [fact('fuel', percent(supply.fuel))]),
  ]
    .filter(({ name }) => shown === undefined || shown.includes(name))
    .map(({ label, value }) => ({ label, value }));
};

/**
 * Opens the player's spaceship. It opens from the Launch action, which is offered while the ship may launch, and from the
 *  menu whenever there is a ship (M2e): under Civ2's rules the action is offered only once the ship can go, and not after
 *  it has gone, so the menu is the way to look at one being built or in flight. `canLaunch`: whether the Launch action is
 *  offered now; the engine says so, so the button follows it.
 */
export const openSpaceship = (
  spaceship: Spaceship,
  transport: Transport,
  canLaunch: boolean
): Opened => {
  const offered =
    canLaunch && !spaceship.launched && spaceship.chanceOfSuccess !== 0;
  let sent = false;

  const opened: Opened = closesWithGame(
    gameWindows.current().spaceship({
      title: plainText('Actions.Spaceship.spaceship-name', {
        player: spaceship.player,
      }),
      parts: (ownLook()?.parts ?? defaultParts).map((name) => {
        const inactive = countOf(spaceship.inactiveParts, name);

        return {
          label: plainText(`${name}.name`, {
            defaultValue: name,
            ns: 'spaceship',
          }),
          count: localeProviderInstance.number(
            countOf(spaceship.activeParts, name)
          ),
          inactive:
            inactive === 0
              ? null
              : plainText('Actions.Spaceship.inactive-part', {
                  inactiveParts: inactive,
                }),
        };
      }),
      facts: factsOf(spaceship),
      launch: {
        label: plainText(
          spaceship.launched
            ? 'Actions.Spaceship.launched'
            : 'Actions.Spaceship.launch'
        ),
        offered,
        does: (): void => {
          if (!offered || sent) {
            return;
          }

          sent = true;
          transport.send('action', {
            name: 'LaunchSpaceship',
            id: spaceship.id,
          });

          opened.close();
        },
      },
    })
  );

  return opened;
};

export default openSpaceship;
