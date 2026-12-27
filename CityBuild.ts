import {
  AvailableCityBuildItemsRegistry,
  instance as availableCityBuildItemsRegistryInstance,
} from './AvailableCityBuildItemsRegistry';
import {
  DataObject,
  IDataObject,
} from '@civ-clone/core-data-object/DataObject';
import {
  RuleRegistry,
  instance as ruleRegistryInstance,
} from '@civ-clone/core-rule/RuleRegistry';
import Build from './Rules/Build';
import BuildItem from './BuildItem';
import BuildOverflow from './Rules/BuildOverflow';
import { BuildProgress } from './Yields';
import { IBuildable as Buildable } from './Buildable';
import BuildingCancelled from './Rules/BulidingCancelled';
import BuildingComplete from './Rules/BulidingComplete';
import BuildingHeld from './Rules/BuildingHeld';
import City from '@civ-clone/core-city/City';
import Hold from './Rules/Hold';
import Player from '@civ-clone/core-player/Player';
import { IConstructor } from '@civ-clone/core-registry/Registry';
import ProductionChanged from './Rules/ProductionChanged';
import Yield from '@civ-clone/core-yield/Yield';
import { buildOnce } from './lib/buildOnce';
import { orderedBuildItems } from './Rules/BuildItemOrder';
import { buildRulesFor } from './lib/buildRulesFor';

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

// What a build sends a client: a constructor adds them, and `onHydrated` adds any a save from before one was added
//  doesn't have.
const cityBuildKeys: (keyof CityBuild)[] = [
  'auto',
  'available',
  'building',
  'city',
  'cleared',
  'cost',
  'held',
  'locked',
  'progress',
  'queue',
  'queueDropped',
  'remaining',
];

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

// The builds being settled (see `CityBuild#settle`). Kept here, not on the build, so it is no part of a save.
const settling = new WeakSet<object>();

export class CityBuild extends DataObject implements ICityBuild {
  static readonly transient = [
    '_availableCityBuildItemsRegistry',
    '_ruleRegistry',
  ];
  // Whether the city chooses what it builds next by itself (civ-clone/web-renderer#194). Nothing here acts on it: the
  //  ruleset's `BuildingComplete` and `BuildingCancelled` rules do, with `lib/autoBuild`.
  private _auto: boolean = false;
  // What the build had before its first change of item since its progress last went in or it was last checked, for
  //  `ProductionChanged` rules. Declared, never initialised: it exists only while a ruleset's rule has made a change
  //  this turn, so a build with none has no such field to save (see `productionChanged`).
  private declare _changedFrom?: ICityBuildChangedFrom;
  private _availableCityBuildItemsRegistry: AvailableCityBuildItemsRegistry;
  private _building: BuildItem | null = null;
  private _city: City;
  private _cleared: ICityBuildCleared | null = null;
  private _cost: BuildProgress = new BuildProgress(Infinity);
  // The player for whom the city builds what it finished again, without asking, while it can
  //  (civ-clone/web-renderer#1815): `check` acts on it. Their standing order for the city, so it holds only while the
  //  city is theirs, however it changes hands (captured, given up in a civil war, traded), and Auto and the lock don't
  //  mix: setting one clears the other.
  private _lockedFor: Player | null = null;
  private _progress: BuildProgress = new BuildProgress();
  // What the city builds after the current item, in order (civ-clone/web-renderer#774), and what the last move to the
  //  next of them dropped, as it could no longer be built.
  private _queue: Buildable[] = [];
  private _queueDropped: Buildable[] = [];
  private _ruleRegistry: RuleRegistry;

  constructor(
    city: City,
    availableCityBuildItemsRegistry: AvailableCityBuildItemsRegistry = availableCityBuildItemsRegistryInstance,
    ruleRegistry: RuleRegistry = ruleRegistryInstance
  ) {
    super();

    this._availableCityBuildItemsRegistry = availableCityBuildItemsRegistry;
    this._city = city;
    this._ruleRegistry = ruleRegistry;

    this.addKey(...cityBuildKeys);
  }

  /** Adds `production` to the progress, settling the turn's changes of item (see `ProductionChanged`). */
  add(production: Yield): void {
    this.forgetChange();

    this._progress.add(production);
  }

  auto(): boolean {
    // A build restored from a save made before Auto existed has no `_auto` at all.
    return this._auto === true;
  }

