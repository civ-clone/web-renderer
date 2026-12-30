// What the pages have sent is heard before a person's turn starts. Computer players take their turns one straight after
//  the other, and nothing sent to the worker is heard until they have: what a person asked of a city meanwhile (see
//  `TurnHandover`) would come only once their turn had started, and the city had finished what it was building.

import Client from '@civ-clone/core-client/Client';

// Twice, as a timer that is due may go before a message that has already come: by the second, it has been heard.
const everythingSent = async (): Promise<void> => {
  for (let index = 0; index < 2; index++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

/** Has `client` end each turn only once what has been sent is heard, where `personNext` says a person's may be next. */
export const hearFirst = <C extends Client>(
  client: C,
  personNext: () => boolean
): C => {
  const takeTurn = client.takeTurn.bind(client);

  client.takeTurn = async (): Promise<any> => {
    try {
      return await takeTurn();
    } finally {
      if (personNext()) {
        await everythingSent();
      }
    }
  };

  return client;
};

export default hearFirst;
