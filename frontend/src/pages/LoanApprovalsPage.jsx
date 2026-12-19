import { useCallback, useEffect, useState } from 'react';
import { Banknote, Check, X } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function LoanApprovalsPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/loans/applications');
      setApplications(res.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load applications');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  const handleApprove = async (app) => {
    const rateStr = window.prompt(
      `Enter annual interest rate (%) for ${app.member?.fullName}:`,
      '12'
    );
    if (rateStr === null) return;
    const interestRate = Number(rateStr);
    if (Number.isNaN(interestRate) || interestRate < 0) return;

    setError('');
    setMessage('');
    try {
      await apiClient.post(`/loans/applications/${app.id}/decide`, {
        decision: 'APPROVED',
        approvedAmount: Number(app.requestedAmount),
        interestRate,
        tenureMonths: app.requestedTenureMonths,
        interestMethod: app.interestMethod,
      });
      setMessage(`Approved ${app.applicationNumber}`);
      fetchApplications();
    } catch (err) {
      setError(err.response?.data?.message || 'Approval failed');
    }
  };

  const handleReject = async (app) => {
    const remarks = window.prompt('Enter rejection reason:');
    if (!remarks) return;
    setError('');
    setMessage('');
    try {
      await apiClient.post(`/loans/applications/${app.id}/decide`, {
        decision: 'REJECTED',
        remarks,
      });
      setMessage(`Rejected ${app.applicationNumber}`);
      fetchApplications();
    } catch (err) {
      setError(err.response?.data?.message || 'Rejection failed');
    }
  };

  const handleDisburse = async (app) => {
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post(`/loans/applications/${app.id}/disburse`, {
        disbursementDate: new Date().toISOString().slice(0, 10),
        disbursementMethod: 'BANK_TRANSFER',
      });
      setMessage(`Disbursed Loan ${res.data.data.loan.loanNumber}`);
      fetchApplications();
    } catch (err) {
      setError(err.response?.data?.message || 'Disbursement failed');
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-slate-900">{t.navLoanApprovals}</h2>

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
              <th className="px-4 py-3">App No</th>
              <th className="px-4 py-3">Member & Group</th>
              <th className="px-4 py-3">Amount & Tenure</th>
              <th className="px-4 py-3">Eligibility Notes</th>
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
            ) : applications.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  No applications found.
                </td>
              </tr>
            ) : (
              applications.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">
                    {a.applicationNumber}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{a.member?.fullName}</div>
                    <div className="text-xs text-slate-500">{a.group?.name}</div>
                  </td>
                  <td className="px-4 py-3">
                    ₹{Number(a.requestedAmount).toLocaleString('en-IN')} / {a.requestedTenureMonths}m
                    <div className="text-xs text-slate-500">{a.interestMethod}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 max-w-xs">
                    {a.eligibilityNotes}
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                      {a.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {a.status === 'SUBMITTED' && hasPermission('loans:approve') && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleApprove(a)}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReject(a)}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    )}
                    {a.status === 'APPROVED' && hasPermission('loans:disburse') && (
                      <button
                        type="button"
                        onClick={() => handleDisburse(a)}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer"
                      >
                        <Banknote className="w-3.5 h-3.5" /> Disburse
                      </button>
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
