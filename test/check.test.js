// check.js vero, con i moduli delle regole veri e una pagina finta: la riga in Statistics quando si passa da una coppia all'altra.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const APP = path.join(__dirname, '..', 'app');
const attesa = (ms = 5) => new Promise((ok) => setTimeout(ok, ms));

// solo quello che check.js usa di un elemento; textContent mette insieme i figli, come nel browser
function nodo() {
  let testo = '', figli = [];
  const n = {
    hidden: false, disabled: false, value: '', className: '', dataset: {}, ascolti: {}, tBodies: [{ replaceChildren() {} }],
    classList: { add() {}, remove() {}, toggle() {} },
    get textContent() { return testo + figli.map((f) => f.textContent).join(''); },
    set textContent(t) { testo = String(t); figli = []; },
    get figli() { return figli; },
    setAttribute() {}, focus() {}, querySelectorAll: () => [], querySelector: () => nodo(),
    appendChild(f) { figli.push(f); }, replaceChildren(...f) { testo = ''; figli = f; },
    addEventListener(tipo, f) { n.ascolti[tipo] = f; },
  };
  return n;
}
const pulsanti = (n) => n.figli.flatMap((f) => (f.figli ? [...(f.ascolti.click ? [f] : []), ...pulsanti(f)] : []));

function banco() {
  const elementi = {}, ascolti = {}, chiamate = [];
  const document = {
    getElementById: (id) => (elementi[id] ??= nodo()), createElement: nodo, createTextNode: (t) => ({ textContent: t }), querySelectorAll: () => [],
    addEventListener: (tipo, f) => (ascolti[tipo] ??= []).push(f), dispatchEvent: (e) => (ascolti[e.type] || []).forEach((f) => f(e)),
  };
  const mondo = { document, crypto, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, location: { protocol: 'https:', hostname: 'tool.example', search: '', hash: '' }, history: {},
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }, addEventListener() {}, open: () => null };
  mondo.window = mondo.self = vm.createContext(mondo);
  const esegui = (nome) => vm.runInContext(fs.readFileSync(path.join(APP, nome + '.js'), 'utf8'), mondo);
  ['nomi', 'report', 'revisione', 'passaggio', 'approvazione', 'finestra-piattaforma'].forEach(esegui);
  const { PC } = mondo, niente = () => {};
  Object.assign(PC, {
    app: { regole: { servizio: {} } }, alias: { aggiorna: async () => {}, proposte: () => [] },
    revisioneUi: { chiudi: niente, scheda: nodo, segnaScheda: niente }, letturaAutomaticaUi: { ferma: niente, avvia: niente },
    letturaVault: { leggiExcelVault: (b) => b, leggiZipVault: async (b) => b }, confrontoVault: { verificaVault: (d) => d.risultato },
    // ogni salvataggio resta in sospeso finché la prova non dice com'è andato
    servizio: { chiama: (_, azione, dati) => new Promise((ok) => chiamate.push({ azione, dati, finisce: async (r = { ok: true }) => { ok(r); await attesa(); } })) },
  });
  esegui('check');
  document.dispatchEvent({ type: 'DOMContentLoaded' });

  const errore = (id) => ({ tipo: 'Error', feed: 'EU', segmento: '1H', id, colonna: 'F', zona: 'Z', atteso: 'A', trovato: 'B', cella: 'c' + id });
  async function coppia(partita) {
    const risultato = { celle: 100, esiti: [errore(1), errore(2), errore(3)], riepilogo: { partita, evento: partita, dataEvento: '2026-10-12', partiteDiverse: false, sistema: 'Vault' },
      animazioni: [{ feed: 'EU', segmento: '1H', slot: 1, id: 1, gruppo: 'First row', colonna: 'F', atteso: 'ALFA', nota: '', zone: [{ zona: 'Z', file: 'ALFA.mp4' }] }] };
    const file = (estensione) => ({ name: partita + estensione, arrayBuffer: async () => ({ sistema: 'Vault', risultato, leggiMedia: niente }) });
    await PC.check.carica([file('.xlsx'), file('.zip')], 'excel');
    await attesa(50);
  }
  const tuttoCorretto = () => { const u = PC.check.ultimo; u.schermate.flatMap((s) => s.gruppi).forEach((g) => u.risposteVisive.set(g.chiave, { esito: 'correct', nota: '' })); };
  return { chiamate, coppia, tuttoCorretto, el: document.getElementById, clic: (id) => elementi[id].ascolti.click(), righe: () => chiamate.map((c) => [c.dati.partita, c.dati.errori]) };
}
const RETE = { ok: false, errore: 'unreachable' };

test('approvazione non salvata mentre sullo schermo c\'è già un\'altra coppia: lo si legge, col nome della partita, e Retry la salva', async () => {
  const b = banco();
  await b.coppia('A-B');
  await b.chiamate[0].finisce();
  b.tuttoCorretto();
  b.clic('btn-salta');
  await b.coppia('C-D');
  await b.chiamate[1].finisce(RETE);
  await b.chiamate[2].finisce();
  assert.deepEqual(b.righe(), [['A-B', 3], ['A-B', 0], ['C-D', 3]]);
  const avviso = b.el('check-non-salvati');
  assert.equal(avviso.hidden, false);
  assert.equal(avviso.textContent, 'Couldn\'t save statistics for A-B: the service could not be reached.Retry');
  assert.equal(b.el('check-storico').hidden, true, 'la coppia sullo schermo è salvata');

  pulsanti(avviso)[0].ascolti.click();
  await attesa();
  await b.chiamate[3].finisce();
  assert.deepEqual(b.righe()[3], ['A-B', 0]);
  assert.equal(avviso.hidden, true);
});

test('avviso già sullo schermo quando arriva un\'altra coppia: passa in cima con il nome, non sotto il banner di quella nuova', async () => {
  const b = banco();
  await b.coppia('A-B');
  await b.chiamate[0].finisce(RETE);
  assert.equal(b.el('check-storico').textContent, 'Couldn\'t save statistics: the service could not be reached.Retry');
  assert.equal(b.el('check-non-salvati').hidden, true);
  await b.coppia('C-D');
  assert.equal(b.el('check-storico').hidden, true);
  assert.match(b.el('check-non-salvati').textContent, /^Couldn't save statistics for A-B: /);
});

test('due coppie non salvate: una riga per ognuna; Retry dalla pagina di un controllo salva quello, non un altro', async () => {
  const b = banco();
  await b.coppia('A-B');
  await b.chiamate[0].finisce(RETE);
  await b.coppia('C-D');
  await b.chiamate[1].finisce(RETE);
  await b.coppia('E-F');
  await b.chiamate[2].finisce();
  const avviso = b.el('check-non-salvati');
  assert.equal(avviso.figli.length, 2);
  pulsanti(avviso)[1].ascolti.click();
  await attesa();
  await b.chiamate[3].finisce();
  assert.deepEqual(b.righe()[3], ['C-D', 3]);
  assert.deepEqual(avviso.figli.map((f) => /for (.+?):/.exec(f.textContent)[1]), ['A-B']);
});
