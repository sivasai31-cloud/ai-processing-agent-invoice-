import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ExtractedField,
  InvoiceAuditRecord,
  ValidationCheck,
  WorkspaceSettings,
} from '../shared/types';
import { buildStructuredAuditJson } from '../shared/validationEngine';
import {
  downloadInvoiceCsv,
  downloadStructuredJson,
  downloadValidationPdfReport,
} from '../utils/exportHelpers';
import { StatusIndicator } from './MotionPrimitives';

type ResultTab = 'extracted' | 'validation' | 'items' | 'insights' | 'json';

interface ActiveHighlight {
  label: string;
  box: [number, number, number, number] | null;
  sourceText: string | null;
  page: number;
}

export function ValidationResultsView({
  record,
  existingInvoices,
  settings,
  onUpdateRecord,
  onGoToProcess,
}: {
  record: InvoiceAuditRecord | null;
  existingInvoices: InvoiceAuditRecord[];
  settings: WorkspaceSettings;
  onUpdateRecord: (updated: InvoiceAuditRecord) => Promise<void> | void;
  onGoToProcess: () => void;
}) {
  const [activeTab, setActiveTab] = useState<ResultTab>('extracted');
  const [zoom, setZoom] = useState(100);
  const [currentPage, setCurrentPage] = useState(1);
  const [highlight, setHighlight] = useState<ActiveHighlight | null>(null);
  const [draft, setDraft] = useState<InvoiceAuditRecord | null>(record);
  const [dirty, setDirty] = useState(false);
  const [revalidating, setRevalidating] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [revalidateError, setRevalidateError] = useState<string | null>(null);

  // Sync draft when selected record changes
  useMemo(() => {
    setDraft(record);
    setDirty(false);
    setHighlight(null);
    setCurrentPage(1);
    setRevalidateError(null);
  }, [record]);

  if (!draft) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-12 text-center space-y-4">
        <FileText className="w-8 h-8 text-[#9CA3AF] mx-auto" aria-hidden="true" />
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F7F8F5]">
            No validation report selected
          </h2>
          <p className="text-sm text-[#A1ABA5] mt-1">
            Process a new invoice or open an audit record from Invoice History to inspect its
            validation report.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToProcess}
          className="px-4 py-2 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-semibold hover:bg-[#E2FF66] transition-colors cursor-pointer"
        >
          Process an Invoice
        </button>
      </div>
    );
  }

  const totalPages = Math.max(1, draft.file_meta.page_count || 1);
  const cleanJsonString = JSON.stringify(buildStructuredAuditJson(draft), null, 2);

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(cleanJsonString);
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  const selectHighlight = (label: string, f: ExtractedField<unknown>) => {
    setHighlight({
      label,
      box: f.bounding_box,
      sourceText: f.source_text,
      page: f.page ?? 1,
    });
    if (f.page && f.page >= 1 && f.page <= totalPages) {
      setCurrentPage(f.page);
    }
  };

  const updateField = <K extends keyof InvoiceAuditRecord>(
    section: K,
    key: string,
    rawVal: string,
    isNumber: boolean
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const cloned = structuredClone(prev);
      const sec = cloned[section] as Record<string, ExtractedField<string | number>>;
      const existingField = sec[key];
      let parsed: string | number | null = rawVal.trim() === '' ? null : rawVal;
      if (isNumber && rawVal.trim() !== '') {
        const num = Number(rawVal);
        parsed = Number.isFinite(num) ? num : existingField.value;
      }
      sec[key] = {
        ...existingField,
        value: parsed,
        review_status: parsed === null ? 'MISSING' : 'CORRECTED',
      };
      return cloned;
    });
    setDirty(true);
  };

  const updateLineItem = (
    idx: number,
    key: 'description' | 'quantity' | 'unit_price' | 'tax_rate' | 'tax_amount' | 'line_total',
    rawVal: string,
    isNumber: boolean
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const cloned = structuredClone(prev);
      const item = cloned.line_items[idx];
      if (!item) return prev;
      let parsed: string | number | null = rawVal.trim() === '' ? null : rawVal;
      if (isNumber && rawVal.trim() !== '') {
        const num = Number(rawVal);
        parsed = Number.isFinite(num) ? num : item[key].value;
      }
      item[key] = {
        ...item[key],
        value: parsed,
        review_status: parsed === null ? 'MISSING' : 'CORRECTED',
      } as never;
      return cloned;
    });
    setDirty(true);
  };

  const handleRerunValidation = async () => {
    if (!draft) return;
    setRevalidating(true);
    setRevalidateError(null);
    try {
      const res = await fetch('/api/invoices/revalidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          record: draft,
          settings,
          existing_summaries: existingInvoices
            .filter((i) => i.id !== draft.id)
            .map((inv) => ({
              id: inv.id,
              invoice_number: inv.invoice.invoice_number.value,
              vendor_name: inv.vendor.name.value,
              invoice_date: inv.invoice.invoice_date.value,
              grand_total: inv.financial_summary.grand_total.value,
            })),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Revalidation failed.' }));
        throw new Error(err.error || 'Revalidation failed.');
      }
      const data = (await res.json()) as { record: InvoiceAuditRecord };
      setDraft(data.record);
      setDirty(false);
      await onUpdateRecord(data.record);
    } catch (err) {
      setRevalidateError(err instanceof Error ? err.message : 'Unable to revalidate invoice.');
    } finally {
      setRevalidating(false);
    }
  };

  const confidencePct = Math.round((draft.extraction_metadata.confidence ?? 0) * 100);
  const vr = draft.validation_report;

  const renderFieldRow = (
    label: string,
    section: 'invoice' | 'vendor' | 'customer' | 'financial_summary' | 'tax_details',
    key: string,
    field: ExtractedField<string | number>,
    isNumber = false
  ) => {
    const isHighlighted = highlight?.label === label;
    return (
      <div
        key={`${section}.${key}`}
        onClick={() => selectHighlight(label, field)}
        className={`p-3 rounded-lg border transition-colors cursor-pointer ${
          isHighlighted
            ? 'border-[#D5FF32]/70 bg-[#D5FF32]/[0.07]'
            : field.review_status === 'MISSING'
              ? 'border-white/[0.3] bg-white/[0.04]'
              : field.review_status === 'NEEDS_REVIEW'
                ? 'border-white/[0.2] bg-white/[0.025]'
                : 'border-white/[0.07] bg-[#0D0F0B] hover:border-white/[0.14]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <label
            htmlFor={`field-${section}-${key}`}
            className="text-xs font-medium text-[#A1ABA5]"
          >
            {label}
          </label>
          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums">
            <span
              className={
                field.review_status === 'MISSING'
                  ? 'text-[#F7F8F5]'
                  : field.review_status === 'NEEDS_REVIEW'
                    ? 'text-[#D4D6D0]'
                    : field.review_status === 'CORRECTED'
                      ? 'text-[#D5FF32]'
                      : 'text-[#D5FF32]'
              }
            >
              {field.review_status}
            </span>
            <span aria-hidden="true" className="text-[#6B7280]">·</span>
            <span className="text-[#9CA3AF]">{Math.round(field.confidence * 100)}%</span>
          </div>
        </div>

        <input
          id={`field-${section}-${key}`}
          type={isNumber ? 'number' : 'text'}
          step={isNumber ? 'any' : undefined}
          value={field.value ?? ''}
          placeholder="Not present on document"
          onChange={(e) => updateField(section, key, e.target.value, isNumber)}
          className="w-full px-2.5 py-1.5 rounded bg-[#090B0A] border border-white/[0.1] text-xs font-mono text-[#F7F8F5] placeholder:text-[#6B7280] focus:outline-none focus:border-[#D5FF32] tabular-nums"
        />

        {field.source_text && (
          <div className="mt-1.5 text-[11px] text-[#9CA3AF] truncate">
            Source: <span className="font-mono text-[#D1D5DB]">{field.source_text}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Audit Summary Bar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <StatusIndicator status={vr.status} />
              <h2 className="font-display text-lg font-semibold text-[#F7F8F5]">
                {draft.vendor.name.value ?? 'Unknown Vendor'} —{' '}
                <span className="font-mono">
                  {draft.invoice.invoice_number.value ?? 'Missing Invoice #'}
                </span>
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF]">
              <span>{draft.file_meta.name}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{draft.file_meta.mime_type}</span>
              <span aria-hidden="true">·</span>
              <span className="uppercase">{draft.workspace_mode} workspace</span>
            </div>
          </div>

          {/* Export Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#171A14] text-xs font-medium text-[#F7F8F5] hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedJson ? (
                <Check className="w-3.5 h-3.5 text-[#D5FF32]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedJson ? 'Copied' : 'Copy JSON'}</span>
            </button>

            <button
              type="button"
              onClick={() => downloadStructuredJson(draft)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#171A14] text-xs font-medium text-[#F7F8F5] hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download JSON</span>
            </button>

            <button
              type="button"
              onClick={() => downloadInvoiceCsv(draft)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.12] bg-[#171A14] text-xs font-medium text-[#F7F8F5] hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => downloadValidationPdfReport(draft)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-semibold hover:bg-[#E2FF66] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download PDF Report</span>
            </button>
          </div>
        </div>

        {/* 5 Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-white/[0.08]">
          <div className="p-3 rounded-lg bg-[#0D0F0B] border border-white/[0.06]">
            <div className="text-[11px] text-[#9CA3AF]">Risk Score</div>
            <div className="font-mono text-lg font-semibold text-[#F7F8F5] mt-0.5 tabular-nums">
              {vr.risk_score}/100
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0D0F0B] border border-white/[0.06]">
            <div className="text-[11px] text-[#9CA3AF]">Extraction Confidence</div>
            <div className="font-mono text-lg font-semibold text-[#F7F8F5] mt-0.5 tabular-nums">
              {confidencePct}%
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0D0F0B] border border-white/[0.06]">
            <div className="text-[11px] text-[#9CA3AF]">Passed Checks</div>
            <div className="font-mono text-lg font-semibold text-[#D5FF32] mt-0.5 tabular-nums">
              {vr.passed_checks.length}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0D0F0B] border border-white/[0.06]">
            <div className="text-[11px] text-[#9CA3AF]">Warnings</div>
            <div className="font-mono text-lg font-semibold text-[#D4D6D0] mt-0.5 tabular-nums">
              {vr.warnings.length + vr.anomalies.length}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0D0F0B] border border-white/[0.06]">
            <div className="text-[11px] text-[#9CA3AF]">Failed Checks</div>
            <div className="font-mono text-lg font-semibold text-[#F7F8F5] mt-0.5 tabular-nums">
              {vr.failed_checks.length}
            </div>
          </div>
        </div>
      </div>

      {revalidateError && (
        <div
          role="alert"
          className="p-3 rounded-lg border border-white/[0.3] bg-[#171A14] text-xs text-[#F7F8F5]"
        >
          {revalidateError}
        </div>
      )}

      {/* Two-Column Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Document Preview with Zoom, Page Nav & Coordinate Highlight */}
        <div className="xl:col-span-5 rounded-xl border border-white/[0.08] bg-[#11130F] overflow-hidden">
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#0D0F0B]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-1.5 rounded border border-white/[0.1] text-[#A1ABA5] hover:text-[#F7F8F5] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="font-mono text-xs text-[#D1D5DB] px-2 tabular-nums">
                Page {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="p-1.5 rounded border border-white/[0.1] text-[#A1ABA5] hover:text-[#F7F8F5] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(60, z - 15))}
                aria-label="Zoom out"
                className="p-1.5 rounded border border-white/[0.1] text-[#A1ABA5] hover:text-[#F7F8F5] cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="font-mono text-xs text-[#D1D5DB] w-11 text-center tabular-nums">
                {zoom}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(180, z + 15))}
                aria-label="Zoom in"
                className="p-1.5 rounded border border-white/[0.1] text-[#A1ABA5] hover:text-[#F7F8F5] cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="p-4 bg-[#090B0A] min-h-[460px] max-h-[680px] overflow-auto flex items-start justify-center">
            {draft.file_meta.preview_data_url ? (
              draft.file_meta.mime_type === 'application/pdf' ? (
                <iframe
                  title={`PDF preview of ${draft.file_meta.name}`}
                  src={draft.file_meta.preview_data_url}
                  className="w-full h-[600px] rounded border border-white/[0.08] bg-white"
                  style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
                />
              ) : (
                <div
                  className="relative inline-block origin-top transition-transform duration-150"
                  style={{ width: `${zoom}%` }}
                >
                  <img
                    src={draft.file_meta.preview_data_url}
                    alt={`Invoice document ${draft.file_meta.name}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto rounded border border-white/[0.08] block"
                  />
                  {highlight?.box && highlight.page === currentPage && (
                    <div
                      aria-label={`Highlighted source region for ${highlight.label}`}
                      className="absolute border-2 border-[#D5FF32] bg-[#D5FF32]/15 pointer-events-none rounded-sm"
                      style={{
                        top: `${highlight.box[0] / 10}%`,
                        left: `${highlight.box[1] / 10}%`,
                        height: `${(highlight.box[2] - highlight.box[0]) / 10}%`,
                        width: `${(highlight.box[3] - highlight.box[1]) / 10}%`,
                      }}
                    />
                  )}
                </div>
              )
            ) : (
              /* Structured preview when binary image is intentionally omitted from cloud storage */
              <div
                className="w-full max-w-md rounded-lg border border-white/[0.08] bg-[#11130F] p-5 space-y-4 text-xs"
                style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
              >
                <div className="flex items-start justify-between border-b border-white/[0.08] pb-3">
                  <div>
                    <div className="font-semibold text-[#F7F8F5]">
                      {draft.vendor.name.value ?? 'Vendor Missing'}
                    </div>
                    <div className="text-[#9CA3AF] mt-0.5">
                      {draft.vendor.address.value ?? 'Address not extracted'}
                    </div>
                    <div className="font-mono text-[#D1D5DB] mt-1">
                      GSTIN: {draft.vendor.gstin.value ?? 'Not provided'}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="text-[#D5FF32] font-semibold">TAX INVOICE</div>
                    <div className="text-[#F7F8F5] mt-1">
                      {draft.invoice.invoice_number.value ?? 'MISSING'}
                    </div>
                    <div className="text-[#9CA3AF] mt-0.5">
                      {draft.invoice.invoice_date.value ?? 'N/A'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                    Extracted Line Summary
                  </div>
                  {draft.line_items.map((li) => (
                    <div
                      key={li.id}
                      className="flex items-center justify-between gap-2 py-1 border-b border-white/[0.05] font-mono tabular-nums"
                    >
                      <span className="font-sans text-[#D1D5DB] truncate">
                        {li.description.value ?? 'Item'}
                      </span>
                      <span className="text-[#F7F8F5] shrink-0">
                        {li.line_total.value ?? '—'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-2 flex items-center justify-between font-mono text-sm font-semibold text-[#F7F8F5] tabular-nums">
                  <span>Grand Total</span>
                  <span className="text-[#D5FF32]">
                    {draft.invoice.currency.value ?? 'INR'}{' '}
                    {draft.financial_summary.grand_total.value?.toLocaleString('en-IN') ?? '—'}
                  </span>
                </div>

                <p className="text-[11px] text-[#9CA3AF] pt-2 border-t border-white/[0.06]">
                  Binary file previews are kept strictly private in browser memory and never stored
                  publicly.
                </p>
              </div>
            )}
          </div>

          {highlight && (
            <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#0D0F0B] flex items-center justify-between gap-2 text-xs">
              <span className="text-[#A1ABA5] truncate">
                Inspecting <strong className="text-[#F7F8F5]">{highlight.label}</strong>
                {highlight.sourceText ? ` · "${highlight.sourceText}"` : ''}
              </span>
              <span className="font-mono text-[#D5FF32] shrink-0">
                {highlight.box ? 'Region highlighted' : 'No box coordinates'}
              </span>
            </div>
          )}
        </div>

        {/* Right: 5-Tab Workbench */}
        <div className="xl:col-span-7 rounded-xl border border-white/[0.08] bg-[#11130F] overflow-hidden">
          {/* Tabs + Re-run Validation Action */}
          <div className="px-4 py-3 border-b border-white/[0.08] bg-[#0D0F0B] flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Report views" className="flex flex-wrap items-center gap-1">
              {(
                [
                  ['extracted', 'Extracted Data'],
                  ['validation', 'Validation'],
                  ['items', 'Line Items'],
                  ['insights', 'AI Insights'],
                  ['json', 'Raw JSON'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tabKey}
                  onClick={() => setActiveTab(tabKey)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === tabKey
                      ? 'bg-[#D5FF32]/15 text-[#D5FF32] border border-[#D5FF32]/30'
                      : 'text-[#A1ABA5] hover:text-[#F7F8F5] border border-transparent'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleRerunValidation}
              disabled={revalidating}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                dirty
                  ? 'bg-[#D5FF32] text-[#090B08] hover:bg-[#E2FF66]'
                  : 'border border-white/[0.12] bg-[#171A14] text-[#F7F8F5] hover:bg-white/[0.08]'
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${revalidating ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{revalidating ? 'Validating...' : 'Re-run Validation'}</span>
            </button>
          </div>

          <div className="p-5 max-h-[680px] overflow-y-auto">
            {activeTab === 'extracted' && (
              <div className="space-y-6">
                <section className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Invoice Metadata
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {renderFieldRow('Invoice Number', 'invoice', 'invoice_number', draft.invoice.invoice_number)}
                    {renderFieldRow('Invoice Date', 'invoice', 'invoice_date', draft.invoice.invoice_date)}
                    {renderFieldRow('Due Date', 'invoice', 'due_date', draft.invoice.due_date)}
                    {renderFieldRow('Currency', 'invoice', 'currency', draft.invoice.currency)}
                    {renderFieldRow('Purchase Order #', 'invoice', 'purchase_order_number', draft.invoice.purchase_order_number)}
                  </div>
                </section>

                <section className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Vendor & Customer Parties
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {renderFieldRow('Vendor Name', 'vendor', 'name', draft.vendor.name)}
                    {renderFieldRow('Vendor GSTIN', 'vendor', 'gstin', draft.vendor.gstin)}
                    {renderFieldRow('Vendor Address', 'vendor', 'address', draft.vendor.address)}
                    {renderFieldRow('Customer Name', 'customer', 'name', draft.customer.name)}
                    {renderFieldRow('Customer GSTIN', 'customer', 'gstin', draft.customer.gstin)}
                    {renderFieldRow('Customer Address', 'customer', 'address', draft.customer.address)}
                  </div>
                </section>

                <section className="space-y-2.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
                    Financial Totals & Taxes
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {renderFieldRow('Subtotal', 'financial_summary', 'subtotal', draft.financial_summary.subtotal, true)}
                    {renderFieldRow('Discount', 'financial_summary', 'discount', draft.financial_summary.discount, true)}
                    {renderFieldRow('Other Charges', 'financial_summary', 'other_charges', draft.financial_summary.other_charges, true)}
                    {renderFieldRow('Grand Total', 'financial_summary', 'grand_total', draft.financial_summary.grand_total, true)}
                    {renderFieldRow('Tax Rate (%)', 'tax_details', 'tax_rate', draft.tax_details.tax_rate, true)}
                    {renderFieldRow('Total Tax Amount', 'tax_details', 'tax_amount', draft.tax_details.tax_amount, true)}
                    {renderFieldRow('CGST', 'tax_details', 'cgst', draft.tax_details.cgst, true)}
                    {renderFieldRow('SGST', 'tax_details', 'sgst', draft.tax_details.sgst, true)}
                    {renderFieldRow('IGST', 'tax_details', 'igst', draft.tax_details.igst, true)}
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'validation' && (
              <div className="space-y-6">
                <CheckGroup
                  title="Failed Checks"
                  checks={vr.failed_checks}
                  tone="failed"
                  emptyText="No deterministic rule failures detected."
                />
                <CheckGroup
                  title="Warnings"
                  checks={vr.warnings}
                  tone="warning"
                  emptyText="No deterministic warnings."
                />
                <CheckGroup
                  title="AI Observations (Potential Issues — Not Proven Fraud)"
                  checks={vr.anomalies}
                  tone="warning"
                  emptyText="No additional AI anomaly suspicions flagged."
                />
                <CheckGroup
                  title="Passed Checks"
                  checks={vr.passed_checks}
                  tone="pass"
                  emptyText="No checks passed."
                />
              </div>
            )}

            {activeTab === 'items' && (
              <div className="space-y-3">
                {draft.line_items.length === 0 ? (
                  <p className="text-sm text-[#9CA3AF] py-8 text-center">
                    No individual line items were extracted from this document.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/[0.08] text-[#9CA3AF]">
                          <th className="py-2 pr-3 font-medium">Description</th>
                          <th className="py-2 px-2 font-medium text-right">Qty</th>
                          <th className="py-2 px-2 font-medium text-right">Unit Price</th>
                          <th className="py-2 px-2 font-medium text-right">Tax %</th>
                          <th className="py-2 px-2 font-medium text-right">Tax Amt</th>
                          <th className="py-2 pl-2 font-medium text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {draft.line_items.map((item, idx) => (
                          <tr key={item.id} className="hover:bg-white/[0.02]">
                            <td className="py-2.5 pr-3 min-w-[180px]">
                              <input
                                type="text"
                                aria-label={`Line ${idx + 1} description`}
                                value={item.description.value ?? ''}
                                onChange={(e) => updateLineItem(idx, 'description', e.target.value, false)}
                                className="w-full px-2 py-1 rounded bg-[#090B0A] border border-white/[0.08] text-[#F7F8F5] focus:outline-none focus:border-[#D5FF32]"
                              />
                            </td>
                            <td className="py-2.5 px-2 w-20">
                              <input
                                type="number"
                                step="any"
                                aria-label={`Line ${idx + 1} quantity`}
                                value={item.quantity.value ?? ''}
                                onChange={(e) => updateLineItem(idx, 'quantity', e.target.value, true)}
                                className="w-full px-2 py-1 rounded bg-[#090B0A] border border-white/[0.08] text-right font-mono tabular-nums text-[#F7F8F5]"
                              />
                            </td>
                            <td className="py-2.5 px-2 w-28">
                              <input
                                type="number"
                                step="any"
                                aria-label={`Line ${idx + 1} unit price`}
                                value={item.unit_price.value ?? ''}
                                onChange={(e) => updateLineItem(idx, 'unit_price', e.target.value, true)}
                                className="w-full px-2 py-1 rounded bg-[#090B0A] border border-white/[0.08] text-right font-mono tabular-nums text-[#F7F8F5]"
                              />
                            </td>
                            <td className="py-2.5 px-2 w-20">
                              <input
                                type="number"
                                step="any"
                                aria-label={`Line ${idx + 1} tax rate`}
                                value={item.tax_rate.value ?? ''}
                                onChange={(e) => updateLineItem(idx, 'tax_rate', e.target.value, true)}
                                className="w-full px-2 py-1 rounded bg-[#090B0A] border border-white/[0.08] text-right font-mono tabular-nums text-[#F7F8F5]"
                              />
                            </td>
                            <td className="py-2.5 px-2 w-24">
                              <input
                                type="number"
                                step="any"
                                aria-label={`Line ${idx + 1} tax amount`}
                                value={item.tax_amount.value ?? ''}
                                onChange={(e) => updateLineItem(idx, 'tax_amount', e.target.value, true)}
                                className="w-full px-2 py-1 rounded bg-[#090B0A] border border-white/[0.08] text-right font-mono tabular-nums text-[#F7F8F5]"
                              />
                            </td>
                            <td className="py-2.5 pl-2 w-28">
                              <input
                                type="number"
                                step="any"
                                aria-label={`Line ${idx + 1} line total`}
                                value={item.line_total.value ?? ''}
                                onChange={(e) => updateLineItem(idx, 'line_total', e.target.value, true)}
                                className="w-full px-2 py-1 rounded bg-[#090B0A] border border-white/[0.08] text-right font-mono tabular-nums text-[#F7F8F5]"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'insights' && (
              <div className="space-y-4">
                <div className="p-3.5 rounded-lg border border-white/[0.08] bg-[#0D0F0B] flex items-start gap-2.5 text-xs text-[#A1ABA5]">
                  <Sparkles className="w-4 h-4 text-[#D5FF32] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Insights summarize deterministic audit findings alongside AI-detected potential
                    issues. AI suspicions require human review and do not represent proven fraud.
                  </span>
                </div>

                <InsightBlock title="Validation Failure Explanations" items={draft.ai_insights.failure_explanations} />
                <InsightBlock title="Arithmetic Discrepancies" items={draft.ai_insights.arithmetic_discrepancies} />
                <InsightBlock title="Missing Information" items={draft.ai_insights.missing_summary} />
                <InsightBlock title="Manual Review Items" items={draft.ai_insights.manual_review_items} />
                <InsightBlock title="Potential Anomalies (Needs Verification)" items={draft.ai_insights.potential_anomalies} />
                <InsightBlock title="Recommended Finance Actions" items={draft.ai_insights.recommended_actions} />
              </div>
            )}

            {activeTab === 'json' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-[#9CA3AF]">
                  <span>Strict Machine-Readable Schema</span>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="inline-flex items-center gap-1 text-[#D5FF32] hover:underline cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedJson ? 'Copied to clipboard' : 'Copy JSON'}</span>
                  </button>
                </div>
                <pre className="p-4 rounded-lg border border-white/[0.08] bg-[#090B0A] font-mono text-xs text-[#D1D5DB] overflow-x-auto leading-relaxed">
                  {cleanJsonString}
                </pre>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function CheckGroup({
  title,
  checks,
  tone,
  emptyText,
}: {
  title: string;
  checks: ValidationCheck[];
  tone: 'pass' | 'warning' | 'failed';
  emptyText: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">
          {title}
        </h3>
        <span className="font-mono text-xs text-[#9CA3AF] tabular-nums">{checks.length}</span>
      </div>

      {checks.length === 0 ? (
        <div className="p-3 rounded-lg border border-white/[0.06] bg-[#0D0F0B] text-xs text-[#9CA3AF]">
          {emptyText}
        </div>
      ) : (
        <div className="space-y-2">
          {checks.map((c) => (
            <div
              key={c.id}
              className={`p-3 rounded-lg border ${
                tone === 'failed'
                  ? 'border-white/[0.28] bg-white/[0.05]'
                  : tone === 'warning'
                    ? 'border-white/[0.16] bg-white/[0.025]'
                    : 'border-[#D5FF32]/20 bg-[#D5FF32]/[0.04]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {tone === 'failed' && (
                  <XCircle className="w-4 h-4 text-[#F7F8F5] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                {tone === 'warning' && (
                  <AlertTriangle className="w-4 h-4 text-[#D4D6D0] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                {tone === 'pass' && (
                  <CheckCircle2 className="w-4 h-4 text-[#D5FF32] shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F7F8F5]">{c.title}</span>
                    <span className="font-mono text-[10px] text-[#9CA3AF]">{c.category}</span>
                  </div>
                  <p className="text-xs text-[#D1D5DB] mt-1">{c.message}</p>
                  {(c.expected !== undefined || c.actual !== undefined) && (
                    <div className="mt-1.5 flex flex-wrap gap-4 font-mono text-[11px] text-[#9CA3AF] tabular-nums">
                      {c.expected !== undefined && <span>Expected: {String(c.expected)}</span>}
                      {c.actual !== undefined && <span>Actual: {String(c.actual)}</span>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InsightBlock({ title, items }: { title: string; items: string[] }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="p-4 rounded-lg border border-white/[0.08] bg-[#0D0F0B] space-y-2">
      <div className="flex items-center gap-2 text-xs font-semibold text-[#F7F8F5]">
        <ShieldAlert className="w-3.5 h-3.5 text-[#D5FF32]" aria-hidden="true" />
        <span>{title}</span>
      </div>
      <ul className="space-y-1.5 text-xs text-[#D1D5DB] list-disc pl-4">
        {items.map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>
    </div>
  );
}
