import Order, { ordered } from '@civ-clone/core-rule/Order';
import {
  IRuleRegistry,
  instance as ruleRegistryInstance,
} from '@civ-clone/core-rule/RuleRegistry';
import {
  AvailableCityBuildItemsRegistry,
  instance as availableCityBuildItemsRegistryInstance,
} from '../AvailableCityBuildItemsRegistry';
import { IBuildable as Buildable } from '../Buildable';

/**
 * The order of what a city can build, wherever it's listed: a rule set says the order of its items, and a plugin can
 *  put one of its own among them. Each rule answers with a sequence of items (core-rule's `Order`). With none, items
 *  are listed as they were registered.
 */
export class BuildItemOrder extends Order<Buildable> {}

/** What a city can be given to build, in the order the `BuildItemOrder` rules give. */
export const orderedBuildItems = (
  availableCityBuildItemsRegistry: Pick<
    AvailableCityBuildItemsRegistry,
    'entries'
  > = availableCityBuildItemsRegistryInstance,
  ruleRegistry: IRuleRegistry = ruleRegistryInstance
): Buildable[] =>
  ordered(
    availableCityBuildItemsRegistry.entries() as Buildable[],
    BuildItemOrder,
    ruleRegistry
  );

export default BuildItemOrder;
