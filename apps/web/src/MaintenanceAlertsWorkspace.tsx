import { useCallback, useEffect, useState } from 'react';

type Alert = { id: string; assetLabel: string; assetSerial: string; assetType: string; severity: 'warning' | 'high' | 'critical'; status: 'open' | 'acknowledged' | 'resolved'; message: string; dueAt: string | null; dueHours: number | null; dueCycles: number | null; lastEvaluatedAt: string };
type Props = { accessToken: string };
async function call<T>(path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...init, headers: { Authorization: 'Bearer ' + token, ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
  const payload = await response.json() as { data?: T; error?: { message?: string } };
  if (!response.ok || payload.data === undefined) throw new Error(payload.error?.message || 'Maintenance alert request failed.');
  return payload.data;
}
export function MaintenanceAlertsWorkspace({ accessToken }: Props) {
  const [items, setItems] = useState<Alert[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const data = await call<Alert[]>('/api/v1/maintenance/alerts?limit=50', accessToken);
    setItems(data);
  }, [accessToken]);
  useEffect(() => { void Promise.resolve().then(() => load()).catch((e) => setError(e instanceof Error ? e.message : 'Unable to load alerts.')); }, [load]);
  async function run(path: string, method: 'POST', message: string) {
    setBusy(true); setError(''); setNotice('');
    try { await call(path, accessToken, { method, body: '{}' }); await load(); setNotice(message); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to update maintenance alerts.'); }
    finally { setBusy(false); }
  }
  const open = items.filter((item) => item.status !== 'resolved').length;
  const critical = items.filter((item) => item.severity === 'critical' && item.status !== 'resolved').length;
  return <section className="fleet-workspace">
    <div className="fleet-heading"><div><div className="eyebrow">MILESTONE 9 · MAINTENANCE ALERTS</div><h2>Maintenance alerts & escalation</h2><p>In-app due-item alerts with deterministic escalation and management acknowledgement.</p></div><span className="fleet-total"><strong>{open}</strong><span>Active alerts</span></span></div>
    {error && <p className="auth-error" role="alert">{error}</p>}{notice && <p className="fleet-readonly" role="status">{notice}</p>}
    <div className="inventory-kpis"><article><small>Active alerts</small><strong>{open}</strong></article><article><small>Critical · 7+ days overdue</small><strong>{critical}</strong></article><article><small>Awaiting acknowledgement</small><strong>{items.filter((item) => item.status === 'open').length}</strong></article><article><small>Resolved</small><strong>{items.filter((item) => item.status === 'resolved').length}</strong></article></div>
    <section className="fleet-panel"><div className="fleet-panel-heading"><div><span className="eyebrow">MANAGEMENT QUEUE</span><h3>Due-item escalation register</h3></div><button className="secondary-button" disabled={busy} onClick={() => void run('/api/v1/maintenance/alerts/evaluate', 'POST', 'Due items evaluated; alert queue refreshed.')}>{busy ? 'Evaluating…' : 'Evaluate due items'}</button></div>
      {items.length ? items.map((item) => <article className="component-row" key={item.id}><div><strong>{item.assetLabel} · {item.assetSerial}</strong><small>{item.assetType} · {item.message}</small><small>Severity: {item.severity} · Status: {item.status}{item.dueAt ? ' · Due ' + new Date(item.dueAt).toLocaleDateString() : ''}</small></div>{item.status === 'open' && <button className="text-button" disabled={busy} onClick={() => void run('/api/v1/maintenance/alerts/' + item.id + '/acknowledge', 'POST', 'Alert acknowledged.')}>Acknowledge</button>}</article>) : <p className="fleet-empty">No alerts yet. Evaluate due items to refresh this management queue.</p>}
    </section>
    <p className="fleet-readonly">Escalation is deterministic: approaching due items are warnings, overdue items are high severity, and items at least seven calendar days overdue are critical. Evaluation is manual; no background scheduler, email, SMS, push delivery, or aviation release decision is implemented.</p>
  </section>;
}
