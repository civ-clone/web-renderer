import { CouncilReport } from '../council';
import Request from '@civ-clone/core-data-client/Request';

export class Council extends Request<[null], CouncilReport> {
  constructor() {
    super('council', null);
  }
}

export default Council;
