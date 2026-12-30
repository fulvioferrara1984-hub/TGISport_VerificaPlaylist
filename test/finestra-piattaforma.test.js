// Finestra della piattaforma (app/finestra-piattaforma.js): apertura e messaggi, con un browser finto.
const test = require('node:test');
const assert = require('node:assert/strict');
const { crea } = require('../app/finestra-piattaforma.js');

const BASE = 'https://piattaforma.example', CHIAVE = '0f8fad5b-d9cb-469f-a165-70867728950e';
const DATI = { sistema: 'Hub', evento: 'TORINO-UDINESE', data: '2026-10-12', errori: 3, nomi: 2, file: 'a.zip' };

function finestraFinta() {
  const f = { closed: false, mandati: [], davanti: 0, postMessage: (m, origine) => f.mandati.push([m, origine]), focus: () => { f.davanti++; }, close: () => { f.closed = true; } };
  return f;
}

// un browser finto: open dà le finestre preparate, il tempo va avanti con passano(ms)
function prepara(...finestre) {
  const ascolti = [], giri = new Map(), aperture = [];
  let id = 0;
  const mondo = {
    open: (...a) => { aperture.push(a); return finestre.shift() ?? null; },
    addEventListener: (tipo, f) => { assert.equal(tipo, 'message'); ascolti.push(f); },
    setInterval: (f, ms) => { giri.set(++id, { f, ms }); return id; },
    clearInterval: (n) => { giri.delete(n); },
  };
  const esiti = [], chiuse = [];
  const p = crea(mondo, { suEsito: (e) => esiti.push(e), suChiusa: () => chiuse.push(1) });
  const arriva = (data, source, origin = BASE) => ascolti.forEach((f) => f({ data, source, origin }));
  const passano = (ms) => [...giri.values()].filter((g) => g.ms <= ms).forEach((g) => g.f());
  return { p, aperture, esiti, chiuse, giri, arriva, passano };
}
const pronta = { tipo: 'tgi-approva-pronta', chiave: CHIAVE };
const approvata = { tipo: 'tgi-approva-esito', chiave: CHIAVE, esito: 'approvata', partita: 'Torino – Udinese' };

test('apre una finestra nuova con la sola chiave nell\'indirizzo', () => {
  const f = finestraFinta(), { p, aperture } = prepara(f);
  assert.equal(p.aperta(), false);
  assert.equal(p.apri(BASE, CHIAVE, DATI), true);
  assert.deepEqual(aperture, [[`${BASE}/approve-project#tgi=${CHIAVE}`, '_blank', 'popup,width=560,height=760']]);
  assert.equal(p.aperta(), true);
  assert.deepEqual(f.mandati, []); // si aspetta che sia lei a dire «pronta»
  p.davanti();
  assert.equal(f.davanti, 1);
});

test('finestra bloccata dal browser: false', () => {
  const { p, giri } = prepara();
  assert.equal(p.apri(BASE, CHIAVE, DATI), false);
  assert.equal(p.aperta(), false);
  assert.equal(giri.size, 0);
  const gia = prepara({ ...finestraFinta(), closed: true }).p;
  assert.equal(gia.apri(BASE, CHIAVE, DATI), false);
  assert.equal(gia.aperta(), false);
});

test('«pronta»: manda i dati, solo a quell\'origine, e di nuovo se la pagina si ricarica', () => {
  const f = finestraFinta(), { p, arriva } = prepara(f);
  p.apri(BASE, CHIAVE, DATI);
  arriva(pronta, f);
  arriva(pronta, f);
  const atteso = [{ tipo: 'tgi-approva-dati', chiave: CHIAVE, ...DATI }, BASE];
  assert.deepEqual(f.mandati, [atteso, atteso]);
});

