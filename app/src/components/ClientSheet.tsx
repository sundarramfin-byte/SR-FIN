import { useState } from "react";
import { Modal, useToast } from "./ui";
import { Letterhead, PageDecor, SignBlock } from "./Letterhead";
import { DownloadPdfButton } from "./DownloadPdfButton";
import { ageFrom, fmtDate, today } from "../lib/format";
import { shareInvoicePdf } from "../lib/pdf";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { companyFields, coEmploymentFields, directorFields, officeBusinessFields } from "../lib/formConfig";
import type { FieldDef } from "../lib/formConfig";
import { THAWA_NAME } from "../lib/payoutBank";

type Sec = Record<string, string>;

const money = (v?: string | number) => {
  const n = Number(v);
  return v === undefined || v === "" || isNaN(n) ? "" : `₹ ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
/** 1969-02-04 or 04-02-1969 -> 4/2/1969 */
const dob = (v?: string) => {
  const iso = (v ?? "").match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return `${Number(iso[3])}/${Number(iso[2])}/${iso[1]}`;
  const m = (v ?? "").match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  return m ? `${Number(m[1])}/${Number(m[2])}/${m[3]}` : v ?? "";
};
const join = (...p: (string | undefined)[]) => p.map((x) => x?.trim()).filter(Boolean).join(", ");
const address = (a: Sec) => join(a.doorNo, a.villaFlat, a.street, a.village, a.taluk, a.district);
const years = (v?: string) => (v ? `${v} YEARS` : "");

type Row = [label: string, value?: string | null];

/** One section of the sheet: a bold heading over its table, kept together on one page. */
function Block({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <section className="cs-sec">
      <h3 className="cs-title">{title}</h3>
      <table className="cs">
        <tbody>
          {rows.map(([label, value], i) => (
            <tr key={i}>
              <td className="lb">{label}</td>
              <td className="vl">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** "Client Information Sheet" – the printed application summary. Fills from the form as it stands on screen. */
export default function ClientSheet({ onClose, srNo, type, name, cell, company, applicant, currentAddress, permanentAddress, employment, coApplicants, references, loanRequirement, existingLoans, companyD, officeDetails, coEmployment, directors, loanFiles }: {
  onClose: () => void;
  srNo?: string;
  name: string; cell: string; type: string; company: boolean;
  applicant: Sec; currentAddress: Sec; permanentAddress: Sec; employment: Sec;
  coApplicants: Sec[]; references: Sec[]; loanRequirement: Sec; existingLoans: Sec[];
  companyD: Sec; officeDetails: Sec; coEmployment: Sec; directors: Sec[];
  loanFiles: { _id: string; channel: string; bankName?: string; fileNo?: string; dsaCode?: string }[];
}) {
  const s = useQuery(api.settings.get);
  // DSA name and code follow the loan file (channel + bank) chosen here, and can still be typed over
  const dsaFor = (f?: { channel: string }) =>
    f?.channel === "THAWA" ? THAWA_NAME : f?.channel === "ANDRO MEDA" ? "ANDRO MEDA" : s?.companyName ?? "SUNDAR RAM FIN CONSULTANCY PVT LTD";
  const [fileId, setFileId] = useState(loanFiles.find((l) => l.dsaCode)?._id ?? loanFiles[0]?._id ?? "");
  const file = loanFiles.find((l) => l._id === fileId);
  const [dsaNameEdit, setDsaNameEdit] = useState<string | null>(null);
  const [dsaCodeEdit, setDsaCodeEdit] = useState<string | null>(null);
  const dsaName = dsaNameEdit ?? dsaFor(file);
  const dsaCode = dsaCodeEdit ?? file?.dsaCode ?? "";
  const pick = (id: string) => { setFileId(id); setDsaNameEdit(null); setDsaCodeEdit(null); };
  const generic = (fields: FieldDef[], data: Sec): Row[] =>
    fields.filter((f) => data[f.key]).map((f): Row => [
      f.label,
      f.type === "date" ? dob(data[f.key]) : f.type === "number" && /income|cost/i.test(f.key) ? money(data[f.key]) : data[f.key],
    ]);
  const hasRows = (r: Row[]) => r.length > 0;
  const co = coApplicants[0] ?? {};
  const r1 = references[0] ?? {};
  const r2 = references[1] ?? {};
  const sum = (rows: Sec[], k: string) => rows.reduce((t, x) => t + (Number(x[k]) || 0), 0);
  const cards = existingLoans.filter((l) => /credit/i.test(l.loanType ?? ""));
  const loans = existingLoans.filter((l) => !/credit/i.test(l.loanType ?? ""));
  const ref = (r: Sec): Row[] => [
    ["REFERENCE (FRIEND) NAME", r.name],
    ["PHONE NO", r.phone],
    ["ADDRESS", r.address],
    ["REFERENCE (RELATION) NAME", r.relation],
  ];
  const mail = (v?: string) => v ?? "";
  const toast = useToast();
  const [signMode, setSignMode] = useState<"esign" | "physical">("esign");
  const [sharing, setSharing] = useState(false);
  const filename = `ClientSheet-${srNo ?? name}.pdf`.replace(/[^\w.-]+/g, "-");
  async function share() {
    const doc = document.querySelector<HTMLElement>(".modal .print-area .doc");
    if (!doc) return;
    setSharing(true);
    try {
      const res = await shareInvoicePdf(doc, filename, name || "Customer", srNo ?? "", cell, "Client Information Sheet", 2);
      if (res.method === "download_and_whatsapp") toast.ok("PDF downloaded – attach it in WhatsApp");
    } catch (e) {
      toast.err(e);
    } finally {
      setSharing(false);
    }
  }

  return (
    <Modal title="Client information sheet" onClose={onClose}
      actions={
        <>
          <div className="btn-group" style={{ display: "inline-flex", borderRadius: 6, overflow: "hidden", border: "1px solid var(--c-border)" }}>
            <button type="button" className={`btn sm ${signMode === "esign" ? "primary" : "secondary"}`} style={{ borderRadius: 0 }}
              title="Stamps the Director's e-signature" onClick={() => setSignMode("esign")}>
              🖋️ e-Sign
            </button>
            <button type="button" className={`btn sm ${signMode === "physical" ? "primary" : "secondary"}`} style={{ borderRadius: 0 }}
              title="Leaves the signature blank for a pen signature" onClick={() => setSignMode("physical")}>
              📝 Blank Sign
            </button>
          </div>
          <DownloadPdfButton filename={filename} maxPages={2} />
          <button type="button" className="btn sm" disabled={sharing} onClick={share}>💬 {sharing ? "Preparing…" : "WhatsApp"}</button>
          <button className="btn secondary sm" onClick={() => window.print()}>🖨️ Print</button>
        </>
      }>
      <div className="no-print" style={{ padding: "14px 20px", display: "flex", gap: 12, flexWrap: "wrap", background: "#fff", borderBottom: "1px solid var(--border)" }}>
        <label className="f" style={{ flex: "1 1 240px" }}>
          <span className="lbl">DSA / loan file</span>
          <select value={fileId} onChange={(e) => pick(e.target.value)}>
            {loanFiles.length === 0 && <option value="">No loan file yet</option>}
            {loanFiles.map((l) => <option key={l._id} value={l._id}>{[l.channel, l.bankName, l.fileNo].filter(Boolean).join(" – ")}</option>)}
          </select>
        </label>
        <label className="f" style={{ flex: "1 1 240px" }}>
          <span className="lbl">DSA name</span>
          <input value={dsaName} onChange={(e) => setDsaNameEdit(e.target.value)} />
        </label>
        <label className="f" style={{ flex: "1 1 200px" }}>
          <span className="lbl">DSA code</span>
          <input value={dsaCode} onChange={(e) => setDsaCodeEdit(e.target.value)} />
        </label>
      </div>
      <div className="print-area">
        <div className="doc client-sheet">
          <PageDecor />
          <Letterhead title="CLIENT INFORMATION SHEET">
            <div className="meta">
              <div>DSA Name: <b>{dsaName}</b></div>
              <div>DSA Code: <b>{dsaCode}</b></div>
            </div>
            <div className="meta">
              <div>Customer: <b>{srNo}</b><br />Applicant: <b>{name}</b><br />Contact: <b>{cell}</b></div>
              <div style={{ textAlign: "right" }}>Date: <b>{fmtDate(today())}</b><br />Customer Type: <b>{type}</b><br />Loan File: <b>{file?.fileNo || "—"}</b></div>
            </div>
          </Letterhead>
          <Block title="Loan Requirement" rows={[
            ["Purchase Cost", money(loanRequirement.purchaseCost)],
            ["Take Over", money(loanRequirement.takeOver || "0")],
            ["Top-up", money(loanRequirement.topUp || "0")],
            ["LOAN AMOUNT", money(loanRequirement.loanAmount)],
            ["TENURE", years(loanRequirement.tenure)],
            ["Type of loan", loanRequirement.loanType],
          ]} />
          <Block title="Applicant Details" rows={[
            ["APPLICANT NAME", name],
            ["FATHER NAME", applicant.father],
            ["MOTHER NAME", applicant.mother],
            ["DOB", dob(applicant.dob)],
            ["AGE", applicant.age || ageFrom(applicant.dob ?? "")],
            ["QUALIFICATION", applicant.qualification],
            ["SINGLE OR MARRIED", applicant.marital],
            ["SPOUSE NAME", applicant.spouse || applicant.husband],
            ["PERSONAL MAIL ID", mail(applicant.personalMail)],
            ["PAN NO", applicant.pan],
            ["Aadhaar", applicant.aadhaar],
            ["CONTACT NO", cell],
            ["CURRENT ADDRESS PROOF", currentAddress.proof],
            ["CURRENT ADDRESS", address(currentAddress)],
            ["PIN CODE", currentAddress.pin],
            ["LANDMARK", currentAddress.landmark],
            ["YEARS AT CURRENT RESIDENCE", years(currentAddress.yearsAtResidence)],
            ["TOTAL YEARS IN CITY", years(currentAddress.totalYearsInCity)],
            ["RENT OR OWN", currentAddress.rentOrOwn],
            ["PERMANENT ADDRESS PROOF", permanentAddress.proof],
            ["PERMANENT ADDRESS", join(address(permanentAddress), permanentAddress.pin)],
          ]} />
          {!company && (
            <Block title="Employment Details" rows={[
              ["OFFICE NAME", employment.officeName],
              ["CURRENT ADDRESS", employment.officeAddress],
              ["MAIL ID", mail(employment.officeEmail)],
              ["CONTACT NO", employment.officeContact],
              ["TOTAL YEARS IN CURRENT JOB", years(employment.yearsInJob)],
              ["TOTAL EXPERIENCE", years(employment.totalExperience)],
            ]} />
          )}
          {company && (
            <>
              {hasRows(generic(companyFields, companyD)) && <Block title="Business Details" rows={generic(companyFields, companyD)} />}
              {hasRows(generic(officeBusinessFields, officeDetails)) && <Block title="Office / Business Details" rows={generic(officeBusinessFields, officeDetails)} />}
              {hasRows(generic(coEmploymentFields, coEmployment)) && <Block title="Co-applicant Employment / Business" rows={generic(coEmploymentFields, coEmployment)} />}
              {directors.map((d, i) => hasRows(generic(directorFields, d)) && (
                <Block key={i} title={`Director ${i + 1} Details`} rows={generic(directorFields, d)} />
              ))}
            </>
          )}
          <Block title="Co-applicant Details" rows={[
            ["CO-APPLICANT NAME", co.name],
            ["HUSBAND NAME", co.husband || co.spouse],
            ["FATHER NAME", co.father],
            ["MOTHER NAME", co.mother],
            ["DOB", dob(co.dob)],
            ["AGE", co.age || ageFrom(co.dob ?? "")],
            ["QUALIFICATION", co.qualification],
            ["SINGLE OR MARRIED", co.marital],
            ["CONTACT NO", co.mobile],
            ["PERSONAL MAIL ID", mail(co.personalMail)],
            ["ADDRESS", co.permanentAddress || address(co)],
            ["PIN CODE", co.pin],
            ["LANDMARK", co.landmark],
          ]} />
          <Block title="Reference 1" rows={ref(r1)} />
          <Block title="Reference 2" rows={ref(r2)} />
          <Block title="Existing Obligations" rows={[
            ["OBLIGATION", sum(existingLoans, "emi") ? money(sum(existingLoans, "emi")) : ""],
            ["CREDIT CARD", cards.length ? money(sum(cards, "outstanding")) : ""],
            ["LOANS", loans.length ? money(sum(loans, "outstanding")) : ""],
          ]} />
          <div className="cs-declare">
            <b>DECLARATION:</b><br />
            I / We hereby declare that the information furnished above is true and correct to the best of my / our knowledge,
            and I / we authorise {s?.companyName ?? "the company"} to verify the same and to share it with banks / financial
            institutions for the purpose of processing my / our loan application.
          </div>
          <SignBlock showESign={signMode === "esign"} signer={name} gap={20} />
        </div>
      </div>
    </Modal>
  );
}
