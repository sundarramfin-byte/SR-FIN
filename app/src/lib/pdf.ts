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
 *
 * Every page is the same A4 sheet: the same padding, border and watermark, drawn at full size.
 * Only the content is scaled, by one `zoom` for all pages, so page 2 matches page 1.
 */
function paginate(element: HTMLElement, zoom = 1) {
  const a4 = (element.offsetWidth * 297) / 210;
  if (zoom === 1 && element.offsetHeight <= a4 * 1.3) return { pages: [element], done: () => {} }; // shrunk onto one page

  const pad = getComputedStyle(element);
  const padY = parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom);
  const padX = parseFloat(pad.paddingLeft) + parseFloat(pad.paddingRight);
  const room = a4 - padY; // height left for content on each page
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-10000px;top:0";
  document.body.appendChild(host);
  const parts = Array.from(element.children);
  const decor = parts.filter((n) => n.matches(".doc-frame, .doc-watermark"));
  const pages: { page: HTMLElement; body: HTMLElement }[] = [];
  const addPage = () => {
    const page = element.cloneNode(false) as HTMLElement;
    page.style.zoom = "";
    page.style.height = `${a4}px`;
    page.style.minHeight = `${a4}px`;
    page.style.overflow = "hidden";
    page.append(...decor.map((n) => n.cloneNode(true)));
    // laid out wider by 1/zoom, then scaled back down: same width on paper, smaller type
    const body = document.createElement("div");
    body.style.cssText = `width:${(element.offsetWidth - padX) / zoom}px;flex:none;display:flex;flex-direction:column;` +
      `transform:scale(${zoom});transform-origin:0 0;position:relative`;
    page.appendChild(body);
    host.appendChild(page);
    pages.push({ page, body });
    return body;
  };
  let body = addPage();
  for (const part of parts) {
    if (decor.includes(part) || part.tagName === "STYLE") continue;
    const copy = part.cloneNode(true) as HTMLElement;
    body.appendChild(copy);
    if (body.offsetHeight * zoom > room + 1 && body.children.length > 1) {
      body = addPage();
      body.appendChild(copy);
    }
  }
  for (const { page, body } of pages) {
    const need = body.offsetHeight * zoom;
    if (need > room + 1) page.style.height = `${need + padY}px`; // one block taller than a page: shrunk when drawn
    else body.style.minHeight = `${room / zoom}px`; // the signature still sits at the foot of the last page
  }
  return { pages: pages.map((p) => p.page), done: () => host.remove() };
}

/**
 * Generates an A4 PDF Blob from a DOM element (the .doc element)
 */
export async function generateInvoicePdf(element: HTMLElement, maxPages?: number): Promise<Blob> {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  let { pages, done } = paginate(element);
  // too many pages: scale the content down a step at a time until it fits
  for (let zoom = 0.97; maxPages && pages.length > maxPages && zoom >= 0.5; zoom -= 0.03) {
    done();
    ({ pages, done } = paginate(element, zoom));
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
