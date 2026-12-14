import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  Camera,
  ChevronRight,
  FileText,
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  Network,
  Package,
  Settings,
  ShieldAlert,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS, type Permission } from '../shared/rbac';
import { SafeImage } from './ui';

export type NavRoute =
  | 'dashboard'
  | 'members'
  | 'governance'
  | 'activities'
  | 'finance'
  | 'inventory'
  | 'letters'
  | 'announcements'
  | 'documentation'
  | 'calendar'
  | 'notifications'
  | 'reports'
  | 'users_admin'
  | 'audit'
  | 'settings'
  | 'profile';

interface NavItem {
  id: NavRoute;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
  group: 'utama' | 'organisasi' | 'operasional' | 'sistem';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Beranda', icon: Home, group: 'utama' },
  { id: 'announcements', label: 'Pengumuman', icon: Megaphone, permission: 'announcements:read', group: 'utama' },
  { id: 'calendar', label: 'Kalender', icon: CalendarDays, permission: 'calendar:read', group: 'utama' },
  { id: 'notifications', label: 'Notifikasi', icon: Bell, group: 'utama' },

  { id: 'members', label: 'Anggota', icon: Users, permission: 'members:read', group: 'organisasi' },
  { id: 'governance', label: 'Kepengurusan', icon: Network, permission: 'governance:read', group: 'organisasi' },
  { id: 'activities', label: 'Kegiatan', icon: CalendarDays, permission: 'activities:read', group: 'organisasi' },
  { id: 'documentation', label: 'Dokumentasi', icon: Camera, permission: 'docs:read', group: 'organisasi' },

  { id: 'finance', label: 'Keuangan Kas', shortLabel: 'Kas', icon: Wallet, permission: 'finance:read', group: 'operasional' },
  { id: 'inventory', label: 'Inventaris', icon: Package, permission: 'inventory:read', group: 'operasional' },
  { id: 'letters', label: 'Surat-Menyurat', shortLabel: 'Surat', icon: FileText, permission: 'letters:read', group: 'operasional' },
  { id: 'reports', label: 'Laporan & Statistik', shortLabel: 'Laporan', icon: BarChart3, permission: 'reports:read', group: 'operasional' },

  { id: 'users_admin', label: 'Pengguna & Role', icon: UserCheck, permission: 'users:manage', group: 'sistem' },
  { id: 'audit', label: 'Log Audit', icon: ShieldAlert, permission: 'audit:read', group: 'sistem' },
  { id: 'settings', label: 'Pengaturan', icon: Settings, group: 'sistem' },
];

const GROUP_LABELS: Record<NavItem['group'], string> = {
  utama: 'Utama',
  organisasi: 'Organisasi',
  operasional: 'Operasional',
  sistem: 'Administrasi Sistem',
};

