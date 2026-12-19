import { useCallback, useEffect, useState } from 'react';
import { CalendarPlus, CheckCircle2, IndianRupee } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function MonthlySavingsPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const now = new Date();

  const [groups, setGroups] = useState([]);
  const [groupId, setGroupId] = useState('');
  const [dueMonth, setDueMonth] = useState(String(now.getMonth() + 1));
  const [dueYear, setDueYear] = useState(String(now.getFullYear()));
  const [dues, setDues] = useState([]);
  const [payments, setPayments] = useState([]);
  const [tab, setTab] = useState('dues');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [payingDue, setPayingDue] = useState(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    paymentDate: now.toISOString().slice(0, 10),
    paymentMethod: 'CASH',
    referenceNumber: '',
  });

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

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        groupId: groupId || undefined,
        dueMonth: dueMonth || undefined,
        dueYear: dueYear || undefined,
      };
      const [duesRes, payRes] = await Promise.all([
        apiClient.get('/savings/dues', { params }),
        apiClient.get('/savings/payments', { params: { groupId: groupId || undefined } }),
      ]);
      setDues(duesRes.data.data.items || []);
      setPayments(payRes.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load savings records');
    } finally {
      setLoading(false);
    }
  }, [groupId, dueMonth, dueYear]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleGenerateDues = async () => {
    if (!groupId) return;
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post('/savings/dues/generate', {
        groupId: Number(groupId),
        dueMonth: Number(dueMonth),
        dueYear: Number(dueYear),
      });
      setMessage(res.data.message);
      fetchData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate dues');
    }
  };

  const startPayment = (due) => {
    const remaining = Math.max(0, Number(due.amountDue) - Number(due.amountPaid));
    setPayingDue(due);
    setPayForm({
      amount: String(remaining),
      paymentDate: new Date().toISOString().slice(0, 10),
      paymentMethod: 'CASH',
      referenceNumber: '',
    });
  };

  const submitPayment = async (e) => {
    e.preventDefault();
    if (!payingDue) return;
    setError('');
    setMessage('');
    try {
      const idempotencyKey = `SAV-${payingDue.id}-${Date.now()}`;
      const res = await apiClient.post('/savings/payments', {
        savingsDueId: payingDue.id,
        amount: Number(payForm.amount),
        paymentDate: payForm.paymentDate,
        paymentMethod: payForm.paymentMethod,
        referenceNumber: payForm.referenceNumber || null,
        idempotencyKey,
      });
      const receiptNo = res.data.data?.receipt?.receiptNumber;
      setMessage(`Payment recorded. Receipt: ${receiptNo}`);
      setPayingDue(null);
      fetchData();
    } catch (err) {
      setError(err.response?.data?.message || 'Payment failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navSavings}</h2>
        {hasPermission('savings:write') && (
          <button
            type="button"
            disabled={!groupId}
            onClick={handleGenerateDues}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Generate Monthly Dues</span>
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

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-wrap gap-3 items-center">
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
        <select
          value={dueMonth}
          onChange={(e) => setDueMonth(e.target.value)}
          className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
        >
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
            <option key={m} value={m}>
              Month {m}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={dueYear}
          onChange={(e) => setDueYear(e.target.value)}
          className="w-24 px-3 py-1.5 text-sm border border-slate-300 rounded-lg"
        />
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => setTab('dues')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              tab === 'dues' ? 'bg-indigo-100 text-indigo-800' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Monthly Dues ({dues.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              tab === 'payments'
                ? 'bg-indigo-100 text-indigo-800'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Payments & Receipts ({payments.length})
          </button>
        </div>
      </div>

      {payingDue && (
        <form
          onSubmit={submitPayment}
          className="bg-white rounded-xl border border-indigo-200 p-5 shadow-sm grid grid-cols-1 md:grid-cols-5 gap-4"
        >
          <div className="md:col-span-5 text-sm font-semibold text-slate-900">
            Record Savings Payment for {payingDue.member?.fullName} ({payingDue.dueMonth}/
            {payingDue.dueYear})
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Amount (₹)</label>
            <input
              type="number"
              step="0.01"
              required
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Payment Date</label>
            <input
              type="date"
              required
              value={payForm.paymentDate}
              onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Method</label>
            <select
              value={payForm.paymentMethod}
              onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CHEQUE">Cheque</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-600 mb-1">Reference</label>
            <input
              type="text"
              value={payForm.referenceNumber}
              onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setPayingDue(null)}
              className="px-3 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {tab === 'dues' ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Group</th>
                <th className="px-4 py-3">Due</th>
                <th className="px-4 py-3">Paid</th>
                <th className="px-4 py-3">Outstanding</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    Loading...
                  </td>
                </tr>
              ) : dues.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                    No monthly dues found for selection.
                  </td>
                </tr>
              ) : (
                dues.map((d) => {
                  const outstanding = Math.max(0, Number(d.amountDue) - Number(d.amountPaid));
                  return (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {d.member?.fullName}{' '}
                        <span className="text-xs text-slate-500">({d.member?.memberCode})</span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{d.group?.name}</td>
                      <td className="px-4 py-3">₹{Number(d.amountDue).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-emerald-700">
                        ₹{Number(d.amountPaid).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 font-medium">
                        ₹{outstanding.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            d.status === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700'
                              : d.status === 'OVERDUE'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {d.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {hasPermission('savings:write') && outstanding > 0 && (
                          <button
                            type="button"
                            onClick={() => startPayment(d)}
                            className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                          >
                            <IndianRupee className="w-3.5 h-3.5" /> Pay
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
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Receipt No</th>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs text-indigo-700">
                    {p.receipt?.receiptNumber || '—'}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{p.member?.fullName}</td>
                  <td className="px-4 py-3 font-medium text-emerald-700">
                    ₹{Number(p.amount).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{p.paymentMethod}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {new Date(p.paymentDate).toLocaleDateString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
