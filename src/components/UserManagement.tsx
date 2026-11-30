'use client';
import { useState, useEffect, useCallback } from 'react';
import type { UserPublic, Permission, Department, AccessDuration } from '@/lib/users';

const DEPARTMENTS: Department[] = ['Business Development', 'Marketing', 'Development', 'Design', 'Admin'];
const DURATIONS: { value: AccessDuration; label: string }[] = [
  { value: '3months', label: '3 Months' },
  { value: '6months', label: '6 Months' },
  { value: '9months', label: '9 Months' },
  { value: 'always', label: 'Always' },
];
const PERMISSIONS: { value: Permission; label: string }[] = [
  { value: 'warm', label: 'Warm Leads' },
  { value: 'cold', label: 'Cold Leads' },
  { value: 'reports', label: 'Reports' },
];

interface UserFormData {
  firstName: string;
  lastName: string;
  username: string;
  password: string;
  email: string;
  jobRole: string;
  department: Department;
  permissions: Permission[];
  accessDuration: AccessDuration;
  accessStart: string;
  accessEnd: string;
  isAdmin: boolean;
  isActive: boolean;
}

const defaultForm = (): UserFormData => ({
  firstName: '', lastName: '', username: '', password: '', email: '',
  jobRole: '', department: 'Business Development',
  permissions: ['warm', 'cold', 'reports'],
  accessDuration: 'always', accessStart: '09:00', accessEnd: '18:00',
  isAdmin: false, isActive: true,
});

function avatarLetters(u: UserPublic) {
  return ((u.firstName[0] ?? '') + (u.lastName[0] ?? '')).toUpperCase() || u.username[0]?.toUpperCase() || '?';
}

function StatusBadge({ active }: { active: boolean }) {
  return <span className={`um-badge ${active ? 'um-badge--active' : 'um-badge--inactive'}`}>{active ? 'Active' : 'Inactive'}</span>;
}

function PermBadges({ perms }: { perms: Permission[] }) {
  return (
    <span className="um-perms">
      {(['warm', 'cold', 'reports'] as Permission[]).map(p => (
        <span key={p} className={`um-perm ${perms.includes(p) ? 'um-perm--on' : 'um-perm--off'}`}>{p}</span>
      ))}
    </span>
  );
}

