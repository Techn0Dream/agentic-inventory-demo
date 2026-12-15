import { HttpError } from '../errors.js';

const PROVIDERS = new Set(['gemini','anthropic','openai']);
function parseArguments(value) {
  if (value == null) return {};
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); }
  catch { return {}; }
}
function ensureProvider(provider) {
  if (!PROVIDERS.has(provider)) throw new HttpError(500, 'INTERNAL', `Unsupported LLM_PROVIDER: ${provider}`);
}
function requireKey(key, provider) {
  if (!key) throw new HttpError(503, 'INTERNAL', `${provider} API key is not configured.`);
  return key;
}
async function fetchJson(fetchImpl, url, options) {
  const response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(60000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.error?.message || body.message || `${response.status} ${response.statusText}`;
    throw new HttpError(502, 'INTERNAL', `LLM provider request failed: ${message}`);
  }
  return body;
}
function openAiMessages(messages) {
  return messages.map((message) => {
    if (message.role === 'tool') return { role: 'tool', tool_call_id: message.toolCallId, name: message.name, content: message.content };
    if (message.role === 'assistant' && message.toolCalls?.length) {
      return { role: 'assistant', content: message.content || null, tool_calls: message.toolCalls.map((call) => ({
        id: call.id, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.arguments || {}) }
      })) };
    }
    return { role: message.role, content: message.content || '' };
  });
}
function anthropicMessages(messages) {
  const result = [];
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (message.role === 'tool') {
      const toolResults = [];
      while (index < messages.length && messages[index].role === 'tool') {
        const toolMessage = messages[index];
        toolResults.push({ type: 'tool_result', tool_use_id: toolMessage.toolCallId, content: toolMessage.content });
        index += 1;
      }
      index -= 1;
      result.push({ role: 'user', content: toolResults });
      continue;
    }
    if (message.role === 'assistant' && message.toolCalls?.length) {
      const content = [];
      if (message.content) content.push({ type: 'text', text: message.content });
      for (const call of message.toolCalls) content.push({ type: 'tool_use', id: call.id, name: call.name, input: call.arguments || {} });
      result.push({ role: 'assistant', content });
      continue;
    }
    result.push({ role: message.role, content: message.content || '' });
  }
  return result;
}
function geminiContents(messages) {
  const result = [];
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (message.role === 'tool') {
      const parts = [];
      while (index < messages.length && messages[index].role === 'tool') {
        const toolMessage = messages[index];
        parts.push({ functionResponse: { name: toolMessage.name, response: { result: toolMessage.content } } });
        index += 1;
      }
      index -= 1;
      result.push({ role: 'user', parts });
      continue;
    }
    if (message.role === 'assistant' && message.toolCalls?.length) {
      const parts = [];
      if (message.content) parts.push({ text: message.content });
      for (const call of message.toolCalls) parts.push({ functionCall: { name: call.name, args: call.arguments || {} } });
      result.push({ role: 'model', parts });
      continue;
    }
    result.push({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content || '' }] });
  }
  return result;
}

export function createProviderAdapter(provider = process.env.LLM_PROVIDER || 'gemini', { fetchImpl = fetch, env = process.env } = {}) {
  ensureProvider(provider);
  return {
    provider,
    async complete({ system, messages, tools = [] }) {
      if (provider === 'openai') {
        const key = requireKey(env.OPENAI_API_KEY, 'OpenAI');
        const body = await fetchJson(fetchImpl, env.OPENAI_BASE_URL || 'https://api.openai.com/v1/chat/completions', {
          method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model: env.OPENAI_MODEL || 'gpt-4o-mini', messages: [{ role: 'system', content: system }, ...openAiMessages(messages)], ...(tools.length ? { tools: tools.map((tool) => ({ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.parameters } })) } : {}) })
        });
        const message = body.choices?.[0]?.message || {};
        return { text: message.content || '', toolCalls: (message.tool_calls || []).map((call) => ({ id: call.id, name: call.function?.name, arguments: parseArguments(call.function?.arguments) })) };
      }
      if (provider === 'anthropic') {
        const key = requireKey(env.ANTHROPIC_API_KEY, 'Anthropic');
        const body = await fetchJson(fetchImpl, 'https://api.anthropic.com/v1/messages', {
          method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
          body: JSON.stringify({ model: env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001', max_tokens: 1200, system, messages: anthropicMessages(messages), ...(tools.length ? { tools: tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.parameters })) } : {}) })
        });
        const blocks = body.content || [];
        return { text: blocks.filter((block) => block.type === 'text').map((block) => block.text).join('\n'), toolCalls: blocks.filter((block) => block.type === 'tool_use').map((block) => ({ id: block.id, name: block.name, arguments: block.input || {} })) };
      }
      const key = requireKey(env.GEMINI_API_KEY, 'Gemini');
      const model = env.GEMINI_MODEL || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const declarations = tools.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.parameters }));
      const body = await fetchJson(fetchImpl, url, {
        method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: geminiContents(messages), ...(declarations.length ? { tools: [{ functionDeclarations: declarations }] } : {}) })
      });
      const parts = body.candidates?.[0]?.content?.parts || [];
      return { text: parts.filter((part) => typeof part.text === 'string').map((part) => part.text).join('\n'), toolCalls: parts.filter((part) => part.functionCall).map((part, index) => ({ id: `gemini-${Date.now()}-${index}`, name: part.functionCall.name, arguments: part.functionCall.args || {} })) };
    }
  };
}
