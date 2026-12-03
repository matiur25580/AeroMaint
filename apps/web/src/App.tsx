import { useEffect, useState, type FormEvent } from 'react';
import { FleetWorkspace } from './FleetWorkspace.js';
import { InventoryWorkspace } from './InventoryWorkspace.js';
import { WorkOrderWorkspace } from './WorkOrderWorkspace.js';
import { MaintenanceHistoryWorkspace } from './MaintenanceHistoryWorkspace.js';
import { MaintenanceAlertsWorkspace } from './MaintenanceAlertsWorkspace.js';
import { FindingDispositionWorkspace } from './FindingDispositionWorkspace.js';
import { MaintenanceReleaseWorkspace } from './MaintenanceReleaseWorkspace.js';

type AuthMode = 'login' | 'register';
interface Session {
  accessToken: string;
  user: { id: string; name: string; email: string };
  organization: { id: string; name: string; slug: string };
  role: string;
  permissions: string[];
}
interface OrganizationMembership {
  membershipId: string;
  organization: { id: string; name: string; slug: string };
  role: string;
  status: string;
  active: boolean;
}
interface ApiResponse<T> {
  data?: T;
  error?: { message?: string };
}

const modules = [
  { code: '01', title: 'Maintenance planning', description: 'Scheduled tasks, maintenance programs, and upcoming due items.', status: 'API available' },
  { code: '02', title: 'Inspections & findings', description: 'Inspection records, defects, evidence references, and review workflow.', status: 'API available' },
  { code: '03', title: 'Work orders', description: 'Task assignment, execution tracking, approvals, and close-out records.', status: 'API available' },
  { code: '04', title: 'Parts & inventory', description: 'Traceable parts, stock movements, suppliers, and procurement records.', status: 'Workspace available' },
  { code: '05', title: 'Work-order materials', description: 'Traceable stock reservations, controlled issue and work-order material history.', status: 'Workspace available' },
  { code: '06', title: 'Maintenance history', description: 'Immutable close-out records and descriptive repeat-work intelligence.', status: 'Workspace available' },
  
];

async function loadProfile(accessToken: string): Promise<Session> {
  const response = await fetch('/api/v1/auth/me', {
    headers: { Authorization: 'Bearer ' + accessToken },
    credentials: 'include',
  });
  const payload = (await response.json()) as ApiResponse<Omit<Session, 'accessToken'>>;
  if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Unable to load your profile.');
  return { accessToken, ...payload.data };
}

async function loadOrganizations(accessToken: string): Promise<OrganizationMembership[]> {
  const response = await fetch('/api/v1/organizations', {
    headers: { Authorization: 'Bearer ' + accessToken },
    credentials: 'include',
  });
  const payload = (await response.json()) as ApiResponse<OrganizationMembership[]>;
  if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Unable to load organization memberships.');
  return payload.data;
}

