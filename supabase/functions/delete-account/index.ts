// Supabase Edge Function: delete-account
// Secure server-side account deletion supporting two explicit modes:
//   1. { mode: 'self', confirmUsername: string }
//      - Caller deletes ONLY their own auth.users row & Storage files.
//      - Protected SUPER_ADMIN (santiz.wel@gmail.com / role='super_admin') is blocked.
//   2. { mode: 'admin', targetUserId: string, reason?: string }
//      - Caller MUST pass server-side public.is_super_admin(caller.id).
//      - Protected SUPER_ADMIN and self-deletion via admin mode are blocked.
//
// Security guarantees:
//   - SUPABASE_SERVICE_ROLE_KEY is read strictly from Deno server env (never in client!).
//   - Caller identity is always verified via JWT with Supabase Auth.
//   - Storage files owned by the target user are removed across avatars, post-media,
//     and message-media before auth.admin.deleteUser() cascades all DB records.
//   - An immutable anonymized audit record is written to public.admin_audit_logs.
//
// Deploy: supabase functions deploy delete-account

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const PROTECTED_SUPER_ADMIN_EMAIL = 'santiz.wel@gmail.com';
const STORAGE_REMOVE_BATCH = 100;

interface DeleteAccountPayload {
  mode?: 'self' | 'admin';
  targetUserId?: string;
  confirmUsername?: string;
  reason?: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function buildCorsHeaders(req: Request): Record<string, string> {
  const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN')?.trim();
  const reqOrigin = req.headers.get('Origin') ?? '';
  const origin =
    allowedOrigin && allowedOrigin !== '*'
      ? reqOrigin === allowedOrigin
        ? reqOrigin
        : allowedOrigin
      : reqOrigin || '*';

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function removeStoragePathsInBatches(
  adminClient: ReturnType<typeof createClient>,
  bucket: 'avatars' | 'post-media' | 'message-media',
  paths: string[]
): Promise<{ removed: number; errors: string[] }> {
  const cleanPaths = Array.from(new Set(paths.map((p) => p.trim()).filter(Boolean)));
  if (cleanPaths.length === 0) return { removed: 0, errors: [] };

  let removed = 0;
  const errors: string[] = [];

  for (let i = 0; i < cleanPaths.length; i += STORAGE_REMOVE_BATCH) {
    const chunk = cleanPaths.slice(i, i + STORAGE_REMOVE_BATCH);
    const { data, error } = await adminClient.storage.from(bucket).remove(chunk);
    if (error) {
      errors.push(`${bucket}: ${error.message}`);
    } else {
      removed += Array.isArray(data) ? data.length : chunk.length;
    }
  }

  return { removed, errors };
}

async function isProtectedTarget(
  adminClient: ReturnType<typeof createClient>,
  targetUserId: string
): Promise<{ protected: boolean; email: string; role: string }> {
  const [{ data: userData, error: userErr }, { data: roleRow }] = await Promise.all([
    adminClient.auth.admin.getUserById(targetUserId),
    adminClient.from('user_roles').select('role').eq('user_id', targetUserId).maybeSingle(),
  ]);

  if (userErr || !userData?.user) {
    throw new Error('USER_NOT_FOUND');
  }

  const email = (userData.user.email ?? '').trim().toLowerCase();
  const role = (roleRow?.role ?? 'user').toString();
  const isProtected =
    email === PROTECTED_SUPER_ADMIN_EMAIL || role === 'super_admin';

  return { protected: isProtected, email, role };
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return jsonResponse(
      { error: 'Server configuration is incomplete' },
      500,
      corsHeaders
    );
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing Authorization token' }, 401, corsHeaders);
  }

  // 1. Verify caller strictly via Supabase Auth JWT
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user: caller },
    error: callerErr,
  } = await userClient.auth.getUser();

  if (callerErr || !caller) {
    return jsonResponse({ error: 'Invalid or expired session' }, 401, corsHeaders);
  }

  // 2. Parse & validate payload
  let payload: DeleteAccountPayload;
  try {
    payload = (await req.json()) as DeleteAccountPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400, corsHeaders);
  }

  const mode = payload.mode;
  if (mode !== 'self' && mode !== 'admin') {
    return jsonResponse({ error: 'Invalid deletion mode' }, 400, corsHeaders);
  }

  // 3. Server-only admin client (NEVER exposed to browser)
  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let targetUserId: string;
  let auditAction: 'account_deleted_self' | 'account_deleted_by_admin';
  const cleanReason =
    typeof payload.reason === 'string'
      ? payload.reason.trim().slice(0, 300) || null
      : null;

  if (mode === 'self') {
    targetUserId = caller.id;
    auditAction = 'account_deleted_self';
  } else {
    if (!payload.targetUserId || !UUID_RE.test(payload.targetUserId)) {
      return jsonResponse({ error: 'Valid targetUserId is required' }, 400, corsHeaders);
    }

    // Check caller is confirmed SUPER_ADMIN strictly in DB
    const { data: callerRoleRow } = await adminClient
      .from('user_roles')
      .select('role, is_banned')
      .eq('user_id', caller.id)
      .maybeSingle();

    const callerEmail = (caller.email ?? '').trim().toLowerCase();
    const isCallerSuperAdmin =
      callerEmail === PROTECTED_SUPER_ADMIN_EMAIL &&
      Boolean(caller.email_confirmed_at) &&
      callerRoleRow?.role === 'super_admin' &&
      callerRoleRow?.is_banned === false;

    if (!isCallerSuperAdmin) {
      return jsonResponse({ error: 'Forbidden: SUPER_ADMIN required' }, 403, corsHeaders);
    }

    if (payload.targetUserId === caller.id) {
      return jsonResponse(
        { error: 'Cannot delete your own SUPER_ADMIN account' },
        403,
        corsHeaders
      );
    }

    targetUserId = payload.targetUserId;
    auditAction = 'account_deleted_by_admin';
  }

  // 4. Fetch target profile & enforce server-side SUPER_ADMIN protection
  let targetMeta: { protected: boolean; email: string; role: string };
  try {
    targetMeta = await isProtectedTarget(adminClient, targetUserId);
  } catch (err) {
    if (err instanceof Error && err.message === 'USER_NOT_FOUND') {
      return jsonResponse({ error: 'Target account not found' }, 404, corsHeaders);
    }
    return jsonResponse({ error: 'Failed to verify target account' }, 500, corsHeaders);
  }

  if (targetMeta.protected) {
    return jsonResponse(
      { error: 'Protected SUPER_ADMIN account cannot be deleted' },
      403,
      corsHeaders
    );
  }

  const { data: profileRow } = await adminClient
    .from('profiles')
    .select('username, avatar_path')
    .eq('id', targetUserId)
    .maybeSingle();

  const targetUsername = (profileRow?.username ?? '').toString();

  // Optional username confirmation check for self-delete
  if (mode === 'self' && targetUsername) {
    const provided = (payload.confirmUsername ?? '').trim().toLowerCase().replace(/^@+/, '');
    if (provided !== targetUsername.toLowerCase()) {
      return jsonResponse(
        { error: 'Confirmation username does not match' },
        400,
        corsHeaders
      );
    }
  }

  // 5. Collect and remove all user-owned Storage files across all 3 buckets
  const { data: storagePathsData, error: pathsErr } = await adminClient.rpc(
    'get_user_storage_paths',
    { target_user_id: targetUserId }
  );

  if (pathsErr) {
    return jsonResponse(
      { error: 'Failed to collect user storage files before deletion' },
      500,
      corsHeaders
    );
  }

  const parsedPaths = (storagePathsData ?? {}) as {
    avatars?: string[];
    postMedia?: string[];
    messageMedia?: string[];
  };

  const avatarRes = await removeStoragePathsInBatches(
    adminClient,
    'avatars',
    Array.isArray(parsedPaths.avatars) ? parsedPaths.avatars : []
  );
  const postMediaRes = await removeStoragePathsInBatches(
    adminClient,
    'post-media',
    Array.isArray(parsedPaths.postMedia) ? parsedPaths.postMedia : []
  );
  const messageMediaRes = await removeStoragePathsInBatches(
    adminClient,
    'message-media',
    Array.isArray(parsedPaths.messageMedia) ? parsedPaths.messageMedia : []
  );

  const storageErrors = [
    ...avatarRes.errors,
    ...postMediaRes.errors,
    ...messageMediaRes.errors,
  ];
  const totalStorageRemoved =
    avatarRes.removed + postMediaRes.removed + messageMediaRes.removed;

  // 6. Write anonymized immutable audit record before deleting actor/target
  const { error: auditErr } = await adminClient.rpc('record_account_deletion_audit', {
    p_actor_id: mode === 'admin' ? caller.id : null,
    p_target_user_id: targetUserId,
    p_action: auditAction,
    p_details: {
      mode,
      username: targetUsername || null,
      roleBeforeDelete: targetMeta.role,
      reason: cleanReason,
      storageFilesRemoved: totalStorageRemoved,
      storageErrors: storageErrors.length > 0 ? storageErrors : undefined,
      deletedAt: new Date().toISOString(),
    },
  });

  if (auditErr) {
    return jsonResponse(
      { error: 'Failed to record audit log before account deletion' },
      500,
      corsHeaders
    );
  }

  // 7. Delete auth.users row (cascades profiles, posts, replies, likes, follows,
  //    notifications, conversation_members, messages, drafts, polls, user_roles)
  const { error: deleteErr } = await adminClient.auth.admin.deleteUser(targetUserId);

  if (deleteErr) {
    return jsonResponse(
      { error: `Failed to delete authentication account: ${deleteErr.message}` },
      500,
      corsHeaders
    );
  }

  return jsonResponse(
    {
      ok: true,
      deletedUserId: targetUserId,
      mode,
      storageFilesRemoved: totalStorageRemoved,
      storageWarnings: storageErrors,
    },
    200,
    corsHeaders
  );
});
