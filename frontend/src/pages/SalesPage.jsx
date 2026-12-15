import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorBanner } from '../components/ErrorBanner.jsx';
import { Pagination } from '../components/Pagination.jsx';

export function SalesPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [totalUnits, setTotalUnits] = useState(0);
  const [hasServerAggregates, setHasServerAggregates] = useState(false);
  const [page, setPage] = useState(1);
  const limit = 15;

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadSales = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSales({ page, limit, from, to });
      const list = res.items || res.sales || res.data || [];
      setItems(list);
      setTotal(res.total ?? res.meta?.total ?? list.length);
      const serverAgg = res.total_revenue !== undefined && res.total_units !== undefined;
      setHasServerAggregates(serverAgg);
      setTotalRevenue(
        res.total_revenue ?? list.reduce((s, r) => s + r.quantity * r.unit_price, 0)
      );
      setTotalUnits(res.total_units ?? list.reduce((s, r) => s + r.quantity, 0));
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, from, to]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Sales</h1>
          <p className="page-subtitle">Order transactions across web, store, and marketplace.</p>
        </div>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Orders</div>
          <div className="kpi-value">{total.toLocaleString('en-IN')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            {hasServerAggregates || total <= items.length ? 'Units Sold' : 'Units Sold (this page)'}
          </div>
          <div className="kpi-value">{totalUnits.toLocaleString('en-IN')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            {hasServerAggregates || total <= items.length ? 'Revenue' : 'Revenue (this page)'}
          </div>
          <div className="kpi-value">{Math.round(totalRevenue).toLocaleString('en-IN')}</div>
        </div>
      </div>

      <div className="toolbar">
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>From</span>
          <input
            type="date"
            className="input"
            value={from}
            onChange={(e) => {
              setPage(1);
              setFrom(e.target.value);
            }}
          />
        </label>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>To</span>
          <input
            type="date"
            className="input"
            value={to}
            onChange={(e) => {
              setPage(1);
              setTo(e.target.value);
            }}
          />
        </label>
        {(from || to) && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPage(1);
              setFrom('');
              setTo('');
            }}
          >
            Clear Dates
          </button>
        )}
      </div>

      {loading ? (
        <div className="state-box">Loading sales...</div>
      ) : items.length === 0 ? (
        <div className="state-box">No sales records found in this date range.</div>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Channel</th>
                  <th>Region</th>
                  <th>Qty</th>
                  <th>Unit Price</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const lineTotal = row.revenue ?? row.quantity * row.unit_price;
                  return (
                    <tr key={row.id}>
                      <td className="mono">{String(row.sold_at || '').slice(0, 10)}</td>
                      <td className="mono">{row.sku}</td>
                      <td>{row.product_title || row.title || '-'}</td>
                      <td>
                        <span className="badge">{row.channel}</span>
                      </td>
                      <td>{row.region}</td>
                      <td className="mono">{row.quantity}</td>
                      <td className="mono">{Number(row.unit_price).toLocaleString('en-IN')}</td>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {Number(lineTotal).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination page={page} limit={limit} total={total} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
