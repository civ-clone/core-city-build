import BuildItemOrder, { orderedBuildItems } from '../Rules/BuildItemOrder';
import { Build, IBuildCriterion } from '../Rules/Build';
import After from '@civ-clone/core-rule/Priorities/After';
import AvailableCityBuildItemsRegistry from '../AvailableCityBuildItemsRegistry';
import Buildable from '../Buildable';
import CityBuild from '../CityBuild';
import Criterion from '@civ-clone/core-rule/Criterion';
import Effect from '@civ-clone/core-rule/Effect';
import RuleRegistry from '@civ-clone/core-rule/RuleRegistry';
import { buildCost } from '../Rules/BuildCost';
import { expect } from 'chai';
import { setUpCity } from '@civ-clone/civ1-city/tests/lib/setUpCity';

class Item extends Buildable {
  public static build() {
    return new this();
  }
}
class Warriors extends Item {}
class Pyramids extends Item {}
class Colossus extends Item {}
class Leonardo extends Item {}
class Bach extends Item {}

const names = (items: unknown[]): string[] =>
  items.map((item) => (item as { name: string }).name);

const setUp = async (...rules: unknown[]) =>
  setUpWith([Warriors, Pyramids, Colossus, Bach, Leonardo], ...rules);

const setUpWith = async (registered: (typeof Item)[], ...rules: unknown[]) => {
  const ruleRegistry = new RuleRegistry(),
    items = new AvailableCityBuildItemsRegistry(),
    cityBuild = new CityBuild(await setUpCity(), items, ruleRegistry);

  ruleRegistry.register(
    new Build(new Effect((): IBuildCriterion => new Criterion(() => true))),
    ...[Warriors, Pyramids, Colossus, Leonardo, Bach].flatMap((Type) =>
      buildCost(Type, 10)
    ),
    ...(rules as any[])
  );

  items.register(...registered);

  return { cityBuild, items, ruleRegistry };
};

// By default a plugin's item is registered last.
describe('BuildItemOrder', (): void => {
  it('should list items as they were registered with no rules', async (): Promise<void> => {
    const { cityBuild, items, ruleRegistry } = await setUp();

    expect(names(orderedBuildItems(items, ruleRegistry))).to.deep.equal([
      'Warriors',
      'Pyramids',
      'Colossus',
      'Bach',
      'Leonardo',
    ]);
    expect(
      names(cityBuild.available().map((buildItem) => buildItem.item()))
    ).to.deep.equal(['Warriors', 'Pyramids', 'Colossus', 'Bach', 'Leonardo']);
  });

  it('should list items in the order a rule set gives, in a city too', async (): Promise<void> => {
    const { cityBuild, items, ruleRegistry } = await setUp(
      new BuildItemOrder(
        'set:city/build-item-order/wonders',
        new Effect(() => [Pyramids, Colossus, Leonardo, Bach])
      )
    );

    expect(names(orderedBuildItems(items, ruleRegistry))).to.deep.equal([
      'Warriors',
      'Pyramids',
      'Colossus',
      'Leonardo',
      'Bach',
    ]);
    expect(
      names(cityBuild.available().map((buildItem) => buildItem.item()))
    ).to.deep.equal(['Warriors', 'Pyramids', 'Colossus', 'Leonardo', 'Bach']);
  });

  it('should let a plugin put its item among the set’s', async (): Promise<void> => {
    const { items, ruleRegistry } = await setUp(
      new BuildItemOrder(
        'plugin:city/build-item-order/leonardo',
        new After('set:city/build-item-order/wonders'),
        new Effect(() => [Colossus, Leonardo])
      ),
      new BuildItemOrder(
        'set:city/build-item-order/wonders',
        new Effect(() => [Pyramids, Colossus, Bach])
      )
    );

    expect(names(orderedBuildItems(items, ruleRegistry))).to.deep.equal([
      'Warriors',
      'Pyramids',
      'Colossus',
      'Leonardo',
      'Bach',
    ]);
  });

  it('should put a plugin’s item in its place, though it was registered first', async (): Promise<void> => {
    const { items, ruleRegistry } = await setUpWith(
      [Leonardo, Warriors, Pyramids, Colossus, Bach],
      new BuildItemOrder(
        'plugin:city/build-item-order/leonardo',
        new After('set:city/build-item-order/wonders'),
        new Effect(() => [Colossus, Leonardo])
      ),
      new BuildItemOrder(
        'set:city/build-item-order/wonders',
        new Effect(() => [Pyramids, Colossus, Bach])
      )
    );

    expect(names(orderedBuildItems(items, ruleRegistry))).to.deep.equal([
      'Warriors',
      'Pyramids',
      'Colossus',
      'Leonardo',
      'Bach',
    ]);
  });
});
