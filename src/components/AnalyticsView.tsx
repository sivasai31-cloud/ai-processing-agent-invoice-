import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { InvoiceAuditRecord } from '../shared/types';
import { computeWorkspaceMetrics } from '../utils/analyticsMetrics';

const TAX_COLORS = ['#D5FF32', '#F7F8F5', '#8C9286', '#4B5047'];

const TOOLTIP_STYLE = {
  backgroundColor: '#090B08',
  borderColor: 'rgba(255,255,255,0.14)',
  borderRadius: '8px',
  fontSize: '12px',
  color: '#F7F8F5',
};

export function AnalyticsView({
  records,
  workspaceMode,
  onGoToProcess,
}: {
  records: InvoiceAuditRecord[];
  workspaceMode: 'live' | 'demo';
  onGoToProcess: () => void;
}) {
  const metrics = computeWorkspaceMetrics(records);

  if (records.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.09] bg-[#11130F] p-12 text-center space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F7F8F5]">
          No analytics data in {workspaceMode === 'demo' ? 'Demo' : 'Live'} Workspace
        </h2>
        <p className="text-sm text-[#A1A69C]">
          Process an invoice to populate volume, vendor spending, tax distribution, and failure
          trends.
        </p>
        <button
          type="button"
          onClick={onGoToProcess}
          className="px-4 py-2 rounded-lg bg-[#D5FF32] text-[#090B08] text-xs font-bold hover:bg-[#E2FF66] cursor-pointer"
        >
          Process Invoice
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#F7F8F5]">
            Financial & Validation Analytics
          </h2>
          <p className="text-xs text-[#A1A69C]">
            Computed directly from {records.length} persisted invoice audit(s) in{' '}
            {workspaceMode === 'demo' ? 'Demo Workspace' : 'Live Workspace'}.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Invoice Volume Over Time">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={metrics.monthlySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="month" stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Area
                type="monotone"
                dataKey="total"
                stroke="#D5FF32"
                fill="#D5FF32"
                fillOpacity={0.16}
                strokeWidth={2}
                isAnimationActive={false}
                name="Total Invoices"
              />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Valid vs Warning vs Invalid Invoices">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={metrics.statusDistribution} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="name" stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
              <Bar dataKey="count" radius={[6, 6, 0, 0]} barSize={46} isAnimationActive={false}>
                {metrics.statusDistribution.map((entry) => (
                  <Cell key={entry.name} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard title="Vendor Spending Breakdown">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={metrics.vendorSpending}
              layout="vertical"
              margin={{ top: 4, right: 20, left: 20, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" horizontal={false} />
              <XAxis type="number" stroke="#A1A69C" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis dataKey="vendor" type="category" stroke="#D4D6D0" fontSize={11} width={135} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
              <Bar dataKey="total" fill="#D5FF32" radius={[0, 5, 5, 0]} isAnimationActive={false} name="Total Spend" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Tax Distribution (CGST / SGST / IGST)">
          {metrics.taxDistribution.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-[#A1A69C]">
              No tax amounts recorded yet.
            </div>
          ) : (
            <div className="h-full grid grid-cols-1 sm:grid-cols-12 items-center gap-4">
              <div className="sm:col-span-7 h-52">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.taxDistribution}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={3}
                      isAnimationActive={false}
                    >
                      {metrics.taxDistribution.map((entry, idx) => (
                        <Cell key={entry.name} fill={TAX_COLORS[idx % TAX_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="sm:col-span-5 space-y-2.5 text-xs">
                {metrics.taxDistribution.map((entry, idx) => (
                  <div key={entry.name} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: TAX_COLORS[idx % TAX_COLORS.length] }}
                        aria-hidden="true"
                      />
                      <span className="text-[#D4D6D0] truncate">{entry.name}</span>
                    </div>
                    <span className="font-mono text-[#F7F8F5] tabular-nums shrink-0">
                      ₹{entry.value.toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <ChartCard title="Average Processing Confidence (%)">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={metrics.monthlySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
              <XAxis dataKey="month" stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis domain={[0, 100]} stroke="#A1A69C" fontSize={12} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Line
                type="monotone"
                dataKey="avgConfidence"
                stroke="#D5FF32"
                strokeWidth={2}
                dot={{ r: 4, fill: '#D5FF32' }}
                isAnimationActive={false}
                name="Confidence %"
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <div className="rounded-xl border border-white/[0.09] bg-[#11130F] p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-[#F7F8F5]">
            Warning Distribution
          </h3>
          {metrics.warningBreakdown.length === 0 ? (
            <p className="text-xs text-[#A1A69C] py-6">No warnings recorded.</p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {metrics.warningBreakdown.map((item) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] last:border-0"
                >
                  <span className="text-[#D4D6D0] truncate">{item.name}</span>
                  <span className="font-mono text-[#A1A69C] tabular-nums shrink-0">{item.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-white/[0.09] bg-[#11130F] p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-[#F7F8F5]">
            Most Common Validation Failures
          </h3>
          {metrics.commonFailures.length === 0 ? (
            <p className="text-xs text-[#A1A69C] py-6">No validation failures recorded.</p>
          ) : (
            <ul className="space-y-2.5 text-xs">
              {metrics.commonFailures.map((item) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.06] last:border-0"
                >
                  <span className="text-[#D4D6D0] truncate">{item.name}</span>
                  <span className="font-mono text-[#F7F8F5] tabular-nums shrink-0">{item.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[0.09] bg-[#11130F] p-5">
      <h3 className="font-display text-sm font-semibold text-[#F7F8F5] mb-4">{title}</h3>
      <div className="h-56 w-full">{children}</div>
    </div>
  );
}
