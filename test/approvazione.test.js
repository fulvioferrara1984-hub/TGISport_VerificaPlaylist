// Approvazione del progetto (app/approvazione.js): quando si può, che cosa dice il riquadro, quando cade, che cosa va alla piattaforma.
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../app/approvazione.js');
const { schermate } = require('../app/revisione.js');
const { coppieDaConfermare, esito } = require('../app/report.js');

const voce = (slot, atteso) => ({ feed: 'EU', segmento: '1st Half', slot, id: slot, gruppo: 'First row', colonna: 'F · EUROPE – First row', atteso, nota: '', zone: [{ zona: 'GL_SX_1', file: atteso + '.mp4' }] });
const E = (tipo, id, atteso = 'ALFA', trovato = 'GAMMA') => ({ tipo, feed: 'EU', segmento: '1st Half', id, colonna: 'F · EUROPE – First row', zona: 'GL_SX_1', atteso, trovato });
const REFUSO = E('Possible typo', 3, 'belta', 'MELTA_GL2'), ALIAS = E('Possible alias', 5, 'ZORRO', 'ZTV_GC1');

// un controllo come lo tiene check.js; visivo: 'correct' o 'wrong' per ogni animazione, niente per quelle ancora da vedere
function controllo({ esiti = [], visivo = ['correct', 'correct'], animazioni = [voce(1, 'ALFA'), voce(2, 'BETA')], riepilogo = {} } = {}) {
  const lista = schermate(animazioni);
  const gruppi = lista.flatMap((s) => s.gruppi);
  const risultato = { celle: 100, esiti, riepilogo: { partita: 'MATCH', evento: 'TORINO-UDINESE', dataEvento: '2026-10-12', partiteDiverse: false, ...riepilogo } };
  return {
    idControllo: 'c1', nomiFile: { excel: 'p.xlsx', air: 'a.zip' }, risposte: new Map(), coppie: coppieDaConfermare(esiti), schermate: lista,
    risposteVisive: new Map(visivo.map((x, i) => [gruppi[i].chiave, { esito: x, nota: '' }])), risultatoOriginale: risultato, risultato,
  };
}
const approvato = (come = { tipo: 'piattaforma', partita: 'Torino – Udinese' }, altro) => { const u = controllo(altro); A.approva(u, come); return u; };
const sbaglia = (u) => u.risposteVisive.set(u.schermate[0].gruppi[0].chiave, { esito: 'wrong', nota: '' });
const VUOTA = { attivi: true, testo: '', avviso: '', esito: '', tipoEsito: '' };
const ATTESA = 'Available when every animation in the visual check is marked Correct.';
const DIVERSE = 'Excel and package seem to be different matches: approve only if this is the right pair.';

test('riquadro: visual check non finito, o con un Wrong → spento', () => {
  for (const visivo of [[], ['correct'], ['correct', 'wrong']]) {
    assert.deepEqual(A.vista(controllo({ visivo }), 'chiusa'), { ...VUOTA, attivi: false, testo: ATTESA });
  }
});

test('riquadro: nessuna animazione da vedere → spento', () => {
  assert.deepEqual(A.vista(controllo({ animazioni: [], visivo: [] }), 'chiusa'), { ...VUOTA, attivi: false, testo: 'Nothing to review in this package: it cannot be approved here.' });
});

test('riquadro: visual check completo → acceso; errori e nomi rimasti solo se ci sono', () => {
  assert.deepEqual(A.vista(controllo(), 'chiusa'), VUOTA);
  const testo = (esiti) => A.vista(controllo({ esiti }), 'chiusa').testo;
  assert.equal(testo([E('Error', 1), E('Error', 2), E('Error', 3), REFUSO, ALIAS]), '3 errors and 2 names to confirm are still in Results: they do not stop the approval.');
  assert.equal(testo([E('Error', 1)]), '1 error is still in Results: it does not stop the approval.');
  assert.equal(testo([REFUSO, { ...REFUSO, id: 58 }]), '1 name to confirm is still in Results: it does not stop the approval.'); // stessa coppia: una domanda sola
  assert.equal(testo([E('Warning', 1), E('Recovery', 2)]), '');
});