  available(): BuildItem[] {
    const buildRules = this._ruleRegistry.get(Build);

    // Each item is only checked against the rules that could apply to it (`buildRulesFor`), not all ~100 of them.
    //  Rules that declare no item are still checked against everything.
    // TODO: this still feels awkward... It's either this, or every rule has to be 'either it isn't this thing we're
    //  checking or it is and it meets the condition' or it's this. It'd be nice to be able to just filter the list in a
    //  more straightforward way...
    return (
      orderedBuildItems(
        this._availableCityBuildItemsRegistry,
        this._ruleRegistry
      ).filter((BuildItem: Buildable): boolean =>
        buildRulesFor(buildRules, BuildItem)
          .filter((rule: Build): boolean =>
            rule.validate(this.city(), BuildItem)
          )
          .every((rule: Build): boolean =>
            rule.process(this.city(), BuildItem).validate()
          )
      ) as Buildable[]
    ).map(
      (available) => new BuildItem(available, this.city(), this._ruleRegistry)
    );
  }

  /**
   * Every item `available()` leaves out, with the ids of the rules that refused it, for saying why a city can't build
   * something (civ-clone/web-renderer#37): a ruleset's requirement entries share their rules' ids, so an id names what
   * is missing. It asks the same rules `available()` does; `available()` itself doesn't use it, as it can stop at the
   * first refusal. Unlike `available()`, it runs every applicable rule for an item, so a rule must not rely on an earlier
   * one having refused first.
   */
  unavailable(): IUnavailableBuildItem[] {
    const buildRules = this._ruleRegistry.get(Build);

    return orderedBuildItems(
      this._availableCityBuildItemsRegistry,
      this._ruleRegistry
    )
      .map(
        (BuildItem: Buildable): IUnavailableBuildItem => ({
          item: BuildItem,
          refusedBy: buildRulesFor(buildRules, BuildItem)
            .filter((rule: Build): boolean =>
              rule.validate(this.city(), BuildItem)
            )
            .filter(
              (rule: Build): boolean =>
                !rule.process(this.city(), BuildItem).validate()
            )
            .map((rule: Build): string | null => rule.id()),
        })
      )
      .filter(
        ({ refusedBy }: IUnavailableBuildItem): boolean => refusedBy.length > 0
      );
  }

  /**
   * Starts building `ItemToBuild`. Chosen by the player while it's first in the queue, it's that queued item: it leaves
   *  the queue rather than being built twice.
   */
  choose(ItemToBuild: Buildable): void {
    this.build(ItemToBuild);

    if (this.queued()[0] === ItemToBuild) {
      this.dequeue(0);
    }
  }

  build(ItemToBuild: Buildable): void {
    const buildItem = this.getAvailable(ItemToBuild);

    if (!buildItem) {
      throw new TypeError(
        `Cannot build ${ItemToBuild.name}, it's not available.`
      );
    }

    const previous = this.previousItem();

    this._building = buildItem;
    this._cleared = null;

    // An item that goes in the build line once leaves the queue as it's started, rather than being in both (civ-clone/web-renderer#949).
    if (buildOnce(ItemToBuild, this._ruleRegistry)) {
      this._queue = this.queued().filter(
        (Item: Buildable): boolean => Item !== ItemToBuild
      );
    }

    this._cost.set(this._building.cost().value());

    // A choice made for its own sake, not as part of moving on from the last item: what that move dropped has been
    //  said, and is said no more (civ-clone/web-renderer#875).
    if (!settling.has(this)) {
      this._queueDropped = [];

      this.productionChanged(previous, ItemToBuild);
    }
  }

  building(): BuildItem | null {
    return this._building;
  }

