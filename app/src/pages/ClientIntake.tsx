import { useContext, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Block, EditableText, FormEditing, fixedTitle } from "../components/FormEditing";
import { DateInput } from "../components/ui";
import { ageFrom } from "../lib/format";
import type { FieldDef } from "../lib/formConfig";
import { DEFAULT_TEXT, sectionFields, sectionHidden, sectionTitle } from "../lib/formLayout";
import type { FormLayout, SectionKey } from "../lib/formLayout";

type Sec = Record<string, string>;
type CType = "Salaried" | "Self Employed" | "NRI";

function Grid({ fields, value, onChange }: { fields: FieldDef[]; value: Sec; onChange: (v: Sec) => void }) {
  const set = (k: string, val: string) => {
    const next = { ...value, [k]: val };
    if (k === "dob") next.age = ageFrom(val);
    if (k === "incorporationDate") next.yearsInBusiness = ageFrom(val);
    if (k === "aadhaar") next.aadhaar = (val.replace(/\D/g, "").slice(0, 12).match(/.{1,4}/g) ?? []).join(" ");
    if (k === "monthlyIncome" && fields.some((x) => x.key === "annualIncome" && x.type === "computed")) {
      next.annualIncome = val && !isNaN(Number(val)) ? String(Number(val) * 12) : "";
    }
    onChange(next);
  };
  return (
    <div className="grid">
      {fields.map((fd) => (
        <label key={fd.key} className={`f ${fd.wide ? "wide" : ""}`}>
          <span className="lbl">{fd.label}</span>
          {fd.type === "select" ? (
            <select value={value[fd.key] ?? ""} onChange={(e) => set(fd.key, e.target.value)}>
              <option value="">— Select —</option>
              {fd.options!.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : fd.type === "date" ? (
            <DateInput value={value[fd.key] ?? ""} onChange={(v) => set(fd.key, v)} />
          ) : fd.type === "textarea" ? (
            <textarea rows={3} value={value[fd.key] ?? ""} onChange={(e) => set(fd.key, e.target.value)} />
          ) : (
            <input
              className={fd.type === "computed" ? "computed" : ""}
              readOnly={fd.type === "computed"}
              type={fd.type === "number" ? "number" : "text"}
              value={value[fd.key] ?? ""}
              onChange={(e) => set(fd.key, e.target.value)}
              placeholder={fd.type === "computed" ? "Auto-computed" : ""}
            />
          )}
        </label>
      ))}
    </div>
  );
}

/** Proprietorship: up to 2. Pvt Ltd, Partnership (or not chosen yet): up to 4. */
const directorLimit = (businessType?: string) => (businessType === "Proprietor" ? 2 : 4);

const clean = (s: Sec) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== ""));
const cleanList = (l: Sec[]) => l.map(clean).filter((x) => Object.keys(x).length > 0);

