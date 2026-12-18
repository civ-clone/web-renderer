import { Rect } from '../../lib/viewport';

/**
 * The ring (`unitMarkerMode`): an element over the map's canvas round each square the unit is drawn on (more than one where the world
 *  wraps into view twice), placed from the canvas's pixels to the page's. Its pulse is the stylesheet's, so the map is
 *  never drawn again for it. Placed after the canvas in `#map`, so whatever floats over the map later in the page
 *  (the sidebar, the orbs) is drawn over it.
 */
export class UnitMarker {
  #canvas: HTMLCanvasElement;
  #element: HTMLElement;
  // What was placed last, so the same squares don't touch the page again.
  #placed: string = '[]';

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    this.#element = canvas.ownerDocument.createElement('div');
    this.#element.className = 'ui-unit-markers';
    this.#element.setAttribute('aria-hidden', 'true');
    this.#element.hidden = true;

    canvas.after(this.#element);
  }

  element(): HTMLElement {
    return this.#element;
  }

  /** Rings `squares` (in the canvas's pixels), or none when `shown` is false. Whether the rings moved. */
  place(squares: Rect[], shown: boolean): boolean {
    // None shown, and none to take away: nothing to measure (the blink's every render).
    if (!shown && this.#placed === '[]') {
      return false;
    }

    const canvas = this.#canvas,
      // The canvas is drawn at its box's size, but may be stretched to it: its pixels to the page's.
      scaleX =
        canvas.width > 0
          ? (canvas.clientWidth || canvas.width) / canvas.width
          : 1,
      scaleY =
        canvas.height > 0
          ? (canvas.clientHeight || canvas.height) / canvas.height
          : 1,
      boxes = shown
        ? squares.map(({ x, y, width, height }) => ({
            left: (canvas.offsetLeft || 0) + x * scaleX,
            top: (canvas.offsetTop || 0) + y * scaleY,
            width: width * scaleX,
            height: height * scaleY,
          }))
        : [],
      placed = JSON.stringify(boxes);

    if (placed === this.#placed) {
      return false;
    }

    this.#placed = placed;
    this.#element.hidden = boxes.length === 0;

    const rings = Array.from(this.#element.children) as HTMLElement[];

    // One ring a square: the ones there moved, the rest made or taken away. A ring kept keeps its pulse's phase.
    boxes.forEach(({ left, top, width, height }, index) => {
      const ring =
        rings[index] ??
        this.#element.appendChild(canvas.ownerDocument.createElement('div'));

      ring.className = 'ui-unit-marker';
      ring.style.left = `${left}px`;
      ring.style.top = `${top}px`;
      ring.style.width = `${width}px`;
      ring.style.height = `${height}px`;
    });

    rings.slice(boxes.length).forEach((ring) => ring.remove());

    return true;
  }

  dispose(): void {
    this.#element.remove();
  }
}

export default UnitMarker;
