import { CivilopediaEntryInForce } from '../civilopedia';
import Request from '@civ-clone/core-data-client/Request';

// The entry with save key `key` as it stands for the local player (#1310): the effects that apply to them now, and what it
//  leads to without what only other civilizations build (#2613). `null` when no one is playing.
export class CivilopediaInForce extends Request<
  [string],
  CivilopediaEntryInForce | null
> {
  constructor(key: string) {
    super('getCivilopediaInForce', key);
  }
}

export default CivilopediaInForce;
