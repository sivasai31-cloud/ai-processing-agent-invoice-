import { z } from 'zod';

export type ReviewStatus = 'VERIFIED' | 'NEEDS_REVIEW' | 'MISSING' | 'CORRECTED';
export type ValidationStatus = 'PASS' | 'WARNING' | 'FAILED';

export type ValidationCategory =
  | 'MANDATORY_FIELDS'
  | 'DATE_VALIDATION'
  | 'FINANCIAL_ARITHMETIC'
  | 'INDIAN_GST'
  | 'DUPLICATE_DETECTION'
  | 'ANOMALY_DETECTION';

export interface ExtractedField<T = string | number> {
  value: T | null;
  confidence: number;
  source_text: string | null;
  page: number | null;
  bounding_box: [number, number, number, number] | null; // [ymin, xmin, ymax, xmax] normalized 0-1000
  review_status: ReviewStatus;
}

export interface LineItem {
  id: string;
  description: ExtractedField<string>;
  quantity: ExtractedField<number>;
  unit_price: ExtractedField<number>;
  tax_rate: ExtractedField<number>;
  tax_amount: ExtractedField<number>;
  line_total: ExtractedField<number>;
  hsn_sac?: ExtractedField<string>;
}

export interface ValidationCheck {
  id: string;
  category: ValidationCategory;
  title: string;
  status: ValidationStatus;
  message: string;
  expected?: string | number | null;
  actual?: string | number | null;
  field_ref?: string;
  is_ai_suspicion?: boolean;
}

export interface ValidationReport {
  status: ValidationStatus;
  risk_score: number;
  summary: {
    passed: number;
    warnings: number;
    failed: number;
  };
  passed_checks: ValidationCheck[];
  warnings: ValidationCheck[];
  failed_checks: ValidationCheck[];
  anomalies: ValidationCheck[];
}

export interface AIInsights {
  missing_summary: string[];
  failure_explanations: string[];
  manual_review_items: string[];
  arithmetic_discrepancies: string[];
  potential_anomalies: string[];
  recommended_actions: string[];
}

export interface FileMeta {
  name: string;
  size: number;
  mime_type: string;
  page_count: number;
  uploaded_at: string;
  is_sample?: boolean;
  sample_key?: string;
  preview_data_url?: string;
}

export interface InvoiceAuditRecord {
  id: string;
  ownerId?: string;
  workspace_mode: 'demo' | 'live';
  file_meta: FileMeta;
  invoice: {
    invoice_number: ExtractedField<string>;
    invoice_date: ExtractedField<string>;
    due_date: ExtractedField<string>;
    currency: ExtractedField<string>;
    purchase_order_number: ExtractedField<string>;
  };
  vendor: {
    name: ExtractedField<string>;
    address: ExtractedField<string>;
    gstin: ExtractedField<string>;
  };
  customer: {
    name: ExtractedField<string>;
    address: ExtractedField<string>;
    gstin: ExtractedField<string>;
  };
  line_items: LineItem[];
  financial_summary: {
    subtotal: ExtractedField<number>;
    discount: ExtractedField<number>;
    other_charges: ExtractedField<number>;
    grand_total: ExtractedField<number>;
  };
  tax_details: {
    tax_rate: ExtractedField<number>;
    tax_amount: ExtractedField<number>;
    cgst: ExtractedField<number>;
    sgst: ExtractedField<number>;
    igst: ExtractedField<number>;
  };
  extraction_metadata: {
    confidence: number | null;
    source_pages: number[];
    review_required: boolean;
    model_used: string;
    processing_ms: number;
    extracted_at: string;
  };
  validation_report: ValidationReport;
  ai_insights: AIInsights;
}

export interface WorkspaceSettings {
  strictGstValidation: boolean;
  duplicateCheckEnabled: boolean;
  highValueThresholdInr: number;
  highValueThresholdUsd: number;
  lowConfidenceThreshold: number;
  defaultExportFormat: 'json' | 'csv' | 'pdf';
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  strictGstValidation: true,
  duplicateCheckEnabled: true,
  highValueThresholdInr: 500000,
  highValueThresholdUsd: 25000,
  lowConfidenceThreshold: 0.75,
  defaultExportFormat: 'json',
};

export interface ProcessingStageDef {
  step: string;
  code:
    | 'DOCUMENT_RECEIVED'
    | 'TYPE_DETECTION'
    | 'OCR_UNDERSTANDING'
    | 'FIELD_EXTRACTION'
    | 'CALCULATION_VERIFICATION'
    | 'TAX_VALIDATION'
    | 'MISSING_FIELD_DETECTION'
    | 'ANOMALY_ANALYSIS'
    | 'REPORT_GENERATION';
  label: string;
  detail: string;
}

