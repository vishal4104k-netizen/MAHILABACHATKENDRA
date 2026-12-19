import { Link, useLocation } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  Globe,
  Landmark,
  LayoutDashboard,
  LogOut,
  Map,
  MapPin,
  PiggyBank,
  Users,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function Layout({ children }) {
  const { language, setLanguage, t } = useLanguage();
  const { user, logout, hasPermission } = useAuth();
  const location = useLocation();

  const navItems = [
    { label: t.navDashboard, to: '/', icon: LayoutDashboard, enabled: true },
    {
      label: t.navDistricts,
      to: '/districts',
      icon: Map,
      enabled: hasPermission('hierarchy:read'),
      hidden: !hasPermission('hierarchy:read'),
    },
    {
      label: t.navTalukas,
      to: '/talukas',
      icon: Building2,
      enabled: hasPermission('hierarchy:read'),
      hidden: !hasPermission('hierarchy:read'),
    },
    {
      label: t.navVillages,
      to: '/villages',
      icon: MapPin,
      enabled: hasPermission('hierarchy:read'),
      hidden: !hasPermission('hierarchy:read'),
    },
    {
      label: t.navGroups,
      to: '/groups',
      icon: UsersRound,
      enabled: hasPermission('groups:read'),
      hidden: !hasPermission('groups:read'),
    },
    {
      label: t.navMembers,
      to: '/members',
      icon: Users,
      enabled: hasPermission('members:read'),
      hidden: !hasPermission('members:read'),
    },
    {
      label: t.navUsers,
      to: '/users',
      icon: Users,
      enabled: hasPermission('users:manage'),
      hidden: !hasPermission('users:manage'),
    },
    {
      label: t.navPendingApprovals,
      to: '/approvals',
      icon: Users,
      enabled: hasPermission('approvals:manage'),
      hidden: !hasPermission('approvals:manage'),
    },
    {
      label: t.navRoleAssignments,
      to: '/role-assignments',
      icon: Users,
      enabled: hasPermission('roles:assign'),
      hidden: !hasPermission('roles:assign'),
    },
    {
      label: t.navMembershipRequests,
      to: '/membership-requests',
      icon: UsersRound,
      enabled: true,
    },
    {
      label: t.navApprovalHistory,
      to: '/approval-history',
      icon: Users,
      enabled: hasPermission('approvals:manage'),
      hidden: !hasPermission('approvals:manage'),
    },
    {
      label: t.navProfile,
      to: '/profile',
      icon: Users,
      enabled: true,
    },
    {
      label: t.navSavings,
      to: '/savings',
      icon: PiggyBank,
      enabled: hasPermission('savings:read'),
      hidden: !hasPermission('savings:read'),
    },
    {
      label: t.navPenalties,
      to: '/penalties',
      icon: AlertTriangle,
      enabled: hasPermission('penalties:read'),
      hidden: !hasPermission('penalties:read'),
    },
    {
      label: t.navBankAccounts,
      to: '/bank-accounts',
      icon: Landmark,
      enabled: hasPermission('banking:read'),
      hidden: !hasPermission('banking:read'),
    },
    {
      label: t.navBankTransactions,
      to: '/bank-transactions',
      icon: Landmark,
      enabled: hasPermission('banking:read'),
      hidden: !hasPermission('banking:read'),
    },
    {
      label: t.navInterest,
      to: '/interest',
      icon: Landmark,
      enabled: hasPermission('banking:read'),
      hidden: !hasPermission('banking:read'),
    },
    {
      label: t.navBankCharges,
      to: '/bank-charges',
      icon: Landmark,
      enabled: hasPermission('banking:read'),
      hidden: !hasPermission('banking:read'),
    },
    {
      label: t.navLoanApps,
      to: '/loan-applications',
      icon: Landmark,
      enabled: hasPermission('loans:apply'),
      hidden: !hasPermission('loans:apply'),
    },
    {
      label: t.navLoanApprovals,
      to: '/loan-approvals',
      icon: Landmark,
      enabled: hasPermission('loans:approve') || hasPermission('loans:disburse'),
      hidden: !hasPermission('loans:approve') && !hasPermission('loans:disburse'),
    },
    {
      label: t.navLoans,
      to: '/loan-repayments',
      icon: Landmark,
      enabled: hasPermission('loans:apply') || hasPermission('loans:repay'),
      hidden: !hasPermission('loans:apply') && !hasPermission('loans:repay'),
    },
    {
      label: t.navReports,
      to: '/reports',
      icon: Building2,
      enabled: hasPermission('reports:read'),
      hidden: !hasPermission('reports:read'),
    },
    {
      label: t.navAuditLogs,
      to: '/audit-logs',
      icon: Users,
      enabled: hasPermission('audit:read'),
      hidden: !hasPermission('audit:read'),
    },
    {
      label: t.navSettings,
      to: '/settings',
      icon: Users,
      enabled: true,
    },
  ];

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="hidden md:flex md:w-64 md:flex-col bg-indigo-950 text-white">
        <div className="px-6 py-5 border-b border-indigo-900">
          <h1 className="text-lg font-bold leading-tight">{t.appTitle}</h1>
          <p className="text-xs text-indigo-300 mt-0.5">{t.appSubtitle}</p>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems
            .filter((item) => !item.hidden)
            .map((item) => {
              const Icon = item.icon;
              const isActive = item.enabled && location.pathname === item.to;
              if (!item.enabled) {
                return (
                  <div
                    key={item.label}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-indigo-300 opacity-60 cursor-not-allowed"
                    title="Available in upcoming phases"
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </div>
                );
              }
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    isActive ? 'bg-indigo-800 text-white' : 'text-indigo-200 hover:bg-indigo-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
        </nav>
        <div className="px-4 py-3 border-t border-indigo-900 text-xs text-indigo-300">
          {t.phaseBadge}
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="md:hidden text-base font-bold text-indigo-950">{t.appTitle}</span>
            <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
              {t.phaseBadge}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {user && (
              <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600">
                <span className="font-medium text-slate-900">{user.fullName}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                  {user.roleName || user.roleCode}
                </span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-slate-500" />
              <select
                aria-label="Language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="text-sm border border-slate-300 rounded-md px-2.5 py-1 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="en">English</option>
                <option value="gu">ગુજરાતી</option>
                <option value="hi">हिन्दी</option>
              </select>
            </div>
            {user && (
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.logout}</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 max-w-6xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
