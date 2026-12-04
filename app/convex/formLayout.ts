import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { audit } from "./lib";

const customField = v.object({
  key: v.string(),
  label: v.string(),
  type: v.union(v.literal("text"), v.literal("date"), v.literal("number"), v.literal("select"), v.literal("textarea")),
  options: v.optional(v.array(v.string())),
});

export const layoutFields = {
  title: v.optional(v.string()),
  subtitle: v.optional(v.string()),
  consent: v.optional(v.string()),
  sections: v.record(
    v.string(),
    v.object({
      title: v.optional(v.string()),
      hidden: v.optional(v.boolean()),
      fields: v.optional(v.record(v.string(), v.object({ label: v.optional(v.string()), hidden: v.optional(v.boolean()) }))),
      custom: v.optional(v.array(customField)),
    }),
  ),
};

/** Saved changes to the client application form (empty = built-in form). */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db.query("formLayout").first();
    if (!row) return { sections: {} };
    const { _id, _creationTime, ...layout } = row;
    return layout;
  },
});

export const save = mutation({
  args: layoutFields,
  handler: async (ctx, args) => {
    const row = await ctx.db.query("formLayout").first();
    // replace (not patch) so that cleared headings go back to their defaults
    if (row) await ctx.db.replace(row._id, args);
    const id = row?._id ?? (await ctx.db.insert("formLayout", args));
    await audit(ctx, "update", "client form", id, "Client application form edited");
  },
});
