import { GoogleGenAI, ThinkingLevel, Type, type Schema } from '@google/genai';
import {
  AIInsightsSchema,
  GeminiExtractionResponseSchema,
  type AIInsights,
  type GeminiExtractionPayload,
  type ValidationReport,
} from '../src/shared/types.ts';

export const GEMINI_MODEL = 'gemini-4-hydrogen';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '' || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function nullableFieldSchema(valueType: Type.STRING | Type.NUMBER, description: string): Schema {
  return {
    type: Type.OBJECT,
    description,
    properties: {
      value: { type: valueType, nullable: true },
      confidence: { type: Type.NUMBER, description: 'Extraction confidence from 0.0 to 1.0' },
      source_text: { type: Type.STRING, nullable: true, description: 'Exact verbatim snippet seen on document' },
      page: { type: Type.INTEGER, nullable: true, description: '1-based page index where value appears' },
      bounding_box: {
        type: Type.ARRAY,
        nullable: true,
        items: { type: Type.INTEGER },
        description: 'Optional [ymin, xmin, ymax, xmax] normalized 0-1000 only if clearly observed',
      },
    },
    required: ['value', 'confidence', 'source_text', 'page', 'bounding_box'],
  };
}

const EXTRACTION_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    page_count: { type: Type.INTEGER },
    document_quality_notes: { type: Type.STRING, nullable: true },
    invoice: {
      type: Type.OBJECT,
      properties: {
        invoice_number: nullableFieldSchema(Type.STRING, 'Invoice number / bill ID'),
        invoice_date: nullableFieldSchema(Type.STRING, 'Invoice date normalized to YYYY-MM-DD when unambiguous, otherwise verbatim'),
        due_date: nullableFieldSchema(Type.STRING, 'Payment due date normalized to YYYY-MM-DD when unambiguous, otherwise null'),
        currency: nullableFieldSchema(Type.STRING, 'ISO 4217 currency code like INR, USD, EUR'),
        purchase_order_number: nullableFieldSchema(Type.STRING, 'Purchase Order / PO reference if present'),
      },
      required: ['invoice_number', 'invoice_date', 'due_date', 'currency', 'purchase_order_number'],
    },
    vendor: {
      type: Type.OBJECT,
      properties: {
        name: nullableFieldSchema(Type.STRING, 'Seller / Supplier legal name'),
        address: nullableFieldSchema(Type.STRING, 'Seller full address'),
        gstin: nullableFieldSchema(Type.STRING, 'Seller 15-char Indian GSTIN if shown'),
      },
      required: ['name', 'address', 'gstin'],
    },
    customer: {
      type: Type.OBJECT,
      properties: {
        name: nullableFieldSchema(Type.STRING, 'Buyer / Bill-to entity name'),
        address: nullableFieldSchema(Type.STRING, 'Buyer address'),
        gstin: nullableFieldSchema(Type.STRING, 'Buyer 15-char Indian GSTIN if shown'),
      },
      required: ['name', 'address', 'gstin'],
    },
    line_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: nullableFieldSchema(Type.STRING, 'Item or service description'),
          quantity: nullableFieldSchema(Type.NUMBER, 'Quantity billed'),
          unit_price: nullableFieldSchema(Type.NUMBER, 'Rate per unit before tax'),
          tax_rate: nullableFieldSchema(Type.NUMBER, 'Tax percentage (e.g. 18 for 18%)'),
          tax_amount: nullableFieldSchema(Type.NUMBER, 'Tax monetary amount for this line'),
          line_total: nullableFieldSchema(Type.NUMBER, 'Line item total printed on document'),
          hsn_sac: nullableFieldSchema(Type.STRING, 'HSN or SAC code if present'),
        },
        required: ['description', 'quantity', 'unit_price', 'tax_rate', 'tax_amount', 'line_total'],
      },
    },
    financial_summary: {
      type: Type.OBJECT,
      properties: {
        subtotal: nullableFieldSchema(Type.NUMBER, 'Pre-tax subtotal printed on invoice'),
        discount: nullableFieldSchema(Type.NUMBER, 'Discount amount (0 if none shown, null if unclear)'),
        other_charges: nullableFieldSchema(Type.NUMBER, 'Shipping, packaging, or rounding charges'),
        grand_total: nullableFieldSchema(Type.NUMBER, 'Final payable grand total printed on invoice'),
      },
      required: ['subtotal', 'discount', 'other_charges', 'grand_total'],
    },
    tax_details: {
      type: Type.OBJECT,
      properties: {
        tax_rate: nullableFieldSchema(Type.NUMBER, 'Overall tax rate percentage if shown'),
        tax_amount: nullableFieldSchema(Type.NUMBER, 'Total tax amount printed on invoice'),
        cgst: nullableFieldSchema(Type.NUMBER, 'CGST amount if shown'),
        sgst: nullableFieldSchema(Type.NUMBER, 'SGST amount if shown'),
        igst: nullableFieldSchema(Type.NUMBER, 'IGST amount if shown'),
      },
      required: ['tax_rate', 'tax_amount', 'cgst', 'sgst', 'igst'],
    },
    ai_suspicions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          explanation: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['WARNING', 'FAILED'] },
          field_ref: { type: Type.STRING, nullable: true },
        },
        required: ['title', 'explanation', 'severity'],
      },
    },
  },
  required: [
    'page_count',
    'invoice',
    'vendor',
    'customer',
    'line_items',
    'financial_summary',
    'tax_details',
    'ai_suspicions',
  ],
};

