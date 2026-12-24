/**
 * Warehouse: every good piece printed for a Client or Bulk order lands here, and leaves by a move (to another order's line, or written off)
 * or when its own order ships. In-house orders never hold stock: their pieces go straight to use.
 * Pure (the moves live in whMovesSig, data/index.ts), so it can be tested alone.
 */
import type { Order } from "../mock/types";

/** One move of finished pieces out of an order line. `toNo`/`toItem` absent = written off (R&D, sample, gift, lost). */
export type WhMove = { id: string; at: string; by?: string; fromNo: string; fromItem: string; qty: number; toNo?: string; toItem?: string; note?: string };

/** Stages after which an order's own pieces have left the building. */
const GONE = new Set(["shipping", "archived"]);
/** Net pieces moved into a line: in from other lines, minus out to other lines or written off. */
export const movedNet = (no: string, item: string, moves: WhMove[]) => moves.reduce((a, m) => a + (m.toNo === no && m.toItem === item ? m.qty : 0) - (m.fromNo === no && m.fromItem === item ? m.qty : 0), 0);

export type WhLine = { orderNo: string; customer: string; type: Order["type"]; stage: Order["stage"]; item: string; material: string; colour: string; thumb?: string;
  /** pieces physically in the warehouse */ onHand: number; /** of those, still owed to this line's own order */ reserved: number; /** spare: over-printed or not needed by its order */ free: number };

/** `good(o, i)` = good pieces on the line after moves (lineProgress().printed). */
export function warehouse(orders: Order[], good: (o: Order, i: Order["items"][number]) => number): WhLine[] {
  const out: WhLine[] = [];
  for (const o of orders) {
    if (o.type === "inhouse") continue;
    for (const i of o.items) {
      const left = good(o, i);
      // shipped: the order took what it needed; anything over its quantity stays as spare stock
      const onHand = Math.max(0, GONE.has(o.stage) ? left - i.qty : left), reserved = GONE.has(o.stage) ? 0 : Math.min(onHand, i.qty);
      if (onHand > 0) out.push({ orderNo: o.no, customer: o.customer, type: o.type, stage: o.stage, item: i.name, material: i.material, colour: (i.colours ?? []).join(" + ") || i.colour, thumb: i.thumb, onHand, reserved, free: onHand - reserved });
    }
  }
  return out;
}
