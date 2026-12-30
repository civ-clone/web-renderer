import multiplayerAsked from '@civ-clone/ui-client/lib/multiplayer';

/**
 * Whether the address is a link to somebody's game, as far as can be told without the connecting code: a `room` in
 * its fragment, which nothing else on the page uses.
 */
export const hasGameLink = (hash: string): boolean =>
  new URLSearchParams(hash.replace(/^#/, '')).has('room');

/**
 * The address in what a player typed or pasted, as a browser's address bar has it, where the start may have been left
 * off (a server may have a port, which isn't one), or null where it isn't a page's.
 */
export const readAddress = (typed: string): URL | null => {
  const said = typed.trim();

  try {
    const address = new URL(
      /^[a-z][a-z\d+.-]*:\/\//i.test(said)
        ? said
        : `${
            /^(localhost|127\.0\.0\.1)\b/i.test(said) ? 'http' : 'https'
          }://${said}`
    );

    return ['https:', 'http:'].includes(address.protocol) ? address : null;
  } catch {
    return null;
  }
};

/**
 * The link to somebody's game in what a player typed or pasted, whole, or null where it isn't one: a page's address,
 * with a room in it. A link names the page its game is played in, which for one on a server (#165) is the server's own.
 */
export const readGameLink = (typed: string): string | null => {
  const address = readAddress(typed);

  if (address === null || !hasGameLink(address.hash)) {
    return null;
  }

  // Its page only joins where its address asks for such games, which a link that was cut short may no longer.
  if (!multiplayerAsked(address.search)) {
    address.searchParams.set('multiplayer', '1');
  }

  return address.href;
};

/**
 * Goes to a link's page, which joins its game as it loads. One that differs from the page that is open only after the
 * `#` would load nothing by itself.
 */
export const openGameLink = (
  link: string,
  location: Pick<Location, 'href' | 'assign' | 'reload'> = globalThis.location
): void => {
  const samePage = location.href.split('#')[0] === link.split('#')[0];

  location.assign(link);

  if (samePage) {
    location.reload();
  }
};

export default hasGameLink;
