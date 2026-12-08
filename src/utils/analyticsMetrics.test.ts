import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoWorkspaceInvoices } from '../shared/sampleInvoices';
import { computeWorkspaceMetrics } from './analyticsMetrics';

test('computeWorkspaceMetrics aggregates demo workspace counts, spending, and status splits accurately', () => {
  const demo = buildDemoWorkspaceInvoices();
  const metrics = computeWorkspaceMetrics(demo);

  assert.equal(metrics.totalCount, demo.length);
  assert.equal(
    metrics.passedCount + metrics.warningCount + metrics.failedCount,
    metrics.totalCount
  );
  assert.ok(metrics.totalValue > 0);
  assert.ok(metrics.avgConfidencePct > 0 && metrics.avgConfidencePct <= 100);
  assert.ok(metrics.vendorSpending.length > 0);
  assert.ok(metrics.taxDistribution.length > 0);
});
