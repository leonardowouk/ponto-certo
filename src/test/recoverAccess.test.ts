import { describe, it, expect } from 'vitest';
import {
  birthDateMatches,
  isManagementAccount,
  isThrottled,
  isValidPin,
} from '../../supabase/functions/recover-access/rules';

describe('recuperação de acesso por CPF + data de nascimento', () => {
  it('só libera quando a data de nascimento confere com o cadastro', () => {
    expect(birthDateMatches('1991-11-17', '1991-11-17')).toBe(true);
    expect(birthDateMatches('1991-11-17', '1991-11-18')).toBe(false);
  });

  it('não libera quem está sem data de nascimento no cadastro', () => {
    expect(birthDateMatches(null, '1991-11-17')).toBe(false);
  });

  it('bloqueia depois de 5 tentativas erradas', () => {
    expect(isThrottled(4)).toBe(false);
    expect(isThrottled(5)).toBe(true);
  });

  it('não vale para contas de gestão', () => {
    expect(isManagementAccount(['colaborador'])).toBe(false);
    expect(isManagementAccount(['colaborador', 'rh'])).toBe(true);
    expect(isManagementAccount(['admin'])).toBe(true);
  });

  it('PIN novo precisa ter 6 números', () => {
    expect(isValidPin('123456')).toBe(true);
    expect(isValidPin('1234')).toBe(false);
    expect(isValidPin('12a456')).toBe(false);
  });
});