test('riquadro: finestra aperta, bloccata, copia in locale', () => {
  const u = controllo();
  assert.deepEqual(A.vista(u, 'aperta'), { ...VUOTA, esito: 'Choose the match in the TGI Platform window.' });
  assert.deepEqual(A.vista(u, 'bloccata'), { ...VUOTA, esito: 'The browser blocked the TGI Platform window: allow pop-ups for this site and try again.', tipoEsito: 'male' });
  assert.deepEqual(A.vista(u, 'locale'), { ...VUOTA, esito: 'Open Playlist Check from TGI Platform to approve a project.', tipoEsito: 'male' });
});

test('riquadro: approvato → resta acceso, la riga sugli errori sparisce', () => {
  const esiti = [E('Error', 1)];
  assert.deepEqual(A.vista(approvato(undefined, { esiti }), 'chiusa'), { ...VUOTA, esito: 'Approved: Torino – Udinese. The step is marked Done on TGI Platform.', tipoEsito: 'bene' });
  assert.deepEqual(A.vista(approvato({ tipo: 'skip' }, { esiti }), 'chiusa'), { ...VUOTA, esito: 'Approved without TGI Platform.', tipoEsito: 'bene' });
  // chi rifà l'approvazione vede di nuovo la riga della finestra
  assert.equal(A.vista(approvato(), 'aperta').esito, 'Choose the match in the TGI Platform window.');
});

test('riquadro: partite che sembrano diverse → avviso, solo prima dell\'approvazione e a visual check completo', () => {
  const riepilogo = { partiteDiverse: true };
  assert.equal(A.vista(controllo({ riepilogo }), 'chiusa').avviso, DIVERSE);
  assert.equal(A.vista(controllo({ riepilogo }), 'chiusa').attivi, true);
  assert.equal(A.vista(controllo({ riepilogo, visivo: [] }), 'chiusa').avviso, '');
  assert.equal(A.vista(approvato(undefined, { riepilogo }), 'chiusa').avviso, '');
});

test('un Wrong dopo l\'approvazione la fa cadere, una volta sola; il riquadro lo dice finché non si approva di nuovo', () => {
  const PRIMA = 'This check changed after the approval.', POI = PRIMA + ' If the project is not right, set the step back to To do on TGI Platform.';
  const u = approvato();
  assert.equal(A.controlla(u), false);
  sbaglia(u);
  assert.equal(A.controlla(u), true);
  assert.equal(A.controlla(u), false);
  assert.equal(u.approvazione, null);
  assert.deepEqual(A.vista(u, 'chiusa'), { attivi: false, testo: ATTESA, avviso: '', esito: POI, tipoEsito: 'male' });
  u.risposteVisive.set(u.schermate[0].gruppi[0].chiave, { esito: 'correct', nota: '' });
  assert.deepEqual(A.vista(u, 'chiusa'), { ...VUOTA, esito: POI, tipoEsito: 'male' });
  A.approva(u, { tipo: 'skip' });
  assert.equal(A.vista(u, 'chiusa').esito, 'Approved without TGI Platform.');
  // il passo segnato prima resta segnato: la seconda frase torna anche se l'ultima approvazione era con Skip
  sbaglia(u); A.controlla(u);
  assert.equal(A.vista(u, 'chiusa').esito, POI);
  const s = approvato({ tipo: 'skip' });
  sbaglia(s); A.controlla(s);
  assert.equal(A.vista(s, 'chiusa').esito, PRIMA);
});

test('rispondere a un nome da confermare non tocca l\'approvazione', () => {
  const u = approvato(undefined, { esiti: [REFUSO] });
  u.risposte.set(u.coppie[0].chiave, 'reject');
  assert.equal(A.controlla(u), false);
  assert.equal(u.approvazione.partita, 'Torino – Udinese');
});

