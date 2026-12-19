import { useCallback, useEffect, useState } from 'react';
import { Check, Eye, Info, X } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

const ROLE_HIERARCHY = {
  SUPER_ADMIN: ['DISTRICT_MANAGER', 'TALUKA_MANAGER', 'VILLAGE_AGENT', 'GROUP_LEADER', 'MEMBER'],
  DISTRICT_MANAGER: ['TALUKA_MANAGER', 'VILLAGE_AGENT', 'GROUP_LEADER', 'MEMBER'],
  TALUKA_MANAGER: ['VILLAGE_AGENT', 'GROUP_LEADER', 'MEMBER'],
  VILLAGE_AGENT: ['GROUP_LEADER', 'MEMBER'],
  GROUP_LEADER: ['MEMBER'],
};

export default function PendingApprovalsPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [detailUser, setDetailUser] = useState(null);
  const [approvingUser, setApprovingUser] = useState(null);
  const [approveForm, setApproveForm] = useState({
    roleCode: 'MEMBER',
    groupId: '',
    reason: '',
  });

  const allowedRoles = ROLE_HIERARCHY[user?.roleCode] || [];

  const fetchPending = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/approvals/pending');
      setItems(res.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load pending approvals');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPending();
    apiClient.get('/groups', { params: { limit: 100 } }).then((r) => setGroups(r.data.data.items || [])).catch(() => {});
  }, [fetchPending]);

  const openApproveModal = (applicant) => {
    setApprovingUser(applicant);
    setApproveForm({
      roleCode: allowedRoles[allowedRoles.length - 1] || 'MEMBER',
      groupId: applicant.requestedGroupId ? String(applicant.requestedGroupId) : '',
      reason: 'Verified identity and location',
    });
  };

  const confirmApprove = async (e) => {
    e.preventDefault();
    if (!approvingUser) return;
    if (!window.confirm(`Confirm approving ${approvingUser.fullName} as ${approveForm.roleCode}?`)) {
      return;
    }
    setError('');
    setMessage('');
    try {
      await apiClient.post(`/approvals/${approvingUser.id}/approve`, {
        roleCode: approveForm.roleCode,
        groupId: approveForm.groupId ? Number(approveForm.groupId) : null,
        reason: approveForm.reason,
      });
      setMessage(`Approved ${approvingUser.fullName}`);
      setApprovingUser(null);
      fetchPending();
    } catch (err) {
      setError(err.response?.data?.message || 'Approval failed');
    }
  };

  const handleReject = async (applicant) => {
    const reason = window.prompt(`Enter rejection reason for ${applicant.fullName}:`);
    if (!reason) return;
    setError('');
    setMessage('');
    try {
      await apiClient.post(`/approvals/${applicant.id}/reject`, { reason });
      setMessage(`Rejected ${applicant.fullName}`);
      fetchPending();
    } catch (err) {
      setError(err.response?.data?.message || 'Rejection failed');
    }
  };

  const handleRequestInfo = async (applicant) => {
    const notes = window.prompt(`Specify additional information needed from ${applicant.fullName}:`);
    if (!notes) return;
    setError('');
    setMessage('');
    try {
      await apiClient.post(`/approvals/${applicant.id}/request-information`, { notes });
      setMessage(`Requested information from ${applicant.fullName}`);
      fetchPending();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to request information');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-slate-900">{t.navPendingApprovals}</h2>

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

      {approvingUser && (
        <form
          onSubmit={confirmApprove}
          className="bg-white rounded-xl border border-indigo-200 p-5 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <div className="md:col-span-3 text-sm font-semibold text-slate-900">
            Approve Applicant: {approvingUser.fullName} ({approvingUser.phone})
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Assign Role</label>
            <select
              value={approveForm.roleCode}
              onChange={(e) => setApproveForm({ ...approveForm, roleCode: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {allowedRoles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Assign Group (if applicable)</label>
            <select
              value={approveForm.groupId}
              onChange={(e) => setApproveForm({ ...approveForm, groupId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">None</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.groupCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Approval Reason</label>
            <input
              type="text"
              required
              value={approveForm.reason}
              onChange={(e) => setApproveForm({ ...approveForm, reason: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="md:col-span-3 flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium cursor-pointer"
            >
              Confirm Approval
            </button>
            <button
              type="button"
              onClick={() => setApprovingUser(null)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {detailUser && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm text-xs space-y-1">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-bold text-slate-900">Applicant Details</span>
            <button type="button" onClick={() => setDetailUser(null)} className="text-slate-500 cursor-pointer">
              Close
            </button>
          </div>
          <div>Name: {detailUser.fullName}</div>
          <div>Mobile: {detailUser.phone}</div>
          <div>Email: {detailUser.email || '—'}</div>
          <div>Address: {detailUser.address || '—'}</div>
          <div>
            Location: {detailUser.village?.name}, {detailUser.taluka?.name},{' '}
            {detailUser.district?.name}
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Applicant</th>
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Requested Group</th>
              <th className="px-4 py-3">Registered</th>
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
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No pending approvals in your authorized scope.
                </td>
              </tr>
            ) : (
              items.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{u.fullName}</div>
                    <div className="text-xs text-slate-500">{u.phone}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {u.village?.name}, {u.taluka?.name}, {u.district?.name}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {u.membershipRequests?.[0]?.group?.name || (u.requestedGroupId ? `Group #${u.requestedGroupId}` : '—')}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {new Date(u.createdAt).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800">
                      {u.approvalStatus}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setDetailUser(u)}
                      className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-slate-300 text-slate-700 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" /> Details
                    </button>
                    <button
                      type="button"
                      onClick={() => openApproveModal(u)}
                      className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRequestInfo(u)}
                      className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer"
                    >
                      <Info className="w-3.5 h-3.5" /> Info
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(u)}
                      className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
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
