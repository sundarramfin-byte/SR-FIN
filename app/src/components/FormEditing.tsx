import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { Fld } from "./ui";
import { SECTIONS, sectionHidden } from "../lib/formLayout";
import type { CustomField, FormLayout, SectionChange, SectionKey } from "../lib/formLayout";

/** Present only on the "Edit Client Form" page; clients get the plain form. */
export const FormEditing = createContext<{ layout: FormLayout; onChange: (l: FormLayout) => void } | null>(null);

// the two cards every client must fill: wording can change, but they cannot be removed
const FIXED = {
  applicationType: { title: "Application Type", fields: [] },
  contact: {
    title: "Applicant Contact",
    fields: [
      { key: "name", label: "Applicant / Company name", locked: true },
      { key: "cell", label: "Mobile Contact No (10 Digits)", locked: true },
      { key: "referredBy", label: "Referred By (Optional)", locked: false },
    ],
  },
};

export type BlockId = SectionKey | keyof typeof FIXED;
const isFixed = (id: BlockId): id is keyof typeof FIXED => id in FIXED;

export const fixedTitle = (layout: FormLayout, id: keyof typeof FIXED) =>
  layout.sections[id]?.title?.trim() || FIXED[id].title;

const TYPES: [CustomField["type"], string][] = [
  ["text", "Text"],
  ["number", "Number"],
  ["date", "Date"],
  ["textarea", "Long text"],
  ["select", "Dropdown"],
];

const splitOptions = (s: string) => s.split(",").map((o) => o.trim()).filter(Boolean);

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 12.5, userSelect: "none" }}>
      <input type="checkbox" style={{ width: 16, height: 16, margin: 0 }} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function AddQuestion({ onAdd }: { onAdd: (f: CustomField) => void }) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState<CustomField["type"]>("text");
  const [options, setOptions] = useState("");
  const ready = label.trim() && (type !== "select" || splitOptions(options).length > 0);

  return (
    <div className="row" style={{ marginTop: 14 }}>
      <input placeholder="New question" value={label} onChange={(e) => setLabel(e.target.value)} />
      <select value={type} onChange={(e) => setType(e.target.value as CustomField["type"])}>
        {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {type === "select" && (
        <input placeholder="Choices, separated by commas" value={options} onChange={(e) => setOptions(e.target.value)} />
      )}
      <button
        type="button"
        className="btn secondary sm"
        disabled={!ready}
        onClick={() => {
          onAdd({
            key: `custom_${Date.now()}`,
            label: label.trim(),
            type,
            options: type === "select" ? splitOptions(options) : undefined,
          });
          setLabel("");
          setOptions("");
        }}
      >
        + Add question
      </button>
    </div>
  );
}

