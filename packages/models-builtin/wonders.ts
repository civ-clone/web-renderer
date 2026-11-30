// The built-in set's Wonders (docs/3d-renderer.md §7.6, plan 5.1): what ground each stands on among its city's
//  squares, until a hosted set says otherwise (D3). Keyed by the engine's type names, Civ1's and Civ2's, as a city's
//  improvements name them, in Civ2's RULES.TXT order, Civ1's 21 among them: the order a city's Wonders choose their
//  squares in, so one built later takes the squares the others left, whatever order a save lists them in.

/**
 * The ground a Wonder stands on:
 *  - `land`: any land a town could build on;
 *  - `coast`: such land beside the sea (the Lighthouse);
 *  - `harbour`: the sea beside the land, across the water's edge (the Colossus, Magellan's);
 *  - `line`: such land on the outer edge of its city's area (the Great Wall).
 */
export type WonderSiteKind = 'land' | 'coast' | 'harbour' | 'line';

/** What a Wonder needs of its square, and what ground it's put on first where it can be: hills, or by a river. */
export type WonderSite = {
  kind: WonderSiteKind;
  prefers?: 'hill' | 'river';
};

/** Each Wonder's site, by its type name, in the order they choose. */
export const WONDER_SITES: { readonly [wonder: string]: WonderSite } = {
  Pyramids: { kind: 'land' },
  HangingGardens: { kind: 'land', prefers: 'river' },
  Colossus: { kind: 'harbour' },
  Lighthouse: { kind: 'coast' },
  GreatLibrary: { kind: 'land' },
  Oracle: { kind: 'land', prefers: 'hill' },
  GreatWall: { kind: 'line', prefers: 'hill' },
  SunTzusWarAcademy: { kind: 'land' },
  KingRichardsCrusade: { kind: 'land', prefers: 'hill' },
  MarcoPolosEmbassy: { kind: 'land' },
  MichelangelosChapel: { kind: 'land' },
  CopernicusObservatory: { kind: 'land', prefers: 'hill' },
  MagellansExpedition: { kind: 'harbour' },
  ShakespearesTheatre: { kind: 'land' },
  LeonardosWorkshop: { kind: 'land', prefers: 'river' },
  JsBachsCathedral: { kind: 'land' },
  IsaacNewtonsCollege: { kind: 'land' },
  AdamSmithsTradingCompany: { kind: 'land' },
  DarwinsVoyage: { kind: 'harbour' },
  StatueOfLiberty: { kind: 'coast' },
  EiffelTower: { kind: 'land' },
  WomensSuffrage: { kind: 'land' },
  HooverDam: { kind: 'land', prefers: 'river' },
  ManhattanProject: { kind: 'land' },
  UnitedNations: { kind: 'land' },
  ApolloProgram: { kind: 'land' },
  SetiProgram: { kind: 'land', prefers: 'hill' },
  CureForCancer: { kind: 'land' },
};

/** The Wonders the table knows, in the order they choose. */
export const WONDER_ORDER: readonly string[] = Object.keys(WONDER_SITES);

/** A Wonder's site: the table's, or any land for one it doesn't know. */
export const wonderSiteOf = (wonder: string): WonderSite =>
  Object.prototype.hasOwnProperty.call(WONDER_SITES, wonder)
    ? WONDER_SITES[wonder]!
    : { kind: 'land' };

/**
 * The order Wonders choose their squares in: the table's, then those it doesn't know, by name. Negative where `a`
 *  chooses first.
 */
export const byWonderOrder = (a: string, b: string): number => {
  const rank = (wonder: string): number => {
    const index = WONDER_ORDER.indexOf(wonder);

    return index === -1 ? WONDER_ORDER.length : index;
  };

  return rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0);
};
