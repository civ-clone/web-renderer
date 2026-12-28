// Away kits (#2298): each player's two colours in this game, so that no two players look alike. A civilization's
//  colours are its own, a fill (a unit's shield, a city's tile, its mark on the overview) and an edge (the rim and the
//  label), and with 60 and more civilizations two of them can't all be told apart. So a player whose colours look too
//  like those of one already playing (`kitsClash`) plays in an away kit: the first of its own alternatives
//  (`awayColors`) that is clear, else its colours reversed, else the nearest clear fill there is, with its own edge
//  or, failing that, white or black. With too many playing for any to be clear, it has the one furthest from them all.
//
// Decided in the worker, from the players in the order the game has them, so every page of a game sees the same, a
//  loaded game the same as when it was saved, and a player who joins later (a civil war's rebels) never changes the
//  colours of those already playing.

export type Colours = [string, string];

export type KitSeat = {
  // The civilization's own colours.
  home: Colours;
  // Its alternatives, in the order it would rather wear them.
  away?: Colours[];
  // Keeps its own whatever happens (the barbarians), and is considered before the others.
  fixed?: boolean;
};

/**
 * Colours nearer than this (CIEDE2000) look alike when they're seen small, a unit's shield or a dot on the overview. 12
 *  let greens 15 apart through, which looked the same in play.
 */
export const KIT_CLASH = 20;

/** The least contrast (WCAG 2) between a fill we make up and the edge drawn on it, the label's included. */
const EDGE_CONTRAST = 3;

const channels = (colour: string): [number, number, number] | null => {
  const hex = colour.trim().replace(/^#/, ''),
    full =
      hex.length === 3
        ? hex
            .split('')
            .map((digit) => digit + digit)
            .join('')
        : hex;

  if (!/^[0-9a-f]{6}$/i.test(full)) {
    return null;
  }

  return [0, 2, 4].map(
    (index) => parseInt(full.slice(index, index + 2), 16) / 255
  ) as [number, number, number];
};

const linear = (channel: number): number =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

const luminance = ([r, g, b]: [number, number, number]): number =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

const contrast = (a: string, b: string): number => {
  const first = channels(a),
    second = channels(b);

  if (first === null || second === null) {
    return Infinity;
  }

  const one = luminance(first),
    other = luminance(second);

  return (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);
};

type Lab = [number, number, number];

const labs = new Map<string, Lab | null>();

const lab = (colour: string): Lab | null => {
  if (labs.has(colour)) {
    return labs.get(colour)!;
  }

  const rgb = channels(colour);

  if (rgb === null) {
    labs.set(colour, null);

    return null;
  }

  const r = linear(rgb[0]),
    g = linear(rgb[1]),
    b = linear(rgb[2]),
    x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    y = 0.2126 * r + 0.7152 * g + 0.0722 * b,
    z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
    f = (t: number): number =>
      t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116,
    result: Lab = [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];

  labs.set(colour, result);

  return result;
};

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

const degrees = (radians: number): number =>
  ((((radians * 180) / Math.PI) % 360) + 360) % 360;

/** How far apart two colours look, CIEDE2000; `Infinity` for one that isn't a hex colour, which can't be measured. */
export const deltaE = (a: string, b: string): number => {
  const first = lab(a),
    second = lab(b);

  if (first === null || second === null) {
    return Infinity;
  }

  const [L1, a1, b1] = first,
    [L2, a2, b2] = second,
    Cbar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2,
    G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7))),
    a1p = a1 * (1 + G),
    a2p = a2 * (1 + G),
    C1p = Math.hypot(a1p, b1),
    C2p = Math.hypot(a2p, b2),
    h1p = degrees(Math.atan2(b1, a1p)),
    h2p = degrees(Math.atan2(b2, a2p)),
    dLp = L2 - L1,
    dCp = C2p - C1p,
    dhp =
      C1p * C2p === 0
        ? 0
        : Math.abs(h2p - h1p) <= 180
        ? h2p - h1p
        : h2p > h1p
        ? h2p - h1p - 360
        : h2p - h1p + 360,
    dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(radians(dhp / 2)),
    Lbp = (L1 + L2) / 2,
    Cbp = (C1p + C2p) / 2,
    hbp =
      C1p * C2p === 0
        ? h1p + h2p
        : Math.abs(h1p - h2p) <= 180
        ? (h1p + h2p) / 2
        : h1p + h2p < 360
        ? (h1p + h2p + 360) / 2
        : (h1p + h2p - 360) / 2,
    T =
      1 -
      0.17 * Math.cos(radians(hbp - 30)) +
      0.24 * Math.cos(radians(2 * hbp)) +
      0.32 * Math.cos(radians(3 * hbp + 6)) -
      0.2 * Math.cos(radians(4 * hbp - 63)),
    dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2)),
    Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7)),
    Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2),
    Sc = 1 + 0.045 * Cbp,
    Sh = 1 + 0.015 * Cbp * T,
    Rt = -Math.sin(radians(2 * dTheta)) * Rc;

  return Math.sqrt(
    (dLp / Sl) ** 2 +
      (dCp / Sc) ** 2 +
      (dHp / Sh) ** 2 +
      Rt * (dCp / Sc) * (dHp / Sh)
  );
};

