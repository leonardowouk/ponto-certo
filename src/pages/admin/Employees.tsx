import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { useCompany } from '@/contexts/CompanyContext';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Plus, Pencil, UserX, UserCheck, Loader2, Search, Eye } from 'lucide-react';
import { hashCPF, formatCPF, validateCPF } from '@/lib/hash';
import { Switch } from '@/components/ui/switch';
import { CONTRACT_TYPES } from '@/lib/hrStatus';

interface Sector {
  id: string;
  nome: string;
}

interface Employee {
  id: string;
  nome: string;
  cpf_hash: string;
  ativo: boolean;
  cargo: string | null;
  setor: string | null;
  sector_id: string | null;
  data_admissao: string | null;
  data_nascimento: string | null;
  matricula: string | null;
  tipo_contrato: string | null;
  admission_status: string | null;
  email: string | null;
  telefone: string | null;
  created_at: string;
  sectors?: { nome: string } | null;
}

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [sectorFilter, setSectorFilter] = useState('todos');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const { toast } = useToast();
  const { selectedCompanyId } = useCompany();
  const navigate = useNavigate();

  // Form state
  const [formData, setFormData] = useState({
    nome: '',
    cpf: '',
    pin: '',
    cargo: '',
    sector_id: '',
    data_admissao: '',
    data_nascimento: '',
    matricula: '',
    tipo_contrato: '',
    telefone: '',
    hasAdminAccess: false,
    email: '',
    password: '',
  });
  const [formLoading, setFormLoading] = useState(false);

  useEffect(() => {
    loadEmployees();
    loadSectors();
  }, [selectedCompanyId]);

  const loadEmployees = async () => {
    try {
      let query = supabase
        .from('employees')
        .select('id, nome, cpf_hash, ativo, cargo, setor, sector_id, data_admissao, data_nascimento, matricula, tipo_contrato, admission_status, email, telefone, created_at, sectors(nome)')
        .order('nome');

      if (selectedCompanyId) {
        query = query.eq('company_id', selectedCompanyId);
      }

      const { data, error } = await query;

      if (error) throw error;
      setEmployees((data || []).map(e => ({
        ...e,
        sectors: e.sectors as { nome: string } | null,
      })));
    } catch (error) {
      console.error('Error loading employees:', error);
      toast({ title: 'Erro', description: 'Erro ao carregar colaboradores', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  const loadSectors = async () => {
    try {
      let query = supabase
        .from('sectors')
        .select('id, nome')
        .eq('ativo', true)
        .order('nome');

      if (selectedCompanyId) {
        query = query.eq('company_id', selectedCompanyId);
      }

      const { data, error } = await query;

      if (error) throw error;
      setSectors(data || []);
    } catch (error) {
      console.error('Error loading sectors:', error);
    }
  };

  const handleOpenDialog = (employee?: Employee) => {
    if (employee) {
      setEditingEmployee(employee);
      setFormData({
        nome: employee.nome,
        cpf: '',
        pin: '',
        cargo: employee.cargo || '',
        sector_id: employee.sector_id || '',
        data_admissao: employee.data_admissao || '',
        data_nascimento: employee.data_nascimento || '',
        matricula: employee.matricula || '',
        tipo_contrato: employee.tipo_contrato || '',
        telefone: employee.telefone || '',
        hasAdminAccess: false,
        email: '',
        password: '',
      });
    } else {
      setEditingEmployee(null);
      setFormData({
        nome: '',
        cpf: '',
        pin: '',
        cargo: '',
        sector_id: '',
        data_admissao: '',
        data_nascimento: '',
        matricula: '',
        tipo_contrato: '',
        telefone: '',
        hasAdminAccess: false,
        email: '',
        password: '',
      });
    }
    setIsDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormLoading(true);

    try {
      if (editingEmployee) {
        // Update existing
        const updateData: Record<string, unknown> = {
          nome: formData.nome,
          cargo: formData.cargo || null,
          sector_id: formData.sector_id || null,
          data_admissao: formData.data_admissao || null,
          data_nascimento: formData.data_nascimento || null,
          matricula: formData.matricula || null,
          tipo_contrato: formData.tipo_contrato || null,
          telefone: formData.telefone || null,
        };

        // Se informou novo PIN, gera novo hash
        if (formData.pin) {
          // Em produção, o hash deveria ser feito no backend
          // Aqui usamos uma função simplificada para demo
          const { data: hashData } = await supabase.functions.invoke('hash-pin', {
            body: { pin: formData.pin },
          });
          if (hashData?.pin_hash) {
            updateData.pin_hash = hashData.pin_hash;
          }
        }

        const { error } = await supabase
          .from('employees')
          .update(updateData)
          .eq('id', editingEmployee.id);

        if (error) throw error;
        toast({ title: 'Sucesso', description: 'Colaborador atualizado' });
      } else {
        // Create new
        if (!validateCPF(formData.cpf)) {
          toast({ title: 'Erro', description: 'CPF inválido', variant: 'destructive' });
          setFormLoading(false);
          return;
        }

        if (formData.pin.length !== 6 || !/^\d+$/.test(formData.pin)) {
          toast({ title: 'Erro', description: 'PIN deve ter 6 dígitos', variant: 'destructive' });
          setFormLoading(false);
          return;
        }

        // Validar campos de acesso admin
        if (formData.hasAdminAccess) {
          if (!formData.email || !formData.email.includes('@')) {
            toast({ title: 'Erro', description: 'E-mail inválido para acesso administrativo', variant: 'destructive' });
            setFormLoading(false);
            return;
          }
          if (!formData.password || formData.password.length < 6) {
            toast({ title: 'Erro', description: 'Senha deve ter pelo menos 6 caracteres', variant: 'destructive' });
            setFormLoading(false);
            return;
          }
        }

        // Hash CPF e PIN
        const cpfHash = await hashCPF(formData.cpf);
        
        // Gerar hash do PIN via edge function
        const { data: hashData, error: hashError } = await supabase.functions.invoke('hash-pin', {
          body: { pin: formData.pin },
        });

        if (hashError || !hashData?.pin_hash) {
          toast({ title: 'Erro', description: 'Erro ao processar PIN', variant: 'destructive' });
          setFormLoading(false);
          return;
        }

        // Se tem acesso admin, vamos criar o usuário Auth via edge function
        // para não substituir a sessão do admin atual
        let authUserId: string | null = null;
        if (formData.hasAdminAccess) {
          // Armazenar a sessão atual antes de criar novo usuário
          const { data: currentSession } = await supabase.auth.getSession();
          
          const { data: authData, error: authError } = await supabase.auth.signUp({
            email: formData.email,
            password: formData.password,
            options: {
              emailRedirectTo: `${window.location.origin}/`,
            },
          });

          if (authError) {
            toast({ title: 'Erro', description: `Erro ao criar usuário: ${authError.message}`, variant: 'destructive' });
            setFormLoading(false);
            return;
          }

          authUserId = authData.user?.id || null;
          
          // Restaurar a sessão do admin original
          if (currentSession?.session) {
            await supabase.auth.setSession({
              access_token: currentSession.session.access_token,
              refresh_token: currentSession.session.refresh_token,
            });
          }
        }

        const { data: empData, error } = await supabase
          .from('employees')
          .insert({
            nome: formData.nome,
            cpf_hash: cpfHash,
            pin_hash: hashData.pin_hash,
            cargo: formData.cargo || null,
            sector_id: formData.sector_id || null,
            data_admissao: formData.data_admissao || null,
            data_nascimento: formData.data_nascimento || null,
            matricula: formData.matricula || null,
            tipo_contrato: formData.tipo_contrato || null,
            telefone: formData.telefone || null,
            email: formData.hasAdminAccess ? formData.email : null,
            company_id: selectedCompanyId || null,
          })
          .select('id')
          .single();

        if (error) {
          if (error.message.includes('duplicate')) {
            toast({ title: 'Erro', description: 'CPF já cadastrado', variant: 'destructive' });
          } else {
            throw error;
          }
          setFormLoading(false);
          return;
        }

        // Se tem acesso admin, adicionar role
        if (authUserId && formData.hasAdminAccess) {
          const { error: roleError } = await supabase
            .from('user_roles')
            .insert({
              user_id: authUserId,
              role: 'admin',
            });

          if (roleError) {
            console.error('Erro ao adicionar role:', roleError);
            toast({ 
              title: 'Aviso', 
              description: 'Colaborador cadastrado, mas erro ao definir permissão admin. Verifique manualmente.',
              variant: 'destructive' 
            });
          }
        }

        toast({ title: 'Sucesso', description: formData.hasAdminAccess ? 'Colaborador cadastrado com acesso admin' : 'Colaborador cadastrado' });
      }

      setIsDialogOpen(false);
      loadEmployees();
    } catch (error) {
      console.error('Error saving employee:', error);
      toast({ title: 'Erro', description: 'Erro ao salvar colaborador', variant: 'destructive' });
    } finally {
      setFormLoading(false);
    }
  };

  const toggleEmployeeStatus = async (employee: Employee) => {
    try {
      const { error } = await supabase
        .from('employees')
        .update({ ativo: !employee.ativo })
        .eq('id', employee.id);

      if (error) throw error;
      
      toast({ 
        title: 'Sucesso', 
        description: `Colaborador ${employee.ativo ? 'desativado' : 'ativado'}` 
      });
      loadEmployees();
    } catch (error) {
      console.error('Error toggling status:', error);
      toast({ title: 'Erro', description: 'Erro ao alterar status', variant: 'destructive' });
    }
  };

  const filteredEmployees = employees.filter(emp => {
    const sectorName = emp.sectors?.nome || emp.setor || '';
    const term = searchTerm.toLowerCase();
    const matchesTerm =
      !term ||
      emp.nome.toLowerCase().includes(term) ||
      emp.cargo?.toLowerCase().includes(term) ||
      emp.matricula?.toLowerCase().includes(term) ||
      emp.email?.toLowerCase().includes(term) ||
      sectorName.toLowerCase().includes(term);
    const matchesStatus =
      statusFilter === 'todos' ||
      (statusFilter === 'ativos' && emp.ativo) ||
      (statusFilter === 'inativos' && !emp.ativo);
    const matchesSector = sectorFilter === 'todos' || emp.sector_id === sectorFilter;
    return matchesTerm && matchesStatus && matchesSector;
  });

  return (
    <AdminLayout currentPage="employees">
      <div className="space-y-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center flex-1">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Nome, matrícula, cargo ou e-mail..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os status</SelectItem>
                <SelectItem value="ativos">Ativos</SelectItem>
                <SelectItem value="inativos">Inativos</SelectItem>
              </SelectContent>
            </Select>
            <Select value={sectorFilter} onValueChange={setSectorFilter}>
              <SelectTrigger className="w-full sm:w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os setores</SelectItem>
                {sectors.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button onClick={() => handleOpenDialog()}>
                <Plus className="w-4 h-4 mr-2" />
                Novo Colaborador
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>
                  {editingEmployee ? 'Editar Colaborador' : 'Novo Colaborador'}
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="nome">Nome completo *</Label>
                  <Input
                    id="nome"
                    value={formData.nome}
                    onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                    required
                  />
                </div>

                {!editingEmployee && (
                  <div className="space-y-2">
                    <Label htmlFor="cpf">CPF *</Label>
                    <Input
                      id="cpf"
                      value={formData.cpf}
                      onChange={(e) => setFormData({ ...formData, cpf: formatCPF(e.target.value) })}
                      placeholder="000.000.000-00"
                      required
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="pin">
                    PIN (6 dígitos) {editingEmployee ? '(deixe em branco para manter)' : '*'}
                  </Label>
                  <Input
                    id="pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={formData.pin}
                    onChange={(e) => setFormData({ ...formData, pin: e.target.value.replace(/\D/g, '') })}
                    placeholder="••••••"
                    required={!editingEmployee}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="cargo">Cargo</Label>
                    <Input
                      id="cargo"
                      value={formData.cargo}
                      onChange={(e) => setFormData({ ...formData, cargo: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sector_id">Setor</Label>
                    <Select
                      value={formData.sector_id}
                      onValueChange={(v) => setFormData({ ...formData, sector_id: v })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione o setor" />
                      </SelectTrigger>
                      <SelectContent>
                        {sectors.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="data_admissao">Data de Admissão</Label>
                    <Input
                      id="data_admissao"
                      type="date"
                      value={formData.data_admissao}
                      onChange={(e) => setFormData({ ...formData, data_admissao: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="telefone">Telefone (WhatsApp)</Label>
                    <Input
                      id="telefone"
                      value={formData.telefone}
                      onChange={(e) => setFormData({ ...formData, telefone: e.target.value })}
                      placeholder="(42) 99999-9999"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="data_nascimento">Data de Nascimento</Label>
                    <Input
                      id="data_nascimento"
                      type="date"
                      value={formData.data_nascimento}
                      onChange={(e) => setFormData({ ...formData, data_nascimento: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="matricula">Matrícula</Label>
                    <Input
                      id="matricula"
                      value={formData.matricula}
                      onChange={(e) => setFormData({ ...formData, matricula: e.target.value })}
                      placeholder="Ex: 1024"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tipo_contrato">Tipo de contrato</Label>
                  <Select
                    value={formData.tipo_contrato}
                    onValueChange={(v) => setFormData({ ...formData, tipo_contrato: v })}
                  >
                    <SelectTrigger id="tipo_contrato">
                      <SelectValue placeholder="Selecione o tipo" />
                    </SelectTrigger>
                    <SelectContent>
                      {CONTRACT_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Acesso Administrativo */}
                {!editingEmployee && (
                  <div className="space-y-4 border-t pt-4">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label htmlFor="hasAdminAccess">Acesso ao Painel Administrativo</Label>
                        <p className="text-sm text-muted-foreground">
                          Permite login no painel de gestão
                        </p>
                      </div>
                      <Switch
                        id="hasAdminAccess"
                        checked={formData.hasAdminAccess}
                        onCheckedChange={(checked) => setFormData({ ...formData, hasAdminAccess: checked })}
                      />
                    </div>

                    {formData.hasAdminAccess && (
                      <div className="space-y-3 pl-4 border-l-2 border-primary/20">
                        <div className="space-y-2">
                          <Label htmlFor="email">E-mail de acesso *</Label>
                          <Input
                            id="email"
                            type="email"
                            value={formData.email}
                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                            placeholder="email@empresa.com"
                            required
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="password">Senha *</Label>
                          <Input
                            id="password"
                            type="password"
                            value={formData.password}
                            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                            placeholder="Mínimo 6 caracteres"
                            required
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex gap-3 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                    className="flex-1"
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={formLoading} className="flex-1">
                    {formLoading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    {editingEmployee ? 'Salvar' : 'Cadastrar'}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Colaboradores ({filteredEmployees.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Matrícula</TableHead>
                    <TableHead>Cargo</TableHead>
                    <TableHead>Setor</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Admissão</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEmployees.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                        Nenhum colaborador encontrado
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredEmployees.map((employee) => (
                      <TableRow key={employee.id}>
                        <TableCell className="font-medium">
                          {employee.nome}
                          {employee.ativo && !employee.data_nascimento && (
                            <Badge variant="outline" className="ml-2 font-normal text-muted-foreground">
                              Sem data de nascimento
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>{employee.matricula || '-'}</TableCell>
                        <TableCell>{employee.cargo || '-'}</TableCell>
                        <TableCell>{employee.sectors?.nome || employee.setor || '-'}</TableCell>
                        <TableCell>
                          <Badge variant={employee.ativo ? 'default' : 'secondary'}>
                            {employee.ativo ? 'Ativo' : 'Inativo'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {employee.data_admissao 
                            ? new Date(`${employee.data_admissao}T12:00:00`).toLocaleDateString('pt-BR')
                            : '-'
                          }
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Ver ficha completa"
                              onClick={() => navigate(`/admin/employees/${employee.id}`)}
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleOpenDialog(employee)}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => toggleEmployeeStatus(employee)}
                            >
                              {employee.ativo ? (
                                <UserX className="w-4 h-4 text-destructive" />
                              ) : (
                                <UserCheck className="w-4 h-4 text-success" />
                              )}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
}
