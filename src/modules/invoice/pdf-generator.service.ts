import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';
import * as fs from 'fs';
import * as path from 'path';
import { BusinessProfile, PdfTemplateId } from './entities/business-profile.entity';
import { Invoice, InvoiceItem } from './entities/invoice.entity';

function resolveAccentHex(color?: string | null): string {
  if (color && /^#[0-9A-Fa-f]{6}$/.test(color.trim())) {
    return color.trim();
  }
  return '#4F46E5';
}

function parseLogoBuffer(logo?: string | null): Buffer | null {
  if (!logo) return null;
  try {
    // Only allow safe base64 image data URLs; never read arbitrary filesystem paths from user input.
    if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(logo)) {
      const base64Data = logo.split(';base64,').pop();
      if (base64Data) return Buffer.from(base64Data, 'base64');
    }
  } catch {
    return null;
  }
  return null;
}

@Injectable()
export class PdfGeneratorService {
  private async buildUpiQrBuffer(invoice: Invoice, profile: BusinessProfile): Promise<Buffer | null> {
    const upiId = profile.upiId?.trim();
    if (!upiId || profile.showUpiQr === false) return null;
    if (invoice.documentType === 'quotation' || invoice.status === 'paid' || invoice.grandTotal <= 0) {
      return null;
    }
    const payeeName = (profile.upiPayeeName || profile.name || 'Merchant').trim();
    const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${invoice.grandTotal.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Bill ${invoice.invoiceNumber}`)}`;
    try {
      return await QRCode.toBuffer(upiUri, { width: 160, margin: 1 });
    } catch {
      return null;
    }
  }

  async generateInvoicePdf(
    invoice: Invoice,
    profile: BusinessProfile,
    ownerApiKeyId = invoice.ownerApiKeyId,
    writeToDisk = true,
  ): Promise<{ buffer: Buffer; filePath: string }> {
    const upiQrBuf = await this.buildUpiQrBuffer(invoice, profile);
    const logoBuf = parseLogoBuffer(profile.logo);

    return new Promise((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const buffers: Buffer[] = [];
        let filePath = '';
        let fileStream: fs.WriteStream | null = null;

        doc.on('data', chunk => buffers.push(chunk));
        doc.on('error', err => reject(err));

        if (writeToDisk) {
          const ownerDir = ownerApiKeyId.replace(/[^A-Za-z0-9_-]/g, '_');
          const invoicesDir = path.resolve(process.cwd(), 'data', 'invoices', ownerDir);
          if (!fs.existsSync(invoicesDir)) {
            fs.mkdirSync(invoicesDir, { recursive: true });
          }
          const safeInvoiceNumber = invoice.invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '_');
          filePath = path.join(invoicesDir, `${safeInvoiceNumber}.pdf`);
          fileStream = fs.createWriteStream(filePath);
          doc.pipe(fileStream);
          fileStream.on('finish', () => {
            resolve({ buffer: Buffer.concat(buffers), filePath });
          });
          fileStream.on('error', err => reject(err));
        } else {
          doc.on('end', () => {
            resolve({ buffer: Buffer.concat(buffers), filePath: '' });
          });
        }

        const template: PdfTemplateId = profile.pdfTemplate || 'classic_gst';
        const accent = resolveAccentHex(profile.pdfAccentColor);
        const currency = profile.currency || 'Rs. ';
        const isQuotation = invoice.documentType === 'quotation';
        const isPaid = invoice.status === 'paid';

        let items: InvoiceItem[] = [];
        try {
          items = JSON.parse(invoice.itemsJson || '[]');
        } catch {
          items = [];
        }

        if (template === 'compact_receipt') {
          this.renderCompactReceipt(doc, invoice, profile, items, { accent, currency, isQuotation, isPaid, logoBuf, upiQrBuf });
        } else if (template === 'modern_minimal') {
          this.renderStandardLayout(doc, invoice, profile, items, {
            accent,
            currency,
            isQuotation,
            isPaid,
            logoBuf,
            upiQrBuf,
            variant: 'modern_minimal',
          });
        } else if (template === 'technical_quote') {
          this.renderStandardLayout(doc, invoice, profile, items, {
            accent,
            currency,
            isQuotation,
            isPaid,
            logoBuf,
            upiQrBuf,
            variant: 'technical_quote',
          });
        } else {
          this.renderStandardLayout(doc, invoice, profile, items, {
            accent,
            currency,
            isQuotation,
            isPaid,
            logoBuf,
            upiQrBuf,
            variant: 'classic_gst',
          });
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private drawPaidStamp(doc: PDFKit.PDFDocument, x: number, y: number) {
    doc.save();
    doc.translate(x, y).rotate(-10);
    doc.roundedRect(-46, -16, 92, 32, 6).lineWidth(2.5).strokeColor('#16A34A').stroke();
    doc.fontSize(15).font('Helvetica-Bold').fillColor('#16A34A').text('PAID', -46, -8, {
      width: 92,
      align: 'center',
    });
    doc.restore();
  }

  private renderStandardLayout(
    doc: PDFKit.PDFDocument,
    invoice: Invoice,
    profile: BusinessProfile,
    items: InvoiceItem[],
    opts: {
      accent: string;
      currency: string;
      isQuotation: boolean;
      isPaid: boolean;
      logoBuf: Buffer | null;
      upiQrBuf: Buffer | null;
      variant: 'classic_gst' | 'modern_minimal' | 'technical_quote';
    },
  ) {
    const { accent, currency, isQuotation, isPaid, logoBuf, upiQrBuf, variant } = opts;

    // Top accent bar / frame
    if (variant === 'classic_gst') {
      doc.rect(32, 32, 531, 770).lineWidth(1).strokeColor('#CBD5E1').stroke();
      doc.rect(32, 32, 531, 6).fill(accent);
    } else if (variant === 'modern_minimal') {
      doc.rect(0, 0, 595, 8).fill(accent);
    } else if (variant === 'technical_quote') {
      doc.rect(36, 36, 523, 86).fill('#0F172A');
      doc.rect(36, 36, 6, 86).fill(accent);
    }

    const isDarkHeader = variant === 'technical_quote';
    const headerTop = variant === 'technical_quote' ? 48 : 48;
    const baseLeft = 44;

    if (logoBuf) {
      try {
        doc.image(logoBuf, baseLeft, headerTop, { width: 58, height: 58, fit: [58, 58] });
      } catch {
        // ignore invalid image
      }
    }

    const textLeft = logoBuf ? baseLeft + 70 : baseLeft;
    doc
      .fillColor(isDarkHeader ? '#FFFFFF' : '#0F172A')
      .fontSize(16)
      .font('Helvetica-Bold')
      .text(profile.name || 'My Business', textLeft, headerTop, { width: 250 });

    doc
      .fontSize(8.5)
      .font('Helvetica')
      .fillColor(isDarkHeader ? '#CBD5E1' : '#475569');
    let detailsY = headerTop + 20;
    if (profile.address) {
      doc.text(profile.address, textLeft, detailsY, { width: 240 });
      detailsY += doc.heightOfString(profile.address, { width: 240 }) + 2;
    }
    const contactLine = [profile.phone ? `Ph: ${profile.phone}` : null, profile.email || null].filter(Boolean).join('  |  ');
    if (contactLine) {
      doc.text(contactLine, textLeft, detailsY, { width: 260 });
      detailsY += 11;
    }
    if (profile.taxId) {
      doc
        .font('Helvetica-Bold')
        .fillColor(isDarkHeader ? '#E2E8F0' : '#334155')
        .text(`GSTIN / Tax ID: ${profile.taxId}`, textLeft, detailsY);
      detailsY += 11;
    }

    // Right title + invoice meta
    const rightColX = 365;
    doc
      .fillColor(isDarkHeader ? '#FFFFFF' : accent)
      .fontSize(isQuotation ? 19 : 21)
      .font('Helvetica-Bold')
      .text(isQuotation ? 'ESTIMATE / QUOTE' : variant === 'classic_gst' ? 'FINAL TAX BILL' : 'FINAL BILL', rightColX, headerTop, {
        width: 185,
        align: 'right',
      });

    doc
      .fontSize(9.5)
      .font('Helvetica-Bold')
      .fillColor(isDarkHeader ? '#F8FAFC' : '#1E293B')
      .text(`${isQuotation ? 'Quote No' : 'Invoice No'}: ${invoice.invoiceNumber}`, rightColX, headerTop + 25, {
        width: 185,
        align: 'right',
      });

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(isDarkHeader ? '#CBD5E1' : '#64748B')
      .text(`Date: ${invoice.date}`, rightColX, headerTop + 39, { width: 185, align: 'right' })
      .text(`Status: ${invoice.status.toUpperCase()}`, rightColX, headerTop + 51, { width: 185, align: 'right' });

    if (isPaid && !isQuotation) {
      this.drawPaidStamp(doc, 325, headerTop + 42);
    }

    let currentY = Math.max(detailsY + 14, variant === 'technical_quote' ? 136 : 132);
    if (variant !== 'technical_quote') {
      doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(44, currentY).lineTo(551, currentY).stroke();
      currentY += 12;
    }

    // Bill To Box
    if (variant === 'classic_gst') {
      doc.rect(44, currentY, 507, 56).fill('#F8FAFC').strokeColor('#E2E8F0').lineWidth(0.75).stroke();
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor(accent).text(isQuotation ? 'QUOTATION FOR' : 'BILL TO', 54, currentY + 8);
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#0F172A').text(invoice.customerName, 54, currentY + 20);
      doc.fontSize(8.5).font('Helvetica').fillColor('#475569');
      const custSub = [`WhatsApp: +${invoice.customerPhone}`, invoice.customerAddress ? invoice.customerAddress : null]
        .filter(Boolean)
        .join('  •  ');
      doc.text(custSub, 54, currentY + 36, { width: 485 });
      currentY += 68;
    } else {
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor(accent).text(isQuotation ? 'QUOTATION FOR' : 'BILL TO', 44, currentY);
      doc.fontSize(11.5).font('Helvetica-Bold').fillColor('#0F172A').text(invoice.customerName, 44, currentY + 11);
      doc.fontSize(8.5).font('Helvetica').fillColor('#475569').text(`WhatsApp: +${invoice.customerPhone}`, 44, currentY + 27);
      let custY = currentY + 39;
      if (invoice.customerAddress) {
        doc.text(invoice.customerAddress, 44, custY, { width: 320 });
        custY += doc.heightOfString(invoice.customerAddress, { width: 320 }) + 4;
      }
      currentY = Math.max(custY + 8, currentY + 52);
    }

    // Items Table Header
    const colIndex = 44;
    const colDesc = 70;
    const colQty = 315;
    const colRate = 385;
    const colAmount = 472;

    if (variant === 'classic_gst' || variant === 'technical_quote') {
      doc.rect(44, currentY, 507, 23).fill(accent);
      doc.fillColor('#FFFFFF').fontSize(8.5).font('Helvetica-Bold');
    } else {
      doc.save();
      doc.fillColor(accent).fillOpacity(0.1).rect(44, currentY, 507, 23).fill();
      doc.restore();
      doc.fillColor(accent).fontSize(8.5).font('Helvetica-Bold');
    }

    doc.text('#', colIndex + 6, currentY + 7);
    doc.text(variant === 'technical_quote' ? 'Model / Technical Specification' : 'Item Description', colDesc, currentY + 7);
    doc.text('Qty', colQty, currentY + 7, { width: 50, align: 'center' });
    doc.text('Rate', colRate, currentY + 7, { width: 78, align: 'right' });
    doc.text('Amount', colAmount, currentY + 7, { width: 72, align: 'right' });
    currentY += 24;

    doc.font('Helvetica').fontSize(8.75);
    items.forEach((item, index) => {
      const descHeight = doc.heightOfString(item.name || '', { width: 235 });
      const rowHeight = Math.max(22, descHeight + 10);

      if (index % 2 === 1) {
        doc.rect(44, currentY, 507, rowHeight).fill('#F8FAFC');
      }
      if (variant === 'classic_gst') {
        doc.rect(44, currentY, 507, rowHeight).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
      }

      doc.fillColor('#64748B').text(`${index + 1}`, colIndex + 6, currentY + 6);
      doc.fillColor('#0F172A').text(item.name, colDesc, currentY + 6, { width: 235 });
      doc.fillColor('#475569').text(`${item.quantity}`, colQty, currentY + 6, { width: 50, align: 'center' });
      doc.text(`${currency}${item.rate.toFixed(2)}`, colRate, currentY + 6, { width: 78, align: 'right' });
      doc.fillColor('#0F172A').font('Helvetica-Bold').text(`${currency}${item.amount.toFixed(2)}`, colAmount, currentY + 6, {
        width: 72,
        align: 'right',
      });
      doc.font('Helvetica');

      currentY += rowHeight;
      if (variant !== 'classic_gst') {
        doc.strokeColor('#E2E8F0').lineWidth(0.5).moveTo(44, currentY).lineTo(551, currentY).stroke();
      }
    });

    currentY += 16;

    // Left column (UPI QR + Bank Details) & Right column (Totals)
    const sectionStartY = currentY;
    let leftBottomY = sectionStartY;

    if (upiQrBuf) {
      doc.roundedRect(44, leftBottomY, 240, 88, 6).fill('#F8FAFC').strokeColor('#E2E8F0').lineWidth(0.75).stroke();
      doc.image(upiQrBuf, 52, leftBottomY + 8, { width: 72, height: 72 });
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor(accent).text('SCAN & PAY VIA UPI', 134, leftBottomY + 14);
      doc.fontSize(8).font('Helvetica').fillColor('#334155').text(`UPI ID: ${profile.upiId}`, 134, leftBottomY + 29, { width: 142 });
      doc
        .fontSize(9.5)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(`Pay ${currency}${invoice.grandTotal.toFixed(2)}`, 134, leftBottomY + 46);
      doc.fontSize(7).font('Helvetica').fillColor('#64748B').text('Send screenshot on WhatsApp after payment', 134, leftBottomY + 62, {
        width: 142,
      });
      leftBottomY += 96;
    }

    if (profile.bankDetails?.trim()) {
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#64748B').text('BANK DETAILS:', 44, leftBottomY + 2);
      doc.fontSize(8).font('Helvetica').fillColor('#334155').text(profile.bankDetails.trim(), 44, leftBottomY + 13, { width: 250 });
      leftBottomY += 16 + doc.heightOfString(profile.bankDetails.trim(), { width: 250 });
    }

    if (variant === 'technical_quote' && isQuotation) {
      doc
        .roundedRect(44, leftBottomY + 4, 250, 32, 5)
        .fill('#ECFEFF')
        .strokeColor('#06B6D4')
        .lineWidth(0.75)
        .stroke();
      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor('#0E7490')
        .text('Reply YES or CONFIRM on WhatsApp to convert this quotation into a final Tax Invoice.', 52, leftBottomY + 11, {
          width: 234,
        });
      leftBottomY += 40;
    }

    // Totals Box (Right)
    let totalsY = sectionStartY;
    const totalBoxX = 345;
    const drawTotalRow = (label: string, val: string, bold = false) => {
      doc
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(bold ? 10.5 : 8.75)
        .fillColor(bold ? '#0F172A' : '#475569');
      doc.text(label, totalBoxX, totalsY, { width: 100, align: 'right' });
      doc.text(val, totalBoxX + 106, totalsY, { width: 96, align: 'right' });
      totalsY += bold ? 18 : 15;
    };

    drawTotalRow('Subtotal:', `${currency}${invoice.subtotal.toFixed(2)}`);
    if (invoice.discount > 0) drawTotalRow('Discount:', `-${currency}${invoice.discount.toFixed(2)}`);
    if (invoice.taxRate > 0) drawTotalRow(`Tax (${invoice.taxRate}%):`, `${currency}${invoice.taxAmount.toFixed(2)}`);

    doc.save();
    doc.fillColor(accent).fillOpacity(0.1).roundedRect(totalBoxX + 12, totalsY + 2, 194, 24, 5).fill();
    doc.restore();
    totalsY += 8;
    drawTotalRow('Grand Total:', `${currency}${invoice.grandTotal.toFixed(2)}`, true);

    // Notes, Terms & Authorized Signatory
    let footerY = Math.max(leftBottomY + 14, totalsY + 20, 675);
    if (footerY > 745) footerY = 745;

    doc.strokeColor('#E2E8F0').lineWidth(0.75).moveTo(44, footerY).lineTo(551, footerY).stroke();
    footerY += 8;

    const notesWidth = 340;
    let notesEndY = footerY;
    if (invoice.notes) {
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#64748B').text('NOTES / REMARKS:', 44, notesEndY);
      notesEndY += 10;
      doc.fontSize(8).font('Helvetica').fillColor('#475569').text(invoice.notes, 44, notesEndY, { width: notesWidth });
      notesEndY += doc.heightOfString(invoice.notes, { width: notesWidth }) + 6;
    }
    if (profile.terms) {
      doc.fontSize(7.5).font('Helvetica-Bold').fillColor('#64748B').text('TERMS & CONDITIONS:', 44, notesEndY);
      notesEndY += 10;
      doc.fontSize(8).font('Helvetica').fillColor('#475569').text(profile.terms, 44, notesEndY, { width: notesWidth });
    }

    // Authorized Signatory (Bottom Right)
    const sigLabel = profile.signatoryLabel?.trim() || 'Authorized Signatory';
    doc
      .fontSize(8)
      .font('Helvetica-Bold')
      .fillColor('#334155')
      .text(`For ${profile.name || 'My Business'}`, 395, footerY + 2, { width: 156, align: 'right' });
    doc.strokeColor('#94A3B8').lineWidth(0.75).moveTo(425, footerY + 34).lineTo(551, footerY + 34).stroke();
    doc
      .fontSize(7.5)
      .font('Helvetica')
      .fillColor('#64748B')
      .text(sigLabel, 395, footerY + 38, { width: 156, align: 'right' });

    doc
      .fontSize(7.5)
      .font('Helvetica')
      .fillColor('#94A3B8')
      .text('Generated via BillFlow • Smart WhatsApp Billing', 44, 785, { width: 507, align: 'center' });
  }

  private renderCompactReceipt(
    doc: PDFKit.PDFDocument,
    invoice: Invoice,
    profile: BusinessProfile,
    items: InvoiceItem[],
    opts: {
      accent: string;
      currency: string;
      isQuotation: boolean;
      isPaid: boolean;
      logoBuf: Buffer | null;
      upiQrBuf: Buffer | null;
    },
  ) {
    const { accent, currency, isQuotation, isPaid, logoBuf, upiQrBuf } = opts;
    const cardX = 110;
    const cardW = 375;

    doc.roundedRect(cardX, 38, cardW, 745, 10).fill('#FFFFFF').strokeColor('#CBD5E1').lineWidth(1).stroke();
    doc.rect(cardX, 38, cardW, 8).fill(accent);

    let y = 58;
    if (logoBuf) {
      try {
        doc.image(logoBuf, cardX + cardW / 2 - 22, y, { width: 44, height: 44, fit: [44, 44] });
        y += 50;
      } catch {
        // ignore
      }
    }

    doc.fontSize(15).font('Helvetica-Bold').fillColor('#0F172A').text(profile.name || 'My Business', cardX + 20, y, {
      width: cardW - 40,
      align: 'center',
    });
    y += 20;

    const subInfo = [profile.phone ? `Ph: ${profile.phone}` : null, profile.taxId ? `GSTIN: ${profile.taxId}` : null]
      .filter(Boolean)
      .join(' • ');
    if (subInfo) {
      doc.fontSize(8.5).font('Helvetica').fillColor('#64748B').text(subInfo, cardX + 20, y, {
        width: cardW - 40,
        align: 'center',
      });
      y += 14;
    }

    y += 6;
    doc.strokeColor('#E2E8F0').dash(3, { space: 3 }).moveTo(cardX + 20, y).lineTo(cardX + cardW - 20, y).stroke().undash();
    y += 12;

    doc
      .fontSize(11)
      .font('Helvetica-Bold')
      .fillColor(accent)
      .text(`${isQuotation ? 'ESTIMATE / QUOTE' : 'FINAL BILL'} #${invoice.invoiceNumber}`, cardX + 20, y, {
        width: cardW - 40,
        align: 'center',
      });
    y += 16;

    doc
      .fontSize(9)
      .font('Helvetica')
      .fillColor('#334155')
      .text(`Customer: ${invoice.customerName} (+${invoice.customerPhone})`, cardX + 20, y, {
        width: cardW - 40,
        align: 'center',
      });
    y += 13;
    doc.fillColor('#64748B').text(`Date: ${invoice.date}   |   Status: ${invoice.status.toUpperCase()}`, cardX + 20, y, {
      width: cardW - 40,
      align: 'center',
    });
    y += 16;

    if (isPaid && !isQuotation) {
      this.drawPaidStamp(doc, cardX + cardW - 60, y - 22);
    }

    doc.strokeColor('#E2E8F0').dash(3, { space: 3 }).moveTo(cardX + 20, y).lineTo(cardX + cardW - 20, y).stroke().undash();
    y += 12;

    // Compact item list
    doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#64748B');
    doc.text('ITEM', cardX + 20, y);
    doc.text('QTY', cardX + 225, y, { width: 35, align: 'center' });
    doc.text('TOTAL', cardX + 275, y, { width: 80, align: 'right' });
    y += 15;

    doc.font('Helvetica').fontSize(9);
    items.forEach(item => {
      const h = Math.max(18, doc.heightOfString(item.name, { width: 195 }) + 6);
      doc.fillColor('#0F172A').text(item.name, cardX + 20, y, { width: 195 });
      doc.fillColor('#475569').text(`${item.quantity}`, cardX + 225, y, { width: 35, align: 'center' });
      doc.fillColor('#0F172A').font('Helvetica-Bold').text(`${currency}${item.amount.toFixed(2)}`, cardX + 275, y, {
        width: 80,
        align: 'right',
      });
      doc.font('Helvetica');
      y += h;
    });

    y += 6;
    doc.strokeColor('#CBD5E1').lineWidth(0.75).moveTo(cardX + 20, y).lineTo(cardX + cardW - 20, y).stroke();
    y += 10;

    const drawCompactTotal = (label: string, val: string, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 12 : 9).fillColor(bold ? '#0F172A' : '#475569');
      doc.text(label, cardX + 120, y, { width: 130, align: 'right' });
      doc.text(val, cardX + 255, y, { width: 100, align: 'right' });
      y += bold ? 20 : 14;
    };

    drawCompactTotal('Subtotal:', `${currency}${invoice.subtotal.toFixed(2)}`);
    if (invoice.discount > 0) drawCompactTotal('Discount:', `-${currency}${invoice.discount.toFixed(2)}`);
    if (invoice.taxRate > 0) drawCompactTotal(`Tax (${invoice.taxRate}%):`, `${currency}${invoice.taxAmount.toFixed(2)}`);

    doc.save();
    doc.fillColor(accent).fillOpacity(0.1).roundedRect(cardX + 20, y, cardW - 40, 26, 6).fill();
    doc.restore();
    y += 6;
    drawCompactTotal('GRAND TOTAL:', `${currency}${invoice.grandTotal.toFixed(2)}`, true);

    if (upiQrBuf) {
      y += 12;
      doc.image(upiQrBuf, cardX + cardW / 2 - 44, y, { width: 88, height: 88 });
      y += 92;
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor(accent).text(`Scan & Pay via UPI: ${profile.upiId}`, cardX + 20, y, {
        width: cardW - 40,
        align: 'center',
      });
      y += 14;
    }

    if (invoice.notes) {
      y += 8;
      doc.fontSize(8).font('Helvetica').fillColor('#64748B').text(invoice.notes, cardX + 20, y, {
        width: cardW - 40,
        align: 'center',
      });
    }

    doc.fontSize(7.5).fillColor('#94A3B8').text('Thank you! Powered by BillFlow', cardX + 20, 756, {
      width: cardW - 40,
      align: 'center',
    });
  }
}
