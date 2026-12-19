import { useCallback, useEffect, useState } from 'react';
import { Check, KeyRound, X } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function MembershipRequestsPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [requests, setRequests] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const reqRes = await apiClient.get('/membership-requests');
      setRequests(reqRes.data.data.items || []);

      if (hasPermission('memberships:manage')) {
        const [invRes, grpRes] = await Promise.all([
          apiClient.get('/membership-requests/invitations'),
          apiClient.get('/groups', { params: { limit: 100 } }),
        ]);
        setInvitations(invRes.data.data.items || []);
        const grpList = grpRes.data.data.items || [];
        setGroups(grpList);
        if (grpList.length > 0 && !selectedGroupId) {
          setSelectedGroupId(String(grpList[0].id));
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load membership requests');
    } finally {
      setLoading(false);
    }
  }, [hasPermission, selectedGroupId]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleApprove = async (id) => {
    setError('');
    setMessage('');
    try {
      await apiClient.post(`/membership-requests/${id}/approve`);
      setMessage('Membership approved.');
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Approval failed');
    }
  };

  const handleReject = async (id) => {
    const rejectionReason = window.prompt('Enter rejection reason:');
    if (!rejectionReason) return;
    setError('');
    setMessage('');
    try {
      await apiClient.post(`/membership-requests/${id}/reject`, { rejectionReason });
      setMessage('Membership request rejected.');
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Rejection failed');
    }
  };

  const generateInvite = async () => {
    if (!selectedGroupId) return;
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post('/membership-requests/invitations', {
        groupId: Number(selectedGroupId),
        maxUses: 25,
      });
      setMessage(`Invitation Code Created: ${res.data.data.invitation.code}`);
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate invitation code');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navMembershipRequests}</h2>
        {hasPermission('memberships:manage') && groups.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={generateInvite}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Generate Invite Code</span>
            </button>
          </div>
        )}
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

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Applicant</th>
              <th className="px-4 py-3">Group</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">Loading...</td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-500">No membership requests found.</td>
              </tr>
            ) : (
              requests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {r.user?.fullName}
                    <div className="text-xs text-slate-500">{r.user?.phone}</div>
                  </td>
                  <td className="px-4 py-3">{r.group?.name}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{r.requestType}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {r.status === 'PENDING' && hasPermission('memberships:manage') && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleApprove(r.id)}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReject(r.id)}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-rose-50 text-rose-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {invitations.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Active Group Invitation Codes</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {invitations.map((inv) => (
              <div key={inv.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <div className="font-mono font-bold text-indigo-700">{inv.code}</div>
                <div className="text-slate-700">{inv.group?.name}</div>
                <div className="text-slate-500">
                  Uses: {inv.usedCount} / {inv.maxUses}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