  /**
   * Stops building the current item, if any, and processes the `BuildingCancelled` rules, with the item and `reason`.
   *  Progress is kept. `reason` is what `cleared()` gives, set before the rules run, so a rule that chooses another
   *  build clears it again.
   */
  cancel(reason: CityBuildClearedReason = 'cancelled'): void {
    this.forgetChange();

    if (this._building === null) {
      return;
    }

    const item = this._building.item();

    this._cleared = {
      reason,
      item,
    };
    this._building = null;
    this._cost.set(Infinity);

    this.settle((): void => {
      this.queueAfterClearing(reason);

      // The item and the reason as well as the build: a city on Auto has already gone on to its queue here, which
      //  forgets `cleared()` (civ-clone/web-renderer#978).
      this._ruleRegistry.process(BuildingCancelled, this, item, reason);
    });
  }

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
  check(): IDataObject | null {
    this.forgetChange();

    if (!(this._progress.value() >= this._cost.value()) || !this._building) {
      return null;
    }

    const held = this.held();

    if (held.length > 0) {
      this._ruleRegistry.process(
        BuildingHeld,
        this,
        this._building.item(),
        held
      );

      return null;
    }

    const item = this._building.item(),
      progress = this._progress.value(),
      cost = this._cost.value(),
      built = item.build(this._city, this._ruleRegistry);

    this._progress.set(this.overflow(item, progress, cost));
    this._cleared = {
      reason: 'completed',
      item: this._building.item(),
    };
    this._building = null;
    this._cost.set(Infinity);

    this.settle((): void => {
      // Before the rules, so a ruleset's own choice of what's next (Auto, a standing order) finds the city building
      //  the next queued item and leaves it be: those apply once the queue is empty.
      this.advanceQueue();

      // A locked city with nothing queued starts the same item again, where it still can (civ-clone/web-renderer#1815):
      //  before the rules too, so they find it building, as a ruleset's own repeat would leave it. One it can't (a
      //  Wonder, an improvement now built), or a city that has changed hands since, clears the lock, and the city is
      //  left to its player as usual. Through `build` while settling, so the cost is the item's and the
      //  `ProductionChanged` rules aren't asked, as for the queue's next item.
      if (this._building === null && this._lockedFor) {
        if (this.locked() && this.getAvailable(item)) {
          this.build(item);
        } else {
          this._lockedFor = null;
        }
      }

      this._ruleRegistry.process(BuildingComplete, this, built);
    });

    return built;
  }

  city(): City {
    return this._city;
  }

  /** Why the city is building nothing, or `null` while it builds something, or when that isn't known (an older save). */
  cleared(): ICityBuildCleared | null {
    if (this._building !== null) {
      return null;
    }

    // A build restored from a save made before this existed has no `_cleared` at all.
    return this._cleared ?? null;
  }

  /** Empties the queue, and forgets the turn's changes of item (as when the city changes hands). */
  clearQueue(): void {
    this.forgetChange();

    this._queue = [];
  }

  cost(): BuildProgress {
    return this._cost;
  }

  /** Removes the queued item at `index`. A negative one is the first; one past the end does nothing. */
  dequeue(index: number): void {
    const queued = [...this.queued()];

    queued.splice(Math.max(0, index), 1);

    this._queue = queued;
  }

  /**
   * Whether `Item` can be lined up now (`enqueue`): the city can build it, and it isn't an item that goes in the build line once
   *  (`BuildOnce`) and is being built or queued already (civ-clone/web-renderer#949).
   */
  canEnqueue(Item: Buildable): boolean {
    if (!this.getAvailable(Item)) {
      return false;
    }

    return (
      !buildOnce(Item, this._ruleRegistry) ||
      (this._building?.item() !== Item && !this.queued().includes(Item))
    );
  }

  /**
   * Lines `Item` up to build after the current item: at the end, or at `at`. Only what the city can build now, and an
   *  item that goes in the build line once (`BuildOnce`) only once (`canEnqueue`); one it can't build by the time it's reached is
   *  dropped then (`queueDropped`).
   */
  enqueue(Item: Buildable, at: number = this.queued().length): void {
    if (!this.getAvailable(Item)) {
      throw new TypeError(`Cannot queue ${Item.name}, it's not available.`);
    }

    if (!this.canEnqueue(Item)) {
      throw new TypeError(
        `Cannot queue ${Item.name}, it's already being built or queued.`
      );
    }

    const queued = [...this.queued()];

    queued.splice(Math.max(0, Math.min(at, queued.length)), 0, Item);

    this._queue = queued;
  }

  /**
   * A build loaded from a save has the keys it had when it was saved: one made before the queue existed would never
   *  send it (civ-clone/web-renderer#774). Adds those it's missing.
   */
  onHydrated(): void {
    const keys = this.keys();

    this.addKey(...cityBuildKeys.filter((key) => !keys.includes(key)));
  }

  getAvailable(Item: Buildable): BuildItem {
    return this.available().filter(
      (available: BuildItem): boolean => available.item() === Item
    )[0];
  }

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
  held(): (string | null)[] {
    if (this._building === null) {
      return [];
    }

    return this.heldFor(this._building.item());
  }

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
  heldFor(Item: Buildable): (string | null)[] {
    if (typeof Item !== 'function' || typeof Item.build !== 'function') {
      throw new TypeError(
        `Cannot say what would hold ${String(
          Item
        )}, it's not something a city builds.`
      );
    }

    return this._ruleRegistry
      .get(Hold)
      .filter((rule: Hold): boolean => rule.validate(this, Item))
      .map((rule: Hold): string | null => rule.id());
  }

