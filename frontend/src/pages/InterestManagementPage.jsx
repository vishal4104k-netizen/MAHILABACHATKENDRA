import { useCallback, useEffect, useState } from 'react';
import { Percent, Plus, Share2 } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function InterestManagementPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [credits, setCredits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    bankAccountId: '',
    periodStart: today,
    periodEnd: today,
    actualInterestCredited: '',
    isEstimated: false,
    creditedDate: today,
    referenceNumber: '',
    notes: '',
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [accRes, intRes] = await Promise.all([
        apiClient.get('/bank/accounts'),
        apiClient.get('/bank/interest'),
      ]);
      setAccounts(accRes.data.data.items || []);
      setCredits(intRes.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load interest records');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post('/bank/interest', {
        ...form,
        bankAccountId: Number(form.bankAccountId),
        actualInterestCredited: Number(form.actualInterestCredited),
        referenceNumber: form.referenceNumber || null,
        notes: form.notes || null,
      });
      setMessage(res.data.message);
      setShowForm(false);
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to record interest');
    }
  };

  const handleAllocate = async (id) => {
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post(`/bank/interest/${id}/allocate`, {
        allocationMethod: 'PROPORTIONAL_SAVINGS',
      });
      setMessage(res.data.message);
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to allocate interest');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navInterest}</h2>
        {hasPermission('banking:write') && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Record Bank Interest</span>
          </button>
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

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <select
            required
            value={form.bankAccountId}
            onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Select Bank Account</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.bankName} ({a.accountNumber})
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            placeholder="Interest Amount (₹)"
            value={form.actualInterestCredited}
            onChange={(e) => setForm({ ...form, actualInterestCredited: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            required
            value={form.creditedDate}
            onChange={(e) => setForm({ ...form, creditedDate: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div>
            <label className="block text-xs text-slate-600 mb-1">Period Start</label>
            <input
              type="date"
              required
              value={form.periodStart}
              onChange={(e) => setForm({ ...form, periodStart: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Period End</label>
            <input
              type="date"
              required
              value={form.periodEnd}
              onChange={(e) => setForm({ ...form, periodEnd: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-xs text-slate-700 pb-2">
              <input
                type="checkbox"
                checked={form.isEstimated}
                onChange={(e) => setForm({ ...form, isEstimated: e.target.checked })}
              />
              <span>Estimated only (do not post to bank balance)</span>
            </label>
          </div>
          <div className="md:col-span-3 flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Save Interest Record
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

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Credited Date</th>
              <th className="px-4 py-3">Bank Account</th>
              <th className="px-4 py-3">Period</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3 text-right">Allocation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : credits.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No interest records found.
                </td>
              </tr>
            ) : (
              credits.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-600">
                    {new Date(c.creditedDate).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {c.bankAccount?.bankName} ({c.bankAccount?.accountNumber})
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {new Date(c.periodStart).toLocaleDateString('en-IN')} –{' '}
                    {new Date(c.periodEnd).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3 font-medium text-emerald-700">
                    ₹{Number(c.actualInterestCredited).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3">
                    {c.isEstimated ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-800">
                        Estimated
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700">
                        Actual Credit
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!c.isEstimated &&
                      (c._count?.allocations > 0 ? (
                        <span className="text-xs text-slate-500">
                          Allocated ({c._count.allocations})
                        </span>
                      ) : (
                        hasPermission('banking:write') && (
                          <button
                            type="button"
                            onClick={() => handleAllocate(c.id)}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" /> Allocate
                          </button>
                        )
                      ))}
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
