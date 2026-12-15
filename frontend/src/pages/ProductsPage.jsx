import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ConfirmModal } from '../components/ConfirmModal.jsx';
import { ErrorBanner } from '../components/ErrorBanner.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const EMPTY_FORM = {
  title: '',
  handle: '',
  brand: 'Blackberrys',
  category: '',
  base_price: '',
  description: '',
  sku: '',
  size: 'M',
  color: 'Navy',
  initial_stock: '15',
};

export function ProductsPage() {
  const { can } = useAuth();
  const canWrite = can('products:write');
  const canDelete = can('products:delete');

  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 10;

  const [q, setQ] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [category, setCategory] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getProducts({ page, limit, q, category });
      const list = res.items || res.products || res.data || [];
      setItems(list);
      setTotal(res.total ?? res.meta?.total ?? list.length);
      if (Array.isArray(res.categories)) {
        setCategories(res.categories);
      } else {
        const derived = Array.from(new Set(list.map((p) => p.category).filter(Boolean))).sort();
        if (derived.length > 0 && categories.length === 0) setCategories(derived);
      }
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page, q, category]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  function handleSearchSubmit(e) {
    e.preventDefault();
    setPage(1);
    setQ(searchInput.trim());
  }

  function openCreateModal() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  }

  function openEditModal(product) {
    setEditing(product);
    setForm({
      title: product.title || '',
      handle: product.handle || '',
      brand: product.brand || 'Blackberrys',
      category: product.category || '',
      base_price: String(product.base_price ?? ''),
      description: product.description || '',
      sku: '',
      size: 'M',
      color: 'Navy',
      initial_stock: '15',
    });
    setFormOpen(true);
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        title: form.title.trim(),
        handle: form.handle.trim() || undefined,
        brand: form.brand.trim() || 'Blackberrys',
        category: form.category.trim(),
        base_price: Number(form.base_price),
        description: form.description.trim(),
      };
      if (!editing && form.sku.trim()) {
        payload.variants = [
          {
            sku: form.sku.trim(),
            size: form.size.trim() || 'M',
            color: form.color.trim() || 'Default',
            price: Number(form.base_price),
            stock: Number(form.initial_stock || 0),
          },
        ];
      }
      if (editing) {
        await api.updateProduct(editing.id, payload);
      } else {
        await api.createProduct(payload);
      }
      setFormOpen(false);
      await loadProducts();
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deleteProduct(deleteTarget.id);
      setDeleteTarget(null);
      await loadProducts();
    } catch (err) {
      setDeleteTarget(null);
      setError(err);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Products</h1>
          <p className="page-subtitle">Browse, filter, and manage catalog products.</p>
        </div>
        {canWrite && (
          <button type="button" className="btn btn-primary" onClick={openCreateModal}>
            New Product
          </button>
        )}
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      <form className="toolbar" onSubmit={handleSearchSubmit}>
        <input
          type="text"
          className="input input-grow"
          placeholder="Search by title, handle, or SKU..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
        />
        <select
          className="select"
          value={category}
          onChange={(e) => {
            setPage(1);
            setCategory(e.target.value);
          }}
        >
          <option value="">All categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <button type="submit" className="btn">
          Search
        </button>
        {(q || category) && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setSearchInput('');
              setQ('');
              setCategory('');
              setPage(1);
            }}
          >
            Reset
          </button>
        )}
      </form>

      {loading ? (
        <div className="state-box">Loading products...</div>
      ) : items.length === 0 ? (
        <div className="state-box">No products found matching your filters.</div>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Variants / SKUs</th>
                  <th>Total Stock</th>
                  {(canWrite || canDelete) && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((p) => {
                  const variants = p.variants || [];
                  const stockSum =
                    p.total_stock ?? variants.reduce((sum, v) => sum + (v.stock || 0), 0);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.title}</div>
                        <div className="mono" style={{ color: 'var(--text-muted)' }}>
                          {p.handle}
                        </div>
                      </td>
                      <td>
                        <span className="badge">{p.category}</span>
                      </td>
                      <td className="mono">{Number(p.base_price).toLocaleString('en-IN')}</td>
                      <td>
                        {variants.length > 0 ? (
                          <span className="mono">
                            {variants.length} ({variants[0].sku}
                            {variants.length > 1 ? `, +${variants.length - 1}` : ''})
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>0</span>
                        )}
                      </td>
                      <td className="mono">{stockSum}</td>
                      {(canWrite || canDelete) && (
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {canWrite && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => openEditModal(p)}
                              >
                                Edit
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => setDeleteTarget(p)}
                              >
                                Delete
                              </button>
                            )}
                          </div>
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

      {formOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h3 className="modal-title">{editing ? 'Edit Product' : 'Create Product'}</h3>
              <button type="button" className="btn btn-sm" onClick={() => setFormOpen(false)}>
                Close
              </button>
            </div>
            <form onSubmit={handleFormSubmit}>
              <div className="field">
                <label className="field-label" htmlFor="prod-title">
                  Title
                </label>
                <input
                  id="prod-title"
                  className="input"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                />
              </div>

              <div className="grid-2">
                <div className="field">
                  <label className="field-label" htmlFor="prod-category">
                    Category
                  </label>
                  <input
                    id="prod-category"
                    className="input"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="Shirts"
                    required
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="prod-price">
                    Base Price
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min="0"
                    step="0.01"
                    className="input"
                    value={form.base_price}
                    onChange={(e) => setForm({ ...form, base_price: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="grid-2">
                <div className="field">
                  <label className="field-label" htmlFor="prod-handle">
                    Handle (optional)
                  </label>
                  <input
                    id="prod-handle"
                    className="input"
                    value={form.handle}
                    onChange={(e) => setForm({ ...form, handle: e.target.value })}
                    placeholder="auto-generated"
                    disabled={Boolean(editing)}
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="prod-brand">
                    Brand
                  </label>
                  <input
                    id="prod-brand"
                    className="input"
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="prod-desc">
                  Description
                </label>
                <textarea
                  id="prod-desc"
                  rows="2"
                  className="textarea"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>

              {!editing && (
                <div className="grid-2">
                  <div className="field">
                    <label className="field-label" htmlFor="prod-sku">
                      Initial SKU (optional)
                    </label>
                    <input
                      id="prod-sku"
                      className="input"
                      value={form.sku}
                      onChange={(e) => setForm({ ...form, sku: e.target.value })}
                      placeholder="BLK-SHRT-900-M"
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="prod-stock">
                      Initial Stock
                    </label>
                    <input
                      id="prod-stock"
                      type="number"
                      min="0"
                      className="input"
                      value={form.initial_stock}
                      onChange={(e) => setForm({ ...form, initial_stock: e.target.value })}
                    />
                  </div>
                </div>
              )}

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setFormOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Product"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}" and all associated variants?`
            : ''
        }
        confirmLabel="Delete"
        busy={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
