import { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Search,
  Trash2,
} from 'lucide-react';
import type { InvoiceAuditRecord, ValidationStatus } from '../shared/types';
import { downloadStructuredJson } from '../utils/exportHelpers';
import { StatusIndicator } from './MotionPrimitives';

type SortKey = 'date' | 'total' | 'confidence' | 'status';

export function InvoiceHistoryView({
  records,
  onOpenReport,
  onDeleteRecord,
  onGoToProcess,
}: {
  records: InvoiceAuditRecord[];
  onOpenReport: (record: InvoiceAuditRecord) => void;
  onDeleteRecord: (id: string) => Promise<void> | void;
  onGoToProcess: () => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ValidationStatus>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const [pendingDelete, setPendingDelete] = useState<InvoiceAuditRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const pageSize = 8;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = records.filter((rec) => {
      if (statusFilter !== 'ALL' && rec.validation_report.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const inv = (rec.invoice.invoice_number.value ?? '').toLowerCase();
      const vendor = (rec.vendor.name.value ?? '').toLowerCase();
      const gstin = (rec.vendor.gstin.value ?? '').toLowerCase();
      const file = rec.file_meta.name.toLowerCase();
      return inv.includes(q) || vendor.includes(q) || gstin.includes(q) || file.includes(q);
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'date') {
        const da = a.invoice.invoice_date.value ?? a.file_meta.uploaded_at;
        const db = b.invoice.invoice_date.value ?? b.file_meta.uploaded_at;
        cmp = da.localeCompare(db);
      } else if (sortKey === 'total') {
        cmp =
          (a.financial_summary.grand_total.value ?? 0) -
          (b.financial_summary.grand_total.value ?? 0);
      } else if (sortKey === 'confidence') {
        cmp =
          (a.extraction_metadata.confidence ?? 0) -
          (b.extraction_metadata.confidence ?? 0);
      } else if (sortKey === 'status') {
        cmp = a.validation_report.status.localeCompare(b.validation_report.status);
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [records, search, statusFilter, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((prev) => !prev);
    else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDeleteRecord(pendingDelete.id);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar: Search & Status Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Search invoices by number, vendor, or GSTIN"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search invoice #, vendor, or GSTIN..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-white/[0.1] bg-[#11130F] text-xs text-[#F7F8F5] placeholder:text-[#6B7280] focus:outline-none focus:border-[#D5FF32]"
          />
        </div>

        <div
          role="group"
          aria-label="Filter by validation status"
          className="flex items-center gap-1 p-1 rounded-lg bg-[#11130F] border border-white/[0.08] self-start md:self-auto"
        >
          {(['ALL', 'PASS', 'WARNING', 'FAILED'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => {
                setStatusFilter(status);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === status
                  ? 'bg-[#161B18] text-[#F7F8F5] border border-white/[0.14]'
                  : 'text-[#9CA3AF] hover:text-[#F7F8F5] border border-transparent'
              }`}
            >
              {status === 'ALL' ? 'All' : status}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-white/[0.08] bg-[#11130F] overflow-hidden">
        {paginated.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm text-[#A1ABA5]">
              {records.length === 0
                ? 'No invoices have been processed in this workspace yet.'
                : 'No invoices match your search or status filter.'}
            </p>
            {records.length === 0 && (
              <button
                type="button"
                onClick={onGoToProcess}
                className="px-4 py-2 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-semibold hover:bg-[#E2FF66] cursor-pointer"
              >
                Process Invoice
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#0D0F0B] text-[#9CA3AF]">
                  <th className="py-3 px-4 font-medium">Invoice #</th>
                  <th className="py-3 px-4 font-medium">Vendor</th>
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('date')}
                      className="inline-flex items-center gap-1 hover:text-[#F7F8F5] cursor-pointer"
                    >
                      <span>Date</span>
                      <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('total')}
                      className="inline-flex items-center gap-1 hover:text-[#F7F8F5] cursor-pointer ml-auto"
                    >
                      <span>Total Amount</span>
                      <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('confidence')}
                      className="inline-flex items-center gap-1 hover:text-[#F7F8F5] cursor-pointer ml-auto"
                    >
                      <span>Confidence</span>
                      <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-[#F7F8F5] cursor-pointer"
                    >
                      <span>Status</span>
                      <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </th>
                  <th className="py-3 px-4 font-medium">Processed</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {paginated.map((rec) => {
                  const invLabel = rec.invoice.invoice_number.value ?? 'MISSING';
                  return (
                    <tr key={rec.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3 px-4 font-mono text-[#F7F8F5] tabular-nums whitespace-nowrap">
                        {invLabel}
                      </td>
                      <td className="py-3 px-4 text-[#D1D5DB] max-w-[200px] truncate">
                        {rec.vendor.name.value ?? 'Unknown Vendor'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#A1ABA5] tabular-nums whitespace-nowrap">
                        {rec.invoice.invoice_date.value ?? '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#F7F8F5] tabular-nums whitespace-nowrap">
                        {rec.invoice.currency.value ?? 'INR'}{' '}
                        {(rec.financial_summary.grand_total.value ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#A1ABA5] tabular-nums whitespace-nowrap">
                        {Math.round((rec.extraction_metadata.confidence ?? 0) * 100)}%
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={rec.validation_report.status} compact />
                      </td>
                      <td className="py-3 px-4 font-mono text-[#9CA3AF] tabular-nums whitespace-nowrap">
                        {rec.file_meta.uploaded_at.slice(0, 10)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenReport(rec)}
                            aria-label={`Open report for ${invLabel}`}
                            title="Open validation report"
                            className="p-1.5 rounded border border-white/[0.08] text-[#D5FF32] hover:bg-[#D5FF32]/10 cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadStructuredJson(rec)}
                            aria-label={`Download JSON for ${invLabel}`}
                            title="Download JSON"
                            className="p-1.5 rounded border border-white/[0.08] text-[#D1D5DB] hover:bg-white/[0.06] cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(rec)}
                            aria-label={`Delete invoice ${invLabel}`}
                            title="Delete invoice"
                            className="p-1.5 rounded border border-white/[0.1] text-[#D4D6D0] hover:text-[#F7F8F5] hover:bg-white/[0.08] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filtered.length > pageSize && (
          <div className="px-4 py-3 border-t border-white/[0.08] bg-[#0D0F0B] flex items-center justify-between text-xs text-[#9CA3AF]">
            <span className="font-mono tabular-nums">
              Showing {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} of{' '}
              {filtered.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
                className="p-1.5 rounded border border-white/[0.1] hover:text-[#F7F8F5] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <span className="font-mono px-2 tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
                className="p-1.5 rounded border border-white/[0.1] hover:text-[#F7F8F5] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {pendingDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
        >
          <div className="w-full max-w-md rounded-xl border border-white/[0.12] bg-[#11130F] p-6 space-y-4">
            <h3 id="delete-modal-title" className="font-display text-base font-semibold text-[#F7F8F5]">
              Delete invoice audit record?
            </h3>
            <p className="text-sm text-[#A1ABA5]">
              This will permanently remove{' '}
              <span className="font-mono text-[#F7F8F5]">
                {pendingDelete.invoice.invoice_number.value ?? pendingDelete.file_meta.name}
              </span>{' '}
              from your {pendingDelete.workspace_mode} workspace history.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg border border-white/[0.12] text-xs font-medium text-[#D1D5DB] hover:bg-white/[0.06] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-lg bg-[#F7F8F5] text-[#090B08] text-xs font-bold hover:bg-white cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
