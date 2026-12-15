import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, downloadWithAuth } from '../api.js';
import { ChartRenderer } from '../components/ChartRenderer.jsx';
import { ErrorBanner } from '../components/ErrorBanner.jsx';

const EXAMPLE_PROMPTS = [
  'List the first 10 products in the FOOTWEAR AND ACCESSORIES category.',
  'Show product ID 1 and its variants.',
  'Show me the low-stock inventory items.',
  'Set the stock for SKU 8909520548714 to 25.',
  'Add 5 units to SKU 8909520548714.',
  'Summarize sales by month from 2026-06-18 to 2026-12-15.',
  'Build a bar chart of revenue by month from 2026-06-18 to 2026-12-15.',
  'Export low-stock inventory as a CSV file.',
  'Upload an inventory spreadsheet.',
  'Delete product ID 1.',
];

export function PromptPage() {
  const navigate = useNavigate();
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
      const shouldOpenUpload =
        res.action === 'open_upload' ||
        (Array.isArray(res.actions) &&
          res.actions.some(
            (a) => a === 'open_upload' || a?.tool === 'open_upload' || a?.action === 'open_upload'
          ));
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
          openUpload: shouldOpenUpload,
        },
      ]);
      if (shouldOpenUpload) navigate('/import-export', { state: { promptUpload: true } });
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
                    onClick={() => {
                      const inferredExt = m.download.url.includes('format=xlsx') ? 'xlsx' : 'csv';
                      downloadWithAuth(
                        m.download.url,
                        m.download.filename || `export.${inferredExt}`
                      );
                    }}
                  >
                    Download {m.download.filename || 'File'}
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
