import { useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Loader2,
  Send,
  TableProperties,
  Upload,
} from 'lucide-react';

interface StructuredDataSection {
  section: string;
  fields: Array<{ key: string; value: string }>;
}

interface DocumentAnalysisResult {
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

interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  citations?: string[];
}

const ACCEPTED_EXTENSIONS = '.pdf,.docx,.xlsx,.pptx';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtensionLabel(fileName: string): string {
  const parts = fileName.split('.');
  return (parts.length > 1 ? parts[parts.length - 1] : 'FILE').toUpperCase();
}

export function DocumentAnalysisView() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<DocumentAnalysisResult | null>(null);

  const [qaMessages, setQaMessages] = useState<QaMessage[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);

  const handleFileSelect = (file: File | null) => {
    setError(null);
    if (!file) return;
    const lower = file.name.toLowerCase();
    const valid =
      lower.endsWith('.pdf') ||
      lower.endsWith('.docx') ||
      lower.endsWith('.xlsx') ||
      lower.endsWith('.pptx');
    if (!valid) {
      setError('Unsupported file format. Choose a .pdf, .docx, .xlsx, or .pptx document.');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('File exceeds the 20 MB upload limit.');
      return;
    }
    setSelectedFile(file);
  };

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    handleFileSelect(file);
  };

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    handleFileSelect(file);
  };

  const runAnalysis = async () => {
    if (!selectedFile) return;
    setAnalyzing(true);
    setError(null);
    setQaMessages([]);
    setQaError(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const response = await fetch('/api/documents/analyze', {
        method: 'POST',
        body: formData,
      });

      const payload = (await response.json()) as {
        analysis?: DocumentAnalysisResult;
        error?: string;
      };

      if (!response.ok || !payload.analysis) {
        throw new Error(payload.error || 'Document analysis failed.');
      }

      setAnalysis(payload.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze document.');
    } finally {
      setAnalyzing(false);
    }
  };

  const submitQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || !analysis || asking) return;

    setQaError(null);
    setAsking(true);

    const userMsg: QaMessage = {
      id: `q-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    const nextHistory = [...qaMessages, userMsg];
    setQaMessages(nextHistory);
    setQuestionInput('');

    try {
      const response = await fetch('/api/documents/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          docId: analysis.docId,
          question: trimmed,
          history: qaMessages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const payload = (await response.json()) as {
        answer?: string;
        citations?: string[];
        error?: string;
      };

      if (!response.ok || !payload.answer) {
        throw new Error(payload.error || 'Failed to answer document question.');
      }

      setQaMessages([
        ...nextHistory,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: payload.answer,
          citations: payload.citations ?? [],
        },
      ]);
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'Unable to query document.');
    } finally {
      setAsking(false);
    }
  };

  const handleQaFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(questionInput);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#D5FF32]">
            Multi-Format Document Intelligence
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F7F8F5] mt-1">
            Analyze Docs &amp; Files
          </h1>
          <p className="text-sm text-[#A1A69C] mt-1">
            Upload PDF contracts, Word memos, Excel workbooks, or PowerPoint decks for executive
            summaries, structured extraction, and grounded Q&amp;A.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-[#A1A69C]">
          <span className="px-2.5 py-1 rounded border border-white/[0.1] bg-[#11130F]">.PDF</span>
          <span className="px-2.5 py-1 rounded border border-white/[0.1] bg-[#11130F]">.DOCX</span>
          <span className="px-2.5 py-1 rounded border border-white/[0.1] bg-[#11130F]">.XLSX</span>
          <span className="px-2.5 py-1 rounded border border-white/[0.1] bg-[#11130F]">.PPTX</span>
        </div>
      </div>

      {/* Upload & Trigger Card */}
      <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
            className={`lg:col-span-8 flex flex-col sm:flex-row items-center gap-4 rounded-lg border border-dashed p-5 cursor-pointer transition-colors ${
              dragActive
                ? 'border-[#D5FF32] bg-[#D5FF32]/[0.06]'
                : 'border-white/[0.14] bg-[#090B08]/70 hover:border-[#D5FF32]/50'
            }`}
          >
            <input
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              onChange={onInputChange}
              className="sr-only"
            />
            <div className="w-12 h-12 rounded-lg bg-[#D5FF32]/10 border border-[#D5FF32]/30 flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5 text-[#D5FF32]" aria-hidden="true" />
            </div>
            <div className="text-center sm:text-left min-w-0 flex-1">
              {selectedFile ? (
                <>
                  <div className="text-sm font-semibold text-[#F7F8F5] truncate">
                    {selectedFile.name}
                  </div>
                  <div className="text-xs font-mono text-[#A1A69C] mt-0.5 tabular-nums">
                    {getFileExtensionLabel(selectedFile.name)} &middot; {formatBytes(selectedFile.size)}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-sm font-semibold text-[#F7F8F5]">
                    Drop a document here or click to browse
                  </div>
                  <div className="text-xs text-[#A1A69C] mt-0.5">
                    Supports PDF, Word (.docx), Excel (.xlsx), and PowerPoint (.pptx) up to 20 MB
                  </div>
                </>
              )}
            </div>
          </label>

          <div className="lg:col-span-4 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={!selectedFile || analyzing}
              onClick={runAnalysis}
              className="w-full h-11 px-5 rounded-lg bg-[#D5FF32] text-[#090B08] font-semibold text-sm flex items-center justify-center gap-2 hover:bg-[#e1ff63] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Analyzing Document...</span>
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  <span>Extract &amp; Summarize</span>
                </>
              )}
            </button>
            <p className="text-[11px] font-mono text-[#6E736A] text-center">
              Powered by Gemini multimodal file understanding
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg border border-[#F7F8F5]/25 bg-[#090B08] text-xs text-[#F7F8F5] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#D5FF32] shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Analysis Output */}
      {analysis && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Summary, Key Points, Structured Data */}
          <div className="xl:col-span-7 space-y-6">
            <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-white/[0.08]">
                <div className="min-w-0">
                  <span className="inline-block text-[10px] font-mono uppercase tracking-[0.18em] px-2 py-0.5 rounded bg-[#D5FF32]/10 border border-[#D5FF32]/30 text-[#D5FF32]">
                    {analysis.document_type}
                  </span>
                  <h2 className="font-display text-xl font-bold text-[#F7F8F5] mt-2 break-words">
                    {analysis.document_title}
                  </h2>
                  <p className="text-xs font-mono text-[#6E736A] mt-1">
                    {analysis.fileName} &middot; {formatBytes(analysis.fileSize)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-mono text-[#D5FF32]">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Analyzed</span>
                </div>
              </div>

              <div className="mt-4">
                <h3 className="text-xs font-mono uppercase tracking-[0.16em] text-[#A1A69C] mb-2">
                  Executive Summary
                </h3>
                <p className="text-sm text-[#F7F8F5]/90 leading-relaxed">{analysis.summary}</p>
              </div>

              {analysis.key_points.length > 0 && (
                <div className="mt-5 pt-5 border-t border-white/[0.08]">
                  <h3 className="text-xs font-mono uppercase tracking-[0.16em] text-[#A1A69C] mb-3">
                    Key Points
                  </h3>
                  <ul className="space-y-2">
                    {analysis.key_points.map((point, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 text-sm text-[#F7F8F5]/90 leading-relaxed"
                      >
                        <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#D5FF32] shrink-0" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {analysis.structured_data.length > 0 && (
              <div className="rounded-xl border border-white/[0.08] bg-[#11130F] p-5 sm:p-6 space-y-5">
                <div className="flex items-center gap-2">
                  <TableProperties className="w-4 h-4 text-[#D5FF32]" aria-hidden="true" />
                  <h3 className="text-xs font-mono uppercase tracking-[0.16em] text-[#F7F8F5]">
                    Extracted Structured Data
                  </h3>
                </div>

                {analysis.structured_data.map((group, gIdx) => (
                  <div
                    key={gIdx}
                    className="rounded-lg border border-white/[0.08] bg-[#090B08] overflow-hidden"
                  >
                    <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#171A14] text-xs font-semibold text-[#D5FF32]">
                      {group.section}
                    </div>
                    <div className="divide-y divide-white/[0.06]">
                      {group.fields.map((field, fIdx) => (
                        <div
                          key={fIdx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 px-4 py-2.5 text-xs"
                        >
                          <div className="sm:col-span-5 text-[#A1A69C] font-mono">
                            {field.key}
                          </div>
                          <div className="sm:col-span-7 text-[#F7F8F5] tabular-nums break-words">
                            {field.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right: Grounded Document Q&A */}
          <div className="xl:col-span-5 rounded-xl border border-white/[0.08] bg-[#11130F] p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#D5FF32]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#F7F8F5]">
                  Ask Questions About This File
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#6E736A]">File-grounded</span>
            </div>

            {analysis.suggested_questions.length > 0 && qaMessages.length === 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#A1A69C]">
                  Suggested Prompts
                </p>
                <div className="flex flex-col gap-2">
                  {analysis.suggested_questions.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={asking}
                      onClick={() => submitQuestion(q)}
                      className="text-left text-xs px-3 py-2.5 rounded-lg border border-white/[0.08] bg-[#090B08] text-[#F7F8F5] hover:border-[#D5FF32]/50 hover:text-[#D5FF32] transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {qaMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg p-3.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#D5FF32]/10 border border-[#D5FF32]/25 text-[#F7F8F5] ml-6'
                      : 'bg-[#090B08] border border-white/[0.08] text-[#F7F8F5]/90 mr-4'
                  }`}
                >
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#A1A69C] mb-1">
                    {msg.role === 'user' ? 'Question' : 'Grounded Answer'}
                  </div>
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-2.5 pt-2 border-t border-white/[0.06] space-y-1">
                      <div className="text-[10px] font-mono uppercase text-[#D5FF32]">
                        Citations
                      </div>
                      {msg.citations.map((c, idx) => (
                        <div key={idx} className="text-[11px] font-mono text-[#A1A69C]">
                          &bull; {c}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {asking && (
                <div className="rounded-lg p-3.5 bg-[#090B08] border border-white/[0.08] text-xs text-[#A1A69C] flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D5FF32]" aria-hidden="true" />
                  <span>Inspecting document sections...</span>
                </div>
              )}
            </div>

            {qaError && (
              <div className="p-2.5 rounded-lg border border-white/[0.14] bg-[#090B08] text-xs text-[#F7F8F5] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-[#D5FF32] shrink-0" aria-hidden="true" />
                <span>{qaError}</span>
              </div>
            )}

            <form onSubmit={handleQaFormSubmit} className="flex gap-2 pt-1">
              <input
                type="text"
                value={questionInput}
                onChange={(e) => setQuestionInput(e.target.value)}
                placeholder="Ask about clauses, totals, dates, or tables..."
                disabled={asking}
                className="flex-1 h-10 px-3 rounded-lg border border-white/[0.12] bg-[#090B08] text-xs text-[#F7F8F5] placeholder:text-[#6E736A] focus:outline-none focus:border-[#D5FF32]"
              />
              <button
                type="submit"
                disabled={!questionInput.trim() || asking}
                aria-label="Send question"
                className="h-10 px-4 rounded-lg bg-[#D5FF32] text-[#090B08] font-semibold text-xs flex items-center gap-1.5 hover:bg-[#e1ff63] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ask</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
