import { AvailableCityBuildItemsRegistry } from './AvailableCityBuildItemsRegistry';
import {
  DataObject,
  IDataObject,
} from '@civ-clone/core-data-object/DataObject';
import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import BuildItem from './BuildItem';
import { BuildProgress } from './Yields';
import { IBuildable as Buildable } from './Buildable';
import City from '@civ-clone/core-city/City';
import Yield from '@civ-clone/core-yield/Yield';
/** An item a city can't build, and the ids of the rules that refused it (`null` for a rule with no id). */
export interface IUnavailableBuildItem {
  item: Buildable;
  refusedBy: (string | null)[];
}
/**
 * Why a city is building nothing (civ-clone/web-renderer#716): it finished `item` (`completed`), stopped building it
 *  (`cancelled`), or could no longer build it (`unavailable`); or the city is new (`created`) or has changed hands
 *  (`captured`). A ruleset may give its own reasons.
 */
export type CityBuildClearedReason =
  | 'cancelled'
  | 'captured'
  | 'completed'
  | 'created'
  | 'unavailable'
  | string;
export interface ICityBuildCleared {
  reason: CityBuildClearedReason;
  item: Buildable | null;
}
export interface ICityBuild extends IDataObject {
  add(production: Yield): void;
  auto(): boolean;
  available(): BuildItem[];
  build(ItemToBuild: Buildable): void;
  building(): BuildItem | null;
  cancel(reason?: CityBuildClearedReason): void;
  canEnqueue(Item: Buildable): boolean;
  check(): void;
  choose(ItemToBuild: Buildable): void;
  cleared(): ICityBuildCleared | null;
  clearQueue(): void;
  cost(): BuildProgress;
  dequeue(index: number): void;
  enqueue(Item: Buildable, at?: number): void;
  getAvailable(Item: Buildable): BuildItem;
  held(): (string | null)[];
  heldFor(Item: Buildable): (string | null)[];
  locked(): boolean;
  progress(): BuildProgress;
  progressAfter(Item: Buildable): number;
  queue(): BuildItem[];
  queued(): Buildable[];
  queueDropped(): Buildable[];
  remaining(): number;
  reprice(): void;
  requeue(from: number, to: number): void;
  revalidate(): void;
  setAuto(auto: boolean): void;
  setCleared(reason: CityBuildClearedReason, item?: Buildable | null): void;
  setLocked(locked: boolean): void;
  unavailable(): IUnavailableBuildItem[];
}
/**
 * What a build had before its first change of item this turn (see `CityBuild#build`), and the progress the last
 * `ProductionChanged` answer left it with: a progress that no longer matches was set by something else, and the
 * baseline no longer applies.
 */
