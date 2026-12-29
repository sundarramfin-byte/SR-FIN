import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { audit, nextCounter, pad, paymentLines, sumLines } from "./lib";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("vouchers").withIndex("by_date").order("asc").collect();
    return rows.sort((a, b) =>
      a.date === b.date ? a.voucherSeq - b.voucherSeq || a._creationTime - b._creationTime : a.date < b.date ? -1 : 1,
    );
  },
});

export const create = mutation({
  args: {
    date: v.string(),
    payee: v.string(),
    cell: v.optional(v.string()),
    customerId: v.optional(v.id("customers")),
    lines: paymentLines,
  },
  handler: async (ctx, args) => {
    if (!args.payee.trim()) throw new Error("Payee is required");
    const lines = args.lines.filter((l) => l.amount || l.particulars);
    if (lines.length === 0) throw new Error("Add at least one line");
    for (const l of lines) {
      if (!l.particulars.trim()) throw new Error("Every line needs particulars");
      if (!(l.amount > 0)) throw new Error("Amounts must be greater than zero");
    }
    const seq = await nextCounter(ctx, "voucher");
    const voucherNo = `V-${pad(seq)}`;
    const id = await ctx.db.insert("vouchers", {
      ...args,
      lines,
      voucherNo,
      voucherSeq: seq,
      total: sumLines(lines),
      cancelled: false,
    });
    await audit(ctx, "create", "voucher", id, voucherNo);
    return id;
  },
});

export const update = mutation({
  args: {
    id: v.id("vouchers"),
    date: v.string(),
    payee: v.string(),
    cell: v.optional(v.string()),
    customerId: v.optional(v.id("customers")),
    lines: paymentLines,
  },
  handler: async (ctx, { id, ...args }) => {
    const r = await ctx.db.get(id);
    if (!r) throw new Error("Voucher not found");
    if (!args.payee.trim()) throw new Error("Payee is required");
    const lines = args.lines.filter((l) => l.amount || l.particulars);
    if (lines.length === 0) throw new Error("Add at least one line");
    for (const l of lines) {
      if (!l.particulars.trim()) throw new Error("Every line needs particulars");
      if (!(l.amount > 0)) throw new Error("Amounts must be greater than zero");
    }
    await ctx.db.patch(id, { ...args, lines, total: sumLines(lines) });
    await audit(ctx, "update", "voucher", id, r.voucherNo);
  },
});

export const cancel = mutation({
  args: { id: v.id("vouchers") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get(id);
    if (!r) throw new Error("Voucher not found");
    await ctx.db.patch(id, { cancelled: true });
    await audit(ctx, "cancel", "voucher", id, r.voucherNo);
  },
});

export const remove = mutation({
  args: { id: v.id("vouchers") },
  handler: async (ctx, { id }) => {
    const r = await ctx.db.get(id);
    if (!r) throw new Error("Voucher not found");
    await ctx.db.delete(id);
    // Keep the voucher counter aligned with the highest remaining number so deleting trailing test entries leaves no gap.
    const last = await ctx.db.query("vouchers").withIndex("by_seq").order("desc").first();
    const maxSeq = last ? last.voucherSeq : 0;
    const counter = await ctx.db.query("counters").withIndex("by_name", (q) => q.eq("name", "voucher")).unique();
    if (counter && counter.value > maxSeq) {
      await ctx.db.patch(counter._id, { value: maxSeq });
    }
    await audit(ctx, "delete", "voucher", id, r.voucherNo);
  },
});

/**
 * Renumbers all vouchers sequentially starting from V-00001 in chronological order
 * (date asc, then voucherSeq asc, then _creationTime asc) and resets the "voucher" counter.
 * Run with: npx convex run vouchers:renumberVoucherNumbers (add --prod for production).
 */
export const renumberVoucherNumbers = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }) => {
    const rows = (await ctx.db.query("vouchers").collect()).sort((a, b) =>
      a.date === b.date ? a.voucherSeq - b.voucherSeq || a._creationTime - b._creationTime : a.date < b.date ? -1 : 1,
    );

    const changes: { id: string; date: string; from: string; to: string }[] = [];
    for (let i = 0; i < rows.length; i++) {
      const seq = i + 1;
      const voucherNo = `V-${pad(seq)}`;
      const r = rows[i];
      if (r.voucherSeq !== seq || r.voucherNo !== voucherNo) {
        changes.push({ id: r._id, date: r.date, from: r.voucherNo, to: voucherNo });
        if (!dryRun) await ctx.db.patch(r._id, { voucherSeq: seq, voucherNo });
      }
    }

    const nextCount = rows.length;
    const counter = await ctx.db
      .query("counters")
      .withIndex("by_name", (q) => q.eq("name", "voucher"))
      .unique();
    const previousCounter = counter?.value ?? 0;

    if (!dryRun) {
      if (counter) await ctx.db.patch(counter._id, { value: nextCount });
      else await ctx.db.insert("counters", { name: "voucher", value: nextCount });
      await audit(
        ctx,
        "renumber",
        "voucher",
        "counters",
        `Renumbered ${changes.length}/${rows.length} vouchers; voucher counter ${previousCounter} -> ${nextCount}`,
      );
    }

    return {
      dryRun: !!dryRun,
      totalVouchers: rows.length,
      updatedVouchers: changes.length,
      previousCounter,
      newCounter: nextCount,
      nextVoucherNo: `V-${pad(nextCount + 1)}`,
      changes,
    };
  },
});