  /** Whether the city's production is locked (`setLocked`), for the player whose city it is. */
  locked(): boolean {
    // A build restored from a save made before the lock existed has no `_lockedFor` at all.
    return (
      this._lockedFor !== null &&
      this._lockedFor !== undefined &&
      this._lockedFor === this._city.player()
    );
  }

  progress(): BuildProgress {
    return this._progress;
  }

  /**
   * The progress the build would have after changing to `Item` now, as `build` would leave it: for saying what a change
   *  would lose before it's made (civ-clone/web-renderer#1068). The `ProductionChanged` rules are asked as `build` asks
   *  them, from where the turn started, so an item the turn started with gives back what a change away from it took.
   *  Changes nothing, and doesn't check that the city can build `Item`.
   */
  progressAfter(Item: Buildable): number {
    return (
      this.askProductionChanged(this.previousItem(), Item)?.progress ??
      this._progress.value()
    );
  }

  // What a change of item is a change from: the item being built, or the one last cleared.
  private previousItem(): Buildable | null {
    return this._building?.item() ?? this._cleared?.item ?? null;
  }

  /** The queued items, priced for the city as it is now, for a client to show their cost and turns. */
  queue(): BuildItem[] {
    return this.queued().map(
      (item: Buildable): BuildItem =>
        new BuildItem(item, this.city(), this._ruleRegistry)
    );
  }

  /** What the city builds after the current item, in order (civ-clone/web-renderer#774). */
  queued(): Buildable[] {
    // A build restored from a save made before the queue existed has no `_queue` at all.
    return this._queue ?? [];
  }

  /**
   * What the last move to the next queued item dropped, as the city could no longer build it. Empty again once
   * something is chosen for the city for its own sake: by its player, or by anything else that calls `build`.
   */
  queueDropped(): Buildable[] {
    return this._queueDropped ?? [];
  }

  remaining(): number {
    return this._cost.value() - this._progress.value();
  }

  /**
   * Prices what the city is building again, for the city as it is now. A `BuildCostModifier` may depend on who owns
   *  the city, so a city that changes hands re-prices its build (civ-clone/web-renderer#500). The turn's changes of
   *  item are forgotten: a new owner's next change is asked from the build as it is then.
   */
  reprice(): void {
    this.forgetChange();

    if (this._building === null) {
      return;
    }

    this._building = new BuildItem(
      this._building.item(),
      this.city(),
      this._ruleRegistry
    );

    this._cost.set(this._building.cost().value());
  }

  /** Moves the queued item at `from` to `to`, both clamped to the queue. A `from` past the end does nothing. */
  requeue(from: number, to: number): void {
    const queued = [...this.queued()],
      [moved] = queued.splice(Math.max(0, from), 1);

    if (moved === undefined) {
      return;
    }

    queued.splice(Math.max(0, Math.min(to, queued.length)), 0, moved);

    this._queue = queued;
  }

  revalidate(): void {
    if (this._building && !this.getAvailable(this._building.item())) {
      this.cancel('unavailable');
    }
  }

  /** Whether the city is on Auto: setting it clears the lock (civ-clone/web-renderer#1815). */
  setAuto(auto: boolean): void {
    this._auto = auto;

    if (auto) {
      this._lockedFor = null;
    }
  }

  /**
   * Locks the city's production (civ-clone/web-renderer#1815): once it finishes an item it can build again (a unit),
   *  it starts the same again without asking (`check`). Locking takes the city off Auto. The lock is cleared when the
   *  item can no longer be built, by the time it's finished or before (`unavailable`), and once the city is no longer
   *  the player's who locked it.
   */
  setLocked(locked: boolean): void {
    this._lockedFor = locked ? this._city.player() : null;

    if (locked) {
      this._auto = false;
    }
  }

  /** Records why the city is building nothing, for a reason the build itself doesn't know, such as a new city. */
  setCleared(
    reason: CityBuildClearedReason,
    item: Buildable | null = null
  ): void {
    this.forgetChange();

    this._cleared = {
      reason,
      item,
    };

    this.queueAfterClearing(reason);
  }

  /**
   * Starts the first queued item the city can still build, dropping any before it that it can't (`queueDropped`).
   *  Leaves the city building nothing when none is left.
   */
  protected advanceQueue(): void {
    const queued = [...this.queued()],
      dropped: Buildable[] = [];

    while (queued.length > 0) {
      const next = queued.shift()!;

      if (this.getAvailable(next)) {
        // Before `build`, which takes any other copy of an item that goes in the build line once out of it (civ-clone/web-renderer#949).
        this._queue = queued;
        this.build(next);

        break;
      }

      dropped.push(next);
    }

    if (this._building === null) {
      this._queue = queued;
    }
    // After `build`, which forgets the last move's when it is called for its own sake.
    this._queueDropped = dropped;
  }