/**
 * How far apart two players' colours look: their fills, which is all the overview draws of them, or, if it's less, the
 *  same two colours the other way round (white on red beside red on white), as a unit, a city or a swatch shows both.
 */
export const kitDistance = (a: Colours, b: Colours): number =>
  Math.min(
    deltaE(a[0], b[0]),
    Math.max(deltaE(a[0], b[1]), deltaE(a[1], b[0]))
  );

/** Whether two players' colours look alike. */
export const kitsClash = (a: Colours, b: Colours): boolean =>
  kitDistance(a, b) < KIT_CLASH;

const hex = (value: number): string =>
  Math.round(value * 255)
    .toString(16)
    .padStart(2, '0')
    .toUpperCase();

const fromHsl = (
  hue: number,
  lightness: number,
  saturation: number
): string => {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation,
    x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1)),
    m = lightness - chroma / 2,
    [r, g, b] =
      hue < 60
        ? [chroma, x, 0]
        : hue < 120
        ? [x, chroma, 0]
        : hue < 180
        ? [0, chroma, x]
        : hue < 240
        ? [0, x, chroma]
        : hue < 300
        ? [x, 0, chroma]
        : [chroma, 0, x];

  return `#${hex(r + m)}${hex(g + m)}${hex(b + m)}`;
};

// The fills a kit can be made of when none of a civilization's own will do: 24 hues at four tones, and four greys.
const madeUp: string[] = [
  ...Array.from({ length: 24 }, (_, step) => step * 15).flatMap((hue) =>
    (
      [
        [0.3, 0.8],
        [0.45, 0.85],
        [0.6, 0.8],
        [0.75, 0.6],
      ] as const
    ).map(([lightness, saturation]) => fromHsl(hue, lightness, saturation))
  ),
  '#111111',
  '#555555',
  '#999999',
  '#DDDDDD',
];

// Many more, for a game with so many players that none of those is clear: 36 hues at seven tones and three strengths,
//  and the greys from black to white.
const manyMore: string[] = [
  ...madeUp,
  ...Array.from({ length: 36 }, (_, step) => step * 10).flatMap((hue) =>
    [0.15, 0.25, 0.35, 0.5, 0.65, 0.8, 0.9].flatMap((lightness) =>
      [0.4, 0.7, 1].map((saturation) => fromHsl(hue, lightness, saturation))
    )
  ),
  '#000000',
  '#333333',
  '#777777',
  '#BBBBBB',
  '#FFFFFF',
];

const clear = (kit: Colours, taken: Colours[]): boolean =>
  taken.every((other) => !kitsClash(kit, other));

/** Of `home` and `others`, the one whose nearest of those `taken` is furthest away, the first of them if several are. */
export const furthest = (
  home: Colours,
  others: Colours[],
  taken: Colours[]
): Colours => {
  let best = home,
    most = -1;

  [home, ...others].forEach((kit) => {
    let nearest = Infinity;

    for (const other of taken) {
      nearest = Math.min(nearest, kitDistance(kit, other));

      // Already no better than the best so far.
      if (nearest <= most) {
        return;
      }
    }

    // With nothing taken they're all as far away as can be, and the first is kept.
    if (nearest > most) {
      best = kit;
      most = nearest;
    }
  });

  return best;
};

/** The colours `seat` would wear beside those `taken`: its own, an alternative, reversed, or a made-up fill. */
export const kitFor = (seat: KitSeat, taken: Colours[]): Colours => {
  const own = [
      seat.home,
      ...(seat.away ?? []),
      [seat.home[1], seat.home[0]] as Colours,
    ],
    chosen = own.find((kit) => clear(kit, taken));

  if (chosen) {
    return chosen;
  }

  // Its own edge if it can, else white or black, so that a fill too dark or too light for its own can still be had.
  const edged = (fills: string[]): Colours[] =>
      [...new Set([seat.home[1], '#FFFFFF', '#000000'])]
        .flatMap((edge) => fills.map((fill): Colours => [fill, edge]))
        .filter(([fill, edge]) => contrast(fill, edge) >= EDGE_CONTRAST),
    made = edged(
      [...madeUp].sort(
        (a, b) => deltaE(seat.home[0], a) - deltaE(seat.home[0], b)
      )
    ).find((kit) => clear(kit, taken));

  // With too many playing for any to be clear (from about 16, as with a city state for each civilization), its own may
  //  be as near as can be to another's, so whichever is furthest from them all.
  return made ?? furthest(seat.home, [...own, ...edged(manyMore)], taken);
};

/**
 * Each seat's colours for this game, in the order given: the fixed seats keep their own, and they and `reserved` (the
 *  barbarians', who may not have joined yet) are counted first, then each other seat in turn takes its own if it's
 *  clear of every one taken, else as `kitFor` chooses.
 */
export const awayKits = (
  seats: KitSeat[],
  reserved: Colours[] = []
): Colours[] => {
  const kits: (Colours | null)[] = seats.map((seat) =>
      seat.fixed ? seat.home : null
    ),
    taken: Colours[] = [
      ...reserved,
      ...kits.filter((kit): kit is Colours => kit !== null),
    ];

  seats.forEach((seat, index) => {
    if (seat.fixed) {
      return;
    }

    const kit = kitFor(seat, taken);

    kits[index] = kit;
    taken.push(kit);
  });

  return kits as Colours[];
};
