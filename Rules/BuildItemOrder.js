"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderedBuildItems = exports.BuildItemOrder = void 0;
const Order_1 = require("@civ-clone/core-rule/Order");
const RuleRegistry_1 = require("@civ-clone/core-rule/RuleRegistry");
const AvailableCityBuildItemsRegistry_1 = require("../AvailableCityBuildItemsRegistry");
/**
 * The order of what a city can build, wherever it's listed: a rule set says the order of its items, and a plugin can
 *  put one of its own among them. Each rule answers with a sequence of items (core-rule's `Order`). With none, items
 *  are listed as they were registered.
 */
class BuildItemOrder extends Order_1.default {
}
exports.BuildItemOrder = BuildItemOrder;
/** What a city can be given to build, in the order the `BuildItemOrder` rules give. */
const orderedBuildItems = (availableCityBuildItemsRegistry = AvailableCityBuildItemsRegistry_1.instance, ruleRegistry = RuleRegistry_1.instance) => (0, Order_1.ordered)(availableCityBuildItemsRegistry.entries(), BuildItemOrder, ruleRegistry);
exports.orderedBuildItems = orderedBuildItems;
exports.default = BuildItemOrder;
//# sourceMappingURL=BuildItemOrder.js.map