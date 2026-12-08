import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  PROCESSING_STAGES,
  type InvoiceAuditRecord,
  type WorkspaceSettings,
} from '../shared/types';
import { SAMPLE_PRESETS, type SamplePreset } from '../shared/sampleInvoices';
import { generateSampleInvoicePng } from '../utils/sampleDocumentGenerator';

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
const ACCEPTED_EXTS = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

type StageState = 'pending' | 'active' | 'done' | 'failed';

export function ProcessInvoiceView({
  existingInvoices,
  demoInvoices,
  settings,
  onComplete,
}: {
  existingInvoices: InvoiceAuditRecord[];
  demoInvoices: InvoiceAuditRecord[];
  settings: WorkspaceSettings;
  onComplete: (record: InvoiceAuditRecord, targetWorkspace: 'live' | 'demo') => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSampleRun, setIsSampleRun] = useState<{ isSample: boolean; sampleKey?: string }>({
    isSample: false,
  });
  const [dragActive, setDragActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [stageStates, setStageStates] = useState<Record<string, StageState>>({});

  const clearSelection = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setIsSampleRun({ isSample: false });
    setUploadProgress(0);
    setStageStates({});
    setErrorMsg(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileAccepted = (file: File, sampleMeta?: { isSample: boolean; sampleKey?: string; dataUrl?: string }) => {
    setErrorMsg(null);
    const lowerName = file.name.toLowerCase();
    const hasValidExt = ACCEPTED_EXTS.some((ext) => lowerName.endsWith(ext));
    const hasValidMime = ACCEPTED_TYPES.has(file.type);

    if (!hasValidExt || !hasValidMime) {
      setErrorMsg(
        `Unsupported file "${file.name}". Please upload a PDF, PNG, JPG, JPEG, or WebP invoice.`
      );
      return;
    }

    if (file.size === 0) {
      setErrorMsg('The selected file is empty (0 bytes).');
      return;
    }

    if (file.size > MAX_BYTES) {
      setErrorMsg(`File "${file.name}" exceeds the 10 MB maximum upload limit.`);
      return;
    }

    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }

    setSelectedFile(file);
    setIsSampleRun(sampleMeta ?? { isSample: false });
    setStageStates({});
    setUploadProgress(0);

    if (sampleMeta?.dataUrl) {
      setPreviewUrl(sampleMeta.dataUrl);
    } else if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => setPreviewUrl(typeof reader.result === 'string' ? reader.result : null);
      reader.readAsDataURL(file);
    } else {
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileAccepted(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileAccepted(file);
  };

  const runProcessingPipeline = async (
    fileToProcess: File,
    dataUrlForPreview: string | null,
    sampleMeta: { isSample: boolean; sampleKey?: string }
  ) => {
    setProcessing(true);
    setErrorMsg(null);
    setUploadProgress(15);

    const initialStages: Record<string, StageState> = {};
    PROCESSING_STAGES.forEach((s) => {
      initialStages[s.code] = 'pending';
    });
    initialStages['DOCUMENT_RECEIVED'] = 'active';
    setStageStates(initialStages);

    const targetWorkspace: 'live' | 'demo' = sampleMeta.isSample ? 'demo' : 'live';
    const comparisonPool = targetWorkspace === 'demo' ? demoInvoices : existingInvoices;

    try {
      const formData = new FormData();
      formData.append('file', fileToProcess);
      formData.append('workspace_mode', targetWorkspace);
      formData.append('is_sample', String(sampleMeta.isSample));
      if (sampleMeta.sampleKey) {
        formData.append('sample_key', sampleMeta.sampleKey);
      }
      formData.append('settings', JSON.stringify(settings));
      formData.append(
        'existing_summaries',
        JSON.stringify(
          comparisonPool.map((inv) => ({
            id: inv.id,
            invoice_number: inv.invoice.invoice_number.value,
            vendor_name: inv.vendor.name.value,
            invoice_date: inv.invoice.invoice_date.value,
            grand_total: inv.financial_summary.grand_total.value,
          }))
        )
      );

      setUploadProgress(65);
      const response = await fetch('/api/invoices/process', {
        method: 'POST',
        body: formData,
      });

      setUploadProgress(100);

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({ error: 'Processing request failed.' }));
        throw new Error(errBody.error || `Server returned ${response.status}`);
      }

      if (!response.body) {
        throw new Error('Streaming response body is unavailable.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedRecord: InvoiceAuditRecord | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const lines = chunk.split('\n');
          let eventType = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event: ')) eventType = line.slice(7).trim();
            if (line.startsWith('data: ')) dataLine += line.slice(6).trim();
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (eventType === 'stage') {
            setStageStates((prev) => ({
              ...prev,
              [payload.code]: payload.status,
            }));
          } else if (eventType === 'error') {
            throw new Error(payload.error || 'Invoice processing failed.');
          } else if (eventType === 'complete') {
            completedRecord = payload.record as InvoiceAuditRecord;
          }
        }
      }

      if (!completedRecord) {
        throw new Error('Processing stream ended without returning an audit report.');
      }

      if (dataUrlForPreview) {
        completedRecord.file_meta.preview_data_url = dataUrlForPreview;
      }

      onComplete(completedRecord, targetWorkspace);
    } catch (err) {
      setStageStates((prev) => {
        const next = { ...prev };
        for (const key of Object.keys(next)) {
          if (next[key] === 'active') next[key] = 'failed';
        }
        return next;
      });
      setErrorMsg(err instanceof Error ? err.message : 'Unexpected processing error.');
    } finally {
      setProcessing(false);
    }
  };

  const handleRunSamplePreset = async (preset: SamplePreset) => {
    if (processing) return;
    setErrorMsg(null);
    try {
      const { file, dataUrl } = await generateSampleInvoicePng(preset);
      handleFileAccepted(file, { isSample: true, sampleKey: preset.key, dataUrl });
      await runProcessingPipeline(file, dataUrl, { isSample: true, sampleKey: preset.key });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to prepare sample invoice.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#F7F8F5]">
            Process & Audit Invoice
          </h2>
          <p className="text-sm text-[#A1A69C] mt-1">
            Upload a PDF, PNG, JPG, or WebP invoice for multimodal extraction and deterministic
            financial & GST verification.
          </p>
        </div>

        <button
          type="button"
          disabled={processing}
          onClick={() => handleRunSamplePreset(SAMPLE_PRESETS[0])}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-semibold hover:bg-[#E2FF66] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Try a sample invoice</span>
        </button>
      </div>

      {/* Error Alert */}
      {errorMsg && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-white/[0.3] bg-[#171A14] flex items-start gap-3 text-sm text-[#F7F8F5]"
        >
          <AlertCircle className="w-4 h-4 text-[#D5FF32] mt-0.5 shrink-0" aria-hidden="true" />
          <div className="flex-1">
            <div className="font-medium text-[#F7F8F5]">Processing Error</div>
            <div className="text-xs text-[#D4D6D0] mt-0.5">{errorMsg}</div>
          </div>
        </div>
      )}

      {/* Main Split: Upload & Preview (Left) + 9-Stage Live Pipeline (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Upload & File Preview Card */}
        <div className="lg:col-span-6 space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!processing) setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
            className={`rounded-xl border border-dashed p-6 transition-colors ${
              dragActive
                ? 'border-[#D5FF32] bg-[#D5FF32]/[0.06]'
                : 'border-white/[0.16] bg-[#11130F]'
            }`}
          >
            <input
              ref={fileInputRef}
              id="invoice-file-input"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
              onChange={onFileInputChange}
              disabled={processing}
              className="sr-only"
            />

            {!selectedFile ? (
              <div className="py-8 flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-xl border border-white/[0.1] bg-[#171A14] flex items-center justify-center mb-4">
                  <UploadCloud className="w-6 h-6 text-[#D5FF32]" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-[#F7F8F5]">
                  Drag and drop your invoice document here
                </p>
                <p className="text-xs text-[#9CA3AF] mt-1">
                  Supports PDF, PNG, JPG, JPEG, WebP up to 10 MB
                </p>
                <label
                  htmlFor="invoice-file-input"
                  className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/[0.14] bg-[#171A14] text-xs font-medium text-[#F7F8F5] hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  Browse Files
                </label>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#171A14] border border-white/[0.08] flex items-center justify-center shrink-0">
                      {selectedFile.type === 'application/pdf' ? (
                        <FileText className="w-4 h-4 text-[#D5FF32]" aria-hidden="true" />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-[#D5FF32]" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#F7F8F5] truncate">
                        {selectedFile.name}
                      </div>
                      <div className="text-xs font-mono text-[#9CA3AF] tabular-nums">
                        {formatBytes(selectedFile.size)} · {selectedFile.type}
                        {isSampleRun.isSample ? ' · Demo Sample' : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <label
                      htmlFor="invoice-file-input"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-white/[0.1] text-xs text-[#D1D5DB] hover:bg-white/[0.05] cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Replace</span>
                    </label>
                    <button
                      type="button"
                      onClick={clearSelection}
                      disabled={processing}
                      aria-label="Remove selected file"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-white/[0.12] text-xs text-[#D4D6D0] hover:bg-white/[0.06] cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>

                {/* Preview Box */}
                {previewUrl && selectedFile.type.startsWith('image/') ? (
                  <div className="rounded-lg border border-white/[0.08] bg-[#090B0A] p-2 max-h-72 overflow-hidden flex items-center justify-center">
                    <img
                      src={previewUrl}
                      alt={`Preview of ${selectedFile.name}`}
                      referrerPolicy="no-referrer"
                      className="max-h-64 w-auto object-contain rounded"
                    />
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/[0.08] bg-[#090B0A] p-5 flex items-center justify-between text-xs text-[#A1A69C]">
                    <span>PDF document staged for multimodal page parsing</span>
                    <span className="font-mono text-[#D5FF32]">READY</span>
                  </div>
                )}

                {/* Upload Progress */}
                {uploadProgress > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-[#A1A69C]">
                      <span>Document transmission</span>
                      <span className="font-mono tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full bg-[#D5FF32] transition-[width] duration-300"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  disabled={processing}
                  onClick={() =>
                    runProcessingPipeline(selectedFile, previewUrl, isSampleRun)
                  }
                  className="w-full py-2.5 px-4 rounded-lg bg-[#D5FF32] text-[#090B08] text-sm font-semibold hover:bg-[#E2FF66] transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {processing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Running Audit Pipeline...</span>
                    </>
                  ) : (
                    <span>Run Extraction & Validation</span>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Audit Scope Summary for Balanced Column Alignment */}
          <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F7F8F5]">
              Deterministic Checks Executed Per Upload
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#A1A69C]">
              <div>01. Mandatory header & party fields</div>
              <div>02. Calendar & due-date chronology</div>
              <div>03. Line-item qty × price math</div>
              <div>04. Grand total reconciliation</div>
              <div>05. Indian GSTIN MOD-36 checksum</div>
              <div>06. CGST/SGST vs IGST consistency</div>
              <div>07. Workspace duplicate detection</div>
              <div>08. AI anomaly & review flagging</div>
            </div>
          </div>
        </div>

        {/* 9 Real Backend Processing Stages */}
        <div className="lg:col-span-6 rounded-xl border border-white/[0.08] bg-[#11130F] p-5">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.08]">
            <h3 className="font-display text-sm font-semibold text-[#F7F8F5]">
              Backend Processing Pipeline
            </h3>
            <span className="font-mono text-xs text-[#9CA3AF]">
              {processing ? 'Streaming SSE' : '9 Deterministic Stages'}
            </span>
          </div>

          <ol className="space-y-2">
            {PROCESSING_STAGES.map((stage) => {
              const st: StageState = stageStates[stage.code] ?? 'pending';
              return (
                <motion.li
                  key={stage.code}
                  initial={prefersReducedMotion ? false : { opacity: 0.9 }}
                  animate={{ opacity: st === 'pending' && processing ? 0.55 : 1 }}
                  className={`flex items-start justify-between gap-3 p-2.5 rounded-lg border transition-colors ${
                    st === 'failed'
                      ? 'border-white/[0.35] bg-white/[0.06]'
                      : st === 'active'
                        ? 'border-[#D5FF32]/60 bg-[#D5FF32]/[0.07]'
                        : st === 'done'
                          ? 'border-white/[0.08] bg-[#0D0F0B]'
                          : 'border-white/[0.04] bg-[#090B08]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`font-mono text-xs mt-0.5 tabular-nums ${
                        st === 'failed'
                          ? 'text-[#F7F8F5]'
                          : st === 'done' || st === 'active'
                            ? 'text-[#D5FF32]'
                            : 'text-[#6E736A]'
                      }`}
                    >
                      {stage.step}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#F7F8F5]">{stage.label}</div>
                      <div className="text-[11px] text-[#9CA3AF] truncate">{stage.detail}</div>
                    </div>
                  </div>

                  <div className="shrink-0 mt-0.5">
                    {st === 'done' && (
                      <CheckCircle2 className="w-4 h-4 text-[#D5FF32]" aria-label="Completed" />
                    )}
                    {st === 'active' && (
                      <Loader2
                        className="w-4 h-4 text-[#D5FF32] animate-spin"
                        aria-label="In progress"
                      />
                    )}
                    {st === 'failed' && (
                      <AlertCircle className="w-4 h-4 text-[#F7F8F5]" aria-label="Failed" />
                    )}
                    {st === 'pending' && (
                      <span className="font-mono text-[11px] text-[#6E736A]">IDLE</span>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </ol>
        </div>
      </div>

      {/* Edge-Case Demo Samples Grid */}
      <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-4 border-b border-white/[0.08]">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F7F8F5]">
              Demo Edge-Case Presets
            </h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Each preset renders a realistic PNG invoice and runs it through the live Gemini
              extraction & deterministic validation pipeline into the isolated Demo Workspace.
            </p>
          </div>
          <span className="font-mono text-xs text-[#D5FF32] shrink-0">Demo Workspace Only</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              disabled={processing}
              onClick={() => handleRunSamplePreset(preset)}
              className="text-left p-3.5 rounded-lg border border-white/[0.09] bg-[#0D0F0B] hover:border-[#D5FF32]/60 hover:bg-[#151812] transition-colors cursor-pointer disabled:opacity-50 flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F7F8F5]">{preset.label}</span>
                <span
                  className={`font-mono text-[10px] font-semibold ${
                    preset.expectedOutcome === 'PASS'
                      ? 'text-[#D5FF32]'
                      : preset.expectedOutcome === 'WARNING'
                        ? 'text-[#A1A69C]'
                        : 'text-[#F7F8F5]'
                  }`}
                >
                  {preset.expectedOutcome}
                </span>
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed">{preset.scenario}</p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
