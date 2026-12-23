import { useState } from "react";
import { downloadInvoicePdf } from "../lib/pdf";
import { useToast } from "./ui";

/** Saves the document open in the preview window as a PDF file. */
export function DownloadPdfButton({ filename, maxPages }: { filename: string; maxPages?: number }) {
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  async function download() {
    const doc = document.querySelector<HTMLElement>(".modal .print-area .doc");
    if (!doc) return;
    setBusy(true);
    try {
      await downloadInvoicePdf(doc, filename.replace(/[^\w.-]+/g, "-"), maxPages);
      toast.ok("PDF downloaded");
    } catch (e) {
      toast.err(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className="btn sm" disabled={busy} onClick={download}>
      📥 {busy ? "Generating…" : "Download PDF"}
    </button>
  );
}
