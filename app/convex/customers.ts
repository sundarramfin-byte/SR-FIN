import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { audit, customerStatus, customerType, nextCounter, pad, strMap } from "./lib";

const formFields = {
  name: v.string(),
  cell: v.string(),
  customerType,
  referredBy: v.optional(v.string()),
  remarks: v.optional(v.string()),
  applicant: v.optional(strMap),
  currentAddress: v.optional(strMap),
  permanentAddress: v.optional(strMap),
  employment: v.optional(strMap),
  company: v.optional(strMap),
  nriOffice: v.optional(strMap),
  property: v.optional(strMap),
  coApplicants: v.optional(v.array(strMap)),
  directors: v.optional(v.array(strMap)),
  references: v.optional(v.array(strMap)),
  officeDetails: v.optional(strMap),
  coEmployment: v.optional(strMap),
  loanRequirement: v.optional(strMap),
  existingLoans: v.optional(v.array(strMap)),
};

function validate(a: { name: string; cell: string }) {
  if (!a.name.trim()) throw new Error("Customer name is required");
  if (a.cell && !/^\d{10}$/.test(a.cell.replace(/\s/g, ""))) {
    throw new Error("Cell number must be 10 digits");
  }
}

export const list = query({
  args: { search: v.optional(v.string()), customerType: v.optional(customerType) },
  handler: async (ctx, { search, customerType }) => {
    const all = await ctx.db.query("customers").withIndex("by_srSeq").order("desc").take(500);

    let rows = all.filter((c) => !c.standard);
    if (search && search.trim()) {
      const raw = search.trim().toLowerCase();
      const norm = raw.replace(/[\s\-_.]/g, "");

      rows = rows.filter((c) => {
        const nameRaw = (c.name ?? "").toLowerCase();
        const nameNorm = nameRaw.replace(/[\s\-_.]/g, "");
        const srRaw = (c.srNo ?? "").toLowerCase();
        const srNorm = srRaw.replace(/[\s\-_.]/g, "");
        const cellRaw = (c.cell ?? "").replace(/\D/g, "");

        // 1. Name match (case-insensitive & space-normalized: e.g. "arunkumar" matches "Arun Kumar")
        if (nameRaw.includes(raw) || nameNorm.includes(norm)) return true;
        // 2. SR number match: e.g. "0005", "sr5", "sr no 0005"
        if (srRaw.includes(raw) || srNorm.includes(norm)) return true;
        // 3. Cell / phone number match
        if (cellRaw.includes(norm) || (c.cell ?? "").includes(raw)) return true;
        // 4. Token match for multi-word queries
        const tokens = raw.split(/\s+/).filter(Boolean);
        if (tokens.length > 1 && tokens.every((t) => nameRaw.includes(t))) return true;

        return false;
      });
    }

    if (customerType) rows = rows.filter((r) => r.customerType === customerType);
    return rows.map((c) => ({
      _id: c._id,
      srNo: c.srNo,
      name: c.name,
      cell: c.cell,
      customerType: c.customerType,
      status: c.status,
      referredBy: c.referredBy,
      remarks: c.remarks,
    }));
  },
});

/** Fixed payers listed first on every receipt, ahead of the loan customers. */
export const STANDARD_CUSTOMERS = [
  { name: "B.S Kannan", cell: "+91 80561 48198" },
  { name: "K Valli", cell: "+91 97908 96475" },
];

export const standard = query({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db.query("customers").withIndex("by_srSeq", (q) => q.eq("srSeq", 0)).collect()).filter((c) => c.standard);
    const people = STANDARD_CUSTOMERS.flatMap((s) => {
      const c = rows.find((r) => r.name === s.name);
      return c ? [{ _id: c._id, srNo: "", name: c.name, cell: c.cell, customerType: "Standard" }] : [];
    });
    const peopleNames = new Set(STANDARD_CUSTOMERS.map((s) => s.name.trim().toLowerCase()));
    const banks = await ctx.db.query("banks").withIndex("by_name").collect();
    const activeBankNames = new Set(banks.filter((b) => b.active).map((b) => b.name.trim().toLowerCase()));
    const bankRows = rows
      .filter((r) => {
        const key = r.name.trim().toLowerCase();
        return !peopleNames.has(key) && activeBankNames.has(key);
      })
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
      .map((c) => ({ _id: c._id, srNo: "", name: c.name, cell: c.cell, customerType: "Bank" }));
    return [...people, ...bankRows];
  },
});

/** Idempotent: creates the standard payers (directors + all active banks) that do not exist yet. */
export const ensureStandard = mutation({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db.query("customers").withIndex("by_srSeq", (q) => q.eq("srSeq", 0)).collect()).filter((c) => c.standard);
    const seen = new Set(rows.map((r) => r.name.trim().toLowerCase()));
    for (const s of STANDARD_CUSTOMERS) {
      const key = s.name.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      await ctx.db.insert("customers", { ...s, srNo: "", srSeq: 0, customerType: "Salaried", status: "Enquiry", standard: true });
    }
    const banks = await ctx.db.query("banks").withIndex("by_name").collect();
    for (const b of banks) {
      if (!b.active) continue;
      const name = b.name.trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      await ctx.db.insert("customers", { name, cell: "", srNo: "", srSeq: 0, customerType: "Salaried", status: "Enquiry", standard: true });
    }
  },
});

export const get = query({
  args: { id: v.id("customers") },
  handler: async (ctx, { id }) => {
    const customer = await ctx.db.get(id);
    if (!customer) return null;
    const loanFiles = await ctx.db
      .query("loanFiles")
      .withIndex("by_customer", (q) => q.eq("customerId", id))
      .collect();
    return { customer, loanFiles };
  },
});

