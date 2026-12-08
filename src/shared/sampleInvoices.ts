import { computeGstinCheckDigit } from './gst';
import type { ExtractedField, InvoiceAuditRecord } from './types';
import { runDeterministicValidation } from './validationEngine';

function f<T>(
  value: T | null,
  confidence = 0.97,
  bounding_box: [number, number, number, number] | null = null,
  source_text?: string
): ExtractedField<T> {
  return {
    value,
    confidence,
    source_text: source_text ?? (value !== null ? String(value) : null),
    page: 1,
    bounding_box,
    review_status: value === null ? 'MISSING' : confidence < 0.75 ? 'NEEDS_REVIEW' : 'VERIFIED',
  };
}

const VALID_VENDOR_GSTIN = `27AABCA1234F1Z${computeGstinCheckDigit('27AABCA1234F1Z')}`;
const VALID_CUSTOMER_GSTIN = `27AAACV5678K1Z${computeGstinCheckDigit('27AAACV5678K1Z')}`;
const VALID_KA_GSTIN = `29AABCN8821D1Z${computeGstinCheckDigit('29AABCN8821D1Z')}`;
const VALID_DL_GSTIN = `07AABCM3319Q1Z${computeGstinCheckDigit('07AABCM3319Q1Z')}`;

export interface SamplePreset {
  key: string;
  label: string;
  scenario: string;
  expectedOutcome: 'PASS' | 'WARNING' | 'FAILED';
  invoiceNumber: string | null;
  invoiceDate: string;
  dueDate: string;
  currency: string;
  poNumber: string | null;
  vendorName: string;
  vendorAddress: string | null;
  vendorGstin: string | null;
  customerName: string;
  customerAddress: string;
  customerGstin: string | null;
  lines: Array<{
    description: string;
    hsn: string;
    qty: number;
    unitPrice: number;
    taxRate: number;
  }>;
  discount: number;
  otherCharges: number;
  printedGrandTotal: number;
  taxMode: 'INTRA' | 'INTER';
  lowQualityScan?: boolean;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    key: 'standard-gst',
    label: 'Standard GST Invoice',
    scenario: 'Clean intra-state tax invoice with matching line-item arithmetic and valid GSTIN checksums.',
    expectedOutcome: 'PASS',
    invoiceNumber: 'INV-2026-0842',
    invoiceDate: '2026-12-02',
    dueDate: '2026-12-31',
    currency: 'INR',
    poNumber: 'PO-VF-4109',
    vendorName: 'Apex Cloud Infrastructure Pvt Ltd',
    vendorAddress: '14th Floor, One BKC, Bandra East, Mumbai 400051',
    vendorGstin: VALID_VENDOR_GSTIN,
    customerName: 'Veriflow Labs Pvt Ltd',
    customerAddress: 'Level 6, Andheri East Tech Park, Mumbai 400069',
    customerGstin: VALID_CUSTOMER_GSTIN,
    lines: [
      { description: 'GPU Inference Cluster — Dedicated Node', hsn: '998315', qty: 4, unitPrice: 45000, taxRate: 18 },
      { description: 'Managed Audit Storage (10 TB NVMe)', hsn: '998315', qty: 2, unitPrice: 12500, taxRate: 18 },
    ],
    discount: 5000,
    otherCharges: 0,
    printedGrandTotal: 236000, // (180000 + 25000 - 5000) * 1.18 = 200000 + 36000 = 236000
    taxMode: 'INTRA',
  },
  {
    key: 'incorrect-total',
    label: 'Incorrect Grand Total',
    scenario: 'Vendor invoice prints an inflated grand total (+14,500 variance against subtotal + IGST).',
    expectedOutcome: 'FAILED',
    invoiceNumber: 'NX-2026-0915',
    invoiceDate: '2026-12-03',
    dueDate: '2026-12-28',
    currency: 'INR',
    poNumber: 'PO-VF-4120',
    vendorName: 'Nexus Precision Components Ltd',
    vendorAddress: 'Plot 42, Peenya Industrial Area, Bengaluru 560058',
    vendorGstin: VALID_KA_GSTIN,
    customerName: 'Veriflow Labs Pvt Ltd',
    customerAddress: 'Level 6, Andheri East Tech Park, Mumbai 400069',
    customerGstin: VALID_CUSTOMER_GSTIN,
    lines: [
      { description: 'Optical Document Scanner Array X4', hsn: '847160', qty: 3, unitPrice: 38000, taxRate: 18 },
      { description: 'Calibration & Firmware Kit', hsn: '998719', qty: 1, unitPrice: 16000, taxRate: 18 },
    ],
    discount: 0,
    otherCharges: 2500,
    printedGrandTotal: 170400, // True total: 130000 + 23400 + 2500 = 155900 (variance +14500)
    taxMode: 'INTER',
  },
  {
    key: 'missing-inv-number',
    label: 'Missing Invoice Number',
    scenario: 'Logistics bill omits the mandatory invoice identifier and purchase order reference.',
    expectedOutcome: 'FAILED',
    invoiceNumber: null,
    invoiceDate: '2026-12-01',
    dueDate: '2026-12-20',
    currency: 'INR',
    poNumber: null,
    vendorName: 'Meridian Freight & Logistics LLP',
    vendorAddress: 'Sector 18, Aerocity Cargo Hub, New Delhi 110037',
    vendorGstin: VALID_DL_GSTIN,
    customerName: 'Veriflow Labs Pvt Ltd',
    customerAddress: 'Level 6, Andheri East Tech Park, Mumbai 400069',
    customerGstin: VALID_CUSTOMER_GSTIN,
    lines: [
      { description: 'Express Armored Document Courier (12 Trips)', hsn: '996812', qty: 12, unitPrice: 3500, taxRate: 18 },
    ],
    discount: 0,
    otherCharges: 0,
    printedGrandTotal: 49560,
    taxMode: 'INTER',
  },
  {
    key: 'missing-gstin',
    label: 'Missing GSTIN',
    scenario: 'Agency invoice applies 18% GST tax without printing a registered Vendor GSTIN.',
    expectedOutcome: 'FAILED',
    invoiceNumber: 'HCS-2026-774',
    invoiceDate: '2026-12-04',
    dueDate: '2026-12-25',
    currency: 'INR',
    poNumber: 'PO-VF-4144',
    vendorName: 'Horizon Creative Studio',
    vendorAddress: 'Koregaon Park Lane 7, Pune 411001',
    vendorGstin: null,
    customerName: 'Veriflow Labs Pvt Ltd',
    customerAddress: 'Level 6, Andheri East Tech Park, Mumbai 400069',
    customerGstin: VALID_CUSTOMER_GSTIN,
    lines: [
      { description: 'Annual Financial Audit Report Design', hsn: '998391', qty: 1, unitPrice: 75000, taxRate: 18 },
    ],
    discount: 0,
    otherCharges: 0,
    printedGrandTotal: 88500,
    taxMode: 'INTRA',
  },
  {
    key: 'duplicate-invoice',
    label: 'Duplicate Invoice',
    scenario: 'Resubmission of INV-2026-0842 from Apex Cloud Infrastructure already in Demo Workspace.',
    expectedOutcome: 'FAILED',
    invoiceNumber: 'INV-2026-0842',
    invoiceDate: '2026-12-02',
    dueDate: '2026-12-31',
    currency: 'INR',
    poNumber: 'PO-VF-4109',
    vendorName: 'Apex Cloud Infrastructure Pvt Ltd',
    vendorAddress: '14th Floor, One BKC, Bandra East, Mumbai 400051',
    vendorGstin: VALID_VENDOR_GSTIN,
    customerName: 'Veriflow Labs Pvt Ltd',
    customerAddress: 'Level 6, Andheri East Tech Park, Mumbai 400069',
    customerGstin: VALID_CUSTOMER_GSTIN,
    lines: [
      { description: 'GPU Inference Cluster — Dedicated Node', hsn: '998315', qty: 4, unitPrice: 45000, taxRate: 18 },
      { description: 'Managed Audit Storage (10 TB NVMe)', hsn: '998315', qty: 2, unitPrice: 12500, taxRate: 18 },
    ],
    discount: 5000,
    otherCharges: 0,
    printedGrandTotal: 236000,
    taxMode: 'INTRA',
  },
  {
    key: 'low-quality-scan',
    label: 'Low-Quality Scanned Invoice',
    scenario: 'Skewed, low-contrast thermal scan producing low confidence scores requiring manual verification.',
    expectedOutcome: 'WARNING',
    invoiceNumber: 'SCN-4410',
    invoiceDate: '2026-11-29',
    dueDate: '2026-12-19',
    currency: 'INR',
    poNumber: 'PO-VF-4088',
    vendorName: 'Kaveri Office Automation',
    vendorAddress: 'MG Road, Bengaluru 560001',
    vendorGstin: VALID_KA_GSTIN,
    customerName: 'Veriflow Labs Pvt Ltd',
    customerAddress: 'Level 6, Andheri East Tech Park, Mumbai 400069',
    customerGstin: VALID_CUSTOMER_GSTIN,
    lines: [
      { description: 'Thermal Archival Paper Rolls (Box of 50)', hsn: '481190', qty: 10, unitPrice: 1800, taxRate: 12 },
    ],
    discount: 0,
    otherCharges: 0,
    printedGrandTotal: 20160,
    taxMode: 'INTER',
    lowQualityScan: true,
  },
];

