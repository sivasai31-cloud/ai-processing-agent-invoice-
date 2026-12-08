import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, FilePlus2, Layers } from 'lucide-react';
import type { InvoiceAuditRecord } from '../shared/types';
import { computeWorkspaceMetrics } from '../utils/analyticsMetrics';
import { AnimatedCounter, StatusIndicator } from './MotionPrimitives';

export function OverviewView({
  records,
  workspaceMode,
  onOpenReport,
  onGoToProcess,
  onSwitchToDemo,
}: {
  records: InvoiceAuditRecord[];
  workspaceMode: 'live' | 'demo';
  onOpenReport: (record: InvoiceAuditRecord) => void;
  onGoToProcess: () => void;
  onSwitchToDemo: () => void;
}) {
  const metrics = computeWorkspaceMetrics(records);
  const recent = records.slice(0, 5);

  if (records.length === 0) {
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-white/[0.09] bg-[#11130F] p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl border border-white/[0.12] bg-[#171A14] flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6 text-[#D5FF32]" aria-hidden="true" />
          </div>
          <div className="max-w-md mx-auto">
            <h2 className="font-display text-lg font-semibold text-[#F7F8F5]">
              Your Live Workspace is ready
            </h2>
            <p className="text-sm text-[#A1A69C] mt-1.5">
              Upload your first PDF or image invoice to run Gemini extraction and deterministic
              validation, or explore pre-audited samples in the isolated Demo Workspace.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onGoToProcess}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-bold hover:bg-[#E2FF66] transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Process First Invoice</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToDemo}
              className="px-4 py-2 rounded-lg border border-white/[0.14] bg-[#171A14] text-xs font-medium text-[#F7F8F5] hover:border-[#D5FF32]/50 transition-colors cursor-pointer"
            >
              View Demo Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <KpiCard label="Total Processed" value={metrics.totalCount} />
        <KpiCard label="Validated (Pass)" value={metrics.passedCount} tone="lime" />
        <KpiCard label="With Warnings" value={metrics.warningCount} tone="muted" />
        <KpiCard label="Invalid (Failed)" value={metrics.failedCount} tone="white" />
        <KpiCard label="Total Invoice Value" value={metrics.totalValue} prefix="₹" />
        <KpiCard label="Avg Confidence" value={metrics.avgConfidencePct} suffix="%" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-white/[0.09] bg-[#11130F] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-sm font-semibold text-[#F7F8F5]">
              Validation Status Distribution
            </h2>
            <span className="text-xs text-[#A1A69C] capitalize">{workspaceMode} data</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.statusDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="name" stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    backgroundColor: '#090B08',
                    borderColor: 'rgba(255,255,255,0.14)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F7F8F5',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} barSize={42} isAnimationActive={false}>
                  {metrics.statusDistribution.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-white/[0.09] bg-[#11130F] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-sm font-semibold text-[#F7F8F5]">
              Monthly Processing Analytics
            </h2>
            <span className="font-mono text-xs text-[#A1A69C] tabular-nums">
              Avg latency: {metrics.avgProcessingMs} ms
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.monthlySeries} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                <XAxis dataKey="month" stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={{
                    backgroundColor: '#090B08',
                    borderColor: 'rgba(255,255,255,0.14)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F7F8F5',
                  }}
                />
                <Bar dataKey="passed" stackId="a" fill="#D5FF32" name="Passed" isAnimationActive={false} />
                <Bar dataKey="warnings" stackId="a" fill="#A1A69C" name="Warnings" isAnimationActive={false} />
                <Bar dataKey="failed" stackId="a" fill="#F7F8F5" name="Failed" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-xl border border-white/[0.09] bg-[#11130F] overflow-hidden">
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#F7F8F5]">
              Recent Invoice Activity
            </h2>
            <span className="text-xs text-[#A1A69C]">Click row to open report</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#A1A69C]">
                  <th className="py-2.5 px-4 font-medium">Invoice #</th>
                  <th className="py-2.5 px-4 font-medium">Vendor</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-4 font-medium text-right">Conf.</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {recent.map((rec) => (
                  <tr key={rec.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 px-4 font-mono text-[#F7F8F5] tabular-nums">
                      {rec.invoice.invoice_number.value ?? 'MISSING'}
                    </td>
                    <td className="py-3 px-4 text-[#D4D6D0] max-w-[200px] truncate">
                      {rec.vendor.name.value ?? 'Unknown'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#F7F8F5] tabular-nums">
                      {rec.invoice.currency.value ?? 'INR'}{' '}
                      {(rec.financial_summary.grand_total.value ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#A1A69C] tabular-nums">
                      {Math.round((rec.extraction_metadata.confidence ?? 0) * 100)}%
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={rec.validation_report.status} compact />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenReport(rec)}
                        aria-label={`Open report for ${rec.invoice.invoice_number.value ?? rec.id}`}
                        className="inline-flex items-center gap-1 text-[#D5FF32] hover:underline cursor-pointer"
                      >
                        <span>Open</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-white/[0.09] bg-[#11130F] p-5 space-y-5">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#F7F8F5]">
              Recent Vendor Activity
            </h2>
            <div className="mt-3 space-y-2.5">
              {metrics.vendorSpending.slice(0, 4).map((v) => (
                <div
                  key={v.vendor}
                  className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-white/[0.06] last:border-0"
                >
                  <div className="min-w-0">
                    <div className="text-[#F7F8F5] truncate">{v.vendor}</div>
                    <div className="text-[11px] text-[#A1A69C]">{v.count} invoice(s)</div>
                  </div>
                  <span className="font-mono text-[#D4D6D0] tabular-nums shrink-0">
                    ₹{v.total.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-white/[0.08] space-y-2">
            <h3 className="font-display text-sm font-semibold text-[#F7F8F5]">
              Processing Performance
            </h3>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A69C]">Mean pipeline latency</span>
              <span className="font-mono text-[#F7F8F5] tabular-nums">
                {metrics.avgProcessingMs} ms
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A1A69C]">Flagged for human review</span>
              <span className="font-mono text-[#D5FF32] tabular-nums">
                {metrics.reviewRequiredCount} / {metrics.totalCount}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  prefix = '',
  suffix = '',
  tone = 'neutral',
}: {
  label: string;
  value: number;
  prefix?: string;
  suffix?: string;
  tone?: 'neutral' | 'lime' | 'muted' | 'white';
}) {
  const colorClass =
    tone === 'lime'
      ? 'text-[#D5FF32]'
      : tone === 'muted'
        ? 'text-[#D4D6D0]'
        : 'text-[#F7F8F5]';

  return (
    <div className="p-4 rounded-xl border border-white/[0.09] bg-[#11130F]">
      <div className="text-xs text-[#A1A69C] truncate">{label}</div>
      <div className={`text-xl font-semibold mt-1.5 ${colorClass}`}>
        <AnimatedCounter value={value} prefix={prefix} suffix={suffix} />
      </div>
    </div>
  );
}
