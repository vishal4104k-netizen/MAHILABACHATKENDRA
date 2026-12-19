import { useCallback, useEffect, useState } from 'react';
import { Plus, Receipt } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

const CATEGORIES = [
  'SMS_CHARGE',
  'MAINTENANCE_CHARGE',
  'TRANSFER_CHARGE',
  'TAX',
  'OTHER_BANK_FEE',
  'OPERATIONAL',
];

export default function BankChargesPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [groups, setGroups] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [charges, setCharges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    groupId: '',
    bankAccountId: '',
    category: 'SMS_CHARGE',
    amount: '',
    expenseDate: new Date().toISOString().slice(0, 10),
    description: '',
    referenceNumber: '',
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [grpRes, accRes, chgRes] = await Promise.all([
        apiClient.get('/groups', { params: { limit: 100 } }),
        apiClient.get('/bank/accounts'),
        apiClient.get('/bank/charges'),
      ]);
      setGroups(grpRes.data.data.items || []);
      setAccounts(accRes.data.data.items || []);
      setCharges(chgRes.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load bank charges');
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
      const res = await apiClient.post('/bank/charges', {
        groupId: Number(form.groupId),
        bankAccountId: form.bankAccountId ? Number(form.bankAccountId) : null,
        category: form.category,
        amount: Number(form.amount),
        expenseDate: form.expenseDate,
        description: form.description || null,
        referenceNumber: form.referenceNumber || null,
      });
      setMessage(res.data.message);
      setShowForm(false);
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to record charge');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navBankCharges}</h2>
        {hasPermission('banking:write') && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Record Bank Charge</span>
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
            value={form.groupId}
            onChange={(e) => setForm({ ...form, groupId: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Select Group</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
          <select
            value={form.bankAccountId}
            onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Cash Expense (No Bank A/C)</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.bankName} ({a.accountNumber})
              </option>
            ))}
          </select>
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            placeholder="Amount (₹)"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            required
            value={form.expenseDate}
            onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            placeholder="Description"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div className="md:col-span-3 flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Save Charge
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
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Group</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Description</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : charges.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No bank charges recorded.
                </td>
              </tr>
            ) : (
              charges.map((ch) => (
                <tr key={ch.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-600">
                    {new Date(ch.expenseDate).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{ch.group?.name}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-rose-50 text-rose-700">
                      {ch.category}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {ch.bankAccount ? `${ch.bankAccount.bankName} (${ch.bankAccount.accountNumber})` : 'Cash'}
                  </td>
                  <td className="px-4 py-3 font-medium text-rose-700">
                    ₹{Number(ch.amount).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{ch.description || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
