import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders as baseCorsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import {
  ATTEMPT_WINDOW_MINUTES,
  MIN_PASSWORD_LENGTH,
  birthDateMatches,
  isManagementAccount,
  isThrottled,
  isValidPin,
  maskEmail,
} from './rules.ts';

// O app envia cabeçalhos x-supabase-client-* que a lista padrão não cobre.
const corsHeaders = {
  ...baseCorsHeaders,
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version, x-supabase-api-version',
};

const BodySchema = z.object({
  action: z.enum(['verify', 'reset']),
  cpf_hash: z.string().regex(/^[a-f0-9]{64}$/),
  data_nascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  new_pin: z.string().optional(),
  new_password: z.string().max(72).optional(),
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

async function hashPin(pin: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(salt).map((b) => b.toString(16).padStart(2, '0')).join('');
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(saltHex + pin));
  const hashHex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${saltHex}:${hashHex}`;
}

const MISMATCH = 'CPF ou data de nascimento não conferem.';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const parsed = BodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'Dados inválidos.' }, 400);
    const { action, cpf_hash, data_nascimento, new_pin, new_password } = parsed.data;

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null;

    // Limite de tentativas erradas por CPF (não bloqueia a batida de ponto).
    const since = new Date(Date.now() - ATTEMPT_WINDOW_MINUTES * 60 * 1000).toISOString();
    const { count: failures } = await supabase
      .from('login_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('cpf_hash', cpf_hash)
      .eq('success', false)
      .gte('attempted_at', since);
    if (isThrottled(failures ?? 0)) {
      return json({ error: `Muitas tentativas. Aguarde ${ATTEMPT_WINDOW_MINUTES} minutos e tente de novo.` }, 429);
    }

    const registerFailure = () =>
      supabase.from('login_attempts').insert({ cpf_hash, success: false, ip_address: ip });

    const { data: employee } = await supabase
      .from('employees')
      .select('id, nome, email, company_id, auth_user_id, data_nascimento')
      .eq('cpf_hash', cpf_hash)
      .eq('ativo', true)
      .maybeSingle();

    if (!employee) {
      await registerFailure();
      return json({ error: MISMATCH }, 401);
    }

    if (!employee.data_nascimento) {
      return json({
        error: 'Sua data de nascimento ainda não está no cadastro. Peça ao RH para preencher e tente de novo.',
      }, 409);
    }

    if (!birthDateMatches(employee.data_nascimento, data_nascimento)) {
      await registerFailure();
      return json({ error: MISMATCH }, 401);
    }

    // Conta do portal ligada ao colaborador e seus perfis.
    let authUserId: string | null = employee.auth_user_id;
    let loginEmail: string | null = null;
    if (authUserId) {
      const { data } = await supabase.auth.admin.getUserById(authUserId);
      loginEmail = data?.user?.email ?? null;
    }

    const userIds = new Set<string>();
    if (authUserId) userIds.add(authUserId);
    if (employee.email) {
      // O atalho de gestor no ponto liga a conta pelo e-mail do cadastro.
      const { data: list } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
      const target = employee.email.trim().toLowerCase();
      list?.users?.forEach((u: { id: string; email?: string }) => {
        if (u.email?.toLowerCase() === target) userIds.add(u.id);
      });
    }
    if (userIds.size > 0) {
      const { data: roles } = await supabase
        .from('user_roles')
        .select('role')
        .in('user_id', Array.from(userIds));
      if (isManagementAccount((roles ?? []).map((r: { role: string }) => r.role))) {
        return json({
          error: 'Contas de gestão não podem ser recuperadas por aqui. Use o link enviado por e-mail.',
        }, 403);
      }
    }

    const hasPortal = !!authUserId;

    if (action === 'verify') {
      return json({
        success: true,
        nome: employee.nome.trim().split(/\s+/)[0],
        has_portal: hasPortal,
        email_masked: loginEmail ? maskEmail(loginEmail) : null,
      });
    }

    // action === 'reset'
    const wantsPin = typeof new_pin === 'string' && new_pin.length > 0;
    const wantsPassword = typeof new_password === 'string' && new_password.length > 0;
    if (!wantsPin && !wantsPassword) return json({ error: 'Informe um novo PIN ou uma nova senha.' }, 400);
    if (wantsPin && !isValidPin(new_pin!)) return json({ error: 'O PIN deve ter 6 números.' }, 400);
    if (wantsPassword && new_password!.length < MIN_PASSWORD_LENGTH) {
      return json({ error: `A senha deve ter no mínimo ${MIN_PASSWORD_LENGTH} caracteres.` }, 400);
    }
    if (wantsPassword && !hasPortal) {
      return json({ error: 'Você ainda não tem conta no portal. Use "Primeiro Acesso" com o novo PIN.' }, 400);
    }

    const changed: string[] = [];

    // Senha primeiro: se ela for recusada, nada é alterado.
    if (wantsPassword) {
      const { error } = await supabase.auth.admin.updateUserById(authUserId!, { password: new_password! });
      if (error) {
        console.error('recover-access password error:', error.message);
        return json({ error: 'Essa senha é fraca ou muito comum. Escolha outra.' }, 400);
      }
      changed.push('senha_portal');
    }

    if (wantsPin) {
      const { error } = await supabase
        .from('employees')
        .update({ pin_hash: await hashPin(new_pin!), failed_attempts: 0, locked_until: null })
        .eq('id', employee.id);
      if (error) throw error;
      changed.push('pin');
    }

    await supabase.from('login_attempts').insert({ cpf_hash, success: true, ip_address: ip });
    await supabase.from('audit_logs').insert({
      company_id: employee.company_id,
      actor_name: employee.nome,
      actor_role: 'colaborador',
      action: 'recuperacao_acesso',
      entity_type: 'employee',
      entity_id: employee.id,
      employee_id: employee.id,
      result: 'success',
      ip_address: ip,
      details: { metodo: 'cpf_data_nascimento', alterado: changed },
    });

    return json({ success: true, changed, email_masked: loginEmail ? maskEmail(loginEmail) : null });
  } catch (error) {
    console.error('recover-access error:', error instanceof Error ? error.message : error);
    return json({ error: 'Erro interno.' }, 500);
  }
});
