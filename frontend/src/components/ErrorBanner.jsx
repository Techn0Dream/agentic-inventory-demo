export function ErrorBanner({ error, onDismiss }) {
  if (!error) return null;

  const isForbidden = error.status === 403 || error.code === 'FORBIDDEN';
  const title = isForbidden
    ? '403 Forbidden'
    : error.status
      ? `Error (${error.status})`
      : 'Error';

  return (
    <div className="alert alert-error" role="alert">
      <div>
        <strong>{title}: </strong>
        <span>{error.message || String(error)}</span>
      </div>
      {onDismiss && (
        <button type="button" className="btn btn-sm" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}
