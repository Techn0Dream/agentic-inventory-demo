import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db } from '../db/index.js';
import { writeAudit } from '../audit.js';
import { HttpError, unauthenticated, validation } from '../errors.js';

const agentSecret = () => {
  if (!process.env.AGENT_JWT_SECRET) throw new Error('AGENT_JWT_SECRET must be configured.');
  return process.env.AGENT_JWT_SECRET;
};

export function issueAgentToken(input) {
  const clientId = typeof input?.client_id === 'string' ? input.client_id.trim() : '';
  const secret = typeof input?.client_secret === 'string' ? input.client_secret : typeof input?.secret === 'string' ? input.secret : '';
  if (!clientId || !secret) throw validation('client_id and secret are required.');
  const agent = db.prepare('SELECT * FROM agents WHERE client_id = ? AND active = 1').get(clientId);
  if (!agent || !bcrypt.compareSync(secret, agent.secret_hash)) {
    writeAudit({ type: 'agent', id: clientId || 'unknown' }, 'agent.token', 'agent', clientId || null, {}, 'denied');
    throw new HttpError(401, 'UNAUTHENTICATED', 'Invalid agent credentials.');
  }
  const scopes = JSON.parse(agent.scopes);
  const expiresIn = Math.max(60, Number.parseInt(process.env.AGENT_TOKEN_TTL_SECONDS || '900', 10) || 900);
  const accessToken = jwt.sign({ sub: String(agent.id), client_id: agent.client_id, type: 'agent', scopes }, agentSecret(), { expiresIn });
  writeAudit({ type: 'agent', id: agent.client_id }, 'agent.token', 'agent', agent.client_id, { scopes });
  return { access_token: accessToken, token_type: 'Bearer', expires_in: expiresIn, scopes };
}

export function verifyAgentToken(token) {
  const claims = jwt.verify(token, agentSecret());
  if (claims.type !== 'agent' || !Array.isArray(claims.scopes)) throw new Error('Invalid agent token.');
  const agent = db.prepare('SELECT id,client_id,active FROM agents WHERE id = ?').get(Number(claims.sub));
  if (!agent || !agent.active || agent.client_id !== claims.client_id) throw new Error('Agent is disabled.');
  return { id: agent.client_id, agentId: agent.id, type: 'agent', scopes: claims.scopes };
}

export function agentAuth(req, _res, next) {
  const match = String(req.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
  if (!match) return next(unauthenticated());
  try { req.actor = verifyAgentToken(match[1]); return next(); }
  catch { return next(unauthenticated()); }
}
