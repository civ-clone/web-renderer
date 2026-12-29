// The engine events the client tells the player about (#449): each table's handlers registered as engine listeners,
//  and a notice sent for each one a handler makes.
//
// The client registers these after its own listeners, so for an event that changes the game as well (a city captured,
//  a nuclear detonation, a trade route, a build complete, an advance discovered, an improvement obsolete, a goody hut),
//  the patches are queued before the notice is sent, as they were when one listener did both. Notices go out at once
//  and patches at the next flush, and none of these listeners flushes, so what is sent, and when, is as it was.

import Engine from '@civ-clone/core-engine/Engine';
import { NotificationContext, NotificationTable } from './NotificationContext';
import { Disposer } from '../ClientContext';
import Notifier from '../Notifier';
import { barbarianNotifications } from './barbarians';
import cityNotifications from './city';
import diplomatNotifications from './diplomat';
import playerNotifications from './player';
import unitNotifications from './unit';
import { withPlace } from './place';
import { currentWorkerRules } from '../../workerRules';
import { contributedNotifications } from '../../contributions';

export const notificationTables: NotificationTable[] = [
  cityNotifications,
  unitNotifications,
  diplomatNotifications,
  playerNotifications,
  barbarianNotifications,
];

// The order the client registered these listeners in when they were part of it, kept. Only the order of one event's
//  listeners makes a difference, and each event has one here, but this keeps it plain that nothing has moved.
export const registrationOrder: string[] = [
  'city:captured',
  'city:transferred',
  'unit:nuclear-detonation',
  'city:polluted',
  'city:sdi-protected',
  'unit:lost-at-sea',
  // M2b's (#1007), after the ones they sit beside: `unit:defeated` before `city:shrink`, which reads what it recorded.
  'unit:nuclear-stopped',
  'unit:out-of-fuel',
  'unit:airlift-shot-down',
  'unit:promoted',
  'unit:defeated',
  'city:shrink',
  'unit:unsupported',
  'city:unsupported-improvement',
  'unit:trade-route-established',
  'player:advance-stolen',
  // #972
  'city:no-technology-found',
  'city:sabotaged',
  'city:incited',
  'unit:bribed',
  'city:building-complete',
  // #787
  'city:building-cancelled',
  'city:building-held',
  // #2422
  'city:building-replaced',
  'player:research-complete',
  // #1076
  'player:age-reached',
  'wonder:obsolete',
  'city-improvement:obsolete',
  'goody-hut:action-performed',
  'game:retirement-warning',
  'player:defeated',
  'city:civil-disorder',
  'city:order-restored',
  'player:government:collapsed',
  'city:leader-celebration',
  'city:leader-celebration-ended',
  // M2c's (#1007).
  'city:grow',
  'city:partisans',
  'city:nuclear-meltdown',
  'wonder:apollo-revealed',
  // #2440
  'wonder:almost-built',
  'unit:upgraded',
  'player:respawned',
  'player:spaceship:part-built',
  'player:spaceship:lost',
  'player:spaceship:landed',
  'player:declaration-expired',
  // #2283
  'player:sneak-attacked',
  // #1840
  'player:government:changed',
  'barbarians:landed',
  'barbarians:uprising',
  'barbarians:ransom',
  // #150
  'city:disaster',
];

export const registerNotifications = (
  engine: Pick<Engine, 'on' | 'off'>,
  ctx: NotificationContext & { notifier: Pick<Notifier, 'notify'> }
): Disposer => {
  const replaced = currentWorkerRules()?.replacesNotices ?? [],
    handlers = notificationTables
      .flat()
      // Those the rule set tells of in its own way (M2d).
      .filter(([event]) => !replaced.includes(event)),
    // The rule set's own (M2d), after every rule set's, in its own order, then the plugins' (#1819).
    plugins = contributedNotifications(),
    // A plugin's (#1819) fail alone: the whole of telling one, sending it included, as `contributedNotifications`
    //  says.
    fromPlugins = new Set(plugins.map(([, handler]) => handler)),
    ruleSetHandlers = [
      ...(currentWorkerRules()?.notifications ?? []),
      ...plugins,
    ];

  handlers.forEach(([event]) => {
    if (!registrationOrder.includes(event)) {
      throw new TypeError(`No registration order for '${event}'.`);
    }
  });

  const listeners = [
    ...registrationOrder,
    ...new Set(
      ruleSetHandlers
        .map(([event]) => event)
        .filter((event) => !registrationOrder.includes(event))
    ),
  ].flatMap((event) =>
    [...handlers, ...ruleSetHandlers]
      .filter(([handlerEvent]) => handlerEvent === event)
      .map(([, handler]): [string, (...args: any[]) => void] => {
        const tell = (...args: any[]): void => {
            const notification = handler(ctx, ...args);

            if (notification === null) {
              return;
            }

            (Array.isArray(notification)
              ? notification
              : [notification]
            ).forEach((notification) =>
              // Where it happened, for its "Show on map" (#2283).
              ctx.notifier.notify(withPlace(ctx, notification))
            );
          },
          listener = fromPlugins.has(handler)
            ? (...args: any[]): void => {
                try {
                  tell(...args);
                } catch (error) {
                  console.error(`A plugin couldn't tell of '${event}':`, error);
                }
              }
            : tell;

        engine.on(event, listener);

        return [event, listener];
      })
  );

  return () =>
    listeners.forEach(([event, listener]) => engine.off(event, listener));
};

export default registerNotifications;
