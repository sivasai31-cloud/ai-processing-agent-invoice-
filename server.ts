import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  DEFAULT_WORKSPACE_SETTINGS,
  PROCESSING_STAGES,
  type ExtractedField,
  type InvoiceAuditRecord,
  type WorkspaceSettings,
} from './src/shared/types.ts';
import {
  computeOverallConfidence,
  runDeterministicValidation,
} from './src/shared/validationEngine.ts';
import {
  MAX_DOC_UPLOAD_BYTES,
  MAX_UPLOAD_BYTES,
  validateDocumentFile,
  validateUploadedFile,
} from './server/fileSecurity.ts';
import {
  extractInvoiceWithGemini,
  GEMINI_MODEL,
  generateAuditInsightsWithGemini,
} from './server/geminiClient.ts';
import {
  analyzeDocumentWithGemini,
  askDocumentQuestionWithGemini,
} from './server/docAnalysis.ts';
import { attachLiveTranslationWss } from './server/liveTranslation.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

const docUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DOC_UPLOAD_BYTES,
    files: 1,
  },
});

const SettingsSchema = z.object({
  strictGstValidation: z.boolean().default(true),
  duplicateCheckEnabled: z.boolean().default(true),
  highValueThresholdInr: z.number().min(0).default(500000),
  highValueThresholdUsd: z.number().min(0).default(25000),
  lowConfidenceThreshold: z.number().min(0.1).max(0.99).default(0.75),
  defaultExportFormat: z.enum(['json', 'csv', 'pdf']).default('json'),
});

const ExistingSummarySchema = z.array(
  z.object({
    id: z.string(),
    invoice_number: z.string().nullable(),
    vendor_name: z.string().nullable(),
    invoice_date: z.string().nullable(),
    grand_total: z.number().nullable(),
  })
);

function makeField<T>(
  raw: {
    value: T | null;
    confidence: number;
    source_text: string | null;
    page: number | null;
    bounding_box: [number, number, number, number] | null;
  },
  threshold: number
): ExtractedField<T> {
  const isEmpty = raw.value === null || (typeof raw.value === 'string' && raw.value.trim() === '');
  return {
    value: isEmpty ? null : raw.value,
    confidence: Math.max(0, Math.min(1, Number(raw.confidence.toFixed(2)))),
    source_text: raw.source_text ?? null,
    page: raw.page ?? 1,
    bounding_box: raw.bounding_box ?? null,
    review_status: isEmpty ? 'MISSING' : raw.confidence < threshold ? 'NEEDS_REVIEW' : 'VERIFIED',
  };
}

function sendSseEvent(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function toSummaryStubs(
  summaries: z.infer<typeof ExistingSummarySchema>
): InvoiceAuditRecord[] {
  return summaries.map((s) => ({
    id: s.id,
    workspace_mode: 'live',
    file_meta: { name: '', size: 0, mime_type: '', page_count: 1, uploaded_at: '' },
    invoice: {
      invoice_number: { value: s.invoice_number, confidence: 1, source_text: null, page: 1, bounding_box: null, review_status: 'VERIFIED' },
      invoice_date: { value: s.invoice_date, confidence: 1, source_text: null, page: 1, bounding_box: null, review_status: 'VERIFIED' },
      due_date: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      currency: { value: 'INR', confidence: 1, source_text: null, page: 1, bounding_box: null, review_status: 'VERIFIED' },
      purchase_order_number: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
    },
    vendor: {
      name: { value: s.vendor_name, confidence: 1, source_text: null, page: 1, bounding_box: null, review_status: 'VERIFIED' },
      address: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      gstin: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
    },
    customer: {
      name: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      address: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      gstin: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
    },
    line_items: [],
    financial_summary: {
      subtotal: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      discount: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      other_charges: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      grand_total: { value: s.grand_total, confidence: 1, source_text: null, page: 1, bounding_box: null, review_status: 'VERIFIED' },
    },
    tax_details: {
      tax_rate: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      tax_amount: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      cgst: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      sgst: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
      igst: { value: null, confidence: 0, source_text: null, page: null, bounding_box: null, review_status: 'MISSING' },
    },
    extraction_metadata: {
      confidence: 1,
      source_pages: [1],
      review_required: false,
      model_used: GEMINI_MODEL,
      processing_ms: 0,
      extracted_at: '',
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
  }));
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  });
});

