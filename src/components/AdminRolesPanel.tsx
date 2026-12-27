import { useCallback, useEffect, useState } from 'react';
import { Check, Crown, Hash, Plus, RefreshCw, Shield, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

export type AdminRole = 'owner' | 'finance' | 'moderator' | 'support';

interface AdminMember {
  userId: string;
  role: AdminRole;
  permissions: string[];
  displayLabel: string;
  displayName: string;
  numericId: string;
  photoUrl: string;
  createdAt: string;
  isSelf: boolean;
}

const ROLE_META: Record<AdminRole, { label: string; color: string; perms: string[] }> = {
  owner: {
    label: 'المالك (كامل)',
    color: 'bg-amber-500/20 text-[#FDE047] border-amber-400/50',
    perms: ['overview', 'rooms', 'users', 'bans', 'reports', 'payouts', 'gifts', 'golden_ids', 'trend', 'notify', 'admins'],
  },
  finance: {
    label: 'مالية وأسعار',
    color: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
    perms: ['overview', 'payouts', 'golden_ids', 'trend', 'gifts'],
  },
  moderator: {
    label: 'مشرف بثوث وبلاغات',
    color: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
    perms: ['overview', 'rooms', 'users', 'bans', 'reports'],
  },
  support: {
    label: 'دعم فني وإشعارات',
    color: 'bg-purple-500/20 text-purple-300 border-purple-400/40',
    perms: ['overview', 'users', 'notify', 'reports'],
  },
};

const PERM_LABELS: Record<string, string> = {
  overview: 'نظرة عامة',
  rooms: 'إدارة الغرف',
  users: 'المستخدمين',
  bans: 'الحظر والفك',
  reports: 'البلاغات',
  payouts: 'المالية والطلبات',
  gifts: 'الهدايا',
  golden_ids: 'الأيديهات الذهبية',
  trend: 'إعدادات الترند',
  notify: 'الإشعارات الخاصة/العامة',
  admins: 'تعيين المشرفين',
};

export function AdminRolesPanel() {
  const [admins, setAdmins] = useState<AdminMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [numericId, setNumericId] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('moderator');
  const [newLabel, setNewLabel] = useState('');
  const [selectedPerms, setSelectedPerms] = useState<string[]>(ROLE_META.moderator.perms);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(''), 2800);
  };

  const loadAdmins = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/admin-ban', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as { admins?: AdminMember[]; error?: string };
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل المشرفين.');
      setAdmins(json.admins || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل قائمة المشرفين.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdmins();
  }, [loadAdmins]);

  const handleSelectRolePreset = (role: AdminRole) => {
    setNewRole(role);
    setSelectedPerms(ROLE_META[role].perms);
  };

  const togglePerm = (perm: string) => {
    setSelectedPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = numericId.replace(/\D/g, '').trim();
    if (!/^\d{3,10}$/.test(cleaned)) {
      setError('أدخل رقم ID صحيح للمستخدم.');
      return;
    }
    setAdding(true);
    setError('');
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/admin-ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          mode: 'roles-add',
          numericId: cleaned,
          role: newRole,
          permissions: selectedPerms,
          displayLabel: newLabel.trim(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; displayName?: string; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذر تعيين المشرف.');
      setNumericId('');
      setNewLabel('');
      flash(`تم تعيين ${json.displayName || cleaned} بصلاحية «${ROLE_META[newRole].label}» ✓`);
      await loadAdmins();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تعيين المشرف.');
    } finally {
      setAdding(false);
    }
  };

  const handleChangeRole = async (member: AdminMember, nextRole: AdminRole) => {
    setBusyUid(member.userId);
    setError('');
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/admin-ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          mode: 'roles-update',
          userId: member.userId,
          role: nextRole,
          permissions: ROLE_META[nextRole].perms,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذر تحديث الصلاحية.');
      flash(`تم تحديث صلاحية ${member.displayName} ✓`);
      await loadAdmins();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحديث الصلاحية.');
    } finally {
      setBusyUid(null);
    }
  };

  const handleRemove = async (member: AdminMember) => {
    setBusyUid(member.userId);
    setError('');
    try {
      const { data: sess } = await supabase.auth.getSession();
      const token = sess.session?.access_token;
      if (!token) return;
      const res = await fetch('/api/admin-ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ mode: 'roles-remove', userId: member.userId }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || 'تعذر إزالة المشرف.');
      flash(`تمت إزالة ${member.displayName} من فريق الإدارة`);
      await loadAdmins();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر إزالة المشرف.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold font-display text-white inline-flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#F59E0B]" />
            <span>مشرفو لوحة الإدارة والصلاحيات</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            عيّن مشرفين برقم الـ ID وخصّص صلاحيات كل دور دون كشف حسابك أو إيميلك الشخصي.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAdmins()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-bold text-slate-200 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {/* Add Admin Moderator Form */}
      <form
        onSubmit={handleAdd}
        className="p-4 sm:p-5 rounded-2xl bg-[#0F121B] border border-amber-400/25 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-slate-400 font-semibold">رقم الـ ID للمستخدم</span>
            <input
              type="text"
              value={numericId}
              onChange={(e) => setNumericId(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="مثال: 882060"
              className="w-full px-3 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-sm font-mono text-white focus:border-[#F59E0B] outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-slate-400 font-semibold">الدور الوظيفي</span>
            <select
              value={newRole}
              onChange={(e) => handleSelectRolePreset(e.target.value as AdminRole)}
              className="w-full px-3 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-sm text-white focus:border-[#F59E0B] outline-none"
            >
              <option value="moderator">مشرف بثوث وبلاغات</option>
              <option value="finance">مالية وأسعار</option>
              <option value="support">دعم فني وإشعارات</option>
              <option value="owner">مالك (كامل الصلاحيات)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-slate-400 font-semibold">مسمّى إضافي (اختياري)</span>
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="مثال: مسؤول البلاغات المسائي"
              className="w-full px-3 py-2.5 rounded-xl bg-[#07080C] border border-white/10 text-sm text-white focus:border-[#F59E0B] outline-none"
            />
          </label>
        </div>

        {/* Fine-grained permission chips */}
        {newRole !== 'owner' && (
          <div className="space-y-2">
            <p className="text-[11px] font-semibold text-slate-400">الصلاحيات المفعّلة لهذا المشرف:</p>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(PERM_LABELS)
                .filter(([k]) => k !== 'admins')
                .map(([key, label]) => {
                  const active = selectedPerms.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => togglePerm(key)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500/20 border-amber-400/50 text-[#FDE68A]'
                          : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {label}
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={adding}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-l from-[#F59E0B] to-[#D97706] hover:brightness-110 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{adding ? 'جاري التعيين...' : 'تعيين مشرف إدارة'}</span>
        </button>
      </form>

      {feedback && (
        <p className="text-xs font-bold text-emerald-300 bg-emerald-500/12 border border-emerald-400/30 rounded-xl px-3.5 py-2.5 inline-flex items-center gap-1.5">
          <Check className="w-4 h-4" />
          <span>{feedback}</span>
        </p>
      )}
      {error && (
        <p className="text-xs font-bold text-rose-300 bg-rose-500/12 border border-rose-400/30 rounded-xl px-3.5 py-2.5">
          {error}
        </p>
      )}

      {/* Existing Admins List */}
      <div className="rounded-2xl bg-[#0F121B] border border-white/[0.08] overflow-x-auto">
        <table className="w-full text-right text-sm min-w-[620px]">
          <thead className="bg-white/[0.03] border-b border-white/[0.08] text-xs text-slate-400">
            <tr>
              <th className="px-4 py-3 font-semibold">المشرف</th>
              <th className="px-4 py-3 font-semibold">الـ ID</th>
              <th className="px-4 py-3 font-semibold">الدور</th>
              <th className="px-4 py-3 font-semibold">الصلاحيات</th>
              <th className="px-4 py-3 font-semibold">إجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.05]">
            {admins.map((m) => {
              const meta = ROLE_META[m.role] || ROLE_META.moderator;
              const isBusy = busyUid === m.userId;
              return (
                <tr key={m.userId} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-white/10 overflow-hidden flex items-center justify-center text-xs font-bold text-white shrink-0">
                        {m.photoUrl ? (
                          <img src={m.photoUrl} alt={m.displayName} className="w-full h-full object-cover" />
                        ) : (
                          m.displayName.slice(0, 1)
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate inline-flex items-center gap-1">
                          {m.role === 'owner' && <Crown className="w-3.5 h-3.5 text-[#FDE047]" />}
                          <span>{m.displayName}</span>
                          {m.isSelf && <span className="text-[10px] text-amber-300">(أنت)</span>}
                        </p>
                        {m.displayLabel && <p className="text-[11px] text-slate-400">{m.displayLabel}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-[#FDE68A] tabular-nums">
                    <span className="inline-flex items-center gap-0.5">
                      <Hash className="w-3 h-3 text-[#F59E0B]" />
                      {m.numericId || '—'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {m.isSelf ? (
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${meta.color}`}>
                        {meta.label}
                      </span>
                    ) : (
                      <select
                        disabled={isBusy}
                        value={m.role}
                        onChange={(e) => void handleChangeRole(m, e.target.value as AdminRole)}
                        className="px-2.5 py-1 rounded-lg bg-[#07080C] border border-white/10 text-xs text-white"
                      >
                        <option value="moderator">مشرف بثوث وبلاغات</option>
                        <option value="finance">مالية وأسعار</option>
                        <option value="support">دعم فني وإشعارات</option>
                        <option value="owner">مالك (كامل)</option>
                      </select>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-slate-300 max-w-[220px] truncate">
                    {m.role === 'owner'
                      ? 'جميع الصلاحيات'
                      : m.permissions.map((p) => PERM_LABELS[p] || p).join(' · ')}
                  </td>
                  <td className="px-4 py-3">
                    {!m.isSelf && m.role !== 'owner' ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRemove(m)}
                        aria-label="إزالة المشرف"
                        className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500">محمي</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
