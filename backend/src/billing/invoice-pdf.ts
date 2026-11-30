import PDFDocument from 'pdfkit';
import { INVOICE_SELLER } from './billing.constants.js';

export interface InvoicePdfData {
  invoiceId: string;
  issuedAt: Date;
  status: string;
  currency: string;
  amount: number;
  gstAmount: number;
  buyerName: string;
  buyerGstNumber: string | null;
  planName: string | null;
  billingCycle: string | null;
  paymentProviderRef: string | null;
  // Set only for a manually-granted multi-month offer (see BillingService.grantManualSubscription)
  // so the PDF can show the discount transparently instead of just the final charged amount.
  offer?: { subtotal: number; discount: number; label: string };
}

export function renderInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).text(INVOICE_SELLER.name, { continued: false });
    doc.fontSize(10).fillColor('#555').text(
      INVOICE_SELLER.gstin ? `GSTIN: ${INVOICE_SELLER.gstin}` : 'GSTIN: Not registered',
    );
    doc.moveDown(1.5);

    doc.fillColor('#000').fontSize(16).text('Invoice', { underline: true });
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor('#000');
    doc.text(`Invoice ID: ${data.invoiceId}`);
    doc.text(`Issued: ${data.issuedAt.toLocaleDateString('en-IN')}`);
    doc.text(`Status: ${data.status}`);
    doc.moveDown(1);

    doc.fontSize(12).text('Bill To', { underline: true });
    doc.fontSize(10);
    doc.text(data.buyerName);
    doc.text(`GSTIN: ${data.buyerGstNumber ?? 'Not provided'}`);
    doc.moveDown(1);

    const description = data.offer
      ? `${data.planName ?? 'Subscription'} — ${data.offer.label}`
      : data.planName
        ? `${data.planName} subscription${data.billingCycle ? ` (${data.billingCycle})` : ''}`
        : 'Subscription charge';

    const tableTop = doc.y;
    doc.fontSize(10).fillColor('#000');
    doc.text('Description', 50, tableTop, { width: 300 });
    doc.text('Amount', 400, tableTop, { width: 120, align: 'right' });
    doc.moveTo(50, tableTop + 18).lineTo(545, tableTop + 18).strokeColor('#ccc').stroke();

    let rowY = tableTop + 26;

    if (data.offer) {
      doc.text(description, 50, rowY, { width: 300 });
      doc.text(formatMoney(data.offer.subtotal, data.currency), 400, rowY, { width: 120, align: 'right' });
      rowY += 20;
      if (data.offer.discount > 0) {
        doc.text('Offer discount', 50, rowY, { width: 300 });
        doc.text(`-${formatMoney(data.offer.discount, data.currency)}`, 400, rowY, { width: 120, align: 'right' });
        rowY += 20;
      }
    } else {
      doc.text(description, 50, rowY, { width: 300 });
      doc.text(formatMoney(data.amount, data.currency), 400, rowY, { width: 120, align: 'right' });
      rowY += 20;
    }

    if (data.gstAmount > 0) {
      doc.text('GST', 50, rowY, { width: 300 });
      doc.text(formatMoney(data.gstAmount, data.currency), 400, rowY, { width: 120, align: 'right' });
      rowY += 20;
    }

    doc.moveTo(50, rowY + 4).lineTo(545, rowY + 4).strokeColor('#ccc').stroke();
    rowY += 14;
    doc.fontSize(11).text('Total', 50, rowY, { width: 300 });
    doc.text(formatMoney(data.amount + data.gstAmount, data.currency), 400, rowY, {
      width: 120,
      align: 'right',
    });

    if (data.paymentProviderRef) {
      doc.moveDown(2);
      doc.fontSize(9).fillColor('#555').text(`Payment reference: ${data.paymentProviderRef}`);
    }

    doc.moveDown(2);
    doc.fontSize(8).fillColor('#888').text('This is a system-generated invoice.');

    doc.end();
  });
}

function formatMoney(value: number, currency: string): string {
  return `${currency} ${value.toFixed(2)}`;
}
