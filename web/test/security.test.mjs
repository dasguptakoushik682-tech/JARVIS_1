import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// Re-test the exact encryption envelope & URL guard invariants used by web/api/_lib/*
function encryptWith(masterKey, plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

function decryptWith(masterKey, env) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey, Buffer.from(env.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(env.authTag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(env.ciphertext, 'base64')), decipher.final()]).toString('utf8');
}

function isBlockedHost(rawUrl) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') return true;
  if (parsed.username || parsed.password) return true;
  const host = parsed.hostname.toLowerCase();
  if (['localhost', '127.0.0.1', '169.254.169.254', 'metadata.google.internal'].includes(host)) return true;
  if (host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) return true;
  return false;
}

test('AES-256-GCM envelope encrypts and decrypts cleanly with random IVs', () => {
  const key = crypto.randomBytes(32);
  const sample = 'sk-test-credential-never-stored-plain-9999';
  const e1 = encryptWith(key, sample);
  const e2 = encryptWith(key, sample);

  assert.notEqual(e1.iv, e2.iv);
  assert.notEqual(e1.ciphertext, e2.ciphertext);
  assert.equal(decryptWith(key, e1), sample);
  assert.equal(decryptWith(key, e2), sample);
});

test('AES-256-GCM rejects tampered ciphertext or wrong master key', () => {
  const key = crypto.randomBytes(32);
  const wrongKey = crypto.randomBytes(32);
  const env = encryptWith(key, 'gm-secret-value');

  assert.throws(() => decryptWith(wrongKey, env));

  const tampered = { ...env, ciphertext: Buffer.from('tampered').toString('base64') };
  assert.throws(() => decryptWith(key, tampered));
});

test('Custom provider endpoint guard blocks HTTP, localhost, private IPs, and cloud metadata', () => {
  assert.equal(isBlockedHost('http://api.example.com/v1'), true);
  assert.equal(isBlockedHost('https://localhost:8080/v1'), true);
  assert.equal(isBlockedHost('https://127.0.0.1/v1'), true);
  assert.equal(isBlockedHost('https://169.254.169.254/latest/meta-data'), true);
  assert.equal(isBlockedHost('https://metadata.google.internal/computeMetadata/v1'), true);
  assert.equal(isBlockedHost('https://192.168.1.10/v1'), true);
  assert.equal(isBlockedHost('https://api.internal/v1'), true);
  assert.equal(isBlockedHost('https://user:pass@api.example.com/v1'), true);
  assert.equal(isBlockedHost('https://api.openai.com/v1'), false);
});