app.post('/api/invoices/process', (req: Request, res: Response) => {
  upload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'File exceeds the 10 MB upload size limit.' });
        return;
      }
      res.status(400).json({ error: uploadErr instanceof Error ? uploadErr.message : 'Upload failed.' });
      return;
    }

    const fileCheck = validateUploadedFile(req.file);
    if (!fileCheck.ok) {
      res.status(fileCheck.status).json({ error: fileCheck.error });
      return;
    }

    const startedAt = Date.now();
    const workspaceMode = req.body?.workspace_mode === 'demo' ? 'demo' : 'live';
    const isSample = req.body?.is_sample === 'true';
    const sampleKey = typeof req.body?.sample_key === 'string' ? req.body.sample_key.slice(0, 64) : undefined;

    let settings: WorkspaceSettings = DEFAULT_WORKSPACE_SETTINGS;
    if (typeof req.body?.settings === 'string') {
      try {
        const parsed = SettingsSchema.safeParse(JSON.parse(req.body.settings));
        if (parsed.success) settings = parsed.data;
      } catch {
        // Ignore malformed optional settings and use defaults
      }
    }

    let existingStubs: InvoiceAuditRecord[] = [];
    if (typeof req.body?.existing_summaries === 'string') {
      try {
        const parsed = ExistingSummarySchema.safeParse(JSON.parse(req.body.existing_summaries));
        if (parsed.success) existingStubs = toSummaryStubs(parsed.data);
      } catch {
        // Ignore malformed summary list
      }
    }

    // Switch to SSE for real-time backend stage progress
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const emitStage = (index: number, status: 'active' | 'done') => {
      const stage = PROCESSING_STAGES[index];
      sendSseEvent(res, 'stage', {
        step: stage.step,
        code: stage.code,
        label: stage.label,
        detail: stage.detail,
        status,
      });
    };

    try {
      // 01 — Document received
      emitStage(0, 'done');

      // 02 — Document type detection
      emitStage(1, 'active');
      const fileBuffer = req.file!.buffer;
      emitStage(1, 'done');

      // 03 — OCR / visual text understanding + 04 — Invoice field extraction
      emitStage(2, 'active');
      emitStage(3, 'active');
      const extracted = await extractInvoiceWithGemini(fileBuffer, fileCheck.mimeType);
      emitStage(2, 'done');
      emitStage(3, 'done');

      // 05 — Financial calculation verification
      emitStage(4, 'active');
      const threshold = settings.lowConfidenceThreshold;
      const recordId = `inv-${crypto.randomUUID().slice(0, 12)}`;

      const record: InvoiceAuditRecord = {
        id: recordId,
        workspace_mode: workspaceMode,
        file_meta: {
          name: fileCheck.sanitizedName,
          size: req.file!.size,
          mime_type: fileCheck.mimeType,
          page_count: extracted.page_count || 1,
          uploaded_at: new Date().toISOString(),
          is_sample: isSample,
          sample_key: sampleKey,
        },
        invoice: {
          invoice_number: makeField(extracted.invoice.invoice_number, threshold),
          invoice_date: makeField(extracted.invoice.invoice_date, threshold),
          due_date: makeField(extracted.invoice.due_date, threshold),
          currency: makeField(extracted.invoice.currency, threshold),
          purchase_order_number: makeField(extracted.invoice.purchase_order_number, threshold),
        },
        vendor: {
          name: makeField(extracted.vendor.name, threshold),
          address: makeField(extracted.vendor.address, threshold),
          gstin: makeField(extracted.vendor.gstin, threshold),
        },
        customer: {
          name: makeField(extracted.customer.name, threshold),
          address: makeField(extracted.customer.address, threshold),
          gstin: makeField(extracted.customer.gstin, threshold),
        },
        line_items: extracted.line_items.map((item, idx) => ({
          id: `li-${idx + 1}`,
          description: makeField(item.description, threshold),
          quantity: makeField(item.quantity, threshold),
          unit_price: makeField(item.unit_price, threshold),
          tax_rate: makeField(item.tax_rate, threshold),
          tax_amount: makeField(item.tax_amount, threshold),
          line_total: makeField(item.line_total, threshold),
          hsn_sac: item.hsn_sac ? makeField(item.hsn_sac, threshold) : undefined,
        })),
        financial_summary: {
          subtotal: makeField(extracted.financial_summary.subtotal, threshold),
          discount: makeField(extracted.financial_summary.discount, threshold),
          other_charges: makeField(extracted.financial_summary.other_charges, threshold),
          grand_total: makeField(extracted.financial_summary.grand_total, threshold),
        },
        tax_details: {
          tax_rate: makeField(extracted.tax_details.tax_rate, threshold),
          tax_amount: makeField(extracted.tax_details.tax_amount, threshold),
          cgst: makeField(extracted.tax_details.cgst, threshold),
          sgst: makeField(extracted.tax_details.sgst, threshold),
          igst: makeField(extracted.tax_details.igst, threshold),
        },
        extraction_metadata: {
          confidence: 0,
          source_pages: Array.from({ length: Math.max(1, extracted.page_count || 1) }, (_, i) => i + 1),
          review_required: false,
          model_used: GEMINI_MODEL,
          processing_ms: 0,
          extracted_at: new Date().toISOString(),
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
      };

      const overallConfidence = computeOverallConfidence(record);
      record.extraction_metadata.confidence = overallConfidence;

      const validationReport = runDeterministicValidation(record, {
        existingInvoices: existingStubs,
        settings,
        aiSuspicions: extracted.ai_suspicions,
      });

      emitStage(4, 'done');

      // 06 — Tax validation
      emitStage(5, 'active');
      emitStage(5, 'done');

      // 07 — Missing-field detection
      emitStage(6, 'active');
      const hasNeedsReview =
        validationReport.failed_checks.length > 0 ||
        validationReport.warnings.length > 0 ||
        overallConfidence < threshold ||
        record.invoice.invoice_number.review_status !== 'VERIFIED' ||
        record.financial_summary.grand_total.review_status !== 'VERIFIED';

      record.extraction_metadata.review_required = hasNeedsReview;
      record.validation_report = validationReport;
      emitStage(6, 'done');

      // 08 — Anomaly analysis & AI insights
      emitStage(7, 'active');
      const insights = await generateAuditInsightsWithGemini({
        extractedSummary: {
          invoice_number: record.invoice.invoice_number.value,
          invoice_date: record.invoice.invoice_date.value,
          due_date: record.invoice.due_date.value,
          currency: record.invoice.currency.value,
          vendor_name: record.vendor.name.value,
          vendor_gstin: record.vendor.gstin.value,
          subtotal: record.financial_summary.subtotal.value,
          discount: record.financial_summary.discount.value,
          tax_amount: record.tax_details.tax_amount.value,
          cgst: record.tax_details.cgst.value,
          sgst: record.tax_details.sgst.value,
          igst: record.tax_details.igst.value,
          grand_total: record.financial_summary.grand_total.value,
          document_quality_notes: extracted.document_quality_notes ?? null,
        },
        validationReport,
      });
      record.ai_insights = insights;
      emitStage(7, 'done');

      // 09 — Final report generation
      emitStage(8, 'active');
      record.extraction_metadata.processing_ms = Date.now() - startedAt;
      emitStage(8, 'done');

      sendSseEvent(res, 'complete', { record });
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected server processing failure.';
      sendSseEvent(res, 'error', { error: message });
      res.end();
    }
  });
});

