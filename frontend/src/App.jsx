import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './i18n/LanguageContext';
import ApprovalHistoryPage from './pages/ApprovalHistoryPage';
import AuditLogsPage from './pages/AuditLogsPage';
import BankAccountsPage from './pages/BankAccountsPage';
import BankChargesPage from './pages/BankChargesPage';
import BankTransactionsPage from './pages/BankTransactionsPage';
import DashboardPage from './pages/DashboardPage';
import DistrictsPage from './pages/DistrictsPage';
import FinancialReportsPage from './pages/FinancialReportsPage';
import GroupsPage from './pages/GroupsPage';
import InterestManagementPage from './pages/InterestManagementPage';
import LoanApplicationsPage from './pages/LoanApplicationsPage';
import LoanApprovalsPage from './pages/LoanApprovalsPage';
import LoanRepaymentsPage from './pages/LoanRepaymentsPage';
import LoginPage from './pages/LoginPage';
import MembershipRequestsPage from './pages/MembershipRequestsPage';
import MembersPage from './pages/MembersPage';
import MonthlySavingsPage from './pages/MonthlySavingsPage';
import PenaltiesPage from './pages/PenaltiesPage';
import PendingApprovalPage from './pages/PendingApprovalPage';
import PendingApprovalsPage from './pages/PendingApprovalsPage';
import RegisterPage from './pages/RegisterPage';
import RoleAssignmentsPage from './pages/RoleAssignmentsPage';
import SettingsPage from './pages/SettingsPage';
import TalukasPage from './pages/TalukasPage';
import UserProfilePage from './pages/UserProfilePage';
import UsersPage from './pages/UsersPage';
import VillagesPage from './pages/VillagesPage';

function DashboardGate() {
  const { isPendingUser } = useAuth();
  if (isPendingUser) {
    return <Navigate to="/pending-approval" replace />;
  }
  return (
    <Layout>
      <DashboardPage />
    </Layout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <AuthProvider>
          <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/pending-approval"
              element={
                <ProtectedRoute>
                  <PendingApprovalPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardGate />
                </ProtectedRoute>
              }
            />
            <Route
              path="/districts"
              element={
                <ProtectedRoute requiredPermissions={['hierarchy:read']}>
                  <Layout>
                    <DistrictsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/talukas"
              element={
                <ProtectedRoute requiredPermissions={['hierarchy:read']}>
                  <Layout>
                    <TalukasPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/villages"
              element={
                <ProtectedRoute requiredPermissions={['hierarchy:read']}>
                  <Layout>
                    <VillagesPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/groups"
              element={
                <ProtectedRoute requiredPermissions={['groups:read']}>
                  <Layout>
                    <GroupsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/members"
              element={
                <ProtectedRoute requiredPermissions={['members:read']}>
                  <Layout>
                    <MembersPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/savings"
              element={
                <ProtectedRoute requiredPermissions={['savings:read']}>
                  <Layout>
                    <MonthlySavingsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/penalties"
              element={
                <ProtectedRoute requiredPermissions={['penalties:read']}>
                  <Layout>
                    <PenaltiesPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/bank-accounts"
              element={
                <ProtectedRoute requiredPermissions={['banking:read']}>
                  <Layout>
                    <BankAccountsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/bank-transactions"
              element={
                <ProtectedRoute requiredPermissions={['banking:read']}>
                  <Layout>
                    <BankTransactionsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/interest"
              element={
                <ProtectedRoute requiredPermissions={['banking:read']}>
                  <Layout>
                    <InterestManagementPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/bank-charges"
              element={
                <ProtectedRoute requiredPermissions={['banking:read']}>
                  <Layout>
                    <BankChargesPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/loan-applications"
              element={
                <ProtectedRoute requiredPermissions={['loans:apply']}>
                  <Layout>
                    <LoanApplicationsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/loan-approvals"
              element={
                <ProtectedRoute requiredPermissions={['loans:approve']}>
                  <Layout>
                    <LoanApprovalsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/loan-repayments"
              element={
                <ProtectedRoute requiredPermissions={['loans:apply']}>
                  <Layout>
                    <LoanRepaymentsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute requiredPermissions={['reports:read']}>
                  <Layout>
                    <FinancialReportsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/users"
              element={
                <ProtectedRoute requiredPermissions={['users:manage']}>
                  <Layout>
                    <UsersPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/approvals"
              element={
                <ProtectedRoute requiredPermissions={['approvals:manage']}>
                  <Layout>
                    <PendingApprovalsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/role-assignments"
              element={
                <ProtectedRoute requiredPermissions={['roles:assign']}>
                  <Layout>
                    <RoleAssignmentsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/membership-requests"
              element={
                <ProtectedRoute>
                  <Layout>
                    <MembershipRequestsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/approval-history"
              element={
                <ProtectedRoute requiredPermissions={['approvals:manage']}>
                  <Layout>
                    <ApprovalHistoryPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <Layout>
                    <UserProfilePage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/audit-logs"
              element={
                <ProtectedRoute requiredPermissions={['audit:read']}>
                  <Layout>
                    <AuditLogsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <Layout>
                    <SettingsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </LanguageProvider>
    </ErrorBoundary>
  );
}
