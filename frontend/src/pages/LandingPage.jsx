import { Link } from 'react-router-dom';

const FEATURES = [
  { number: '01', title: 'Know what is moving', copy: 'Keep products, variants, and stock levels together. Spot low stock before it turns into a missed order.' },
  { number: '02', title: 'Ask instead of digging', copy: 'Use the prompt assistant to find products, update inventory, summarize sales, and build a chart in plain language.' },
  { number: '03', title: 'Bring your spreadsheets', copy: 'Preview CSV and Excel imports row by row. Apply valid updates and see exactly which rows need attention.' },
  { number: '04', title: 'Make every change visible', copy: 'Role based access and an audit trail keep catalog and inventory actions accountable.' },
];

const NAV = [
  ['Platform', '#platform'],
  ['How it works', '#workflow'],
  ['Access', '#access'],
];

function Mark({ small = false }) {
  return <span className={`landing-mark${small ? ' landing-mark-small' : ''}`} aria-hidden="true"><i /><i /><i /></span>;
}

function MiniChart() {
  const bars = [32, 45, 39, 66, 53, 79, 62, 91, 72, 100, 84, 95];
  return (
    <div className="landing-chart" aria-label="Revenue is trending up">
      <div className="landing-chart-grid"><span /><span /><span /></div>
      <div className="landing-bars">
        {bars.map((height, index) => <i key={index} style={{ height: `${height}%`, opacity: 0.35 + index * 0.055 }} />)}
      </div>
      <div className="landing-chart-months"><span>JUN</span><span>JUL</span><span>AUG</span><span>SEP</span><span>OCT</span><span>NOV</span></div>
    </div>
  );
}

