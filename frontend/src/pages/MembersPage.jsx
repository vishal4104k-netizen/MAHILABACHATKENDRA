import { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, Search, X } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function MembersPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [members, setMembers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [selectedMember, setSelectedMember] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [form, setForm] = useState({
    memberCode: '',
    fullName: '',
    contactNumber: '',
    address: '',
    aadhaarLast4: '',
    groupId: '',
    joiningDate: new Date().toISOString().slice(0, 10),
    isGroupLeader: false,
  });

  const fetchMembers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/members', {
        params: {
          page,
          limit: 15,
          search: search || undefined,
          groupId: groupFilter || undefined,
        },
      });
      setMembers(res.data.data.items || []);
      setPagination(res.data.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load members');
    } finally {
      setLoading(false);
    }
  }, [page, search, groupFilter]);

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  useEffect(() => {
    apiClient
      .get('/groups', { params: { limit: 100 } })
      .then((res) => setGroups(res.data.data.items || []))
      .catch(() => {});
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/members', {
        memberCode: form.memberCode,
        fullName: form.fullName,
        contactNumber: form.contactNumber,
        address: form.address || null,
        aadhaarLast4: form.aadhaarLast4 || null,
        groupId: Number(form.groupId),
        joiningDate: form.joiningDate,
        isGroupLeader: form.isGroupLeader,
      });
      setForm({
        memberCode: '',
        fullName: '',
        contactNumber: '',
        address: '',
        aadhaarLast4: '',
        groupId: '',
        joiningDate: new Date().toISOString().slice(0, 10),
        isGroupLeader: false,
      });
      setShowForm(false);
      fetchMembers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create member');
    }
  };

  const openDetail = async (memberId) => {
    setDetailLoading(true);
    try {
      const res = await apiClient.get(`/members/${memberId}`);
      setSelectedMember(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load member profile');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.navMembers}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{pagination.total} members</p>
        </div>
        {hasPermission('members:write') && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Member</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <input
            type="text"
            required
            placeholder="Member ID (e.g. MEM-001)"
            value={form.memberCode}
            onChange={(e) => setForm({ ...form, memberCode: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            required
            placeholder="Full Name"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            required
            placeholder="Contact Number"
            value={form.contactNumber}
            onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <select
            required
            value={form.groupId}
            onChange={(e) => setForm({ ...form, groupId: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Select Savings Group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.groupCode})
              </option>
            ))}
          </select>
          <input
            type="date"
            required
            value={form.joiningDate}
            onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            maxLength={4}
            placeholder="Aadhaar Last 4 (Optional)"
            value={form.aadhaarLast4}
            onChange={(e) => setForm({ ...form, aadhaarLast4: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            placeholder="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="md:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.isGroupLeader}
              onChange={(e) => setForm({ ...form, isGroupLeader: e.target.checked })}
            />
            <span>Set as Group Leader</span>
          </label>
          <div className="md:col-span-3 flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Save Member
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search by name, ID, or phone..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={groupFilter}
            onChange={(e) => {
              setPage(1);
              setGroupFilter(e.target.value);
            }}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Member ID</th>
                <th className="px-4 py-3">Full Name</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Group</th>
                <th className="px-4 py-3">Monthly Savings</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    Loading...
                  </td>
                </tr>
              ) : members.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    No members found.
                  </td>
                </tr>
              ) : (
                members.map((m) => {
                  const membership = m.memberships?.[0];
                  const group = membership?.group;
                  const monthlyAmount = group?.policies?.[0]?.monthlySavingsAmount;
                  const isLeader = group?.leaderMemberId === m.id;

                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{m.memberCode}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {m.fullName}
                        {isLeader && (
                          <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-amber-100 text-amber-800">
                            Leader
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{m.contactNumber}</td>
                      <td className="px-4 py-3 text-slate-700">{group?.name || '—'}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {monthlyAmount ? `₹${Number(monthlyAmount).toLocaleString('en-IN')}` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            m.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {m.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openDetail(m.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {(selectedMember || detailLoading) && (
        <div className="bg-white rounded-xl border border-indigo-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">
              {detailLoading
                ? 'Loading member profile...'
                : `${selectedMember.member.fullName} (${selectedMember.member.memberCode})`}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedMember(null)}
              className="p-1 rounded hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4 text-slate-500" />
            </button>
          </div>

          {selectedMember && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="text-xs text-slate-500">Total Savings</div>
                <div className="text-lg font-bold text-emerald-700">
                  ₹{Number(selectedMember.summary.totalSavings).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="text-xs text-slate-500">Penalties Charged</div>
                <div className="text-lg font-bold text-slate-800">
                  ₹{Number(selectedMember.summary.totalPenaltyCharged).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="text-xs text-slate-500">Penalties Collected</div>
                <div className="text-lg font-bold text-slate-800">
                  ₹{Number(selectedMember.summary.totalPenaltyCollected).toLocaleString('en-IN')}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                <div className="text-xs text-slate-500">Loans Taken</div>
                <div className="text-lg font-bold text-indigo-700">
                  {selectedMember.member.loans?.length ?? 0}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
