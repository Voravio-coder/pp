import { Component, type ErrorInfo, type ReactNode, useState } from 'react';
import { AppShell, type NavRoute } from './components/AppShell';
import { SplashScreen } from './components/SplashScreen';
import { LoadingState, ToastProvider } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ActivitiesModule } from './modules/ActivitiesModule';
import {
  AuditLogsModule,
  OrgSettingsModule,
  ProfileModule,
  UsersAdminModule,
} from './modules/AdminProfileModule';
import { AnnouncementsModule, DocumentationModule } from './modules/AnnouncementsDocsModule';
import {
  CalendarModule,
  NotificationsModule,
  ReportsModule,
} from './modules/CalendarNotificationsReportsModule';
import { DashboardModule } from './modules/DashboardModule';
import { FinanceModule } from './modules/FinanceModule';
import { AgendaDetailWorkspace } from './modules/AgendaDetailWorkspace';
import { GovernanceModule } from './modules/GovernanceModule';
import { InventoryModule } from './modules/InventoryModule';
import { LettersModule } from './modules/LettersModule';
import { MembersModule } from './modules/MembersModule';

function SaktiTarunaWorkspace() {
  const { loading, user, orgConfig, can } = useAuth();
  const [showSplash, setShowSplash] = useState(true);
  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedAgendaId, setSelectedAgendaId] = useState<number | null>(null);
  const [agendaOrigin, setAgendaOrigin] = useState<'activities' | 'finance'>('activities');

  const openAgendaFromFinance = (activityId: number) => {
    setAgendaOrigin('finance');
    setSelectedAgendaId(activityId);
  };

  const handleNavigate = (nextRoute: NavRoute) => {
    setSelectedAgendaId(null);
    setRoute(nextRoute);
  };

  const renderActiveModule = () => {
    if (selectedAgendaId && agendaOrigin === 'finance') {
      return (
        <AgendaDetailWorkspace
          activityId={selectedAgendaId}
          backLabel="Kembali ke Keuangan Kas"
          onBack={() => setSelectedAgendaId(null)}
        />
      );
    }

    switch (route) {
      case 'dashboard':
        return <DashboardModule onNavigate={handleNavigate} onUnreadCountChange={setUnreadCount} />;
      case 'members':
        return can('members:read') ? (
          <MembersModule />
        ) : (
          <DashboardModule onNavigate={handleNavigate} onUnreadCountChange={setUnreadCount} />
        );
      case 'governance':
        return <GovernanceModule />;
      case 'activities':
        return (
          <ActivitiesModule
            selectedActivityId={selectedAgendaId}
            onSelectActivity={(id) => {
              setAgendaOrigin('activities');
              setSelectedAgendaId(id);
            }}
          />
        );
      case 'finance':
        return can('finance:read') ? (
          <FinanceModule onOpenAgendaDetail={openAgendaFromFinance} />
        ) : (
          <DashboardModule onNavigate={handleNavigate} onUnreadCountChange={setUnreadCount} />
        );
      case 'inventory':
        return <InventoryModule />;
      case 'letters':
        return can('letters:read') ? (
          <LettersModule />
        ) : (
          <DashboardModule onNavigate={handleNavigate} onUnreadCountChange={setUnreadCount} />
        );
      case 'announcements':
        return <AnnouncementsModule />;
      case 'documentation':
        return <DocumentationModule />;
      case 'calendar':
        return <CalendarModule />;
      case 'notifications':
        return <NotificationsModule onUnreadCountChange={setUnreadCount} />;
      case 'reports':
        return can('reports:read') ? (
          <ReportsModule />
        ) : (
          <DashboardModule onNavigate={handleNavigate} onUnreadCountChange={setUnreadCount} />
        );
      case 'users_admin':
        return can('users:manage') ? (
          <UsersAdminModule />
        ) : (
          <DashboardModule onNavigate={handleNavigate} onUnreadCountChange={setUnreadCount} />
        );
      case 'audit':
        return can('audit:read') ? (
          <AuditLogsModule />
        ) : (
          <DashboardModule onNavigate={handleNavigate} onUnreadCountChange={setUnreadCount} />
        );
      case 'settings':
        return <OrgSettingsModule />;
      case 'profile':
        return user ? (
          <ProfileModule />
        ) : (
          <OrgSettingsModule />
        );
      default:
        return <DashboardModule onNavigate={handleNavigate} onUnreadCountChange={setUnreadCount} />;
    }
  };

  return (
    <>
      {showSplash && (
        <SplashScreen
          orgName={orgConfig.orgName}
          emblemUrl={orgConfig.emblemUrl}
          onDone={() => setShowSplash(false)}
        />
      )}

      {loading ? (
        <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-6">
          <div className="w-full max-w-md">
            <LoadingState rows={4} />
          </div>
        </div>
      ) : (
        <AppShell activeRoute={route} onNavigate={handleNavigate} unreadCount={unreadCount}>
          {renderActiveModule()}
        </AppShell>
      )}
    </>
  );
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(err: Error) {
    return { hasError: true, message: err?.message || 'Terjadi kesalahan antarmuka.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F6F2] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E4E2DC] rounded-lg p-6 space-y-3 text-center">
            <h1 className="font-display text-lg font-bold text-[#182026]">Gagal Memuat Halaman</h1>
            <p className="text-xs text-[#5C6770]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-md bg-[#A91D22] text-white text-xs font-semibold cursor-pointer"
            >
              Muat Ulang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <SaktiTarunaWorkspace />
        </AuthProvider>
      </ToastProvider>
    </AppErrorBoundary>
  );
}
