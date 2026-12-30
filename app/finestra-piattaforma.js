/* Playlist Check — la finestra «Approve project» della Piattaforma TGI Sport: la apre, le passa i dati dello zip e ne riceve l'esito. */
(function (radice, fabbrica) {
  const m = fabbrica(radice);
  if (typeof module === 'object' && module.exports) module.exports = m;
  else (radice.PC = radice.PC || {})[m.NOME] = m;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const OGNI = 500; // ms fra un controllo e l'altro che la persona non l'abbia chiusa

  // mondo: window. suEsito({ esito: 'approvata' | 'saltata', partita }); suChiusa(): la persona l'ha chiusa senza decidere.
  // Messaggi (gli stessi in src/approva/ della piattaforma): pronta → dati, esito → ricevuto; ognuno con la chiave, solo fra le due origini.
  function crea(mondo, { suEsito, suChiusa }) {
    let attuale = null; // { finestra, base, chiave, dati, guardia }

    function lascia() {
      mondo.clearInterval(attuale.guardia);
      attuale = null;
    }

    function chiudi() {
      if (!attuale) return;
      const { finestra } = attuale;
      lascia();
      finestra.close();
    }

    mondo.addEventListener('message', (e) => {
      if (!attuale || e.origin !== attuale.base || e.source !== attuale.finestra) return;
      const { finestra, base, chiave, dati } = attuale;
      const m = e.data;
      if (!m || typeof m !== 'object' || m.chiave !== chiave) return;
      if (m.tipo === 'tgi-approva-pronta') finestra.postMessage({ tipo: 'tgi-approva-dati', chiave, ...dati }, base);
      if (m.tipo !== 'tgi-approva-esito') return;
      const approvata = m.esito === 'approvata' && typeof m.partita === 'string' && m.partita !== '';
      if (!approvata && m.esito !== 'saltata') return;
      finestra.postMessage({ tipo: 'tgi-approva-ricevuto', chiave }, base);
      lascia(); // da qui si chiude da sola, o resta aperta finché c'è da leggere l'esito dell'email
      suEsito({ esito: m.esito, partita: approvata ? m.partita : '' });
    });

    return {
      // sempre '_blank': con un nome fisso cambierebbe solo la parte dopo # e la pagina non si ricaricherebbe
      apri(base, chiave, dati) {
        chiudi();
        const finestra = mondo.open(`${base}/approve-project#tgi=${chiave}`, '_blank', 'popup,width=560,height=760');
        if (!finestra || finestra.closed) return false;
        const guardia = mondo.setInterval(() => { if (finestra.closed) { lascia(); suChiusa(); } }, OGNI);
        attuale = { finestra, base, chiave, dati, guardia };
        return true;
      },
      davanti() { if (attuale) attuale.finestra.focus(); },
      chiudi,
      aperta: () => attuale !== null,
    };
  }

  return { NOME: 'finestraPiattaforma', crea };
});
