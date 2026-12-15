import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ChartRenderer } from '../components/ChartRenderer.jsx';
import { ErrorBanner } from '../components/ErrorBanner.jsx';

const PRESETS = [
  {
    label: 'Revenue by Category',
    spec: {
      title: 'Revenue by Category',
      chart_type: 'bar',
      metric: 'revenue',
      group_by: 'category',
      filters: {},
      limit: 10,
      sort: 'desc',
    },
  },
  {
    label: 'Monthly Revenue Trend',
    spec: {
      title: 'Monthly Revenue Trend',
      chart_type: 'line',
      metric: 'revenue',
      group_by: 'month',
      filters: {},
      limit: 12,
      sort: 'asc',
    },
  },
  {
    label: 'Units by Channel',
    spec: {
      title: 'Units Sold by Channel',
      chart_type: 'pie',
      metric: 'units',
      group_by: 'channel',
      filters: {},
      limit: 10,
      sort: 'desc',
    },
  },
  {
    label: 'Stock by Category (Table)',
    spec: {
      title: 'Current Stock by Category',
      chart_type: 'table',
      metric: 'stock',
      group_by: 'category',
      filters: {},
      limit: 15,
      sort: 'desc',
    },
  },
];

export function DashboardPage() {
  const [spec, setSpec] = useState(PRESETS[0].spec);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const runQuery = useCallback(async (targetSpec) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDashboard(targetSpec);
      setResult(res);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    runQuery(PRESETS[0].spec);
  }, [runQuery]);

  function handleApply(e) {
    e.preventDefault();
    const clampedLimit = Math.min(Math.max(Number(spec.limit) || 10, 1), 50);
    const nextSpec = clampedLimit === spec.limit ? spec : { ...spec, limit: clampedLimit };
    if (nextSpec !== spec) setSpec(nextSpec);
    runQuery(nextSpec);
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">
            Structured analytics rendered from the validated dashboard chart spec.
          </p>
        </div>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      <div className="chip-row" style={{ marginBottom: 16 }}>
        {PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            className="chip"
            onClick={() => {
              setSpec(preset.spec);
              runQuery(preset.spec);
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <form onSubmit={handleApply}>
          <div className="toolbar" style={{ marginBottom: 10 }}>
            <input
              type="text"
              className="input input-grow"
              placeholder="Chart title"
              value={spec.title}
              onChange={(e) => setSpec({ ...spec, title: e.target.value })}
            />
            <select
              className="select"
              value={spec.chart_type}
              onChange={(e) => setSpec({ ...spec, chart_type: e.target.value })}
              aria-label="Chart type"
            >
              <option value="bar">Bar</option>
              <option value="line">Line</option>
              <option value="pie">Pie</option>
              <option value="table">Table</option>
            </select>
            <select
              className="select"
              value={spec.metric}
              onChange={(e) => setSpec({ ...spec, metric: e.target.value })}
              aria-label="Metric"
            >
              <option value="revenue">Revenue</option>
              <option value="units">Units</option>
              <option value="orders">Orders</option>
              <option value="stock">Stock</option>
            </select>
            <select
              className="select"
              value={spec.group_by}
              onChange={(e) => setSpec({ ...spec, group_by: e.target.value })}
              aria-label="Group by"
            >
              <option value="category">Category</option>
              <option value="product">Product</option>
              <option value="month">Month</option>
              <option value="day">Day</option>
              <option value="channel">Channel</option>
              <option value="region">Region</option>
              <option value="size">Size</option>
            </select>
          </div>

          <div className="toolbar" style={{ marginBottom: 0 }}>
            <input
              type="text"
              className="input"
              placeholder="Filter category (optional)"
              value={spec.filters?.category || ''}
              onChange={(e) =>
                setSpec({
                  ...spec,
                  filters: { ...spec.filters, category: e.target.value || undefined },
                })
              }
            />
            <input
              type="date"
              className="input"
              value={spec.filters?.from || ''}
              onChange={(e) =>
                setSpec({
                  ...spec,
                  filters: { ...spec.filters, from: e.target.value || undefined },
                })
              }
              aria-label="From date"
            />
            <input
              type="date"
              className="input"
              value={spec.filters?.to || ''}
              onChange={(e) =>
                setSpec({
                  ...spec,
                  filters: { ...spec.filters, to: e.target.value || undefined },
                })
              }
              aria-label="To date"
            />
            <select
              className="select"
              value={spec.sort}
              onChange={(e) => setSpec({ ...spec, sort: e.target.value })}
              aria-label="Sort order"
            >
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </select>
            <input
              type="number"
              min="1"
              max="50"
              className="input"
              style={{ width: 80 }}
              value={spec.limit}
              onChange={(e) =>
                setSpec({
                  ...spec,
                  limit: Math.min(Math.max(Number(e.target.value) || 1, 1), 50),
                })
              }
              aria-label="Limit"
            />
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Running...' : 'Render'}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        {loading ? (
          <div className="state-box">Loading chart data...</div>
        ) : result ? (
          <ChartRenderer spec={result.spec || spec} data={result.data} height={360} />
        ) : (
          <div className="state-box">Run a dashboard spec to view results.</div>
        )}
      </div>
    </div>
  );
}
