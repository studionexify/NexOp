// Optional online layer: licence + sync. Loaded after first paint, never awaited by the shell,
// and every failure degrades to "offline-only". Reads online.config.json (absent = layer disabled).
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** token = base64url(payload JSON) + "." + base64url(ES256 signature). payload: { sub, exp (s), grace (s, optional) } */
export async function verifyLicence(token, publicJwk, now = Date.now() / 1000) {
  try {
    const [p, s] = token.split('.');
    const key = await crypto.subtle.importKey('jwk', publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, b64(s), new TextEncoder().encode(p));
    if (!ok) return { valid: false, reason: 'bad signature' };
    const c = JSON.parse(new TextDecoder().decode(b64(p)));
    if (now <= c.exp) return { valid: true, sub: c.sub, exp: c.exp };
    if (now <= c.exp + (c.grace || 0)) return { valid: true, sub: c.sub, exp: c.exp, grace: true };
    return { valid: false, reason: 'expired' };
  } catch (e) { return { valid: false, reason: 'unreadable' }; }
}

export async function initOnline(NexOp) {
  const state = NexOp.online = { enabled: false, licence: null, sync: null };
  try {
    const r = await fetch('online.config.json', { cache: 'no-store' });
    if (!r.ok) return state;
    const cfg = await r.json();
    state.enabled = true;
    const tok = localStorage.getItem('nexop.licence');
    if (tok && cfg.publicJwk) state.licence = await verifyLicence(tok, cfg.publicJwk); // works offline: signature + expiry only
    NexOp.emit?.('online', state);
  } catch { /* offline or no config: stay offline-only */ }
  return state;
}