export interface ICityBuildChangedFrom {
  item: Buildable | null;
  progress: number;
  left: number;
}
export declare class CityBuild extends DataObject implements ICityBuild {
  static readonly transient: string[];
  private _auto;
  private _changedFrom?;
  private _availableCityBuildItemsRegistry;
  private _building;
  private _city;
  private _cleared;
  private _cost;
  private _lockedFor;
  private _progress;
  private _queue;
  private _queueDropped;
  private _ruleRegistry;
  constructor(
    city: City,
    availableCityBuildItemsRegistry?: AvailableCityBuildItemsRegistry,
    ruleRegistry?: RuleRegistry
  );
  /** Adds `production` to the progress, settling the turn's changes of item (see `ProductionChanged`). */
  add(production: Yield): void;
  auto(): boolean;
  available(): BuildItem[];
  /**
   * Every item `available()` leaves out, with the ids of the rules that refused it, for saying why a city can't build
   * something (civ-clone/web-renderer#37): a ruleset's requirement entries share their rules' ids, so an id names what
   * is missing. It asks the same rules `available()` does; `available()` itself doesn't use it, as it can stop at the
   * first refusal. Unlike `available()`, it runs every applicable rule for an item, so a rule must not rely on an earlier
   * one having refused first.
   */
  unavailable(): IUnavailableBuildItem[];
  /**
   * Starts building `ItemToBuild`. Chosen by the player while it's first in the queue, it's that queued item: it leaves
   *  the queue rather than being built twice.
   */
  choose(ItemToBuild: Buildable): void;
  build(ItemToBuild: Buildable): void;
  building(): BuildItem | null;
  /**
   * Stops building the current item, if any, and processes the `BuildingCancelled` rules, with the item and `reason`.
   *  Progress is kept. `reason` is what `cleared()` gives, set before the rules run, so a rule that chooses another
   *  build clears it again.
   */
  cancel(reason?: CityBuildClearedReason): void;
  /**
   * Completes the item being built once its progress has reached the cost and no `Hold` rule holds it (`held()` is
   *  empty), and gives what was built. Otherwise gives `null`, and changes nothing: a held item stays chosen, and its
   *  progress goes on adding up.
   *
   * Each time it doesn't complete an item that is paid for because `Hold` rules hold it, it processes the
   *  `BuildingHeld` rules, with the item and the ids `held()` gives (civ-clone/web-renderer#970): in play, once a turn
   *  for as long as the build waits. Nothing is kept to know whether it has been said before; that is for whoever
   *  listens.
   *
   * A completed item's progress starts the next one at what the `BuildOverflow` rules keep: 0 with none. Either way,
   *  the turn's changes of item are settled: the next is asked of the `ProductionChanged` rules from the build as it is
   *  then.
   */
  check(): IDataObject | null;
  city(): City;
  /** Why the city is building nothing, or `null` while it builds something, or when that isn't known (an older save). */
  cleared(): ICityBuildCleared | null;
  /** Empties the queue, and forgets the turn's changes of item (as when the city changes hands). */
  clearQueue(): void;
  cost(): BuildProgress;
  /** Removes the queued item at `index`. A negative one is the first; one past the end does nothing. */
  dequeue(index: number): void;
  /**
   * Whether `Item` can be lined up now (`enqueue`): the city can build it, and it isn't an item that goes in the build line once
   *  (`BuildOnce`) and is being built or queued already (civ-clone/web-renderer#949).
   */
  canEnqueue(Item: Buildable): boolean;
  /**
   * Lines `Item` up to build after the current item: at the end, or at `at`. Only what the city can build now, and an
   *  item that goes in the build line once (`BuildOnce`) only once (`canEnqueue`); one it can't build by the time it's reached is
   *  dropped then (`queueDropped`).
   */
  enqueue(Item: Buildable, at?: number): void;
  /**
   * A build loaded from a save has the keys it had when it was saved: one made before the queue existed would never
   *  send it (civ-clone/web-renderer#774). Adds those it's missing.
   */
  onHydrated(): void;
  getAvailable(Item: Buildable): BuildItem;
  /**
   * The ids of the enabled `Hold` rules whose criteria are met for what the city is building (`null` for a rule with
   *  no id), whatever its progress (civ-clone/web-renderer#959): a ruleset's own reasons, which a client can word, as
   *  `unavailable()`'s `refusedBy`. `check()` doesn't complete the item while any are given. A client combines it with
   *  `remaining()`: ids with something still to pay mean the item will wait once it is paid for, and ids with nothing
   *  left to pay mean it is waiting now. Empty while the city builds nothing, or nothing holds the item. Worked out
   *  when asked, so it follows the city as it changes, and its value is never saved: a save holds only the key's name,
   *  among the build's keys, which `onHydrated` adds back to a build saved without it. It is `heldFor` the item being
   *  built.
   */
  held(): (string | null)[];
  /**
   * The ids of the enabled `Hold` rules that would hold this city's build of `Item` (`null` for a rule with no id),
   *  whether the city is building it, something else or nothing (civ-clone/web-renderer#970): for a build menu to say,
   *  beside an item, that it would wait once paid for. Not sent with the build: a client asks it for the items it shows.
   *
   * The answer is for the city as it is now. Beside a queued item it means "would wait if the city reached it as it is
   *  now", which can be wrong either way: a size-2 city with Settlers twice in its queue will hold the second, though
   *  the answer is none, and a size-1 city that will have grown by then is told Settlers would wait, though they won't.
   *
   * `Item` is the class an item is built from, as `building().item()` and `queued()` give it: something a city can
   *  build, with a static `build`. Anything else (a `BuildItem`, an instance, `null`, `undefined`, a function or class
   *  with no `build`) is a `TypeError`, rather than an answer about something else. Whether this city may build it is
   *  not asked: that is `available()`.
   */
  heldFor(Item: Buildable): (string | null)[];
  /** Whether the city's production is locked (`setLocked`), for the player whose city it is. */
  locked(): boolean;
  progress(): BuildProgress;
  /**
   * The progress the build would have after changing to `Item` now, as `build` would leave it: for saying what a change
   *  would lose before it's made (civ-clone/web-renderer#1068). The `ProductionChanged` rules are asked as `build` asks
   *  them, from where the turn started, so an item the turn started with gives back what a change away from it took.
   *  Changes nothing, and doesn't check that the city can build `Item`.
   */
  progressAfter(Item: Buildable): number;
  private previousItem;
  /** The queued items, priced for the city as it is now, for a client to show their cost and turns. */
  queue(): BuildItem[];
  /** What the city builds after the current item, in order (civ-clone/web-renderer#774). */
  queued(): Buildable[];
  /**
   * What the last move to the next queued item dropped, as the city could no longer build it. Empty again once
   * something is chosen for the city for its own sake: by its player, or by anything else that calls `build`.
   */
  queueDropped(): Buildable[];
  remaining(): number;
  /**
   * Prices what the city is building again, for the city as it is now. A `BuildCostModifier` may depend on who owns
   *  the city, so a city that changes hands re-prices its build (civ-clone/web-renderer#500). The turn's changes of
   *  item are forgotten: a new owner's next change is asked from the build as it is then.
   */
  reprice(): void;
  /** Moves the queued item at `from` to `to`, both clamped to the queue. A `from` past the end does nothing. */
  requeue(from: number, to: number): void;
  revalidate(): void;
  /** Whether the city is on Auto: setting it clears the lock (civ-clone/web-renderer#1815). */
  setAuto(auto: boolean): void;
  /**
   * Locks the city's production (civ-clone/web-renderer#1815): once it finishes an item it can build again (a unit),
   *  it starts the same again without asking (`check`). Locking takes the city off Auto. The lock is cleared when the
   *  item can no longer be built, by the time it's finished or before (`unavailable`), and once the city is no longer
   *  the player's who locked it.
   */
  setLocked(locked: boolean): void;
  /** Records why the city is building nothing, for a reason the build itself doesn't know, such as a new city. */
  setCleared(reason: CityBuildClearedReason, item?: Buildable | null): void;
  /**
   * Starts the first queued item the city can still build, dropping any before it that it can't (`queueDropped`).
   *  Leaves the city building nothing when none is left.
   */
  protected advanceQueue(): void;
  /**
   * The progress kept once `item` is completed with `progress` against `cost`: the first `BuildOverflow` rule's answer,
   *  or 0.
   */
  protected overflow(item: Buildable, progress: number, cost: number): number;
  /**
   * Asks the `ProductionChanged` rules what progress to keep, now the build has changed from `previous` to `to`. Asked
   *  from what the build had before its first change this turn (`_changedFrom`), which is kept while the progress
   *  differs from it, so a second change, or a change back, is asked from where the turn started. The baseline is
   *  dropped once anything else has set the progress (a capture, a sabotage), and when the build is cancelled or
   *  cleared. A rule that answers nothing keeps the progress, but a change back to the item the turn started with
   *  restores what it had then. Nothing is asked, kept or changed with no rule, or when the build is given the item it
   *  was already building.
   */
  protected productionChanged(previous: Buildable | null, to: Buildable): void;
  private changedFrom;
  private askProductionChanged;
  private forgetChange;
  private settle;
  /**
   * What the queue does when the build is cleared for `reason`: a city that has changed hands drops its previous
   *  owner's queue. Otherwise it's kept: a city that can no longer build its item (a rival finished the Wonder) is left
   *  for its player to choose, and told why, as without a queue, and the queue goes on after whatever they choose. A
   *  city on Auto isn't asked, so it goes on to its queue, before Auto chooses for it.
   */
  protected queueAfterClearing(reason: CityBuildClearedReason): void;
}
export default CityBuild;
