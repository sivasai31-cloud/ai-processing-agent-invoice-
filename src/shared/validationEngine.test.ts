import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGstinCheckDigit, validateIndianGstin } from './gst';
import { buildStructuredAuditJson, parseStrictDate, runDeterministicValidation } from './validationEngine';
import type { ExtractedField, InvoiceAuditRecord } from './types';

function field<T>(value: T | null, confidence = 0.98): ExtractedField<T> {
  return {
    value,
    confidence,
    source_text: value !== null ? String(value) : null,
    page: 1,
    bounding_box: null,
    review_status: value === null ? 'MISSING' : confidence < 0.75 ? 'NEEDS_REVIEW' : 'VERIFIED',
  };
}

function makeValidRecord(overrides: Partial<InvoiceAuditRecord> = {}): InvoiceAuditRecord {
  const base: InvoiceAuditRecord = {
    id: 'inv-test-1',
    workspace_mode: 'live',
    file_meta: {
      name: 'invoice.pdf',
      size: 102400,
      mime_type: 'application/pdf',
      page_count: 1,
      uploaded_at: '2026-12-01T10:00:00Z',
    },
    invoice: {
      invoice_number: field('INV-2026-001'),
      invoice_date: field('2026-12-01'),
      due_date: field('2026-12-31'),
      currency: field('INR'),
      purchase_order_number: field('PO-901'),
    },
    vendor: {
      name: field('Apex Cloud Pvt Ltd'),
      address: field('Bandra Kurla Complex, Mumbai 400051'),
      gstin: field('27AAPFU0939F1ZV'),
    },
    customer: {
      name: field('Veriflow Labs Pvt Ltd'),
      address: field('Andheri East, Mumbai 400069'),
      gstin: field('27AAACR5055K1Z1'),
    },
    line_items: [
      {
        id: 'li-1',
        description: field('Enterprise Compute Cluster'),
        quantity: field(2),
        unit_price: field(50000),
        tax_rate: field(18),
        tax_amount: field(18000),
        line_total: field(100000),
      },
    ],
    financial_summary: {
      subtotal: field(100000),
      discount: field(0),
      other_charges: field(0),
      grand_total: field(118000),
    },
    tax_details: {
      tax_rate: field(18),
      tax_amount: field(18000),
      cgst: field(9000),
      sgst: field(9000),
      igst: field(0),
    },
    extraction_metadata: {
      confidence: 0.98,
      source_pages: [1],
      review_required: false,
      model_used: 'gemini-4-hydrogen',
      processing_ms: 1420,
      extracted_at: '2026-12-01T10:00:02Z',
    },
    validation_report: {
      status: 'PASS',
      risk_score: 0,
      summary: { passed: 0, warnings: 0, failed: 0 },
      passed_checks: [],
      warnings: [],
      failed_checks: [],
      anomalies: [],
    },
    ai_insights: {
      missing_summary: [],
      failure_explanations: [],
      manual_review_items: [],
      arithmetic_discrepancies: [],
      potential_anomalies: [],
      recommended_actions: [],
    },
    ...overrides,
  };
  return base;
}

test('Indian GSTIN MOD-36 checksum validates genuine and rejects corrupted GSTINs', () => {
  const checkDigit = computeGstinCheckDigit('27AAACR5055K1Z');
  assert.ok(checkDigit);
  const validGstin = `27AAACR5055K1Z${checkDigit}`;
  const validResult = validateIndianGstin(validGstin);
  assert.equal(validResult.formatValid, true);
  assert.equal(validResult.stateCodeValid, true);
  assert.equal(validResult.checksumValid, true);
  assert.equal(validResult.stateName, 'Maharashtra');

  const corrupted = `27AAACR5055K1Z${checkDigit === '0' ? '1' : '0'}`;
  const invalidResult = validateIndianGstin(corrupted);
  assert.equal(invalidResult.formatValid, true);
  assert.equal(invalidResult.checksumValid, false);

  const badFormat = validateIndianGstin('INVALID-GST');
  assert.equal(badFormat.formatValid, false);
});

