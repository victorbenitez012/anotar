// Entiende frases dictadas: "gasté 3500 en el súper con efectivo", "cobré 2 lucas ayer por mp", "15 dólares de spotify".
// cfg = {cuentas, categorias, reglas_base, reglas} (lo manda la PC cifrado). preferida = id de la última cuenta usada.
const Entender = (() => {
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const patron = s => norm(s).replace(/[\d#*]+/g, ' ').replace(/\s+/g, ' ').trim();

  // palabras que se dicen y no están en las reglas de la PC (que vienen de los resúmenes de banco)
  const EXTRA = {
    'Súper y almacén': ['supermercado', 'verdura', 'fruta', 'carne', 'pollo', 'fiambre', 'leche', 'mercaderia', 'chino', 'pan '],
    'Kiosco': ['cigarr', 'puchos', 'golosina', 'gaseosa', 'coca'],
    'Comida afuera': ['pizza', 'empanada', 'hamburguesa', 'delivery', 'almuerzo', 'cena', 'sushi', 'birra', 'cerveza', 'bar '],
    'Servicios': ['agua', 'telefono', 'celular', 'garrafa', 'gas '],
    'Salud': ['remedio', 'medicamento', 'doctor', 'dentista', 'gimnasio', 'gym'],
    'Transporte': ['colectivo', 'bondi', 'taxi', 'remis', 'combustible', 'gasoil', 'auto', 'moto', 'mecanico', 'gomeria'],
    'Ropa': ['remera', 'pantalon', 'campera', 'zapato', 'medias'],
    'Hogar y herramientas': ['herramienta', 'tornillo', 'madera', 'pintura', 'limpieza', 'lavandina', 'detergente', 'foco'],
    'Salidas y regalos': ['regalo', 'cumple', 'salida', 'cine', 'boliche', 'entrada'],
  };
  const UNI = {un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11,
    doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20,
    veintiun: 21, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27,
    veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
    cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600,
    setecientos: 700, ochocientos: 800, novecientos: 900, medio: 0.5, media: 0.5};
  const MULT = {mil: 1e3, luca: 1e3, lucas: 1e3, k: 1e3, millon: 1e6, millones: 1e6, palo: 1e6, palos: 1e6};
  const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  const INGRESO = /\b(cobre|cobro|me pagaron|me pago|me deposit\w*|me transfir\w*|me dieron|me entro|ingreso|vendi|gane|sueldo|aguinaldo)\b/;
  const RELLENO = /\b(quiero|queria|quisiera|voy a|tengo que|cargar|anotar|registrar|agregar|un gasto|una compra|un ingreso|un pago|gaste|gasto|pague|pago|compre|cargue|puse|saque|cobre|cobro|me pagaron|me pago|me deposit\w*|me transfir\w*|me dieron|me entro|ingreso|vendi|gane|anota|anotar|anote|hoy|pesos?|mangos|dolares?|usd|u\$s|verdes|ayer|anteayer|antes de ayer|el (domingo|lunes|martes|miercoles|jueves|viernes|sabado)( pasado)?)\b/g;

  // número escrito: "3.500", "3500,50", "2 lucas", "dos mil quinientos", "1,5 palos"
  function numero(t){
    const uni = Object.keys(UNI).sort((a, b) => b.length - a.length).join('|');
    const re = new RegExp('(?:\\$\\s*|\\b)(?:\\d[\\d.,]*|(?:' + uni + ')\\b)(?:\\s+(?:y\\s+)?(?:(?:' + uni +
                          '|mil|millones|millon|lucas|luca|palos|palo|k|media|medio)\\b|\\d[\\d.,]*))*', 'g');
    let mejor = null;
    for(const m of t.matchAll(re)){
      const v = valor(m[0]);
      if(v && (!mejor || v > mejor.v)) mejor = {v, texto: m[0]};
    }
    if(!mejor){   // "mil" o "una luca" sueltos
      const m = t.match(/\b(mil|luca|palo)\b/);
      if(m) mejor = {v: MULT[m[1]], texto: m[0]};
    }
    return mejor;
  }
  function cifra(s){
    s = s.replace(/^\$/, '');
    const p = s.lastIndexOf('.'), c = s.lastIndexOf(',');
    if(p >= 0 && c >= 0) return parseFloat(p > c ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.'));
    const sep = p >= 0 ? '.' : c >= 0 ? ',' : '';
    if(!sep) return parseFloat(s);
    const partes = s.split(sep);
    if(partes.length > 2 || partes[partes.length - 1].length === 3) return parseFloat(partes.join(''));
    return parseFloat(partes.join('.'));
  }
  function valor(txt){
    let total = 0, grupo = 0, hay = false, ultimo = 0;
    for(const w of txt.replace(/\$/g, ' ').split(/\s+/).filter(x => x && x !== 'y')){
      if(/^\d/.test(w)){ grupo += cifra(w.replace(/[.,]$/, '')); hay = true; }
      else if(w === 'medio' || w === 'media'){ if(!grupo && ultimo) total += ultimo / 2; else grupo += 0.5; }
      else if(UNI[w] !== undefined){ grupo += UNI[w]; hay = true; }
      else if(MULT[w]){ total += (grupo || 1) * MULT[w]; grupo = 0; hay = true; ultimo = MULT[w]; }
    }
    return hay ? Math.round((total + grupo) * 100) / 100 : 0;
  }

  function fecha(t){
    const d = new Date();
    if(/\b(anteayer|antes de ayer)\b/.test(t)) d.setDate(d.getDate() - 2);
    else if(/\bayer\b/.test(t)) d.setDate(d.getDate() - 1);
    else {
      const m = t.match(/\bel (domingo|lunes|martes|miercoles|jueves|viernes|sabado)\b/);
      if(m){ const atras = (d.getDay() - DIAS.indexOf(m[1]) + 7) % 7 || 7; d.setDate(d.getDate() - atras); }
    }
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // cuenta: "con mp", "por mercado pago", "en efectivo", "con la tarjeta", "de brubank"
  const COMUNES = new Set(['de', 'la', 'el', 'lo', 'que', 'debes', 'caja', 'seguridad', 'dolares', 'efectivo']);
  function cuenta(t, cuentas, preferida){
    const alias = c => {
      const n = norm(c.nombre), a = n.split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !COMUNES.has(w));
      if(n.includes('mercado pago')) a.push('mercado pago', 'mercadopago', 'mp');
      if(c.pasivo) a.push('tarjeta', 'credito');
      if(c.efectivo) a.push('efectivo', 'en mano', 'cash', 'plata fisica');
      return a;
    };
    let mejor = [], puntos = 0, textos = [];
    for(const c of cuentas){
      const hits = alias(c).filter(w => new RegExp('\\b' + w + '\\b').test(t));
      const p = hits.reduce((s, w) => s + (COMUNES.has(w) || ['efectivo', 'tarjeta', 'credito'].includes(w) ? 1 : 2), 0);
      if(p > puntos){ mejor = [c]; puntos = p; textos = hits; }
      else if(p && p === puntos){ mejor.push(c); textos = textos.concat(hits); }
    }
    if(!mejor.length) return {id: null, textos: []};
    const elegida = mejor.find(c => c.id === preferida) || mejor.find(c => /billetera/i.test(c.nombre)) || mejor[0];
    return {id: elegida.id, textos};
  }

  function categoria(desc, frase, tipo, cfg){
    if(tipo === 'ingreso') return 'Ingresos';
    const reglas = (cfg.reglas || []).slice().sort((a, b) => b[0].length - a[0].length);
    for(const texto of [patron(desc), patron(frase)]){
      for(const [p, cat] of reglas) if(p && texto.includes(p)) return cat;
      for(const fuente of [cfg.reglas_base || {}, EXTRA])
        for(const [cat, palabras] of Object.entries(fuente))
          for(const w of palabras){
            if(w.endsWith(' %')){ if(texto.startsWith(w.slice(0, -2) + ' ') || texto === w.slice(0, -2)) return cat; }
            else if(fuente === EXTRA ? new RegExp('\\b' + w).test(texto + ' ') : texto.includes(w)) return cat;
          }
    }
    return 'Otros';
  }

  function entender(frase, cfg, preferida){
    const t = norm(frase);
    const tipo = INGRESO.test(t) ? 'ingreso' : 'gasto';
    const moneda = /\b(dolar|dolares|usd|u\$s|verdes)\b/.test(t) ? 'USD' : 'ARS';
    const n = numero(t);
    const cu = cuenta(t, cfg.cuentas || [], preferida);
    // descripción = lo que queda
    let d = ' ' + t + ' ';
    if(n) d = d.replace(n.texto, ' ');
    d = d.replace(RELLENO, ' ');
    for(const w of cu.textos.sort((a, b) => b.length - a.length)) d = d.replace(new RegExp('\\b(?:(?:con|por|de|desde|en|a|del)\\s+)?(?:(?:la|el|mi)\\s+)?' + w + '\\b'), ' ');
    d = d.replace(/[$.,;:!?¡¿]/g, ' ').replace(/\s+/g, ' ').trim()
         .replace(/\b(en|de|del|para|por|a|al|con|y)(\s+(en|de|del|para|por|a|al|con|y))+\b/g, '$1')   // "de de" sueltos
         .replace(/^(((en|de|del|para|por|a|al|con|y|que)|(el|la|los|las|un|una|unos|unas|mi|mis))(\s+|$))+/, '')
         .replace(/(\s+(en|de|del|para|por|a|al|con|y|el|la|un|una))+$/, '').trim();
    // recuperar las palabras como se dijeron (con tildes): buscar la misma seguidilla de palabras en la frase original
    const orig = frase.normalize('NFC').split(/\s+/).map(w => w.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '')).filter(Boolean);
    const objetivo = d.split(' ');
    const tramo = [];
    for(const w of orig) if(tramo.length < objetivo.length && norm(w) === objetivo[tramo.length]) tramo.push(w);
    let desc = d && tramo.length === objetivo.length ? tramo.join(' ') : d;
    const cat = categoria(desc, t, tipo, cfg);
    if(!desc) desc = cat === 'Otros' ? (tipo === 'ingreso' ? 'Ingreso' : 'Gasto') : cat;
    desc = desc.charAt(0).toUpperCase() + desc.slice(1);
    return {tipo, monto: n ? n.v : 0, moneda, descripcion: desc, categoria: cat, cuenta_id: cu.id, fecha: fecha(t)};
  }
  return {entender, norm};
})();
if(typeof module !== 'undefined') module.exports = Entender;
