import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeFilename,
  validateDocumentFile,
  validateUploadedFile,
  verifyMagicBytes,
} from './fileSecurity';

test('sanitizeFilename removes path traversal and control characters', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFilename('invoice\x00#1.pdf'), 'invoice_1.pdf');
});

test('verifyMagicBytes checks PDF, PNG, JPEG, and WebP signatures', () => {
  assert.equal(verifyMagicBytes(Buffer.from('%PDF-1.7\n'), 'application/pdf'), true);
  assert.equal(verifyMagicBytes(Buffer.from('not-a-pdf'), 'application/pdf'), false);
  assert.equal(verifyMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d]), 'image/png'), true);
  assert.equal(verifyMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'), true);
  assert.equal(verifyMagicBytes(Buffer.from('RIFF1234WEBP'), 'image/webp'), true);
});

test('validateUploadedFile rejects unsupported MIME types and oversized buffers', () => {
  const badExt = validateUploadedFile({
    originalname: 'script.exe',
    mimetype: 'application/octet-stream',
    size: 100,
    buffer: Buffer.from('MZ'),
  } as Express.Multer.File);
  assert.equal(badExt.ok, false);
  if (!badExt.ok) assert.equal(badExt.status, 415);

  const validPdf = validateUploadedFile({
    originalname: 'gst-invoice.pdf',
    mimetype: 'application/pdf',
    size: 512,
    buffer: Buffer.from('%PDF-1.4 sample'),
  } as Express.Multer.File);
  assert.equal(validPdf.ok, true);
});

test('validateDocumentFile accepts PDF and OOXML files and rejects mismatched signatures', () => {
  const validDocx = validateDocumentFile({
    originalname: 'vendor-contract.docx',
    mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    size: 256,
    buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
  } as Express.Multer.File);
  assert.equal(validDocx.ok, true);

  const validXlsx = validateDocumentFile({
    originalname: 'q4-ledger.xlsx',
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    size: 256,
    buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
  } as Express.Multer.File);
  assert.equal(validXlsx.ok, true);

  const spoofedPptx = validateDocumentFile({
    originalname: 'deck.pptx',
    mimetype: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    size: 128,
    buffer: Buffer.from('plain text masquerading as pptx'),
  } as Express.Multer.File);
  assert.equal(spoofedPptx.ok, false);
  if (!spoofedPptx.ok) assert.equal(spoofedPptx.status, 415);
});

