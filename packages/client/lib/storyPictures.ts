import { storyPicture } from './stories';

// Stories' pictures, fetched before they're told (#2475): each is a file of its own, and a window opened before its
//  picture has come has a hole at the head of it. Kept for as long as the page is open, as that is what has the browser
//  show one at once.
const kept = new Map<string, HTMLImageElement>();

/**
 * Fetches the pictures for stories about `topics`, those that have one and haven't been fetched. `soon` is for what may
 *  be told any moment; the rest wait behind whatever else the page is fetching. One that can't be had is left for the
 *  story to ask for again.
 */
export const fetchStoryPictures = (
  topics: string[],
  { soon = false }: { soon?: boolean } = {}
): void =>
  topics.forEach((topic) => {
    const src = storyPicture(topic)?.src;

    if (src === undefined || kept.has(src)) {
      return;
    }

    const image = document.createElement('img');

    kept.set(src, image);
    image.addEventListener('error', () => kept.delete(src));
    image.setAttribute('fetchpriority', soon ? 'high' : 'low');
    image.src = src;
  });

export default fetchStoryPictures;
