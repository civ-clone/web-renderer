import { Interactions, Negotiation } from '@civ-clone/ui-protocol/types';
import { choiceModel, isTalks } from '@civ-clone/ui-client/lib/choiceModel';
import DebugFlags from '@civ-clone/ui-client/debug/DebugFlags';
import { PendingMeeting } from '@civ-clone/ui-hud/components/turnControls';
import Transport from '@civ-clone/ui-client/Transport';
import { openChoice } from '@civ-clone/ui-hud/components/choiceList';
import { rememberDifficulty } from '@civ-clone/ui-client/lib/difficulty';
import talks from '@civ-clone/ui-hud/components/talks';
import talksChoices, {
  TalksChoice,
  TalksChoiceContext,
} from '@civ-clone/ui-client/lib/talksChoices';
import { closesWithGame } from '@civ-clone/ui-platform/lib/opened';
import { playerName } from '@civ-clone/ui-client/lib/interactionLabels';

export interface ChoiceHandlerDeps {
  // Forgets the keys `PendingMove` kept while a move was being answered.
  clearKeys: () => void;
  // Talks waiting on the player's answer in the meeting window, for the Next Turn button (#702), and null once it's
  //  given.
  meeting?: (meeting: PendingMeeting | null) => void;
  // The same object `DebugPanel` writes: `uiStressRunner` and `stressUiWindowsEnabled` are read on every list, not
  //  copied when this starts listening.
  debugFlags: DebugFlags;
  // The talks' music (#126): told of each step shown and of the reply to it. Structural, as the `audio` package's
  //  `EventSounds` is made with the page's music, which this doesn't import.
  sounds?: {
    negotiationStep(negotiation: Negotiation): void;
    talksContinued(): void;
    negotiationReplied(reply: Interactions | null): void;
  };
}

