// Regras da recuperação de acesso por CPF + data de nascimento.
// Sem dependências de Deno: também é importado pelos testes do app.

export const MAX_FAILED_ATTEMPTS = 5;
export const ATTEMPT_WINDOW_MINUTES = 15;
export const PIN_LENGTH = 6;
export const MIN_PASSWORD_LENGTH = 8;

// Contas de gestão nunca recuperam por CPF + data de nascimento: esses dados
// são conhecidos por terceiros e a conta dá acesso aos dados de toda a empresa.
const MANAGEMENT_ROLES = ['super_admin', 'admin', 'rh', 'gestor'];

export function isManagementAccount(roles: string[]): boolean {
  return roles.some((r) => MANAGEMENT_ROLES.includes(r));
}

export function isThrottled(failedAttemptsInWindow: number): boolean {
  return failedAttemptsInWindow >= MAX_FAILED_ATTEMPTS;
}

export function birthDateMatches(stored: string | null | undefined, informed: string): boolean {
  if (!stored) return false;
  return stored.slice(0, 10) === informed;
}

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  return `${user.slice(0, 2)}***@${domain}`;
}