test('senza approvazione non c\'è niente che cada', () => {
  assert.equal(A.controlla(controllo({ visivo: ['wrong'] })), false);
  assert.equal(A.vista(controllo({ visivo: ['wrong'] }), 'chiusa').esito, '');
});

test('banner: verde quando è approvato, altrimenti quello di sempre', () => {
  const esiti = [E('Error', 1), E('Error', 2), E('Error', 3)];
  assert.deepEqual(A.banner(controllo({ esiti })), esito(esiti));
  assert.deepEqual(A.banner(approvato(undefined, { esiti })), { colore: 'verde', testo: 'Approved · 3 errors left in Results' });
  assert.deepEqual(A.banner(approvato(undefined, { esiti: [E('Error', 1), REFUSO] })), { colore: 'verde', testo: 'Approved · 1 error and 1 name to confirm left in Results' });
  assert.deepEqual(A.banner(approvato()), { colore: 'verde', testo: 'Approved' });
});

test('Statistics: la coppia giusta, o una coppia approvata, anche se poi l\'approvazione cade', () => {
  assert.equal(A.vaInStorico(controllo()), true);
  const u = controllo({ riepilogo: { partiteDiverse: true } });
  assert.equal(A.vaInStorico(u), false);
  A.approva(u, { tipo: 'skip' });
  assert.equal(A.vaInStorico(u), true);
  sbaglia(u); A.controlla(u);
  assert.equal(A.vaInStorico(u), true); // c'è già una riga a 0 errori: devono tornarci i numeri veri
});

test('alla piattaforma vanno nome e data dello zip, non la partita dell\'Excel', () => {
  const esiti = [E('Error', 1), REFUSO];
  assert.deepEqual(A.daMandare(controllo({ esiti })), { sistema: 'Hub', evento: 'TORINO-UDINESE', data: '2026-10-12', errori: 1, nomi: 1, file: 'a.zip' });
  assert.deepEqual(A.daMandare(controllo({ riepilogo: { sistema: 'Vault', evento: 'Real_Betis_v_FC_Porto' } })),
    { sistema: 'Vault', evento: 'Real_Betis_v_FC_Porto', data: '2026-10-12', errori: 0, nomi: 0, file: 'a.zip' });
  const senza = A.daMandare(controllo({ riepilogo: { evento: undefined, dataEvento: undefined } }));
  assert.equal(senza.evento, '');
  assert.equal(senza.data, '');
});

test('indirizzo della piattaforma: quella vera, quella di prova in locale con passaggio=1, nessuna con la chiave a mano', () => {
  const dove = (protocol, hostname, search = '') => ({ protocol, hostname, search });
  assert.equal(A.indirizzo(dove('https:', 'tool.example'), false), 'https://tgi-availability.web.app');
  assert.equal(A.indirizzo(dove('https:', 'tool.example', '?passaggio=1'), false), 'https://tgi-availability.web.app');
  assert.equal(A.indirizzo(dove('http:', '127.0.0.1', '?passaggio=1'), false), 'http://localhost:5173');
  assert.equal(A.indirizzo(dove('http:', 'localhost'), true), null);
  assert.equal(A.indirizzo(dove('file:', ''), true), null);
});

test('fila: un salvataggio alla volta, nell\'ordine, anche se uno non riesce', async () => {
  const metti = A.fila(), passi = [];
  let finisci;
  const prima = metti(() => new Promise((_, no) => { passi.push('prima parte'); finisci = () => { passi.push('prima finisce'); no(new Error('rete')); }; }));
  const seconda = metti(async () => { passi.push('seconda'); return 2; });
  await new Promise((ok) => setImmediate(ok));
  assert.deepEqual(passi, ['prima parte']);
  finisci();
  await assert.rejects(prima, /rete/);
  assert.equal(await seconda, 2);
  assert.deepEqual(passi, ['prima parte', 'prima finisce', 'seconda']);
});