function SectionEditor({ id }: { id: BlockId }) {
  const { layout, onChange } = useContext(FormEditing)!;
  const spec: { title: string; fields: { key: string; label: string; locked?: boolean }[] } = isFixed(id) ? FIXED[id] : SECTIONS[id];
  const change: SectionChange = layout.sections[id] ?? {};
  const custom = change.custom ?? [];
  const update = (next: SectionChange) => onChange({ ...layout, sections: { ...layout.sections, [id]: next } });
  const setField = (key: string, patch: { label?: string; hidden?: boolean }) =>
    update({ ...change, fields: { ...change.fields, [key]: { ...change.fields?.[key], ...patch } } });
  const setCustom = (next: CustomField[]) => update({ ...change, custom: next });

  return (
    <div>
      {!isFixed(id) && (
        <div style={{ marginBottom: 14 }}>
          <Check label="Show this section to clients" checked={!change.hidden} onChange={(v) => update({ ...change, hidden: !v })} />
        </div>
      )}
      <Fld label="Section heading">
        <input value={change.title ?? ""} placeholder={spec.title} onChange={(e) => update({ ...change, title: e.target.value })} />
      </Fld>

      {spec.fields.length > 0 && <h3 style={{ margin: "16px 0 8px" }}>Questions</h3>}
      {spec.fields.map((f) => (
        <div key={f.key} className="row" style={{ marginBottom: 8 }}>
          <input
            style={{ flex: 1, minWidth: 180, opacity: change.fields?.[f.key]?.hidden ? 0.5 : 1 }}
            aria-label={`Label for ${f.label}`}
            value={change.fields?.[f.key]?.label ?? ""}
            placeholder={f.label}
            onChange={(e) => setField(f.key, { label: e.target.value })}
          />
          {f.locked ? (
            <span className="hint">Always asked</span>
          ) : (
            <Check label="Show" checked={!change.fields?.[f.key]?.hidden} onChange={(v) => setField(f.key, { hidden: !v })} />
          )}
        </div>
      ))}

      {custom.map((f, i) => (
        <div key={f.key} className="row" style={{ marginBottom: 8 }}>
          <input
            style={{ flex: 1, minWidth: 180 }}
            aria-label="Added question"
            value={f.label}
            onChange={(e) => setCustom(custom.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
          />
          <span className="hint">
            {TYPES.find(([v]) => v === f.type)?.[1]}{f.options ? `: ${f.options.join(", ")}` : ""}
          </span>
          <button
            type="button"
            className="btn danger sm"
            onClick={() => confirm(`Delete "${f.label}"? Answers already received for it will no longer be shown.`) && setCustom(custom.filter((_, j) => j !== i))}
          >
            Delete
          </button>
        </div>
      ))}

      {!isFixed(id) && <AddQuestion onAdd={(f) => setCustom([...custom, f])} />}
    </div>
  );
}

const EditButton = ({ open, onClick }: { open: boolean; onClick: () => void }) => (
  <button type="button" className={`btn sm ${open ? "" : "ghost"}`} aria-expanded={open} onClick={onClick}>
    {open ? "✓ Done" : "✎ Edit"}
  </button>
);

/** One card of the client form. In the editor it gains an Edit button that swaps the card for its settings. */
export function Block({ id, heading, action, children }: { id: BlockId; heading: string; action?: ReactNode; children: ReactNode }) {
  const editing = useContext(FormEditing);
  const [open, setOpen] = useState(false);
  const hidden = !!editing && !isFixed(id) && sectionHidden(editing.layout, id);

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="row" style={{ marginBottom: 12, justifyContent: "space-between" }}>
        <h2>{heading}</h2>
        <div className="row">
          {hidden && <span className="badge Cancelled">Hidden from clients</span>}
          {!open && action}
          {editing && <EditButton open={open} onClick={() => setOpen((o) => !o)} />}
        </div>
      </div>
      {open ? <SectionEditor id={id} /> : <div style={{ opacity: hidden ? 0.45 : 1 }}>{children}</div>}
    </div>
  );
}

/** Heading and note texts: shown as on the client form, with an Edit button in the editor. */
export function EditableText({ items, style, children }: {
  items: { key: "title" | "subtitle" | "consent"; label: string; placeholder: string }[];
  style?: CSSProperties;
  children: ReactNode;
}) {
  const editing = useContext(FormEditing);
  const [open, setOpen] = useState(false);
  if (!editing) return <div style={style}>{children}</div>;
  const { layout, onChange } = editing;

  return (
    <div style={style}>
      {children}
      <div style={{ marginTop: 12 }}>
        <EditButton open={open} onClick={() => setOpen((o) => !o)} />
      </div>
      {open && (
        <div style={{ marginTop: 12, textAlign: "left" }}>
          {items.map((it) => (
            <div key={it.key} style={{ marginBottom: 10 }}>
              <Fld label={it.label}>
                <input value={layout[it.key] ?? ""} placeholder={it.placeholder} onChange={(e) => onChange({ ...layout, [it.key]: e.target.value })} />
              </Fld>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
