// What the page's own code and the connecting code, which is fetched only when asked for (`network.ts`), know of each
//  other (#162). Types alone, so that nothing of the connecting code is in the page's script.

/** How a connection stands: `unsteady` when nothing has been heard for a while, and it may yet come back. */
export type PipeState = 'connected' | 'unsteady' | 'closed';

/** A connection to one other page: whole messages, in order. */
export type NetworkPipe = {
  /** Who is at the other end, the same each time that page connects in one visit. */
  id: string;
  send(message: unknown): void;
  /** How much has been sent that the far end hasn't taken yet, in bytes. */
  buffered(): number;
  onMessage(handler: (message: unknown) => void): void;
  onClose(handler: () => void): void;
  onState(handler: (state: PipeState) => void): void;
  close(): void;
};

export type HostedGame = {
  /** What another player opens to join. */
  link: string;
  close(): void;
};

export type JoinProgress = 'finding' | 'connecting' | 'connected';

export type Network = {
  /** Whether `address` is a link to somebody's game. */
  isLink(address: string): boolean;
  /** Opens a room that others join with its link. `page` is this page's address, which the link is made from. */
  host(options: {
    page: string;
    onGuest: (pipe: NetworkPipe) => void;
    /** Whether anybody new can find the room just now. */
    onReachable?: (reachable: boolean) => void;
  }): Promise<HostedGame>;
  /** Connects to the host of the game `link` is for. Rejects when the host can't be found or reached. */
  join(
    link: string,
    options?: {
      onProgress?: (progress: JoinProgress) => void;
      /** The page's version of the game, which a server's (#165) has to be. */
      version?: string;
    }
  ): Promise<NetworkPipe>;
};

/** Where `network.ts` puts itself once fetched. */
export const NETWORK_GLOBAL = '__civCloneNetwork';
