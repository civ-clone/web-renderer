import { CouncilAdviser } from '@civ-clone/ui-protocol/council';

// The advisers' portraits (#2122): our own, drawn simply in the theme's colours. Each is a bust in `currentColor`, with
//  its lighter and darker parts as shares of it, told apart by what they wear.
const shoulders =
    '<path d="M8 64c0-13 10-19 24-19s24 6 24 19z" opacity=".55"/>',
  face =
    '<path d="M27 40h10v8c0 3-10 3-10 0z" opacity=".35"/><ellipse cx="32" cy="29" rx="10" ry="12" opacity=".35"/>';

const portraits: { [adviser in CouncilAdviser]: string } = {
  // A crested helmet, and a breastplate's collar.
  war: `${shoulders}${face}<path d="M20 30c0-12 5-18 12-18s12 6 12 18l-3 6v-9H23v9z"/><path d="M29 12C29 4 42 3 48 12c2 4 2 8 1 12-3-8-10-12-20-12z" opacity=".8"/><path d="M20 49l12 7 12-7" fill="none" stroke="currentColor" stroke-width="3"/>`,
  // A hood, and a clasp at the throat.
  people: `<path d="M8 64c0-13 8-17 10-20-1-20 3-32 14-32s15 12 14 32c2 3 10 7 10 20z" opacity=".55"/>${face}<path d="M18 44c-2-22 4-32 14-32s16 10 14 32l-4-2c2-16-2-24-10-24s-12 8-10 24z"/><circle cx="32" cy="51" r="3"/>`,
  // A merchant's soft cap, and a chain with a coin.
  trade: `${shoulders}${face}<path d="M17 21c-2-8 7-13 16-13s17 4 16 10c0 4-4 5-8 5H22c-2 0-4 0-5-2z"/><path d="M21 22h22v4H21z" opacity=".8"/><path d="M21 48c3 6 7 8 11 8s8-2 11-8" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="32" cy="58" r="4"/>`,
  // Hair drawn up, and spectacles.
  science: `${shoulders}${face}<circle cx="32" cy="10" r="5"/><path d="M20 31c-2-12 4-18 12-18s14 6 12 18c-2-6-4-9-8-10-5 2-12 2-16 10z"/><g fill="none" stroke="currentColor" stroke-width="2"><circle cx="27.500" cy="30" r="3.500"/><circle cx="36.500" cy="30" r="3.500"/><path d="M31 30h2"/></g>`,
  // A broad hat with a feather, and a ruff.
  diplomacy: `${shoulders}${face}<path d="M14 23c6-3 30-3 36 0-5 4-31 4-36 0z"/><path d="M22 21c0-9 4-12 10-12s10 3 10 12z" opacity=".8"/><path d="M40 18c2-9 8-13 15-13-1 8-6 13-15 13z" opacity=".6"/><path d="M21 46c3 5 19 5 22 0" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="3 1.500"/>`,
};

/** `adviser`'s portrait. Decorative: their name is beside it. */
export const councilPortrait = (adviser: CouncilAdviser): string =>
  `<svg class="portrait" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">${portraits[adviser]}</svg>`;

export default councilPortrait;
