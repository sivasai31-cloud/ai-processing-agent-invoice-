import { validateIndianGstin } from './gst.ts';
import {
  DEFAULT_WORKSPACE_SETTINGS,
  type ExtractedField,
  type InvoiceAuditRecord,
  type ValidationCheck,
  type ValidationReport,
  type WorkspaceSettings,
} from './types.ts';

const TOLERANCE = 0.5;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function isNear(a: number, b: number, tol = TOLERANCE): boolean {
  return Math.abs(a - b) <= tol;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function parseStrictDate(raw: string | null | undefined): { valid: boolean; date: Date | null; iso: string | null } {
  if (!raw || typeof raw !== 'string') return { valid: false, date: null, iso: null };
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, date: null, iso: null };

  // Support YYYY-MM-DD strictly
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    ) {
      return { valid: true, date: dt, iso: trimmed };
    }
    return { valid: false, date: null, iso: null };
  }

  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{2})[\/\-](\d{2})[\/\-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() === year &&
      dt.getUTCMonth() === month - 1 &&
      dt.getUTCDate() === day
    ) {
      const mm = String(month).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      return { valid: true, date: dt, iso: `${year}-${mm}-${dd}` };
    }
    return { valid: false, date: null, iso: null };
  }

  // Fallback parse for readable dates like "04 Dec 2026"
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime()) && /\d{4}/.test(trimmed)) {
    const iso = parsed.toISOString().slice(0, 10);
    return { valid: true, date: parsed, iso };
  }

  return { valid: false, date: null, iso: null };
}

export function deriveReviewStatus<T>(field: ExtractedField<T>, threshold = 0.75): ExtractedField<T> {
  if (field.review_status === 'CORRECTED') return field;
  if (field.value === null || field.value === '') {
    return { ...field, review_status: 'MISSING' };
  }
  if (field.confidence < threshold) {
    return { ...field, review_status: 'NEEDS_REVIEW' };
  }
  return { ...field, review_status: 'VERIFIED' };
}

export interface ValidateInvoiceOptions {
  existingInvoices?: InvoiceAuditRecord[];
  settings?: WorkspaceSettings;
  referenceDate?: Date;
  aiSuspicions?: Array<{
    title: string;
    explanation: string;
    severity?: 'WARNING' | 'FAILED';
    field_ref?: string | null;
  }>;
}

