import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import apiClient from '../api/client';
import { useLanguage } from '../i18n/LanguageContext';

export default function FinancialReportsPage() {
  const { t } = useLanguage();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/reports/financial')
      .then((res) => setRows(res.data.data.items || []))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load financial report'))
      .finally(() => setLoading(false));
  }, []);

  const downloadFile = async (endpoint, filename) => {
    try {
      const res = await apiClient.get(endpoint, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.message || 'Export failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navReports}</h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => downloadFile('/reports/financial/csv', 'gmbk-financial-report.csv')}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => downloadFile('/reports/financial/pdf', 'gmbk-financial-statement.pdf')}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Group</th>
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Members</th>
              <th className="px-4 py-3">Total Savings</th>
              <th className="px-4 py-3">Cash</th>
              <th className="px-4 py-3">Bank</th>
              <th className="px-4 py-3">Outstanding Loans</th>
              <th className="px-4 py-3">Charges</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                  Loading...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-500">
                  No financial records available.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.groupId} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {r.groupName}
                    <div className="text-xs text-slate-500">{r.groupCode}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {r.village}, {r.taluka}, {r.district}
                  </td>
                  <td className="px-4 py-3">{r.activeMembers}</td>
                  <td className="px-4 py-3 font-medium text-emerald-700">
                    ₹{Number(r.totalSavings).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3">₹{Number(r.cashBalance).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3">₹{Number(r.bankBalance).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3">
                    ₹{Number(r.outstandingLoans).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-rose-700">
                    ₹{Number(r.bankExpenses).toLocaleString('en-IN')}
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