function buildDemoRecordFromPreset(
  id: string,
  preset: SamplePreset,
  uploadedAt: string,
  existing: InvoiceAuditRecord[]
): InvoiceAuditRecord {
  const subtotal = preset.lines.reduce((acc, l) => acc + l.qty * l.unitPrice, 0);
  const taxable = subtotal - preset.discount;
  const taxRate = preset.lines[0]?.taxRate ?? 18;
  const taxAmount = Math.round((taxable * taxRate) / 100);
  const cgst = preset.taxMode === 'INTRA' ? taxAmount / 2 : 0;
  const sgst = preset.taxMode === 'INTRA' ? taxAmount / 2 : 0;
  const igst = preset.taxMode === 'INTER' ? taxAmount : 0;
  const baseConf = preset.lowQualityScan ? 0.66 : 0.97;

  const record: InvoiceAuditRecord = {
    id,
    workspace_mode: 'demo',
    file_meta: {
      name: `${preset.key}.png`,
      size: 184320,
      mime_type: 'image/png',
      page_count: 1,
      uploaded_at: uploadedAt,
      is_sample: true,
      sample_key: preset.key,
    },
    invoice: {
      invoice_number: f(preset.invoiceNumber, preset.lowQualityScan ? 0.68 : 0.99, [95, 650, 130, 920]),
      invoice_date: f(preset.invoiceDate, baseConf, [135, 650, 165, 920]),
      due_date: f(preset.dueDate, preset.lowQualityScan ? 0.61 : 0.96, [170, 650, 200, 920]),
      currency: f(preset.currency, 0.99, [205, 650, 232, 920]),
      purchase_order_number: f(preset.poNumber, preset.poNumber ? 0.95 : 0, preset.poNumber ? [236, 650, 265, 920] : null),
    },
    vendor: {
      name: f(preset.vendorName, baseConf, [90, 60, 130, 500]),
      address: f(preset.vendorAddress, preset.vendorAddress ? baseConf : 0, [135, 60, 185, 500]),
      gstin: f(preset.vendorGstin, preset.vendorGstin ? (preset.lowQualityScan ? 0.64 : 0.98) : 0, preset.vendorGstin ? [190, 60, 222, 420] : null),
    },
    customer: {
      name: f(preset.customerName, 0.97, [265, 60, 295, 450]),
      address: f(preset.customerAddress, 0.95, [300, 60, 345, 500]),
      gstin: f(preset.customerGstin, 0.98, [350, 60, 380, 420]),
    },
    line_items: preset.lines.map((l, idx) => {
      const pre = l.qty * l.unitPrice;
      const lineTax = Math.round((pre * l.taxRate) / 100);
      const yBase = 435 + idx * 55;
      return {
        id: `li-${idx + 1}`,
        description: f(l.description, baseConf, [yBase, 60, yBase + 40, 440]),
        quantity: f(l.qty, baseConf, [yBase, 455, yBase + 40, 530]),
        unit_price: f(l.unitPrice, preset.lowQualityScan ? 0.59 : 0.98, [yBase, 540, yBase + 40, 660]),
        tax_rate: f(l.taxRate, 0.98, [yBase, 670, yBase + 40, 740]),
        tax_amount: f(lineTax, 0.97, [yBase, 750, yBase + 40, 830]),
        line_total: f(pre, baseConf, [yBase, 840, yBase + 40, 940]),
        hsn_sac: f(l.hsn, 0.96),
      };
    }),
    financial_summary: {
      subtotal: f(subtotal, baseConf, [640, 650, 675, 940]),
      discount: f(preset.discount, 0.97, [680, 650, 710, 940]),
      other_charges: f(preset.otherCharges, 0.97, [715, 650, 745, 940]),
      grand_total: f(preset.printedGrandTotal, preset.lowQualityScan ? 0.69 : 0.99, [835, 650, 880, 940]),
    },
    tax_details: {
      tax_rate: f(taxRate, 0.98, [750, 650, 775, 940]),
      tax_amount: f(taxAmount, 0.97, [778, 650, 805, 940]),
      cgst: f(cgst, 0.98, [780, 650, 802, 940]),
      sgst: f(sgst, 0.98, [804, 650, 828, 940]),
      igst: f(igst, 0.98, [780, 650, 805, 940]),
    },
    extraction_metadata: {
      confidence: preset.lowQualityScan ? 0.65 : 0.97,
      source_pages: [1],
      review_required: preset.expectedOutcome !== 'PASS',
      model_used: 'gemini-4-hydrogen',
      processing_ms: 1640,
      extracted_at: uploadedAt,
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
      missing_summary: preset.key === 'missing-inv-number'
        ? ['Invoice number and purchase order reference are absent from the document header.']
        : preset.key === 'missing-gstin'
          ? ['Vendor GSTIN is missing despite 18% GST being charged on the line item.']
          : [],
      failure_explanations: preset.key === 'incorrect-total'
        ? ['Printed grand total (INR 170,400) exceeds calculated subtotal + IGST + charges (INR 155,900) by INR 14,500.']
        : preset.key === 'missing-inv-number'
          ? ['Mandatory compliance field invoice_number is null, blocking accounts payable posting.']
          : preset.key === 'missing-gstin'
            ? ['Tax invoices charging GST require a valid 15-character Vendor GSTIN for input tax credit.']
            : [],
      manual_review_items: preset.lowQualityScan
        ? ['Verify unit price (INR 1,800) and due date (2026-12-19) on the low-contrast thermal scan.']
        : [],
      arithmetic_discrepancies: preset.key === 'incorrect-total'
        ? ['Expected INR 155,900 vs printed INR 170,400 (+14,500 discrepancy).']
        : [],
      potential_anomalies: preset.lowQualityScan
        ? ['Potential image degradation detected in line-item numeric column; confirm figures before approval.']
        : [],
      recommended_actions: preset.expectedOutcome === 'PASS'
        ? ['All deterministic arithmetic and GST checks passed; ready for standard AP approval workflow.']
        : ['Hold payment release until flagged fields are verified or corrected with the vendor.'],
    },
  };

  record.validation_report = runDeterministicValidation(record, {
    existingInvoices: existing,
    referenceDate: new Date('2026-12-08T00:00:00Z'),
  });
  return record;
}

export function buildDemoWorkspaceInvoices(): InvoiceAuditRecord[] {
  const list: InvoiceAuditRecord[] = [];
  const timestamps = [
    '2026-12-02T09:15:00Z',
    '2026-12-03T11:40:00Z',
    '2026-12-04T14:22:00Z',
    '2026-12-05T16:05:00Z',
    '2026-12-06T10:12:00Z',
  ];

  // Seed 4 primary demo records (excluding duplicate so user can test duplicate submission live or view clean history)
  const seededPresets = [
    SAMPLE_PRESETS[0],
    SAMPLE_PRESETS[1],
    SAMPLE_PRESETS[2],
    SAMPLE_PRESETS[3],
    SAMPLE_PRESETS[5],
  ];

  seededPresets.forEach((preset, i) => {
    const rec = buildDemoRecordFromPreset(`demo-${preset.key}`, preset, timestamps[i], list);
    list.push(rec);
  });

  return list.reverse();
}
