"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildOnce = void 0;
const RuleRegistry_1 = require("@civ-clone/core-rule/RuleRegistry");
const BuildOnce_1 = require("../Rules/BuildOnce");
/** Whether `item` goes in a city's build line only once: any `BuildOnce` rule answering `true`, and `false` with none. */
const buildOnce = (item, ruleRegistry = RuleRegistry_1.instance) => ruleRegistry.process(BuildOnce_1.default, item).includes(true);
exports.buildOnce = buildOnce;
exports.default = exports.buildOnce;
//# sourceMappingURL=buildOnce.js.map