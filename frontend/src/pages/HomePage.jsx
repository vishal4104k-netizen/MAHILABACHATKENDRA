import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Layers, RefreshCw, Server, XCircle } from 'lucide-react';
import apiClient from '../api/client';
import { useLanguage } from '../i18n/LanguageContext';

export default function HomePage() {
  const { t } = useLanguage();
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const checkHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.get('/health');
      setHealth(response.data?.data || null);
    } catch (err) {
      setHealth(null);
      setError(err.response?.data?.message || err.message || 'Unable to reach backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  return (
    <div className="space-y-6">
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
        <h2 className="text-2xl font-bold text-slate-900">{t.welcomeTitle}</h2>
        <p className="mt-2 text-slate-600 text-sm leading-relaxed">{t.welcomeDesc}</p>
        <div className="mt-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
          <Layers className="w-4 h-4 text-indigo-600" />
          <span>
            {t.hierarchyLabel}: {t.hierarchyFlow}
          </span>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Server className="w-5 h-5 text-indigo-600" />
              <h3 className="text-base font-semibold text-slate-900">{t.backendStatusTitle}</h3>
            </div>
            <button
              type="button"
              onClick={checkHealth}
              disabled={loading}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t.retry}
            </button>
          </div>

          {loading ? (
            <p className="text-sm text-slate-500">{t.checkingStatus}</p>
          ) : health ? (
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                <CheckCircle2 className="w-4 h-4" />
                <span>{t.connected}</span>
              </div>
              <dl className="mt-3 text-xs text-slate-600 space-y-1">
                <div>
                  <span className="font-medium text-slate-800">Service:</span> {health.service}
                </div>
                <div>
                  <span className="font-medium text-slate-800">Phase:</span> {health.phase}
                </div>
                <div>
                  <span className="font-medium text-slate-800">Database:</span>{' '}
                  <span
                    className={
                      health.database === 'connected'
                        ? 'text-emerald-700 font-medium'
                        : 'text-amber-700 font-medium'
                    }
                  >
                    {health.database}
                  </span>
                </div>
                <div>
                  <span className="font-medium text-slate-800">Timestamp:</span> {health.timestamp}
                </div>
              </dl>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-sm font-medium text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-full">
                <XCircle className="w-4 h-4" />
                <span>{t.disconnected}</span>
              </div>
              {error && <p className="text-xs text-rose-600">{error}</p>}
            </div>
          )}
        </section>

        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <h3 className="text-base font-semibold text-slate-900 mb-3">{t.architectureTitle}</h3>
          <ul className="space-y-2 text-sm text-slate-600">
            <li className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">{t.frontendStack}</li>
            <li className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">{t.backendStack}</li>
            <li className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">{t.databaseStack}</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
