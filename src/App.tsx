import { useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './contexts/ToastContext';
import { WmsDataProvider } from './contexts/WmsDataContext';
import { AppLayout, NavRoute } from './layouts/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProductsPage } from './pages/ProductsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { WarehousesPage } from './pages/WarehousesPage';
import { LocationsPage } from './pages/LocationsPage';
import { StockInPage } from './pages/StockInPage';
import { StockOutPage } from './pages/StockOutPage';
import { TransfersPage } from './pages/TransfersPage';
import { StockCountPage } from './pages/StockCountPage';
import { MovementsPage } from './pages/MovementsPage';
import { BarcodePage } from './pages/BarcodePage';
import { SuppliersPage } from './pages/SuppliersPage';
import { ReportsPage } from './pages/ReportsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { UsersPage } from './pages/UsersPage';
import { SettingsPage } from './pages/SettingsPage';

function MainShell() {
  const { firebaseUser, userProfile, authReady, isActiveUser } = useAuth();
  const [route, setRoute] = useState<NavRoute>('dashboard');

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-6 text-center">
          <div className="w-8 h-8 border-2 border-blue-900 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700">กำลังตรวจสอบสิทธิ์และการเชื่อมต่อฐานข้อมูล...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !firebaseUser.emailVerified || !userProfile || !isActiveUser) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (route) {
      case 'dashboard':
        return <DashboardPage onNavigate={setRoute} />;
      case 'products':
        return <ProductsPage />;
      case 'categories':
        return <CategoriesPage />;
      case 'warehouses':
        return <WarehousesPage />;
      case 'locations':
        return <LocationsPage />;
      case 'stock-in':
        return <StockInPage />;
      case 'stock-out':
        return <StockOutPage />;
      case 'transfers':
        return <TransfersPage />;
      case 'stock-count':
        return <StockCountPage />;
      case 'movements':
        return <MovementsPage />;
      case 'barcode':
        return <BarcodePage onNavigate={setRoute} />;
      case 'suppliers':
        return <SuppliersPage />;
      case 'reports':
        return <ReportsPage />;
      case 'notifications':
        return <NotificationsPage onNavigate={setRoute} />;
      case 'audit-logs':
        return <AuditLogsPage />;
      case 'users':
        return <UsersPage />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <WmsDataProvider>
      <AppLayout activeRoute={route} onNavigate={setRoute}>
        {renderPage()}
      </AppLayout>
    </WmsDataProvider>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <MainShell />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
