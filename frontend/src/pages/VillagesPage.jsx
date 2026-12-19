import { useCallback, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function VillagesPage() {
  const { t } = useLanguage();
  const { hasPermission } = useAuth();
  const [items, setItems] = useState([]);
  const [talukas, setTalukas] = useState([]);
  const [search, setSearch] = useState('');
  const [talukaFilter, setTalukaFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ talukaId: '', code: '', name: '', pinCode: '' });

  const fetchVillages = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/villages', {
        params: {
          search: search || undefined,
          talukaId: talukaFilter || undefined,
        },
      });
      setItems(res.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load villages');
    } finally {
      setLoading(false);
    }
  }, [search, talukaFilter]);

  useEffect(() => {
    fetchVillages();
  }, [fetchVillages]);

  useEffect(() => {
    apiClient
      .get('/talukas', { params: { limit: 100 } })
      .then((res) => setTalukas(res.data.data.items || []))
      .catch(() => {});
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await apiClient.post('/villages', {
        talukaId: Number(form.talukaId),
        code: form.code,
        name: form.name,
        pinCode: form.pinCode || null,
      });
      setForm({ talukaId: '', code: '', name: '', pinCode: '' });
      setShowForm(false);
      fetchVillages();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create village');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-slate-900">{t.navVillages}</h2>
        {hasPermission('hierarchy:write') && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Village</span>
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
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 md:grid-cols-5 gap-4"
        >
          <select
            required
            value={form.talukaId}
            onChange={(e) => setForm({ ...form, talukaId: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Select Taluka</option>
            {talukas.map((tk) => (
              <option key={tk.id} value={tk.id}>
                {tk.name} ({tk.district?.name})
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Code"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            required
            placeholder="Village Name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            placeholder="PIN Code"
            value={form.pinCode}
            onChange={(e) => setForm({ ...form, pinCode: e.target.value })}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium cursor-pointer"
            >
              Save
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
        <div className="p-4 border-b border-slate-200 flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search villages or PIN..."
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={talukaFilter}
            onChange={(e) => setTalukaFilter(e.target.value)}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Talukas</option>
            {talukas.map((tk) => (
              <option key={tk.id} value={tk.id}>
                {tk.name}
              </option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Village</th>
                <th className="px-4 py-3">Taluka</th>
                <th className="px-4 py-3">District</th>
                <th className="px-4 py-3">PIN</th>
                <th className="px-4 py-3">Groups</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Loading...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    No villages found.
                  </td>
                </tr>
              ) : (
                items.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{v.code}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{v.name}</td>
                    <td className="px-4 py-3 text-slate-600">{v.taluka?.name}</td>
                    <td className="px-4 py-3 text-slate-600">{v.taluka?.district?.name}</td>
                    <td className="px-4 py-3 text-slate-600">{v.pinCode || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{v._count?.groups ?? 0}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