export function runDeterministicValidation(
  record: InvoiceAuditRecord,
  options: ValidateInvoiceOptions = {}
): ValidationReport {
  const settings = options.settings ?? DEFAULT_WORKSPACE_SETTINGS;
  const existingInvoices = options.existingInvoices ?? [];
  const now = options.referenceDate ?? new Date();

  const passed: ValidationCheck[] = [];
  const warnings: ValidationCheck[] = [];
  const failed: ValidationCheck[] = [];
  const anomalies: ValidationCheck[] = [];

  const pushCheck = (check: ValidationCheck) => {
    if (check.is_ai_suspicion) {
      anomalies.push(check);
      return;
    }
    if (check.status === 'PASS') passed.push(check);
    else if (check.status === 'WARNING') warnings.push(check);
    else failed.push(check);
  };

  // --- A. Mandatory Fields ---
  const invNum = record.invoice.invoice_number.value;
  if (!invNum || String(invNum).trim() === '') {
    pushCheck({
      id: 'req-invoice-number',
      category: 'MANDATORY_FIELDS',
      title: 'Invoice Number Presence',
      status: 'FAILED',
      message: 'Mandatory invoice number is missing from the extracted document.',
      expected: 'Non-empty invoice identifier',
      actual: null,
      field_ref: 'invoice.invoice_number',
    });
  } else {
    pushCheck({
      id: 'req-invoice-number',
      category: 'MANDATORY_FIELDS',
      title: 'Invoice Number Presence',
      status: 'PASS',
      message: `Invoice number "${invNum}" is present.`,
      actual: invNum,
      field_ref: 'invoice.invoice_number',
    });
  }

  const vendorName = record.vendor.name.value;
  if (!vendorName || String(vendorName).trim() === '') {
    pushCheck({
      id: 'req-vendor-name',
      category: 'MANDATORY_FIELDS',
      title: 'Vendor Identity Presence',
      status: 'FAILED',
      message: 'Vendor name is missing; cannot verify supplier identity.',
      expected: 'Legal vendor name',
      actual: null,
      field_ref: 'vendor.name',
    });
  } else {
    pushCheck({
      id: 'req-vendor-name',
      category: 'MANDATORY_FIELDS',
      title: 'Vendor Identity Presence',
      status: 'PASS',
      message: `Vendor identified as "${vendorName}".`,
      actual: vendorName,
      field_ref: 'vendor.name',
    });
  }

  const subtotalVal = record.financial_summary.subtotal.value;
  const grandTotalVal = record.financial_summary.grand_total.value;

  if (subtotalVal === null) {
    pushCheck({
      id: 'req-subtotal',
      category: 'MANDATORY_FIELDS',
      title: 'Subtotal Presence',
      status: 'FAILED',
      message: 'Subtotal amount is missing.',
      expected: 'Numeric subtotal',
      actual: null,
      field_ref: 'financial_summary.subtotal',
    });
  } else {
    pushCheck({
      id: 'req-subtotal',
      category: 'MANDATORY_FIELDS',
      title: 'Subtotal Presence',
      status: 'PASS',
      message: `Subtotal extracted (${subtotalVal}).`,
      actual: subtotalVal,
      field_ref: 'financial_summary.subtotal',
    });
  }

  if (grandTotalVal === null) {
    pushCheck({
      id: 'req-grand-total',
      category: 'MANDATORY_FIELDS',
      title: 'Grand Total Presence',
      status: 'FAILED',
      message: 'Grand total payable amount is missing.',
      expected: 'Numeric grand total',
      actual: null,
      field_ref: 'financial_summary.grand_total',
    });
  } else {
    pushCheck({
      id: 'req-grand-total',
      category: 'MANDATORY_FIELDS',
      title: 'Grand Total Presence',
      status: 'PASS',
      message: `Grand total extracted (${grandTotalVal}).`,
      actual: grandTotalVal,
      field_ref: 'financial_summary.grand_total',
    });
  }

  // --- B. Date Validation ---
  const invDateParsed = parseStrictDate(record.invoice.invoice_date.value);
  const dueDateParsed = parseStrictDate(record.invoice.due_date.value);

  if (!record.invoice.invoice_date.value) {
    pushCheck({
      id: 'date-invoice-missing',
      category: 'DATE_VALIDATION',
      title: 'Invoice Date Presence & Format',
      status: 'FAILED',
      message: 'Mandatory invoice date is missing.',
      expected: 'Valid date (YYYY-MM-DD)',
      actual: null,
      field_ref: 'invoice.invoice_date',
    });
  } else if (!invDateParsed.valid || !invDateParsed.date) {
    pushCheck({
      id: 'date-invoice-format',
      category: 'DATE_VALIDATION',
      title: 'Invoice Date Presence & Format',
      status: 'FAILED',
      message: `Invoice date "${record.invoice.invoice_date.value}" is not a valid calendar date.`,
      expected: 'Valid ISO/calendar date',
      actual: record.invoice.invoice_date.value,
      field_ref: 'invoice.invoice_date',
    });
  } else {
    const diffDays = (invDateParsed.date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays > 30) {
      pushCheck({
        id: 'date-invoice-future',
        category: 'DATE_VALIDATION',
        title: 'Invoice Date Temporal Check',
        status: 'WARNING',
        message: `Invoice date (${invDateParsed.iso}) is ${Math.round(diffDays)} days in the future.`,
        expected: '<= 30 days ahead of current date',
        actual: invDateParsed.iso,
        field_ref: 'invoice.invoice_date',
      });
    } else {
      pushCheck({
        id: 'date-invoice-valid',
        category: 'DATE_VALIDATION',
        title: 'Invoice Date Presence & Format',
        status: 'PASS',
        message: `Invoice date "${invDateParsed.iso}" is a valid calendar date.`,
        actual: invDateParsed.iso,
        field_ref: 'invoice.invoice_date',
      });
    }
  }

  if (record.invoice.due_date.value) {
    if (!dueDateParsed.valid || !dueDateParsed.date) {
      pushCheck({
        id: 'date-due-format',
        category: 'DATE_VALIDATION',
        title: 'Due Date Format',
        status: 'FAILED',
        message: `Due date "${record.invoice.due_date.value}" is not a valid calendar date.`,
        expected: 'Valid calendar date',
        actual: record.invoice.due_date.value,
        field_ref: 'invoice.due_date',
      });
    } else if (invDateParsed.valid && invDateParsed.date && dueDateParsed.date.getTime() < invDateParsed.date.getTime()) {
      pushCheck({
        id: 'date-due-order',
        category: 'DATE_VALIDATION',
        title: 'Due Date Chronology',
        status: 'FAILED',
        message: `Due date (${dueDateParsed.iso}) precedes invoice date (${invDateParsed.iso}).`,
        expected: `>= ${invDateParsed.iso}`,
        actual: dueDateParsed.iso,
        field_ref: 'invoice.due_date',
      });
    } else {
      pushCheck({
        id: 'date-due-order',
        category: 'DATE_VALIDATION',
        title: 'Due Date Chronology',
        status: 'PASS',
        message: `Due date (${dueDateParsed.iso}) is valid relative to invoice date.`,
        actual: dueDateParsed.iso,
        field_ref: 'invoice.due_date',
      });
    }
  }

  // --- C. Financial Arithmetic Validation ---
  const cgst = record.tax_details.cgst.value ?? 0;
  const sgst = record.tax_details.sgst.value ?? 0;
  const igst = record.tax_details.igst.value ?? 0;
  const taxAmountField = record.tax_details.tax_amount.value;
  const taxRateField = record.tax_details.tax_rate.value;
  const discount = record.financial_summary.discount.value ?? 0;
  const otherCharges = record.financial_summary.other_charges.value ?? 0;

  // Negative amount guard
  const negativeFields: string[] = [];
  if (subtotalVal !== null && subtotalVal < 0) negativeFields.push('subtotal');
  if (grandTotalVal !== null && grandTotalVal <= 0) negativeFields.push('grand_total');
  if (discount < 0) negativeFields.push('discount');
  if (otherCharges < 0) negativeFields.push('other_charges');
  if (cgst < 0 || sgst < 0 || igst < 0 || (taxAmountField !== null && taxAmountField < 0)) {
    negativeFields.push('tax');
  }
  record.line_items.forEach((item, idx) => {
    if ((item.quantity.value ?? 0) < 0 || (item.unit_price.value ?? 0) < 0) {
      negativeFields.push(`line_item_${idx + 1}`);
    }
  });

  if (negativeFields.length > 0) {
    pushCheck({
      id: 'fin-negative-values',
      category: 'FINANCIAL_ARITHMETIC',
      title: 'Non-Negative Financial Values',
      status: 'FAILED',
      message: `Negative or zero-payable values detected in: ${negativeFields.join(', ')}.`,
      expected: 'Positive financial amounts',
      actual: negativeFields.join(', '),
      field_ref: 'financial_summary.grand_total',
    });
  } else {
    pushCheck({
      id: 'fin-negative-values',
      category: 'FINANCIAL_ARITHMETIC',
      title: 'Non-Negative Financial Values',
      status: 'PASS',
      message: 'All line items, taxes, and totals have valid non-negative signs.',
    });
  }

  // Line-item math: quantity * unit_price vs line_total (or line_total - tax_amount)
  if (record.line_items.length > 0) {
    let lineErrors = 0;
    let computedPreTaxSubtotal = 0;
    let canSumSubtotal = true;

    record.line_items.forEach((item, idx) => {
      const qty = item.quantity.value;
      const price = item.unit_price.value;
      const lineTotal = item.line_total.value;
      const itemTax = item.tax_amount.value ?? 0;
      const itemRate = item.tax_rate.value;

      if (qty !== null && price !== null) {
        const expectedPreTax = round2(qty * price);
        computedPreTaxSubtotal += expectedPreTax;

        if (itemRate !== null && item.tax_amount.value !== null) {
          const expectedItemTax = round2((expectedPreTax * itemRate) / 100);
          if (!isNear(expectedItemTax, itemTax, 1.0)) {
            lineErrors++;
            pushCheck({
              id: `fin-line-tax-${idx + 1}`,
              category: 'FINANCIAL_ARITHMETIC',
              title: `Line ${idx + 1} Tax Calculation`,
              status: 'FAILED',
              message: `Line ${idx + 1} (${item.description.value ?? 'Item'}): ${itemRate}% of ${expectedPreTax} should be ${expectedItemTax}, found ${itemTax}.`,
              expected: expectedItemTax,
              actual: itemTax,
              field_ref: `line_items.${idx}.tax_amount`,
            });
          }
        }

        if (lineTotal !== null) {
          const matchesPreTax = isNear(expectedPreTax, lineTotal);
          const matchesPostTax = isNear(round2(expectedPreTax + itemTax), lineTotal);
          if (!matchesPreTax && !matchesPostTax) {
            lineErrors++;
            pushCheck({
              id: `fin-line-total-${idx + 1}`,
              category: 'FINANCIAL_ARITHMETIC',
              title: `Line ${idx + 1} Quantity × Unit Price`,
              status: 'FAILED',
              message: `Line ${idx + 1}: ${qty} × ${price} = ${expectedPreTax}, which does not match extracted line total ${lineTotal}.`,
              expected: expectedPreTax,
              actual: lineTotal,
              field_ref: `line_items.${idx}.line_total`,
            });
          }
        }
      } else {
        canSumSubtotal = false;
      }
    });

    if (lineErrors === 0) {
      pushCheck({
        id: 'fin-line-items-math',
        category: 'FINANCIAL_ARITHMETIC',
        title: 'Line-Item Arithmetic',
        status: 'PASS',
        message: `Verified quantity × unit price across ${record.line_items.length} line item(s).`,
      });
    }

    if (canSumSubtotal && subtotalVal !== null) {
      computedPreTaxSubtotal = round2(computedPreTaxSubtotal);
      if (!isNear(computedPreTaxSubtotal, subtotalVal, 1.0)) {
        pushCheck({
          id: 'fin-subtotal-reconciliation',
          category: 'FINANCIAL_ARITHMETIC',
          title: 'Subtotal vs Line-Items Sum',
          status: 'FAILED',
          message: `Sum of line items (${computedPreTaxSubtotal}) differs from extracted subtotal (${subtotalVal}) by ${round2(subtotalVal - computedPreTaxSubtotal)}.`,
          expected: computedPreTaxSubtotal,
          actual: subtotalVal,
          field_ref: 'financial_summary.subtotal',
        });
      } else {
        pushCheck({
          id: 'fin-subtotal-reconciliation',
          category: 'FINANCIAL_ARITHMETIC',
          title: 'Subtotal vs Line-Items Sum',
          status: 'PASS',
          message: `Extracted subtotal (${subtotalVal}) reconciles with line items (${computedPreTaxSubtotal}).`,
          expected: computedPreTaxSubtotal,
          actual: subtotalVal,
          field_ref: 'financial_summary.subtotal',
        });
      }
    }
  }

  // Tax reconciliation: CGST + SGST + IGST vs tax_amount
  const splitTaxSum = round2(cgst + sgst + igst);
  const effectiveTax = taxAmountField !== null ? taxAmountField : splitTaxSum;

  if (taxAmountField !== null && splitTaxSum > 0 && !isNear(splitTaxSum, taxAmountField, 1.0)) {
    pushCheck({
      id: 'fin-tax-split-sum',
      category: 'FINANCIAL_ARITHMETIC',
      title: 'Tax Component Sum',
      status: 'FAILED',
      message: `CGST (${cgst}) + SGST (${sgst}) + IGST (${igst}) = ${splitTaxSum} does not equal total tax amount (${taxAmountField}).`,
      expected: splitTaxSum,
      actual: taxAmountField,
      field_ref: 'tax_details.tax_amount',
    });
  } else if (effectiveTax > 0 && taxRateField !== null && subtotalVal !== null) {
    const taxableBase = Math.max(0, round2(subtotalVal - discount));
    const expectedTax = round2((taxableBase * taxRateField) / 100);
    if (!isNear(expectedTax, effectiveTax, Math.max(1.5, expectedTax * 0.01))) {
      pushCheck({
        id: 'fin-tax-rate-math',
        category: 'FINANCIAL_ARITHMETIC',
        title: 'Tax Amount vs Tax Rate',
        status: 'WARNING',
        message: `${taxRateField}% of taxable base (${taxableBase}) equals ${expectedTax}, while extracted tax is ${effectiveTax}.`,
        expected: expectedTax,
        actual: effectiveTax,
        field_ref: 'tax_details.tax_amount',
      });
    } else {
      pushCheck({
        id: 'fin-tax-rate-math',
        category: 'FINANCIAL_ARITHMETIC',
        title: 'Tax Amount vs Tax Rate',
        status: 'PASS',
        message: `Tax amount (${effectiveTax}) matches ${taxRateField}% on taxable base (${taxableBase}).`,
        expected: expectedTax,
        actual: effectiveTax,
        field_ref: 'tax_details.tax_amount',
      });
    }
  }

  // Grand Total equation: subtotal - discount + effectiveTax + otherCharges
  if (subtotalVal !== null && grandTotalVal !== null) {
    const expectedGrandTotal = round2(subtotalVal - discount + effectiveTax + otherCharges);
    if (!isNear(expectedGrandTotal, grandTotalVal, 1.0)) {
      const diff = round2(grandTotalVal - expectedGrandTotal);
      pushCheck({
        id: 'fin-grand-total-equation',
        category: 'FINANCIAL_ARITHMETIC',
        title: 'Grand Total Reconciliation',
        status: 'FAILED',
        message: `Expected grand total ${expectedGrandTotal} (subtotal ${subtotalVal} - discount ${discount} + tax ${effectiveTax} + charges ${otherCharges}), but document states ${grandTotalVal} (variance: ${diff > 0 ? '+' : ''}${diff}).`,
        expected: expectedGrandTotal,
        actual: grandTotalVal,
        field_ref: 'financial_summary.grand_total',
      });
    } else {
      pushCheck({
        id: 'fin-grand-total-equation',
        category: 'FINANCIAL_ARITHMETIC',
        title: 'Grand Total Reconciliation',
        status: 'PASS',
        message: `Grand total (${grandTotalVal}) reconciles cleanly with subtotal, discount, tax, and charges.`,
        expected: expectedGrandTotal,
        actual: grandTotalVal,
        field_ref: 'financial_summary.grand_total',
      });
    }
  }

  // --- D. Indian GST Validation ---
  const hasIndianGstTax = cgst > 0 || sgst > 0 || igst > 0 || Boolean(record.vendor.gstin.value) || Boolean(record.customer.gstin.value);
  const currency = (record.invoice.currency.value ?? 'INR').toUpperCase();

  if (hasIndianGstTax || currency === 'INR') {
    const vendorGstinVal = record.vendor.gstin.value;
    if (!vendorGstinVal) {
      if (effectiveTax > 0 || settings.strictGstValidation) {
        pushCheck({
          id: 'gst-vendor-missing',
          category: 'INDIAN_GST',
          title: 'Vendor GSTIN Presence',
          status: effectiveTax > 0 ? 'FAILED' : 'WARNING',
          message: effectiveTax > 0
            ? 'Invoice charges tax without displaying a Vendor GSTIN.'
            : 'Vendor GSTIN is absent on document.',
          expected: '15-character Vendor GSTIN',
          actual: null,
          field_ref: 'vendor.gstin',
        });
      }
    } else {
      const vRes = validateIndianGstin(vendorGstinVal);
      if (!vRes.formatValid || !vRes.stateCodeValid || !vRes.checksumValid) {
        pushCheck({
          id: 'gst-vendor-validity',
          category: 'INDIAN_GST',
          title: 'Vendor GSTIN Format & Checksum',
          status: 'FAILED',
          message: vRes.note,
          expected: vRes.expectedCheckDigit ? `Check digit "${vRes.expectedCheckDigit}"` : 'Valid 15-char GSTIN',
          actual: vRes.normalized,
          field_ref: 'vendor.gstin',
        });
      } else {
        pushCheck({
          id: 'gst-vendor-validity',
          category: 'INDIAN_GST',
          title: 'Vendor GSTIN Format & Checksum',
          status: 'PASS',
          message: vRes.note,
          actual: vRes.normalized,
          field_ref: 'vendor.gstin',
        });
      }
    }

    const customerGstinVal = record.customer.gstin.value;
    if (customerGstinVal) {
      const cRes = validateIndianGstin(customerGstinVal);
      if (!cRes.formatValid || !cRes.stateCodeValid || !cRes.checksumValid) {
        pushCheck({
          id: 'gst-customer-validity',
          category: 'INDIAN_GST',
          title: 'Customer GSTIN Format & Checksum',
          status: 'FAILED',
          message: cRes.note,
          expected: cRes.expectedCheckDigit ? `Check digit "${cRes.expectedCheckDigit}"` : 'Valid 15-char GSTIN',
          actual: cRes.normalized,
          field_ref: 'customer.gstin',
        });
      } else {
        pushCheck({
          id: 'gst-customer-validity',
          category: 'INDIAN_GST',
          title: 'Customer GSTIN Format & Checksum',
          status: 'PASS',
          message: cRes.note,
          actual: cRes.normalized,
          field_ref: 'customer.gstin',
        });
      }
    }

    // CGST + SGST vs IGST mutual exclusivity
    if ((cgst > 0 || sgst > 0) && igst > 0) {
      pushCheck({
        id: 'gst-mutual-exclusivity',
        category: 'INDIAN_GST',
        title: 'CGST/SGST vs IGST Exclusivity',
        status: 'FAILED',
        message: `Both intra-state (CGST ${cgst} / SGST ${sgst}) and inter-state (IGST ${igst}) taxes are applied on the same invoice.`,
        expected: 'Either CGST+SGST or IGST',
        actual: `CGST=${cgst}, SGST=${sgst}, IGST=${igst}`,
        field_ref: 'tax_details.igst',
      });
    } else if (cgst > 0 || sgst > 0) {
      if (!isNear(cgst, sgst, 0.5)) {
        pushCheck({
          id: 'gst-cgst-sgst-split',
          category: 'INDIAN_GST',
          title: 'CGST / SGST Equal Split',
          status: 'FAILED',
          message: `CGST (${cgst}) and SGST (${sgst}) must be equal under intra-state GST rules.`,
          expected: `${round2((cgst + sgst) / 2)} each`,
          actual: `CGST=${cgst}, SGST=${sgst}`,
          field_ref: 'tax_details.cgst',
        });
      } else {
        pushCheck({
          id: 'gst-cgst-sgst-split',
          category: 'INDIAN_GST',
          title: 'CGST / SGST Equal Split',
          status: 'PASS',
          message: `CGST (${cgst}) and SGST (${sgst}) are split evenly.`,
          field_ref: 'tax_details.cgst',
        });
      }
    }

    // State-code supply type consistency if both GSTINs exist and are valid
    if (vendorGstinVal && customerGstinVal) {
      const vState = vendorGstinVal.trim().slice(0, 2);
      const cState = customerGstinVal.trim().slice(0, 2);
      if (/^\d{2}$/.test(vState) && /^\d{2}$/.test(cState)) {
        if (vState === cState && igst > 0) {
          pushCheck({
            id: 'gst-supply-type',
            category: 'INDIAN_GST',
            title: 'Intra-State vs Inter-State Tax Match',
            status: 'WARNING',
            message: `Vendor and customer share state code ${vState}, which normally requires CGST+SGST rather than IGST.`,
            expected: 'CGST + SGST',
            actual: `IGST (${igst})`,
            field_ref: 'tax_details.igst',
          });
        } else if (vState !== cState && (cgst > 0 || sgst > 0)) {
          pushCheck({
            id: 'gst-supply-type',
            category: 'INDIAN_GST',
            title: 'Intra-State vs Inter-State Tax Match',
            status: 'WARNING',
            message: `Vendor state (${vState}) differs from customer state (${cState}); inter-state supply normally requires IGST rather than CGST+SGST.`,
            expected: 'IGST',
            actual: `CGST (${cgst}) + SGST (${sgst})`,
            field_ref: 'tax_details.cgst',
          });
        } else if (cgst > 0 || sgst > 0 || igst > 0) {
          pushCheck({
            id: 'gst-supply-type',
            category: 'INDIAN_GST',
            title: 'Intra-State vs Inter-State Tax Match',
            status: 'PASS',
            message: `Tax type matches ${vState === cState ? 'intra-state' : 'inter-state'} GSTIN state codes (${vState} -> ${cState}).`,
          });
        }
      }
    }

    // Standard GST rate slab check
    if (taxRateField !== null) {
      const standardSlabs = [0, 0.25, 3, 5, 12, 18, 28];
      const matchesSlab = standardSlabs.some((s) => isNear(s, taxRateField, 0.1));
      if (!matchesSlab) {
        pushCheck({
          id: 'gst-rate-slab',
          category: 'INDIAN_GST',
          title: 'GST Rate Slab Check',
          status: 'WARNING',
          message: `Tax rate ${taxRateField}% is outside standard Indian GST slabs (0%, 5%, 12%, 18%, 28%). Verify composite item rates.`,
          expected: '0 / 5 / 12 / 18 / 28%',
          actual: `${taxRateField}%`,
          field_ref: 'tax_details.tax_rate',
        });
      }
    }
  }

  // --- E. Duplicate Detection ---
  if (settings.duplicateCheckEnabled && existingInvoices.length > 0) {
    const normInv = normalizeText(invNum);
    const normVendor = normalizeText(vendorName);
    const normDate = invDateParsed.iso ?? normalizeText(record.invoice.invoice_date.value);

    const exactDuplicate = existingInvoices.find((other) => {
      if (other.id === record.id) return false;
      const otherInv = normalizeText(other.invoice.invoice_number.value);
      const otherVendor = normalizeText(other.vendor.name.value);
      return Boolean(normInv && normVendor && otherInv === normInv && otherVendor === normVendor);
    });

    const nearDuplicate = !exactDuplicate
      ? existingInvoices.find((other) => {
          if (other.id === record.id) return false;
          const otherVendor = normalizeText(other.vendor.name.value);
          const otherDate = parseStrictDate(other.invoice.invoice_date.value).iso ?? normalizeText(other.invoice.invoice_date.value);
          const otherTotal = other.financial_summary.grand_total.value;
          return Boolean(
            normVendor &&
            otherVendor === normVendor &&
            normDate &&
            otherDate === normDate &&
            grandTotalVal !== null &&
            otherTotal !== null &&
            isNear(grandTotalVal, otherTotal, 0.01)
          );
        })
      : undefined;

    if (exactDuplicate) {
      pushCheck({
        id: 'dup-exact-invoice',
        category: 'DUPLICATE_DETECTION',
        title: 'Duplicate Invoice Number Check',
        status: 'FAILED',
        message: `Duplicate detected: Invoice "${invNum}" from "${vendorName}" already exists in workspace history (Record ${exactDuplicate.id}).`,
        expected: 'Unique invoice number per vendor',
        actual: invNum,
        field_ref: 'invoice.invoice_number',
      });
    } else if (nearDuplicate) {
      pushCheck({
        id: 'dup-near-invoice',
        category: 'DUPLICATE_DETECTION',
        title: 'Potential Duplicate Billing Check',
        status: 'WARNING',
        message: `Another invoice from "${vendorName}" on ${normDate} with identical total (${grandTotalVal}) already exists (${nearDuplicate.invoice.invoice_number.value ?? nearDuplicate.id}).`,
        field_ref: 'financial_summary.grand_total',
      });
    } else {
      pushCheck({
        id: 'dup-unique',
        category: 'DUPLICATE_DETECTION',
        title: 'Duplicate Invoice Check',
        status: 'PASS',
        message: 'No matching invoice number or duplicate billing signature found in workspace.',
      });
    }
  }

  // --- F. Rule-Based Anomaly & Confidence Review Flags ---
  const highValueLimit = currency === 'INR' ? settings.highValueThresholdInr : settings.highValueThresholdUsd;
  if (grandTotalVal !== null && grandTotalVal > highValueLimit) {
    pushCheck({
      id: 'anom-high-value',
      category: 'ANOMALY_DETECTION',
      title: 'High-Value Threshold Review',
      status: 'WARNING',
      message: `Grand total (${currency} ${grandTotalVal.toLocaleString()}) exceeds automated review threshold (${currency} ${highValueLimit.toLocaleString()}).`,
      expected: `<= ${highValueLimit}`,
      actual: grandTotalVal,
      field_ref: 'financial_summary.grand_total',
    });
  }

  if (subtotalVal !== null && subtotalVal > 0 && discount > subtotalVal * 0.3) {
    pushCheck({
      id: 'anom-unusual-discount',
      category: 'ANOMALY_DETECTION',
      title: 'Unusual Discount Ratio',
      status: 'WARNING',
      message: `Discount (${discount}) exceeds 30% of subtotal (${round2((discount / subtotalVal) * 100)}%). Confirm commercial approval.`,
      expected: '<= 30% of subtotal',
      actual: `${round2((discount / subtotalVal) * 100)}%`,
      field_ref: 'financial_summary.discount',
    });
  }

  if (!record.vendor.address.value) {
    pushCheck({
      id: 'anom-missing-vendor-address',
      category: 'ANOMALY_DETECTION',
      title: 'Missing Vendor Address',
      status: 'WARNING',
      message: 'Vendor physical/registered address could not be located on the invoice.',
      field_ref: 'vendor.address',
    });
  }

  // Low confidence human review flags
  const lowConfFields: string[] = [];
  const checkFieldConfidence = (label: string, f: ExtractedField<unknown>) => {
    if (f.value !== null && f.confidence < settings.lowConfidenceThreshold && f.review_status !== 'CORRECTED') {
      lowConfFields.push(`${label} (${Math.round(f.confidence * 100)}%)`);
    }
  };
  checkFieldConfidence('Invoice Number', record.invoice.invoice_number);
  checkFieldConfidence('Invoice Date', record.invoice.invoice_date);
  checkFieldConfidence('Vendor Name', record.vendor.name);
  checkFieldConfidence('Vendor GSTIN', record.vendor.gstin);
  checkFieldConfidence('Subtotal', record.financial_summary.subtotal);
  checkFieldConfidence('Grand Total', record.financial_summary.grand_total);
  record.line_items.forEach((li, i) => {
    checkFieldConfidence(`Line ${i + 1} Unit Price`, li.unit_price);
    checkFieldConfidence(`Line ${i + 1} Total`, li.line_total);
  });

  if (lowConfFields.length > 0) {
    pushCheck({
      id: 'anom-low-confidence',
      category: 'ANOMALY_DETECTION',
      title: 'Low-Confidence Extraction Review',
      status: 'WARNING',
      message: `Manual review recommended for low-confidence fields: ${lowConfFields.join(', ')}.`,
    });
  }

  // AI-generated suspicions (clearly labeled as potential issues, never rule violations)
  if (options.aiSuspicions && options.aiSuspicions.length > 0) {
    options.aiSuspicions.forEach((susp, i) => {
      pushCheck({
        id: `ai-suspicion-${i + 1}`,
        category: 'ANOMALY_DETECTION',
        title: `AI Observation (Potential Issue): ${susp.title}`,
        status: susp.severity === 'FAILED' ? 'WARNING' : 'WARNING',
        message: susp.explanation,
        field_ref: susp.field_ref ?? undefined,
        is_ai_suspicion: true,
      });
    });
  }

  // Compute deterministic risk score (0-100) and overall status
  const avgConfidence = record.extraction_metadata.confidence ?? 0.85;
  const confPenalty = avgConfidence < 0.75 ? Math.round((0.75 - avgConfidence) * 40) : 0;
  const rawScore = failed.length * 26 + warnings.length * 9 + anomalies.length * 6 + confPenalty;
  const risk_score = Math.min(100, Math.max(0, rawScore));

  let status: 'PASS' | 'WARNING' | 'FAILED' = 'PASS';
  if (failed.length > 0) status = 'FAILED';
  else if (warnings.length > 0 || anomalies.length > 0) status = 'WARNING';

  return {
    status,
    risk_score,
    summary: {
      passed: passed.length,
      warnings: warnings.length + anomalies.length,
      failed: failed.length,
    },
    passed_checks: passed,
    warnings,
    failed_checks: failed,
    anomalies,
  };
}

