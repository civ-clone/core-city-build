import { Build, IBuildCriterion } from '../Rules/Build';
import AvailableCityBuildItemsRegistry from '../AvailableCityBuildItemsRegistry';
import { BuildProgress } from '../Yields';
import Buildable from '../Buildable';
import BuildingComplete from '../Rules/BulidingComplete';
import CityBuild from '../CityBuild';
import Player from '@civ-clone/core-player/Player';
import BuildOverflow from '../Rules/BuildOverflow';
import ProductionChanged from '../Rules/ProductionChanged';
import Criterion from '@civ-clone/core-rule/Criterion';
import Effect from '@civ-clone/core-rule/Effect';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import { buildCost } from '../Rules/BuildCost';
import { expect } from 'chai';
import { setUpCity } from '@civ-clone/civ1-city/tests/lib/setUpCity';

describe('CityBuild', (): void => {
  class Unit extends Buildable {
    public static build() {
      return new Unit();
    }
  }

  describe('the production lock (civ-clone/web-renderer#1815)', (): void => {
    // Built once only, as a Wonder or an improvement is: building it takes it out of what the city can build.
    let onlyOnce: AvailableCityBuildItemsRegistry;

    class Once extends Buildable {
      public static build() {
        onlyOnce.unregister(Once);

        return new Once();
      }
    }

    class Next extends Buildable {
      public static build() {
        return new Next();
      }
    }

    const setUp = async () => {
      const availableBuildItemsRegistry = new AvailableCityBuildItemsRegistry(),
        ruleRegistry = new RuleRegistry(),
        cityBuild = new CityBuild(
          await setUpCity(),
          availableBuildItemsRegistry,
          ruleRegistry
        ),
        // What the city builds when the `BuildingComplete` rules run.
        building: (Buildable | null)[] = [];

      onlyOnce = availableBuildItemsRegistry;

      ruleRegistry.register(
        new Build(new Effect((): IBuildCriterion => new Criterion(() => true))),
        ...buildCost(Unit, 10),
        ...buildCost(Once, 20),
        ...buildCost(Next, 30),
        new BuildingComplete(
          new Effect((completed: CityBuild): void => {
            building.push(completed.building()?.item() ?? null);
          })
        )
      );

      availableBuildItemsRegistry.register(Unit, Once, Next);

      return { availableBuildItemsRegistry, building, cityBuild, ruleRegistry };
    };

    const complete = (cityBuild: CityBuild): void => {
      cityBuild.add(new BuildProgress(cityBuild.remaining()));
      cityBuild.check();
    };

    it('should be off to begin with, for a build saved before it existed, and be sent', async (): Promise<void> => {
      const { cityBuild } = await setUp();

      expect(cityBuild.locked()).false;
      expect(cityBuild.keys()).include('locked');

      delete (cityBuild as unknown as { _lockedFor?: unknown })._lockedFor;

      expect(cityBuild.locked()).false;

      const loaded = Object.assign(
        Object.create(CityBuild.prototype),
        cityBuild,
        {
          _keys: cityBuild.keys().filter((key) => key !== 'locked'),
        }
      ) as CityBuild;

      loaded.onHydrated();

      expect(loaded.keys()).include('locked');
    });

    it('should start the same again once finished, before the rules, and stay locked', async (): Promise<void> => {
      const { building, cityBuild } = await setUp();

      cityBuild.build(Unit);
      cityBuild.setLocked(true);

      complete(cityBuild);
      complete(cityBuild);

      expect(building).eql([Unit, Unit]);
      expect(cityBuild.building()!.item()).equal(Unit);
      expect(cityBuild.locked()).true;
    });

    it('should start it at its own price, keeping the overflow, without asking the ProductionChanged rules', async (): Promise<void> => {
      const { cityBuild, ruleRegistry } = await setUp(),
        changed: unknown[] = [];

      ruleRegistry.register(
        new BuildOverflow(
          new Effect(
            (
              cityBuild: CityBuild,
              item: unknown,
              progress: number,
              cost: number
            ): number => progress - cost
          )
        ),
        new ProductionChanged(
          new Effect((...args: unknown[]): void => {
            changed.push(args);
          })
        )
      );

      cityBuild.build(Unit);
      cityBuild.setLocked(true);
      changed.length = 0;

      cityBuild.add(new BuildProgress(cityBuild.remaining() + 3));
      cityBuild.check();

      expect(cityBuild.building()!.item()).equal(Unit);
      expect(cityBuild.cost().value()).equal(10);
      expect(cityBuild.progress().value()).equal(3);
      expect(changed).eql([]);
    });

    it("should hold only while the city is the player's who locked it, however it changes hands", async (): Promise<void> => {
      const { building, cityBuild } = await setUp(),
        city = cityBuild.city();

      cityBuild.build(Unit);
      cityBuild.setLocked(true);

      // As a civil war hands a city over: no `Captured` rules, and nothing cleared.
      city.transfer(new Player());

      expect(cityBuild.locked()).false;

      complete(cityBuild);

      expect(building).eql([null]);
      expect(cityBuild.building()).null;
    });

    it('should leave an unlocked city building nothing, for its player or the rules to choose', async (): Promise<void> => {
      const { building, cityBuild } = await setUp();

      cityBuild.build(Unit);
      complete(cityBuild);

      expect(building).eql([null]);
      expect(cityBuild.building()).null;
    });

    it('should clear the lock once it finishes what it can build only once, leaving the city to its player', async (): Promise<void> => {
      const { building, cityBuild } = await setUp();

      cityBuild.build(Once);
      cityBuild.setLocked(true);
      complete(cityBuild);

      expect(building).eql([null]);
      expect(cityBuild.building()).null;
      expect(cityBuild.locked()).false;
    });

    it('should go on to its queue first, and keep the lock for what it starts', async (): Promise<void> => {
      const { building, cityBuild } = await setUp();

      cityBuild.build(Unit);
      cityBuild.enqueue(Next);
      cityBuild.setLocked(true);

      complete(cityBuild);

      expect(building).eql([Next]);
      expect(cityBuild.locked()).true;

      complete(cityBuild);

      expect(building).eql([Next, Next]);
    });

    it('should clear when the item can no longer be built, or the city changes hands, and not when the player stops it', async (): Promise<void> => {
      const { availableBuildItemsRegistry, cityBuild } = await setUp();

      cityBuild.build(Unit);
      cityBuild.setLocked(true);
      cityBuild.cancel();

      expect(cityBuild.locked()).true;

      cityBuild.build(Unit);
      availableBuildItemsRegistry.unregister(Unit);
      cityBuild.revalidate();

      expect(cityBuild.locked()).false;

      cityBuild.build(Next);
      cityBuild.setLocked(true);
      cityBuild.cancel('captured');

      expect(cityBuild.locked()).false;

      cityBuild.setLocked(true);
      cityBuild.setCleared('captured');

      expect(cityBuild.locked()).false;
    });

    it('should not mix with Auto: setting either clears the other', async (): Promise<void> => {
      const { cityBuild } = await setUp();

      cityBuild.setAuto(true);
      cityBuild.setLocked(true);

      expect([cityBuild.auto(), cityBuild.locked()]).eql([false, true]);

      cityBuild.setAuto(true);

      expect([cityBuild.auto(), cityBuild.locked()]).eql([true, false]);

      cityBuild.setLocked(false);

      expect(cityBuild.auto()).true;
    });
  });
});
