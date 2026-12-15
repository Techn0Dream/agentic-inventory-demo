import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db/index.js';
import { ROLE_PERMISSIONS } from './rbac.js';
import { HttpError, unauthenticated, validation } from '../errors.js';
const loginSchema = z.object({ email: z.string().email().max(320), password: z.string().min(1).max(500) });
const secret = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET must be configured.');
  return process.env.JWT_SECRET;
};
export function login(input) {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) throw validation(parsed.error.issues[0]?.message);
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(parsed.data.email.toLowerCase());
  if (!user || !bcrypt.compareSync(parsed.data.password, user.password_hash)) throw new HttpError(401, 'UNAUTHENTICATED', 'Email or password is incorrect.');
  const expiresIn = Number.parseInt(process.env.HUMAN_TOKEN_TTL_SECONDS || '28800', 10);
  const token = jwt.sign({ sub: String(user.id), role: user.role, type: 'user' }, secret(), { expiresIn });
  return { token, user: publicUser(user) };
}
export function publicUser(user) { return { id: user.id, email: user.email, name: user.name, role: user.role }; }
export function humanAuth(req, _res, next) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return next(unauthenticated());
  try {
    const payload = jwt.verify(match[1], secret());
    if (payload.type !== 'user') throw new Error('wrong token type');
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(payload.sub));
    if (!user) throw new Error('unknown user');
    req.actor = { type: 'user', id: user.id, role: user.role, permissions: ROLE_PERMISSIONS[user.role] || [] };
    req.user = publicUser(user);
    return next();
  } catch { return next(unauthenticated()); }
}
