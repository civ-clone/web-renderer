import {
  PopupMenu,
  PopupMenuAction,
} from '@civ-clone/ui-component-popup-menu/PopupMenu';
import { Tile, Unit as UnitData } from '@civ-clone/ui-protocol/types';
import Transport from '@civ-clone/ui-client/Transport';
import { off, on } from '@dom111/element';
import unitMenuActions, {
  UnitMenuAction,
} from '@civ-clone/ui-client/lib/unitMenuActions';
import { t } from 'i18next';

// The orders, as the new interface's menu has them too (#808).
const buildActions = (orders: UnitMenuAction[]): PopupMenuAction[] =>
  orders.map(({ label, run }) => ({
    label,
    action: run,
  }));

// TODO: This won't work as a private property of UnitActionMenu... Why?
let bodyListener: (event: PointerEvent) => void = () => {};

// The menus closed: one stays in the page a moment while it fades, so being in the page doesn't say it's open. Not a
//  private field, as `remove` can run inside `PopupMenu`'s constructor, before the fields are.
const closed = new WeakSet<UnitActionMenu>();

export class UnitActionMenu extends PopupMenu {
  constructor(
    launcher: any,
    centerX: number,
    centerY: number,
    unit: UnitData,
    tile: Tile,
    transport: Transport
  ) {
    const orders = unitMenuActions(tile, unit, transport).actions;

    super(launcher, centerX, centerY, buildActions(orders), {
      align: 'center',
    });

    this.addClass('unit-actions');

    // What's worked out after it opens, such as Go to's turns (#2290), in the row's label while the menu's still up.
    //  The rows are the orders', in order, then Close.
    orders.forEach(({ label, detail }, index) =>
      detail?.().then((text) => {
        const button =
          this.element().querySelectorAll<HTMLButtonElement>(':scope > button')[
            index
          ];

        if (text && button && !closed.has(this)) {
          button.textContent = t('UnitMenu.with-detail', {
            label,
            detail: text,
          });
          // Wider now, maybe past the window's edge.
          this.place();
        }
      })
    );
  }

  override build() {
    bodyListener = (event: PointerEvent) => {
      const target = document.elementFromPoint(event.clientX, event.clientY);

      if (!target?.matches('.popup-menu button')) {
        return;
      }

      event.preventDefault();

      target.dispatchEvent(new PointerEvent('pointerup'));
    };

    on(document.body, 'pointerup', bodyListener);

    super.build();
  }

  override remove() {
    closed.add(this);
    super.remove();

    off(document.body, 'pointerup', bodyListener);
  }
}

export default UnitActionMenu;
