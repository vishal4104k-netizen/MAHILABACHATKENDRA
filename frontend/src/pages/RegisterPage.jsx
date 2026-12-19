import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Globe, UserPlus } from 'lucide-react';
import apiClient from '../api/client';
import SearchableSelect from '../components/SearchableSelect';
import { useLanguage } from '../i18n/LanguageContext';

export default function RegisterPage() {
  const { language, setLanguage, t } = useLanguage();

  const [selectedDistrict, setSelectedDistrict] = useState(null);
  const [selectedTaluka, setSelectedTaluka] = useState(null);
  const [selectedVillage, setSelectedVillage] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState(null);

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    password: '',
    confirmPassword: '',
    address: '',
    invitationCode: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successUser, setSuccessUser] = useState(null);

  const searchDistricts = useCallback(async (q) => {
    const res = await apiClient.get('/locations/districts/search', { params: { q } });
    return res.data.data.items || [];
  }, []);

  const searchTalukas = useCallback(
    async (q) => {
      if (!selectedDistrict) return [];
      const res = await apiClient.get('/locations/talukas/search', {
        params: { districtId: selectedDistrict.id, q },
      });
      return res.data.data.items || [];
    },
    [selectedDistrict]
  );

  const searchVillages = useCallback(
    async (q) => {
      if (!selectedTaluka) return [];
      const res = await apiClient.get('/locations/villages/search', {
        params: { talukaId: selectedTaluka.id, q, limit: 30 },
      });
      return res.data.data.items || [];
    },
    [selectedTaluka]
  );

  const searchGroups = useCallback(
    async (q) => {
      if (!selectedVillage) return [];
      const res = await apiClient.get('/locations/groups/search', {
        params: { villageId: selectedVillage.id, q },
      });
      return res.data.data.items || [];
    },
    [selectedVillage]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (!selectedDistrict || !selectedTaluka || !selectedVillage) {
      setError('Please select District, Taluka, and Village');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiClient.post('/auth/register', {
        fullName: form.fullName,
        phone: form.phone,
        email: form.email || null,
        password: form.password,
        confirmPassword: form.confirmPassword,
        address: form.address,
        districtId: selectedDistrict.id,
        talukaId: selectedTaluka.id,
        villageId: selectedVillage.id,
        requestedGroupId: selectedGroup ? selectedGroup.id : null,
        invitationCode: form.invitationCode.trim() || null,
      });
      setSuccessUser(res.data.data.user);
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 px-4 py-8">
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-sm p-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-bold text-indigo-950">{t.appTitle}</h1>
            <p className="text-xs text-slate-500">{t.registerSubtitle}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-slate-400" />
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white text-slate-700"
            >
              <option value="en">English</option>
              <option value="gu">ગુજરાતી</option>
              <option value="hi">हिन्दी</option>
            </select>
          </div>
        </div>

        {successUser ? (
          <div className="p-6 rounded-xl bg-amber-50 border border-amber-200 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-amber-600 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900">{t.pendingApprovalTitle}</h2>
            <p className="text-sm text-slate-700">
              {successUser.fullName} ({successUser.phone}) — Status:{' '}
              <span className="font-semibold text-amber-800">{successUser.approvalStatus}</span>
            </p>
            <p className="text-xs text-slate-600">{t.pendingApprovalMessage}</p>
            <Link
              to="/login"
              className="inline-block mt-2 px-5 py-2 rounded-lg bg-indigo-700 text-white text-sm font-medium"
            >
              {t.signIn}
            </Link>
          </div>
        ) : (
          <>
            <h2 className="text-lg font-semibold text-slate-900 mb-4">{t.registerTitle}</h2>
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mobile Number (10 digits) *
                </label>
                <input
                  type="tel"
                  required
                  pattern="[6-9][0-9]{9}"
                  placeholder="9876543210"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Address *</label>
                <input
                  type="text"
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Confirm Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.confirmPassword}
                  onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <SearchableSelect
                label="District"
                required
                placeholder="Type to search district (e.g. Ahm)..."
                emptyMessage="No matching district found"
                selectedOption={selectedDistrict}
                fetchOptions={searchDistricts}
                onSelect={(d) => {
                  setSelectedDistrict(d);
                  setSelectedTaluka(null);
                  setSelectedVillage(null);
                  setSelectedGroup(null);
                }}
                onClear={() => {
                  setSelectedDistrict(null);
                  setSelectedTaluka(null);
                  setSelectedVillage(null);
                  setSelectedGroup(null);
                }}
              />

              <SearchableSelect
                label="Taluka"
                required
                disabled={!selectedDistrict}
                placeholder={selectedDistrict ? 'Type to search taluka...' : 'Select district first'}
                emptyMessage="No matching taluka found"
                selectedOption={selectedTaluka}
                fetchOptions={searchTalukas}
                onSelect={(tk) => {
                  setSelectedTaluka(tk);
                  setSelectedVillage(null);
                  setSelectedGroup(null);
                }}
                onClear={() => {
                  setSelectedTaluka(null);
                  setSelectedVillage(null);
                  setSelectedGroup(null);
                }}
              />

              <SearchableSelect
                label="Village"
                required
                disabled={!selectedTaluka}
                placeholder={selectedTaluka ? 'Type to search village...' : 'Select taluka first'}
                emptyMessage="No matching village found"
                selectedOption={selectedVillage}
                fetchOptions={searchVillages}
                onSelect={(v) => {
                  setSelectedVillage(v);
                  setSelectedGroup(null);
                }}
                onClear={() => {
                  setSelectedVillage(null);
                  setSelectedGroup(null);
                }}
              />

              <SearchableSelect
                label="Requested Group (Optional)"
                disabled={!selectedVillage}
                placeholder={
                  selectedVillage ? 'Search group name or code...' : 'Select village first'
                }
                emptyMessage="No registered groups found"
                selectedOption={selectedGroup}
                fetchOptions={searchGroups}
                formatOptionLabel={(g) => `${g.name} (${g.groupCode})`}
                onSelect={(g) => setSelectedGroup(g)}
                onClear={() => setSelectedGroup(null)}
              />

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Group Invitation Code (Optional)
                </label>
                <input
                  type="text"
                  placeholder="INV-..."
                  value={form.invitationCode}
                  onChange={(e) => setForm({ ...form, invitationCode: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="md:col-span-2 flex items-center justify-between pt-2">
                <Link to="/login" className="text-xs text-indigo-700 hover:underline">
                  Already registered? {t.signIn}
                </Link>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{submitting ? 'Submitting...' : t.registerButton}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