app.post('/api/invoices/revalidate', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      record?: InvoiceAuditRecord;
      existing_summaries?: z.infer<typeof ExistingSummarySchema>;
      settings?: WorkspaceSettings;
      refreshInsights?: boolean;
    };

    if (!body?.record || typeof body.record !== 'object') {
      res.status(400).json({ error: 'Missing invoice record payload.' });
      return;
    }

    const parsedSettings = SettingsSchema.safeParse(body.settings ?? DEFAULT_WORKSPACE_SETTINGS);
    const settings = parsedSettings.success ? parsedSettings.data : DEFAULT_WORKSPACE_SETTINGS;
    const parsedExisting = ExistingSummarySchema.safeParse(body.existing_summaries ?? []);
    const existingStubs = parsedExisting.success ? toSummaryStubs(parsedExisting.data) : [];

    const record = body.record;
    const overallConfidence = computeOverallConfidence(record);
    record.extraction_metadata.confidence = overallConfidence;

    const existingAiSuspicions = record.validation_report.anomalies
      .filter((a) => a.is_ai_suspicion)
      .map((a) => ({
        title: a.title.replace(/^AI Observation \(Potential Issue\):\s*/i, ''),
        explanation: a.message,
        severity: 'WARNING' as const,
        field_ref: a.field_ref ?? null,
      }));

    const validationReport = runDeterministicValidation(record, {
      existingInvoices: existingStubs,
      settings,
      aiSuspicions: existingAiSuspicions,
    });

    record.validation_report = validationReport;
    record.extraction_metadata.review_required =
      validationReport.failed_checks.length > 0 || validationReport.warnings.length > 0;

    if (body.refreshInsights) {
      try {
        record.ai_insights = await generateAuditInsightsWithGemini({
          extractedSummary: {
            invoice_number: record.invoice.invoice_number.value,
            invoice_date: record.invoice.invoice_date.value,
            due_date: record.invoice.due_date.value,
            currency: record.invoice.currency.value,
            vendor_name: record.vendor.name.value,
            vendor_gstin: record.vendor.gstin.value,
            subtotal: record.financial_summary.subtotal.value,
            discount: record.financial_summary.discount.value,
            tax_amount: record.tax_details.tax_amount.value,
            cgst: record.tax_details.cgst.value,
            sgst: record.tax_details.sgst.value,
            igst: record.tax_details.igst.value,
            grand_total: record.financial_summary.grand_total.value,
          },
          validationReport,
        });
      } catch {
        // Keep deterministic validation updates even if optional insight refresh fails
      }
    }

    res.json({ record });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Revalidation failed.',
    });
  }
});

app.post('/api/documents/analyze', (req: Request, res: Response) => {
  docUpload.single('file')(req, res, async (uploadErr) => {
    if (uploadErr) {
      if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Document exceeds the 20 MB upload size limit.' });
        return;
      }
      res.status(400).json({
        error: uploadErr instanceof Error ? uploadErr.message : 'Document upload failed.',
      });
      return;
    }

    const check = validateDocumentFile(req.file);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    try {
      const analysis = await analyzeDocumentWithGemini({
        buffer: req.file!.buffer,
        mimeType: check.mimeType,
        fileName: check.sanitizedName,
        fileSize: req.file!.size,
      });
      res.json({ analysis });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Document analysis failed.',
      });
    }
  });
});

const DocQaRequestSchema = z.object({
  docId: z.string().min(1),
  question: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string(),
      })
    )
    .default([]),
});

app.post('/api/documents/ask', async (req: Request, res: Response) => {
  const parsed = DocQaRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid document ID and question.' });
    return;
  }

  try {
    const response = await askDocumentQuestionWithGemini(parsed.data);
    res.json(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Document Q&A failed.';
    const status = message.includes('expired') ? 404 : 500;
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachLiveTranslationWss(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Veriflow AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
