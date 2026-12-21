import Request from '@civ-clone/core-data-client/Request';

/**
 * Has the worker load the set a new game is played with (#668), and the add-ons ticked on it (#1817), which travel
 *  with it as `{ id, addOns }`, none ticked as `[]`. A set alone is asked for by its id, as it always was, and has its
 *  default add-ons (#2298).
 */
export class ChoosePluginSet extends Request<
  [string | { id: string; addOns: string[] }],
  string
> {
  constructor(id: string, addOns?: string[]) {
    super('choosePluginSet', addOns === undefined ? id : { id, addOns });
  }
}

export default ChoosePluginSet;
