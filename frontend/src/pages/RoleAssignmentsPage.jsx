import { useCallback, useEffect, useState } from 'react';
import { ShieldOff, UserCog } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

const ASSIGNABLE_ROLES = {
  SUPER_ADMIN: ['SUPER_ADMIN', 'DISTRICT_MANAGER', 'TALUKA_MANAGER', 'VILLAGE_AGENT', 'GROUP_LEADER', 'MEMBER'],
  DISTRICT_MANAGER: ['TALUKA_MANAGER', 'VILLAGE_AGENT', 'GROUP_LEADER', 'MEMBER'],
  TALUKA_MANAGER: ['VILLAGE_AGENT', 'GROUP_LEADER', 'MEMBER'],
  VILLAGE_AGENT: ['GROUP_LEADER', 'MEMBER'],
  GROUP_LEADER: ['MEMBER'],
};

export default function RoleAssignmentsPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [assignments, setAssignments] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    userId: '',
    roleCode: 'MEMBER',
    reason: '',
  });

  const allowedRoles = ASSIGNABLE_ROLES[user?.roleCode] || [];

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [aRes, uRes] = await Promise.all([
        apiClient.get('/role-assignments'),
        apiClient.get('/users', { params: { limit: 100 } }).catch(() => ({ data: { data: { items: [] } } })),
      ]);
      setAssignments(aRes.data.data.items || []);
      setUsers(uRes.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load role assignments');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleAssign = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiClient.post('/role-assignments', {
        userId: Number(form.userId),
        roleCode: form.roleCode,
        reason: form.reason,
      });
      setMessage('Role assigned successfully.');
      setShowForm(false);
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Role assignment failed');
    }
  };

  const handleRevoke = async (id) => {
    const revokeReason = window.prompt('Enter reason for revoking this role:');
    if (!revokeReason) return;
    setError('');
    setMessage('');
    try {
      await apiClient.patch(`/role-assignments/${id}/revoke`, { revokeReason });
      setMessage('Role assignment revoked.');
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Revoke failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navRoleAssignments}</h2>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
        >
          <UserCog className="w-4 h-4" />
          <span>Assign Subordinate Role</span>
        </button>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleAssign}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <select
            required
            value={form.userId}
            onChange={(e) => setForm({ ...form, userId: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Select User</option>
            {users
              .filter((u) => u.id !== user?.id)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.phone || u.email})
                </option>
              ))}
          </select>
          <select
            value={form.roleCode}
            onChange={(e) => setForm({ ...form, roleCode: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {allowedRoles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Assignment Reason"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div className="md:col-span-3 flex gap-2">
            <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm cursor-pointer">
              Assign Role
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Assigned Role</th>
              <th className="px-4 py-3">Assigned By</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">Loading...</td>
              </tr>
            ) : assignments.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">No role assignments found.</td>
              </tr>
            ) : (
              assignments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {a.user?.fullName}
                    <div className="text-xs text-slate-500">{a.user?.phone || a.user?.email}</div>
                  </td>
                  <td className="px-4 py-3">{a.role?.name}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{a.assignedBy?.fullName}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{a.reason || '—'}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        a.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {a.status === 'ACTIVE' && (
                      <button
                        type="button"
                        onClick={() => handleRevoke(a.id)}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        <ShieldOff className="w-3.5 h-3.5" /> Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