// Every list the engine asks the player to choose from (`chooseFromList`): what it says
//  and offers is `choiceModel`'s (#2183). A step of the talks is shown as the interface shows it (`talks`), anything else
//  as a list (`openChoice`). The answer goes back on the same channel. Returns the disposer for
//  `Renderer`'s `transportDisposers`.
export const ChoiceHandler = {
  listen(
    transport: Transport,
    { clearKeys, debugFlags, meeting, sounds }: ChoiceHandlerDeps
  ): () => void {
    // The talks waiting on an answer, oldest first: more than one can wait at once, so the Next Turn button is given
    //  the latest still waiting, and null only once every one is answered.
    const meetings: PendingMeeting[] = [],
      publish = (): void => meeting?.(meetings[meetings.length - 1] ?? null);

    // The game has been left: what closes now was closed with it, and brings nothing back.
    let left = false;

    const dispose = transport.receive(
      'chooseFromList',
      ({ choices, key, data }) => {
        // These talks' entry in `meetings`, once their window is open.
        let pending: PendingMeeting | null = null;

        // Off the Next Turn button: answered, or their window gone some other way.
        const answered = (): void => {
          if (pending === null) {
            return;
          }

          meetings.splice(meetings.indexOf(pending), 1);
          pending = null;
          publish();
        };

        // The worker waits for this before it answers the action that asked
        // (talks a move started, say), so the window can close before the
        // move's answer arrives: the keys kept while it was answered were
        // typed without knowing it would be there. The move stays drawn
        // ahead until its answer (#326).
        clearKeys();

        if (
          debugFlags.uiStressRunner &&
          !debugFlags.stressUiWindowsEnabled &&
          choices.length > 0 &&
          debugFlags.uiStressRunner.isAutomatingChoice(choices[0]!.id)
        ) {
          transport.send('chooseFromList', choices[0]!.id);

          return;
        }

        const model = choiceModel({ choices, data, key });

        // A step of the talks is heard as it's shown, and the reply as it's sent (#126).
        // The choices the talks make along the way (the advance to take in an exchange) are part of them too.
        if (model.kind === 'talks' && model.negotiation) {
          sounds?.negotiationStep(model.negotiation);
        } else if (isTalks(key)) {
          sounds?.talksContinued();
        }

        const reply = (choiceId: string): void => {
          if (model.kind === 'talks') {
            // Answered: off the Next Turn button until the talks' next step, if there is one.
            answered();

            sounds?.negotiationReplied(
              (choices.find(({ id }) => id === choiceId)?.value as
                | Interactions
                | undefined) ?? null
            );
          } else if (isTalks(key)) {
            sounds?.negotiationReplied(null);
          }

          transport.send('chooseFromList', choiceId);
        };

        // A step of the talks, as the interface shows them (#860): its meeting window waits on an answer for the Next
        //  Turn button (#702).
        if (model.kind === 'talks') {
          const { negotiation, title, us } = model,
            stressRunner = debugFlags.uiStressRunner ?? null,
            waiting = (leader: string, show: () => void): void => {
              answered();
              pending = { leader, show };
              meetings.push(pending);
              publish();
            },
            // The choices a plugin has a window for (#2133), each with what it's given.
            withWindow = stressRunner
              ? []
              : choices.flatMap((choice) => {
                  const entry = talksChoices.get(
                    (choice.value as Interactions)._
                  );

                  return entry === undefined ? [] : [{ choice, entry }];
                }),
            contextOf = (
              choice: (typeof choices)[number],
              answer: (choiceId: string) => void
            ): TalksChoiceContext => ({
              choice,
              choices,
              negotiation,
              us,
              transport,
              answer,
            }),
            // Opens a choice's own window, and shows the step again if it's closed without an answer. `false` where it
            //  couldn't be opened, which is logged.
            openWindow = (
              choice: (typeof choices)[number],
              entry: TalksChoice
            ): boolean => {
              let done = false,
                opened: ReturnType<TalksChoice['open']> | null = null;

              try {
                opened = closesWithGame(
                  entry.open(
                    contextOf(choice, (choiceId) => {
                      if (done || left) {
                        return;
                      }

                      // The worker would take an answer it never offered as any of them, or wait for another.
                      if (!choices.some(({ id }) => id === choiceId)) {
                        throw new RangeError(
                          `'${choiceId}' isn't an answer to this step of the talks.`
                        );
                      }

                      done = true;
                      reply(choiceId);
                      opened?.close();
                    })
                  )
                );
              } catch (error) {
                console.error(error);

                // Answered before it failed, there's no step left to show. Otherwise the step answers from here, not
                //  whatever it left behind.
                const answered = done;

                done = true;

                return answered;
              }

              // Answered as it opened.
              if (done) {
                opened.close();

                return true;
              }

              const them = negotiation?.players?.find(
                (player) => player.id !== us?.id
              );

              if (opened.show !== undefined && them !== undefined) {
                waiting(playerName(them), () => opened!.show!());
              }

              // A window may close itself and then answer, as the interfaces' own do: so wait to see whether it has.
              opened.on('close', () =>
                queueMicrotask(() => {
                  if (done || left) {
                    return;
                  }

                  done = true;
                  answered();
                  showStep();
                })
              );

              return true;
            },
            showStep = (): void => {
              const open = talks.current()({
                title,
                choices,
                negotiation,
                us,
                reply: (choiceId) => {
                  // Leaving the game closes the step, which may answer as it closes.
                  if (left) {
                    return;
                  }

                  const own = withWindow.find(
                    ({ choice }) => choice.id === choiceId
                  );

                  if (own === undefined) {
                    reply(choiceId);
                  } else if (!openWindow(own.choice, own.entry)) {
                    // Nothing was answered, and its window can't be had: the rest of the step still can.
                    withWindow.splice(withWindow.indexOf(own), 1);
                    showStep();
                  }
                },
                stressRunner,
                transport,
              });

              if (open !== null) {
                waiting(open.leader, open.show);

                const mine = pending;

                open.closed(() => {
                  if (pending === mine) {
                    answered();
                  }
                });
              }
            },
            first = withWindow.find(({ choice, entry }) => {
              try {
                return entry.opensFirst?.(contextOf(choice, () => {})) === true;
              } catch (error) {
                console.error(error);

                return false;
              }
            });

          if (first === undefined || !openWindow(first.choice, first.entry)) {
            showStep();
          }

          return;
        }

        const selectionWindow = openChoice(
          model.title,
          model.rows,
          (choice) => {
            const level = model.difficultyOf(choice);

            if (level !== null) {
              rememberDifficulty(level);
            }

            reply(model.answer(choice));
          },
          {
            intro: model.body,
            canClose: false,
            classes: [`choose-from-list`],
            // The stress runner takes the engine's first choice, as an automated seat does.
            // The engine offers at least one choice.
            chosen: debugFlags.uiStressRunner
              ? choices[0]!.id
              : model.preselected,
            // An advance offered (taken from a city, or in an exchange) is described as the Civilopedia describes it.
            entries: model.offersAdvances
              ? { transport, kinds: ['advance'], nameOf: model.advanceOf }
              : null,
          }
        );

        if (debugFlags.uiStressRunner && !selectionWindow.autoChosen()) {
          debugFlags.uiStressRunner.automateChoice(
            selectionWindow,
            choices[0]!.id,
            (choiceId) => reply(choiceId)
          );
        }
      }
    );

    return (): void => {
      left = true;
      dispose();
    };
  },
};

export default ChoiceHandler;
