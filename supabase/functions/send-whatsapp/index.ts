import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

function applyTemplate(template: string, vars: Record<string, string>): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    if (key.startsWith('_')) continue;
    result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), value);
  }
  return result;
}

async function sendMessage(baseUrl: string, clientToken: string | null, phone: string, message: string) {
  let cleanPhone = phone.replace(/\D/g, '');
  if (cleanPhone.startsWith('0')) cleanPhone = '55' + cleanPhone.substring(1);
  if (!cleanPhone.startsWith('55')) cleanPhone = '55' + cleanPhone;

  const resp = await fetch(`${baseUrl}/send-text`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(clientToken ? { 'Client-Token': clientToken } : {}),
    },
    body: JSON.stringify({ phone: cleanPhone, message }),
  });

  const data = await resp.json();
  if (!resp.ok) throw new Error(`Z-API error [${resp.status}]: ${JSON.stringify(data)}`);
  return data;
}

const TEMPLATE_KEYS: Record<string, string> = {
  notify_document: 'new_document',
  notify_correction_approved: 'correction_approved',
  notify_correction_rejected: 'correction_rejected',
  notify_closing: 'monthly_closing',
  notify_certificate: 'certificate_received',
};

// Templates are always resolved server-side; callers cannot inject message bodies.
async function resolveTemplate(
  // deno-lint-ignore no-explicit-any
  supabaseAdmin: any,
  companyId: string,
  action: string,
  fallback: string,
): Promise<string> {
  const key = TEMPLATE_KEYS[action];
  if (!key) return fallback;
  const { data } = await supabaseAdmin
    .from('notification_settings')
    .select('message_template')
    .eq('company_id', companyId)
    .eq('notification_type', key)
    .maybeSingle();
  return data?.message_template || fallback;
}

// deno-lint-ignore no-explicit-any
async function loadCompanyEmployee(supabaseAdmin: any, companyId: string, employeeId: string) {
  const { data } = await supabaseAdmin
    .from('employees')
    .select('nome, telefone')
    .eq('id', employeeId)
    .eq('company_id', companyId)
    .maybeSingle();
  return data;
}

