import { IBuildable as Buildable } from '../Buildable';
import Rule from '@civ-clone/core-rule/Rule';
/**
 * Says an item goes in a city's build line only once (an improvement or a Wonder, say): while it is the city's
 *  current item or in its queue, it can't be queued again (civ-clone/web-renderer#949). With no rule that answers `true`, an
 *  item can be lined up as often as the player likes, as a unit can. `lib/buildOnce` gives the answer.
 */
export declare class BuildOnce extends Rule<[Buildable], boolean> {}
export default BuildOnce;
