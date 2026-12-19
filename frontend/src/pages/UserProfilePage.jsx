import { useEffect, useState } from 'react';
import { Bell, User } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function UserProfilePage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    apiClient
      .get('/auth/me')
      .then((res) => setNotifications(res.data.data.notifications || []))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6 max-w-3xl">
      <h2 className="text-xl font-bold text-slate-900">{t.navProfile}</h2>

      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <User className="w-4 h-4 text-indigo-600" />
          <span>Personal & Role Information</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-xs text-slate-500 block">Full Name</span>
            <span className="font-medium">{user?.fullName}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Mobile</span>
            <span className="font-medium">{user?.phone || '—'}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Email</span>
            <span className="font-medium">{user?.email || '—'}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Role</span>
            <span className="font-medium text-indigo-700">{user?.roleName || user?.roleCode}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Approval Status</span>
            <span className="font-medium">{user?.approvalStatus}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">Address</span>
            <span className="font-medium">{user?.address || '—'}</span>
          </div>
        </div>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-3">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <Bell className="w-4 h-4 text-indigo-600" />
          <span>Recent Notifications</span>
        </div>
        {notifications.length === 0 ? (
          <p className="text-xs text-slate-500">No notifications yet.</p>
        ) : (
          <ul className="space-y-2">
            {notifications.map((n) => (
              <li key={n.id} className="p-3 rounded-lg bg-slate-50 border border-slate-100 text-xs">
                <div className="font-semibold text-slate-900">{n.title}</div>
                <div className="text-slate-600">{n.message}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
