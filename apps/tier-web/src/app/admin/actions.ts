'use server';

import { AdminAccessError, getAdminAccess } from '@/utils/admin';
import { createAdminClient, createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  type AppStoreApp,
  fetchAppStoreApps,
  fetchAppStoreAppsById,
  parseAppStoreAddRequest,
  parseAppStoreKeyword,
} from './app-store-search';

type AdminDenied = { status: 'denied'; message: string };

/** Explains a refusal in place; redirecting would throw away what the admin has typed on the page. */
function denialMessage(status: 'signed-out' | 'forbidden'): string {
  return status === 'signed-out'
    ? '로그인이 만료되었습니다. 새 탭에서 다시 로그인한 뒤 이 화면에서 다시 시도해 주세요.'
    : '관리자만 할 수 있습니다. 관리자 계정으로 로그인했는지 확인해 주세요.';
}

export interface TierAssignment {
  tier: number;
  assigned_at: string | null;
}

/** Raised by `assign_app_tier` when the tier is no longer the one the admin was changing. */
const STALE_TIER_ERROR = 'Stale tier';

async function readTierAssignment(
  supabase: Awaited<ReturnType<typeof createAdminClient>>,
  appId: string
): Promise<TierAssignment | null> {
  const { data, error } = await supabase
    .from('tiers')
    .select('tier, assigned_at')
    .eq('app_id', appId)
    .maybeSingle<TierAssignment>();
  return error ? null : data;
}

export async function updateTier(
  appId: string,
  tier: number,
  previous: TierAssignment | null,
  reason: string
): Promise<{ status: 'saved' } | { status: 'stale'; current: TierAssignment } | AdminDenied> {
  if (!Number.isInteger(tier) || tier < 0 || tier > 3) {
    throw new Error('티어는 0부터 3까지의 정수여야 합니다.');
  }
  const access = await getAdminAccess();
  if (access.status !== 'admin') return { status: 'denied', message: denialMessage(access.status) };
  const trimmed = reason.trim();
  if (previous && previous.tier !== tier && (!trimmed || trimmed.length > 160)) {
    throw new Error('공개할 변경 이유를 160자 이내로 입력해 주세요.');
  }
  const supabase = await createAdminClient();
  const { error } = await supabase.rpc('assign_app_tier', {
    p_app: appId,
    p_admin: access.admin.id,
    p_tier: tier,
    p_previous: previous?.tier ?? null,
    p_assigned_at: previous?.assigned_at ?? null,
    p_reason: trimmed,
  });
  if (error) {
    // The list is not revalidated here: in a filtered view the row would leave together with the written reason.
    const current = error.message === STALE_TIER_ERROR ? await readTierAssignment(supabase, appId) : null;
    if (current) return { status: 'stale', current };
    throw new Error('티어를 저장하지 못했습니다.');
  }

  revalidatePath('/sitemap.xml');
  revalidatePath('/admin');
  revalidatePath('/admin/tiers');
  revalidatePath('/changes');
  revalidatePath('/');
  revalidatePath('/apps');
  revalidatePath('/apps/[id]', 'page');
  return { status: 'saved' };
}

export type AppStoreCandidate = AppStoreApp & { registered: boolean };

export type AppStorePreviewState =
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | { status: 'results'; keyword: string; apps: AppStoreCandidate[] };

async function getAdminDenial(): Promise<string | null> {
  const { status } = await getAdminAccess();
  return status === 'admin' ? null : denialMessage(status);
}

const APP_STORE_SEARCH_FAILED = '앱 스토어 검색에 실패했습니다. 잠시 후 다시 시도해 주세요.';

