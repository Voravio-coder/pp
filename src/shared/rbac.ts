export const USER_ROLES = [
  'super_admin',
  'ketua',
  'wakil_ketua',
  'sekretaris',
  'bendahara',
  'koordinator_divisi',
  'anggota',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  ketua: 'Ketua',
  wakil_ketua: 'Wakil Ketua',
  sekretaris: 'Sekretaris',
  bendahara: 'Bendahara',
  koordinator_divisi: 'Koordinator Divisi',
  anggota: 'Anggota',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  super_admin: 'Admin penuh organisasi dengan seluruh hak akses pengelolaan data, kepengurusan, keuangan, dan pengaturan sistem.',
  ketua: 'Admin penuh organisasi dengan seluruh hak akses pengelolaan data, kepengurusan, keuangan, dan pengaturan sistem.',
  wakil_ketua: 'Admin penuh organisasi dengan seluruh hak akses pengelolaan data, kepengurusan, keuangan, dan pengaturan sistem.',
  sekretaris: 'Admin penuh organisasi dengan seluruh hak akses pengelolaan data, kepengurusan, keuangan, dan pengaturan sistem.',
  bendahara: 'Admin penuh organisasi dengan seluruh hak akses pengelolaan data, kepengurusan, keuangan, dan pengaturan sistem.',
  koordinator_divisi: 'Admin penuh organisasi dengan seluruh hak akses pengelolaan data, kepengurusan, keuangan, dan pengaturan sistem.',
  anggota: 'Akses informasi pengumuman, kalender kegiatan, pendaftaran peserta, dan profil pribadi.',
};

export type Permission =
  | 'dashboard:view'
  | 'members:read'
  | 'members:read_pii'
  | 'members:write'
  | 'members:delete'
  | 'governance:read'
  | 'governance:write'
  | 'activities:read'
  | 'activities:write'
  | 'activities:approve'
  | 'activities:participate'
  | 'finance:read'
  | 'finance:write'
  | 'finance:approve'
  | 'finance:correct'
  | 'finance:export'
  | 'inventory:read'
  | 'inventory:write'
  | 'inventory:loan_request'
  | 'inventory:loan_approve'
  | 'letters:read'
  | 'letters:write'
  | 'announcements:read'
  | 'announcements:write'
  | 'docs:read'
  | 'docs:write'
  | 'calendar:read'
  | 'calendar:write'
  | 'reports:read'
  | 'reports:export'
  | 'users:manage'
  | 'audit:read'
  | 'settings:manage';

const FULL_ADMIN_PERMISSIONS = new Set<Permission>([
  'dashboard:view',
  'members:read',
  'members:read_pii',
  'members:write',
  'members:delete',
  'governance:read',
  'governance:write',
  'activities:read',
  'activities:write',
  'activities:approve',
  'activities:participate',
  'finance:read',
  'finance:write',
  'finance:approve',
  'finance:correct',
  'finance:export',
  'inventory:read',
  'inventory:write',
  'inventory:loan_request',
  'inventory:loan_approve',
  'letters:read',
  'letters:write',
  'announcements:read',
  'announcements:write',
  'docs:read',
  'docs:write',
  'calendar:read',
  'calendar:write',
  'reports:read',
  'reports:export',
  'users:manage',
  'audit:read',
  'settings:manage',
]);

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  super_admin: FULL_ADMIN_PERMISSIONS,
  ketua: FULL_ADMIN_PERMISSIONS,
  wakil_ketua: FULL_ADMIN_PERMISSIONS,
  sekretaris: FULL_ADMIN_PERMISSIONS,
  bendahara: FULL_ADMIN_PERMISSIONS,
  koordinator_divisi: FULL_ADMIN_PERMISSIONS,
  anggota: new Set<Permission>([
    'dashboard:view',
    'members:read',
    'governance:read',
    'activities:read',
    'activities:participate',
    'inventory:read',
    'inventory:loan_request',
    'announcements:read',
    'docs:read',
    'calendar:read',
  ]),
};

export function isValidRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function getPermissionsForRole(role: UserRole): Permission[] {
  return Array.from(ROLE_PERMISSIONS[role] ?? []);
}
