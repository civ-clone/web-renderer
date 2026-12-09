import AbstractTransport from '@civ-clone/core-data-client/AbstractTransport';
import {
  RequestId,
  TransportDisposer,
  TransportReceiveHandler,
  TransportSendArgs,
} from '@civ-clone/core-data-client/Transport';
import DataObject from '@civ-clone/core-data-object/DataObject';
import { RemoteMessage } from '@civ-clone/ui-protocol/lib/remote';

type Listener = { handler: (data: any, meta: any) => void; once: boolean };

/**
 * The worker's end of a transport to a player whose page is somewhere else (#162): what it sends is handed to `out`,
 * which sends it on, and what comes back is handed to `deliver`. To the client that plays the seat it is a transport
 * like the page's.
 *
 * Whoever is at the far end is not trusted with anything but their own seat. Only what the seat's client listens for
 * is heard, and a request for anything else is refused, not left to wait.
 */
export class RemoteSeatTransport extends AbstractTransport<TransportDataMap> {
  #listeners: Map<PropertyKey, Set<Listener>> = new Map();
  #out: (message: RemoteMessage) => void;

  constructor(out: (message: RemoteMessage) => void) {
    // What it asks is asked of a person, who may take any time over it.
    super({ silenceTimeout: null });

    this.#out = out;
  }

  #listen(
    channel: PropertyKey,
    handler: (data: any, meta: any) => void,
    once: boolean
  ): TransportDisposer {
    const listener = { handler, once },
      listeners = this.#listeners.get(channel) ?? new Set();

    listeners.add(listener);
    this.#listeners.set(channel, listeners);

    return (): void => {
      listeners.delete(listener);
    };
  }

  receive<Channel extends keyof TransportDataMap>(
    channel: Channel,
    handler: TransportReceiveHandler<TransportDataMap[Channel]>
  ): TransportDisposer {
    return this.#listen(channel, handler, false);
  }

  receiveOnce<Channel extends keyof TransportDataMap>(
    channel: Channel,
    handler: TransportReceiveHandler<TransportDataMap[Channel]>
  ): TransportDisposer {
    return this.#listen(channel, handler, true);
  }

  /** A message from the far end. One that isn't a message is dropped. */
  deliver(message: unknown): void {
    if (
      typeof message !== 'object' ||
      message === null ||
      typeof (message as RemoteMessage).channel !== 'string'
    ) {
      return;
    }

    const { channel, data, id } = message as RemoteMessage,
      listeners = [...(this.#listeners.get(channel) ?? [])];

    if (id !== undefined && typeof id !== 'number') {
      return;
    }

    this.heard();

    // Asked for something this seat's client doesn't answer: said so, as the far end would otherwise wait for good.
    if (listeners.length === 0) {
      if (id !== undefined) {
        this.send('requestFailed', {
          channel,
          message: 'Only the host of this game can be asked that.',
          id,
        });
      }

      return;
    }

    listeners.forEach((listener) => {
      if (listener.once) {
        this.#listeners.get(channel)?.delete(listener);
      }

      // What a page somewhere else sends is anything at all: one message a handler can't take is that seat's loss,
      //  and never the worker's.
      try {
        listener.handler(data, { id });
      } catch (error) {
        console.warn(error);

        if (id !== undefined) {
          this.send('requestFailed', {
            channel,
            message: 'That could not be answered.',
            id,
          });
        }
      }
    });
  }

  protected post<Channel extends keyof TransportDataMap>(
    channel: Channel,
    data: TransportSendArgs<TransportDataMap[Channel]>,
    id?: RequestId
  ): void {
    this.#out({
      channel: channel as string,
      // As the page's own transport sends it: what a client sends has been through its own filter by now.
      data:
        (data as unknown) instanceof DataObject
          ? (data as unknown as DataObject).toPlainObject()
          : data,
      ...(id === undefined ? {} : { id }),
    });
  }
}

export default RemoteSeatTransport;
