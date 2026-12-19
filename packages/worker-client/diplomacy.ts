import {
  Alliance,
  Ceasefire,
  Peace,
  ShamPeace,
  Vendetta,
  War,
} from '@civ-clone/library-diplomacy/Declarations';
import {
  AskAlly,
  CancelAlliance,
  CancelTreaty,
  DemandTribute,
  DemandWithdrawal,
  ExchangeKnowledge,
  Gift,
  JoinWar,
  JoinWarWithGift,
  OfferCeasefire,
  OfferPeace,
  OfferPeaceWithGift,
  ProposeAlliance,
  SellAdvance,
  ShareMaps,
} from '@civ-clone/library-diplomacy/Proposals';
import AdvanceStolen from '@civ-clone/base-unit-action-steal-technology/AdvanceStolen';
import { Contact } from '@civ-clone/library-diplomacy/Interactions';
import Embassy from '@civ-clone/base-unit-action-establish-embassy/Embassy';
import { Gold } from '@civ-clone/library-city/Yields';
import LastContactRecord from '@civ-clone/base-diplomacy/Records/LastContactRecord';
import Offer from '@civ-clone/base-diplomacy/Offer';
import OpenedTalks from '@civ-clone/base-diplomacy/OpenedTalks';
import PatienceRecord from '@civ-clone/base-diplomacy/Records/PatienceRecord';
import { Game } from '@civ-clone/core-game/Game';
import { SaveableClass } from '@civ-clone/core-data-object/ClassRegistry';
import Sighting from '@civ-clone/base-diplomacy-interaction-contact/Sighting';
import TemporaryEmbassy from '@civ-clone/base-diplomacy/TemporaryEmbassy';
import { workerRules } from './workerRules';

/**
 * Register the diplomacy classes a save can name that `registerClasses` does
 * not (#80).
 *
 * A save names them from first contact onwards, and none was registered, so
 * every save made after two players met failed to load. `core-save-game`
 * registers the `core-diplomacy` ones; these live in `library-diplomacy`,
 * which it cannot depend on.
 */
export const registerDiplomacyClasses = (game: Game): void =>
  game.classes.register(
    ...([
      // A Diplomat's theft, so a city is robbed only once (#58).
      AdvanceStolen,
      // The treaties beyond peace, a ceasefire and an alliance (Civ2, #1007).
      Alliance,
      // And what a person may propose in talks they open, and the computer player's own proposals there.
      AskAlly,
      CancelAlliance,
      Ceasefire,
      // A call to cancel a treaty with a third player (#427).
      CancelTreaty,
      Contact,
      DemandTribute,
      DemandWithdrawal,
      // A Diplomat's embassy (#58).
      Embassy,
      ExchangeKnowledge,
      Gift,
      // What a gift of gold, a tribute or a price carries.
      Gold,
      JoinWar,
      // A leader's call to war with the gold it pays (#1788).
      JoinWarWithGift,
      // When a pair last met, and how much patience one has left with the other (base-diplomacy).
      LastContactRecord,
      // A deal one person has offered another (#1835).
      Offer,
      OfferCeasefire,
      OfferPeace,
      // A peace offer sweetened with an advance or gold (#427).
      OfferPeaceWithGift,
      // Talks an add-on let a person open (#2133).
      OpenedTalks,
      PatienceRecord,
      Peace,
      ProposeAlliance,
      SellAdvance,
      // A computer player keeping a peace it means to drop, and a grudge (#427).
      ShamPeace,
      ShareMaps,
      // A civilization one has learned of without meeting, by seeing a city of theirs (Civ1, #955).
      Sighting,
      // An embassy a Wonder gives its owner while it owns it (Civ2, #2050).
      TemporaryEmbassy,
      Vendetta,
      War,
    ] as unknown as SaveableClass[]),
    // And the rule set's own (#865): Civ1's is what a computer player took in an exchange of knowledge (#453).
    ...workerRules().saveableClasses
  );
