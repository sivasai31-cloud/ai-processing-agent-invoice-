import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type, createPartFromUri, type Part, type Schema } from '@google/genai';
import { z } from 'zod';
import { GEMINI_MODEL } from './geminiClient.ts';

export interface StructuredDataSection {
  section: string;
  fields: Array<{ key: string; value: string }>;
}

export interface DocumentAnalysisResult {
  docId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  analyzedAt: string;
  document_title: string;
  document_type: string;
  summary: string;
  key_points: string[];
  structured_data: StructuredDataSection[];
  suggested_questions: string[];
}

export interface DocumentQaResponse {
  answer: string;
  citations: string[];
}

const DocumentAnalysisPayloadSchema = z.object({
  document_title: z.string(),
  document_type: z.string(),
  summary: z.string(),
  key_points: z.array(z.string()),
  structured_data: z.array(
    z.object({
      section: z.string(),
      fields: z.array(
        z.object({
          key: z.string(),
          value: z.string(),
        })
      ),
    })
  ),
  suggested_questions: z.array(z.string()),
});

const DocumentQaPayloadSchema = z.object({
  answer: z.string(),
  citations: z.array(z.string()),
});

const DOC_ANALYSIS_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    document_title: { type: Type.STRING, description: 'Concise document title derived from content or filename' },
    document_type: { type: Type.STRING, description: 'Document category such as Financial Report, Contract, Spreadsheet, or Presentation' },
    summary: { type: Type.STRING, description: 'Clear, accurate executive summary grounded strictly in the document' },
    key_points: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 8 concrete takeaways citing real metrics, clauses, or tables from the document',
    },
    structured_data: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          section: { type: Type.STRING },
          fields: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                key: { type: Type.STRING },
                value: { type: Type.STRING },
              },
              required: ['key', 'value'],
            },
          },
        },
        required: ['section', 'fields'],
      },
      description: 'Extracted tables, metadata, figures, or line schedules grouped by logical section',
    },
    suggested_questions: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: '3 to 4 high-value analytical questions a user can ask about this specific document',
    },
  },
  required: [
    'document_title',
    'document_type',
    'summary',
    'key_points',
    'structured_data',
    'suggested_questions',
  ],
};

const DOC_QA_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    answer: { type: Type.STRING, description: 'Direct, evidence-backed answer strictly from the uploaded file' },
    citations: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Short exact references (page, slide, sheet name, section heading, or quoted snippet) supporting the answer',
    },
  },
  required: ['answer', 'citations'],
};

interface CachedDocument {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  createdAt: number;
}

const MAX_CACHED_DOCS = 20;
const DOC_CACHE_TTL_MS = 30 * 60 * 1000;
const INLINE_THRESHOLD_BYTES = 14 * 1024 * 1024;
const documentCache = new Map<string, CachedDocument>();

function pruneCache() {
  const now = Date.now();
  for (const [key, entry] of documentCache.entries()) {
    if (now - entry.createdAt > DOC_CACHE_TTL_MS) {
      documentCache.delete(key);
    }
  }
  while (documentCache.size > MAX_CACHED_DOCS) {
    const oldestKey = documentCache.keys().next().value;
    if (!oldestKey) break;
    documentCache.delete(oldestKey);
  }
}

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

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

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

