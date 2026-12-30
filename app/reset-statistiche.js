/* Playlist Check — reset di Statistics: i controlli di Hub, di Vault o tutti passano nell'archivio del foglio Google (azione azzeraControlli dello script). */
(function (radice, fabbrica) {
  const m = fabbrica(radice);
  if (typeof module === 'object' && module.exports) module.exports = m;
  else (radice.PC = radice.PC || {})[m.NOME] = m;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const SISTEMI = ['Hub', 'Vault', 'Both'];
  const quanti = (n) => `${n.toLocaleString('en-GB')} check${n === 1 ? '' : 's'}`;

  // come in Statistics: i controlli di prima del Vault, senza sistema, sono dell'Hub
  function conta(righe) {
    const Vault = righe.filter((r) => r.sistema === 'Vault').length;
    return { Hub: righe.length - Vault, Vault, Both: righe.length };
  }

  function domanda(sistema, n) {
    const tutti = sistema === 'Both';
    const cosa = tutti ? `all ${quanti(n)}, Hub and Vault` : quanti(n).replace(' ', ` ${sistema} `);
    return `Reset ${cosa}? Everyone will see the ${tutti ? '' : sistema + ' '}statistics start again from zero.`;
  }

  const MOTIVI = {
    'wrong admin password': 'Wrong admin password.', 'too many attempts': 'Too many wrong admin passwords: try again in 15 minutes.',
    'unknown action': 'The Google script needs updating to reset the statistics.',
    // la risposta può perdersi a reset già fatto
    unreachable: 'No answer from the service: reload Statistics to see if the reset went through before trying again.',
  };

  // chiama(azione, dati) → risposta dello script; ricarica: rilegge le statistiche
  function interfaccia({ document, chiama, ricarica }) {
    const $ = (id) => document.getElementById(id);
    const voce = (s) => $('reset-' + s.toLowerCase());
    let conti = conta([]);
    let inCorso = false;

    const scelto = () => SISTEMI.find((s) => voce(s).checked);

    function messaggio(testo, classe = '') {
      $('reset-messaggio').hidden = !testo;
      $('reset-messaggio').className = 'nota ' + classe;
      $('reset-messaggio').textContent = testo;
    }

    function chiediConferma(si) {
      $('reset-conferma').hidden = !si;
      $('reset-apri').hidden = si;
      if (si) $('reset-domanda').textContent = domanda(scelto(), conti[scelto()]);
    }

    function daCapo() {
      SISTEMI.forEach((s) => { voce(s).checked = false; });
      $('reset-password').value = '';
      chiediConferma(false);
    }

    function mostra(righe) {
      conti = conta(righe);
      SISTEMI.forEach((s) => {
        voce(s).disabled = !conti[s];
        if (!conti[s]) voce(s).checked = false;
        $(`reset-${s.toLowerCase()}-testo`).textContent = `${s} – ${quanti(conti[s])}`;
      });
      if (!inCorso) chiediConferma(false); // i numeri della domanda potrebbero essere cambiati
      $('stat-reset').hidden = false;
    }

    function apri() {
      if (!scelto()) { messaggio('Choose what to reset first.', 'male'); return; }
      if (!$('reset-password').value) { messaggio('Enter the admin password first.', 'male'); $('reset-password').focus(); return; }
      messaggio('');
      chiediConferma(true);
    }

    async function azzera() {
      if (inCorso) return;
      inCorso = true;
      $('reset-si').disabled = true;
      messaggio('Resetting…');
      const r = await chiama('azzeraControlli', { password: $('reset-password').value, sistema: scelto() });
      inCorso = false;
      $('reset-si').disabled = false;
      if (!r.ok) { chiediConferma(false); messaggio(MOTIVI[r.errore] || "Couldn't reset the statistics.", 'male'); return; }
      daCapo();
      messaggio(`${quanti(r.archiviati)} moved to the archive.`, 'bene');
      ricarica();
    }

    // cambiata la scelta o la password, la domanda di prima non vale più
    SISTEMI.forEach((s) => voce(s).addEventListener('change', () => { messaggio(''); chiediConferma(false); }));
    $('reset-password').addEventListener('input', () => { messaggio(''); chiediConferma(false); });
    $('reset-apri').addEventListener('click', apri);
    $('reset-si').addEventListener('click', azzera);
    $('reset-no').addEventListener('click', () => chiediConferma(false));
    document.addEventListener('pc:vista', () => { if (!inCorso) { daCapo(); messaggio(''); } });
    $('stat-reset').hidden = true;
    return { mostra };
  }

  return { NOME: 'resetStatistiche', conta, domanda, interfaccia };
});