export function LandingPage() {
  return (
    <div className="landing-page">
      <header className="landing-header">
        <Link to="/" className="landing-brand" aria-label="Atelier home"><Mark /><span>ATELIER<span className="landing-brand-light"> / INVENTORY</span></span></Link>
        <nav className="landing-nav" aria-label="Landing page navigation">
          {NAV.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
        </nav>
        <Link className="landing-login" to="/admin/login">Admin sign in <span aria-hidden="true">↗</span></Link>
      </header>

      <main>
        <section className="landing-hero">
          <div className="landing-hero-copy">
            <div className="landing-eyebrow"><span /> INVENTORY INTELLIGENCE FOR MODERN RETAIL</div>
            <h1>Your stock,<br /><em>in sync.</em></h1>
            <p className="landing-lede">A calmer way to run your catalog. See what is selling, keep inventory accurate, and make your next move with confidence.</p>
            <div className="landing-hero-actions">
              <Link className="landing-primary" to="/admin/login">Enter the admin <span aria-hidden="true">→</span></Link>
              <a className="landing-secondary" href="#platform">Explore the platform <span aria-hidden="true">↓</span></a>
            </div>
            <div className="landing-trust"><span className="landing-avatar-stack"><i>A</i><i>I</i><i>R</i></span><span>One clear view of your entire operation</span></div>
          </div>

          <div className="landing-visual" aria-label="Inventory dashboard preview">
            <div className="landing-orbit landing-orbit-one" /><div className="landing-orbit landing-orbit-two" />
            <div className="landing-preview-card">
              <div className="landing-preview-top"><div><span className="landing-preview-kicker">OVERVIEW / PRODUCT DEMO</span><strong>Good morning, team</strong></div><span className="landing-live"><i /> SAMPLE VIEW</span></div>
              <div className="landing-stat-grid">
                <div><span>Gross revenue</span><strong>₹ 8.42L</strong><small>↑ 12.8% this month</small></div>
                <div><span>Units in stock</span><strong>2,486</strong><small>Across 56 variants</small></div>
              </div>
              <div className="landing-preview-chart-head"><span>Revenue trend</span><span>Last 6 months <b>⌄</b></span></div>
              <MiniChart />
              <div className="landing-preview-bottom"><span><b className="landing-dot-green" /> 8 items need a restock</span><span>View inventory <b>↗</b></span></div>
            </div>
            <div className="landing-floating landing-float-ai"><span className="landing-ai-spark">✳</span><div><b>Ask your inventory</b><small>“What needs reordering?”</small></div><span className="landing-float-arrow">↗</span></div>
            <div className="landing-floating landing-float-stock"><span className="landing-stock-mark">↗</span><div><b>Stock health</b><small>All variants tracked</small></div><span className="landing-stock-score">94%</span></div>
          </div>
          <div className="landing-hero-index"><span>01</span><i /> A CLEARER VIEW, FROM THE FIRST CLICK</div>
        </section>

        <section className="landing-proof" aria-label="Platform at a glance">
          <div><strong>01</strong><span>CONNECTED CATALOG</span></div>
          <div><strong>06</strong><span>MONTHS OF SALES INSIGHT</span></div>
          <div><strong>04</strong><span>TOOLS, ONE WORKSPACE</span></div>
          <div className="landing-proof-note">Built for the details<br />that keep retail moving.</div>
        </section>

        <section className="landing-platform" id="platform">
          <div className="landing-section-heading">
            <div><div className="landing-eyebrow"><span /> THE PLATFORM</div><h2>Everything in its<br /><em>right place.</em></h2></div>
            <p>From the first product record to the final stock adjustment, Atelier keeps your team working from one dependable source of truth.</p>
          </div>
          <div className="landing-feature-grid">
            {FEATURES.map((feature) => <article className="landing-feature" key={feature.number}>
              <div className="landing-feature-index">{feature.number}<span>↗</span></div>
              <div className="landing-feature-rule" />
              <h3>{feature.title}</h3>
              <p>{feature.copy}</p>
            </article>)}
          </div>
        </section>

        <section className="landing-workflow" id="workflow">
          <div className="landing-workflow-intro">
            <div className="landing-eyebrow landing-eyebrow-light"><span /> A BETTER DAILY RHYTHM</div>
            <h2>Less chasing.<br /><em>More moving.</em></h2>
            <p>Make a clean handoff from raw data to confident action, without adding another spreadsheet to the pile.</p>
            <Link className="landing-workflow-link" to="/admin/login">See the admin workspace <span>→</span></Link>
          </div>
          <div className="landing-steps">
            <article><span>01</span><div><h3>Bring your data in</h3><p>Load inventory and sales from CSV or Excel, then preview every row before it applies.</p></div><b>↘</b></article>
            <article><span>02</span><div><h3>See the full picture</h3><p>Compare revenue, units, and stock with charts grouped by category, product, or month.</p></div><b>↘</b></article>
            <article><span>03</span><div><h3>Move with context</h3><p>Make changes directly or ask the prompt assistant to handle the next step.</p></div><b>↗</b></article>
          </div>
        </section>

        <section className="landing-access" id="access">
          <div className="landing-access-copy"><div className="landing-eyebrow"><span /> BUILT FOR YOUR TEAM</div><h2>The right access.<br /><em>At every level.</em></h2><p>People see and change what their role allows. Sensitive actions ask for confirmation, and every meaningful action leaves a record.</p><Link to="/admin/login" className="landing-text-link">Explore the admin workspace <span>→</span></Link></div>
          <div className="landing-role-list">
            <div><span className="landing-role-icon">A</span><span><b>Administrator</b><small>Full control across the workspace</small></span><span className="landing-role-access">ALL ACCESS</span></div>
            <div><span className="landing-role-icon">I</span><span><b>Inventory manager</b><small>Catalog, stock, and imports</small></span><span className="landing-role-access">OPERATIONS</span></div>
            <div><span className="landing-role-icon">A</span><span><b>Analyst</b><small>Read and understand performance</small></span><span className="landing-role-access">INSIGHTS</span></div>
          </div>
        </section>

        <section className="landing-cta">
          <div><div className="landing-eyebrow landing-eyebrow-light"><span /> YOUR NEXT CLEAR MOVE</div><h2>Make room for<br /><em>better decisions.</em></h2></div>
          <Link to="/admin/login" className="landing-cta-button">Open the admin workspace <span>↗</span></Link>
          <Mark small />
        </section>
      </main>

      <footer className="landing-footer"><Link to="/" className="landing-brand"><Mark small /><span>ATELIER<span className="landing-brand-light"> / INVENTORY</span></span></Link><span>Inventory intelligence, in one place.</span><span>© 2026 Atelier Inventory</span></footer>
    </div>
  );
}