  /**
   * The progress kept once `item` is completed with `progress` against `cost`: the first `BuildOverflow` rule's answer,
   *  or 0.
   */
  protected overflow(item: Buildable, progress: number, cost: number): number {
    if (this._ruleRegistry.get(BuildOverflow).length === 0) {
      return 0;
    }

    const [kept] = this._ruleRegistry.process(
      BuildOverflow,
      this,
      item,
      progress,
      cost
    );

    return kept ?? 0;
  }

  /**
   * Asks the `ProductionChanged` rules what progress to keep, now the build has changed from `previous` to `to`. Asked
   *  from what the build had before its first change this turn (`_changedFrom`), which is kept while the progress
   *  differs from it, so a second change, or a change back, is asked from where the turn started. The baseline is
   *  dropped once anything else has set the progress (a capture, a sabotage), and when the build is cancelled or
   *  cleared. A rule that answers nothing keeps the progress, but a change back to the item the turn started with
   *  restores what it had then. Nothing is asked, kept or changed with no rule, or when the build is given the item it
   *  was already building.
   */
  protected productionChanged(previous: Buildable | null, to: Buildable): void {
    if (this.changedFrom() === null) {
      this.forgetChange();
    }

    const change = this.askProductionChanged(previous, to);

    if (change === null) {
      return;
    }

    const { from, progress } = change;

    if (progress !== this._progress.value()) {
      this._progress.set(progress);
    }

    if (progress === from.progress) {
      this.forgetChange();

      return;
    }

    this._changedFrom = { ...from, left: progress };
  }

  // What the build had before its first change this turn, or `null` for none, or once anything else has set the progress.
  private changedFrom(): ICityBuildChangedFrom | null {
    return this._changedFrom !== undefined &&
      this._changedFrom.left === this._progress.value()
      ? this._changedFrom
      : null;
  }

  // What the `ProductionChanged` rules answer to a change from `previous` to `to`: where it's asked from, and the
  //  progress it leaves. `null` when they aren't asked (see `productionChanged`). Changes nothing.
  private askProductionChanged(
    previous: Buildable | null,
    to: Buildable
  ): { from: ICityBuildChangedFrom; progress: number } | null {
    const changedFrom = this.changedFrom();

    if (
      (previous === to && changedFrom === null) ||
      this._ruleRegistry.get(ProductionChanged).length === 0
    ) {
      return null;
    }

    const current = this._progress.value(),
      from: ICityBuildChangedFrom = changedFrom ?? {
        item: previous,
        progress: current,
        left: current,
      },
      [answer] = this._ruleRegistry.process(
        ProductionChanged,
        this,
        from.item,
        to,
        from.progress
      );

    return {
      from,
      progress: answer ?? (to === from.item ? from.progress : current),
    };
  }

  // The turn's changes are settled: the next change is asked from the build as it is then.
  private forgetChange(): void {
    if (this._changedFrom !== undefined) {
      delete this._changedFrom;
    }
  }

  // Runs what follows from the current item being finished or cleared: what is chosen while it runs (the next queued
  //  item, Auto's choice, a rule's) is part of that, and leaves `queueDropped` for whoever reports it.
  private settle(what: () => void): void {
    const already = settling.has(this);

    settling.add(this);

    try {
      what();
    } finally {
      if (!already) {
        settling.delete(this);
      }
    }
  }

  /**
   * What the queue does when the build is cleared for `reason`: a city that has changed hands drops its previous
   *  owner's queue. Otherwise it's kept: a city that can no longer build its item (a rival finished the Wonder) is left
   *  for its player to choose, and told why, as without a queue, and the queue goes on after whatever they choose. A
   *  city on Auto isn't asked, so it goes on to its queue, before Auto chooses for it.
   */
  protected queueAfterClearing(reason: CityBuildClearedReason): void {
    // A lock is its player's standing order, and holds only while the item can be built (civ-clone/web-renderer#1815).
    if (reason === 'captured' || reason === 'unavailable') {
      this._lockedFor = null;
    }

    if (reason === 'captured') {
      this.clearQueue();
      this._queueDropped = [];

      return;
    }

    if (reason === 'unavailable' && this.auto()) {
      this.advanceQueue();
    }
  }
}

export default CityBuild;
