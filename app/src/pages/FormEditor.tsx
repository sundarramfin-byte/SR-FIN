import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { FormEditing } from "../components/FormEditing";
import { useToast } from "../components/ui";
import type { FormLayout } from "../lib/formLayout";
import ClientIntake from "./ClientIntake";

/** Edit what clients see on the shared /apply link. */
export default function FormEditor() {
  const saved = useQuery(api.formLayout.get);
  const save = useMutation(api.formLayout.save);
  const toast = useToast();
  const [draft, setDraft] = useState<FormLayout | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (saved && !draft) setDraft(saved as FormLayout);
  }, [saved, draft]);

  if (!draft) return <div className="empty">Loading…</div>;

  const edit = (next: FormLayout) => {
    setDraft(next);
    setDirty(true);
  };

  async function submit() {
    if (!draft) return;
    const blank = Object.values(draft.sections).some((s) => s.custom?.some((f) => !f.label.trim()));
    if (blank) return toast.err(new Error("An added question has no text. Type it or delete the question."));
    setSaving(true);
    try {
      await save(draft);
      setDirty(false);
      toast.ok("Client form updated");
    } catch (e) {
      toast.err(e);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="sticky-nav" style={{ alignItems: "center", zIndex: 10 }}>
        <h1>Edit Client Form</h1>
        <div style={{ flex: 1 }} />
        {dirty && <span className="hint">Unsaved changes</span>}
        <a className="btn ghost" href="/apply" target="_blank" rel="noreferrer">View client form ↗</a>
        <button
          type="button"
          className="btn secondary"
          onClick={() => confirm("Restore the original form? This removes your renames, hidden items and added questions once you save.") && edit({ sections: {} })}
        >
          Restore original
        </button>
        <button type="button" className="btn lg" disabled={!dirty || saving} onClick={submit}>{saving ? "Saving…" : "Save form"}</button>
      </div>
      <p className="hint" style={{ marginBottom: 14 }}>
        This is the form your clients see. Press ✎ Edit on any section to change it, then Save form.
        Choose an application type below to see and edit its sections.
      </p>

      <FormEditing.Provider value={{ layout: draft, onChange: edit }}>
        <ClientIntake />
      </FormEditing.Provider>
    </>
  );
}
