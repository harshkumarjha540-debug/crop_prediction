import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../state/AuthContext';
import { StatusPill, formatPercent } from '../components/ui';
import { useI18n } from '../i18n';
export function HistoryPage() {
    const { user } = useAuth();
    const { t } = useI18n();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const loadHistory = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await api.history();
            setItems(data.items);
        }
        catch (err) {
            setError(err instanceof Error ? err.message : t('Failed to load history.'));
        }
        finally {
            setLoading(false);
        }
    };
    useEffect(() => {
        void loadHistory();
    }, []);
    return (<div className="space-y-6">
      <section className="surface p-6 md:p-8">
        <p className="eyebrow">{t('My history')}</p>
        <h2 className="mt-1 font-display text-2xl font-semibold text-forest-950">
          {user ? t("{name}'s recommendations", { name: user.name }) : t('Your recommendations')}
        </h2>
        <p className="mt-2 text-sm text-forest-800/70">
          {t('Saved recommendations linked to your account. Only you can see these records.')}
        </p>
        <div className="mt-4">
          <Link className="btn-secondary inline-flex" to="/recommend">
            {t('New recommendation')}
          </Link>
        </div>
      </section>

      <section className="surface p-6 md:p-8">
        {loading ? <p className="text-sm text-forest-800/70">{t('Loading history…')}</p> : null}
        {error ? (<div className="space-y-3">
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
              {error}
            </p>
            <button className="btn-secondary" type="button" onClick={loadHistory}>
              {t('Retry')}
            </button>
          </div>) : null}

        {!loading && !error && items.length === 0 ? (<div className="rounded-2xl border border-dashed border-forest-900/20 bg-cream/60 p-8 text-center">
            <p className="font-display text-xl text-forest-950">{t('No recommendation history yet')}</p>
            <p className="mt-2 text-sm text-forest-800/70">
              {t('Submit your first crop recommendation to see it saved here.')}
            </p>
            <Link className="btn-primary mt-5 inline-flex" to="/recommend">
              {t('Get crop recommendation')}
            </Link>
          </div>) : null}

        {!loading && !error && items.length > 0 ? (<div className="overflow-x-auto">
            <table className="data-table min-w-[760px]">
              <thead>
                <tr>
                  <th>{t('Date')}</th>
                  <th>{t('Prediction')}</th>
                  <th>{t('Status')}</th>
                  <th>{t('Top probability')}</th>
                  <th>{t('Inputs (N, P, K, T, H, pH, Rain)')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (<tr key={item.id}>
                    <td>{new Date(item.created_at).toLocaleString()}</td>
                    <td>{item.predicted_crop ?? t('None')}</td>
                    <td><StatusPill status={item.decision_status} /></td>
                    <td>{formatPercent(item.top_probability)}</td>
                    <td className="text-xs text-forest-800/80">
                      {item.inputs.N}, {item.inputs.P}, {item.inputs.K}, {item.inputs.temperature},{' '}
                      {item.inputs.humidity}, {item.inputs.ph}, {item.inputs.rainfall}
                    </td>
                  </tr>))}
              </tbody>
            </table>
          </div>) : null}
      </section>
    </div>);
}