const INSIGHTS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    missing_summary: { type: Type.ARRAY, items: { type: Type.STRING } },
    failure_explanations: { type: Type.ARRAY, items: { type: Type.STRING } },
    manual_review_items: { type: Type.ARRAY, items: { type: Type.STRING } },
    arithmetic_discrepancies: { type: Type.ARRAY, items: { type: Type.STRING } },
    potential_anomalies: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommended_actions: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    'missing_summary',
    'failure_explanations',
    'manual_review_items',
    'arithmetic_discrepancies',
    'potential_anomalies',
    'recommended_actions',
  ],
};

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw);
    const msg = parsed?.error?.message || parsed?.message;
    const code = parsed?.error?.code;
    if (code === 503) {
      return 'Gemini document model is temporarily busy (503). Please retry in a few seconds.';
    }
    if (code === 429) {
      return 'Gemini API quota exceeded (429). Please check Settings > Secrets or retry later.';
    }
    if (code === 403 || code === 400) {
      return `Gemini API authentication or request error (${code}): ${msg ?? raw}`;
    }
    if (msg) return String(msg);
  } catch {
    // Not a JSON string
  }
  return raw;
}

let primaryCooldownUntil = 0;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function withModelRetry<T>(
  runWithModel: (modelName: string) => Promise<T>,
  primaryModel = GEMINI_MODEL
): Promise<T> {
  const useCooldownFallback = Date.now() < primaryCooldownUntil;
  const attempts = useCooldownFallback
    ? ['gemini-3.1-flash-lite', primaryModel]
    : [primaryModel, 'gemini-3.1-flash-lite'];
  let lastError: unknown;

  for (let i = 0; i < attempts.length; i++) {
    const model = attempts[i];
    try {
      return await withTimeout(runWithModel(model), 45000, `Gemini (${model})`);
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('ECONNRESET') ||
        msg.includes('timed out');
      if (model === primaryModel && isTransient) {
        primaryCooldownUntil = Date.now() + 60_000;
      }
      if (!isTransient || i === attempts.length - 1) {
        throw new Error(formatGeminiError(err));
      }
    }
  }
  throw new Error(formatGeminiError(lastError));
}

