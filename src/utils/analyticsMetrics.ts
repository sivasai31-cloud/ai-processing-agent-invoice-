import type { InvoiceAuditRecord } from '../shared/types';
import { parseStrictDate } from '../shared/validationEngine';

export interface WorkspaceMetrics {
  totalCount: number;
  passedCount: number;
  warningCount: number;
  failedCount: number;
  totalValue: number;
  avgConfidencePct: number;
  avgProcessingMs: number;
  reviewRequiredCount: number;
  statusDistribution: Array<{ name: string; count: number; fill: string }>;
  monthlySeries: Array<{
    month: string;
    total: number;
    passed: number;
    warnings: number;
    failed: number;
    value: number;
    avgConfidence: number;
  }>;
  vendorSpending: Array<{ vendor: string; total: number; count: number }>;
  taxDistribution: Array<{ name: string; value: number }>;
  warningBreakdown: Array<{ name: string; count: number }>;
  commonFailures: Array<{ name: string; count: number }>;
}

export function computeWorkspaceMetrics(records: InvoiceAuditRecord[]): WorkspaceMetrics {
  const totalCount = records.length;
  let passedCount = 0;
  let warningCount = 0;
  let failedCount = 0;
  let totalValue = 0;
  let confSum = 0;
  let msSum = 0;
  let reviewRequiredCount = 0;

  const monthMap = new Map<
    string,
    { total: number; passed: number; warnings: number; failed: number; value: number; confSum: number }
  >();
  const vendorMap = new Map<string, { total: number; count: number }>();
  const warningMap = new Map<string, number>();
  const failureMap = new Map<string, number>();

  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let otherTaxTotal = 0;

  records.forEach((rec) => {
    const status = rec.validation_report.status;
    if (status === 'PASS') passedCount++;
    else if (status === 'WARNING') warningCount++;
    else failedCount++;

    const grandTotal = rec.financial_summary.grand_total.value ?? 0;
    totalValue += grandTotal;
    const conf = (rec.extraction_metadata.confidence ?? 0) * 100;
    confSum += conf;
    msSum += rec.extraction_metadata.processing_ms || 0;
    if (rec.extraction_metadata.review_required) reviewRequiredCount++;

    const parsedDate = parseStrictDate(rec.invoice.invoice_date.value);
    const monthKey = parsedDate.iso
      ? parsedDate.iso.slice(0, 7)
      : rec.file_meta.uploaded_at.slice(0, 7) || 'Unknown';

    const mEntry = monthMap.get(monthKey) ?? {
      total: 0,
      passed: 0,
      warnings: 0,
      failed: 0,
      value: 0,
      confSum: 0,
    };
    mEntry.total++;
    if (status === 'PASS') mEntry.passed++;
    else if (status === 'WARNING') mEntry.warnings++;
    else mEntry.failed++;
    mEntry.value += grandTotal;
    mEntry.confSum += conf;
    monthMap.set(monthKey, mEntry);

    const vendorName = rec.vendor.name.value ?? 'Unknown Vendor';
    const vEntry = vendorMap.get(vendorName) ?? { total: 0, count: 0 };
    vEntry.total += grandTotal;
    vEntry.count++;
    vendorMap.set(vendorName, vEntry);

    const cgst = rec.tax_details.cgst.value ?? 0;
    const sgst = rec.tax_details.sgst.value ?? 0;
    const igst = rec.tax_details.igst.value ?? 0;
    const taxAmt = rec.tax_details.tax_amount.value ?? 0;
    cgstTotal += cgst;
    sgstTotal += sgst;
    igstTotal += igst;
    if (cgst === 0 && sgst === 0 && igst === 0 && taxAmt > 0) {
      otherTaxTotal += taxAmt;
    }

    rec.validation_report.warnings.forEach((w) => {
      warningMap.set(w.title, (warningMap.get(w.title) ?? 0) + 1);
    });
    rec.validation_report.anomalies.forEach((a) => {
      warningMap.set(a.title, (warningMap.get(a.title) ?? 0) + 1);
    });
    rec.validation_report.failed_checks.forEach((f) => {
      failureMap.set(f.title, (failureMap.get(f.title) ?? 0) + 1);
    });
  });

  const monthlySeries = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, d]) => ({
      month,
      total: d.total,
      passed: d.passed,
      warnings: d.warnings,
      failed: d.failed,
      value: Math.round(d.value),
      avgConfidence: d.total > 0 ? Math.round(d.confSum / d.total) : 0,
    }));

  const vendorSpending = Array.from(vendorMap.entries())
    .map(([vendor, d]) => ({
      vendor: vendor.length > 22 ? `${vendor.slice(0, 20)}...` : vendor,
      total: Math.round(d.total),
      count: d.count,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  const taxDistribution = [
    { name: 'CGST', value: Math.round(cgstTotal) },
    { name: 'SGST', value: Math.round(sgstTotal) },
    { name: 'IGST', value: Math.round(igstTotal) },
    { name: 'Other Tax', value: Math.round(otherTaxTotal) },
  ].filter((t) => t.value > 0);

  const warningBreakdown = Array.from(warningMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const commonFailures = Array.from(failureMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    totalCount,
    passedCount,
    warningCount,
    failedCount,
    totalValue: Math.round(totalValue),
    avgConfidencePct: totalCount > 0 ? Math.round(confSum / totalCount) : 0,
    avgProcessingMs: totalCount > 0 ? Math.round(msSum / totalCount) : 0,
    reviewRequiredCount,
    statusDistribution: [
      { name: 'Passed', count: passedCount, fill: '#D5FF32' },
      { name: 'Warnings', count: warningCount, fill: '#A1A69C' },
      { name: 'Failed', count: failedCount, fill: '#F7F8F5' },
    ],
    monthlySeries,
    vendorSpending,
    taxDistribution,
    warningBreakdown,
    commonFailures,
  };
}