function App() {
  const [mode, setMode] = useState<AuthMode>('register');
  const [session, setSession] = useState<Session | null>(null);
  const [organizations, setOrganizations] = useState<OrganizationMembership[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', email: '', password: '', organizationName: '' });

  useEffect(() => {
    let active = true;
    fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async (response) => {
        const payload = (await response.json()) as ApiResponse<{ accessToken: string }>;
        if (!response.ok || !payload.data?.accessToken) return null;
        const [profile, memberships] = await Promise.all([
          loadProfile(payload.data.accessToken),
          loadOrganizations(payload.data.accessToken),
        ]);
        return { profile, memberships };
      })
      .then((result) => {
        if (active && result) {
          setSession(result.profile);
          setOrganizations(result.memberships);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/v1/auth/' + mode, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(mode === 'register'
          ? form
          : { email: form.email, password: form.password }),
      });
      const payload = (await response.json()) as ApiResponse<{ accessToken: string }>;
      if (!response.ok || !payload.data?.accessToken) {
        throw new Error(payload.error?.message ?? 'Authentication failed. Please try again.');
      }
      const [profile, memberships] = await Promise.all([
        loadProfile(payload.data.accessToken),
        loadOrganizations(payload.data.accessToken),
      ]);
      setSession(profile);
      setOrganizations(memberships);
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  }

  async function switchOrganization(organizationId: string) {
    if (!session || organizationId === session.organization.id) return;
    setSwitching(true);
    setError('');
    try {
      const response = await fetch('/api/v1/auth/switch-organization', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + session.accessToken,
        },
        credentials: 'include',
        body: JSON.stringify({ organizationId }),
      });
      const payload = (await response.json()) as ApiResponse<{ accessToken: string }>;
      if (!response.ok || !payload.data?.accessToken) {
        throw new Error(payload.error?.message ?? 'Unable to switch organization.');
      }
      const [profile, memberships] = await Promise.all([
        loadProfile(payload.data.accessToken),
        loadOrganizations(payload.data.accessToken),
      ]);
      setSession(profile);
      setOrganizations(memberships);
    } catch (switchError) {
      setError(switchError instanceof Error ? switchError.message : 'Unable to switch organization.');
    } finally {
      setSwitching(false);
    }
  }

  async function signOut() {
    await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' });
    setSession(null);
    setOrganizations([]);
    setMode('login');
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="AeroMaint home">
          <span className="brand-mark">A</span>
          <span><strong>AeroMaint</strong><small>MAINTENANCE OPERATIONS</small></span>
        </a>
        <div className="topbar-meta">
          <span className="api-indicator api-online" />
          <span>{session ? 'Authenticated workspace' : loading ? 'Restoring session' : 'Secure access'}</span>
          {session && <button className="text-button" onClick={() => void signOut()}>Sign out</button>}
          <span className="environment-label">FLEET REGISTRY</span>
        </div>
      </header>

      {loading ? (
        <section className="auth-loading"><div className="eyebrow">SECURE WORKSPACE</div><h1>Restoring your session…</h1></section>
      ) : !session ? (
        <section className="auth-layout">
          <div className="auth-intro">
            <div className="eyebrow">AVIATION MAINTENANCE · MRO WORKSPACE</div>
            <h1>One secure workspace for every maintenance team.</h1>
            <p>Set up an organization or sign in to continue. Your access is scoped to an active organization membership and role.</p>
            <div className="auth-points">
              <span>Short-lived access tokens</span>
              <span>Rotating, revocable sessions</span>
              <span>Organization-scoped permissions</span>
            </div>
          </div>
          <form className="auth-card" onSubmit={submitAuth}>
            <div className="eyebrow">{mode === 'register' ? 'CREATE YOUR WORKSPACE' : 'WELCOME BACK'}</div>
            <h2>{mode === 'register' ? 'Create an account' : 'Sign in to AeroMaint'}</h2>
            {mode === 'register' && (
              <>
                <label>Full name<input required minLength={2} maxLength={100} autoComplete="name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
                <label>Organization name<input required minLength={2} maxLength={120} value={form.organizationName} onChange={(event) => setForm({ ...form, organizationName: event.target.value })} /></label>
              </>
            )}
            <label>Email address<input required type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
            <label>Password<input required type="password" minLength={mode === 'register' ? 12 : 1} maxLength={128} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
            {mode === 'register' && <p className="field-hint">Use at least 12 characters. The first account becomes the organization owner.</p>}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="primary-button" type="submit" disabled={submitting}>{submitting ? 'Please wait…' : mode === 'register' ? 'Create secure workspace' : 'Sign in'}</button>
            <p className="auth-switch">
              {mode === 'register' ? 'Already have an account?' : 'New to AeroMaint?'}
              <button className="text-button" type="button" onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setError(''); }}>
                {mode === 'register' ? 'Sign in' : 'Create an account'}
              </button>
            </p>
          </form>
        </section>
      ) : (
        <>
          <section className="hero">
            <div className="eyebrow">AVIATION MAINTENANCE · MRO WORKSPACE</div>
            <h1>Clarity across every<br />maintenance operation.</h1>
            <p>A unified operational foundation for aircraft records, maintenance planning, inspections, work orders, and traceable decisions.</p>
            <div className="hero-foot">
              <span>{session.organization.name}</span><span className="hero-divider" />
              <span>{session.role.replaceAll('_', ' ')}</span><span className="hero-divider" />
              <span>Secure organization session</span>
            </div>
          </section>
          <section className="workspace-banner">
            <div><span className="eyebrow">ACTIVE ORGANIZATION</span><strong>{session.organization.name}</strong><small>{session.user.name} · {session.user.email}</small></div>
            <div className="organization-switcher">
              <label htmlFor="organization-switch">Workspace</label>
              <select id="organization-switch" value={session.organization.id} disabled={switching} onChange={(event) => void switchOrganization(event.target.value)}>
                {organizations.map((membership) => (
                  <option key={membership.membershipId} value={membership.organization.id}>{membership.organization.name} · {membership.role.replaceAll('_', ' ')}</option>
                ))}
              </select>
            </div>
          </section>
          {error && <p className="auth-error workspace-error" role="alert">{error}</p>}
          <FleetWorkspace accessToken={session.accessToken} permissions={session.permissions} />
          <InventoryWorkspace accessToken={session.accessToken} permissions={session.permissions} />
          <WorkOrderWorkspace accessToken={session.accessToken} permissions={session.permissions} role={session.role} />
          <MaintenanceHistoryWorkspace accessToken={session.accessToken} />
          <FindingDispositionWorkspace accessToken={session.accessToken} canReview={session.permissions.includes('maintenance:planning:manage')} />
          <MaintenanceReleaseWorkspace accessToken={session.accessToken} canManage={session.permissions.includes('maintenance:planning:manage')} userId={session.user.id} />
          {session.permissions.includes('maintenance:planning:manage') && <MaintenanceAlertsWorkspace accessToken={session.accessToken} />}
          <section className="section-heading">
            <div><div className="eyebrow">UPCOMING PRODUCT MODULES</div><h2>Operational roadmap</h2></div>
            <span className="section-note">ROADMAP PREVIEW</span>
          </section>
          <section className="module-grid" aria-label="Planned product modules">
            {modules.map((module) => (
              <article className="module-card" key={module.code}>
                <div className="module-card-top"><span className="module-code">{module.code}</span><span className="module-status">{module.status ?? "UI planned"}</span></div>
                <h3>{module.title}</h3><p>{module.description}</p>
              </article>
            ))}
          </section>
        </>
      )}
      <footer className="footer">
        <span>AeroMaint · Aircraft and component registry</span>
        <span>Portfolio project — not an approved aviation maintenance system.</span>
      </footer>
    </main>
  );
}

export default App;
