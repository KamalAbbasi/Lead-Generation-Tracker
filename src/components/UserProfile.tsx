'use client';
import { useState, useEffect, useRef } from 'react';
import type { UserPublic } from '@/lib/users';

function avatarLetters(u: UserPublic) {
  return ((u.firstName[0] ?? '') + (u.lastName[0] ?? '')).toUpperCase() || u.username[0]?.toUpperCase() || '?';
}

const DURATION_LABEL: Record<string, string> = {
  '3months': '3 Months', '6months': '6 Months', '9months': '9 Months', 'always': 'Always',
};

export default function UserProfile() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ firstName: '', lastName: '', username: '', email: '', jobRole: '' });
  const [formErr, setFormErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwErr, setPwErr] = useState('');
  const [pwOk, setPwOk] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const r = await fetch('/api/auth/me');
      if (r.ok) {
        const u: UserPublic = await r.json();
        setUser(u);
        setForm({ firstName: u.firstName, lastName: u.lastName, username: u.username, email: u.email || '', jobRole: u.jobRole });
      }
      setLoading(false);
    })();
  }, []);

  const startEdit = () => { setEditing(true); setFormErr(''); };
  const cancelEdit = () => {
    if (!user) return;
    setForm({ firstName: user.firstName, lastName: user.lastName, username: user.username, email: user.email || '', jobRole: user.jobRole });
    setEditing(false); setFormErr('');
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setFormErr('');
    if (!form.firstName.trim() || !form.lastName.trim() || !form.username.trim()) {
      setFormErr('First name, last name, and username are required.'); return;
    }
    setSaving(true);
    try {
      const r = await fetch(`/api/users/${user.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName: form.firstName.trim(), lastName: form.lastName.trim(), username: form.username.trim(), email: form.email.trim(), jobRole: form.jobRole.trim() }),
      });
      const data = await r.json();
      if (!r.ok) { setFormErr(data.error || 'Save failed.'); return; }
      setUser(data); setEditing(false);
    } catch { setFormErr('Network error. Please try again.'); }
    finally { setSaving(false); }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr(''); setPwOk('');
    if (pwForm.next.length < 6) { setPwErr('New password must be at least 6 characters.'); return; }
    if (pwForm.next !== pwForm.confirm) { setPwErr('Passwords do not match.'); return; }
    setPwSaving(true);
    try {
      const r = await fetch('/api/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: pwForm.current, newPassword: pwForm.next }),
      });
      const data = await r.json();
      if (!r.ok) { setPwErr(data.error || 'Password change failed.'); return; }
      setPwOk('Password changed successfully.');
      setPwForm({ current: '', next: '', confirm: '' });
    } catch { setPwErr('Network error. Please try again.'); }
    finally { setPwSaving(false); }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!user || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    if (file.size > 2 * 1024 * 1024) { alert('Image must be under 2 MB.'); return; }
    setPhotoUploading(true);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      const r = await fetch(`/api/users/${user.id}/photo`, { method: 'POST', body: fd });
      const data = await r.json();
      if (r.ok) setUser(data);
      else alert(data.error || 'Upload failed.');
    } finally { setPhotoUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  if (loading) return <div className="up-loading">Loading profile…</div>;
  if (!user) return <div className="up-loading">Could not load profile.</div>;

  return (
    <div className="up-wrap">
      <div className="up-header">
        <a href="/" className="notif-back-btn">&#8592; Dashboard</a>
        <h1 className="up-title">My Profile</h1>
        <p className="up-subtitle">Manage your account details</p>
      </div>

      <div className="up-body">
        {/* Avatar + photo upload */}
        <div className="up-card up-card--avatar">
          <div className="up-avatar-wrap">
            {user.photoPath
              ? <img className="up-avatar-img" src={user.photoPath} alt="Profile photo" />
              : <div className="up-avatar-initials">{avatarLetters(user)}</div>}
            <button className="up-photo-btn" onClick={() => fileRef.current?.click()} disabled={photoUploading}>
              {photoUploading ? 'Uploading…' : 'Change Photo'}
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="up-file-hidden" onChange={handlePhotoChange} />
          </div>
          <div className="up-avatar-info">
            <div className="up-full-name">{user.firstName} {user.lastName}</div>
            <div className="up-username">@{user.username}</div>
            <div className="up-role">{user.jobRole || 'No role set'}</div>
            {user.isAdmin && <span className="up-admin-badge">Administrator</span>}
          </div>
        </div>

        {/* Editable profile info */}
        <div className="up-card">
          <div className="up-card-head">
            <h2 className="up-card-title">Personal Information</h2>
            {!editing && <button className="um-btn" onClick={startEdit}>Edit</button>}
          </div>
          {editing ? (
            <form className="up-form" onSubmit={saveProfile}>
              {formErr && <div className="um-form-err">{formErr}</div>}
              <div className="um-row">
                <div className="um-field"><label>First Name *</label><input value={form.firstName} onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))} /></div>
                <div className="um-field"><label>Last Name *</label><input value={form.lastName} onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))} /></div>
              </div>
              <div className="um-row">
                <div className="um-field"><label>Username *</label><input value={form.username} onChange={e => setForm(f => ({ ...f, username: e.target.value }))} /></div>
                <div className="um-field"><label>Email</label><input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="you@example.com" /></div>
              </div>
              <div className="um-row">
                <div className="um-field"><label>Job Role</label><input value={form.jobRole} onChange={e => setForm(f => ({ ...f, jobRole: e.target.value }))} placeholder="e.g. Sales Manager" /></div>
              </div>
              <div className="um-modal-foot">
                <button type="button" className="um-btn" onClick={cancelEdit}>Cancel</button>
                <button type="submit" className="um-btn um-btn--primary" disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</button>
              </div>
            </form>
          ) : (
            <div className="up-info-grid">
              <div className="up-info-item"><div className="up-info-label">First Name</div><div className="up-info-val">{user.firstName}</div></div>
              <div className="up-info-item"><div className="up-info-label">Last Name</div><div className="up-info-val">{user.lastName}</div></div>
              <div className="up-info-item"><div className="up-info-label">Username</div><div className="up-info-val">@{user.username}</div></div>
              <div className="up-info-item"><div className="up-info-label">Email</div><div className="up-info-val">{user.email || '—'}</div></div>
              <div className="up-info-item"><div className="up-info-label">Job Role</div><div className="up-info-val">{user.jobRole || '—'}</div></div>
            </div>
          )}
        </div>

        {/* Read-only account details */}
        <div className="up-card">
          <div className="up-card-head"><h2 className="up-card-title">Account Details</h2></div>
          <div className="up-info-grid">
            <div className="up-info-item"><div className="up-info-label">Department</div><div className="up-info-val">{user.department}</div></div>
            <div className="up-info-item"><div className="up-info-label">Access Duration</div><div className="up-info-val">{DURATION_LABEL[user.accessDuration] ?? user.accessDuration}</div></div>
            <div className="up-info-item"><div className="up-info-label">Access Window (PKT)</div><div className="up-info-val">{user.accessStart} – {user.accessEnd}</div></div>
            <div className="up-info-item"><div className="up-info-label">Expires</div><div className="up-info-val">{user.expirationDate ?? 'Never'}</div></div>
            <div className="up-info-item"><div className="up-info-label">Status</div><div className="up-info-val">{user.isActive ? '✅ Active' : '🔒 Inactive'}</div></div>
            <div className="up-info-item"><div className="up-info-label">Permissions</div>
              <div className="up-info-val">
                {user.permissions.length > 0 ? user.permissions.join(', ') : 'None'}
              </div>
            </div>
          </div>
        </div>

        {/* Change password */}
        <div className="up-card">
          <div className="up-card-head"><h2 className="up-card-title">Change Password</h2></div>
          <form className="up-form" onSubmit={changePassword}>
            {pwErr && <div className="um-form-err">{pwErr}</div>}
            {pwOk && <div className="um-form-ok">{pwOk}</div>}
            <div className="um-field"><label>Current Password</label><input type="password" value={pwForm.current} onChange={e => setPwForm(f => ({ ...f, current: e.target.value }))} placeholder="Current password" required /></div>
            <div className="um-row">
              <div className="um-field"><label>New Password</label><input type="password" value={pwForm.next} onChange={e => setPwForm(f => ({ ...f, next: e.target.value }))} placeholder="At least 6 characters" required /></div>
              <div className="um-field"><label>Confirm New Password</label><input type="password" value={pwForm.confirm} onChange={e => setPwForm(f => ({ ...f, confirm: e.target.value }))} placeholder="Repeat new password" required /></div>
            </div>
            <div className="um-modal-foot">
              <button type="submit" className="um-btn um-btn--primary" disabled={pwSaving}>{pwSaving ? 'Saving…' : 'Change Password'}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
