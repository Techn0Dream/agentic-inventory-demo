import { useState } from 'react';
import { api } from '../api.js';
import { ErrorBanner } from '../components/ErrorBanner.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function ImportExportPage() {
  const { can } = useAuth();
  const canImport = can('import:run');
  const canExport = can('export:run');

  const [kind, setKind] = useState('inventory');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState('');
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState('');
  const [result, setResult] = useState(null);

  async function runImport(dryRun) {
    if (!file) {
      setError({ message: 'Please choose a CSV or XLSX file first.' });
      return;
    }
    setBusy(true);
    setError(null);
    setSuccessMsg('');
    try {
      const res = await api.importData(kind, file, dryRun);
      setResult(res);
      if (!dryRun) {
        setSuccessMsg(
          `Import applied: ${res.created} created, ${res.updated} updated, ${res.failed} failed.`
        );
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(exportKind, format) {
    const key = `${exportKind}-${format}`;
    setExportBusy(key);
    setError(null);
    try {
      await api.exportData(exportKind, format);
    } catch (err) {
      setError(err);
    } finally {
      setExportBusy('');
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Import / Export</h1>
          <p className="page-subtitle">
            Validate bulk CSV/XLSX imports with dry-run preview and export reports.
          </p>
        </div>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />
      {successMsg && (
        <div className="alert alert-success">
          <span>{successMsg}</span>
          <button type="button" className="btn btn-sm" onClick={() => setSuccessMsg('')}>
            Dismiss
          </button>
        </div>
      )}

      {canExport && (
        <div className="card">
          <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Export Data</h2>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-muted)' }}>
            Download inventory or sales data as CSV or Excel (.xlsx).
          </p>
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className="btn"
              disabled={Boolean(exportBusy)}
              onClick={() => handleExport('inventory', 'csv')}
            >
              {exportBusy === 'inventory-csv' ? 'Downloading...' : 'Download Inventory CSV'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={Boolean(exportBusy)}
              onClick={() => handleExport('inventory', 'xlsx')}
            >
              {exportBusy === 'inventory-xlsx' ? 'Downloading...' : 'Download Inventory XLSX'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={Boolean(exportBusy)}
              onClick={() => handleExport('sales', 'csv')}
            >
              {exportBusy === 'sales-csv' ? 'Downloading...' : 'Download Sales CSV'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={Boolean(exportBusy)}
              onClick={() => handleExport('sales', 'xlsx')}
            >
              {exportBusy === 'sales-xlsx' ? 'Downloading...' : 'Download Sales XLSX'}
            </button>
          </div>
        </div>
      )}

      {canImport ? (
        <div className="card">
          <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Import Data</h2>
          <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-muted)' }}>
            {kind === 'inventory'
              ? 'Expected columns: sku, stock, reorder_level (optional).'
              : 'Expected columns: sku, quantity, unit_price, channel, region, sold_at.'}
          </p>

          <div className="toolbar">
            <select
              className="select"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                setResult(null);
              }}
            >
              <option value="inventory">Inventory</option>
              <option value="sales">Sales</option>
            </select>

            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setResult(null);
                setSuccessMsg('');
              }}
            />

            <button
              type="button"
              className="btn"
              disabled={busy || !file}
              onClick={() => runImport(true)}
            >
              {busy ? 'Running...' : 'Dry-Run Preview'}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !file}
              onClick={() => runImport(false)}
            >
              {busy ? 'Importing...' : 'Apply Import'}
            </button>
          </div>

          {result && (
            <div style={{ marginTop: 18 }}>
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Total Rows</div>
                  <div className="kpi-value">{result.total}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Created</div>
                  <div className="kpi-value">{result.created}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Updated</div>
                  <div className="kpi-value">{result.updated}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Failed</div>
                  <div className="kpi-value" style={{ color: result.failed > 0 ? 'var(--danger)' : undefined }}>
                    {result.failed}
                  </div>
                </div>
              </div>

              {Array.isArray(result.errors) && result.errors.length > 0 && (
                <div style={{ marginBottom: 18 }}>
                  <h3 style={{ margin: '0 0 8px', fontSize: 14, color: 'var(--danger)' }}>
                    Row Errors ({result.errors.length})
                  </h3>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Row</th>
                          <th>SKU</th>
                          <th>Error Message</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.errors.map((err, idx) => (
                          <tr key={`${err.row}-${idx}`}>
                            <td className="mono">{err.row}</td>
                            <td className="mono">{err.sku || '-'}</td>
                            <td style={{ color: 'var(--danger)' }}>{err.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>
                  Dry-Run / Row Preview ({result.preview?.length || 0})
                </h3>
                {!result.preview || result.preview.length === 0 ? (
                  <div className="state-box">No valid rows to preview.</div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          {Object.keys(result.preview[0]).map((col) => (
                            <th key={col}>{col}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {result.preview.map((row, idx) => (
                          <tr key={idx}>
                            {Object.keys(result.preview[0]).map((col) => (
                              <td key={col} className="mono">
                                {String(row[col] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <h2 style={{ margin: '0 0 6px', fontSize: 16 }}>Import Data</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Bulk import requires the <span className="mono">import:run</span> permission (Admin or Inventory Manager).
          </p>
        </div>
      )}
    </div>
  );
}
