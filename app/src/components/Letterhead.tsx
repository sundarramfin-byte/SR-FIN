import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

/** Company header used by every printable document. */
export function Letterhead({ title, children }: { title?: string; children?: ReactNode }) {
  const s = useQuery(api.settings.get);
  return (
    <>
      <div className="doc-head">
        <div className="logo">
          <img src="/logo.png" alt="Company Logo" />
        </div>
        <div className="doc-head-text">
          <img src="/sundar-name.png" alt={s?.companyName ?? "Company Name"} style={{ height: "24px", width: "auto", maxWidth: "280px", objectFit: "contain", display: "block", marginBottom: "4px" }} />
          <div>{(s?.address ?? "").replace(/\s*-\s*(\d{3})\s?(\d{3})\s*$/, " - $1$2")}</div>
          <div>CIN: {s?.cin}</div>
        </div>
      </div>
      {title && <div className="doc-title">{title}</div>}
      {children}
    </>
  );
}

/** Page border in the logo colours and a faint logo in the middle. Place it inside the .doc or .report-sheet element. */
export function PageDecor({ landscape }: { landscape?: boolean } = {}) {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const doc = frame.current?.parentElement;
    if (!doc || doc.classList.contains("client-sheet") || doc.classList.contains("report-sheet")) return; // multi-page documents
    const fit = () => {
      const a4 = (doc.offsetWidth * 297) / 210;
      const height = doc.offsetHeight;
      if (height > a4 + 1 && height <= a4 * 1.3) doc.style.zoom = String(a4 / height);
    };
    const reset = () => { doc.style.zoom = ""; };
    window.addEventListener("beforeprint", fit);
    window.addEventListener("afterprint", reset);
    return () => {
      window.removeEventListener("beforeprint", fit);
      window.removeEventListener("afterprint", reset);
    };
  }, []);
  return (
    <>
      {/* No paper margin = the browser has nowhere to print the web address, date or title.
          Only while a document is open; the margin is rebuilt as padding in styles.css. */}
      <style>{`@page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 0; }`}</style>
      <div ref={frame} className="doc-frame" aria-hidden="true" />
      <img className="doc-watermark" src="/logo-transparent.png" alt="" aria-hidden="true" />
    </>
  );
}

/** One line above the customer details of an invoice. */
export function DsaLine({ name, code }: { name: string; code?: string }) {
  return (
    <div className="meta">
      <div>DSA Name: <b>{name}</b></div>
      <div>DSA Code: <b>{code}</b></div>
    </div>
  );
}

/** Company account for customer payments, with labels and values in two aligned columns. */
export function BankDetails() {
  const s = useQuery(api.settings.get);
  const rows = [
    ["Bank", s?.bankName],
    ["Branch", s?.bankBranch],
    ["A/c No", s?.bankAccountNo],
    ["IFSC", s?.bankIfsc],
    ["PAN No", "AYYPK6948B"],
    ["GST / SGST No", "NIL"],
  ];
  return (
    <div style={{ whiteSpace: "nowrap" }}>
      <b>BANK DETAILS</b>
      <div>All Payment / NEFT / RTGS / GPay</div>
      <div style={{ display: "grid", gridTemplateColumns: "max-content max-content", columnGap: 10 }}>
        {rows.map(([label, value]) => (
          <Fragment key={label}>
            <span>{label}</span>
            <span>: {value}</span>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

export function SignBlock({ showESign = false, signer, gap = "auto" }: {
  showESign?: boolean;
  /** Name printed under the customer signature line. */
  signer?: string;
  /** Space above the block; "auto" pushes it to the bottom of the page. */
  gap?: number | "auto";
} = {}) {
  const s = useQuery(api.settings.get);
  const hasESign = showESign && Boolean(s?.eSignature) && s?.eSignEnabled !== false;

  return (
    <div className="sign" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: gap, paddingTop: "24px" }}>
      <div>
        <div style={{ height: 42 }} />
        <div style={{ borderTop: "1px dashed #777", paddingTop: "4px", fontSize: "0.85rem", fontWeight: 600 }}>
          CUSTOMER SIGNATURE
        </div>
        {signer && <div style={{ fontSize: "0.8rem", color: "#333" }}>{signer}</div>}
      </div>
      <div style={{ textAlign: "right", minWidth: 210 }}>
        <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--c-primary-dark, #205448)" }}>
          {s?.companyName}
        </div>

        {hasESign && s?.eSignature ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", margin: "4px 0 2px" }}>
            <img
              src={s.eSignature}
              alt="Director e-Signature"
              style={{ maxHeight: 48, maxWidth: 160, objectFit: "contain", display: "block" }}
            />
            <span style={{ fontSize: "8.5px", color: "var(--green-primary, #205448)", letterSpacing: "0.5px", fontWeight: 700, textTransform: "uppercase" }}>
              ✓ Digitally Signed
            </span>
          </div>
        ) : (
          <div style={{ height: 48 }} />
        )}

        <div style={{ borderTop: "1px dashed #777", paddingTop: "4px", fontSize: "0.85rem", fontWeight: 600 }}>
          DIRECTOR
        </div>
        <div style={{ fontSize: "0.8rem", color: "#333" }}>
          [ {s?.directorName} ]
        </div>
      </div>
    </div>
  );
}
