// Reset di Statistics (app/reset-statistiche.js): quanti controlli, la domanda, la password e l'esito.
const test = require('node:test');
const assert = require('node:assert/strict');
const { conta, domanda, interfaccia } = require('../app/reset-statistiche.js');
const { nodo } = require('./pagina-finta.js');

const RIGHE = [{ sistema: 'Hub' }, { sistema: '' }, { sistema: 'Vault' }, {}];

test('conta: i controlli di prima del Vault sono dell\'Hub', () => {
  assert.deepEqual(conta(RIGHE), { Hub: 3, Vault: 1, Both: 4 });
  assert.deepEqual(conta([]), { Hub: 0, Vault: 0, Both: 0 });
});

test('domanda: che cosa si azzera e per chi', () => {
  assert.equal(domanda('Hub', 1234), 'Reset 1,234 Hub checks? Everyone will see the Hub statistics start again from zero.');
  assert.equal(domanda('Vault', 1), 'Reset 1 Vault check? Everyone will see the Vault statistics start again from zero.');
  assert.equal(domanda('Both', 4), 'Reset all 4 checks, Hub and Vault? Everyone will see the statistics start again from zero.');
});

function banco(risposta = { ok: true, archiviati: 3 }) {
  const elementi = {}, chiamate = [], ascolti = {};
  let ricaricate = 0, rispondi;
  const document = { getElementById: (id) => (elementi[id] ??= nodo()), addEventListener: (tipo, f) => { ascolti[tipo] = f; } };
  const pannello = interfaccia({ document, chiama: (...a) => { chiamate.push(a); return new Promise((ok) => { rispondi = () => ok(risposta); }); }, ricarica: () => { ricaricate++; } });
  const el = document.getElementById;
  const scegli = (nome) => { ['hub', 'vault', 'both'].forEach((n) => { el('reset-' + n).checked = n === nome; }); el('reset-' + nome).ascolti.change(); };
  const scrivi = (password) => { el('reset-password').value = password; el('reset-password').ascolti.input(); };
  return { pannello, el, chiamate, scegli, scrivi, clic: (id) => el(id).ascolti.click(), vista: (nome) => ascolti['pc:vista']({ detail: nome }),
    finisce: async () => { rispondi(); await new Promise((ok) => setTimeout(ok, 5)); }, ricaricate: () => ricaricate };
}

test('il riquadro arriva con le statistiche; un sistema senza controlli non si sceglie', () => {
  const b = banco();
  assert.equal(b.el('stat-reset').hidden, true);
  b.pannello.mostra([{ sistema: 'Hub' }]);
  assert.equal(b.el('stat-reset').hidden, false);
  assert.deepEqual(['hub', 'vault', 'both'].map((n) => [b.el(`reset-${n}-testo`).textContent, b.el('reset-' + n).disabled]),
    [['Hub – 1 check', false], ['Vault – 0 checks', true], ['Both – 1 check', false]]);
});

test('senza scelta o senza password non si va avanti; poi la domanda, e niente parte prima di Yes, reset', () => {
  const b = banco();
  b.pannello.mostra(RIGHE);
  b.clic('reset-apri');
  assert.equal(b.el('reset-messaggio').textContent, 'Choose what to reset first.');
  b.scegli('hub');
  b.clic('reset-apri');
  assert.equal(b.el('reset-messaggio').textContent, 'Enter the admin password first.');
  assert.equal(b.el('reset-conferma').hidden, true);
  b.scrivi('segreta');
  b.clic('reset-apri');
  assert.deepEqual([b.el('reset-conferma').hidden, b.el('reset-apri').hidden, b.el('reset-messaggio').hidden], [false, true, true]);
  assert.equal(b.el('reset-domanda').textContent, domanda('Hub', 3));
  assert.equal(b.chiamate.length, 0);
  // se si cambia idea la domanda di prima non vale più
  b.scegli('vault');
  assert.deepEqual([b.el('reset-conferma').hidden, b.el('reset-apri').hidden], [true, false]);
  b.clic('reset-apri');
  b.clic('reset-no');
  assert.deepEqual([b.el('reset-conferma').hidden, b.chiamate.length], [true, 0]);
});

test('Yes, reset: chiede allo script quello scelto, una volta sola, poi ricarica e dimentica la password', async () => {
  const b = banco();
  b.pannello.mostra(RIGHE);
  b.scegli('hub');
  b.scrivi('segreta');
  b.clic('reset-apri');
  b.clic('reset-si');
  b.clic('reset-si');
  assert.deepEqual(b.chiamate.map((a) => a.slice(0, 2)), [['azzeraControlli', { password: 'segreta', sistema: 'Hub' }]]);
  await b.finisce();
  assert.deepEqual([b.ricaricate(), b.el('reset-password').value, b.el('reset-conferma').hidden, b.el('reset-hub').checked], [1, '', true, false]);
  assert.equal(b.el('reset-messaggio').textContent, '3 checks moved to the archive.');
});

test('errori: detti chiari, senza ricaricare; la scelta resta', async () => {
  const casi = { 'wrong admin password': 'Wrong admin password.', 'too many attempts': 'Too many wrong admin passwords: try again in 15 minutes.', 'unknown action': 'The Google script needs updating to reset the statistics.',
    unreachable: 'No answer from the service: reload Statistics to see if the reset went through before trying again.', altro: "Couldn't reset the statistics." };
  for (const [errore, testo] of Object.entries(casi)) {
    const b = banco({ ok: false, errore });
    b.pannello.mostra(RIGHE);
    b.scegli('both');
    b.scrivi('x');
    b.clic('reset-apri');
    b.clic('reset-si');
    await b.finisce();
    assert.deepEqual([b.el('reset-messaggio').textContent, b.ricaricate(), b.el('reset-both').checked, b.el('reset-si').disabled], [testo, 0, true, false]);
  }
});

test('cambiando pagina la password e la domanda non restano lì', () => {
  const b = banco();
  b.pannello.mostra(RIGHE);
  b.scegli('hub');
  b.scrivi('segreta');
  b.clic('reset-apri');
  b.vista('check');
  assert.deepEqual([b.el('reset-password').value, b.el('reset-conferma').hidden, b.el('reset-hub').checked], ['', true, false]);
});