async function buildDocumentPart(
  ai: GoogleGenAI,
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<{ part: Part; uploadedFileName?: string }> {
  if (buffer.length <= INLINE_THRESHOLD_BYTES) {
    return {
      part: {
        inlineData: {
          mimeType,
          data: buffer.toString('base64'),
        },
      },
    };
  }

  const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
  const uploaded = await ai.files.upload({
    file: blob,
    config: { mimeType, displayName: fileName },
  });
  if (!uploaded.uri) {
    throw new Error('Failed to upload large document to Gemini Files API.');
  }
  return {
    part: createPartFromUri(uploaded.uri, uploaded.mimeType ?? mimeType),
    uploadedFileName: uploaded.name,
  };
}

export async function analyzeDocumentWithGemini(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  fileSize: number;
}): Promise<DocumentAnalysisResult> {
  const ai = getClient();
  const { part, uploadedFileName } = await buildDocumentPart(
    ai,
    params.buffer,
    params.mimeType,
    params.fileName
  );

  try {
    const systemInstruction = `You are an enterprise financial and legal document intelligence engine.
Analyze the uploaded file thoroughly and return a strictly factual summary, key points, structured data tables, and suggested follow-up questions.
Rules:
1. Ground every single claim, metric, date, entity name, and table field strictly in the uploaded file.
2. NEVER invent figures or extrapolate missing details. If a value is absent, omit it or note it as not specified.
3. For spreadsheets or multi-table reports, preserve exact column headers, currencies, and numeric values.`;

    const response = await withTimeout(
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: {
          parts: [
            part,
            {
              text: `Analyze "${params.fileName}" (${params.mimeType}) and extract its executive summary, key points, structured data sections, and suggested questions.`,
            },
          ],
        },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: DOC_ANALYSIS_RESPONSE_SCHEMA,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      }),
      60000,
      'Document analysis'
    );

    const rawText = response.text;
    if (!rawText) {
      throw new Error('Gemini returned an empty response during document analysis.');
    }

    const parsedJson = JSON.parse(stripCodeFences(rawText));
    const validated = DocumentAnalysisPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error(
        `Document analysis schema error: ${validated.error.issues[0]?.message ?? 'Invalid payload'}`
      );
    }

    const docId = `doc-${crypto.randomUUID().slice(0, 12)}`;
    documentCache.set(docId, {
      buffer: params.buffer,
      mimeType: params.mimeType,
      fileName: params.fileName,
      createdAt: Date.now(),
    });
    pruneCache();

    return {
      docId,
      fileName: params.fileName,
      mimeType: params.mimeType,
      fileSize: params.fileSize,
      analyzedAt: new Date().toISOString(),
      ...validated.data,
    };
  } finally {
    if (uploadedFileName) {
      ai.files.delete({ name: uploadedFileName }).catch(() => {
        // Non-fatal cleanup
      });
    }
  }
}

export async function askDocumentQuestionWithGemini(params: {
  docId: string;
  question: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<DocumentQaResponse> {
  pruneCache();
  const cached = documentCache.get(params.docId);
  if (!cached) {
    throw new Error(
      'Document session expired or was cleared on server restart. Please re-upload the file to continue Q&A.'
    );
  }

  const ai = getClient();
  const { part, uploadedFileName } = await buildDocumentPart(
    ai,
    cached.buffer,
    cached.mimeType,
    cached.fileName
  );

  try {
    const historyTranscript =
      params.history.length > 0
        ? `Previous conversation context:\n${params.history
            .slice(-6)
            .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text}`)
            .join('\n')}\n\n`
        : '';

    const response = await withTimeout(
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: {
          parts: [
            part,
            {
              text: `${historyTranscript}User question grounded in "${cached.fileName}": ${params.question}`,
            },
          ],
        },
        config: {
          systemInstruction:
            'Answer strictly based on the attached document. Quote exact numbers, headings, pages, slides, or sheet cells in citations. If the document does not contain the answer, explicitly state that it is not present in the uploaded file.',
          responseMimeType: 'application/json',
          responseSchema: DOC_QA_RESPONSE_SCHEMA,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      }),
      45000,
      'Document Q&A'
    );

    const rawText = response.text;
    if (!rawText) {
      throw new Error('Gemini returned an empty response for document Q&A.');
    }

    const parsedJson = JSON.parse(stripCodeFences(rawText));
    const validated = DocumentQaPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error('Document Q&A response failed schema validation.');
    }

    return validated.data;
  } finally {
    if (uploadedFileName) {
      ai.files.delete({ name: uploadedFileName }).catch(() => {
        // Non-fatal cleanup
      });
    }
  }
}
