/** Order types suggest a path. Any stage can be reached from any stage; every move is logged in stage history. */
import type { Batch, BatchStage, Order, OrderType, Stage } from "../mock/types";

export const STAGE_ORDER: Stage[] = ["quotation", "production", "qc", "packing", "invoice", "shipping", "archived"];
export const STAGE_LABEL: Record<Stage, string> = {
  quotation: "Quotation", po: "PO", production: "Production", qc: "QC & Logging",
  packing: "Packing", invoice: "Invoice", shipping: "Shipping", archived: "Archive",
};

/** Suggested paths — hints only. */
export const SUGGESTED: Record<OrderType, Stage[]> = {
  inhouse: ["production", "qc", "packing", "archived"],
  client: ["quotation", "production", "qc", "packing", "invoice", "shipping", "archived"],
  bulk: ["quotation", "production", "qc", "packing", "invoice", "shipping", "archived"],
};
export const FLOW_NOTE: Record<OrderType, string> = {
  inhouse: "Usually Production → QC → Packing → Archive · gated stage by stage",
  client: "Pay on delivery · usually Quotation → … → Shipping → Archive · gated stage by stage",
  bulk: "Usually Quotation, then batches each with their own QC, packing, invoice and dispatch · gated stage by stage",
};

export const BATCH_STAGES: BatchStage[] = ["production", "qc", "packing", "invoice", "shipping", "done"];
export const BATCH_LABEL: Record<BatchStage, string> = { production: "Production", qc: "QC", packing: "Packing", invoice: "Invoice", shipping: "Shipping", done: "Shipped" };

/** Next stage: next on the suggested path, else next overall. */
export const nextOf = (o: Order): Stage | undefined => {
  const s = SUGGESTED[o.type], i = s.indexOf(o.stage);
  if (i >= 0) return s[i + 1];
  return STAGE_ORDER[STAGE_ORDER.indexOf(o.stage) + 1];
};
export const prevOf = (o: Order): Stage | undefined => STAGE_ORDER[STAGE_ORDER.indexOf(o.stage) - 1];

const printedOf = (o: Order, i: Order["items"][number], b: Batch[]) => i.printed ?? b.filter((x) => x.orderNo === o.no && x.name === i.name && !x.running).reduce((s, x) => s + (x.done || 0), 0);
/** Every piece of every floor line is printed (reprints of failed pieces count, so a wasted piece never dead-ends the order). */
export const allPrinted = (o: Order, b: Batch[]) => { const lines = o.items.filter((i) => !i.offFloor); return lines.length > 0 && lines.every((i) => printedOf(o, i, b) >= i.qty); };

export type Check = { label: string; done: boolean; field: keyof Order; action: string };
/** Informational: what has been recorded for this order so far. Never blocks. */
export function checks(o: Order, _b: Batch[]): Check[] {
  return [
    { label: "Quotation approved", done: !!o.approved, field: "approved", action: "Record" },
    { label: "PO received (optional)", done: !!o.po, field: "po", action: "Record" },
    { label: "Build sheet", done: !!o.buildSheet, field: "buildSheet", action: "Record" },
    { label: "Jobs off the floor", done: !!o.jobsDone || allPrinted(o, _b), field: "jobsDone", action: "Record" },
    { label: "QC logged", done: !!o.qcLogged, field: "qcLogged", action: "Record" },
    { label: "Packing recorded", done: !!o.packed, field: "packed", action: "Record" },
    { label: "Invoice raised", done: !!o.invoiced, field: "invoiced", action: "Record" },
    { label: "Tracking added", done: !!o.tracking, field: "tracking", action: "Record" },
    { label: "Paid", done: !!o.paid, field: "paid", action: "Record" },
  ];
}

/** Why an order may not leave its current stage going forward (Emerald 1 canAdvance), or null when it may.
 *  Invoicing is ungated on purpose: the invoice is required, but only to archive. */
/** No stage gates: an order may move to any stage at any time (owner decision). Kept so callers stay simple. */
export function gateReason(_o: Order, _b: Batch[] = []): string | null { return null; }
