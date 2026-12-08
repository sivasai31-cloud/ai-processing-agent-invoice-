import type { SamplePreset } from '../shared/sampleInvoices';

function formatMoney(n: number, currency: string): string {
  const prefix = currency === 'INR' ? 'INR ' : `${currency} `;
  return `${prefix}${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Generates an authentic, crisp PNG invoice document on an offscreen HTML5 canvas
 * so sample invoices go through the real file-upload & Gemini multimodal extraction pipeline.
 */
export async function generateSampleInvoicePng(preset: SamplePreset): Promise<{
  file: File;
  dataUrl: string;
}> {
  const width = 1000;
  const height = 1280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas context.');
  }

  // Paper background
  ctx.fillStyle = preset.lowQualityScan ? '#eceae2' : '#ffffff';
  ctx.fillRect(0, 0, width, height);

  if (preset.lowQualityScan) {
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-0.012);
    ctx.translate(-width / 2, -height / 2);
  }

  // Top header band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, 14);

  // Vendor header (left)
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(preset.vendorName, 60, 85);

  ctx.fillStyle = '#475569';
  ctx.font = '16px Arial, sans-serif';
  if (preset.vendorAddress) {
    ctx.fillText(preset.vendorAddress, 60, 120);
  }
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 16px monospace';
  if (preset.vendorGstin) {
    ctx.fillText(`GSTIN: ${preset.vendorGstin}`, 60, 152);
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('GSTIN: Not Provided', 60, 152);
  }

  // TAX INVOICE title & metadata (right)
  ctx.fillStyle = '#059669';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('TAX INVOICE', width - 60, 82);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(`Invoice No: ${preset.invoiceNumber ?? ''}`, 620, 122);
  ctx.font = '15px monospace';
  ctx.fillText(`Invoice Date: ${preset.invoiceDate}`, 620, 150);
  ctx.fillText(`Due Date: ${preset.dueDate}`, 620, 178);
  ctx.fillText(`Currency: ${preset.currency}`, 620, 206);
  if (preset.poNumber) {
    ctx.fillText(`PO Number: ${preset.poNumber}`, 620, 234);
  }

  // Divider
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(60, 260);
  ctx.lineTo(width - 60, 260);
  ctx.stroke();

  // Bill To block
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillText('BILL TO', 60, 295);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText(preset.customerName, 60, 325);
  ctx.fillStyle = '#475569';
  ctx.font = '15px Arial, sans-serif';
  ctx.fillText(preset.customerAddress, 60, 353);
  if (preset.customerGstin) {
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 15px monospace';
    ctx.fillText(`Customer GSTIN: ${preset.customerGstin}`, 60, 382);
  }

  // Line Items Table Header
  const tableTop = 430;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(60, tableTop, width - 120, 44);
  ctx.strokeStyle = '#cbd5e1';
  ctx.strokeRect(60, tableTop, width - 120, 44);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText('Description / HSN', 76, tableTop + 27);
  ctx.fillText('Qty', 470, tableTop + 27);
  ctx.fillText('Unit Price', 550, tableTop + 27);
  ctx.fillText('Tax %', 685, tableTop + 27);
  ctx.fillText('Tax Amt', 765, tableTop + 27);
  ctx.fillText('Amount', 865, tableTop + 27);

  let rowY = tableTop + 44;
  let subtotal = 0;
  preset.lines.forEach((line) => {
    const preTax = line.qty * line.unitPrice;
    const taxAmt = Math.round((preTax * line.taxRate) / 100);
    subtotal += preTax;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(60, rowY, width - 120, 62);
    ctx.strokeStyle = '#e2e8f0';
    ctx.strokeRect(60, rowY, width - 120, 62);

    ctx.fillStyle = '#0f172a';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText(line.description.slice(0, 40), 76, rowY + 26);
    ctx.fillStyle = '#64748b';
    ctx.font = '12px monospace';
    ctx.fillText(`HSN/SAC: ${line.hsn}`, 76, rowY + 46);

    ctx.fillStyle = '#0f172a';
    ctx.font = '14px monospace';
    ctx.fillText(String(line.qty), 472, rowY + 34);
    ctx.fillText(line.unitPrice.toLocaleString('en-IN'), 550, rowY + 34);
    ctx.fillText(`${line.taxRate}%`, 688, rowY + 34);
    ctx.fillText(taxAmt.toLocaleString('en-IN'), 765, rowY + 34);
    ctx.fillText(preTax.toLocaleString('en-IN'), 865, rowY + 34);

    rowY += 62;
  });

  // Totals block
  const totalsY = Math.max(rowY + 60, 740);
  const taxable = subtotal - preset.discount;
  const taxRate = preset.lines[0]?.taxRate ?? 18;
  const taxAmount = Math.round((taxable * taxRate) / 100);
  const cgst = preset.taxMode === 'INTRA' ? taxAmount / 2 : 0;
  const sgst = preset.taxMode === 'INTRA' ? taxAmount / 2 : 0;
  const igst = preset.taxMode === 'INTER' ? taxAmount : 0;

  const summaryRows: Array<[string, string, boolean?]> = [
    ['Subtotal', formatMoney(subtotal, preset.currency)],
    ['Discount', formatMoney(preset.discount, preset.currency)],
    ['Other Charges', formatMoney(preset.otherCharges, preset.currency)],
    ['Tax Rate', `${taxRate}%`],
    ['Total Tax Amount', formatMoney(taxAmount, preset.currency)],
  ];
  if (preset.taxMode === 'INTRA') {
    summaryRows.push([`CGST (${taxRate / 2}%)`, formatMoney(cgst, preset.currency)]);
    summaryRows.push([`SGST (${taxRate / 2}%)`, formatMoney(sgst, preset.currency)]);
  } else {
    summaryRows.push([`IGST (${taxRate}%)`, formatMoney(igst, preset.currency)]);
  }
  summaryRows.push(['GRAND TOTAL', formatMoney(preset.printedGrandTotal, preset.currency), true]);

  let sy = totalsY;
  summaryRows.forEach(([label, val, bold]) => {
    if (bold) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(560, sy - 24, width - 620, 44);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 17px monospace';
    } else {
      ctx.fillStyle = '#334155';
      ctx.font = '15px monospace';
    }
    ctx.textAlign = 'left';
    ctx.fillText(label, 575, sy + 4);
    ctx.textAlign = 'right';
    ctx.fillText(val, width - 75, sy + 4);
    sy += 38;
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '13px Arial, sans-serif';
  ctx.fillText('Generated Veriflow Sample Document for Audit Pipeline Demonstration.', 60, height - 55);

  if (preset.lowQualityScan) {
    // Simulate subtle scan grain / low contrast wash
    ctx.restore();
    ctx.fillStyle = 'rgba(200, 196, 184, 0.28)';
    ctx.fillRect(0, 0, width, height);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
  });

  const file = new File([blob], `${preset.key}.png`, { type: 'image/png' });
  return { file, dataUrl };
}
