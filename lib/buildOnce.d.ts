import { RuleRegistry } from '@civ-clone/core-rule/RuleRegistry';
import { IBuildable as Buildable } from '../Buildable';
/** Whether `item` goes in a city's build line only once: any `BuildOnce` rule answering `true`, and `false` with none. */
export declare const buildOnce: (
  item: Buildable,
  ruleRegistry?: RuleRegistry
) => boolean;
export default buildOnce;
