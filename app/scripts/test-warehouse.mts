import assert from "node:assert/strict";
import { movedNet, warehouse, type WhMove } from "../src/data/warehouse.ts";
const line = (name: string, qty: number) => ({ name, material: "PLA", colour: "Black", qty, price: 0, cost: 0 });
const order = (no: string, type: any, stage: any, items: any[]) => ({ id: no, no, type, stage, customer: "C", medium: "", created: "", due: "", items });
const moves: WhMove[] = [{ id: "1", at: "", fromNo: "B1", fromItem: "Vase", qty: 200, toNo: "C1", toItem: "Vase" }, { id: "2", at: "", fromNo: "B1", fromItem: "Vase", qty: 10, note: "R&D" }];
const made: Record<string, number> = { "B1:Vase": 520, "C1:Vase": 0, "I1:Jig": 5, "S1:Cup": 12 };
const orders = [order("B1", "bulk", "production", [line("Vase", 500)]), order("C1", "client", "packing", [line("Vase", 200)]), order("I1", "inhouse", "production", [line("Jig", 5)]), order("S1", "client", "shipping", [line("Cup", 10)])];
const good = (o: any, i: any) => Math.max(0, made[`${o.no}:${i.name}`] + movedNet(o.no, i.name, moves));
const w = Object.fromEntries(warehouse(orders as any, good).map((l) => [`${l.orderNo}:${l.item}`, l]));
// bulk: 520 printed, 200 moved to a client, 10 written off → 310 on hand, all still owed to its own 500
assert.deepEqual([w["B1:Vase"].onHand, w["B1:Vase"].reserved, w["B1:Vase"].free], [310, 310, 0]);
// the client line received 200 from stock: all reserved for it, nothing to print
assert.deepEqual([w["C1:Vase"].onHand, w["C1:Vase"].reserved], [200, 200]);
// in-house never holds stock; a shipped order keeps only its over-print as free stock
assert.equal(w["I1:Jig"], undefined);
assert.deepEqual([w["S1:Cup"].onHand, w["S1:Cup"].free], [2, 2]);
console.log("ok warehouse stock and moves");
