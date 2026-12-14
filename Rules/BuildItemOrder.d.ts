import Order from '@civ-clone/core-rule/Order';
import { IRuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import { AvailableCityBuildItemsRegistry } from '../AvailableCityBuildItemsRegistry';
import { IBuildable as Buildable } from '../Buildable';
/**
 * The order of what a city can build, wherever it's listed: a rule set says the order of its items, and a plugin can
 *  put one of its own among them. Each rule answers with a sequence of items (core-rule's `Order`). With none, items
 *  are listed as they were registered.
 */
export declare class BuildItemOrder extends Order<Buildable> {}
/** What a city can be given to build, in the order the `BuildItemOrder` rules give. */
export declare const orderedBuildItems: (
  availableCityBuildItemsRegistry?: Pick<
    AvailableCityBuildItemsRegistry,
    'entries'
  >,
  ruleRegistry?: IRuleRegistry
) => Buildable[];
export default BuildItemOrder;