export default function ClientIntake() {
  const submit = useMutation(api.customers.submitApplication);
  const settings = useQuery(api.settings.get);
  // the editor page passes its unsaved draft; clients get the saved layout
  const editing = useContext(FormEditing);
  const saved = useQuery(api.formLayout.get) as FormLayout | undefined;
  const layout = editing?.layout ?? saved;

  const [type, setType] = useState<CType>("Salaried");
  const [name, setName] = useState("");
  const [cell, setCell] = useState("");
  const [applicant, setApplicant] = useState<Sec>({});
  const [currentAddress, setCurrent] = useState<Sec>({});
  const [permanentAddress, setPermanent] = useState<Sec>({});
  const [sameAsCurrent, setSameAsCurrent] = useState(false);
  const [employment, setEmployment] = useState<Sec>({});
  const [companyD, setCompany] = useState<Sec>({});
  const [nriOffice, setNri] = useState<Sec>({});
  const [property, setProperty] = useState<Sec>({});
  const [coApplicants, setCo] = useState<Sec[]>([]);
  const [officeDetails, setOffice] = useState<Sec>({});
  const [coEmployment, setCoEmp] = useState<Sec>({});
  const [loanRequirement, setLoanReq] = useState<Sec>({ purpose: "Own Use" });
  const [existingLoans, setLoans] = useState<Sec[]>([]);
  const [directors, setDirectors] = useState<Sec[]>([]);
  const [references, setRefs] = useState<Sec[]>([{}, {}]);
  const [referredBy, setReferredBy] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submittedSrNo, setSubmittedSrNo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isCompany = type === "Self Employed";
  const maxDirectors = directorLimit(companyD.companyType);
  const directorCount = Number(companyD.noOfDirectors) || 0;

  function changeCompany(next: Sec) {
    const limit = directorLimit(next.companyType);
    // switching to a type with a lower limit brings the number down with it
    if (Number(next.noOfDirectors) > limit) next = { ...next, noOfDirectors: String(limit) };
    setCompany(next);
  }

  // if the editor has hidden the number question, directors are added by hand instead
  const countAsked = !!layout && !sectionHidden(layout, "company") && !layout.sections.company?.fields?.noOfDirectors?.hidden;
  // entries beyond the chosen number are kept, so lowering and raising it again loses nothing
  const shownDirectors = countAsked ? Array.from({ length: directorCount }, (_, i) => directors[i] ?? {}) : directors;
  const setDirector = (i: number, v: Sec) =>
    setDirectors(Array.from({ length: Math.max(directors.length, i + 1) }, (_, j) => (j === i ? v : directors[j] ?? {})));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editing) return;
    setError(null);

    const cleanCell = cell.replace(/\D/g, "");
    if (!name.trim()) {
      setError("Please enter your full name / applicant name.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (cleanCell.length !== 10) {
      setError("Please enter a valid 10-digit mobile number.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setSubmitting(true);
    try {
      const perm = sameAsCurrent ? currentAddress : permanentAddress;
      const res = await submit({
        name: name.trim(),
        cell: cleanCell,
        customerType: type,
        referredBy: referredBy || undefined,
        applicant: clean(applicant),
        currentAddress: clean(currentAddress),
        permanentAddress: clean(perm),
        employment: isCompany ? undefined : clean(employment),
        company: isCompany ? clean(companyD) : undefined,
        officeDetails: isCompany ? clean(officeDetails) : undefined,
        coEmployment: clean(coEmployment),
        loanRequirement: clean(loanRequirement),
        existingLoans: cleanList(existingLoans),
        property: clean(property),
        coApplicants: cleanList(coApplicants),
        directors: isCompany ? cleanList(shownDirectors) : undefined,
        references: cleanList(references),
      });

      setSubmittedSrNo(res.srNo);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setError(err?.message || "Failed to submit application. Please check your details.");
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedSrNo) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--c-bg)", padding: "40px 16px", display: "flex", justifyContent: "center", alignItems: "center" }}>
        <div className="card" style={{ maxWidth: 640, width: "100%", textAlign: "center", padding: "40px 24px" }}>
          <img src="/logo.png" alt="Company Logo" style={{ height: 60, width: "auto", objectFit: "contain", margin: "0 auto 10px", display: "block" }} />
          <img
            src="/sundar-name.png"
            alt={settings?.companyName ?? "SUNDAR RAM FIN CONSULTANCY PVT LTD"}
            style={{
              height: 40,
              width: "auto",
              maxWidth: "min(340px, 90%)",
              objectFit: "contain",
              margin: "0 auto 16px",
              display: "block",
            }}
          />
          <div style={{ width: 56, height: 56, borderRadius: "50%", background: "var(--c-primary-light)", color: "var(--c-primary-dark)", fontSize: 28, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px" }}>
            ✓
          </div>
          <h1 style={{ color: "var(--c-primary-dark)", marginBottom: 8, fontSize: "1.75rem" }}>Application Submitted!</h1>
          <p style={{ color: "var(--c-text-muted)", marginBottom: 20 }}>
            Thank you, <b>{name}</b>. Your loan application has been received successfully.
          </p>

          <div style={{ background: "var(--c-primary-light)", border: "1px solid var(--c-primary-mid)", borderRadius: 8, padding: 16, marginBottom: 24 }}>
            <span style={{ fontSize: "0.85rem", textTransform: "uppercase", letterSpacing: 1, color: "var(--c-text-muted)" }}>Your Application Reference No</span>
            <div style={{ fontSize: "1.6rem", fontWeight: "bold", color: "var(--c-primary-dark)", marginTop: 4 }}>
              {submittedSrNo}
            </div>
          </div>

          <p style={{ fontSize: "0.95rem", lineHeight: 1.6, color: "var(--c-text)", marginBottom: 24 }}>
            Our loan consultancy team at <b>{settings?.companyName ?? "SUNDAR RAM FIN CONSULTANCY [P] LTD"}</b> will review your details and contact you at <b>{cell}</b> shortly.
          </p>

          <div style={{ fontSize: "0.85rem", color: "var(--c-text-muted)", borderTop: "1px solid var(--c-border)", paddingTop: 16 }}>
            For any immediate assistance, reach us at: <b>8056148198 / 9790896475</b> or <b>bskannan1966@gmail.com</b>
          </div>
        </div>
      </div>
    );
  }

  // wait for the saved layout so clients never see hidden questions flash up
  if (!layout) return <div className="empty">Loading…</div>;

  const visible = (key: SectionKey) => !sectionHidden(layout, key);
  // the editor also draws hidden sections, so they can be switched back on
  const shown = (key: SectionKey) => !!editing || visible(key);
  const fields = (key: SectionKey) => sectionFields(layout, key)
    .filter((f) => !(key === "applicant" && f.key === "officialMail" && !isCompany));
  const title = (key: SectionKey) => sectionTitle(layout, key);
  const employmentKey: SectionKey = type === "NRI" ? "nriEmployment" : "employment";

  // number the leading sections, skipping any that are hidden (1 = type, 2 = contact)
  const numbered: SectionKey[] = isCompany
    ? ["company", "officeBusiness", "applicant", "currentAddress", "permanentAddress"]
    : ["applicant", employmentKey, "currentAddress", "permanentAddress"];
  const heading = (key: SectionKey) => (visible(key) ? `${numbered.filter(visible).indexOf(key) + 3}. ${title(key)}` : title(key));

  const contact = layout.sections.contact?.fields;
  const nameLabel = contact?.name?.label?.trim() || (isCompany ? "Company / Applicant Name" : "Applicant Full Name");
  const cellLabel = contact?.cell?.label?.trim() || "Mobile Contact No (10 Digits)";
  const Form = editing ? "div" : "form";

  const companyQuestions = fields("company").map((f): FieldDef =>
    f.key === "noOfDirectors"
      ? { ...f, label: `${f.label} (max ${maxDirectors})`, type: "select", options: Array.from({ length: maxDirectors }, (_, i) => String(i + 1)) }
      : f,
  );

  return (
    <div style={editing ? undefined : { minHeight: "100vh", background: "var(--c-bg)", padding: "24px 16px" }}>
      <div style={{ maxWidth: 860, margin: "0 auto" }}>
        {/* Header */}
        <div className="card" style={{ textAlign: "center", marginBottom: 20, padding: "26px 20px" }}>
          <img
            src="/logo.png"
            alt="Company Logo"
            style={{ height: 68, width: "auto", objectFit: "contain", margin: "0 auto 10px", display: "block" }}
          />
          <img
            src="/sundar-name.png"
            alt={settings?.companyName ?? "SUNDAR RAM FIN CONSULTANCY PVT LTD"}
            style={{
              height: 48,
              width: "auto",
              maxWidth: "min(380px, 92%)",
              objectFit: "contain",
              margin: "0 auto 8px",
              display: "block",
            }}
          />
          <div style={{ fontSize: "0.85rem", color: "var(--c-text-muted)", marginTop: 4 }}>
            CIN: {settings?.cin ?? "U66190TN2023PTC160827"} | Madipakkam, Chennai - 600091
          </div>
          <EditableText
            items={[
              { key: "title", label: "Form heading", placeholder: DEFAULT_TEXT.title },
              { key: "subtitle", label: "Instructions under the heading", placeholder: DEFAULT_TEXT.subtitle },
            ]}
          >
            <h2 style={{ fontSize: "1.15rem", marginTop: 14, color: "var(--c-text)", fontWeight: 650 }}>
              {layout.title?.trim() || DEFAULT_TEXT.title}
            </h2>
            <p style={{ fontSize: "0.85rem", color: "var(--c-text-muted)", margin: "4px 0 0" }}>
              {layout.subtitle?.trim() || DEFAULT_TEXT.subtitle}
            </p>
          </EditableText>
        </div>

        {error && (
          <div className="card" style={{ background: "#FEE4E2", border: "1px solid var(--c-danger)", color: "var(--c-danger)", marginBottom: 20, padding: 14 }}>
            ⚠️ {error}
          </div>
        )}

        <Form onSubmit={editing ? undefined : handleSubmit}>
          {/* Customer Type Selector */}
          <Block id="applicationType" heading={`1. ${fixedTitle(layout, "applicationType")}`}>
            <div className="btn-group" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {(["Salaried", "Self Employed", "NRI"] as CType[]).map((t) => (
                <button
                  type="button"
                  key={t}
                  className={`btn ${type === t ? "primary" : "secondary"}`}
                  style={{ flex: 1, minWidth: 140, padding: "10px 16px" }}
                  onClick={() => setType(t)}
                >
                  {t === "Salaried" && "💼 "}
                  {t === "Self Employed" && "🏢 "}
                  {t === "NRI" && "✈️ "}
                  {t}
                </button>
              ))}
            </div>
          </Block>

          {/* Basic Customer Profile */}
          <Block id="contact" heading={`2. ${fixedTitle(layout, "contact")}`}>
            <div className="grid">
              <label className="f">
                <span className="lbl">{nameLabel} *</span>
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full Name as per Aadhaar / PAN" />
              </label>
              <label className="f">
                <span className="lbl">{cellLabel} *</span>
                <input
                  required
                  inputMode="numeric"
                  maxLength={10}
                  value={cell}
                  onChange={(e) => setCell(e.target.value.replace(/\D/g, ""))}
                  placeholder="e.g. 9876543210"
                />
              </label>
              {!contact?.referredBy?.hidden && (
                <label className="f">
                  <span className="lbl">{contact?.referredBy?.label?.trim() || "Referred By (Optional)"}</span>
                  <select value={referredBy} onChange={(e) => setReferredBy(e.target.value)}>
                    <option value="">— Select source —</option>
                    <option value="Website">Website</option>
                    <option value="Broker">Broker / DSA</option>
                    <option value="sulaka.com">sulaka.com</option>
                    <option value="Connector">Connector</option>
                    <option value="Builder Reference">Builder Reference</option>
                    <option value="Friend/Family">Friend / Family</option>
                  </select>
                </label>
              )}
            </div>
          </Block>

          {shown("loanRequirement") && (
            <Block id="loanRequirement" heading={title("loanRequirement")}>
              <Grid fields={fields("loanRequirement")} value={loanRequirement} onChange={setLoanReq} />
            </Block>
          )}

          {isCompany && (
            <>
              {shown("company") && (
                <Block id="company" heading={heading("company")}>
                  <Grid fields={companyQuestions} value={companyD} onChange={changeCompany} />
                </Block>
              )}
              {shown("officeBusiness") && (
                <Block id="officeBusiness" heading={heading("officeBusiness")}>
                  <Grid fields={fields("officeBusiness")} value={officeDetails} onChange={setOffice} />
                </Block>
              )}
            </>
          )}

          {shown("applicant") && (
            <Block id="applicant" heading={heading("applicant")}>
              <Grid fields={fields("applicant")} value={applicant} onChange={setApplicant} />
            </Block>
          )}

          {!isCompany && shown(employmentKey) && (
            <Block key={employmentKey} id={employmentKey} heading={heading(employmentKey)}>
              <Grid fields={fields(employmentKey)} value={employment} onChange={setEmployment} />
            </Block>
          )}

          {shown("currentAddress") && (
            <Block id="currentAddress" heading={heading("currentAddress")}>
              <Grid fields={fields("currentAddress")} value={currentAddress} onChange={setCurrent} />
            </Block>
          )}

          {shown("permanentAddress") && (
            <Block
              id="permanentAddress"
              heading={heading("permanentAddress")}
              action={
                <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: "0.88rem", userSelect: "none" }}>
                  <input
                    type="checkbox"
                    style={{ width: 17, height: 17, margin: 0, cursor: "pointer", accentColor: "var(--c-primary-dark, #205448)" }}
                    checked={sameAsCurrent}
                    onChange={(e) => {
                      setSameAsCurrent(e.target.checked);
                      if (e.target.checked) setPermanent({ ...currentAddress });
                    }}
                  />
                  <span>Same as current address</span>
                </label>
              }
            >
              {!sameAsCurrent && <Grid fields={fields("permanentAddress")} value={permanentAddress} onChange={setPermanent} />}
            </Block>
          )}

          {isCompany && (
            <>
              {shown("coEmployment") && (
                <Block id="coEmployment" heading={title("coEmployment")}>
                  <Grid fields={fields("coEmployment")} value={coEmployment} onChange={setCoEmp} />
                </Block>
              )}
              {shown("directors") && (
                <Block
                  id="directors"
                  heading={title("directors")}
                  action={!countAsked && (
                    <button type="button" className="btn secondary md" onClick={() => setDirectors([...directors, {}])}>
                      + Add Director
                    </button>
                  )}
                >
                  {countAsked && directorCount === 0 && <p className="hint">Choose "No. of directors" in Business Details to fill their details here.</p>}
                  {shownDirectors.map((it, i) => (
                    <div key={i} style={{ marginBottom: 14, paddingBottom: 10, borderBottom: "1px dashed var(--c-border)" }}>
                      <div className="row" style={{ marginBottom: 8 }}>
                        <h3>Director {i + 1}</h3>
                        {!countAsked && <button type="button" className="btn danger sm" onClick={() => setDirectors(directors.filter((_, j) => j !== i))}>Remove</button>}
                      </div>
                      <Grid fields={fields("directors")} value={it} onChange={(v) => setDirector(i, v)} />
                    </div>
                  ))}
                </Block>
              )}
            </>
          )}

          {/* Property Details */}
          {shown("property") && (
            <Block id="property" heading={title("property")}>
              <Grid fields={fields("property")} value={property} onChange={setProperty} />
            </Block>
          )}

          {/* Co-Applicants (Optional) */}
          {shown("coApplicants") && (
            <Block
              id="coApplicants"
              heading={title("coApplicants")}
              action={(isCompany || coApplicants.length < 1) && (
                <button type="button" className="btn secondary md" onClick={() => setCo([...coApplicants, {}])}>
                  + Add Co-Applicant
                </button>
              )}
            >
              {coApplicants.length === 0 && <p className="hint">No co-applicant added. Click "+ Add Co-Applicant" if applicable.</p>}
              {coApplicants.map((it, i) => (
                <div key={i} style={{ marginBottom: 14, paddingBottom: 10, borderBottom: "1px dashed var(--c-border)" }}>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <h3>Co-Applicant {i + 1}</h3>
                    <div className="row">
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => {
                          const a = sameAsCurrent ? currentAddress : permanentAddress;
                          const text = [a.doorNo, a.villaFlat, a.street, a.village, a.taluk, a.district, a.pin].filter(Boolean).join(", ");
                          setCo(coApplicants.map((x, j) => (j === i ? {
                            ...x,
                            ...Object.fromEntries(["doorNo", "villaFlat", "street", "village", "taluk", "district", "pin", "landmark"].map((k) => [k, a[k] ?? ""])),
                            permanentAddress: text,
                          } : x)));
                        }}
                      >Same as permanent address</button>
                      <button type="button" className="btn danger sm" onClick={() => setCo(coApplicants.filter((_, j) => j !== i))}>Remove</button>
                    </div>
                  </div>
                  <Grid fields={fields("coApplicants")} value={it} onChange={(v) => setCo(coApplicants.map((x, j) => (j === i ? v : x)))} />
                </div>
              ))}
            </Block>
          )}

          {!isCompany && shown("coApplicantEmployment") && (
            <Block id="coApplicantEmployment" heading={title("coApplicantEmployment")}>
              <Grid fields={fields("coApplicantEmployment")} value={coEmployment} onChange={setCoEmp} />
            </Block>
          )}

          {shown("existingLoans") && (
            <Block
              id="existingLoans"
              heading={title("existingLoans")}
              action={
                <button type="button" className="btn secondary md" onClick={() => setLoans([...existingLoans, {}])}>
                  + Add Loan
                </button>
              }
            >
              <p className="hint" style={{ marginBottom: 8 }}>No. of loans: {existingLoans.length}</p>
              {existingLoans.map((it, i) => (
                <div key={i} style={{ marginBottom: 14, paddingBottom: 10, borderBottom: "1px dashed var(--c-border)" }}>
                  <div className="row" style={{ marginBottom: 8 }}>
                    <h3>Loan {i + 1}</h3>
                    <button type="button" className="btn danger sm" onClick={() => setLoans(existingLoans.filter((_, j) => j !== i))}>Remove</button>
                  </div>
                  <Grid fields={fields("existingLoans")} value={it} onChange={(v) => setLoans(existingLoans.map((x, j) => (j === i ? v : x)))} />
                </div>
              ))}
            </Block>
          )}

          {/* References */}
          {shown("references") && (
            <Block id="references" heading={title("references")}>
              <div style={{ marginBottom: 16 }}>
                <h3 style={{ marginBottom: 8 }}>Reference 1</h3>
                <Grid fields={fields("references")} value={references[0] ?? {}} onChange={(v) => setRefs([v, references[1] ?? {}])} />
              </div>
              <div>
                <h3 style={{ marginBottom: 8 }}>Reference 2</h3>
                <Grid fields={fields("references")} value={references[1] ?? {}} onChange={(v) => setRefs([references[0] ?? {}, v])} />
              </div>
            </Block>
          )}

          {/* Submit Action */}
          <div style={{ textAlign: "center", margin: "32px 0 60px" }}>
            <button
              type="submit"
              disabled={submitting || !!editing}
              className="btn"
              style={{ padding: "14px 48px", fontSize: "1.1rem", borderRadius: 8, minWidth: 260 }}
            >
              {submitting ? "Submitting Application…" : "Submit Application"}
            </button>
            <EditableText items={[{ key: "consent", label: "Note under the Submit button", placeholder: DEFAULT_TEXT.consent }]}>
              <div style={{ fontSize: "0.8rem", color: "var(--c-text-muted)", marginTop: 10 }}>
                {layout.consent?.trim() || DEFAULT_TEXT.consent}
              </div>
            </EditableText>
          </div>
        </Form>
      </div>
    </div>
  );
}

