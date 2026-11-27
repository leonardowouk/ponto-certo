CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT (auth.uid() IS NULL OR _user_id = auth.uid()) AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND (role = _role OR role = 'super_admin'));
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_rh(_user_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT (auth.uid() IS NULL OR _user_id = auth.uid()) AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('admin','rh','super_admin'));
$$;

CREATE OR REPLACE FUNCTION public.get_user_company_ids(_user_id uuid)
 RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT id FROM public.companies
  WHERE (auth.uid() IS NULL OR _user_id = auth.uid())
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'super_admin')
  UNION
  SELECT company_id FROM public.user_company_access
  WHERE (auth.uid() IS NULL OR _user_id = auth.uid())
    AND user_id = _user_id
    AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'super_admin');
$$;

-- Employees can no longer mark their own signatures directly (signing goes through server functions)
DROP POLICY IF EXISTS "Colaborador pode assinar documentos" ON public.document_signatures;

-- No self-approval of punch corrections
DROP POLICY IF EXISTS "Admin/RH podem atualizar correções" ON public.punch_corrections;
CREATE POLICY "Admin/RH podem atualizar correções" ON public.punch_corrections FOR UPDATE TO authenticated
USING (is_admin_or_rh(auth.uid())
  AND employee_id IN (SELECT id FROM employees WHERE company_id IN (SELECT get_user_company_ids(auth.uid())))
  AND employee_id NOT IN (SELECT id FROM employees WHERE auth_user_id = auth.uid()))
WITH CHECK (is_admin_or_rh(auth.uid())
  AND employee_id IN (SELECT id FROM employees WHERE company_id IN (SELECT get_user_company_ids(auth.uid())))
  AND employee_id NOT IN (SELECT id FROM employees WHERE auth_user_id = auth.uid()));

-- Hour bank balance: company-scoped, never own record
DROP POLICY IF EXISTS "Admin/RH podem atualizar saldo banco horas" ON public.hour_bank_balance;
DROP POLICY IF EXISTS "Admin/RH podem inserir saldo banco horas" ON public.hour_bank_balance;
CREATE POLICY "Admin/RH podem atualizar saldo banco horas" ON public.hour_bank_balance FOR UPDATE TO authenticated
USING (is_admin_or_rh(auth.uid())
  AND employee_id IN (SELECT id FROM employees WHERE company_id IN (SELECT get_user_company_ids(auth.uid())))
  AND employee_id NOT IN (SELECT id FROM employees WHERE auth_user_id = auth.uid()))
WITH CHECK (is_admin_or_rh(auth.uid())
  AND employee_id IN (SELECT id FROM employees WHERE company_id IN (SELECT get_user_company_ids(auth.uid())))
  AND employee_id NOT IN (SELECT id FROM employees WHERE auth_user_id = auth.uid()));
CREATE POLICY "Admin/RH podem inserir saldo banco horas" ON public.hour_bank_balance FOR INSERT TO authenticated
WITH CHECK (is_admin_or_rh(auth.uid())
  AND employee_id IN (SELECT id FROM employees WHERE company_id IN (SELECT get_user_company_ids(auth.uid())))
  AND employee_id NOT IN (SELECT id FROM employees WHERE auth_user_id = auth.uid()));

-- Hour bank ledger: read stays; writes company-scoped, never own record
DROP POLICY IF EXISTS "Admin/RH podem gerenciar banco de horas" ON public.hour_bank_ledger;
CREATE POLICY "Admin/RH podem inserir banco de horas" ON public.hour_bank_ledger FOR INSERT TO authenticated
WITH CHECK (is_admin_or_rh(auth.uid())
  AND employee_id IN (SELECT id FROM employees WHERE company_id IN (SELECT get_user_company_ids(auth.uid())))
  AND employee_id NOT IN (SELECT id FROM employees WHERE auth_user_id = auth.uid()));
CREATE POLICY "Admin/RH podem atualizar banco de horas" ON public.hour_bank_ledger FOR UPDATE TO authenticated
USING (is_admin_or_rh(auth.uid())
  AND employee_id IN (SELECT id FROM employees WHERE company_id IN (SELECT get_user_company_ids(auth.uid())))
  AND employee_id NOT IN (SELECT id FROM employees WHERE auth_user_id = auth.uid()));
CREATE POLICY "Admin/RH podem excluir banco de horas" ON public.hour_bank_ledger FOR DELETE TO authenticated
USING (is_admin_or_rh(auth.uid())
  AND employee_id IN (SELECT id FROM employees WHERE company_id IN (SELECT get_user_company_ids(auth.uid())))
  AND employee_id NOT IN (SELECT id FROM employees WHERE auth_user_id = auth.uid()));