export default function UserManagement() {
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editUser, setEditUser] = useState<UserPublic | null>(null);
  const [form, setForm] = useState<UserFormData>(defaultForm());
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<UserPublic | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/users');
      if (r.ok) setUsers(await r.json());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditUser(null); setForm(defaultForm()); setFormErr(''); setShowModal(true); };
  const openEdit = (u: UserPublic) => {
    setEditUser(u);
    setForm({
      firstName: u.firstName, lastName: u.lastName, username: u.username, password: '',
      email: u.email || '',
      jobRole: u.jobRole, department: u.department, permissions: [...u.permissions],
      accessDuration: u.accessDuration, accessStart: u.accessStart, accessEnd: u.accessEnd,
      isAdmin: u.isAdmin, isActive: u.isActive,
    });
    setFormErr(''); setShowModal(true);
  };

  const closeModal = () => { setShowModal(false); setEditUser(null); setFormErr(''); };

  const togglePerm = (p: Permission) => {
    setForm(f => ({
      ...f,
      permissions: f.permissions.includes(p) ? f.permissions.filter(x => x !== p) : [...f.permissions, p],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr('');
    if (!form.firstName.trim() || !form.lastName.trim() || !form.username.trim()) {
      setFormErr('First name, last name, and username are required.'); return;
    }
    if (!editUser && !form.password.trim()) {
      setFormErr('Password is required for new users.'); return;
    }
    if (form.permissions.length === 0) {
      setFormErr('At least one permission must be selected.'); return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        firstName: form.firstName.trim(), lastName: form.lastName.trim(),
        username: form.username.trim(), email: form.email.trim(),
        jobRole: form.jobRole.trim(),
        department: form.department, permissions: form.permissions,
        accessDuration: form.accessDuration, accessStart: form.accessStart,
        accessEnd: form.accessEnd, isAdmin: form.isAdmin, isActive: form.isActive,
      };
      if (form.password.trim()) payload.password = form.password;

      let r: Response;
      if (editUser) {
        r = await fetch(`/api/users/${editUser.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      } else {
        r = await fetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, password: form.password }) });
      }
      const data = await r.json();
      if (!r.ok) { setFormErr(data.error || 'Failed to save user.'); return; }
      closeModal();
      await load();
    } catch { setFormErr('Network error. Please try again.'); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const r = await fetch(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      const data = await r.json();
      if (!r.ok) { alert(data.error || 'Delete failed.'); return; }
      setDeleteTarget(null);
      await load();
    } finally { setDeleting(false); }
  };

  const toggleActive = async (u: UserPublic) => {
    await fetch(`/api/users/${u.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    await load();
  };

  const filtered = users.filter(u => {
    const q = search.toLowerCase();
    return !q || u.firstName.toLowerCase().includes(q) || u.lastName.toLowerCase().includes(q)
      || u.username.toLowerCase().includes(q) || u.department.toLowerCase().includes(q)
      || u.jobRole.toLowerCase().includes(q);
  });

  const activeCount = users.filter(u => u.isActive).length;
  const adminCount = users.filter(u => u.isAdmin).length;

  return (
    <div className="um-wrap">
      <div className="um-header">
        <a href="/" className="notif-back-btn" style={{ alignSelf: 'flex-start' }}>&#8592; Dashboard</a>
        <div>
          <h1 className="um-title">User Management</h1>
          <p className="um-subtitle">Manage dashboard access and permissions</p>
        </div>
        <button className="um-btn um-btn--primary" onClick={openCreate}>+ Add User</button>
      </div>

      <div className="um-stats">
        <div className="um-stat"><div className="um-stat-val">{users.length}</div><div className="um-stat-label">Total Users</div></div>
        <div className="um-stat"><div className="um-stat-val">{activeCount}</div><div className="um-stat-label">Active</div></div>
        <div className="um-stat"><div className="um-stat-val">{users.length - activeCount}</div><div className="um-stat-label">Inactive</div></div>
        <div className="um-stat"><div className="um-stat-val">{adminCount}</div><div className="um-stat-label">Admins</div></div>
      </div>

      <div className="um-search-row">
        <input className="um-search" placeholder="Search by name, username, department…" value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="um-loading">Loading users…</div>
      ) : (
        <div className="um-table-wrap">
          <table className="um-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Username</th>
                <th>Department</th>
                <th>Permissions</th>
                <th>Access</th>
                <th>Expires</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(u => (
                <tr key={u.id}>
                  <td>
                    <div className="um-user-cell">
                      {u.photoPath
                        ? <img className="um-avatar" src={u.photoPath} alt="" />
                        : <div className="um-avatar um-avatar--initials">{avatarLetters(u)}</div>}
                      <div>
                        <div className="um-user-name">{u.firstName} {u.lastName}</div>
                        <div className="um-user-role">{u.jobRole || u.department}</div>
                      </div>
                    </div>
                  </td>
                  <td><code className="um-code">{u.username}</code></td>
                  <td>{u.department}</td>
                  <td><PermBadges perms={u.permissions} /></td>
                  <td>{u.accessStart} – {u.accessEnd}</td>
                  <td>{u.expirationDate ?? <span className="um-always">Always</span>}</td>
                  <td><StatusBadge active={u.isActive} /></td>
                  <td>
                    <div className="um-actions">
                      <button className="um-action-btn" onClick={() => openEdit(u)} title="Edit">✏️</button>
                      <button className="um-action-btn" onClick={() => toggleActive(u)} title={u.isActive ? 'Deactivate' : 'Activate'}>
                        {u.isActive ? '🔒' : '🔓'}
                      </button>
                      {!u.isAdmin && (
                        <button className="um-action-btn um-action-btn--danger" onClick={() => setDeleteTarget(u)} title="Delete">🗑️</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={8} className="um-empty">No users found</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="um-overlay" onClick={closeModal}>
          <div className="um-modal" onClick={e => e.stopPropagation()}>
            <div className="um-modal-header">
              <h2 className="um-modal-title">{editUser ? 'Edit User' : 'Create User'}</h2>
              <button className="um-modal-close" onClick={closeModal}>✕</button>
            </div>
            <form className="um-form" onSubmit={handleSubmit}>
              {formErr && <div className="um-form-err">{formErr}</div>}

              <div className="um-row">
                <div className="um-field">
                  <label>First Name *</label>
                  <input value={form.firstName} onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))} placeholder="First name" required />
                </div>
                <div className="um-field">
                  <label>Last Name *</label>
                  <input value={form.lastName} onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))} placeholder="Last name" required />
                </div>
              </div>

              <div className="um-row">
                <div className="um-field">
                  <label>Username *</label>
                  <input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} placeholder="Login username" required />
                </div>
                <div className="um-field">
                  <label>Password {editUser ? '(leave blank to keep)' : '*'}</label>
                  <input type="password" value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder={editUser ? 'Enter new password…' : 'Password'} />
                </div>
              </div>

              <div className="um-row">
                <div className="um-field">
                  <label>Email</label>
                  <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="user@example.com" />
                </div>
                <div className="um-field">
                  <label>Job Role</label>
                  <input value={form.jobRole} onChange={e => setForm(f => ({ ...f, jobRole: e.target.value }))} placeholder="e.g. Sales Manager" />
                </div>
              </div>

              <div className="um-row">
                <div className="um-field">
                  <label>Department *</label>
                  <select value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value as Department }))}>
                    {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              </div>

              <div className="um-field um-field--full">
                <label>Permissions *</label>
                <div className="um-perm-group">
                  {PERMISSIONS.map(({ value, label }) => (
                    <label key={value} className="um-perm-check">
                      <input type="checkbox" checked={form.permissions.includes(value)} onChange={() => togglePerm(value)} />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="um-row">
                <div className="um-field">
                  <label>Access Duration</label>
                  <select value={form.accessDuration} onChange={e => setForm(f => ({ ...f, accessDuration: e.target.value as AccessDuration }))}>
                    {DURATIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </div>
              </div>

              <div className="um-row">
                <div className="um-field">
                  <label>Access Start (PKT)</label>
                  <input type="time" value={form.accessStart} onChange={e => setForm(f => ({ ...f, accessStart: e.target.value }))} />
                </div>
                <div className="um-field">
                  <label>Access End (PKT)</label>
                  <input type="time" value={form.accessEnd} onChange={e => setForm(f => ({ ...f, accessEnd: e.target.value }))} />
                </div>
              </div>

              <div className="um-row">
                <label className="um-perm-check">
                  <input type="checkbox" checked={form.isAdmin} onChange={e => setForm(f => ({ ...f, isAdmin: e.target.checked }))} />
                  Administrator (full access, no time restrictions)
                </label>
                <label className="um-perm-check">
                  <input type="checkbox" checked={form.isActive} onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))} />
                  Active (can log in)
                </label>
              </div>

              <div className="um-modal-foot">
                <button type="button" className="um-btn" onClick={closeModal}>Cancel</button>
                <button type="submit" className="um-btn um-btn--primary" disabled={saving}>
                  {saving ? 'Saving…' : editUser ? 'Save Changes' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {deleteTarget && (
        <div className="um-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="um-modal um-modal--sm" onClick={e => e.stopPropagation()}>
            <div className="um-modal-header">
              <h2 className="um-modal-title">Delete User</h2>
              <button className="um-modal-close" onClick={() => setDeleteTarget(null)}>✕</button>
            </div>
            <div className="um-modal-body">
              <p>Are you sure you want to permanently delete <strong>{deleteTarget.firstName} {deleteTarget.lastName}</strong>?</p>
              <p className="um-warn-text">This action cannot be undone.</p>
            </div>
            <div className="um-modal-foot">
              <button className="um-btn" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="um-btn um-btn--danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Deleting…' : 'Delete User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
