import { useEffect, useState } from 'react';

type ApiState = 'checking' | 'online' | 'offline';

const modules = [
  { code: '01', title: 'Fleet registry', description: 'Aircraft identity, configuration, ownership, and operational status.' },
  { code: '02', title: 'Maintenance planning', description: 'Scheduled tasks, maintenance programs, and upcoming due items.' },
  { code: '03', title: 'Inspections & findings', description: 'Inspection records, defects, evidence references, and review workflow.' },
  { code: '04', title: 'Work orders', description: 'Task assignment, execution tracking, approvals, and close-out records.' },
  { code: '05', title: 'Parts & inventory', description: 'Traceable parts, stock movements, suppliers, and procurement records.' },
  { code: '06', title: 'Audit & compliance', description: 'Append-only activity history and configurable evidence controls.' },
];

function App() {
  const [apiState, setApiState] = useState<ApiState>('checking');

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/v1/health`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('API health check failed');
        setApiState('online');
      })
      .catch(() => {
        if (!controller.signal.aborted) setApiState('offline');
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="AeroMaint home">
          <span className="brand-mark">A</span>
          <span><strong>AeroMaint</strong><small>MAINTENANCE OPERATIONS</small></span>
        </a>
        <div className="topbar-meta">
          <span className={`api-indicator api-${apiState}`} />
          <span>API {apiState}</span>
          <span className="environment-label">FOUNDATION BUILD</span>
        </div>
      </header>

      <section className="hero">
        <div className="eyebrow">AVIATION MAINTENANCE · MRO WORKSPACE</div>
        <h1>Clarity across every<br />maintenance operation.</h1>
        <p>A unified operational foundation for aircraft records, maintenance planning, inspections, work orders, and traceable decisions.</p>
        <div className="hero-foot">
          <span>Milestone 1</span><span className="hero-divider" />
          <span>Enterprise foundation</span><span className="hero-divider" />
          <span>React · Node · MongoDB</span>
        </div>
      </section>

      <section className="section-heading">
        <div><div className="eyebrow">PRODUCT MODULES</div><h2>Operational domains</h2></div>
        <span className="section-note">ROADMAP PREVIEW</span>
      </section>

      <section className="module-grid" aria-label="Planned product modules">
        {modules.map((module) => (
          <article className="module-card" key={module.code}>
            <div className="module-card-top">
              <span className="module-code">{module.code}</span>
              <span className="module-status">Planned</span>
            </div>
            <h3>{module.title}</h3>
            <p>{module.description}</p>
          </article>
        ))}
      </section>

      <footer className="footer">
        <span>AeroMaint · Engineering foundation</span>
        <span>Portfolio project — not an approved aviation maintenance system.</span>
      </footer>
    </main>
  );
}

export default App;
