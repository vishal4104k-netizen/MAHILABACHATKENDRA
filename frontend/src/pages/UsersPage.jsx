import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, UserCheck, UserX } from 'lucide-react';
import apiClient from '../api/client';
import { useLanguage } from '../i18n/LanguageContext';

export default function UsersPage() {
  const { t } = useLanguage();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [talukas, setTalukas] = useState([]);
  const [villages, setVillages] = useState([]);
  const [groups, setGroups] = useState([]);
  const [members, setMembers] = useState([]);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [stats, setStats] = useState(null);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    roleCode: 'DISTRICT_MANAGER',
    districtId: '',
    talukaId: '',
    villageId: '',
    groupId: '',
    memberId: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/users', {
        params: {
          page,
          limit: 10,
          search: search || undefined,
          roleCode: roleFilter || undefined,
          approvalStatus: statusFilter || undefined,
        },
      });
      setUsers(res.data.data.items || []);
      setStats(res.data.data.stats || null);
      setPagination(res.data.data.pagination || { page: 1, totalPages: 1, total: 0 });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, statusFilter]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    apiClient.get('/roles').then((res) => setRoles(res.data.data.items || [])).catch(() => {});
    apiClient.get('/districts', { params: { limit: 100 } }).then((res) => setDistricts(res.data.data.items || [])).catch(() => {});
    apiClient.get('/talukas', { params: { limit: 100 } }).then((res) => setTalukas(res.data.data.items || [])).catch(() => {});
    apiClient.get('/villages', { params: { limit: 100 } }).then((res) => setVillages(res.data.data.items || [])).catch(() => {});
    apiClient.get('/groups', { params: { limit: 100 } }).then((res) => setGroups(res.data.data.items || [])).catch(() => {});
    apiClient.get('/members', { params: { limit: 100 } }).then((res) => setMembers(res.data.data.items || [])).catch(() => {});
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      await apiClient.post('/users', {
        fullName: form.fullName,
        email: form.email,
        phone: form.phone.trim() || null,
        password: form.password,
        roleCode: form.roleCode,
        districtId: form.roleCode === 'DISTRICT_MANAGER' && form.districtId ? Number(form.districtId) : null,
        talukaId: form.roleCode === 'TALUKA_MANAGER' && form.talukaId ? Number(form.talukaId) : null,
        villageId: form.roleCode === 'VILLAGE_AGENT' && form.villageId ? Number(form.villageId) : null,
        groupId: form.roleCode === 'GROUP_LEADER' && form.groupId ? Number(form.groupId) : null,
        memberId: form.roleCode === 'MEMBER' && form.memberId ? Number(form.memberId) : null,
      });
      setForm({
        fullName: '',
        email: '',
        phone: '',
        password: '',
        roleCode: 'DISTRICT_MANAGER',
        districtId: '',
        talukaId: '',
        villageId: '',
        groupId: '',
        memberId: '',
      });
      setShowForm(false);
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create user');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (user) => {
    try {
      await apiClient.patch(`/users/${user.id}`, { isActive: !user.isActive });
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update user status');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.navUsers}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {pagination.total} {t.totalUsersLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{t.addUser}</span>
        </button>
      </div>

      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            ['Total Users', stats.total, 'text-slate-900'],
            ['Approved', stats.APPROVED, 'text-emerald-700'],
            ['Pending', stats.PENDING + (stats.NEEDS_INFORMATION || 0), 'text-amber-700'],
            ['Rejected', stats.REJECTED, 'text-rose-700'],
            ['Suspended', stats.SUSPENDED, 'text-slate-600'],
          ].map(([label, val, color]) => (
            <div key={label} className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
              <div className="text-xs text-slate-500">{label}</div>
              <div className={`text-lg font-bold ${color}`}>{val ?? 0}</div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
            <select
              value={form.roleCode}
              onChange={(e) =>
                setForm({
                  ...form,
                  roleCode: e.target.value,
                  districtId: '',
                  talukaId: '',
                  villageId: '',
                  groupId: '',
                  memberId: '',
                })
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {(roles.length > 0
                ? roles
                : [
                    { code: 'SUPER_ADMIN', name: 'Super Admin' },
                    { code: 'DISTRICT_MANAGER', name: 'District Manager' },
                    { code: 'TALUKA_MANAGER', name: 'Taluka Manager' },
                    { code: 'VILLAGE_AGENT', name: 'Village Agent' },
                    { code: 'GROUP_LEADER', name: 'Group Leader' },
                    { code: 'MEMBER', name: 'Member' },
                  ]
              ).map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          {form.roleCode === 'DISTRICT_MANAGER' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned District
              </label>
              <select
                required
                value={form.districtId}
                onChange={(e) => setForm({ ...form, districtId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select District</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.roleCode === 'TALUKA_MANAGER' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned Taluka
              </label>
              <select
                required
                value={form.talukaId}
                onChange={(e) => setForm({ ...form, talukaId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Taluka</option>
                {talukas.map((tk) => (
                  <option key={tk.id} value={tk.id}>
                    {tk.name} ({tk.district?.name})
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.roleCode === 'VILLAGE_AGENT' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned Village
              </label>
              <select
                required
                value={form.villageId}
                onChange={(e) => setForm({ ...form, villageId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Village</option>
                {villages.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.taluka?.name})
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.roleCode === 'GROUP_LEADER' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned Savings Group
              </label>
              <select
                required
                value={form.groupId}
                onChange={(e) => setForm({ ...form, groupId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Group</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.groupCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.roleCode === 'MEMBER' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Linked Member Profile
              </label>
              <select
                required
                value={form.memberId}
                onChange={(e) => setForm({ ...form, memberId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Member</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.memberCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Initial Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="md:col-span-2 flex items-end gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Saving...' : 'Create User'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder={t.searchUsersPlaceholder}
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => {
              setPage(1);
              setRoleFilter(e.target.value);
            }}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Roles</option>
            {roles.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">All Statuses</option>
            <option value="APPROVED">Approved</option>
            <option value="PENDING">Pending</option>
            <option value="NEEDS_INFORMATION">Needs Info</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Loading...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No users found.
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{u.fullName}</td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700">
                        {u.role?.name || u.role?.code}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleActive(u)}
                        className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 cursor-pointer"
                      >
                        {u.isActive ? (
                          <>
                            <UserX className="w-3.5 h-3.5" /> Deactivate
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-3.5 h-3.5" /> Activate
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagination.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-50 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 border border-slate-300 rounded disabled:opacity-50 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
