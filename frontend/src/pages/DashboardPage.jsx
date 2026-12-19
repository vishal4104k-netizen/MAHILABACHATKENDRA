import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import apiClient from '../api/client';
import { useLanguage } from '../i18n/LanguageContext';

export default function DashboardPage() {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setLoading(true);
    apiClient
      .get('/dashboard')
      .then((res) => setData(res.data.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <p className="text-sm text-slate-500">Loading dashboard...</p>;
  }

  if (error) {
    return (
      <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
        {error}
      </div>
    );
  }

  if (!data) return null;

  if (data.roleCode === 'MEMBER') {
    return (
      <div className="space-y-6">
        <h2 className="text-xl font-bold text-slate-900">{t.navDashboard}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="text-xs text-slate-500">Personal Savings</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">
              ₹{Number(data.personalSavings || 0).toLocaleString('en-IN')}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="text-xs text-slate-500">Penalties Charged / Collected</div>
            <div className="text-lg font-bold text-slate-900 mt-1">
              ₹{Number(data.penalties?.charged || 0).toLocaleString('en-IN')} / ₹
              {Number(data.penalties?.collected || 0).toLocaleString('en-IN')}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
            <div className="text-xs text-slate-500">Loans</div>
            <div className="text-2xl font-bold text-indigo-700 mt-1">{data.loans?.length || 0}</div>
          </div>
        </div>
      </div>
    );
  }

  const counts = data.counts || {};
  const financials = data.financials || {};
  const monthlyTrend = data.monthlyTrend || [];

  const statCards = [
    ['Districts', counts.districts ?? 0],
    ['Talukas', counts.talukas ?? 0],
    ['Villages', counts.villages ?? 0],
    ['Groups', counts.groups ?? 0],
    ['Members', counts.members ?? 0],
    ['Total Savings', `₹${Number(financials.totalSavings || 0).toLocaleString('en-IN')}`],
    ['Cash Balance', `₹${Number(financials.cashBalance || 0).toLocaleString('en-IN')}`],
    ['Bank Balance', `₹${Number(financials.bankBalance || 0).toLocaleString('en-IN')}`],
    ['Bank Interest', `₹${Number(financials.bankInterest || 0).toLocaleString('en-IN')}`],
    ['Bank Charges', `₹${Number(financials.bankCharges || 0).toLocaleString('en-IN')}`],
    ['Loans Disbursed', `₹${Number(financials.loansDisbursedAmount || 0).toLocaleString('en-IN')}`],
    ['Outstanding Loans', `₹${Number(financials.outstandingLoans || 0).toLocaleString('en-IN')}`],
    ['Pending Collections', `₹${Number(financials.pendingCollections || 0).toLocaleString('en-IN')}`],
    ['Overdue Installments', counts.overdueRepayments ?? 0],
  ];

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-bold text-slate-900">{t.navDashboard}</h2>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {statCards.map(([label, value]) => (
          <div key={label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs text-slate-500">{label}</div>
            <div className="text-lg font-bold text-slate-900 mt-1">{value}</div>
          </div>
        ))}
      </div>

      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900 mb-4">
          Monthly Savings Collection Trend
        </h3>
        {monthlyTrend && monthlyTrend.length > 0 ? (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="savings" fill="#4338ca" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-slate-500">
            No savings payments recorded yet. Collections will appear here automatically.
          </p>
        )}
      </section>
    </div>
  );
}