export const PROCESSING_STAGES: ProcessingStageDef[] = [
  { step: '01', code: 'DOCUMENT_RECEIVED', label: 'Document received', detail: 'Validating MIME signature, byte size, and sanitized filename' },
  { step: '02', code: 'TYPE_DETECTION', label: 'Document type detection', detail: 'Inspecting document layout, page geometry, and encoding' },
  { step: '03', code: 'OCR_UNDERSTANDING', label: 'OCR / visual text understanding', detail: 'Analyzing visual typography, tables, and bounding regions via Gemini' },
  { step: '04', code: 'FIELD_EXTRACTION', label: 'Invoice field extraction', detail: 'Mapping invoice header, vendor/customer GSTIN, and line items' },
  { step: '05', code: 'CALCULATION_VERIFICATION', label: 'Financial calculation verification', detail: 'Verifying line-item arithmetic, discounts, and grand total deterministically' },
  { step: '06', code: 'TAX_VALIDATION', label: 'Tax validation', detail: 'Checking Indian GSTIN format, MOD-36 checksum, and CGST/SGST vs IGST' },
  { step: '07', code: 'MISSING_FIELD_DETECTION', label: 'Missing-field detection', detail: 'Auditing mandatory compliance attributes and review flags' },
  { step: '08', code: 'ANOMALY_ANALYSIS', label: 'Anomaly analysis', detail: 'Evaluating duplicates, outliers, and AI-assisted audit observations' },
  { step: '09', code: 'REPORT_GENERATION', label: 'Final report generation', detail: 'Assembling structured JSON schema and validation report' },
];

// --- Zod Schemas for Server & Client Boundary Validation ---

const NullableStringFieldSchema = z.object({
  value: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  source_text: z.string().nullable(),
  page: z.number().int().min(1).nullable(),
  bounding_box: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(),
});

const NullableNumberFieldSchema = z.object({
  value: z.number().nullable(),
  confidence: z.number().min(0).max(1),
  source_text: z.string().nullable(),
  page: z.number().int().min(1).nullable(),
  bounding_box: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(),
});

export const GeminiExtractionResponseSchema = z.object({
  page_count: z.number().int().min(1).default(1),
  document_quality_notes: z.string().nullable().optional(),
  invoice: z.object({
    invoice_number: NullableStringFieldSchema,
    invoice_date: NullableStringFieldSchema,
    due_date: NullableStringFieldSchema,
    currency: NullableStringFieldSchema,
    purchase_order_number: NullableStringFieldSchema,
  }),
  vendor: z.object({
    name: NullableStringFieldSchema,
    address: NullableStringFieldSchema,
    gstin: NullableStringFieldSchema,
  }),
  customer: z.object({
    name: NullableStringFieldSchema,
    address: NullableStringFieldSchema,
    gstin: NullableStringFieldSchema,
  }),
  line_items: z.array(
    z.object({
      description: NullableStringFieldSchema,
      quantity: NullableNumberFieldSchema,
      unit_price: NullableNumberFieldSchema,
      tax_rate: NullableNumberFieldSchema,
      tax_amount: NullableNumberFieldSchema,
      line_total: NullableNumberFieldSchema,
      hsn_sac: NullableStringFieldSchema.optional(),
    })
  ),
  financial_summary: z.object({
    subtotal: NullableNumberFieldSchema,
    discount: NullableNumberFieldSchema,
    other_charges: NullableNumberFieldSchema,
    grand_total: NullableNumberFieldSchema,
  }),
  tax_details: z.object({
    tax_rate: NullableNumberFieldSchema,
    tax_amount: NullableNumberFieldSchema,
    cgst: NullableNumberFieldSchema,
    sgst: NullableNumberFieldSchema,
    igst: NullableNumberFieldSchema,
  }),
  ai_suspicions: z.array(
    z.object({
      title: z.string(),
      explanation: z.string(),
      severity: z.enum(['WARNING', 'FAILED']).default('WARNING'),
      field_ref: z.string().nullable().optional(),
    })
  ).optional().default([]),
});

export type GeminiExtractionPayload = z.infer<typeof GeminiExtractionResponseSchema>;

export const AIInsightsSchema = z.object({
  missing_summary: z.array(z.string()),
  failure_explanations: z.array(z.string()),
  manual_review_items: z.array(z.string()),
  arithmetic_discrepancies: z.array(z.string()),
  potential_anomalies: z.array(z.string()),
  recommended_actions: z.array(z.string()),
});
