import { useCallback, useEffect, useState, type FormEvent } from 'react';

interface Aircraft {
  id: string;
  tailNumber: string;
  serialNumber: string;
  manufacturer: string;
  model: string;
  aircraftType: string;
  status: 'active' | 'maintenance' | 'grounded' | 'retired';
  totalAirframeHours: number;
  totalCycles: number;
  baseLocation: string;
}

interface ComponentRecord {
  id: string;
  aircraftId: string | null;
  partNumber: string;
  serialNumber: string;
  manufacturer: string;
  description: string;
  category: string;
  status: 'serviceable' | 'installed' | 'unserviceable' | 'repair' | 'retired';
  position: string;
  timeSinceNewHours: number;
  cyclesSinceNew: number;
}

interface ApiPayload<T> {
  data?: T;
  meta?: { page: number; limit: number; total: number; pages: number };
  error?: { message?: string };
}

interface FleetWorkspaceProps {
  accessToken: string;
  permissions: string[];
}

const aircraftStatuses = ['active', 'maintenance', 'grounded', 'retired'] as const;
const componentStatuses = ['serviceable', 'installed', 'unserviceable', 'repair', 'retired'] as const;

export function FleetWorkspace({ accessToken, permissions }: FleetWorkspaceProps) {
  const canWrite = permissions.includes('fleet:write');
  const [aircraft, setAircraft] = useState<Aircraft[]>([]);
  const [components, setComponents] = useState<ComponentRecord[]>([]);
  const [selectedAircraftId, setSelectedAircraftId] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [aircraftForm, setAircraftForm] = useState({
    tailNumber: '', serialNumber: '', manufacturer: '', model: '', aircraftType: 'Commercial',
    manufactureYear: '', baseLocation: '', totalAirframeHours: '0', totalCycles: '0',
  });
  const [componentForm, setComponentForm] = useState({
    partNumber: '', serialNumber: '', manufacturer: '', description: '', category: '', position: '',
  });

  const loadFleet = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ page: String(page), limit: '8', search });
      const headers = { Authorization: 'Bearer ' + accessToken };
      const [aircraftResponse, componentResponse] = await Promise.all([
        fetch('/api/v1/fleet/aircraft?' + query.toString(), { headers }),
        fetch('/api/v1/fleet/components?limit=100&search=' + encodeURIComponent(search), { headers }),
      ]);
      const [aircraftPayload, componentPayload] = await Promise.all([
        aircraftResponse.json() as Promise<ApiPayload<Aircraft[]>>,
        componentResponse.json() as Promise<ApiPayload<ComponentRecord[]>>,
      ]);
      if (!aircraftResponse.ok || !aircraftPayload.data) throw new Error(aircraftPayload.error?.message ?? 'Unable to load aircraft records.');
      if (!componentResponse.ok || !componentPayload.data) throw new Error(componentPayload.error?.message ?? 'Unable to load component records.');
      setAircraft(aircraftPayload.data);
      setComponents(componentPayload.data);
      setPages(aircraftPayload.meta?.pages ?? 1);
      setTotal(aircraftPayload.meta?.total ?? 0);
      setSelectedAircraftId((current) => current && aircraftPayload.data?.some((item) => item.id === current)
        ? current
        : aircraftPayload.data?.find((item) => item.status !== 'retired')?.id ?? '');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load the fleet registry.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, page, search]);

  useEffect(() => {
    void loadFleet();
  }, [loadFleet]);

  async function send(path: string, method: string, body?: unknown) {
    const response = await fetch(path, {
      method,
      headers: {
        Authorization: 'Bearer ' + accessToken,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = (await response.json()) as ApiPayload<unknown>;
    if (!response.ok) throw new Error(payload.error?.message ?? 'The request could not be completed.');
    await loadFleet();
  }

  async function submitAircraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await send('/api/v1/fleet/aircraft', 'POST', {
        ...aircraftForm,
        manufactureYear: aircraftForm.manufactureYear ? Number(aircraftForm.manufactureYear) : undefined,
        totalAirframeHours: Number(aircraftForm.totalAirframeHours),
        totalCycles: Number(aircraftForm.totalCycles),
      });
      setAircraftForm({
        tailNumber: '', serialNumber: '', manufacturer: '', model: '', aircraftType: 'Commercial',
        manufactureYear: '', baseLocation: '', totalAirframeHours: '0', totalCycles: '0',
      });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to create aircraft.');
    } finally {
      setSaving(false);
    }
  }

  async function submitComponent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAircraftId) return;
    setSaving(true);
    setError('');
    try {
      await send('/api/v1/fleet/aircraft/' + selectedAircraftId + '/components', 'POST', componentForm);
      setComponentForm({ partNumber: '', serialNumber: '', manufacturer: '', description: '', category: '', position: '' });
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to add component.');
    } finally {
      setSaving(false);
    }
  }

  async function changeAircraftStatus(id: string, status: Aircraft['status']) {
    try {
      await send('/api/v1/fleet/aircraft/' + id, 'PATCH', { status });
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'Unable to update aircraft status.');
    }
  }

  async function retireComponent(id: string) {
    try {
      await send('/api/v1/fleet/components/' + id, 'DELETE');
    } catch (retireError) {
      setError(retireError instanceof Error ? retireError.message : 'Unable to retire component.');
    }
  }

  return (
    <section className="fleet-workspace">
      <div className="fleet-heading">
        <div>
          <div className="eyebrow">MILESTONE 03 · FLEET ASSET REGISTER</div>
          <h2>Aircraft & component registry</h2>
          <p>Organization-scoped asset identity, lifecycle status, and installed-component traceability.</p>
        </div>
        <div className="fleet-total"><strong>{total}</strong><span>Aircraft records</span></div>
      </div>

      <div className="fleet-toolbar">
        <label htmlFor="fleet-search">Search fleet and components</label>
        <input id="fleet-search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Tail number, serial, manufacturer, part…" />
      </div>

      {error && <p className="auth-error" role="alert">{error}</p>}

      <div className="fleet-grid">
        <section className="fleet-panel">
          <div className="fleet-panel-heading"><div><span className="eyebrow">AIRCRAFT MASTER</span><h3>Registered aircraft</h3></div><span>{total} total</span></div>
          {loading ? <p className="fleet-empty">Loading fleet records…</p> : aircraft.length === 0 ? <p className="fleet-empty">No aircraft records match this search.</p> : (
            <div className="fleet-table-wrap">
              <table className="fleet-table">
                <thead><tr><th>Aircraft</th><th>Serial / model</th><th>Status</th><th>Hours / cycles</th></tr></thead>
                <tbody>
                  {aircraft.map((item) => (
                    <tr key={item.id} className={selectedAircraftId === item.id ? 'selected-row' : ''} onClick={() => setSelectedAircraftId(item.id)}>
                      <td><strong>{item.tailNumber}</strong><small>{item.manufacturer}</small></td>
                      <td>{item.serialNumber}<small>{item.model} · {item.aircraftType}</small></td>
                      <td>
                        {canWrite ? (
                          <select aria-label={'Status for ' + item.tailNumber} className="fleet-status-select" value={item.status} onClick={(event) => event.stopPropagation()} onChange={(event) => void changeAircraftStatus(item.id, event.target.value as Aircraft['status'])}>
                            {aircraftStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
                          </select>
                        ) : <span className={'fleet-status status-' + item.status}>{item.status}</span>}
                      </td>
                      <td>{item.totalAirframeHours.toLocaleString()} h<small>{item.totalCycles.toLocaleString()} cycles</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="fleet-pagination">
            <button disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage((current) => current + 1)}>Next</button>
          </div>
        </section>

        <section className="fleet-panel">
          <div className="fleet-panel-heading"><div><span className="eyebrow">COMPONENT REGISTER</span><h3>Traceable components</h3></div><span>{components.length} shown</span></div>
          {components.length === 0 ? <p className="fleet-empty">No components found. Select an aircraft to register its installed components.</p> : (
            <div className="component-list">
              {components.slice(0, 8).map((item) => (
                <article className="component-row" key={item.id}>
                  <div><strong>{item.partNumber}</strong><small>{item.description}</small><small>{item.serialNumber} · {item.manufacturer}</small></div>
                  <div className="component-row-meta"><span className={'fleet-status status-' + item.status}>{item.status}</span><small>{item.category} · {item.position || 'Position not set'}</small>{canWrite && item.status !== 'retired' && <button className="text-button" onClick={() => void retireComponent(item.id)}>Retire</button>}</div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {canWrite && (
        <div className="fleet-forms">
          <form className="fleet-form" onSubmit={submitAircraft}>
            <div className="eyebrow">ADD TO MASTER REGISTER</div><h3>Register aircraft</h3>
            <div className="fleet-form-grid">
              <label>Tail number<input required maxLength={20} value={aircraftForm.tailNumber} onChange={(event) => setAircraftForm({ ...aircraftForm, tailNumber: event.target.value })} placeholder="e.g. VT-ABC" /></label>
              <label>Aircraft serial<input required maxLength={80} value={aircraftForm.serialNumber} onChange={(event) => setAircraftForm({ ...aircraftForm, serialNumber: event.target.value })} /></label>
              <label>Manufacturer<input required value={aircraftForm.manufacturer} onChange={(event) => setAircraftForm({ ...aircraftForm, manufacturer: event.target.value })} /></label>
              <label>Model<input required value={aircraftForm.model} onChange={(event) => setAircraftForm({ ...aircraftForm, model: event.target.value })} /></label>
              <label>Aircraft type<input required value={aircraftForm.aircraftType} onChange={(event) => setAircraftForm({ ...aircraftForm, aircraftType: event.target.value })} /></label>
              <label>Manufacture year<input type="number" min="1900" max="2100" value={aircraftForm.manufactureYear} onChange={(event) => setAircraftForm({ ...aircraftForm, manufactureYear: event.target.value })} /></label>
              <label>Base location<input value={aircraftForm.baseLocation} onChange={(event) => setAircraftForm({ ...aircraftForm, baseLocation: event.target.value })} /></label>
              <label>Airframe hours<input type="number" min="0" step="0.1" value={aircraftForm.totalAirframeHours} onChange={(event) => setAircraftForm({ ...aircraftForm, totalAirframeHours: event.target.value })} /></label>
              <label>Total cycles<input type="number" min="0" step="1" value={aircraftForm.totalCycles} onChange={(event) => setAircraftForm({ ...aircraftForm, totalCycles: event.target.value })} /></label>
            </div>
            <button className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Create aircraft record'}</button>
          </form>

          <form className="fleet-form" onSubmit={submitComponent}>
            <div className="eyebrow">INSTALLED ASSET TRACEABILITY</div><h3>Add component</h3>
            <label>Install on aircraft<select required value={selectedAircraftId} onChange={(event) => setSelectedAircraftId(event.target.value)}><option value="">Select aircraft</option>{aircraft.filter((item) => item.status !== 'retired').map((item) => <option key={item.id} value={item.id}>{item.tailNumber} · {item.model}</option>)}</select></label>
            <div className="fleet-form-grid">
              <label>Part number<input required value={componentForm.partNumber} onChange={(event) => setComponentForm({ ...componentForm, partNumber: event.target.value })} /></label>
              <label>Serial number<input required value={componentForm.serialNumber} onChange={(event) => setComponentForm({ ...componentForm, serialNumber: event.target.value })} /></label>
              <label>Manufacturer<input required value={componentForm.manufacturer} onChange={(event) => setComponentForm({ ...componentForm, manufacturer: event.target.value })} /></label>
              <label>Category<input required value={componentForm.category} onChange={(event) => setComponentForm({ ...componentForm, category: event.target.value })} placeholder="Hydraulic, avionics…" /></label>
              <label className="fleet-form-wide">Description<input required value={componentForm.description} onChange={(event) => setComponentForm({ ...componentForm, description: event.target.value })} /></label>
              <label className="fleet-form-wide">Installation position<input value={componentForm.position} onChange={(event) => setComponentForm({ ...componentForm, position: event.target.value })} /></label>
            </div>
            <button className="primary-button" disabled={saving || !selectedAircraftId}>{saving ? 'Saving…' : 'Register installed component'}</button>
          </form>
        </div>
      )}
      {!canWrite && <p className="fleet-readonly">Your current role has read-only fleet access. Ask an organization administrator for fleet write permission.</p>}
    </section>
  );
}
