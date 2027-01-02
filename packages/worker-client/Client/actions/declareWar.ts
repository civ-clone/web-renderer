// War declared on another civilization from the Foreign Advisor, under rules where a person says so rather than only
//  attacking (`WorkerRules.declareWar`, Civilization IV's).

import { ActionContext } from './ActionContext';
import { currentWorkerRules } from '../../workerRules';
import { talksWith } from './talks';

/** Declares war on the civilization the page names, where the rules let the player. Never ends the turn. Nor while
 *  talks are open, which began at peace and would go on as if it still held. */
export const handleDeclareWar = (
  ctx: Pick<ActionContext, 'player' | 'players' | 'hasMet' | 'talks'>,
  { civilization }: { civilization?: unknown }
): Promise<boolean> => {
  const other = talksWith(ctx, civilization),
    rules = currentWorkerRules();

  if (
    other === null ||
    ctx.talks.underWay ||
    !rules?.mayDeclareWar?.(ctx.player(), other) ||
    !rules.declareWar?.(ctx.player(), other)
  ) {
    console.warn(`war on ${String(civilization)} can't be declared`);
  }

  return Promise.resolve(false);
};

export default handleDeclareWar;
