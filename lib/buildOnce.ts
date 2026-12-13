import {
  RuleRegistry,
  instance as ruleRegistryInstance,
} from '@civ-clone/core-rule/RuleRegistry';
import { IBuildable as Buildable } from '../Buildable';
import BuildOnce from '../Rules/BuildOnce';

/** Whether `item` goes in a city's build line only once: any `BuildOnce` rule answering `true`, and `false` with none. */
export const buildOnce = (
  item: Buildable,
  ruleRegistry: RuleRegistry = ruleRegistryInstance
): boolean => ruleRegistry.process(BuildOnce, item).includes(true);

export default buildOnce;
