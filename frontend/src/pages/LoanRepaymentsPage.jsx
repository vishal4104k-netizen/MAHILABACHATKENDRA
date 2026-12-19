import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, IndianRupee } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function LoanRepaymentsPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [loans, setLoans] = useState([]);
  const [selectedLoan, setSelectedLoan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const [repayForm, setRepayForm] = useState({
    scheduleId: '',
    principalComponent: '',
    interestComponent: '',
    penaltyComponent: '0',
    paymentDate: new Date().toISOString().slice(0, 10),
    paymentMethod: 'CASH',
    referenceNumber: '',
  });

  const fetchLoans = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/loans');
      setLoans(res.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load loans');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLoans();
  }, [fetchLoans]);

  const openLoan = async (loanId) => {
    setError('');
    try {
      const res = await apiClient.get(`/loans/${loanId}`);
      const loan = res.data.data.loan;
      setSelectedLoan(loan);

      const nextInstallment = loan.schedules?.find((s) => s.status !== 'PAID');
      if (nextInstallment) {
        const remP = Math.max(0, Number(nextInstallment.principalDue) - Number(nextInstallment.principalPaid));
        const remI = Math.max(0, Number(nextInstallment.interestDue) - Number(nextInstallment.interestPaid));
        setRepayForm((prev) => ({
          ...prev,
          scheduleId: String(nextInstallment.id),
          principalComponent: String(remP),
          interestComponent: String(remI),
          penaltyComponent: '0',
        }));
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load loan details');
    }
  };

  const handleMarkOverdue = async () => {
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post('/loans/overdue/mark');
      setMessage(res.data.message);
      fetchLoans();
      if (selectedLoan) openLoan(selectedLoan.id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to mark overdue installments');
    }
  };

  const totalAmountPaid =
    (Number(repayForm.principalComponent) || 0) +
    (Number(repayForm.interestComponent) || 0) +
    (Number(repayForm.penaltyComponent) || 0);

  const handleRepay = async (e) => {
    e.preventDefault();
    if (!selectedLoan) return;
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post(`/loans/${selectedLoan.id}/repayments`, {
        scheduleId: repayForm.scheduleId ? Number(repayForm.scheduleId) : null,
        totalAmountPaid: Math.round(totalAmountPaid * 100) / 100,
        principalComponent: Number(repayForm.principalComponent || 0),
        interestComponent: Number(repayForm.interestComponent || 0),
        penaltyComponent: Number(repayForm.penaltyComponent || 0),
        paymentDate: repayForm.paymentDate,
        paymentMethod: repayForm.paymentMethod,
        referenceNumber: repayForm.referenceNumber || null,
        idempotencyKey: `REP-${selectedLoan.id}-${Date.now()}`,
      });
      setMessage(`Repayment recorded. Receipt: ${res.data.data.receipt.receiptNumber}`);
      fetchLoans();
      openLoan(selectedLoan.id);
    } catch (err) {
      setError(err.response?.data?.message || 'Repayment failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navLoans}</h2>
        {hasPermission('loans:repay') && (
          <button
            type="button"
            onClick={handleMarkOverdue}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-sm font-medium cursor-pointer"
          >
            <CalendarClock className="w-4 h-4" />
            <span>Update Overdue Status</span>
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

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Loan No</th>
              <th className="px-4 py-3">Member & Group</th>
              <th className="px-4 py-3">Principal</th>
              <th className="px-4 py-3">Rem. Principal</th>
              <th className="px-4 py-3">Rem. Interest</th>
              <th className="px-4 py-3">Overdue</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : loans.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                  No disbursed loans found.
                </td>
              </tr>
            ) : (
              loans.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">{l.loanNumber}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{l.member?.fullName}</div>
                    <div className="text-xs text-slate-500">{l.group?.name}</div>
                  </td>
                  <td className="px-4 py-3">₹{Number(l.principalAmount).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3 font-medium">
                    ₹{Number(l.remainingPrincipal).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    ₹{Number(l.remainingInterest).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3">
                    {l.overdueCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-rose-50 text-rose-700">
                        {l.overdueCount}
                      </span>
                    ) : (
                      '0'
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                      {l.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => openLoan(l.id)}
                      className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                    >
                      <IndianRupee className="w-3.5 h-3.5" /> Schedule & Repay
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selectedLoan && (
        <div className="bg-white rounded-xl border border-indigo-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {selectedLoan.loanNumber} — {selectedLoan.member?.fullName}
              </h3>
              <p className="text-xs text-slate-500">
                Method: {selectedLoan.interestMethod} | Rate: {selectedLoan.interestRate}% p.a. |
                Tenure: {selectedLoan.tenureMonths} months
              </p>
            </div>
          </div>

          {selectedLoan.status === 'ACTIVE' && hasPermission('loans:repay') && (
            <form
              onSubmit={handleRepay}
              className="p-4 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-6 gap-3"
            >
              <div>
                <label className="block text-xs text-slate-600 mb-1">Principal (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={repayForm.principalComponent}
                  onChange={(e) => setRepayForm({ ...repayForm, principalComponent: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Interest (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={repayForm.interestComponent}
                  onChange={(e) => setRepayForm({ ...repayForm, interestComponent: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Penalty (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={repayForm.penaltyComponent}
                  onChange={(e) => setRepayForm({ ...repayForm, penaltyComponent: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={repayForm.paymentDate}
                  onChange={(e) => setRepayForm({ ...repayForm, paymentDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Method</label>
                <select
                  value={repayForm.paymentMethod}
                  onChange={(e) => setRepayForm({ ...repayForm, paymentMethod: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded bg-white"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full py-1.5 px-3 rounded bg-indigo-700 text-white text-sm font-medium cursor-pointer"
                >
                  Pay ₹{totalAmountPaid.toLocaleString('en-IN')}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Due Date</th>
                  <th className="px-3 py-2">Principal Due</th>
                  <th className="px-3 py-2">Interest Due</th>
                  <th className="px-3 py-2">Total Due</th>
                  <th className="px-3 py-2">Paid (P + I)</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedLoan.schedules?.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2">{s.installmentNumber}</td>
                    <td className="px-3 py-2">{new Date(s.dueDate).toLocaleDateString('en-IN')}</td>
                    <td className="px-3 py-2">₹{Number(s.principalDue).toLocaleString('en-IN')}</td>
                    <td className="px-3 py-2">₹{Number(s.interestDue).toLocaleString('en-IN')}</td>
                    <td className="px-3 py-2 font-medium">
                      ₹{Number(s.totalDue).toLocaleString('en-IN')}
                    </td>
                    <td className="px-3 py-2 text-emerald-700">
                      ₹{Number(s.principalPaid).toLocaleString('en-IN')} + ₹
                      {Number(s.interestPaid).toLocaleString('en-IN')}
                    </td>
                    <td className="px-3 py-2">{s.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
