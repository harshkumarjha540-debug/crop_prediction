import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ComparePage } from './pages/Compare';
import { DemoPage } from './pages/Demo';
import { EdaPage } from './pages/Eda';
import { FieldsPage } from './pages/Fields';
import { FeatureImportancePage } from './pages/FeatureImportance';
import { MeasurementCheckPage } from './pages/MeasurementCheck';
import { MethodologyPage } from './pages/Methodology';
import { ModelComparisonPage } from './pages/ModelComparison';
import { OverviewPage } from './pages/Overview';
import { PredictionPage } from './pages/Prediction';
import { ProfitAdvisorPage } from './pages/ProfitAdvisor';
import { ReportPage } from './pages/Report';
import { RobustnessPage } from './pages/Robustness';
import { TargetExplorerPage } from './pages/TargetExplorer';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/predict" element={<PredictionPage />} />
          <Route path="/profit-advisor" element={<ProfitAdvisorPage />} />
          <Route path="/target" element={<TargetExplorerPage />} />
          <Route path="/measurement-check" element={<MeasurementCheckPage />} />
          <Route path="/fields" element={<FieldsPage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/report" element={<ReportPage />} />
          <Route path="/demo" element={<DemoPage />} />
          <Route path="/eda" element={<EdaPage />} />
          <Route path="/models" element={<ModelComparisonPage />} />
          <Route path="/importance" element={<FeatureImportancePage />} />
          <Route path="/robustness" element={<RobustnessPage />} />
          <Route path="/methodology" element={<MethodologyPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