export function AppShell({
  activeRoute,
  onNavigate,
  unreadCount,
  children,
}: {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  unreadCount: number;
  children: React.ReactNode;
}) {
  const { user, orgConfig, can, logout } = useAuth();
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [tabletMenuOpen, setTabletMenuOpen] = useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => !item.permission || can(item.permission));
  const activeNavObj =
    visibleItems.find((i) => i.id === activeRoute) ??
    (activeRoute === 'profile' ? { id: 'profile', label: 'Profil Saya' } : { id: 'dashboard', label: 'Beranda' });

  // Bottom bar primary slots (max 4 + Lainnya = 5 clean thumb targets)
  const mobilePrimaryIds: NavRoute[] = can('finance:read')
    ? ['dashboard', 'activities', 'finance', 'members']
    : ['dashboard', 'activities', 'announcements', 'members'];
  const mobilePrimaryItems = mobilePrimaryIds
    .map((id) => visibleItems.find((i) => i.id === id))
    .filter((item): item is NavItem => Boolean(item));
  const mobileSecondaryItems = visibleItems.filter((item) => !mobilePrimaryIds.includes(item.id));

  const renderNavGroups = (onPick: (r: NavRoute) => void) => (
    <div className="space-y-5">
      {(['utama', 'organisasi', 'operasional', 'sistem'] as const).map((groupKey) => {
        const items = visibleItems.filter((i) => i.group === groupKey);
        if (items.length === 0) return null;
        return (
          <div key={groupKey}>
            <p className="px-3 mb-1.5 text-[11px] font-semibold text-[#5C6770] tracking-wide">
              {GROUP_LABELS[groupKey]}
            </p>
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onPick(item.id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 h-9 rounded-md text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-[#A91D22] text-white'
                        : 'text-[#182026] hover:bg-[#EFECE5]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && unreadCount > 0 && (
                      <span
                        className={`font-mono tabular-nums text-[11px] px-1.5 py-0.5 rounded ${
                          isActive ? 'bg-white/20 text-white' : 'bg-[#EFECE5] text-[#A91D22] font-semibold'
                        }`}
                      >
                        {unreadCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F6F2] text-[#182026] flex">
      {/* Desktop Sidebar (lg+) */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#E4E2DC] z-30">
        <div className="h-14 px-4 border-b border-[#E4E2DC] flex items-center gap-2.5 shrink-0">
          <SafeImage
            src={orgConfig.emblemUrl}
            alt={orgConfig.orgName}
            className="w-8 h-8 rounded object-cover border border-[#E4E2DC] shrink-0"
            fallbackText="KR"
          />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#182026] truncate">
              {orgConfig.orgName || 'Kumpulan Remaja'}
            </p>
            <p className="text-[11px] text-[#5C6770] truncate">{orgConfig.subUnit}</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">{renderNavGroups(onNavigate)}</nav>

        <div className="p-3 border-t border-[#E4E2DC] shrink-0">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className={`w-full flex items-center gap-2.5 p-2 rounded-md text-left transition-colors cursor-pointer ${
                  activeRoute === 'profile' ? 'bg-[#EFECE5]' : 'hover:bg-[#F7F6F2]'
                }`}
              >
                <SafeImage
                  src={user.avatarUrl}
                  alt={user.displayName || 'Profil'}
                  className="w-8 h-8 rounded-md object-cover border border-[#E4E2DC] shrink-0"
                  fallbackText={user.displayName || 'KR'}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#182026] truncate">{user.displayName}</p>
                  <p className="text-[11px] text-[#5C6770] truncate">{ROLE_LABELS[user.role]}</p>
                </div>
              </button>
              <button
                type="button"
                onClick={logout}
                className="mt-1 w-full flex items-center gap-2 px-2.5 h-8 rounded-md text-xs font-medium text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Pengurus</span>
              </button>
            </>
          ) : (
            <div className="space-y-2">
              <div className="px-2 py-1.5 rounded-md bg-[#F7F6F2] border border-[#E4E2DC]">
                <p className="text-xs font-semibold text-[#182026]">Mode Pengunjung</p>
                <p className="text-[11px] text-[#5C6770]">Akses lihat data (baca-saja)</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="w-full flex items-center justify-center gap-2 px-2.5 h-9 rounded-md text-xs font-semibold bg-[#1E3A34] text-white hover:bg-[#162C27] transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Login Pengurus</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Tablet Slide-Over Drawer (md only) */}
      {tabletMenuOpen && (
        <div className="fixed inset-0 z-50 hidden md:flex lg:hidden">
          <div className="fixed inset-0 bg-[#182026]/40" onClick={() => setTabletMenuOpen(false)} />
          <aside className="relative z-10 w-68 bg-white h-full border-r border-[#E4E2DC] flex flex-col">
            <div className="h-14 px-4 border-b border-[#E4E2DC] flex items-center justify-between">
              <span className="font-display text-sm font-bold">{orgConfig.orgName || 'Kumpulan Remaja'}</span>
              <button
                type="button"
                onClick={() => setTabletMenuOpen(false)}
                className="p-1.5 text-[#5C6770] hover:text-[#182026]"
                aria-label="Tutup menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3">
              {renderNavGroups((r) => {
                onNavigate(r);
                setTabletMenuOpen(false);
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (Desktop / Tablet = 56px, Mobile = 52px) */}
        <header className="sticky top-0 z-30 h-[52px] md:h-14 bg-white/95 backdrop-blur-sm border-b border-[#E4E2DC] px-4 md:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setTabletMenuOpen(true)}
              className="hidden md:inline-flex lg:hidden items-center justify-center w-9 h-9 rounded-md border border-[#E4E2DC] text-[#182026]"
              aria-label="Buka navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>
            <SafeImage
              src={orgConfig.emblemUrl}
              alt={orgConfig.orgName}
              className="w-7 h-7 rounded object-cover border border-[#E4E2DC] md:hidden shrink-0"
              fallbackText="KR"
            />
            <div className="min-w-0 flex items-center gap-2 text-sm">
              <span className="hidden md:inline text-[#5C6770] whitespace-nowrap">
                {orgConfig.orgName}
              </span>
              <ChevronRight className="hidden md:inline w-3.5 h-3.5 text-[#8A949E] shrink-0" />
              <h1 className="font-display font-semibold text-[#182026] truncate">
                {activeNavObj.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              aria-label="Notifikasi"
              className="relative min-h-[40px] min-w-[40px] px-2.5 rounded-md border border-[#E4E2DC] bg-white hover:bg-[#F1EFE9] flex items-center justify-center gap-1.5 text-xs font-medium text-[#182026] cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="font-mono tabular-nums text-[11px] font-semibold text-[#A91D22]">
                  {unreadCount}
                </span>
              )}
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                aria-label="Profil pengurus"
                className="min-h-[40px] px-2 rounded-md border border-[#E4E2DC] bg-white hover:bg-[#F1EFE9] flex items-center gap-2 cursor-pointer"
              >
                <SafeImage
                  src={user.avatarUrl}
                  alt={user.displayName || 'Profil'}
                  className="w-6 h-6 rounded object-cover"
                  fallbackText={user.displayName || 'KR'}
                />
                <span className="hidden sm:inline text-xs font-medium text-[#182026] max-w-[120px] truncate">
                  {user.displayName}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                aria-label="Login pengurus di pengaturan"
                className="min-h-[40px] px-3 rounded-md border border-[#E4E2DC] bg-white hover:bg-[#F1EFE9] flex items-center gap-1.5 text-xs font-semibold text-[#1E3A34] cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Mode Pengunjung · Login</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 md:px-6 lg:px-8 py-5 md:py-7 pb-24 md:pb-10">
          <motion.div
            key={activeRoute}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Mobile Floating Bottom Navigation (< md) */}
      <nav
        aria-label="Navigasi utama mobile"
        className="md:hidden fixed bottom-2.5 left-3 right-3 z-40 bg-white/95 backdrop-blur-md border border-[#E4E2DC] rounded-2xl shadow-lg pb-safe"
      >
        <div className="grid grid-cols-5 h-[58px] items-center px-1">
          {mobilePrimaryItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onNavigate(item.id);
                }}
                className={`flex flex-col items-center justify-center min-h-[44px] rounded-xl transition-colors cursor-pointer ${
                  isActive ? 'text-[#A91D22]' : 'text-[#5C6770]'
                }`}
              >
                <Icon className="w-[20px] h-[20px]" />
                <span className={`text-[10px] mt-0.5 truncate max-w-[60px] ${isActive ? 'font-semibold' : 'font-medium'}`}>
                  {item.shortLabel || item.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            className={`flex flex-col items-center justify-center min-h-[44px] rounded-xl transition-colors cursor-pointer ${
              mobileMoreOpen || mobileSecondaryItems.some((i) => i.id === activeRoute)
                ? 'text-[#A91D22]'
                : 'text-[#5C6770]'
            }`}
          >
            <LayoutGrid className="w-[20px] h-[20px]" />
            <span className="text-[10px] font-medium mt-0.5">Lainnya</span>
          </button>
        </div>
      </nav>

      {/* Mobile More Bottom Sheet */}
      {mobileMoreOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex items-end">
          <div className="fixed inset-0 bg-[#182026]/45" onClick={() => setMobileMoreOpen(false)} />
          <div className="relative z-10 w-full bg-white rounded-t-3xl border-t border-[#E4E2DC] max-h-[82vh] flex flex-col pb-safe">
            <div className="w-10 h-1 bg-[#D5D1C8] rounded-full mx-auto mt-3 mb-1" />
            <div className="px-5 py-3 border-b border-[#E4E2DC] flex items-center justify-between">
              <div>
                <p className="font-display text-base font-bold text-[#182026]">Menu Organisasi</p>
                <p className="text-xs text-[#5C6770]">
                  {user ? `${user.displayName} · ${ROLE_LABELS[user.role]}` : 'Mode Pengunjung (Baca-Saja)'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#5C6770]"
                aria-label="Tutup menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-2 gap-2.5">
              {mobileSecondaryItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-left min-h-[48px] cursor-pointer ${
                      isActive
                        ? 'bg-[#A91D22] text-white border-[#A91D22]'
                        : 'bg-[#F7F6F2] text-[#182026] border-[#E4E2DC]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-semibold truncate">{item.label}</span>
                  </button>
                );
              })}
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    void logout();
                  }}
                  className="col-span-2 flex items-center justify-center gap-2.5 p-3 rounded-xl border bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] text-left min-h-[48px] cursor-pointer"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-semibold truncate">Keluar Pengurus</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('settings');
                    setMobileMoreOpen(false);
                  }}
                  className="flex items-center gap-2.5 p-3 rounded-xl border bg-[#1E3A34] text-white border-[#1E3A34] text-left min-h-[48px]"
                >
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span className="text-xs font-semibold truncate">Login Pengurus</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