export async function previewAppStoreApps(
  _previousState: AppStorePreviewState,
  formData: FormData
): Promise<AppStorePreviewState> {
  try {
    const denial = await getAdminDenial();
    if (denial) return { status: 'error', message: denial };
  } catch (error) {
    if (!(error instanceof AdminAccessError)) throw error;
    return { status: 'error', message: error.message };
  }

  const keyword = parseAppStoreKeyword(formData.get('keyword'));
  if (!keyword) {
    return { status: 'error', message: '검색어를 1자 이상 100자 이하로 입력해 주세요.' };
  }

  let apps: AppStoreApp[] | null;
  try {
    apps = await fetchAppStoreApps(keyword);
  } catch {
    return { status: 'error', message: APP_STORE_SEARCH_FAILED };
  }

  if (!apps) {
    return { status: 'error', message: APP_STORE_SEARCH_FAILED };
  }

  if (apps.length === 0) {
    return { status: 'error', message: '검색 결과가 없습니다. 다른 검색어로 찾아 주세요.' };
  }

  try {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from('apps')
      .select('app_store_id')
      .in(
        'app_store_id',
        apps.map(app => app.app_store_id)
      );
    if (error) throw error;

    const registeredIds = new Set((data ?? []).map(row => row.app_store_id as string));
    return {
      status: 'results',
      keyword,
      apps: apps.map(app => ({ ...app, registered: registeredIds.has(app.app_store_id) })),
    };
  } catch {
    return { status: 'error', message: '이미 등록된 앱인지 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
}

export type AddAppStoreAppsResult =
  | { status: 'success'; added: number; skipped: number }
  | { status: 'missing'; ids: string[] }
  | { status: 'error'; message: string };

export async function addAppStoreApps(request: unknown): Promise<AddAppStoreAppsResult> {
  try {
    const denial = await getAdminDenial();
    if (denial) return { status: 'error', message: denial };
  } catch (error) {
    if (!(error instanceof AdminAccessError)) throw error;
    return { status: 'error', message: error.message };
  }

  const selection = parseAppStoreAddRequest(request);
  if (!selection) {
    return { status: 'error', message: '추가할 앱을 다시 선택해 주세요.' };
  }

  let found: AppStoreApp[] | null;
  try {
    found = await fetchAppStoreAppsById(selection.ids);
  } catch {
    found = null;
  }
  if (!found) {
    return {
      status: 'error',
      message: '앱 스토어에서 앱 정보를 다시 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',
    };
  }
  const foundById = new Map(found.map(app => [app.app_store_id, app]));
  const missingIds = selection.ids.filter(id => !foundById.has(id));
  if (missingIds.length > 0) return { status: 'missing', ids: missingIds };
  const apps = selection.ids.flatMap(id => foundById.get(id) ?? []);

  try {
    const supabase = await createAdminClient();
    const { data, error } = await supabase
      .from('apps')
      .upsert(apps, {
        onConflict: 'app_store_id',
        ignoreDuplicates: true,
      })
      .select('id');

    if (error) {
      return { status: 'error', message: '앱을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
    }

    const added = data?.length ?? 0;
    if (added > 0) {
      revalidatePath('/sitemap.xml');
      revalidatePath('/admin');
      revalidatePath('/apps');
      revalidatePath('/');
    }

    return { status: 'success', added, skipped: apps.length - added };
  } catch {
    return { status: 'error', message: '앱을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
}

export interface AppMemo {
  content: string;
  updated_at: string | null;
}

export type UpdateAppMemoResult =
  | { status: 'saved'; memo: AppMemo | null }
  | { status: 'conflict'; current: AppMemo | null }
  | AdminDenied;

const MEMO_COLUMNS = 'content, updated_at';
const UNIQUE_VIOLATION = '23505';

/**
 * Writes only over the memo the admin started from, or only when there was none. Returns the rows it touched, so an
 * empty list means another memo was in the way.
 */
async function writeMemo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  appId: string,
  content: string,
  previous: AppMemo | null
): Promise<AppMemo[]> {
  const memos = supabase.from('memos');
  const values = { content, updated_at: new Date().toISOString() };

  if (!previous) {
    if (!content) return [];
    const { data, error } = await memos.insert({ app_id: appId, ...values }).select(MEMO_COLUMNS);
    if (error?.code === UNIQUE_VIOLATION) return [];
    if (error) throw new Error(error.message);
    return data;
  }

  const { data, error } = await (content ? memos.update(values) : memos.delete())
    .eq('app_id', appId)
    .filter('updated_at', previous.updated_at === null ? 'is' : 'eq', previous.updated_at)
    .select(MEMO_COLUMNS);
  if (error) throw new Error(error.message);
  return data;
}

export async function updateAppMemo(
  appId: string,
  content: string,
  previous: AppMemo | null
): Promise<UpdateAppMemoResult> {
  const denial = await getAdminDenial();
  if (denial) return { status: 'denied', message: denial };
  const supabase = await createClient();
  const trimmedContent = content.trim();

  const [written] = await writeMemo(supabase, appId, trimmedContent, previous);
  let memo = trimmedContent ? written : null;

  if (!written) {
    const { data: current, error } = await supabase
      .from('memos')
      .select(MEMO_COLUMNS)
      .eq('app_id', appId)
      .maybeSingle<AppMemo>();
    if (error) throw new Error(error.message);
    if ((current?.content ?? '') !== trimmedContent) {
      // The expected memo is still there, so the write was refused for another reason than an edit by someone else.
      if (previous && current?.updated_at === previous.updated_at) throw new Error('메모를 저장하지 못했습니다.');
      return { status: 'conflict', current };
    }
    memo = current;
  }

  revalidatePath('/apps/[id]', 'page');
  revalidatePath('/admin');
  revalidatePath('/admin/tiers');
  return { status: 'saved', memo };
}

const deletionSnapshot = z.object({
  tier: z.int().min(0).max(3).nullable(),
  assignedAt: z.string().nullable(),
  memo: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type DeletionSnapshot = z.infer<typeof deletionSnapshot>;

const deletionResult = z.discriminatedUnion('status', [
  z.object({ status: z.literal('deleted') }),
  z.object({ status: z.literal('missing') }),
  z.object({ status: z.literal('conflict'), current: deletionSnapshot }),
]);

export async function deleteApp(
  appId: string,
  expected: DeletionSnapshot
): Promise<z.infer<typeof deletionResult> | AdminDenied> {
  const access = await getAdminAccess();
  if (access.status !== 'admin') return { status: 'denied', message: denialMessage(access.status) };
  const supabase = await createAdminClient();
  const { data, error } = await supabase.rpc('delete_confirmed_app', {
    p_app: appId,
    p_admin: access.admin.id,
    p_expected: deletionSnapshot.parse(expected),
  });
  const result = deletionResult.safeParse(data);
  if (error || !result.success) throw new Error('앱 삭제 결과를 확인하지 못했습니다.');
  if (result.data.status !== 'deleted') return result.data;

  revalidatePath('/changes');
  revalidatePath('/sitemap.xml');
  revalidatePath('/admin');
  revalidatePath('/admin/tiers');
  revalidatePath('/');
  revalidatePath('/apps');
  revalidatePath('/apps/[id]', 'page');
  return { status: 'deleted' };
}