export function computeOverallConfidence(record: Pick<InvoiceAuditRecord, 'invoice' | 'vendor' | 'financial_summary' | 'tax_details' | 'line_items'>): number {
  const scores: number[] = [];
  const collect = (f: ExtractedField<unknown>) => {
    if (f.value !== null) scores.push(f.confidence);
  };
  collect(record.invoice.invoice_number);
  collect(record.invoice.invoice_date);
  collect(record.vendor.name);
  collect(record.vendor.gstin);
  collect(record.financial_summary.subtotal);
  collect(record.financial_summary.grand_total);
  collect(record.tax_details.tax_amount);
  record.line_items.forEach((li) => {
    collect(li.description);
    collect(li.unit_price);
    collect(li.line_total);
  });
  if (scores.length === 0) return 0;
  return round2(scores.reduce((a, b) => a + b, 0) / scores.length);
}

/**
 * Produces the clean, machine-readable JSON conforming strictly to Section 9 of the specification.
 */
export function buildStructuredAuditJson(record: InvoiceAuditRecord) {
  return {
    invoice: {
      invoice_number: record.invoice.invoice_number.value,
      invoice_date: record.invoice.invoice_date.value,
      due_date: record.invoice.due_date.value,
      currency: record.invoice.currency.value,
      purchase_order_number: record.invoice.purchase_order_number.value,
    },
    vendor: {
      name: record.vendor.name.value,
      address: record.vendor.address.value,
      gstin: record.vendor.gstin.value,
    },
    customer: {
      name: record.customer.name.value,
      address: record.customer.address.value,
      gstin: record.customer.gstin.value,
    },
    line_items: record.line_items.map((item) => ({
      description: item.description.value,
      quantity: item.quantity.value,
      unit_price: item.unit_price.value,
      tax_rate: item.tax_rate.value,
      tax_amount: item.tax_amount.value,
      line_total: item.line_total.value,
      hsn_sac: item.hsn_sac?.value ?? null,
    })),
    financial_summary: {
      subtotal: record.financial_summary.subtotal.value,
      discount: record.financial_summary.discount.value,
      other_charges: record.financial_summary.other_charges.value,
      grand_total: record.financial_summary.grand_total.value,
    },
    tax_details: {
      tax_rate: record.tax_details.tax_rate.value,
      tax_amount: record.tax_details.tax_amount.value,
      cgst: record.tax_details.cgst.value,
      sgst: record.tax_details.sgst.value,
      igst: record.tax_details.igst.value,
    },
    extraction_metadata: {
      confidence: record.extraction_metadata.confidence,
      source_pages: record.extraction_metadata.source_pages,
      review_required: record.extraction_metadata.review_required,
    },
    validation_report: {
      status: record.validation_report.status,
      risk_score: record.validation_report.risk_score,
      passed_checks: record.validation_report.passed_checks,
      warnings: record.validation_report.warnings,
      failed_checks: record.validation_report.failed_checks,
      anomalies: record.validation_report.anomalies,
    },
  };
}