test('Clean intra-state GST invoice passes all deterministic checks', () => {
  const cDigit = computeGstinCheckDigit('27AAACR5055K1Z')!;
  const record = makeValidRecord();
  record.customer.gstin = field(`27AAACR5055K1Z${cDigit}`);

  const report = runDeterministicValidation(record, {
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });
  assert.equal(report.status, 'PASS');
  assert.equal(report.failed_checks.length, 0);
  assert.equal(report.warnings.length, 0);
  assert.equal(report.risk_score, 0);
});

test('Detects arithmetic discrepancy in grand total and flips back to PASS after manual correction', () => {
  const cDigit = computeGstinCheckDigit('27AAACR5055K1Z')!;
  const record = makeValidRecord();
  record.customer.gstin = field(`27AAACR5055K1Z${cDigit}`);
  record.financial_summary.grand_total = field(125000); // Off by +7000

  const failedReport = runDeterministicValidation(record, {
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });
  assert.equal(failedReport.status, 'FAILED');
  assert.ok(failedReport.failed_checks.some((c) => c.id === 'fin-grand-total-equation'));

  // Simulate user manual review edit
  record.financial_summary.grand_total = { ...field(118000), review_status: 'CORRECTED' };
  const fixedReport = runDeterministicValidation(record, {
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });
  assert.equal(fixedReport.status, 'PASS');
  assert.equal(fixedReport.failed_checks.length, 0);
});

test('Rejects invalid calendar dates and due dates preceding invoice date', () => {
  assert.equal(parseStrictDate('2026-02-30').valid, false);
  assert.equal(parseStrictDate('2026-12-05').valid, true);

  const record = makeValidRecord();
  record.invoice.due_date = field('2026-11-15'); // Before invoice_date 2026-12-01
  const report = runDeterministicValidation(record, {
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });
  assert.equal(report.status, 'FAILED');
  assert.ok(report.failed_checks.some((c) => c.id === 'date-due-order'));
});

test('Rejects simultaneous CGST/SGST and IGST under GST rules', () => {
  const record = makeValidRecord();
  record.tax_details.igst = field(9000);
  const report = runDeterministicValidation(record, {
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });
  assert.equal(report.status, 'FAILED');
  assert.ok(report.failed_checks.some((c) => c.id === 'gst-mutual-exclusivity'));
});

test('Flags exact duplicate invoice number for the same vendor', () => {
  const existing = makeValidRecord({ id: 'inv-existing-1' });
  const incoming = makeValidRecord({ id: 'inv-new-2' });

  const report = runDeterministicValidation(incoming, {
    existingInvoices: [existing],
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });
  assert.equal(report.status, 'FAILED');
  assert.ok(report.failed_checks.some((c) => c.id === 'dup-exact-invoice'));
});

test('Separates AI-generated suspicions from deterministic rule failures', () => {
  const cDigit = computeGstinCheckDigit('27AAACR5055K1Z')!;
  const record = makeValidRecord();
  record.customer.gstin = field(`27AAACR5055K1Z${cDigit}`);

  const report = runDeterministicValidation(record, {
    referenceDate: new Date('2026-12-08T00:00:00Z'),
    aiSuspicions: [
      {
        title: 'Round-number unit price',
        explanation: 'Unit price is an exact round number (50,000), which may warrant spot verification.',
        severity: 'WARNING',
      },
    ],
  });
  assert.equal(report.status, 'WARNING');
  assert.equal(report.failed_checks.length, 0);
  assert.equal(report.anomalies.length, 1);
  assert.equal(report.anomalies[0].is_ai_suspicion, true);
});

test('buildStructuredAuditJson outputs clean Section 9 schema without internal UI blobs', () => {
  const record = makeValidRecord();
  const json = buildStructuredAuditJson(record);
  assert.equal(json.invoice.invoice_number, 'INV-2026-001');
  assert.equal(json.financial_summary.grand_total, 118000);
  assert.equal(json.line_items.length, 1);
  assert.ok('validation_report' in json);
  assert.ok(!('file_meta' in json));
});
