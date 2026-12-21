import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import Kiosk from "./pages/Kiosk";
import Auth from "./pages/Auth";
import AdminDashboard from "./pages/admin/Dashboard";
import Employees from "./pages/admin/Employees";
import EmployeeDetail from "./pages/admin/EmployeeDetail";
import Birthdays from "./pages/admin/Birthdays";
import Admissions from "./pages/admin/Admissions";
import Sectors from "./pages/admin/Sectors";
import Timesheet from "./pages/admin/Timesheet";
import HourBank from "./pages/admin/HourBank";
import Settings from "./pages/admin/Settings";
import Companies from "./pages/admin/Companies";
import MonthlyClosing from "./pages/admin/MonthlyClosing";
import Documents from "./pages/admin/Documents";
import Users from "./pages/admin/Users";
import Extras from "./pages/admin/Extras";
import Corrections from "./pages/admin/Corrections";
import ChecklistsList from "./pages/admin/checklists/ChecklistsList";
import ChecklistEditor from "./pages/admin/checklists/ChecklistEditor";
import ChecklistAgendamentos from "./pages/admin/checklists/ChecklistAgendamentos";
import ChecklistExecucoes from "./pages/admin/checklists/ChecklistExecucoes";
import ChecklistDashboard from "./pages/admin/checklists/ChecklistDashboard";
import ChecklistRevisao from "./pages/admin/checklists/ChecklistRevisao";
import ChecklistNotificacoes from "./pages/admin/checklists/ChecklistNotificacoes";
import PortalLogin from "./pages/portal/PortalLogin";
import PortalDashboard from "./pages/portal/PortalDashboard";
import PortalDocuments from "./pages/portal/PortalDocuments";
import PortalTimesheet from "./pages/portal/PortalTimesheet";
import PortalCorrections from "./pages/portal/PortalCorrections";
import PortalCertificates from "./pages/portal/PortalCertificates";
import PortalResetPassword from "./pages/portal/PortalResetPassword";
import RecoverAccess from "./pages/RecoverAccess";
import NotFound from "./pages/NotFound";
import { CompanyProvider } from "./contexts/CompanyContext";

const queryClient = new QueryClient();

const AdminRoutes = () => (
  <CompanyProvider>
    <Routes>
      <Route path="/" element={<AdminDashboard />} />
      <Route path="/employees" element={<Employees />} />
      <Route path="/employees/:id" element={<EmployeeDetail />} />
      <Route path="/birthdays" element={<Birthdays />} />
      <Route path="/admissions" element={<Admissions />} />
      <Route path="/sectors" element={<Sectors />} />
      <Route path="/timesheet" element={<Timesheet />} />
      <Route path="/hourbank" element={<HourBank />} />
      <Route path="/settings" element={<Settings />} />
      <Route path="/companies" element={<Companies />} />
      <Route path="/closing" element={<MonthlyClosing />} />
      <Route path="/documents" element={<Documents />} />
      <Route path="/users" element={<Users />} />
      <Route path="/extras" element={<Extras />} />
      <Route path="/corrections" element={<Corrections />} />
      <Route path="/checklists" element={<ChecklistsList />} />
      <Route path="/checklists/dashboard" element={<ChecklistDashboard />} />
      <Route path="/checklists/agendamentos" element={<ChecklistAgendamentos />} />
      <Route path="/checklists/execucoes" element={<ChecklistExecucoes />} />
      <Route path="/checklists/revisao" element={<ChecklistRevisao />} />
      <Route path="/checklists/notificacoes" element={<ChecklistNotificacoes />} />
      <Route path="/checklists/:id" element={<ChecklistEditor />} />
    </Routes>
  </CompanyProvider>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/kiosk" element={<Kiosk />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/admin/*" element={<AdminRoutes />} />
          <Route path="/recuperar-acesso" element={<RecoverAccess />} />
          <Route path="/portal/login" element={<PortalLogin />} />
          <Route path="/portal/reset-password" element={<PortalResetPassword />} />
          <Route path="/portal" element={<PortalDashboard />} />
          <Route path="/portal/documents" element={<PortalDocuments />} />
          <Route path="/portal/timesheet" element={<PortalTimesheet />} />
          <Route path="/portal/corrections" element={<PortalCorrections />} />
          <Route path="/portal/certificates" element={<PortalCertificates />} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
