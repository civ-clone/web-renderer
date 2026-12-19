import { escape, h } from '@civ-clone/ui-widgets/lib/html';
import { ShownSpaceship } from '@civ-clone/ui-client/lib/spaceship';
import Window from '@civ-clone/ui-component-window/Window';
import { s } from '@dom111/element';

const list = (rows: [label: string, valueHtml: string][]): HTMLElement =>
  s(
    `<dl>${rows
      .map(([label, value]) => `<dd>${escape(label)}</dd><dt>${value}</dt>`)
      .join('')}</dl>`
  );

/** The player's spaceship (#177) as a window, for the interface's `gameWindows` slot. */
export class SpaceshipWindow extends Window {
  constructor({ title, parts, facts, launch }: ShownSpaceship) {
    const button = s<HTMLButtonElement>(
      `<button class="btn-primary"${launch.offered ? '' : ' disabled'}>${escape(
        launch.label
      )}</button>`
    );

    super(
      escape(title),
      s(
        '<div></div>',
        list(
          parts.map(({ label, count, inactive }) => [
            label,
            `${escape(count)}${
              inactive === null
                ? ''
                : ` <span class="inactive">${escape(inactive)}</span>`
            }`,
          ])
        ),
        list(facts.map(({ label, value }) => [label, escape(value)])),
        s(
          '<footer></footer>',
          h(button, {
            keydown(event: KeyboardEvent) {
              if (['Enter', ' '].includes(event.key)) {
                launch.does();
              }
            },
            click() {
              launch.does();
            },
          })
        )
      )
    );

    this.addClass('spaceship');
  }
}

export default SpaceshipWindow;