test('esito: risponde «ricevuto», avvisa una volta sola e lascia aperta la finestra', () => {
  const f = finestraFinta(), { p, esiti, chiuse, giri, arriva } = prepara(f);
  p.apri(BASE, CHIAVE, DATI);
  arriva(approvata, f);
  arriva(approvata, f);
  assert.deepEqual(f.mandati, [[{ tipo: 'tgi-approva-ricevuto', chiave: CHIAVE }, BASE]]);
  assert.deepEqual(esiti, [{ esito: 'approvata', partita: 'Torino – Udinese' }]);
  assert.equal(p.aperta(), false);
  assert.equal(f.closed, false); // può essere ancora ferma sull'esito dell'email
  assert.equal(giri.size, 0);
  assert.deepEqual(chiuse, []);
});

test('esito «saltata»', () => {
  const f = finestraFinta(), { p, esiti, arriva } = prepara(f);
  p.apri(BASE, CHIAVE, DATI);
  arriva({ tipo: 'tgi-approva-esito', chiave: CHIAVE, esito: 'saltata' }, f);
  assert.deepEqual(esiti, [{ esito: 'saltata', partita: '' }]);
});

test('messaggi da non ascoltare: esito senza partita, altra origine, altra finestra, altra chiave, altro', () => {
  const f = finestraFinta(), { p, esiti, arriva } = prepara(f);
  arriva(approvata, f); // nessuna finestra aperta
  p.apri(BASE, CHIAVE, DATI);
  arriva({ ...approvata, partita: undefined }, f);
  arriva({ ...approvata, partita: '' }, f);
  arriva({ ...approvata, partita: 7 }, f);
  arriva({ ...approvata, esito: 'altro' }, f);
  arriva(approvata, f, 'https://altro.example');
  arriva(approvata, finestraFinta());
  arriva(approvata, null);
  arriva({ ...approvata, chiave: 'altra' }, f);
  arriva({ ...pronta, chiave: undefined }, f);
  [null, 'testo', 5].forEach((m) => arriva(m, f));
  assert.deepEqual(esiti, []);
  assert.deepEqual(f.mandati, []);
  assert.equal(p.aperta(), true);
});

test('aprirne un\'altra chiude quella di prima, che non conta più', () => {
  const a = finestraFinta(), b = finestraFinta(), { p, esiti, chiuse, giri, arriva } = prepara(a, b);
  p.apri(BASE, 'chiave-a', DATI);
  p.apri(BASE, 'chiave-b', { ...DATI, evento: 'INTER-MILAN' });
  assert.equal(a.closed, true);
  assert.equal(b.closed, false);
  arriva({ ...approvata, chiave: 'chiave-a' }, a);
  arriva({ ...approvata, chiave: 'chiave-b' }, a);
  arriva({ ...approvata, chiave: 'chiave-a' }, b);
  assert.deepEqual(esiti, []);
  arriva({ ...pronta, chiave: 'chiave-b' }, b);
  assert.equal(b.mandati[0][0].evento, 'INTER-MILAN');
  assert.equal(giri.size, 1);
  assert.deepEqual(chiuse, []);
});

test('la persona la chiude senza decidere: lo si sa entro mezzo secondo', () => {
  const f = finestraFinta(), { p, chiuse, giri, passano } = prepara(f);
  p.apri(BASE, CHIAVE, DATI);
  passano(500);
  assert.deepEqual(chiuse, []);
  f.closed = true;
  passano(500);
  assert.deepEqual(chiuse, [1]);
  assert.equal(p.aperta(), false);
  assert.equal(giri.size, 0);
});

test('chiudi: la chiude il tool, senza avvisare nessuno; senza finestra non fa niente', () => {
  const f = finestraFinta(), { p, chiuse, giri, passano } = prepara(f);
  p.chiudi();
  p.davanti();
  p.apri(BASE, CHIAVE, DATI);
  p.chiudi();
  assert.equal(f.closed, true);
  assert.equal(p.aperta(), false);
  passano(500);
  assert.deepEqual(chiuse, []);
  assert.equal(giri.size, 0);
});
