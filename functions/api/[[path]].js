export async function onRequest({ request, env }) {
  if (!env.BACKEND_URL) {
    return Response.json(
      { error: { code: 'SERVICE_UNAVAILABLE', message: 'Backend URL is not configured.' } },
      { status: 503 }
    );
  }

  let backendUrl;
  try {
    backendUrl = new URL(env.BACKEND_URL);
    if (!['https:', 'http:'].includes(backendUrl.protocol)) throw new Error('Invalid protocol');
  } catch {
    return Response.json(
      { error: { code: 'SERVICE_UNAVAILABLE', message: 'Backend URL is invalid.' } },
      { status: 503 }
    );
  }

  const incomingUrl = new URL(request.url);
  backendUrl.pathname = `${backendUrl.pathname.replace(/\/$/, '')}${incomingUrl.pathname}`;
  backendUrl.search = incomingUrl.search;
  const headers = new Headers(request.headers);
  headers.delete('host');

  const init = { method: request.method, headers, redirect: 'manual' };
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = request.body;

  try {
    return await fetch(backendUrl, init);
  } catch {
    return Response.json(
      { error: { code: 'BAD_GATEWAY', message: 'The backend API could not be reached.' } },
      { status: 502 }
    );
  }
}