export const findByCell = query({
  args: { cell: v.string() },
  handler: async (ctx, { cell }) => {
    if (cell.length < 10) return [];
    const rows = await ctx.db
      .query("customers")
      .withIndex("by_cell", (q) => q.eq("cell", cell))
      .take(5);
    return rows.map((r) => ({ _id: r._id, srNo: r.srNo, name: r.name }));
  },
});

export const create = mutation({
  args: formFields,
  handler: async (ctx, args) => {
    validate(args);
    const seq = await nextCounter(ctx, "customer");
    const srNo = `S R. NO ${pad(seq, 4)}`;
    const id = await ctx.db.insert("customers", {
      ...args,
      srNo,
      srSeq: seq,
      status: "Enquiry",
    });
    await audit(ctx, "create", "customer", id, `${srNo} ${args.name}`);
    return id;
  },
});

export const submitApplication = mutation({
  args: formFields,
  handler: async (ctx, args) => {
    validate(args);
    const seq = await nextCounter(ctx, "customer");
    const srNo = `S R. NO ${pad(seq, 4)}`;
    const id = await ctx.db.insert("customers", {
      ...args,
      srNo,
      srSeq: seq,
      status: "Enquiry",
    });
    await audit(ctx, "client_apply", "customer", id, `${srNo} ${args.name} (Online Submission)`);
    return { id, srNo };
  },
});

export const update = mutation({
  args: { id: v.id("customers"), ...formFields },
  handler: async (ctx, { id, ...rest }) => {
    validate(rest);
    await ctx.db.patch(id, rest);
    await audit(ctx, "update", "customer", id, rest.name);
  },
});

export const setStatus = mutation({
  args: { id: v.id("customers"), status: customerStatus },
  handler: async (ctx, { id, status }) => {
    await ctx.db.patch(id, { status });
    await audit(ctx, "status", "customer", id, status);
  },
});

/** Permanently deletes a customer together with their loan files, invoices, bank payout invoices, receipts and vouchers. */
export const remove = mutation({
  args: { id: v.id("customers") },
  handler: async (ctx, { id }) => {
    const c = await ctx.db.get(id);
    if (!c) throw new Error("Customer not found");
    const files = await ctx.db.query("loanFiles").withIndex("by_customer", (q) => q.eq("customerId", id)).collect();
    const fileIds = new Set<string>(files.map((f) => f._id));
    // payout invoices raised to banks for their loan files
    for (const b of await ctx.db.query("bankInvoices").collect()) {
      if (b.loanFileId && fileIds.has(b.loanFileId)) await ctx.db.delete(b._id);
    }
    for (const r of await ctx.db.query("receipts").withIndex("by_customer", (q) => q.eq("customerId", id)).collect()) await ctx.db.delete(r._id);
    for (const i of await ctx.db.query("invoices").withIndex("by_customer", (q) => q.eq("customerId", id)).collect()) await ctx.db.delete(i._id);
    for (const vch of await ctx.db.query("vouchers").collect()) if (vch.customerId === id) await ctx.db.delete(vch._id);
    for (const f of files) await ctx.db.delete(f._id);
    await ctx.db.delete(id);
    // Keep the customer counter aligned with the highest remaining SR number so deleting trailing test entries leaves no gap.
    const last = await ctx.db.query("customers").withIndex("by_srSeq").order("desc").first();
    const maxSeq = last ? last.srSeq : 0;
    const counter = await ctx.db.query("counters").withIndex("by_name", (q) => q.eq("name", "customer")).unique();
    if (counter && counter.value > maxSeq) {
      await ctx.db.patch(counter._id, { value: maxSeq });
    }
    await audit(ctx, "delete", "customer", id, `${c.srNo} ${c.name}`);
  },
});

/**
 * Renumbers all non-standard customers sequentially starting from S R. NO 0001
 * (preserving their existing srSeq / creation order) and resets the "customer" counter
 * to match, so new customers continue in order (e.g. 0001..0004 → next is 0005).
 * Run with: npx convex run customers:renumberSrNumbers (add --prod for production).
 */
export const renumberSrNumbers = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }) => {
    const all = await ctx.db.query("customers").collect();
    const real = all
      .filter((c) => !c.standard)
      .sort((a, b) => a.srSeq - b.srSeq || a._creationTime - b._creationTime);

    const changes: { id: string; name: string; from: string; to: string }[] = [];
    for (let i = 0; i < real.length; i++) {
      const seq = i + 1;
      const srNo = `S R. NO ${pad(seq, 4)}`;
      const c = real[i];
      if (c.srSeq !== seq || c.srNo !== srNo) {
        changes.push({ id: c._id, name: c.name, from: c.srNo, to: srNo });
        if (!dryRun) await ctx.db.patch(c._id, { srSeq: seq, srNo });
      }
    }

    const nextCount = real.length;
    const counter = await ctx.db
      .query("counters")
      .withIndex("by_name", (q) => q.eq("name", "customer"))
      .unique();
    const previousCounter = counter?.value ?? 0;

    if (!dryRun) {
      if (counter) await ctx.db.patch(counter._id, { value: nextCount });
      else await ctx.db.insert("counters", { name: "customer", value: nextCount });
      await audit(
        ctx,
        "renumber",
        "customer",
        "counters",
        `Renumbered ${changes.length}/${real.length} customers; customer counter ${previousCounter} -> ${nextCount}`,
      );
    }

    return {
      dryRun: !!dryRun,
      totalCustomers: real.length,
      updatedCustomers: changes.length,
      previousCounter,
      newCounter: nextCount,
      nextSrNo: `S R. NO ${pad(nextCount + 1, 4)}`,
      changes,
    };
  },
});
