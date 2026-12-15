import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ErrorBanner } from '../components/ErrorBanner.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function InventoryPage() {
  const { can } = useAuth();
  const canWrite = can('inventory:write');

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 15;

  const [q, setQ] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');

  const [editingSku, setEditingSku] = useState(null);
  const [draftStock, setDraftStock] = useState('');
  const [savingSku, setSavingSku] = useState(null);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getInventory({
        page,
        limit,
        q,
        low_stock: lowStockOnly ? 'true' : undefined,
      });
      const list = res.items || res.variants || res.data || [];
      const nextTotal = res.total ?? res.meta?.total ?? list.length;
      setItems(list);
      setTotal(nextTotal);
      if (res.low_stock_count !== undefined) {
        setLowStockCount(res.low_stock_count);
      } else if (lowStockOnly && !q) {
        setLowStockCount(nextTotal);
      } else {
        try {
          const lowRes = await api.getInventory({ low_stock: 'true', page: 1, limit: 1 });
          setLowStockCount(lowRes.total ?? lowRes.meta?.total ?? 0);
        } catch {
          setLowStockCount(list.filter((i) => i.stock <= (i.reorder_level ?? 5)).length);
        }
      }
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, q, lowStockOnly]);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  function handleSearch(e) {
    e.preventDefault();
    setPage(1);
    setQ(searchInput.trim());
  }

  function startInlineEdit(row) {
    setEditingSku(row.sku);
    setDraftStock(String(row.stock));
    setStatusMsg('');
  }

  async function saveInlineStock(sku) {
    const parsed = Number(draftStock);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setError({ message: 'Stock must be a non-negative integer.' });
      return;
    }
    setSavingSku(sku);
    setError(null);
    try {
      await api.updateInventory(sku, { stock: parsed });
      setEditingSku(null);
      setStatusMsg(`Updated ${sku} stock to ${parsed}.`);
      await loadInventory();
    } catch (err) {
      setError(err);
    } finally {
      setSavingSku(null);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Inventory</h1>
          <p className="page-subtitle">
            Monitor variant stock levels and reorder thresholds.
          </p>
        </div>
        <span className={`badge ${lowStockCount > 0 ? 'badge-warning' : 'badge-success'}`}>
          {lowStockCount} low-stock SKU{lowStockCount === 1 ? '' : 's'}
        </span>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {statusMsg && (
        <div className="alert alert-success">
          <span>{statusMsg}</span>
          <button type="button" className="btn btn-sm" onClick={() => setStatusMsg('')}>
            Dismiss
          </button>
        </div>
      )}

      <form className="toolbar" onSubmit={handleSearch}>
        <input
          type="text"
          className="input input-grow"
          placeholder="Search by SKU, product, size, or color..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(e) => {
              setPage(1);
              setLowStockOnly(e.target.checked);
            }}
          />
          <span>Low stock only</span>
        </label>
        <button type="submit" className="btn">
          Filter
        </button>
      </form>

      {loading ? (
        <div className="state-box">Loading inventory...</div>
      ) : items.length === 0 ? (
        <div className="state-box">No inventory variants match your filter.</div>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Size / Color</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Reorder Level</th>
                  <th>Status</th>
                  {canWrite && <th>Edit Stock</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const reorder = row.reorder_level ?? 5;
                  const isLow = row.stock <= reorder;
                  const isEditing = editingSku === row.sku;
                  return (
                    <tr key={row.sku} className={isLow ? 'row-low-stock' : ''}>
                      <td className="mono">{row.sku}</td>
                      <td>
                        <div style={{ fontWeight: 500 }}>
                          {row.product_title || row.title || row.product?.title || 'Product'}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {row.category || row.product?.category || ''}
                        </div>
                      </td>
                      <td>
                        {row.size || '-'} / {row.color || '-'}
                      </td>
                      <td className="mono">{Number(row.price).toLocaleString('en-IN')}</td>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            className="input"
                            style={{ width: 84, padding: '4px 6px' }}
                            value={draftStock}
                            onChange={(e) => setDraftStock(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                saveInlineStock(row.sku);
                              } else if (e.key === 'Escape') {
                                setEditingSku(null);
                              }
                            }}
                            aria-label={`Stock for ${row.sku}`}
                          />
                        ) : (
                          row.stock
                        )}
                      </td>
                      <td className="mono">{reorder}</td>
                      <td>
                        <span className={`badge ${isLow ? 'badge-warning' : 'badge-success'}`}>
                          {isLow ? 'Low Stock' : 'In Stock'}
                        </span>
                      </td>
                      {canWrite && (
                        <td>
                          {isEditing ? (
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={savingSku === row.sku}
                                onClick={() => saveInlineStock(row.sku)}
                              >
                                {savingSku === row.sku ? 'Saving...' : 'Save'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={savingSku === row.sku}
                                onClick={() => setEditingSku(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => startInlineEdit(row)}
                            >
                              Update
                            </button>
                          )}
                        </td>
                      )}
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
