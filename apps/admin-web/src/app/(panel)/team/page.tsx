'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Pencil, Plus, Shield, Trash2, UserPlus } from 'lucide-react';
import { STAFF_PERMISSION_LABELS, STAFF_PERMISSIONS } from '@milkmania/shared';
import { teamApi, type StaffRoleDto, type StaffUserDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

export default function TeamPage() {
  const { showToast } = useToast();
  const { canWrite, canEdit, canDelete } = useAuthority();
  const canCreateTeam = canWrite('admin_team');
  const canEditTeam = canEdit('admin_team');
  const canDeleteTeam = canDelete('admin_team');
  const [roles, setRoles] = useState<StaffRoleDto[]>([]);
  const [staff, setStaff] = useState<StaffUserDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [roleDrawer, setRoleDrawer] = useState(false);
  const [editingRole, setEditingRole] = useState<StaffRoleDto | null>(null);
  const [rName, setRName] = useState('');
  const [rDesc, setRDesc] = useState('');
  const [rPerms, setRPerms] = useState<string[]>(['MANAGE_ORDERS', 'MANAGE_TICKETS']);

  const [staffDrawer, setStaffDrawer] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffUserDto | null>(null);
  const [sName, setSName] = useState('');
  const [sPhone, setSPhone] = useState('');
  const [sEmail, setSEmail] = useState('');
  const [sPass, setSPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [sRoleId, setSRoleId] = useState('');
  const [saving, setSaving] = useState(false);
  const [togglingStaffId, setTogglingStaffId] = useState<string | null>(null);

  const [deleteRoleTarget, setDeleteRoleTarget] = useState<StaffRoleDto | null>(null);
  const [deleteStaffTarget, setDeleteStaffTarget] = useState<StaffUserDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [rRes, sRes] = await Promise.all([
        teamApi.listRoles(signal),
        teamApi.listStaff(signal),
      ]);
      setRoles(rRes.items);
      setStaff(sRes.items);
      if (rRes.items[0]) {
        const firstId = rRes.items[0].id;
        setSRoleId((prev) => prev || firstId);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Could not load team roles.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void loadAll(c.signal);
    return () => c.abort();
  }, [loadAll]);

  const togglePerm = (perm: string) => {
    setRPerms((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const openCreateRole = () => {
    setEditingRole(null);
    setRName('');
    setRDesc('');
    setRPerms(['MANAGE_ORDERS', 'MANAGE_TICKETS']);
    setRoleDrawer(true);
  };

  const openEditRole = (role: StaffRoleDto) => {
    setEditingRole(role);
    setRName(role.name);
    setRDesc(role.description ?? '');
    setRPerms([...role.permissions]);
    setRoleDrawer(true);
  };

  const openCreateStaff = () => {
    setEditingStaff(null);
    setSName('');
    setSPhone('');
    setSEmail('');
    setSPass('');
    setShowPass(false);
    setSRoleId(roles[0]?.id ?? '');
    setStaffDrawer(true);
  };

  const openEditStaff = (u: StaffUserDto) => {
    setEditingStaff(u);
    setSName(u.fullName);
    setSPhone(u.phone);
    setSEmail(u.email ?? '');
    setSPass('');
    setShowPass(false);
    setSRoleId(u.staffRole?.id ?? roles[0]?.id ?? '');
    setStaffDrawer(true);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (rPerms.length === 0) {
      showToast('Select at least one permission for this role.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingRole) {
        await teamApi.updateRole(editingRole.id, {
          name: rName.trim(),
          description: rDesc.trim() || null,
          permissions: rPerms,
        });
        showToast(`Updated role "${rName.trim()}".`);
      } else {
        await teamApi.createRole({
          name: rName.trim(),
          description: rDesc.trim() || undefined,
          permissions: rPerms,
        });
        showToast(`Created role "${rName.trim()}".`);
      }
      setRoleDrawer(false);
      setEditingRole(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not save role.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      if (editingStaff) {
        await teamApi.updateStaff(editingStaff.id, {
          fullName: sName.trim(),
          phone: sPhone.trim(),
          email: sEmail.trim() || null,
          staffRoleId: sRoleId,
          ...(sPass.trim().length > 0 ? { password: sPass } : {}),
        });
        showToast(
          `Updated "${sName.trim()}"${sPass.trim() ? ' (password reset)' : ''}.`,
        );
      } else {
        await teamApi.createStaff({
          fullName: sName.trim(),
          phone: sPhone.trim(),
          email: sEmail.trim() || undefined,
          password: sPass,
          staffRoleId: sRoleId,
        });
        showToast(`Added team member "${sName.trim()}". They can sign in on the Admin portal.`);
      }
      setStaffDrawer(false);
      setEditingStaff(null);
      setSPass('');
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not save team member.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!deleteRoleTarget || deleting) return;
    setDeleting(true);
    try {
      await teamApi.deleteRole(deleteRoleTarget.id);
      showToast(`Deleted role "${deleteRoleTarget.name}".`);
      setDeleteRoleTarget(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not delete role.',
        'error',
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteStaff = async () => {
    if (!deleteStaffTarget || deleting) return;
    setDeleting(true);
    try {
      await teamApi.deleteStaff(deleteStaffTarget.id);
      showToast(`Removed team member "${deleteStaffTarget.fullName}".`);
      setDeleteStaffTarget(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not remove team member.',
        'error',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Team &amp; Sub-User Permissions
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Create custom roles with exact screen permissions — sub-users sign in at this portal and see only their allowed screens
          </p>
        </div>
        {canCreateTeam ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openCreateRole}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-4 py-2 text-sm font-semibold text-hills-text hover:bg-hills-subtle"
            >
              <Plus className="h-4 w-4" />
              New Role
            </button>
            <button
              type="button"
              onClick={openCreateStaff}
              disabled={roles.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              Add Sub-User
            </button>
          </div>
        ) : null}
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadAll()} /> : null}

      <div className="space-y-6">
        {/* Custom Roles */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-hills-green" />
              <h2 className="text-base font-semibold text-hills-text">
                Custom Roles ({roles.length})
              </h2>
            </div>
          </div>
          {loading ? (
            <TableSkeleton rows={3} cols={4} />
          ) : roles.length === 0 ? (
            <EmptyState
              title="No custom roles yet"
              description="Create roles like Operations Manager or Catalog Editor to delegate access safely."
              actionLabel={canCreateTeam ? 'New Role' : undefined}
              onAction={canCreateTeam ? openCreateRole : undefined}
            />
          ) : (
            <DataTable<StaffRoleDto>
              columns={((): TableColumn<StaffRoleDto>[] => [
                {
                  key: 'name',
                  header: 'Role Name',
                  sortValue: (r) => r.name,
                  render: (r) => (
                    <div>
                      <p className="font-semibold text-hills-text">{r.name}</p>
                      {r.description ? (
                        <p className="text-xs text-hills-secondary">{r.description}</p>
                      ) : null}
                    </div>
                  ),
                },
                {
                  key: 'permissions',
                  header: 'Allowed Permissions',
                  sortValue: (r) => r.permissions.length,
                  render: (r) => (
                    <div className="flex flex-wrap gap-1.5">
                      {r.permissions.map((p) => (
                        <span
                          key={p}
                          className="rounded-full bg-hills-green-soft px-2 py-0.5 text-[11px] font-medium text-hills-green"
                        >
                          {STAFF_PERMISSION_LABELS[p] ?? p}
                        </span>
                      ))}
                    </div>
                  ),
                },
                {
                  key: 'users',
                  header: 'Users',
                  align: 'right',
                  sortValue: (r) => r._count?.users ?? 0,
                  render: (r) => (
                    <span className="font-semibold tabular-nums text-hills-text">
                      {r._count?.users ?? 0}
                    </span>
                  ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (r) => (
                    <div
                      className="inline-flex items-center justify-end gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canEditTeam ? (
                        <button
                          type="button"
                          onClick={() => openEditRole(r)}
                          className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      ) : null}
                      {canDeleteTeam ? (
                        <button
                          type="button"
                          onClick={() => setDeleteRoleTarget(r)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-hills-danger hover:bg-red-100"
                          aria-label={`Delete role ${r.name}`}
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      ) : null}
                    </div>
                  ),
                },
              ])()}
              rows={roles}
              rowKey={(r) => r.id}
              onRowClick={canEditTeam ? openEditRole : undefined}
              clientPagination
              defaultPageSize={10}
            />
          )}
        </section>

        {/* Sub-Users */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-hills-text">
            Sub-Users ({staff.length})
          </h2>
          {loading ? (
            <TableSkeleton rows={3} cols={5} />
          ) : staff.length === 0 ? (
            <EmptyState
              title="No sub-users added yet"
              description="Add team members and assign them a custom permission role."
              actionLabel={canCreateTeam ? 'Add Sub-User' : undefined}
              onAction={canCreateTeam ? openCreateStaff : undefined}
            />
          ) : (
            <DataTable<StaffUserDto>
              columns={((): TableColumn<StaffUserDto>[] => [
                {
                  key: 'name',
                  header: 'Team Member',
                  sortValue: (u) => u.fullName,
                  render: (u) => (
                    <div>
                      <p className="font-semibold text-hills-text">{u.fullName}</p>
                      <p className="text-xs text-hills-secondary">
                        {u.phone} {u.email ? `· ${u.email}` : ''}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'role',
                  header: 'Assigned Role',
                  sortValue: (u) => u.staffRole?.name ?? null,
                  render: (u) => (
                    <span className="inline-flex items-center rounded-full bg-hills-green-soft px-2.5 py-0.5 text-xs font-semibold text-hills-green">
                      {u.staffRole?.name ?? 'Unassigned'}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  sortValue: (u) => (u.isActive ? 1 : 0),
                  render: (u) => (
                    <StatusBadge
                      label={u.isActive ? 'Active' : 'Paused'}
                      tone={u.isActive ? 'green' : 'neutral'}
                    />
                  ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (u) => (
                    <div
                      className="inline-flex flex-wrap items-center justify-end gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canEditTeam ? (
                        <button
                          type="button"
                          onClick={() => openEditStaff(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      ) : null}
                      {canEditTeam ? (
                        <button
                          type="button"
                          disabled={togglingStaffId === u.id}
                          onClick={async () => {
                            if (togglingStaffId) return;
                            setTogglingStaffId(u.id);
                            try {
                              await teamApi.toggleStaff(u.id, !u.isActive);
                              showToast(
                                `${u.fullName} is now ${u.isActive ? 'paused' : 'active'}.`,
                              );
                              await loadAll();
                            } catch (err) {
                              showToast(
                                err instanceof ApiClientError
                                  ? err.userMessage
                                  : 'Could not update team member status.',
                                'error',
                              );
                            } finally {
                              setTogglingStaffId(null);
                            }
                          }}
                          className="rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-hills-subtle disabled:opacity-50"
                        >
                          {togglingStaffId === u.id
                            ? 'Updating...'
                            : u.isActive
                              ? 'Pause'
                              : 'Enable'}
                        </button>
                      ) : null}
                      {canDeleteTeam ? (
                        <button
                          type="button"
                          onClick={() => setDeleteStaffTarget(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-hills-danger hover:bg-red-100"
                          aria-label={`Remove ${u.fullName}`}
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      ) : null}
                    </div>
                  ),
                },
              ])()}
              rows={staff}
              rowKey={(u) => u.id}
              onRowClick={canEditTeam ? openEditStaff : undefined}
              clientPagination
              defaultPageSize={10}
            />
          )}
        </section>
      </div>

      {/* Create / Edit Role Drawer */}
      <SlideOverDrawer
        open={roleDrawer}
        onClose={() => {
          setRoleDrawer(false);
          setEditingRole(null);
        }}
        title={editingRole ? `Edit Role: ${editingRole.name}` : 'Create Permission Role'}
      >
        <form onSubmit={handleSaveRole} className="space-y-4">
          <div>
            <label htmlFor="r-name" className="block text-sm font-medium">Role Name *</label>
            <input
              id="r-name"
              type="text"
              required
              value={rName}
              onChange={(e) => setRName(e.target.value)}
              placeholder="e.g. Support & Order Manager"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="r-desc" className="block text-sm font-medium">Description</label>
            <input
              id="r-desc"
              type="text"
              value={rDesc}
              onChange={(e) => setRDesc(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
              Select Allowed Permissions
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STAFF_PERMISSIONS.map((perm) => (
                <label
                  key={perm}
                  className="flex items-center gap-2 rounded-lg border border-hills-border px-3 py-2 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={rPerms.includes(perm)}
                    onChange={() => togglePerm(perm)}
                    className="h-4 w-4 rounded border-hills-border text-hills-green"
                  />
                  <span>{STAFF_PERMISSION_LABELS[perm] ?? perm}</span>
                </label>
              ))}
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? 'Saving...' : editingRole ? 'Save Role Changes' : 'Create Role'}
          </button>
        </form>
      </SlideOverDrawer>

      {/* Create / Edit Staff Drawer */}
      <SlideOverDrawer
        open={staffDrawer}
        onClose={() => {
          setStaffDrawer(false);
          setEditingStaff(null);
        }}
        title={editingStaff ? `Edit Sub-User: ${editingStaff.fullName}` : 'Add Sub-User'}
      >
        <form onSubmit={handleSaveStaff} autoComplete="off" className="space-y-4">
          <div>
            <label htmlFor="s-name" className="block text-sm font-medium">Full Name *</label>
            <input
              id="s-name"
              name="staff-full-name"
              type="text"
              autoComplete="off"
              required
              value={sName}
              onChange={(e) => setSName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="s-phone" className="block text-sm font-medium">Phone *</label>
              <input
                id="s-phone"
                name="staff-mobile-number"
                type="tel"
                autoComplete="off"
                required
                value={sPhone}
                onChange={(e) => setSPhone(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="s-email" className="block text-sm font-medium">Email</label>
              <input
                id="s-email"
                name="staff-contact-email"
                type="email"
                autoComplete="off"
                value={sEmail}
                onChange={(e) => setSEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="s-role" className="block text-sm font-medium">Assign Role *</label>
            <select
              id="s-role"
              required
              value={sRoleId}
              onChange={(e) => setSRoleId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
            >
              {roles.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="s-pass" className="block text-sm font-medium">
              {editingStaff
                ? 'Reset Password (optional, min 8 chars)'
                : 'Password * (min 8 chars)'}
            </label>
            <div className="relative mt-1">
              <input
                id="s-pass"
                name="staff-portal-password"
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={editingStaff ? undefined : 8}
                required={!editingStaff}
                placeholder={editingStaff ? 'Leave blank to keep current password' : ''}
                value={sPass}
                onChange={(e) => setSPass(e.target.value)}
                className="w-full rounded-xl border border-hills-border py-2 pl-3 pr-10 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-hills-muted"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? 'Saving...' : editingStaff ? 'Save Sub-User Changes' : 'Create Sub-User'}
          </button>
        </form>
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(deleteRoleTarget)}
        title="Delete permission role?"
        description={
          deleteRoleTarget
            ? `Delete "${deleteRoleTarget.name}"? Roles that still have assigned team members must be reassigned first.`
            : ''
        }
        confirmLabel="Delete Role"
        tone="danger"
        isSubmitting={deleting}
        onClose={() => setDeleteRoleTarget(null)}
        onConfirm={() => void handleDeleteRole()}
      />

      <ConfirmDialog
        open={Boolean(deleteStaffTarget)}
        title="Remove team member?"
        description={
          deleteStaffTarget
            ? `Remove ${deleteStaffTarget.fullName} and immediately sign them out of the Admin portal?`
            : ''
        }
        confirmLabel="Remove Member"
        tone="danger"
        isSubmitting={deleting}
        onClose={() => setDeleteStaffTarget(null)}
        onConfirm={() => void handleDeleteStaff()}
      />
    </div>
  );
}
