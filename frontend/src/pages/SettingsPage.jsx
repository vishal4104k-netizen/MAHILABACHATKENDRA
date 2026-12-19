import { useEffect, useState } from 'react';
import { CheckCircle2, Database, KeyRound, Shield, Upload } from 'lucide-react';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

export default function SettingsPage() {
  const { user, hasRole } = useAuth();
  const { language, setLanguage, t } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Geographic Master Data Explorer & CSV Importer (Super Admin)
  const [districts, setDistricts] = useState([]);
  const [selectedDistrictId, setSelectedDistrictId] = useState('');
  const [talukas, setTalukas] = useState([]);
  const [selectedTalukaId, setSelectedTalukaId] = useState('');
  const [villages, setVillages] = useState([]);
  const [csvContent, setCsvContent] = useState('');
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState(null);

  useEffect(() => {
    apiClient
      .get('/locations/districts')
      .then((res) => setDistricts(res.data.data.items || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedDistrictId) {
      setTalukas([]);
      setSelectedTalukaId('');
      setVillages([]);
      return;
    }
    apiClient
      .get(`/locations/districts/${selectedDistrictId}/talukas`)
      .then((res) => setTalukas(res.data.data.items || []))
      .catch(() => {});
  }, [selectedDistrictId]);

  useEffect(() => {
    if (!selectedTalukaId) {
      setVillages([]);
      return;
    }
    apiClient
      .get(`/locations/talukas/${selectedTalukaId}/villages`, { params: { limit: 100 } })
      .then((res) => setVillages(res.data.data.items || []))
      .catch(() => {});
  }, [selectedTalukaId]);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      setMessage(res.data.message || 'Password updated');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update password');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCsvFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setCsvContent(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleImportCsv = async () => {
    if (!csvContent.trim()) return;
    setImporting(true);
    setError('');
    setImportSummary(null);
    try {
      const res = await apiClient.post('/locations/import-csv', { csvContent });
      setImportSummary(res.data.data.summary);
      const dRes = await apiClient.get('/locations/districts');
      setDistricts(dRes.data.data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'CSV import failed');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <h2 className="text-xl font-bold text-slate-900">{t.navSettings}</h2>

      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-slate-900 font-semibold">
          <Shield className="w-4 h-4 text-indigo-600" />
          <span>Account & Role Scope</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-slate-500 text-xs block">Full Name</span>
            <span className="font-medium text-slate-900">{user?.fullName}</span>
          </div>
          <div>
            <span className="text-slate-500 text-xs block">Email</span>
            <span className="font-medium text-slate-900">{user?.email || '—'}</span>
          </div>
          <div>
            <span className="text-slate-500 text-xs block">Role</span>
            <span className="font-medium text-indigo-700">{user?.roleName || user?.roleCode}</span>
          </div>
          <div>
            <span className="text-slate-500 text-xs block">Preferred Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="mt-1 px-2.5 py-1 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="en">English</option>
              <option value="gu">ગુજરાતી</option>
              <option value="hi">हिन्दी</option>
            </select>
          </div>
        </div>
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center gap-2 text-slate-900 font-semibold mb-4">
          <KeyRound className="w-4 h-4 text-indigo-600" />
          <span>Change Password</span>
        </div>

        {message && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{message}</span>
          </div>
        )}
        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="space-y-4 max-w-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </section>

      {hasRole('SUPER_ADMIN') && (
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-slate-900 font-semibold">
            <Database className="w-4 h-4 text-indigo-600" />
            <span>Geographic Master Data (Gujarat LGD)</span>
          </div>
          <p className="text-xs text-slate-600">
            Loaded Districts: <span className="font-semibold">{districts.length}</span> | Browse
            talukas and villages or import/update via CSV.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              value={selectedDistrictId}
              onChange={(e) => {
                setSelectedDistrictId(e.target.value);
                setSelectedTalukaId('');
              }}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">Browse District ({districts.length})</option>
              {districts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} {d.nameGu ? `(${d.nameGu})` : ''}
                </option>
              ))}
            </select>

            <select
              disabled={!selectedDistrictId}
              value={selectedTalukaId}
              onChange={(e) => setSelectedTalukaId(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
            >
              <option value="">Browse Taluka ({talukas.length})</option>
              {talukas.map((tk) => (
                <option key={tk.id} value={tk.id}>
                  {tk.name}
                </option>
              ))}
            </select>

            <div className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 flex items-center">
              Villages in Taluka (page 1): <strong className="ml-1">{villages.length}</strong>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="text-xs font-semibold text-slate-800">
              CSV Master Data Import (districtCode, districtName, talukaCode, talukaName,
              villageCode, villageName)
            </div>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFile}
              className="block text-xs text-slate-600"
            />
            <button
              type="button"
              disabled={!csvContent.trim() || importing}
              onClick={handleImportCsv}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{importing ? 'Importing...' : 'Import CSV Master Data'}</span>
            </button>

            {importSummary && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <div>
                  Districts: +{importSummary.districts.inserted} inserted,{' '}
                  {importSummary.districts.updated} updated
                </div>
                <div>
                  Talukas: +{importSummary.talukas.inserted} inserted,{' '}
                  {importSummary.talukas.updated} updated
                </div>
                <div>
                  Villages: +{importSummary.villages.inserted} inserted,{' '}
                  {importSummary.villages.skipped} skipped, {importSummary.failed.length} failed
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
