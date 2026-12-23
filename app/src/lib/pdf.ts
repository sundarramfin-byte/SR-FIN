import html2canvas from "html2canvas";
import jsPDF from "jspdf";

/**
 * The PDF is drawn on a copy of the page. Give that copy the styles already loaded here:
 * left to fetch them itself, a tab opened before a new deploy gets no styles at all.
 */
async function copyStyles(copy: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    let css: string;
    try {
      css = Array.from(sheet.cssRules, (r) => r.cssText).join("\n");
    } catch {
      continue; // another site's sheet (web fonts) cannot be read; the copy keeps its link
    }
    const style = copy.createElement("style");
    style.textContent = css;
    copy.head.appendChild(style);
  }
  // the grey edge and shadow belong to the on-screen preview, not the file
  const plain = copy.createElement("style");
  plain.textContent = ".doc { border: 0 !important; box-shadow: none !important; }";
  copy.head.appendChild(plain);
  await copy.fonts.ready;
}

/**
 * Splits a document longer than one page into A4 pages, breaking between its tables.
 * `stretch` lets each page hold more than an A4's height (it is shrunk to fit when drawn).
 */
function paginate(element: HTMLElement, stretch = 1) {
  const a4 = (element.offsetWidth * 297) / 210;
  if (element.offsetHeight <= a4 * 1.3) return { pages: [element], done: () => {} }; // shrunk onto one page
  const limit = a4 * stretch;

  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-10000px;top:0";
  document.body.appendChild(host);
  const parts = Array.from(element.children);
  const decor = parts.filter((n) => n.matches(".doc-frame, .doc-watermark"));
  const pages: HTMLElement[] = [];
  const addPage = () => {
    const page = element.cloneNode(false) as HTMLElement;
    page.append(...decor.map((n) => n.cloneNode(true)));
    host.appendChild(page);
    pages.push(page);
    return page;
  };
  let page = addPage();
  for (const part of parts) {
    if (decor.includes(part) || part.tagName === "STYLE") continue;
    const copy = part.cloneNode(true) as HTMLElement;
    page.appendChild(copy);
    if (page.offsetHeight > limit + 1 && page.children.length > decor.length + 1) {
      page = addPage();
      page.appendChild(copy);
    }
  }
  return { pages, done: () => host.remove() };
}

/**
 * Generates an A4 PDF Blob from a DOM element (the .doc element)
 */
export async function generateInvoicePdf(element: HTMLElement, maxPages?: number): Promise<Blob> {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  let { pages, done } = paginate(element);
  // too many pages: put more on each page (drawn a little smaller) until it fits
  for (let stretch = 1.05; maxPages && pages.length > maxPages && stretch < 3; stretch += 0.05) {
    done();
    ({ pages, done } = paginate(element, stretch));
  }
  try {
    for (const [i, page] of pages.entries()) {
      const canvas = await html2canvas(page, {
        scale: 2, // 2x scale for sharp text and crisp logos
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        windowWidth: 1200, // same layout from a phone as from a computer
        onclone: copyStyles,
      });
      const width = 210;
      const height = (canvas.height * width) / canvas.width;
      // shrink a page taller than A4 so its bottom is not cut off
      const fit = Math.min(1, 297 / height);
      if (i > 0) pdf.addPage();
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", (width * (1 - fit)) / 2, 0, width * fit, height * fit);
    }
  } finally {
    done();
  }
  return pdf.output("blob");
}

/**
 * Triggers a direct browser download of the generated PDF file
 */
export async function downloadInvoicePdf(element: HTMLElement, filename: string, maxPages?: number): Promise<void> {
  const blob = await generateInvoicePdf(element, maxPages);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Shares the actual PDF document via WhatsApp:
 * - On Mobile / supported browsers: Opens native WhatsApp with the PDF file attached!
 * - On Desktop browsers: Downloads the PDF instantly + opens WhatsApp Web to customer's chat.
 */
export async function shareInvoicePdf(
  element: HTMLElement,
  filename: string,
  customerName: string,
  invoiceNo: string,
  cell?: string,
  /** What is being sent, for the message text. */
  docLabel = "Invoice",
  maxPages?: number
): Promise<{ method: "native" | "download_and_whatsapp" | "cancelled" }> {
  const blob = await generateInvoicePdf(element, maxPages);
  const file = new File([blob], filename, { type: "application/pdf" });

  const cleanCell = (cell ?? "").replace(/\D/g, "");
  const text = `Dear ${customerName},\n\nPlease find your ${docLabel}${invoiceNo ? ` No: ${invoiceNo}` : ""} (Digitally Signed) from SUNDAR RAM FIN CONSULTANCY [P] LTD attached.\n\nThank you for choosing us!`;

  // 1. Try Native Web Share API with File (Supported on Android, iOS, Windows 11 Chrome/Edge)
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: `${docLabel} ${invoiceNo}`.trim(),
        text: text,
      });
      return { method: "native" };
    } catch (e: any) {
      if (e.name === "AbortError") return { method: "cancelled" };
    }
  }

  // 2. Desktop Fallback:
  // Instantly download the PDF file
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);

  // Open WhatsApp Web with customer's chat
  const encodedText = encodeURIComponent(text);
  const waUrl = cleanCell
    ? `https://api.whatsapp.com/send?phone=91${cleanCell}&text=${encodedText}`
    : `https://api.whatsapp.com/send?text=${encodedText}`;
  window.open(waUrl, "_blank");

  return { method: "download_and_whatsapp" };
}
