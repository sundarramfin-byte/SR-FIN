import { createPortal } from "react-dom";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { errMsg, isoToTyped, maskDate, typedToIso } from "../lib/format";

/* ---------------- toasts ---------------- */
type Toast = { id: number; text: string; err?: boolean };
const ToastCtx = createContext<{ ok: (t: string) => void; err: (e: unknown) => void }>({
  ok: () => {},
  err: () => {},
});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, err?: boolean) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, err }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), err ? 6000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={{ ok: (t) => push(t), err: (e) => push(errMsg(e), true) }}>
      {children}
      <div className="toasts no-print">
        {items.map((t) => (
          <div key={t.id} className={"toast" + (t.err ? " err" : "")}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------------- modal ---------------- */
export function Modal({ title, onClose, children, actions, footer }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
}) {
  return createPortal(
    <div className="overlay no-print-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="modal-head no-print">
          <h2>{title}</h2>
          <div className="row">
            {actions}
            <button className="btn secondary sm" onClick={onClose}>Close</button>
          </div>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot no-print">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------------- form bits ---------------- */
export function Fld({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={"f" + (wide ? " wide" : "")}>
      <span className="lbl">{label}</span>
      {children}
    </label>
  );
}

/** A date typed by hand as DD-MM-YYYY (no calendar popup). value / onChange use ISO YYYY-MM-DD. */
export function DateInput({ value, onChange, label }: { value: string; onChange: (iso: string) => void; label?: string }) {
  const [text, setText] = useState(isoToTyped(value));
  const [last, setLast] = useState(value);
  // refill the box when the value is changed from outside (record loaded, form reset)
  if (value !== last) {
    setLast(value);
    setText(isoToTyped(value));
  }
  const invalid = text !== "" && !typedToIso(text);

  return (
    <>
      <input
        type="text"
        inputMode="numeric"
        placeholder="DD-MM-YYYY"
        aria-label={label}
        aria-invalid={invalid}
        value={text}
        // stops a form from being submitted with a half-typed date
        ref={(el) => el?.setCustomValidity(invalid ? "Enter the date as DD-MM-YYYY" : "")}
        onChange={(e) => {
          const next = maskDate(e.target.value);
          const iso = typedToIso(next);
          setText(next);
          setLast(iso);
          onChange(iso);
        }}
      />
      {text.length === 10 && invalid && <small className="warn">This date does not exist</small>}
    </>
  );
}

export function Badge({ v }: { v: string }) {
  return <span className={"badge " + v}>{v}</span>;
}

export function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-head no-print">
      <h1>{title}</h1>
      <div className="grow" />
      {children}
    </div>
  );
}

/** Parse a numeric input, empty -> undefined. */
export const toNum = (s: string) => (s.trim() === "" ? undefined : Number(s));

/* ---------------- stage stepper ---------------- */
export const STAGES = ["Enquiry", "Login", "Sanctioned", "Disbursed"] as const;

/** Progress bar for a customer's loan stage. Click a step (when onSet is given) to override it by hand. */
export function StatusStepper({ status, onSet }: { status: string; onSet?: (s: string) => void }) {
  const cancelled = status === "Cancelled";
  const cur = STAGES.indexOf(status as (typeof STAGES)[number]);
  return (
    <div className={"stepper" + (cancelled ? " is-cancelled" : "")} role="list" aria-label={`Stage: ${status}`}>
      {STAGES.map((s, i) => {
        const last = i === STAGES.length - 1;
        const state = cancelled ? "off" : i < cur || (i === cur && last) ? "done" : i === cur ? "now" : "todo";
        return (
          <button key={s} type="button" role="listitem" className={"step " + state} disabled={!onSet}
            title={onSet ? `Set stage to ${s}` : s} onClick={() => onSet?.(s)}>
            <i>{state === "done" ? "✓" : i + 1}</i>
            <span>{s}</span>
          </button>
        );
      })}
      {cancelled && <span className="badge Cancelled" style={{ marginLeft: 10 }}>Cancelled</span>}
    </div>
  );
}

/** Stops a Save button from running twice when it is clicked again before the first save has finished. */
export function useSaveGuard() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown> | unknown) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try { await fn(); } finally { running.current = false; setBusy(false); }
  };
  return { busy, run };
}
