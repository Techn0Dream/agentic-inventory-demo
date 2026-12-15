import { useRef, useState } from 'react';
import { api, downloadWithAuth } from '../api.js';
import { ChartRenderer } from '../components/ChartRenderer.jsx';
import { ErrorBanner } from '../components/ErrorBanner.jsx';

const EXAMPLE_PROMPTS = [
  'show monthly revenue by category as a bar chart',
  'show products under 2000',
  'set stock of SKU BLK-BLA-001-38 to 40',
  'add a product Indigo Linen Shirt 2695',
  'delete product Olive Linen Casual Blazer',
  'export low stock inventory',
  'upload inventory csv',
];

export function PromptPage() {
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me to query products, update stock, build charts, or prepare exports.',
    },
  ]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [conversationId] = useState(() => `conv-${Date.now()}`);
  const fileInputRef = useRef(null);

  async function sendPromptText(text) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    setError(null);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
    ]);
    setInput('');
    setBusy(true);

    try {
      const res = await api.sendPrompt(trimmed, conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.reply || 'Done.',
          actions: res.actions,
          pendingConfirmation: res.pendingConfirmation || null,
          dashboard: res.dashboard || null,
          download: res.download || null,
          openUpload: res.action === 'open_upload',
        },
      ]);
      if (res.action === 'open_upload' && fileInputRef.current) {
        fileInputRef.current.click();
      }
    } catch (err) {
      setError(err);
      const prefix = err.status === 403 ? '403 Forbidden: ' : '';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'error',
          text: `${prefix}${err.message || 'Prompt request failed.'}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(msgId, token) {
    setBusy(true);
    setError(null);
    try {
      const res = await api.confirmPrompt(token);
      setMessages((prev) =>
        prev
          .map((m) => (m.id === msgId ? { ...m, confirmed: true } : m))
          .concat({
            id: `c-${Date.now()}`,
            role: 'assistant',
            text: res.reply || 'Action confirmed and executed.',
            actions: res.actions,
          })
      );
    } catch (err) {
      setError(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'error',
          text: `${err.status === 403 ? '403 Forbidden: ' : ''}${err.message}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  function handleDismissConfirm(msgId) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, cancelled: true } : m))
    );
  }

  async function handleUploadSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.importData('inventory', file, true);
      setMessages((prev) => [
        ...prev,
        {
          id: `up-${Date.now()}`,
          role: 'assistant',
          text: `Dry-run preview for "${file.name}": ${res.total} rows (${res.updated} valid updates, ${res.failed} errors). Visit Import / Export to apply.`,
        },
      ]);
    } catch (err) {
      setError(err);
      setMessages((prev) => [
        ...prev,
        {
          id: `upe-${Date.now()}`,
          role: 'error',
          text: `${err.status === 403 ? '403 Forbidden: ' : ''}${err.message}`,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Prompt Assistant</h1>
          <p className="page-subtitle">
            Natural-language commands executed through permission-checked service tools.
          </p>
        </div>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        style={{ display: 'none' }}
        onChange={handleUploadSelected}
      />

      <div className="chat-layout">
        <div className="chip-row">
          {EXAMPLE_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              className="chip"
              disabled={busy}
              onClick={() => sendPromptText(prompt)}
            >
              {prompt}
            </button>
          ))}
        </div>

        <div className="chat-history">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`chat-msg ${
                m.role === 'user'
                  ? 'chat-msg-user'
                  : m.role === 'error'
                    ? 'chat-msg-error'
                    : 'chat-msg-assistant'
              }`}
            >
              <div>{m.text}</div>

              {m.pendingConfirmation && !m.confirmed && !m.cancelled && (
                <div className="confirm-card">
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Confirmation Required</div>
                  <div style={{ fontSize: 13, marginBottom: 10 }}>
                    {m.pendingConfirmation.summary}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      disabled={busy}
                      onClick={() => handleConfirm(m.id, m.pendingConfirmation.token)}
                    >
                      Confirm Action
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => handleDismissConfirm(m.id)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {m.confirmed && (
                <div style={{ marginTop: 8 }}>
                  <span className="badge badge-success">Confirmed</span>
                </div>
              )}
              {m.cancelled && (
                <div style={{ marginTop: 8 }}>
                  <span className="badge">Cancelled</span>
                </div>
              )}

              {m.download?.url && (
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-accent"
                    onClick={() =>
                      downloadWithAuth(m.download.url, m.download.filename || 'export.csv')
                    }
                  >
                    Download {m.download.filename || 'File'}
                  </button>
                </div>
              )}

              {m.openUpload && (
                <div style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Choose File to Upload
                  </button>
                </div>
              )}

              {m.dashboard?.spec && (
                <div className="card" style={{ marginTop: 12, background: 'var(--surface)' }}>
                  <ChartRenderer
                    spec={m.dashboard.spec}
                    data={m.dashboard.data}
                    height={280}
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        <form
          className="chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            sendPromptText(input);
          }}
        >
          <input
            type="text"
            className="input input-grow"
            placeholder="Ask to list products, update stock, generate a chart, or export data..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={busy}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()}>
            {busy ? 'Running...' : 'Send'}
          </button>
        </form>
      </div>
    </div>
  );
}
