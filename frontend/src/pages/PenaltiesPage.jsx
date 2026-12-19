import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function PenaltiesPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [groups, setGroups] = useState([]);
  const [groupId, setGroupId] = useState('');
  const [penalties, setPenalties] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/groups', { params: { limit: 100 } })
      .then((res) => {
        const list = res.data.data.items || [];
        setGroups(list);
        if (list.length > 0) setGroupId(String(list[0].id));
      })
      .catch(() => {});
  }, []);

  const fetchPenalties = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/penalties', {
        params: { groupId: groupId || undefined },
      });
      setPenalties(res.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load penalties');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    fetchPenalties();
  }, [fetchPenalties]);

  const handleAssess = async () => {
    if (!groupId) return;
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post('/penalties/assess', { groupId: Number(groupId) });
      setMessage(res.data.message);
      fetchPenalties();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to assess penalties');
    }
  };

  const handleCollect = async (p) => {
    const remaining = Math.max(
      0,
      Number(p.amountCharged) - Number(p.amountCollected) - Number(p.amountWaived)
    );
    if (remaining <= 0) return;
    try {
      await apiClient.post(`/penalties/${p.id}/collect`, {
        amount: remaining,
        paymentDate: new Date().toISOString().slice(0, 10),
        paymentMethod: 'CASH',
      });
      setMessage('Penalty collected.');
      fetchPenalties();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to collect penalty');
    }
  };

  const handleWaive = async (p) => {
    const remaining = Math.max(
      0,
      Number(p.amountCharged) - Number(p.amountCollected) - Number(p.amountWaived)
    );
    if (remaining <= 0) return;
    const reason = window.prompt('Enter authorized waiver reason:');
    if (!reason) return;
    try {
      await apiClient.post(`/penalties/${p.id}/waive`, {
        amountWaived: remaining,
        waiverReason: reason,
      });
      setMessage('Penalty waived.');
      fetchPenalties();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to waive penalty');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navPenalties}</h2>
        {hasPermission('penalties:write') && (
          <button
            type="button"
            disabled={!groupId}
            onClick={handleAssess}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
          >
            <AlertTriangle className="w-4 h-4" />
            <span>Assess Overdue Penalties</span>
          </button>
        )}
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        <select
          value={groupId}
          onChange={(e) => setGroupId(e.target.value)}
          className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Authorized Groups</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name} ({g.groupCode})
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Charged</th>
              <th className="px-4 py-3">Collected</th>
              <th className="px-4 py-3">Waived</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : penalties.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No penalties found.
                </td>
              </tr>
            ) : (
              penalties.map((p) => {
                const remaining = Math.max(
                  0,
                  Number(p.amountCharged) - Number(p.amountCollected) - Number(p.amountWaived)
                );
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {p.member?.fullName}
                      <div className="text-xs text-slate-500">{p.reason}</div>
                    </td>
                    <td className="px-4 py-3">₹{Number(p.amountCharged).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-emerald-700">
                      ₹{Number(p.amountCollected).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      ₹{Number(p.amountWaived).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
                        {p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {remaining > 0 && hasPermission('penalties:write') && (
                        <button
                          type="button"
                          onClick={() => handleCollect(p)}
                          className="text-xs px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                        >
                          Collect ₹{remaining}
                        </button>
                      )}
                      {remaining > 0 && hasPermission('penalties:waive') && (
                        <button
                          type="button"
                          onClick={() => handleWaive(p)}
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Waive
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
