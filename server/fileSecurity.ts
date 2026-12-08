import path from 'node:path';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp']);

export function sanitizeFilename(rawName: string): string {
  const base = path.basename(rawName || 'invoice').replace(/[\x00-\x1f\x7f]/g, '');
  const cleaned = base.replace(/[^a-zA-Z0-9._\- ]/g, '_').trim();
  return cleaned.slice(0, 180) || 'invoice_document';
}

export function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export function validateUploadedFile(file: Express.Multer.File | undefined): {
  ok: true;
  sanitizedName: string;
  mimeType: string;
  ext: string;
} | {
  ok: false;
  status: number;
  error: string;
} {
  if (!file) {
    return { ok: false, status: 400, error: 'No invoice file was uploaded.' };
  }
  if (file.size === 0) {
    return { ok: false, status: 400, error: 'Uploaded file is empty.' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, status: 413, error: 'File exceeds the 10 MB maximum upload limit.' };
  }

  const sanitizedName = sanitizeFilename(file.originalname);
  const ext = path.extname(sanitizedName).toLowerCase();
  const mimeType = file.mimetype.toLowerCase();

  if (!ALLOWED_MIME_TYPES.has(mimeType) || !ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      status: 415,
      error: 'Unsupported file type. Upload a PDF, PNG, JPG, JPEG, or WebP invoice.',
    };
  }

  if (!verifyMagicBytes(file.buffer, mimeType)) {
    return {
      ok: false,
      status: 415,
      error: 'File content signature does not match its declared file type.',
    };
  }

  return { ok: true, sanitizedName, mimeType, ext };
}

export const MAX_DOC_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB

export const ALLOWED_DOC_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const ALLOWED_DOC_EXTENSIONS = new Set(['.pdf', '.docx', '.xlsx', '.pptx']);

export function verifyDocumentMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (ALLOWED_DOC_MIME_TYPES.has(mimeType)) {
    // OOXML (.docx, .xlsx, .pptx) files are ZIP archives starting with PK\x03\x04 (or PK\x05\x06)
    return (
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      ((buffer[2] === 0x03 && buffer[3] === 0x04) || (buffer[2] === 0x05 && buffer[3] === 0x06))
    );
  }
  return false;
}

export function validateDocumentFile(file: Express.Multer.File | undefined):
  | {
      ok: true;
      sanitizedName: string;
      mimeType: string;
      ext: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    } {
  if (!file) {
    return { ok: false, status: 400, error: 'No document file was uploaded.' };
  }
  if (file.size === 0) {
    return { ok: false, status: 400, error: 'Uploaded document is empty.' };
  }
  if (file.size > MAX_DOC_UPLOAD_BYTES) {
    return { ok: false, status: 413, error: 'Document exceeds the 20 MB maximum upload limit.' };
  }

  const sanitizedName = sanitizeFilename(file.originalname);
  const ext = path.extname(sanitizedName).toLowerCase();
  const mimeType = file.mimetype.toLowerCase();

  if (!ALLOWED_DOC_MIME_TYPES.has(mimeType) || !ALLOWED_DOC_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      status: 415,
      error: 'Unsupported document format. Upload a .pdf, .docx, .xlsx, or .pptx file.',
    };
  }

  if (!verifyDocumentMagicBytes(file.buffer, mimeType)) {
    return {
      ok: false,
      status: 415,
      error: 'Document binary signature does not match its declared file type.',
    };
  }

  return { ok: true, sanitizedName, mimeType, ext };
}

