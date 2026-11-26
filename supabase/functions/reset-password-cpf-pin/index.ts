import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { cpf_hash, pin, redirect_to } = await req.json();

    if (!cpf_hash || !pin || typeof cpf_hash !== 'string' || typeof pin !== 'string') {
      return new Response(JSON.stringify({ error: 'Dados incompletos.' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Find employee by cpf_hash
    const { data: employee, error: empError } = await supabase
      .from('employees')
      .select('id, nome, pin_hash, auth_user_id')
      .eq('cpf_hash', cpf_hash)
      .eq('ativo', true)
      .single();

    if (empError || !employee) {
      return new Response(JSON.stringify({ error: 'Colaborador não encontrado.' }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!employee.auth_user_id) {
      return new Response(JSON.stringify({ error: 'Esta conta ainda não foi registrada. Use "Primeiro Acesso".' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Verify PIN
    const [storedSalt, storedHash] = employee.pin_hash.split(':');
    const encoder = new TextEncoder();
    const pinData = encoder.encode(storedSalt + pin);
    const pinBuffer = await crypto.subtle.digest('SHA-256', pinData);
    const pinHashCalc = Array.from(new Uint8Array(pinBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');

    if (pinHashCalc !== storedHash) {
      return new Response(JSON.stringify({ error: 'PIN incorreto.' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Never change the password directly: send a recovery link to the e-mail
    // registered on the account, so only the owner of that inbox can reset it.
    const { data: authUser } = await supabase.auth.admin.getUserById(employee.auth_user_id);
    const email = authUser?.user?.email;
    if (!email) {
      return new Response(JSON.stringify({ error: 'Conta sem e-mail cadastrado. Procure o RH.' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    let safeRedirect: string | undefined;
    try {
      if (typeof redirect_to === 'string' && new URL(redirect_to).protocol === 'https:') safeRedirect = redirect_to;
    } catch { /* ignore */ }
    const anon = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!);
    const { error: mailError } = await anon.auth.resetPasswordForEmail(email, safeRedirect ? { redirectTo: safeRedirect } : undefined);
    if (mailError) throw mailError;

    const [user, domain] = email.split('@');
    const masked = `${user.slice(0, 2)}***@${domain}`;
    return new Response(JSON.stringify({ success: true, email_masked: masked }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Reset password error:', error);
    return new Response(JSON.stringify({ error: 'Erro interno.' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
