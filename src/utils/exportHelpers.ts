import { jsPDF } from 'jspdf';
import type { InvoiceAuditRecord } from '../shared/types';
import { buildStructuredAuditJson } from '../shared/validationEngine';

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadStructuredJson(record: InvoiceAuditRecord) {
  const clean = buildStructuredAuditJson(record);
  const invName = record.invoice.invoice_number.value || record.id;
  downloadTextFile(
    `veriflow-audit-${invName}.json`,
    JSON.stringify(clean, null, 2),
    'application/json'
  );
}

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadInvoiceCsv(record: InvoiceAuditRecord) {
  const headers = [
    'Invoice Number',
    'Invoice Date',
    'Due Date',
    'Vendor Name',
    'Vendor GSTIN',
    'Customer Name',
    'Currency',
    'Subtotal',
    'Discount',
    'Tax Amount',
    'CGST',
    'SGST',
    'IGST',
    'Other Charges',
    'Grand Total',
    'Validation Status',
    'Risk Score',
    'Line Item Description',
    'Qty',
    'Unit Price',
    'Line Tax Rate',
    'Line Total',
  ];

  const rows: string[][] = [];
  const items = record.line_items.length > 0 ? record.line_items : [null];
  items.forEach((item) => {
    rows.push([
      record.invoice.invoice_number.value ?? '',
      record.invoice.invoice_date.value ?? '',
      record.invoice.due_date.value ?? '',
      record.vendor.name.value ?? '',
      record.vendor.gstin.value ?? '',
      record.customer.name.value ?? '',
      record.invoice.currency.value ?? '',
      String(record.financial_summary.subtotal.value ?? ''),
      String(record.financial_summary.discount.value ?? ''),
      String(record.tax_details.tax_amount.value ?? ''),
      String(record.tax_details.cgst.value ?? ''),
      String(record.tax_details.sgst.value ?? ''),
      String(record.tax_details.igst.value ?? ''),
      String(record.financial_summary.other_charges.value ?? ''),
      String(record.financial_summary.grand_total.value ?? ''),
      record.validation_report.status,
      String(record.validation_report.risk_score),
      item?.description.value ?? '',
      String(item?.quantity.value ?? ''),
      String(item?.unit_price.value ?? ''),
      String(item?.tax_rate.value ?? ''),
      String(item?.line_total.value ?? ''),
    ]);
  });

  const csv = [headers, ...rows]
    .map((r) => r.map(escapeCsvCell).join(','))
    .join('\n');

  const invName = record.invoice.invoice_number.value || record.id;
  downloadTextFile(`veriflow-invoice-${invName}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function downloadValidationPdfReport(record: InvoiceAuditRecord) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 48;

  const addLine = (text: string, size = 10, bold = false, color: [number, number, number] = [30, 41, 59]) => {
    if (y > 760) {
      doc.addPage();
      y = 48;
    }
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(...color);
    const wrapped = doc.splitTextToSize(text, pageWidth - 88);
    doc.text(wrapped, 44, y);
    y += wrapped.length * (size + 4) + 4;
  };

  addLine('VERIFLOW AI — INVOICE VALIDATION AUDIT REPORT', 15, true, [16, 185, 129]);
  addLine(
    `Generated: ${new Date().toISOString()}  |  Workspace: ${record.workspace_mode.toUpperCase()}`,
    9,
    false,
    [100, 116, 139]
  );
  y += 6;

  addLine(
    `Status: ${record.validation_report.status}   |   Risk Score: ${record.validation_report.risk_score}/100   |   Confidence: ${Math.round((record.extraction_metadata.confidence ?? 0) * 100)}%`,
    11,
    true,
    record.validation_report.status === 'PASS'
      ? [22, 163, 74]
      : record.validation_report.status === 'WARNING'
        ? [217, 119, 6]
        : [220, 38, 38]
  );
  y += 6;

  addLine('Document & Party Details', 12, true);
  addLine(`Invoice Number: ${record.invoice.invoice_number.value ?? 'MISSING'}   |   Date: ${record.invoice.invoice_date.value ?? 'MISSING'}   |   Due: ${record.invoice.due_date.value ?? 'N/A'}`);
  addLine(`Vendor: ${record.vendor.name.value ?? 'MISSING'}   |   Vendor GSTIN: ${record.vendor.gstin.value ?? 'Not Present'}`);
  addLine(`Customer: ${record.customer.name.value ?? 'N/A'}   |   Customer GSTIN: ${record.customer.gstin.value ?? 'N/A'}`);
  y += 4;

  const curr = record.invoice.currency.value ?? 'INR';
  addLine('Financial Summary', 12, true);
  addLine(
    `Subtotal: ${curr} ${record.financial_summary.subtotal.value ?? 'N/A'}   |   Discount: ${record.financial_summary.discount.value ?? 0}   |   Tax: ${record.tax_details.tax_amount.value ?? 0}   |   Grand Total: ${curr} ${record.financial_summary.grand_total.value ?? 'N/A'}`
  );
  y += 6;

  const addChecksSection = (title: string, checks: typeof record.validation_report.failed_checks, color: [number, number, number]) => {
    if (checks.length === 0) return;
    addLine(`${title} (${checks.length})`, 12, true, color);
    checks.forEach((c) => {
      addLine(`[${c.status}] ${c.title}: ${c.message}`, 9.5, false, [30, 41, 59]);
    });
    y += 4;
  };

  addChecksSection('Failed Checks', record.validation_report.failed_checks, [220, 38, 38]);
  addChecksSection('Warnings', record.validation_report.warnings, [217, 119, 6]);
  addChecksSection('AI Observations (Potential Issues)', record.validation_report.anomalies, [217, 119, 6]);
  addChecksSection('Passed Checks', record.validation_report.passed_checks, [22, 163, 74]);

  if (record.ai_insights.recommended_actions.length > 0) {
    addLine('Recommended Finance Actions', 12, true);
    record.ai_insights.recommended_actions.forEach((act) => addLine(`- ${act}`, 9.5));
  }

  const invName = record.invoice.invoice_number.value || record.id;
  doc.save(`veriflow-report-${invName}.pdf`);
}