export async function extractInvoiceWithGemini(
  buffer: Buffer,
  mimeType: string
): Promise<GeminiExtractionPayload> {
  const ai = getClient();
  const base64Data = buffer.toString('base64');

  const systemInstruction = `You are a forensic financial document extraction engine.
Rules you MUST obey:
1. Extract ONLY values explicitly visible in the uploaded invoice PDF or image.
2. NEVER invent, guess, or fabricate missing fields. If a field is not present on the document, set value to null, source_text to null, bounding_box to null, and confidence to 0.0.
3. NEVER silently correct arithmetic errors, wrong totals, or malformed GSTINs. Extract the exact printed numbers and text verbatim as they appear on the document.
4. For blurred, faded, low-contrast, or ambiguous characters, assign lower confidence (0.40 - 0.72) so human review flags trigger.
5. For bounding_box, provide [ymin, xmin, ymax, xmax] normalized 0 to 1000 ONLY when you can locate the field accurately on the page; otherwise set bounding_box to null.
6. In ai_suspicions, note any non-arithmetic visual or contextual anomalies (such as scan blur, mismatched fonts, missing bank/contact details, or unusual terms) framed strictly as potential issues requiring verification, not proven fraud.`;

  const response = await withModelRetry((model) =>
    ai.models.generateContent({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
          {
            text: 'Extract all invoice header fields, vendor and customer details, line items, financial summary, tax details, and visual quality suspicions into the required JSON schema.',
          },
        ],
      },
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: EXTRACTION_RESPONSE_SCHEMA,
        thinkingConfig: {
          thinkingLevel:
            model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
        },
      },
    })
  );

  const rawText = response.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response during document extraction.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripCodeFences(rawText));
  } catch {
    throw new Error('Document extraction produced malformed JSON that could not be parsed.');
  }

  const validated = GeminiExtractionResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new Error(`Extraction schema validation failed: ${validated.error.issues[0]?.message ?? 'Invalid structure'}`);
  }

  // Normalize bounding boxes so invalid shapes become null instead of crashing UI
  const sanitizeBox = (box: number[] | null): [number, number, number, number] | null => {
    if (!box || box.length !== 4) return null;
    const [y1, x1, y2, x2] = box.map((n) => Math.max(0, Math.min(1000, Math.round(n))));
    if (y2 <= y1 || x2 <= x1) return null;
    return [y1, x1, y2, x2];
  };

  const data = validated.data;
  data.invoice.invoice_number.bounding_box = sanitizeBox(data.invoice.invoice_number.bounding_box);
  data.invoice.invoice_date.bounding_box = sanitizeBox(data.invoice.invoice_date.bounding_box);
  data.invoice.due_date.bounding_box = sanitizeBox(data.invoice.due_date.bounding_box);
  data.invoice.currency.bounding_box = sanitizeBox(data.invoice.currency.bounding_box);
  data.invoice.purchase_order_number.bounding_box = sanitizeBox(data.invoice.purchase_order_number.bounding_box);
  data.vendor.name.bounding_box = sanitizeBox(data.vendor.name.bounding_box);
  data.vendor.address.bounding_box = sanitizeBox(data.vendor.address.bounding_box);
  data.vendor.gstin.bounding_box = sanitizeBox(data.vendor.gstin.bounding_box);
  data.customer.name.bounding_box = sanitizeBox(data.customer.name.bounding_box);
  data.customer.address.bounding_box = sanitizeBox(data.customer.address.bounding_box);
  data.customer.gstin.bounding_box = sanitizeBox(data.customer.gstin.bounding_box);
  data.financial_summary.subtotal.bounding_box = sanitizeBox(data.financial_summary.subtotal.bounding_box);
  data.financial_summary.discount.bounding_box = sanitizeBox(data.financial_summary.discount.bounding_box);
  data.financial_summary.other_charges.bounding_box = sanitizeBox(data.financial_summary.other_charges.bounding_box);
  data.financial_summary.grand_total.bounding_box = sanitizeBox(data.financial_summary.grand_total.bounding_box);
  data.tax_details.tax_rate.bounding_box = sanitizeBox(data.tax_details.tax_rate.bounding_box);
  data.tax_details.tax_amount.bounding_box = sanitizeBox(data.tax_details.tax_amount.bounding_box);
  data.tax_details.cgst.bounding_box = sanitizeBox(data.tax_details.cgst.bounding_box);
  data.tax_details.sgst.bounding_box = sanitizeBox(data.tax_details.sgst.bounding_box);
  data.tax_details.igst.bounding_box = sanitizeBox(data.tax_details.igst.bounding_box);

  return data;
}

export async function generateAuditInsightsWithGemini(params: {
  extractedSummary: Record<string, unknown>;
  validationReport: ValidationReport;
}): Promise<AIInsights> {
  const ai = getClient();

  const systemInstruction = `You are a senior financial audit advisor for an enterprise accounts payable team.
Write concise, factual, evidence-based audit insights grounded strictly in the provided extraction summary and deterministic validation report.
Rules:
1. Clearly distinguish deterministic rule failures from AI-detected potential anomalies (label potential anomalies carefully as potential issues requiring verification, never proven fraud).
2. Cite exact field names and numbers from the input.
3. Keep each bullet to one crisp, actionable sentence. Return empty arrays [] for categories with no items rather than inventing filler text.`;

  const response = await withModelRetry((model) =>
    ai.models.generateContent({
      model,
      contents: JSON.stringify({
        extracted_summary: params.extractedSummary,
        validation_report: params.validationReport,
      }),
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: INSIGHTS_RESPONSE_SCHEMA,
        thinkingConfig: {
          thinkingLevel:
            model === 'gemini-3.1-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
        },
      },
    })
  );

  const rawText = response.text;
  if (!rawText) {
    throw new Error('Gemini returned an empty response while generating AI insights.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFences(rawText));
  } catch {
    throw new Error('AI insights response was malformed JSON.');
  }

  const validated = AIInsightsSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error('AI insights payload failed schema verification.');
  }

  return validated.data;
}
