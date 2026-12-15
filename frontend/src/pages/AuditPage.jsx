import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { ConfirmModal } from '../components/ConfirmModal.jsx';
import { ErrorBanner } from '../components/ErrorBanner.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function AuditPage() {
  const { can } = useAuth();
  const canReset = can('users:manage');

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const limit = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAudit({ page, limit });
      const list = res.items || res.logs || res.data || [];
      setItems(list);
      setTotal(res.total ?? res.meta?.total ?? list.length);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  async function handleReset() {
    setResetting(true);
    setError(null);
    try {
      const res = await api.resetDemoData();
      setResetOpen(false);
      setStatusMsg(
        res.message ||
          (res.products !== undefined
            ? `Demo data reset complete (${res.products} products, ${res.variants} variants, ${res.sales} sales).`
            : 'Demo data reset complete.')
      );
      setPage(1);
      await loadAudit();
    } catch (err) {
      setResetOpen(false);
      setError(err);
    } finally {
      setResetting(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Audit Log</h1>
          <p className="page-subtitle">
            Admin-only record of all service writes, agent calls, and denied attempts.
          </p>
        </div>
        {canReset && (
          <button type="button" className="btn" onClick={() => setResetOpen(true)}>
            Reset Demo Data
          </button>
        )}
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

      {loading ? (
        <div className="state-box">Loading audit log...</div>
      ) : error ? null : items.length === 0 ? (
        <div className="state-box">No audit entries recorded yet.</div>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Status</th>
                  <th>Payload</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const badgeClass =
                    row.status === 'denied'
                      ? 'badge-danger'
                      : row.status === 'error'
                        ? 'badge-warning'
                        : 'badge-success';
                  return (
                    <tr key={row.id}>
                      <td className="mono">{String(row.created_at || '').replace('T', ' ').slice(0, 19)}</td>
                      <td>
                        <span className="badge">{row.actor_type}</span>{' '}
                        <span className="mono">{row.actor_email || row.actor_id}</span>
                      </td>
                      <td className="mono">{row.action}</td>
                      <td className="mono">
                        {row.entity}
                        {row.entity_id ? `:${row.entity_id}` : ''}
                      </td>
                      <td>
                        <span className={`badge ${badgeClass}`}>{row.status}</span>
                      </td>
                      <td className="mono" style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {typeof row.payload === 'string'
                          ? row.payload
                          : JSON.stringify(row.payload || {})}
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

      <ConfirmModal
        open={resetOpen}
        title="Reset Demo Data"
        message="This will re-seed products, variants, sales, and audit entries back to their initial demo state."
        confirmLabel="Reset Data"
        danger={false}
        busy={resetting}
        onConfirm={handleReset}
        onCancel={() => setResetOpen(false)}
      />
    </div>
  );
}
