import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { CalendarDays, CheckCircle, KeyRound, Loader2, Lock, ShieldCheck, User } from 'lucide-react';
import { formatCPF, hashCPF, validateCPF } from '@/lib/hash';

type Step = 'identify' | 'reset' | 'done';

async function callRecover(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('recover-access', { body });
  if (error) {
    // Respostas de erro da função trazem a mensagem no corpo.
    let message = 'Erro de conexão. Tente novamente.';
    try {
      const parsed = await (error as { context?: Response }).context?.json();
      if (parsed?.error) message = parsed.error;
    } catch { /* mantém a mensagem padrão */ }
    return { ok: false as const, message };
  }
  return { ok: true as const, data };
}

export default function RecoverAccess() {
  const [step, setStep] = useState<Step>('identify');
  const [cpf, setCpf] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [nome, setNome] = useState('');
  const [hasPortal, setHasPortal] = useState(false);
  const [emailMasked, setEmailMasked] = useState<string | null>(null);
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changed, setChanged] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const fail = (description: string) => toast({ title: 'Não foi possível continuar', description, variant: 'destructive' });

  const handleIdentify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateCPF(cpf)) return fail('Confira o CPF informado.');
    if (!birthDate) return fail('Informe sua data de nascimento.');
    setLoading(true);
    try {
      const res = await callRecover({
        action: 'verify',
        cpf_hash: await hashCPF(cpf),
        data_nascimento: birthDate,
      });
      if (!res.ok) return fail(res.message);
      setNome(res.data.nome);
      setHasPortal(res.data.has_portal);
      setEmailMasked(res.data.email_masked);
      setStep('reset');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPin && !newPassword) return fail('Preencha um novo PIN ou uma nova senha.');
    if (newPin && !/^\d{6}$/.test(newPin)) return fail('O PIN deve ter 6 números.');
    if (newPin && newPin !== confirmPin) return fail('Os dois PINs não são iguais.');
    if (newPassword && newPassword.length < 8) return fail('A senha deve ter no mínimo 8 caracteres.');
    if (newPassword && newPassword !== confirmPassword) return fail('As duas senhas não são iguais.');
    setLoading(true);
    try {
      const res = await callRecover({
        action: 'reset',
        cpf_hash: await hashCPF(cpf),
        data_nascimento: birthDate,
        new_pin: newPin || undefined,
        new_password: newPassword || undefined,
      });
      if (!res.ok) return fail(res.message);
      setChanged(res.data.changed || []);
      setStep('done');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen gradient-primary flex items-center justify-center p-4">
      <Card className="w-full max-w-md card-elevated-lg">
        <CardHeader className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <ShieldCheck className="w-8 h-8 text-primary" />
          </div>
          <CardTitle className="text-2xl">Recuperar acesso</CardTitle>
          <CardDescription>
            {step === 'identify' && 'Confirme quem é você com CPF e data de nascimento.'}
            {step === 'reset' && `Olá, ${nome}! Escolha o que deseja redefinir.`}
            {step === 'done' && 'Tudo certo.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {step === 'identify' && (
            <form onSubmit={handleIdentify} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="recover-cpf">CPF</Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="recover-cpf" inputMode="numeric" placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(formatCPF(e.target.value))} className="pl-10" disabled={loading} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="recover-birth">Data de nascimento</Label>
                <div className="relative">
                  <CalendarDays className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input id="recover-birth" type="date" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} className="pl-10" disabled={loading} />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Continuar
              </Button>
            </form>
          )}

          {step === 'reset' && (
            <form onSubmit={handleReset} className="space-y-5">
              <div className="space-y-3">
                <p className="text-sm font-medium">PIN do ponto (6 números)</p>
                <div className="space-y-2">
                  <Label htmlFor="recover-pin">Novo PIN</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input id="recover-pin" type="password" inputMode="numeric" maxLength={6} placeholder="••••••" value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} className="pl-10" disabled={loading} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="recover-pin-confirm">Repita o novo PIN</Label>
                  <div className="relative">
                    <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                    <Input id="recover-pin-confirm" type="password" inputMode="numeric" maxLength={6} placeholder="••••••" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))} className="pl-10" disabled={loading} />
                  </div>
                </div>
              </div>

              {hasPortal ? (
                <div className="space-y-3 border-t pt-4">
                  <p className="text-sm font-medium">Senha do Portal do Colaborador</p>
                  {emailMasked && (
                    <p className="text-sm text-muted-foreground">Seu e-mail de entrada é {emailMasked}.</p>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="recover-password">Nova senha</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input id="recover-password" type="password" placeholder="Mínimo 8 caracteres" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="pl-10" disabled={loading} />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="recover-password-confirm">Repita a nova senha</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input id="recover-password-confirm" type="password" placeholder="••••••••" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="pl-10" disabled={loading} />
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground border-t pt-4">
                  Você ainda não tem conta no portal. Depois de criar o novo PIN, use "Primeiro Acesso" para criar.
                </p>
              )}

              <p className="text-xs text-muted-foreground">Preencha só o que quiser trocar.</p>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Salvar
              </Button>
            </form>
          )}

          {step === 'done' && (
            <div className="space-y-4 text-center">
              <CheckCircle className="w-12 h-12 text-primary mx-auto" />
              <div className="space-y-1 text-sm">
                {changed.includes('pin') && <p>Seu novo PIN já vale para bater o ponto.</p>}
                {changed.includes('senha_portal') && (
                  <p>Sua nova senha já vale no portal{emailMasked ? `, com o e-mail ${emailMasked}` : ''}.</p>
                )}
              </div>
              <div className="flex gap-2">
                <Button asChild variant="outline" className="flex-1"><Link to="/kiosk">Bater ponto</Link></Button>
                <Button asChild className="flex-1"><Link to="/portal/login">Ir para o portal</Link></Button>
              </div>
            </div>
          )}

          {step !== 'done' && (
            <div className="mt-6 flex justify-between text-sm">
              <Link to="/kiosk" className="text-muted-foreground hover:text-primary transition-colors">← Ponto</Link>
              <Link to="/portal/login" className="text-muted-foreground hover:text-primary transition-colors">Portal →</Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
