'use server';

import { revalidatePath } from 'next/cache';
import { getRequestMetadata } from '@/lib/request-meta';
import { isAuthError, requireRole } from '@/modules/auth/guards';
import {
  recordFieldMaintenance,
  type FieldAndRefereeOverview,
  type FieldMaintenanceLogItem,
} from './operations-service';

export interface OperationsActionState<T = unknown> {
  ok: boolean;
  error?: string;
  message?: string;
  data?: T;
}

function revalidateOperationsPaths() {
  revalidatePath('/admin');
  revalidatePath('/admin/pemeliharaan');
  revalidatePath('/admin/wasit');
  revalidatePath('/admin/laporan');
  revalidatePath('/admin/checkin');
  revalidatePath('/admin/booking');
}

export async function recordFieldMaintenanceAction(input: { notes?: string }): Promise<
  OperationsActionState<{
    log: FieldMaintenanceLogItem;
    overview: FieldAndRefereeOverview;
  }>
> {
  try {
    const actor = await requireRole(['admin', 'owner']);
    const meta = await getRequestMetadata();
    const res = await recordFieldMaintenance(actor, input, meta);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    revalidateOperationsPaths();
    return {
      ok: true,
      data: res.data,
      message: `Pemeliharaan lapangan berhasil dicatat (${res.data.log.hoursAtMaintenance} jam terpakai direset ke 0 jam siklus baru).`,
    };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}
