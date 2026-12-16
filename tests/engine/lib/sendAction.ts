// Sends an action as the UI does, and waits for the client to say it has been handled, which it does once the patch with
//  what the action changed has gone (`TurnHandover`), even for one refused or one that threw. The `action` channel
//  answers nothing, and an action can take longer than any fixed wait: one of 50ms missed the patch about 1 run in 20
//  (#2102, #2105).
//
// A suite's transport passes what it's sent on the `actionHandled` channel to `actionHandled`.

type Action = { name: string; id?: string; unitAction?: string };

const OVERDUE = 30_000;

let waiting: { action: Action; resolve: () => void } | null = null;

const told = ({ name, id, unitAction }: Action): string =>
  [name, unitAction, id].filter((part) => part !== undefined).join(' ');

export const sendAction = (
  handler: (action: any) => unknown,
  action: Action & { [key: string]: unknown }
): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    if (waiting !== null) {
      reject(
        new Error(
          `${told(action)} was sent before ${told(
            waiting.action
          )} had been handled`
        )
      );

      return;
    }

    const overdue = setTimeout(() => {
      waiting = null;
      reject(new Error(`the client never said it had handled ${told(action)}`));
    }, OVERDUE);

    waiting = {
      action,
      resolve: () => {
        waiting = null;
        clearTimeout(overdue);
        resolve();
      },
    };

    handler(action);
  });

export const actionHandled = (handled: Action): void => {
  if (
    waiting !== null &&
    waiting.action.name === handled.name &&
    waiting.action.id === handled.id &&
    waiting.action.unitAction === handled.unitAction
  ) {
    waiting.resolve();
  }
};
