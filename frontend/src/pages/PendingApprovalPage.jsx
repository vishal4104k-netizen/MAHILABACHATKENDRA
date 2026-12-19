import { useEffect, useState } from 'react';
import { Clock, LogOut } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function PendingApprovalPage() {
  const { user, logout, refreshProfile } = useAuth();
  const { t } = useLanguage();
  const [info, setInfo] = useState(null);

  useEffect(() => {
    refreshProfile();
    apiClient
      .get('/auth/me')
      .then((res) => setInfo(res.data.data))
      .catch(() => {});
  }, [refreshProfile]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 px-4">
      <div className="w-full max-w-lg bg-white rounded-2xl border border-amber-200 shadow-sm p-8 space-y-4 text-center">
        <Clock className="w-12 h-12 text-amber-500 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">{t.pendingApprovalTitle}</h2>
        <p className="text-sm text-slate-600">{t.pendingApprovalMessage}</p>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-left text-xs space-y-1">
          <div>
            <span className="font-semibold">Name:</span> {user?.fullName}
          </div>
          <div>
            <span className="font-semibold">Mobile:</span> {user?.phone || '—'}
          </div>
          <div>
            <span className="font-semibold">Approval Status:</span>{' '}
            <span className="font-semibold text-amber-700">{user?.approvalStatus}</span>
          </div>
          {info?.latestApproval?.notes && (
            <div className="pt-1 text-rose-700">
              <span className="font-semibold">Reviewer Note:</span> {info.latestApproval.notes}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm hover:bg-slate-50 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>{t.logout}</span>
        </button>
      </div>
    </div>
  );
}
