import { Modal } from "./ui";
import { Letterhead } from "./Letterhead";
import { ageFrom } from "../lib/format";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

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

type Row = [no: string | null, label: string, value?: string | null];

function Block({ rows }: { rows: Row[] }) {
  return (
    <table className="cs">
      <tbody>
        {rows.map(([no, label, value], i) => (
          <tr key={i}>
            <td className="no">{no}</td>
            <td className="lb">{label}</td>
            <td className="vl">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** "Client Information Sheet" – the printed application summary. Fills from the form as it stands on screen. */
export default function ClientSheet({ onClose, name, cell, type, applicant, currentAddress, permanentAddress, employment, coApplicants, references, loanRequirement, existingLoans, dsaCode }: {
  onClose: () => void;
  srNo?: string;
  name: string; cell: string; type: string;
  applicant: Sec; currentAddress: Sec; permanentAddress: Sec; employment: Sec;
  coApplicants: Sec[]; references: Sec[]; loanRequirement: Sec; existingLoans: Sec[];
  dsaCode?: string;
}) {
  const s = useQuery(api.settings.get);
  const co = coApplicants[0] ?? {};
  const r1 = references[0] ?? {};
  const r2 = references[1] ?? {};
  const sum = (rows: Sec[], k: string) => rows.reduce((t, x) => t + (Number(x[k]) || 0), 0);
  const cards = existingLoans.filter((l) => /credit/i.test(l.loanType ?? ""));
  const loans = existingLoans.filter((l) => !/credit/i.test(l.loanType ?? ""));
  const ref = (r: Sec): Row[] => [
    [null, "REFERENCE (FRIEND) NAME", r.name],
    [null, "PHONE NO", r.phone],
    [null, "ADDRESS", r.address],
    [null, "REFERENCE (RELATION) NAME", r.relation],
  ];
  const mail = (v?: string) => v ?? "";

  return (
    <Modal title="Client information sheet" onClose={onClose}
      actions={<button className="btn secondary sm" onClick={() => window.print()}>Print / Save PDF</button>}>
      <div className="print-area">
        <div className="doc client-sheet">
          <Letterhead />
          <table className="cs head">
            <tbody>
              <tr><td className="lb">DSA NAME</td><td className="vl">{s?.companyName ?? "SUNDAR RAM FIN CONSULTANCY PVT LTD"}</td></tr>
              <tr><td className="lb">DSA CODE</td><td className="vl">{dsaCode ?? ""}</td></tr>
            </tbody>
          </table>
          <div className="cs-title">Client Information Sheet</div>
          <Block rows={[
            [null, "Purchase Cost", money(loanRequirement.purchaseCost)],
            [null, "Take Over", money(loanRequirement.takeOver || "0")],
            [null, "Top-up", money(loanRequirement.topUp || "0")],
            [null, "LOAN AMOUNT", money(loanRequirement.loanAmount)],
            [null, "TENURE", years(loanRequirement.tenure)],
            [null, "Type of loan", loanRequirement.loanType],
          ]} />
          <Block rows={[
            ["1", "APPLICANT NAME", name],
            ["2", "FATHER NAME", applicant.father],
            ["3", "MOTHER NAME", applicant.mother],
            ["4", "DOB", dob(applicant.dob)],
            ["5", "AGE", applicant.age || ageFrom(applicant.dob ?? "")],
            ["6", "QUALIFICATION", applicant.qualification],
            ["7", "SINGLE OR MARRIED", applicant.marital],
            ["8", "SPOUSE NAME", applicant.spouse || applicant.husband],
            ["9", "PERSONAL MAIL ID", mail(applicant.personalMail)],
            [null, "PAN NO", applicant.pan],
            [null, "Aadhaar", applicant.aadhaar],
            ["11", "CONTACT NO", cell],
            ["12", "CURRENT ADDRESS PROOF", currentAddress.proof],
            ["13", "CURRENT ADDRESS", address(currentAddress)],
            ["14", "PIN CODE", currentAddress.pin],
            ["15", "LANDMARK", currentAddress.landmark],
            ["16", "YEARS AT CURRENT RESIDENCE", years(currentAddress.yearsAtResidence)],
            ["17", "TOTAL YEARS IN CITY", years(currentAddress.totalYearsInCity)],
            ["18", "RENT OR OWN", currentAddress.rentOrOwn],
            ["19", "PERMANENT ADDRESS PROOF", permanentAddress.proof],
            ["20", "PERMANENT ADDRESS", join(address(permanentAddress), permanentAddress.pin)],
          ]} />
          {type !== "Self Employed" && (
            <Block rows={[
              ["21", "OFFICE NAME", employment.officeName],
              ["22", "CURRENT ADDRESS", employment.officeAddress],
              [null, "MAIL ID", mail(employment.officeEmail)],
              [null, "CONTACT NO", employment.officeContact],
              ["23", "TOTAL YEARS IN CURRENT JOB", years(employment.yearsInJob)],
              ["24", "TOTAL EXPERIENCE", years(employment.totalExperience)],
            ]} />
          )}
          <Block rows={[
            ["25", "CO-APPLICANT NAME", co.name],
            [null, "HUSBAND NAME", co.husband || co.spouse],
            ["26", "FATHER NAME", co.father],
            ["27", "MOTHER NAME", co.mother],
            ["28", "DOB", dob(co.dob)],
            ["29", "AGE", co.age || ageFrom(co.dob ?? "")],
            ["30", "QUALIFICATION", co.qualification],
            ["31", "SINGLE OR MARRIED", co.marital],
            ["32", "CONTACT NO", co.mobile],
            ["33", "PERSONAL MAIL ID", mail(co.personalMail)],
            ["34", "ADDRESS", co.permanentAddress || address(co)],
            ["35", "PIN CODE", co.pin],
            ["36", "LANDMARK", co.landmark],
          ]} />
          <Block rows={ref(r1).map((r, i): Row => (i === 0 ? ["37", r[1], r[2]] : r))} />
          <Block rows={ref(r2).map((r, i): Row => (i === 0 ? ["38", r[1], r[2]] : r))} />
          <Block rows={[
            ["39", "OBLIGATION", sum(existingLoans, "emi") ? money(sum(existingLoans, "emi")) : ""],
            ["40", "CREDIT CARD", cards.length ? money(sum(cards, "outstanding")) : ""],
            ["41", "LOANS", loans.length ? money(sum(loans, "outstanding")) : ""],
          ]} />
        </div>
      </div>
    </Modal>
  );
}
