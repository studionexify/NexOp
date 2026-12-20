import assert from "node:assert/strict";
import { splitByPieces } from "../src/data/split.ts";
// a spool weighed off after three runs: grams shared by pieces, total always exact
assert.deepEqual(splitByPieces(100, [3, 3, 4]), [30, 30, 40]);
assert.deepEqual(splitByPieces(7, [1, 1, 1]), [2, 2, 3]);
assert.equal(splitByPieces(523, [5, 2, 9, 1]).reduce((a, x) => a + x, 0), 523);
assert.deepEqual(splitByPieces(50, [4]), [50]);
console.log("ok spool weigh split by pieces");
