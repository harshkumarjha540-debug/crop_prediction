import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { I18nProvider } from './i18n';
import { AnalysisProvider } from './state/AnalysisContext';
import { AuthProvider, useAuth } from './state/AuthContext';
import { ClassifierPage } from './pages/Classifier';
import { CropDetailsPage } from './pages/CropDetails';
import { DashboardPage } from './pages/Dashboard';
import { FertilizerPage } from './pages/Fertilizer';
import { GuidancePage } from './pages/Guidance';
import { HelpPage } from './pages/Help';
import { HistoryPage } from './pages/History';
import { LocationPage } from './pages/Location';
import { LoginPage } from './pages/Login';
import { RegisterPage } from './pages/Register';
function RequireAuth({ children }) {
    const { user, authLoading } = useAuth();
    const location = useLocation();
    if (authLoading)
        return <div className="p-6 text-sm text-forest-800/70">Checking your session…</div>;
    if (!user) {
        const next = `${location.pathname}${location.search}`;
        return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace/>;
    }
    return children;
}
export default function App() {
    return (<I18nProvider>
      <AuthProvider>
        <AnalysisProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<DashboardPage />}/>
                <Route path="/recommend" element={<RequireAuth><ClassifierPage /></RequireAuth>}/>
                <Route path="/history" element={<RequireAuth><HistoryPage /></RequireAuth>}/>
                <Route path="/login" element={<LoginPage />}/>
                <Route path="/register" element={<RegisterPage />}/>
                <Route path="/classify" element={<Navigate to="/recommend" replace/>}/>
                <Route path="/crops/:cropSlug" element={<CropDetailsPage />}/>
                <Route path="/location" element={<LocationPage />}/>
                <Route path="/fertilizer" element={<FertilizerPage />}/>
                <Route path="/guidance" element={<GuidancePage />}/>
                <Route path="/help" element={<HelpPage />}/>
                <Route path="*" element={<Navigate to="/" replace/>}/>
              </Route>
            </Routes>
          </BrowserRouter>
        </AnalysisProvider>
      </AuthProvider>
    </I18nProvider>);
}
