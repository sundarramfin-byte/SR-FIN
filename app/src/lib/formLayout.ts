// Merges the built-in application form (formConfig.ts) with the changes saved from the "Edit Client Form" page.
// Only the changes are stored, so an untouched form stays exactly as built in.
import * as C from "./formConfig";
import type { FieldDef } from "./formConfig";

export type CustomField = { key: string; label: string; type: "text" | "date" | "number" | "select" | "textarea"; options?: string[] };

export type SectionChange = {
  title?: string;
  hidden?: boolean;
  fields?: Record<string, { label?: string; hidden?: boolean }>;
  custom?: CustomField[];
};

export type FormLayout = {
  title?: string;
  subtitle?: string;
  consent?: string;
  sections: Record<string, SectionChange>;
};

export const DEFAULT_TEXT = {
  title: "Loan Application Form (Customer Intake)",
  subtitle: "Please fill in your details accurately below. Our team will review and process your loan file.",
  consent: "By submitting, you authorize Sundar Ram Fin Consultancy to review your application for loan processing.",
};

export const SECTIONS = {
  applicant: { title: "Applicant Details", shownTo: "All applicants", fields: C.applicantFields },
  currentAddress: { title: "Current Residential Address", shownTo: "All applicants", fields: C.currentAddressFields },
  permanentAddress: { title: "Permanent Address", shownTo: "All applicants", fields: C.permanentAddressFields },
  employment: { title: "Employment Details", shownTo: "Salaried", fields: C.employmentFields },
  coApplicantEmployment: { title: "Co-Applicant Employment Details", shownTo: "Salaried / NRI", fields: C.coApplicantEmploymentFields },
  nriEmployment: { title: "Employment Details (Overseas)", shownTo: "NRI", fields: C.nriEmploymentFields },
  company: { title: "Business Details", shownTo: "Self Employed", fields: C.companyFields },
  officeBusiness: { title: "Office / Business Details", shownTo: "Self Employed", fields: C.officeBusinessFields },
  coEmployment: { title: "Employment / Business Details (Co-Applicant)", shownTo: "Self Employed", fields: C.coEmploymentFields },
  directors: { title: "Directors / Partners", shownTo: "Self Employed", fields: C.directorFields },
  property: { title: "Property Details (For Loan)", shownTo: "All applicants", fields: C.propertyFields },
  coApplicants: { title: "Co-Applicants (If Any)", shownTo: "All applicants", fields: C.coApplicantFields },
  loanRequirement: { title: "Loan Requirement Details", shownTo: "All applicants", fields: C.loanRequirementFields },
  existingLoans: { title: "Existing Loan Details (if any)", shownTo: "All applicants", fields: C.existingLoanFields },
  references: { title: "References (2 Friends / Known Contacts)", shownTo: "All applicants", fields: C.referenceFields },
};

export type SectionKey = keyof typeof SECTIONS;

export const sectionTitle = (layout: FormLayout, key: SectionKey) =>
  layout.sections[key]?.title?.trim() || SECTIONS[key].title;

export const sectionHidden = (layout: FormLayout, key: SectionKey) => layout.sections[key]?.hidden === true;

/** Fields of a section with renamed labels and added questions. Staff screens pass includeHidden. */
export function sectionFields(layout: FormLayout, key: SectionKey, includeHidden = false): FieldDef[] {
  const change = layout.sections[key];
  const builtIn: FieldDef[] = SECTIONS[key].fields
    .filter((f) => includeHidden || !change?.fields?.[f.key]?.hidden)
    .map((f) => ({ ...f, label: change?.fields?.[f.key]?.label?.trim() || f.label }));
  return [...builtIn, ...(change?.custom ?? []).map((f) => ({ ...f, wide: f.type === "textarea" }))];
}
