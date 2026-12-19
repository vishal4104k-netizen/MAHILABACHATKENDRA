import { useCallback, useEffect, useState } from 'react';
import { ArrowDownUp, CheckCircle2 } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function BankTransactionsPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [balances, setBalances] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    bankAccountId: '',
    transactionType: 'DEPOSIT',
    amount: '',
    transactionDate: new Date().toISOString().slice(0, 10),
    referenceNumber: '',
    description: '',
  });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [accRes, txRes, balRes] = await Promise.all([
        apiClient.get('/bank/accounts'),
        apiClient.get('/bank/transactions'),
        apiClient.get('/ledger/balances'),
      ]);
      setAccounts(accRes.data.data.items || []);
      setTransactions(txRes.data.data.items || []);
      setBalances(balRes.data.data.balances || null);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load bank transactions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post('/bank/transactions', {
        bankAccountId: Number(form.bankAccountId),
        transactionType: form.transactionType,
        amount: Number(form.amount),
        transactionDate: form.transactionDate,
        referenceNumber: form.referenceNumber || null,
        description: form.description || null,
      });
      setMessage(res.data.message);
      setShowForm(false);
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Transaction failed');
    }
  };

  const handleReconcile = async (id) => {
    try {
      await apiClient.patch(`/bank/transactions/${id}/reconcile`);
      setMessage('Transaction marked as reconciled.');
      fetchAll();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reconcile');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navBankTransactions}</h2>
        {hasPermission('banking:write') && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
          >
            <ArrowDownUp className="w-4 h-4" />
            <span>Record Deposit / Withdrawal</span>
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

      {balances && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            ['CASH_BALANCE', 'Cash Balance'],
            ['BANK_BALANCE', 'Bank Balance'],
            ['MEMBER_SAVINGS_LIABILITY', 'Member Savings'],
            ['OUTSTANDING_LOAN_PRINCIPAL', 'Loan Principal'],
          ].map(([key, label]) => (
            <div key={key} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
              <div className="text-xs text-slate-500">{label}</div>
              <div className="text-lg font-bold text-slate-900 mt-1">
                ₹{Number(balances[key]?.balance || 0).toLocaleString('en-IN')}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSubmit}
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
                {a.bankName} ({a.accountNumber}) - {a.group?.name}
              </option>
            ))}
          </select>
          <select
            value={form.transactionType}
            onChange={(e) => setForm({ ...form, transactionType: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="DEPOSIT">Deposit (Cash → Bank)</option>
            <option value="WITHDRAWAL">Withdrawal (Bank → Cash)</option>
          </select>
          <input
            type="number"
            step="0.01"
            min="1"
            required
            placeholder="Amount (₹)"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="date"
            required
            value={form.transactionDate}
            onChange={(e) => setForm({ ...form, transactionDate: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            placeholder="Reference / Slip No."
            value={form.referenceNumber}
            onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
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
              Submit Transaction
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
              <th className="px-4 py-3">Bank Account</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Reference</th>
              <th className="px-4 py-3">Reconciled</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : transactions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No bank transactions recorded yet.
                </td>
              </tr>
            ) : (
              transactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-600">
                    {new Date(tx.transactionDate).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {tx.bankAccount?.bankName} ({tx.bankAccount?.accountNumber})
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700">
                      {tx.transactionType}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    ₹{Number(tx.amount).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{tx.referenceNumber || '—'}</td>
                  <td className="px-4 py-3">
                    {tx.isReconciled ? (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Reconciled
                      </span>
                    ) : (
                      hasPermission('banking:write') && (
                        <button
                          type="button"
                          onClick={() => handleReconcile(tx.id)}
                          className="text-xs px-2 py-1 rounded border border-slate-300 hover:bg-slate-100 cursor-pointer"
                        >
                          Reconcile
                        </button>
                      )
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
