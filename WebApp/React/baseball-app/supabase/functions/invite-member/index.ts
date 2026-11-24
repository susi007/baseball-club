import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  if (request.method !== 'POST') {
    return jsonResponse(405, { error: 'POSTリクエストのみ受け付けます。' })
  }

  const authorization = request.headers.get('Authorization')
  if (!authorization) {
    return jsonResponse(401, { error: 'ログインが必要です。' })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const inviteRedirectUrl = Deno.env.get('INVITE_REDIRECT_URL')
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !inviteRedirectUrl) {
    return jsonResponse(500, {
      error: '招待機能のサーバー設定が不足しています。',
    })
  }

  try {
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: userData, error: userError } = await callerClient.auth.getUser()
    if (userError || !userData.user) {
      return jsonResponse(401, { error: 'ログイン状態を確認できません。' })
    }

    const { data: isAdmin, error: permissionError } =
      await callerClient.rpc('is_club_admin')
    if (permissionError) {
      return jsonResponse(500, {
        error: `管理者権限を確認できませんでした。${permissionError.message}`,
      })
    }
    if (isAdmin !== true) {
      return jsonResponse(403, { error: '管理者のみ招待できます。' })
    }

    let parsedBody: unknown
    try {
      parsedBody = await request.json()
    } catch {
      return jsonResponse(400, { error: 'リクエスト形式が正しくありません。' })
    }
    if (
      typeof parsedBody !== 'object' ||
      parsedBody === null ||
      Array.isArray(parsedBody)
    ) {
      return jsonResponse(400, { error: 'リクエスト形式が正しくありません。' })
    }
    const body = parsedBody as { email?: unknown; role?: unknown }

    const email =
      typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      (body.role !== 'member' && body.role !== 'admin')
    ) {
      return jsonResponse(400, {
        error: 'メールアドレスまたは権限の指定が正しくありません。',
      })
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: invitation, error: inviteError } =
      await adminClient.auth.admin.inviteUserByEmail(email, {
        redirectTo: inviteRedirectUrl,
      })
    if (inviteError) {
      return jsonResponse(400, { error: inviteError.message })
    }
    if (!invitation.user) {
      return jsonResponse(500, {
        error: '招待メールは送信されましたが、ユーザー情報を取得できませんでした。',
      })
    }

    if (body.role === 'admin') {
      const { error: roleError } = await adminClient
        .from('club_admins')
        .upsert({ email }, { onConflict: 'email', ignoreDuplicates: true })
      if (roleError) {
        return jsonResponse(500, {
          error: `招待メールは送信されましたが、管理者権限を設定できませんでした。${roleError.message}`,
        })
      }
    }

    return jsonResponse(200, {
      invitedEmail: email,
      role: body.role,
    })
  } catch (error) {
    return jsonResponse(500, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
})
