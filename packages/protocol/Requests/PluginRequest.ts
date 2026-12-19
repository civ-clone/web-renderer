import Request from '@civ-clone/core-data-client/Request';

// What a plugin's page part asks its worker part (#2133), by the name the worker part answers it under
//  (`Contribution.requests`), with what it's asked: plain data both ways.
export class PluginRequest<Answer> extends Request<
  [{ name: string; data: unknown }],
  Answer
> {
  constructor(name: string, data: unknown = null) {
    super('pluginRequest', { name, data });
  }
}

export default PluginRequest;
