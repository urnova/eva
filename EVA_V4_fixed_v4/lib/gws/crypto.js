import crypto from 'node:crypto';

function getKeyBuffer() {
  const b64 = String(process.env.GWS_TOKEN_ENCRYPTION_KEY || '').trim();
  const buf = Buffer.from(b64, 'base64');
  if (buf.length !== 32) {
    throw new Error('GWS_TOKEN_ENCRYPTION_KEY invalide (32 octets base64 requis)');
  }
  return buf;
}

export function encryptTokens(payload) {
  const key = getKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64')
  };
}

export function decryptTokens(blob) {
  const key = getKeyBuffer();
  const iv = Buffer.from(blob.iv, 'base64');
  const tag = Buffer.from(blob.tag, 'base64');
  const ciphertext = Buffer.from(blob.ciphertext, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8'));
}
