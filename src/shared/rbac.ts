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
  super_admin: 'Pengelola penuh sistem, konfigurasi organisasi, hak akses pengguna, dan audit keamanan.',
  ketua: 'Pimpinan organisasi dengan kewenangan persetujuan kegiatan, keuangan, dan laporan strategis.',
  wakil_ketua: 'Pengawasan operasional organisasi, evaluasi kegiatan, dan koordinasi antarbidang.',
  sekretaris: 'Pengelolaan database anggota, struktur kepengurusan, surat-menyurat, arsip, dan dokumentasi.',
  bendahara: 'Pencatatan transaksi kas, verifikasi bukti transaksi, dan penyusunan laporan keuangan.',
  koordinator_divisi: 'Pengelolaan agenda, program kerja, kepanitiaan, dan anggota pada divisinya.',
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

const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<Permission>> = {
  super_admin: new Set<Permission>([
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
  ]),
  ketua: new Set<Permission>([
    'dashboard:view',
    'members:read',
    'members:read_pii',
    'members:write',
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
    'audit:read',
  ]),
  wakil_ketua: new Set<Permission>([
    'dashboard:view',
    'members:read',
    'members:read_pii',
    'members:write',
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
  ]),
  sekretaris: new Set<Permission>([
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
  ]),
  bendahara: new Set<Permission>([
    'dashboard:view',
    'members:read',
    'members:read_pii',
    'governance:read',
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
  ]),
  koordinator_divisi: new Set<Permission>([
    'dashboard:view',
    'members:read',
    'members:write',
    'governance:read',
    'activities:read',
    'activities:write',
    'activities:approve',
    'activities:participate',
    'finance:read',
    'finance:write',
    'finance:approve',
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
  ]),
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
