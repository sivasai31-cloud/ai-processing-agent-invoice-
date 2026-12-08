import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type { InvoiceAuditRecord, WorkspaceSettings } from '../shared/types';
import { DEFAULT_WORKSPACE_SETTINGS } from '../shared/types';

const LIVE_STORAGE_KEY = 'veriflow_live_invoices_v1';
const SETTINGS_STORAGE_KEY = 'veriflow_settings_v1';

export function loadLocalLiveInvoices(): InvoiceAuditRecord[] {
  try {
    const raw = localStorage.getItem(LIVE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalLiveInvoices(records: InvoiceAuditRecord[]) {
  try {
    // Strip large inline preview data URLs before persisting in localStorage to stay under 5MB quota
    const compact = records.slice(0, 50).map((r) => ({
      ...r,
      file_meta: {
        ...r.file_meta,
        preview_data_url:
          r.file_meta.preview_data_url && r.file_meta.preview_data_url.length < 180_000
            ? r.file_meta.preview_data_url
            : undefined,
      },
    }));
    localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

export function loadWorkspaceSettings(): WorkspaceSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_WORKSPACE_SETTINGS;
    return { ...DEFAULT_WORKSPACE_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_WORKSPACE_SETTINGS;
  }
}

export function saveWorkspaceSettings(settings: WorkspaceSettings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export async function ensureUserProfile(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email: user.email ?? '',
        displayName: user.displayName ?? null,
        photoURL: user.photoURL ?? null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function fetchUserInvoices(uid: string): Promise<InvoiceAuditRecord[]> {
  const path = `users/${uid}/invoices`;
  try {
    const q = query(
      collection(db, 'users', uid, 'invoices'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    const items: InvoiceAuditRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      items.push({
        ...(data as InvoiceAuditRecord),
        id: docSnap.id,
      });
    });
    return items.sort((a, b) =>
      (b.file_meta?.uploaded_at ?? '').localeCompare(a.file_meta?.uploaded_at ?? '')
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function sanitizeForFirestore(record: InvoiceAuditRecord, uid: string) {
  const { preview_data_url: _omit, ...cleanFileMeta } = record.file_meta;
  return {
    id: record.id,
    ownerId: uid,
    workspace_mode: 'live' as const,
    file_meta: cleanFileMeta,
    invoice: record.invoice,
    vendor: record.vendor,
    customer: record.customer,
    line_items: record.line_items.slice(0, 100),
    financial_summary: record.financial_summary,
    tax_details: record.tax_details,
    extraction_metadata: record.extraction_metadata,
    validation_report: {
      ...record.validation_report,
      passed_checks: record.validation_report.passed_checks.slice(0, 50),
      warnings: record.validation_report.warnings.slice(0, 50),
      failed_checks: record.validation_report.failed_checks.slice(0, 50),
      anomalies: record.validation_report.anomalies.slice(0, 50),
    },
    ai_insights: record.ai_insights,
  };
}

export async function saveInvoiceToFirestore(record: InvoiceAuditRecord): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await ensureUserProfile(user);
  const docPath = `users/${user.uid}/invoices/${record.id}`;
  const ref = doc(db, 'users', user.uid, 'invoices', record.id);
  const payload = sanitizeForFirestore(record, user.uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        invoice: payload.invoice,
        vendor: payload.vendor,
        customer: payload.customer,
        line_items: payload.line_items,
        financial_summary: payload.financial_summary,
        tax_details: payload.tax_details,
        extraction_metadata: payload.extraction_metadata,
        validation_report: payload.validation_report,
        ai_insights: payload.ai_insights,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function deleteInvoiceFromFirestore(invoiceId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const docPath = `users/${user.uid}/invoices/${invoiceId}`;
  try {
    await deleteDoc(doc(db, 'users', user.uid, 'invoices', invoiceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
