/* Playlist Check — approvazione del progetto: quando si può, che cosa dice il riquadro, quando cade, che cosa va alla piattaforma e nello storico. */
(function (radice, fabbrica) {
  const m = fabbrica(radice);
  if (typeof module === 'object' && module.exports) module.exports = m;
  else (radice.PC = radice.PC || {})[m.NOME] = m;
})(typeof self !== 'undefined' ? self : globalThis, function (radice) {
  'use strict';

  // in Node il file app/<nome>.js, nel browser PC.<nomeInCamelCase>
  const inNode = typeof module === 'object' && module.exports;
  const dip = (nome) => (inNode ? require('./' + nome + '.js') : radice.PC[nome.replace(/-(\w)/g, (_, c) => c.toUpperCase())]);
  const report = dip('report');
  const revisione = dip('revisione');
  const passaggio = inNode ? require('./passaggio.js') : radice.TGIPassaggio;

  // u è il controllo di check.js (ultimo). Qui ci si aggiunge:
  // approvazione: null | { tipo: 'piattaforma', partita } | { tipo: 'skip' }; decaduta: un'animazione è diventata Wrong dopo l'approvazione;
  // passoSegnato: la piattaforma ha segnato il passo (resta vero); vaInStorico: approvato almeno una volta, quindi la riga in Statistics c'è.
  const completo = (u) => revisione.tuttoCorretto(revisione.avanzamento(u.schermate, u.risposteVisive));

  function approva(u, come) {
    u.approvazione = come;
    u.vaInStorico = true;
    u.decaduta = false;
    if (come.tipo === 'piattaforma') u.passoSegnato = true;
  }

  // true se l'approvazione è appena caduta: allora in Statistics devono tornare i numeri veri
  function controlla(u) {
    if (!u.approvazione || completo(u)) return false;
    u.approvazione = null;
    u.decaduta = true;
    return true;
  }

  // Excel e zip di partite diverse restano fuori da Statistics, salvo che una persona abbia approvato la coppia
  const vaInStorico = (u) => report.coppiaGiusta(u.risultatoOriginale) || !!u.vaInStorico;

  // contati come nel banner: errori per cella, nomi per coppia
  const rimasti = (u) => ({ errori: u.risultato.esiti.filter((e) => e.tipo === 'Error').length, nomi: report.coppieDaConfermare(u.risultato.esiti).length });
  const plurale = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
  const frase = ({ errori, nomi }) => [errori ? plurale(errori, 'error', 'errors') : '', nomi ? plurale(nomi, 'name to confirm', 'names to confirm') : ''].filter(Boolean).join(' and ');

  function banner(u) {
    if (!u.approvazione) return report.esito(u.risultato.esiti);
    const resto = frase(rimasti(u));
    return { colore: 'verde', testo: 'Approved' + (resto ? ` · ${resto} left in Results` : '') };
  }

  const FINESTRA = {
    aperta: { esito: 'Choose the match in the TGI Platform window.', tipoEsito: '' },
    bloccata: { esito: 'The browser blocked the TGI Platform window: allow pop-ups for this site and try again.', tipoEsito: 'male' },
    locale: { esito: 'Open Playlist Check from TGI Platform to approve a project.', tipoEsito: 'male' },
  };

  function comeSta(u, finestra) {
    if (FINESTRA[finestra]) return FINESTRA[finestra];
    if (u.decaduta) {
      return { esito: 'This check changed after the approval.' + (u.passoSegnato ? ' If the project is not right, set the step back to To do on TGI Platform.' : ''), tipoEsito: 'male' };
    }
    if (!u.approvazione) return { esito: '', tipoEsito: '' };
    return { esito: u.approvazione.tipo === 'skip' ? 'Approved without TGI Platform.' : `Approved: ${u.approvazione.partita}. The step is marked Done on TGI Platform.`, tipoEsito: 'bene' };
  }

  // finestra: 'chiusa' | 'aperta' | 'bloccata' | 'locale'
  function vista(u, finestra) {
    const attivi = completo(u);
    let testo = '', avviso = '';
    if (!revisione.avanzamento(u.schermate, u.risposteVisive).gruppi) testo = 'Nothing to review in this package: it cannot be approved here.';
    else if (!attivi) testo = 'Available when every animation in the visual check is marked Correct.';
    else if (!u.approvazione) {
      const n = rimasti(u);
      const uno = n.errori + n.nomi === 1;
      if (frase(n)) testo = `${frase(n)} ${uno ? 'is' : 'are'} still in Results: ${uno ? 'it does' : 'they do'} not stop the approval.`;
      if (!report.coppiaGiusta(u.risultatoOriginale)) avviso = 'Excel and package seem to be different matches: approve only if this is the right pair.';
    }
    return { attivi, testo, avviso, ...comeSta(u, finestra) };
  }

  // nome e data dell'evento come stanno nello zip, più affidabile dell'Excel; a riconoscere le squadre pensa la piattaforma
  function daMandare(u) {
    const r = u.risultatoOriginale.riepilogo;
    return { sistema: r.sistema || 'Hub', evento: r.evento || '', data: r.dataEvento || '', ...rimasti(u), file: u.nomiFile.air };
  }

  // null: copia in locale con la chiave a mano, senza una piattaforma con cui parlare (aMano da passaggio.js)
  function indirizzo(location, aMano) {
    if (aMano) return null;
    const inLocale = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    return inLocale ? passaggio.PIATTAFORMA_DI_PROVA : passaggio.PIATTAFORMA;
  }

  // un'azione alla volta, nell'ordine in cui arrivano, anche se una non riesce
  function fila() {
    let ultima = Promise.resolve();
    return (azione) => {
      const questa = ultima.then(azione);
      ultima = questa.catch(() => {});
      return questa;
    };
  }

  return { NOME: 'approvazione', approva, controlla, vaInStorico, rimasti, banner, vista, daMandare, indirizzo, fila };
});
