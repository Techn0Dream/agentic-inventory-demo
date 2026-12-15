import { ApiError, mockRequest } from './mockApi.js';

export { ApiError };

export const IS_MOCK = import.meta.env.VITE_MOCK === 'true';

const TOKEN_STORAGE_KEY = 'auth_token';
let memoryToken =
  typeof window !== 'undefined' ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function getToken() {
  if (memoryToken) return memoryToken;
  if (typeof window !== 'undefined') {
    memoryToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
  }
  return memoryToken;
}

export function setToken(token) {
  memoryToken = token || null;
  if (typeof window !== 'undefined') {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  }
}

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      sp.set(key, String(value));
    }
  });
  const str = sp.toString();
  return str ? `?${str}` : '';
}

async function request(method, path, { body, query, formData, file, isLogin } = {}) {
  const token = getToken();

  if (IS_MOCK) {
    try {
      return await mockRequest({ method, path, body, query, token, file });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && !isLogin && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw err;
    }
  }

  const url = `${path}${buildQuery(query)}`;
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined && !formData) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    body: formData || (body !== undefined ? JSON.stringify(body) : undefined),
  });

  if (!res.ok) {
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      // Ignore non-JSON error bodies
    }
    const code = payload?.error?.code || 'ERROR';
    const message = payload?.error?.message || res.statusText || 'Request failed';
    if (res.status === 401 && !isLogin && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(res.status, code, message);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json();
  }
  return res.text();
}

export async function downloadWithAuth(url, fallbackFilename) {
  const token = getToken();

  if (IS_MOCK) {
    const [pathPart, queryPart] = url.split('?');
    const sp = new URLSearchParams(queryPart || '');
    const query = Object.fromEntries(sp.entries());
    const result = await mockRequest({ method: 'GET', path: pathPart, query, token });
    triggerBlobDownload(result.blob, result.filename || fallbackFilename);
    return;
  }

  const res = await fetch(url, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  if (!res.ok) {
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      // Ignore non-JSON error bodies
    }
    if (res.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }
    throw new ApiError(
      res.status,
      payload?.error?.code || 'ERROR',
      payload?.error?.message || res.statusText || 'Export failed'
    );
  }

  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = /filename="?([^"]+)"?/i.exec(disp);
  triggerBlobDownload(blob, match ? match[1] : fallbackFilename);
}

function triggerBlobDownload(blob, filename) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const api = {
  login(email, password) {
    return request('POST', '/api/auth/login', { body: { email, password }, isLogin: true });
  },

  me() {
    return request('GET', '/api/me');
  },

  getProducts(params = {}) {
    return request('GET', '/api/products', { query: params });
  },

  getProduct(id) {
    return request('GET', `/api/products/${id}`);
  },

  createProduct(data) {
    return request('POST', '/api/products', { body: data });
  },

  updateProduct(id, data) {
    return request('PATCH', `/api/products/${id}`, { body: data });
  },

  deleteProduct(id) {
    return request('DELETE', `/api/products/${id}`);
  },

  getInventory(params = {}) {
    return request('GET', '/api/inventory', { query: params });
  },

  updateInventory(sku, payload) {
    return request('PATCH', `/api/inventory/${encodeURIComponent(sku)}`, { body: payload });
  },

  getSales(params = {}) {
    return request('GET', '/api/sales', { query: params });
  },

  importData(kind, file, dryRun = true) {
    const formData = new FormData();
    formData.append('file', file);
    return request('POST', `/api/import/${kind}`, {
      query: { dryRun: dryRun ? 'true' : 'false' },
      formData,
      file,
    });
  },

  exportData(kind, format = 'csv') {
    const url = `/api/export/${kind}${buildQuery({ format })}`;
    return downloadWithAuth(url, `${kind}_export.${format}`);
  },

  getDashboard(spec) {
    return request('GET', '/api/dashboard', {
      query: { spec: JSON.stringify(spec) },
    });
  },

  getAudit(params = {}) {
    return request('GET', '/api/audit', { query: params });
  },

  resetDemoData() {
    return request('POST', '/api/admin/reset');
  },

  sendPrompt(message, conversationId) {
    return request('POST', '/api/prompt', { body: { message, conversationId } });
  },

  confirmPrompt(token) {
    return request('POST', '/api/prompt/confirm', { body: { token } });
  },
};
