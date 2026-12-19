import { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function GroupsPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [groups, setGroups] = useState([]);
  const [villages, setVillages] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    groupCode: '',
    name: '',
    villageId: '',
    registrationDate: new Date().toISOString().slice(0, 10),
    monthlySavingsAmount: '1000',
    monthlyDueDay: '10',
    penaltyType: 'FIXED',
    penaltyAmount: '50',
    penaltyRate: '0',
    gracePeriodDays: '5',
    maxPenaltyAmount: '500',
    minSavingsMonthsForLoan: '12',
    maxLoanMultiplier: '3',
  });

  const fetchGroups = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/groups', { params: { search: search || undefined } });
      setGroups(res.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load groups');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  useEffect(() => {
    apiClient
      .get('/villages', { params: { limit: 100 } })
      .then((res) => setVillages(res.data.data.items || []))
      .catch(() => {});
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/groups', {
        groupCode: form.groupCode,
        name: form.name,
        villageId: Number(form.villageId),
        registrationDate: form.registrationDate,
        policy: {
          monthlySavingsAmount: Number(form.monthlySavingsAmount),
          monthlyDueDay: Number(form.monthlyDueDay),
          penaltyType: form.penaltyType,
          penaltyAmount: Number(form.penaltyAmount),
          penaltyRate: Number(form.penaltyRate),
          gracePeriodDays: Number(form.gracePeriodDays),
          maxPenaltyAmount: form.maxPenaltyAmount ? Number(form.maxPenaltyAmount) : null,
          minSavingsMonthsForLoan: Number(form.minSavingsMonthsForLoan),
          maxLoanMultiplier: Number(form.maxLoanMultiplier),
        },
      });
      setShowForm(false);
      fetchGroups();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create group');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navGroups}</h2>
        {hasPermission('groups:write') && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Savings Group</span>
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
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
        >
          <h3 className="text-sm font-semibold text-slate-800">Group Details & Financial Policy</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <input
              type="text"
              required
              placeholder="Group Code (e.g. GMBK-001)"
              value={form.groupCode}
              onChange={(e) => setForm({ ...form, groupCode: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Group Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <select
              required
              value={form.villageId}
              onChange={(e) => setForm({ ...form, villageId: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select Village</option>
              {villages.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.taluka?.name})
                </option>
              ))}
            </select>
            <input
              type="date"
              required
              value={form.registrationDate}
              onChange={(e) => setForm({ ...form, registrationDate: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div>
              <label className="block text-xs text-slate-600 mb-1">Monthly Savings (₹)</label>
              <input
                type="number"
                required
                min="1"
                value={form.monthlySavingsAmount}
                onChange={(e) => setForm({ ...form, monthlySavingsAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Due Day (1–28)</label>
              <input
                type="number"
                required
                min="1"
                max="28"
                value={form.monthlyDueDay}
                onChange={(e) => setForm({ ...form, monthlyDueDay: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Penalty Type</label>
              <select
                value={form.penaltyType}
                onChange={(e) => setForm({ ...form, penaltyType: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="FIXED">Fixed</option>
                <option value="DAILY">Daily</option>
                <option value="PERCENTAGE">Percentage</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Penalty Amount (₹)</label>
              <input
                type="number"
                min="0"
                value={form.penaltyAmount}
                onChange={(e) => setForm({ ...form, penaltyAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Grace Period (Days)</label>
              <input
                type="number"
                min="0"
                value={form.gracePeriodDays}
                onChange={(e) => setForm({ ...form, gracePeriodDays: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">Min Savings Months (Loan)</label>
              <input
                type="number"
                min="0"
                value={form.minSavingsMonthsForLoan}
                onChange={(e) => setForm({ ...form, minSavingsMonthsForLoan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Create Group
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
        <div className="p-4 border-b border-slate-200">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search groups by name or code..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Group Name</th>
                <th className="px-4 py-3">Village / Taluka / District</th>
                <th className="px-4 py-3">Monthly Savings</th>
                <th className="px-4 py-3">Members</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Loading...
                  </td>
                </tr>
              ) : groups.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No groups found.
                  </td>
                </tr>
              ) : (
                groups.map((g) => {
                  const policy = g.policies?.[0];
                  return (
                    <tr key={g.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">{g.groupCode}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{g.name}</td>
                      <td className="px-4 py-3 text-slate-600 text-xs">
                        {g.village?.name} / {g.village?.taluka?.name} /{' '}
                        {g.village?.taluka?.district?.name}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {policy ? `₹${Number(policy.monthlySavingsAmount).toLocaleString('en-IN')}` : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{g._count?.memberships ?? 0}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            g.status === 'ACTIVE'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {g.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
