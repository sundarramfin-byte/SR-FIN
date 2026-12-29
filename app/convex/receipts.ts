import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { audit, nextCounter, pad, paymentLines, sumLines } from "./lib";

function check<T extends { particulars: string; amount: number }>(lines: T[]): T[] {
  const used = lines.filter((l) => l.amount || l.particulars);
  if (used.length === 0) throw new Error("Add at least one payment line");
  for (const l of used) {
    if (!l.particulars.trim()) throw new Error("Every line needs particulars");
    if (!(l.amount > 0)) throw new Error("Amounts must be greater than zero");
  }
  return used;
}

export const list = query({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db.query("receipts").withIndex("by_date").order("asc").collect()).sort((a, b) =>
      a.date === b.date ? a.receiptSeq - b.receiptSeq || a._creationTime - b._creationTime : a.date < b.date ? -1 : 1,
    );
    return Promise.all(
      rows.map(async (r) => {
        const c = await ctx.db.get(r.customerId);
        return { ...r, customerName: c?.name ?? "?", cell: c?.cell ?? "", srNo: c?.srNo ?? "" };
      }),
    );
  },
});

export const create = mutation({
  args: {
    date: v.string(),
    customerId: v.id("customers"),
    invoiceId: v.optional(v.id("invoices")),
    lines: paymentLines,
  },
  handler: async (ctx, args) => {
    const lines = check(args.lines);
    const seq = await nextCounter(ctx, "receipt");
    const receiptNo = `R-${pad(seq)}`;
    const id = await ctx.db.insert("receipts", {
      ...args,
      lines,
      receiptNo,
      receiptSeq: seq,
      total: sumLines(lines),
      cancelled: false,
    });
    await audit(ctx, "create", "receipt", id, receiptNo);
    return id;
  },
});

export const update = mutation({
  args: {
    id: v.id("receipts"),
    date: v.string(),
    customerId: v.id("customers"),
    invoiceId: v.optional(v.id("invoices")),
    lines: paymentLines,
  },
  handler: async (ctx, { id, ...args }) => {
    const r = await ctx.db.get(id);
    if (!r) throw new Error("Receipt not found");
    const lines = check(args.lines);
    await ctx.db.patch(id, { ...args, lines, total: sumLines(lines) });
    await audit(ctx, "update", "receipt", id, r.receiptNo);
  },
});

/** Financial documents are never deleted – they are cancelled and keep their number. */
export const cancel = mutation({
  args: { id: v.id("receipts") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get(id);
    if (!r) throw new Error("Receipt not found");
    await ctx.db.patch(id, { cancelled: true });
    await audit(ctx, "cancel", "receipt", id, r.receiptNo);
  },
});

export const remove = mutation({
  args: { id: v.id("receipts") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get(id);
    if (!r) throw new Error("Receipt not found");
    await ctx.db.delete(id);
    // Keep the receipt counter aligned with the highest remaining number so deleting trailing test entries leaves no gap.
    const last = await ctx.db.query("receipts").withIndex("by_seq").order("desc").first();
    const maxSeq = last ? last.receiptSeq : 0;
    const counter = await ctx.db.query("counters").withIndex("by_name", (q) => q.eq("name", "receipt")).unique();
    if (counter && counter.value > maxSeq) {
      await ctx.db.patch(counter._id, { value: maxSeq });
    }
    await audit(ctx, "delete", "receipt", id, r.receiptNo);
  },
});

/**
 * Renumbers all receipts sequentially starting from R-00001 in chronological order
 * (date asc, then receiptSeq asc, then _creationTime asc) and resets the "receipt" counter.
 * Run with: npx convex run receipts:renumberReceiptNumbers (add --prod for production).
 */
export const renumberReceiptNumbers = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }) => {
    const rows = (await ctx.db.query("receipts").collect()).sort((a, b) =>
      a.date === b.date ? a.receiptSeq - b.receiptSeq || a._creationTime - b._creationTime : a.date < b.date ? -1 : 1,
    );

    const changes: { id: string; date: string; from: string; to: string }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const seq = i + 1;
      const receiptNo = `R-${pad(seq)}`;
      const r = rows[i];
      if (r.receiptSeq !== seq || r.receiptNo !== receiptNo) {
        changes.push({ id: r._id, date: r.date, from: r.receiptNo, to: receiptNo });
        if (!dryRun) await ctx.db.patch(r._id, { receiptSeq: seq, receiptNo });
      }
    }

    const nextCount = rows.length;
    const counter = await ctx.db
      .query("counters")
      .withIndex("by_name", (q) => q.eq("name", "receipt"))
      .unique();
    const previousCounter = counter?.value ?? 0;

    if (!dryRun) {
      if (counter) await ctx.db.patch(counter._id, { value: nextCount });
      else await ctx.db.insert("counters", { name: "receipt", value: nextCount });
      await audit(
        ctx,
        "renumber",
        "receipt",
        "counters",
        `Renumbered ${changes.length}/${rows.length} receipts; receipt counter ${previousCounter} -> ${nextCount}`,
      );
    }

    return {
      dryRun: !!dryRun,
      totalReceipts: rows.length,
      updatedReceipts: changes.length,
      previousCounter,
      newCounter: nextCount,
      nextReceiptNo: `R-${pad(nextCount + 1)}`,
      changes,
    };
  },
});
