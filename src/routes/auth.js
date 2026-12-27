const crypto = require('crypto');
const express = require('express');
const db = require('../db');
const { HttpError } = require('../errors');
const auth = require('../auth');
const { text } = require('../validate');
const { seedNewDoctor } = require('../seed');

const router = express.Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

router.post('/signup', async (req, res) => {
  const name = text(req.body?.name, 'your name', { max: 100 });
  const email = text(req.body?.email, 'your email', { max: 254 }).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!EMAIL.test(email)) throw new HttpError(400, 'Please enter a valid email address.', 'invalid');
  if (password.length < 8 || password.length > 200) throw new HttpError(400, 'Use a password of at least 8 characters.', 'invalid');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
    throw new HttpError(409, 'That email already has an account. Try signing in.', 'email_taken');
  }
  const user = { id: crypto.randomUUID(), name, email, password_hash: await auth.hashPassword(password), created_at: new Date().toISOString() };
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(user.id, user.email, user.name, user.password_hash, user.created_at);
  seedNewDoctor(user.id);
  res.status(201).json({ token: auth.signToken(user.id), user: publicUser(user) });
});

router.post('/login', async (req, res) => {
  const email = text(req.body?.email, 'your email', { max: 254 }).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const guardKey = `${req.ip}|${email}`;
  if (!auth.loginAllowed(guardKey)) throw new HttpError(429, 'Too many tries. Please wait a few minutes.', 'rate_limited');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  // Same answer for "no such email" and "wrong password".
  const ok = user ? await auth.checkPassword(password, user.password_hash) : false;
  if (!ok) {
    auth.loginFailed(guardKey);
    throw new HttpError(401, 'Email or password is wrong.', 'bad_login');
  }
  auth.loginOk(guardKey);
  res.json({ token: auth.signToken(user.id), user: publicUser(user) });
});

router.get('/me', auth.requireAuth, (req, res) => {
  const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(req.userId);
  if (!user) throw new HttpError(401, 'Please sign in again.', 'unauthorized');
  res.json({ user });
});

module.exports = router;
