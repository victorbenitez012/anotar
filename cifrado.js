// Mismo formato que modulos/_cifrado.py del balance (BALRESP1), con WebCrypto del navegador.
// 'BALRESP1' | vueltas (4) | sal (16) | nonce (16) | datos cifrados | etiqueta (32)
// Clave: PBKDF2-HMAC-SHA256 → 32 para cifrar + 32 para firmar. Cifrado: HMAC-SHA256 en modo contador XOR datos.
// Los datos van envueltos en zlib SIN comprimir (bloques "stored"): así no hace falta ninguna librería.
const Cifrado = (() => {
  const S = globalThis.crypto.subtle, MAGIA = new TextEncoder().encode('BALRESP1'), VUELTAS = 600000;
  const cache = new Map();   // derivar con 600.000 vueltas tarda ~1 s en el celu: se guarda por sal

  async function claves(clave, sal, vueltas){
    const k = clave + '|' + Array.from(sal).join(',') + '|' + vueltas;
    if(cache.has(k)) return cache.get(k);
    const base = await S.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await S.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: vueltas}, base, 512));
    const h = {name: 'HMAC', hash: 'SHA-256'};
    const par = [await S.importKey('raw', bits.slice(0, 32), h, false, ['sign']),
                 await S.importKey('raw', bits.slice(32), h, false, ['sign'])];
    cache.set(k, par);
    return par;
  }
  const firmar = async (k, d) => new Uint8Array(await S.sign('HMAC', k, d));
  async function flujo(kc, nonce, n){
    const out = new Uint8Array(Math.ceil(n / 32) * 32), buf = new Uint8Array(24);
    buf.set(nonce);
    const dv = new DataView(buf.buffer);
    for(let i = 0; i * 32 < n; i++){
      dv.setUint32(16, Math.floor(i / 4294967296)); dv.setUint32(20, i >>> 0);
      out.set(await firmar(kc, buf), i * 32);
    }
    return out.subarray(0, n);
  }
  const xor = (a, b) => a.map((x, i) => x ^ b[i]);
  const unir = (...p) => { const r = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let o = 0; for(const x of p){ r.set(x, o); o += x.length; } return r; };
  function igual(a, b){ if(a.length !== b.length) return false; let d = 0; for(let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }

  function adler32(d){ let a = 1, b = 0; for(const x of d){ a = (a + x) % 65521; b = (b + a) % 65521; } return ((b << 16) | a) >>> 0; }
  function zlibGuardar(d){   // zlib con bloques sin comprimir
    const partes = [Uint8Array.of(0x78, 0x01)];
    let i = 0;
    do {
      const n = Math.min(65535, d.length - i), fin = i + n >= d.length;
      partes.push(Uint8Array.of(fin ? 1 : 0, n & 255, n >> 8, ~n & 255, (~n >> 8) & 255), d.subarray(i, i + n));
      i += n;
    } while(i < d.length);
    const a = adler32(d);
    partes.push(Uint8Array.of(a >>> 24, (a >> 16) & 255, (a >> 8) & 255, a & 255));
    return unir(...partes);
  }
  function zlibAbrir(z){   // solo bloques sin comprimir (la PC cifra para el celu con nivel 0)
    const partes = [];
    let i = 2, fin = 0;
    while(!fin){
      const h = z[i++]; fin = h & 1;
      if((h >> 1) & 3) throw new Error('Formato comprimido no soportado');
      const n = z[i] | (z[i + 1] << 8); i += 4;
      partes.push(z.subarray(i, i + n)); i += n;
    }
    const d = unir(...partes), a = adler32(d);
    if(((z[i] << 24 | z[i + 1] << 16 | z[i + 2] << 8 | z[i + 3]) >>> 0) !== a) throw new Error('Datos dañados');
    return d;
  }

  async function cifrar(datos, clave, sal){
    sal = sal || crypto.getRandomValues(new Uint8Array(16));
    const nonce = crypto.getRandomValues(new Uint8Array(16));
    const [kc, km] = await claves(clave, sal, VUELTAS);
    const plano = zlibGuardar(datos);
    const v = new Uint8Array(4); new DataView(v.buffer).setUint32(0, VUELTAS);
    const cab = unir(MAGIA, v, sal, nonce);
    const cuerpo = xor(plano, await flujo(kc, nonce, plano.length));
    return unir(cab, cuerpo, await firmar(km, unir(cab, cuerpo)));
  }
  async function descifrar(blob, clave){
    if(blob.length < 76 || !igual(blob.subarray(0, 8), MAGIA)) throw new Error('No es un archivo del balance');
    const vueltas = new DataView(blob.buffer, blob.byteOffset + 8, 4).getUint32(0);
    const sal = blob.slice(12, 28), nonce = blob.slice(28, 44);
    const cab = blob.subarray(0, 44), cuerpo = blob.subarray(44, blob.length - 32), tag = blob.subarray(blob.length - 32);
    const [kc, km] = await claves(clave, sal, vueltas);
    if(!igual(tag, await firmar(km, unir(cab, cuerpo)))) throw new Error('Contraseña incorrecta o archivo dañado');
    return zlibAbrir(xor(cuerpo, await flujo(kc, nonce, cuerpo.length)));
  }
  return {cifrar, descifrar};
})();
if(typeof module !== 'undefined') module.exports = Cifrado;
