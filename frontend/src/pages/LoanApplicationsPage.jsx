import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileText, Plus } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

const PURPOSES = ['MEDICAL', 'EDUCATION', 'BUSINESS', 'AGRICULTURE', 'EMERGENCY', 'OTHER'];

export default function LoanApplicationsPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [applications, setApplications] = useState([]);
  const [groups, setGroups] = useState([]);
  const [members, setMembers] = useState([]);
  const [eligibility, setEligibility] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    groupId: '',
    memberId: '',
    purpose: 'BUSINESS',
    purposeDetails: '',
    requestedAmount: '',
    requestedTenureMonths: '12',
    interestMethod: 'REDUCING_BALANCE',
  });

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/loans/applications');
      setApplications(res.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load loan applications');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchApplications();
    apiClient
      .get('/groups', { params: { limit: 100 } })
      .then((res) => setGroups(res.data.data.items || []))
      .catch(() => {});
  }, [fetchApplications]);

  useEffect(() => {
    if (!form.groupId) {
      setMembers([]);
      return;
    }
    apiClient
      .get('/members', { params: { groupId: form.groupId, limit: 100 } })
      .then((res) => setMembers(res.data.data.items || []))
      .catch(() => {});
  }, [form.groupId]);

  const checkEligibility = async () => {
    if (!form.groupId || !form.memberId) return;
    setError('');
    try {
      const res = await apiClient.get('/loans/eligibility', {
        params: {
          groupId: form.groupId,
          memberId: form.memberId,
          requestedAmount: form.requestedAmount || 0,
          interestMethod: form.interestMethod,
        },
      });
      setEligibility(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Eligibility check failed');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiClient.post('/loans/applications', {
        groupId: Number(form.groupId),
        memberId: Number(form.memberId),
        purpose: form.purpose,
        purposeDetails: form.purposeDetails || null,
        requestedAmount: Number(form.requestedAmount),
        requestedTenureMonths: Number(form.requestedTenureMonths),
        interestMethod: form.interestMethod,
      });
      setMessage(`Application submitted: ${res.data.data.application.applicationNumber}`);
      setShowForm(false);
      setEligibility(null);
      fetchApplications();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit application');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navLoanApps}</h2>
        {hasPermission('loans:apply') && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Loan Application</span>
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

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              required
              value={form.groupId}
              onChange={(e) => {
                setForm({ ...form, groupId: e.target.value, memberId: '' });
                setEligibility(null);
              }}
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
              required
              value={form.memberId}
              onChange={(e) => {
                setForm({ ...form, memberId: e.target.value });
                setEligibility(null);
              }}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Select Member</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberCode})
                </option>
              ))}
            </select>
            <select
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {PURPOSES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              required
              placeholder="Requested Amount (₹)"
              value={form.requestedAmount}
              onChange={(e) => setForm({ ...form, requestedAmount: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              min="1"
              max="120"
              required
              placeholder="Tenure (Months)"
              value={form.requestedTenureMonths}
              onChange={(e) => setForm({ ...form, requestedTenureMonths: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={form.interestMethod}
              onChange={(e) => setForm({ ...form, interestMethod: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="REDUCING_BALANCE">Reducing Balance</option>
              <option value="EMI">EMI</option>
              <option value="FLAT">Flat Interest</option>
              <option value="CUSTOM">Custom Schedule</option>
            </select>
            <input
              type="text"
              placeholder="Purpose Details"
              value={form.purposeDetails}
              onChange={(e) => setForm({ ...form, purposeDetails: e.target.value })}
              className="md:col-span-3 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {eligibility && (
            <div
              className={`p-3 rounded-lg border text-xs ${
                eligibility.eligible
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              <div className="font-semibold">
                {eligibility.eligible ? 'Eligibility Passed' : 'Eligibility Warnings'}
              </div>
              <div>
                Paid Months: {eligibility.metrics.paidMonthsCount} /{' '}
                {eligibility.metrics.requiredMonths ?? '—'} | Total Savings: ₹
                {eligibility.metrics.totalSavings} | Max Eligible: ₹
                {eligibility.metrics.maxEligibleAmount}
              </div>
              {eligibility.reasons.length > 0 && (
                <ul className="list-disc pl-4 mt-1">
                  {eligibility.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={checkEligibility}
              disabled={!form.groupId || !form.memberId}
              className="px-4 py-2 rounded-lg border border-indigo-300 text-indigo-700 text-sm font-medium disabled:opacity-50 cursor-pointer"
            >
              Check Eligibility
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Submit Application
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
              <th className="px-4 py-3">App No</th>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Purpose</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3">Eligibility</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : applications.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                  No loan applications found.
                </td>
              </tr>
            ) : (
              applications.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs text-slate-700">
                    {a.applicationNumber}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {a.member?.fullName}
                    <div className="text-xs text-slate-500">{a.group?.name}</div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{a.purpose}</td>
                  <td className="px-4 py-3 font-medium">
                    ₹{Number(a.requestedAmount).toLocaleString('en-IN')} ({a.requestedTenureMonths}m)
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{a.interestMethod}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                        a.eligibilityPassed
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {a.eligibilityPassed ? 'Eligible' : 'Review'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                      {a.status}
                    </span>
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
