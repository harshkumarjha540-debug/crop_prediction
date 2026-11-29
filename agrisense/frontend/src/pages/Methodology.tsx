import { api } from '../api';
import { Card, ErrorState, Loading, Note } from '../components/ui';
import { useAsync } from '../hooks';

const STAGES = [
  ['1. Problem definition', 'Seven inputs → ranked crop label plus probability, support, stability and explanation. README.md'],
  ['2. Data collection', 'Configurable CSV path, source reference, hash and profile. ml/data.py, data/DATASET.md'],
  ['3. Data preprocessing', 'Schema checks, duplicates, conflicting labels, leakage-safe 60/20/20 splits. ml/data.py, data/splits.csv'],
  ['4. Exploratory analysis', 'Real histograms, box plots, correlation and quality summary. ml/eda.py, reports/eda.json'],
  ['5. Feature engineering', 'Safe ratios compared by training CV and kept only if justified. ml/features.py'],
  ['6. Model selection', 'Dummy, logistic regression, KNN, tree, forest, SVC and Gaussian NB on identical folds. ml/experiments.py'],
  ['7. Model training', 'One seeded command, pipelines, logs and saved bundle. ml/train.py, reports/training_log.txt'],
  ['8. Model evaluation', 'Validation and frozen test metrics, calibration and confusion matrix. ml/evaluate.py'],
  ['9. Hyperparameter tuning', 'Grid search and sigmoid calibration inside training only. ml/tuning.py'],
  ['10. Model saving', 'Joblib bundle with pipeline, support detector, thresholds and metadata. models/'],
  ['11. FastAPI backend', 'Typed endpoints, validation, CORS, limits and structured logs. backend/app/'],
  ['12. React dashboard', 'Seven real pages with loading, error and model-missing states. frontend/src/pages/'],
  ['13. Model integration', 'Configurable API URL and aligned feature order from metadata. frontend/src/api.ts'],
  ['14. Testing', 'pytest and Vitest coverage for data, API, robustness and UI states. tests/, frontend/src/*.test.ts'],
  ['15. Deployment', 'Docker, Compose, health checks and documented hosting path. Dockerfile files, docker-compose.yml'],
  ['16. URL generation', 'Verified local URLs reported after running the services. README.md'],
];

const FLOW = [
  'Dataset', 'Validation', 'Splitting', 'Preprocessing', 'Model Comparison', 'Tuning',
  'Calibration', 'Evaluation', 'Saved Artifacts', 'FastAPI', 'Dashboard', 'Robustness + Support',
];

export function MethodologyPage() {
  const meta = useAsync(api.metadata);

  if (meta.loading) return <Loading label="Loading reproducible run metadata…" />;
  if (meta.error) return <ErrorState message={meta.error.detail} modelMissing={meta.error.status === 503} onRetry={() => void meta.reload()} />;
  if (!meta.data) return null;

  return (
    <div className="space-y-6">
      <Card title="Pipeline diagram" subtitle="Dataset → Validation → Splitting → Preprocessing → Model Comparison → Tuning → Calibration → Evaluation → Saved Artifacts → FastAPI → Dashboard → Robustness and Support Checks">
        <div className="flex flex-wrap items-center gap-2">
          {FLOW.map((step, index) => (
            <span key={step} className="flex items-center gap-2">
              <span className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${index > 7 ? 'bg-amber-100 text-amber-900' : 'bg-forest-100 text-forest-900'}`}>
                {step}
              </span>
              {index < FLOW.length - 1 && <span className="text-forest-800/40">→</span>}
            </span>
          ))}
        </div>
      </Card>

      <Card title="All 16 stages and implementation evidence" subtitle="Each stage has executable code and a saved report or artifact.">
        <div className="grid gap-3 md:grid-cols-2">
          {STAGES.map(([title, evidence]) => (
            <details key={title} className="group rounded-xl border border-forest-900/10 bg-white p-3">
              <summary className="cursor-pointer text-sm font-semibold text-forest-900">{title}</summary>
              <p className="mt-2 text-xs leading-relaxed text-forest-800/70">{evidence}</p>
            </details>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Splitting and leakage prevention">
          <ul className="list-disc space-y-2 pl-5 text-sm text-forest-900">
            <li>Exact feature+label duplicates are removed before splitting.</li>
            <li>Stratified 60% train / 20% validation / 20% test, seed {meta.data.seed}.</li>
            <li>Row identifiers are saved in <code>data/splits.csv</code>.</li>
            <li>Imputation, scaling, ratios and calibration are fitted inside pipelines/folds.</li>
            <li>The label column never enters the feature matrix.</li>
            <li>The test set is evaluated only after thresholds are frozen.</li>
          </ul>
        </Card>
        <Card title="Abstention policy">
          <ul className="list-disc space-y-2 pl-5 text-sm text-forest-900">
            <li>Combines model probability, top-two margin, scaled k-NN support, neighbour conflict and perturbation stability.</li>
            <li>Thresholds are grid-searched on validation data with a coverage floor.</li>
            <li>Abstentions show ranked crops only as untrusted model outputs.</li>
            <li>Support is a diagnostic, not agronomic validation or a correctness guarantee.</li>
          </ul>
          <div className="mt-3 font-mono text-xs text-forest-800/70">
            {JSON.stringify(meta.data.abstention_thresholds)}
          </div>
        </Card>
      </div>

      <Card title="Scientific limitations">
        <ul className="list-disc space-y-2 pl-5 text-sm text-forest-900">
          {meta.data.limitations.map((item) => <li key={item}>{item}</li>)}
          <li>Missing variables can include irrigation, soil texture, cultivar, management, pests and economics.</li>
          <li>The dataset may not represent your farm, location, season or measurement process.</li>
          <li>This project studies sensitivity to changed measurements; it does not forecast future climate or prove climate resilience.</li>
        </ul>
        <div className="mt-4"><Note kind="warn">High confidence can still be wrong, and stable predictions can still be wrong.</Note></div>
      </Card>

      <Card title="Reproduce this run">
        <pre className="overflow-x-auto rounded-xl bg-forest-950 p-4 text-xs leading-relaxed text-forest-100">{`# from agrisense/
python -m venv .venv
.venv\\Scripts\\python.exe -m pip install -r requirements.txt
.venv\\Scripts\\python.exe -m ml.train
.venv\\Scripts\\python.exe -m pytest -q
.venv\\Scripts\\python.exe -m uvicorn backend.app.main:app --port 8000
# frontend/
npm install && npm run dev`}</pre>
        <div className="mt-3 text-xs text-forest-800/70">
          Package versions: {Object.entries(meta.data.package_versions).map(([key, value]) => `${key} ${value}`).join(' · ')}
        </div>
      </Card>
    </div>
  );
}
