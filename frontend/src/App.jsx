import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { AuditPage } from './pages/AuditPage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { ImportExportPage } from './pages/ImportExportPage.jsx';
import { InventoryPage } from './pages/InventoryPage.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { ProductsPage } from './pages/ProductsPage.jsx';
import { PromptPage } from './pages/PromptPage.jsx';
import { SalesPage } from './pages/SalesPage.jsx';

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="state-box" style={{ margin: 40 }}>Loading session...</div>;
  }
  if (!user) {
    return <Navigate to="/admin/login" replace />;
  }
  return children;
}

function PublicOnlyLogin() {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="state-box" style={{ margin: 40 }}>Loading session...</div>;
  }
  if (user) {
    return <Navigate to="/admin/dashboard" replace />;
  }
  return <LoginPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/admin/login" element={<PublicOnlyLogin />} />
          <Route path="/login" element={<PublicOnlyLogin />} />
          <Route
            path="/admin"
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="products" element={<ProductsPage />} />
            <Route path="inventory" element={<InventoryPage />} />
            <Route path="sales" element={<SalesPage />} />
            <Route path="import-export" element={<ImportExportPage />} />
            <Route path="prompt" element={<PromptPage />} />
            <Route path="audit" element={<AuditPage />} />
          </Route>
          <Route path="/dashboard" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/products" element={<Navigate to="/admin/products" replace />} />
          <Route path="/inventory" element={<Navigate to="/admin/inventory" replace />} />
          <Route path="/sales" element={<Navigate to="/admin/sales" replace />} />
          <Route path="/import-export" element={<Navigate to="/admin/import-export" replace />} />
          <Route path="/prompt" element={<Navigate to="/admin/prompt" replace />} />
          <Route path="/audit" element={<Navigate to="/admin/audit" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