function isValidPhone(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const digits = value.replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabaseAdmin = createClient(supabaseUrl, serviceKey);

    const body = await req.json();
    const { company_id, action, phone, message, employee_id } = body;

    if (!company_id) throw new Error('company_id é obrigatório');

    // Require authenticated admin/RH caller scoped to this company
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      return new Response(JSON.stringify({ success: false, error: 'Não autorizado' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: userData, error: userErr } = await supabaseAdmin.auth.getUser(token);
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ success: false, error: 'Não autorizado' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const callerId = userData.user.id;
    const { data: isAdminOrRh } = await supabaseAdmin.rpc('is_admin_or_rh', { _user_id: callerId });
    if (!isAdminOrRh) {
      return new Response(JSON.stringify({ success: false, error: 'Sem permissão' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const { data: companyIds } = await supabaseAdmin.rpc('get_user_company_ids', { _user_id: callerId });
    const allowedCompanyIds = new Set((companyIds || []).map((r: any) => (typeof r === 'string' ? r : r.get_user_company_ids || r)));
    if (!allowedCompanyIds.has(company_id)) {
      return new Response(JSON.stringify({ success: false, error: 'Empresa fora do seu escopo' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }


    // Get Z-API credentials for this company
    const { data: integration, error: intError } = await supabaseAdmin
      .from('company_integrations')
      .select('*')
      .eq('company_id', company_id)
      .eq('integration_type', 'zapi')
      .eq('is_active', true)
      .single();

    if (intError || !integration) throw new Error('Integração Z-API não configurada para esta empresa');
    if (!integration.instance_id || !integration.instance_token) throw new Error('Credenciais Z-API incompletas');

    const baseUrl = `https://api.z-api.io/instances/${integration.instance_id}/token/${integration.instance_token}`;

    // Test connection
    if (action === 'test') {
      const resp = await fetch(`${baseUrl}/status`, {
        method: 'GET',
        headers: integration.client_token ? { 'Client-Token': integration.client_token } : {},
      });
      const data = await resp.json();
      const connected = data?.connected || data?.status === 'connected' || resp.ok;
      return new Response(JSON.stringify({ success: connected, data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Send raw message
    if (action === 'send') {
      if (!isValidPhone(phone)) throw new Error('Telefone inválido');
      if (typeof message !== 'string' || message.trim().length === 0 || message.length > 4096) {
        throw new Error('Mensagem inválida');
      }
      const data = await sendMessage(baseUrl, integration.client_token, phone, message);
      return new Response(JSON.stringify({ success: true, data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Notify employee about new document
    if (action === 'notify_document') {
      if (!employee_id) throw new Error('employee_id é obrigatório');

      const emp = await loadCompanyEmployee(supabaseAdmin, company_id, employee_id);
      if (!emp) throw new Error('Colaborador não encontrado nesta empresa');
      if (!emp.telefone) {
        return new Response(JSON.stringify({ success: false, error: 'Colaborador sem telefone cadastrado' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const docTitle = body.document_title || 'Novo documento';
      const defaultMsg = `📄 Olá {nome}! Você tem um novo documento disponível: *{documento}*. Acesse o Portal do Colaborador para visualizar e assinar.`;
      const template = await resolveTemplate(supabaseAdmin, company_id, action, defaultMsg);
      const msg = applyTemplate(template, { nome: emp.nome, documento: docTitle });

      const data = await sendMessage(baseUrl, integration.client_token, emp.telefone, msg);
      return new Response(JSON.stringify({ success: true, data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Notify correction approved/rejected
    if (action === 'notify_correction_approved' || action === 'notify_correction_rejected') {
      if (!employee_id) throw new Error('employee_id é obrigatório');

      const emp = await loadCompanyEmployee(supabaseAdmin, company_id, employee_id);
      if (!emp) throw new Error('Colaborador não encontrado nesta empresa');
      if (!emp.telefone) {
        return new Response(JSON.stringify({ success: false, error: 'Colaborador sem telefone cadastrado' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const workDate = body.work_date || '';
      const motivo = body.review_notes || 'Sem motivo informado';
      
      const defaultApproved = `✅ Olá {nome}! Sua solicitação de correção de ponto do dia {data} foi *aprovada*.`;
      const defaultRejected = `❌ Olá {nome}! Sua solicitação de correção de ponto do dia {data} foi *rejeitada*. Motivo: {motivo}`;
      
      const defaultMsg = action === 'notify_correction_approved' ? defaultApproved : defaultRejected;
      const template = await resolveTemplate(supabaseAdmin, company_id, action, defaultMsg);
      const msg = applyTemplate(template, { nome: emp.nome, data: workDate, motivo });

      const data = await sendMessage(baseUrl, integration.client_token, emp.telefone, msg);
      return new Response(JSON.stringify({ success: true, data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Notify monthly closing
    if (action === 'notify_closing') {
      if (!employee_id) throw new Error('employee_id é obrigatório');

      const emp = await loadCompanyEmployee(supabaseAdmin, company_id, employee_id);
      if (!emp) throw new Error('Colaborador não encontrado nesta empresa');
      if (!emp.telefone) {
        return new Response(JSON.stringify({ success: false, error: 'Colaborador sem telefone cadastrado' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const mes = body.ref_month_label || '';
      const defaultMsg = `📊 Olá {nome}! Seu espelho de ponto de *{mes}* está disponível para conferência no Portal do Colaborador.`;
      const template = await resolveTemplate(supabaseAdmin, company_id, action, defaultMsg);
      const msg = applyTemplate(template, { nome: emp.nome, mes });

      const data = await sendMessage(baseUrl, integration.client_token, emp.telefone, msg);
      return new Response(JSON.stringify({ success: true, data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Notify certificate received (to RH)
    if (action === 'notify_certificate') {
      const refDate = body.ref_date || '';
      // Recipient must be a registered employee of this same company (never a free phone number)
      const rhEmployeeId = body.rh_employee_id;
      if (typeof rhEmployeeId !== 'string' || !rhEmployeeId) {
        throw new Error('rh_employee_id é obrigatório');
      }
      const rhEmp = await loadCompanyEmployee(supabaseAdmin, company_id, rhEmployeeId);
      if (!rhEmp) throw new Error('Destinatário não encontrado nesta empresa');
      const rhPhone = rhEmp.telefone;
      if (!isValidPhone(rhPhone)) {
        return new Response(JSON.stringify({ success: false, error: 'Telefone do RH inválido' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      let employeeName = 'Colaborador';
      if (employee_id) {
        const emp = await loadCompanyEmployee(supabaseAdmin, company_id, employee_id);
        if (!emp) throw new Error('Colaborador não encontrado nesta empresa');
        employeeName = emp.nome;
      }

      const defaultMsg = `🏥 Novo atestado recebido de *{nome}* para o dia {data}. Acesse o painel para verificar.`;
      const template = await resolveTemplate(supabaseAdmin, company_id, action, defaultMsg);
      const msg = applyTemplate(template, { nome: employeeName, data: refDate });

      const data = await sendMessage(baseUrl, integration.client_token, rhPhone, msg);
      return new Response(JSON.stringify({ success: true, data }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    throw new Error(`Ação desconhecida: ${action}`);
  } catch (err: any) {
    console.error('send-whatsapp error:', err);
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
