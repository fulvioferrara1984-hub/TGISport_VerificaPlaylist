/* Playlist Check — scheda Check: caricamento dei due file, controllo, conferme, approvazione del progetto e report. */
(function (PC) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const stato = { excel: null, air: null }; // { file, dati (modello letto) }
  let ultimo = null; // { idControllo, risultatoOriginale, risultato, nomiFile, risposte: Map, coppie } e i campi di approvazione.js
  // Dopo un controllo concluso la coppia è chiusa: il file successivo ne apre una nuova, così un file nuovo
  // non viene mai confrontato con quello della partita precedente.
  let coppiaChiusa = false;
  const testoIniziale = {}; // testo delle due aree vuote, letto dalla pagina

  const testo = (t) => document.createTextNode(t == null ? '' : String(t));
  function el(tag, attributi = {}, ...figli) {
    const n = document.createElement(tag);
    Object.entries(attributi).forEach(([k, v]) => { if (k === 'class') n.className = v; else n.setAttribute(k, v); });
    figli.flat().forEach((f) => n.appendChild(typeof f === 'string' || typeof f === 'number' ? testo(f) : f));
    return n;
  }

  const tipoDaNome = (nome) => (/\.(xlsx|xlsm)$/i.test(nome) ? 'excel' : /\.zip$/i.test(nome) ? 'air' : null);

  function mostraFile(tipo, messaggio, classe) {
    const box = $(tipo === 'excel' ? 'carica-excel' : 'carica-air');
    box.classList.remove('pronto', 'sbagliato');
    if (classe) box.classList.add(classe);
    box.querySelector('.carica-file').textContent = messaggio;
  }

  function erroreFile(tipo, messaggio) {
    const box = $(tipo === 'excel' ? 'carica-excel' : 'carica-air');
    const e = box.querySelector('.carica-errore');
    e.textContent = messaggio || '';
    e.hidden = !messaggio;
    if (messaggio) box.classList.add('sbagliato');
  }

  // Svuota le due aree e i risultati: si riparte con una coppia nuova.
  function nuovoControllo() {
    chiudiFinestra();
    stato.excel = null;
    stato.air = null;
    ['excel', 'air'].forEach((tipo) => { mostraFile(tipo, testoIniziale[tipo]); erroreFile(tipo, ''); });
    PC.revisioneUi.chiudi();
    PC.letturaAutomaticaUi.ferma();
    $('check-risultati').hidden = true;
    $('check-stato').hidden = true;
    ultimo = null;
    PC.check.ultimo = null;
    coppiaChiusa = false;
    $('btn-nuovo').hidden = true;
    disegnaNonSalvati();
  }

  // Hub o Vault: si riconosce dal contenuto dei file.
  function leggiFileExcel(buffer) {
    return PC.letturaVault.leggiExcelVault(buffer, window.XLSX) || PC.letturaExcel.leggiExcel(buffer, window.XLSX);
  }

  async function leggiFileZip(buffer) {
    const vault = await PC.letturaVault.leggiZipVault(buffer, window.JSZip);
    if (vault) return vault;
    try {
      return await PC.letturaAir.leggiAir(buffer, window.JSZip);
    } catch (e) {
      if (/event\.hdm not found/.test(e.message)) throw new Error('This is neither an AIR package (Hub) nor a Vault package: no event.hdm or project.json found.');
      throw e;
    }
  }

  // Ogni file va nell'area giusta in base all'estensione, anche se trascinato nell'altra.
  async function carica(files, areaPreferita) {
    if (coppiaChiusa) nuovoControllo();
    // alias approvati in Settings, riletti mentre si leggono i file (al massimo 5 secondi; se lo script non risponde restano quelli di prima)
    const aliasAggiornati = PC.alias.aggiorna(PC.app.regole.servizio);
    // i risultati sullo schermo valgono per la coppia precedente: via finché il nuovo controllo non è finito
    chiudiFinestra();
    PC.revisioneUi.chiudi();
    PC.letturaAutomaticaUi.ferma();
    $('check-risultati').hidden = true;
    ultimo = null;
    PC.check.ultimo = null;
    for (const f of files) {
      const tipo = tipoDaNome(f.name) || areaPreferita;
      if (!tipoDaNome(f.name)) {
        erroreFile(areaPreferita, `“${f.name}” is not an Excel workbook (.xlsx) or a zip file.`);
        continue;
      }
      erroreFile(tipo, '');
      mostraFile(tipo, f.name + ' · reading…');
      try {
        const buffer = await f.arrayBuffer();
        const dati = tipo === 'excel' ? leggiFileExcel(buffer) : await leggiFileZip(buffer);
        stato[tipo] = { file: f, dati };
        mostraFile(tipo, `${f.name} · ${dati.sistema || 'Hub'}`, 'pronto');
      } catch (e) {
        stato[tipo] = null;
        mostraFile(tipo, f.name);
        erroreFile(tipo, e.message);
      }
    }
    $('btn-nuovo').hidden = !(stato.excel || stato.air);
    await aliasAggiornati;
    if (stato.excel && stato.air) esegui();
  }

  function esegui() {
    $('check-stato').hidden = false;
    const sistemaExcel = stato.excel.dati.sistema || 'Hub';
    const sistemaZip = stato.air.dati.sistema || 'Hub';
    if (sistemaExcel !== sistemaZip) {
      $('check-stato').textContent = `These files come from different systems: the Excel is a ${sistemaExcel} playlist and the package comes from the ${sistemaZip}. Load the Excel and the package of the same match, from the same system.`;
      return;
    }
    $('check-stato').textContent = 'Checking…';
    setTimeout(() => {
      try {
        const risultato = sistemaExcel === 'Vault'
          ? PC.confrontoVault.verificaVault(stato.excel.dati, stato.air.dati)
          : PC.confronto.verifica(stato.excel.dati, stato.air.dati, PC.alias.regoleCon(PC.app.regole));
        ultimo = {
          idControllo: crypto.randomUUID(),
          dataControllo: new Date().toISOString(),
          risultatoOriginale: risultato,
          risultato,
          nomiFile: { excel: stato.excel.file.name, air: stato.air.file.name },
          risposte: new Map(),
          coppie: PC.report.coppieDaConfermare(risultato.esiti),
          // visual check: slot da rivedere, risposte per gruppo e media presi dallo zip già letto
          schermate: PC.revisione.schermate(risultato.animazioni || []),
          risposteVisive: new Map(),
          media: stato.air.dati.leggiMedia,
        };
        PC.check.ultimo = ultimo;
        coppiaChiusa = true;
        $('check-stato').hidden = true;
        disegna();
        // lettura automatica del marchio in sottofondo: aggiorna solo la scheda del visual check e il pannello aperto
        const questo = ultimo;
        if (questo.schermate.length) PC.letturaAutomaticaUi.avvia(questo, () => { PC.revisioneUi.aggiornaLettura(questo); if (questo === ultimo) disegnaApprova(); });
        document.dispatchEvent(new CustomEvent('pc:controllo-finito', { detail: ultimo }));
        if (!ultimo.coppie.length) document.dispatchEvent(new CustomEvent('pc:risposte-complete', { detail: ultimo }));
      } catch (e) {
        $('check-stato').textContent = 'The check could not be completed: ' + e.message;
      }
    }, 30);
  }

  function disegnaRiepilogo() {
    const r = ultimo.risultato.riepilogo;
    const vault = r.sistema === 'Vault';
    const box = $('check-riepilogo');
    box.replaceChildren(el('h2', {}, 'Summary'), el('dl', {},
      el('dt', {}, 'Match'), el('dd', {}, r.partita),
      el('dt', {}, 'System'), el('dd', {}, vault ? 'Vault' : 'Hub (AIR package)'),
      el('dt', {}, vault ? 'Vault project' : 'AIR event'), el('dd', {}, [r.evento, r.dataEvento, r.venue].filter(Boolean).join(' · ')),
      el('dt', {}, 'Feeds'), el('dd', {}, (r.feed || []).join(', ')),
      el('dt', {}, vault ? 'Phases' : 'Segments'), el('dd', {}, (r.segmenti || []).join(', ')),
      el('dt', {}, 'Cells checked'), el('dd', {}, ultimo.risultato.celle.toLocaleString('en-GB'))));
    if (r.partiteDiverse) box.appendChild(el('p', { class: 'errore' }, 'Excel and package seem to be different matches: check that you loaded the right pair.'));
  }

  function disegnaBanner() {
    const e = PC.approvazione.banner(ultimo);
    const b = $('check-banner');
    b.className = 'banner ' + e.colore;
    b.textContent = e.testo;
  }

  const nomeTipo = (t) => (t === 'Possible alias' ? 'alias' : 'typo');

  function disegnaConferme() {
    const box = $('check-conferme');
    box.hidden = !ultimo.coppie.length;
    const elenco = $('check-elenco-conferme');
    elenco.replaceChildren(...ultimo.coppie.map((c) => {
      const risposta = ultimo.risposte.get(c.chiave);
      const celle = c.gruppi.reduce((n, g) => n + g.conta, 0);
      const feed = [...new Set(c.gruppi.map((g) => g.feed))];
      const conferma = el('button', { type: 'button', class: 'bottone' + (risposta === 'confirm' ? ' attivo' : '') }, 'Confirm');
      const respingi = el('button', { type: 'button', class: 'bottone' + (risposta === 'reject' ? ' attivo' : '') }, `Not ${c.tipo === 'Possible alias' ? 'an alias' : 'a typo'}`);
      conferma.addEventListener('click', () => rispondi(c.chiave, 'confirm'));
      respingi.addEventListener('click', () => rispondi(c.chiave, 'reject'));
      return el('div', { class: 'conferma' + (risposta ? ' risposta-' + risposta : '') },
        el('div', { class: 'coppia' }, `Possible ${nomeTipo(c.tipo)}: Excel `, el('b', {}, c.atteso), ' ↔ AIR ', el('b', {}, c.trovato)),
        el('div', { class: 'dove' }, `${celle} cell${celle === 1 ? '' : 's'} · ${feed.join(', ')}`),
        el('div', { class: 'azioni' }, conferma, respingi));
    }));
  }

  // esiti sullo schermo e nel report: quelli del controllo dopo le conferme, più gli errori del visual check.
  // La finestra della piattaforma ha i dati di prima: si chiude. Se l'approvazione cade, in Statistics tornano i numeri veri.
  function ricalcola() {
    chiudiFinestra();
    const caduta = PC.approvazione.controlla(ultimo);
    const originali = ultimo.risultatoOriginale.esiti;
    ultimo.risultato = { ...ultimo.risultatoOriginale,
      esiti: PC.report.applicaRisposte(originali, ultimo.risposte).concat(PC.revisione.esitiVisivi(ultimo.schermate, ultimo.risposteVisive)) };
    disegna();
    if (caduta) salvaStorico();
  }

  function rispondi(chiave, risposta) {
    ultimo.risposte.set(chiave, risposta);
    ricalcola();
    if (ultimo.coppie.every((c) => ultimo.risposte.has(c.chiave))) {
      document.dispatchEvent(new CustomEvent('pc:risposte-complete', { detail: ultimo }));
    }
  }

  function opzioni(select, valori, tutti) {
    const scelto = select.value;
    select.replaceChildren(el('option', { value: '' }, tutti), ...valori.map((v) => el('option', { value: v }, v)));
    if (valori.includes(scelto)) select.value = scelto;
  }

  function disegnaTabella() {
    const visibili = ultimo.risultato.esiti.filter((e) => e.tipo !== 'Variant' && e.tipo !== 'Correct');
    const gruppi = PC.report.raggruppa(visibili);
    opzioni($('filtro-feed'), [...new Set(gruppi.map((g) => g.feed))].sort(), 'All feeds');
    opzioni($('filtro-tipo'), PC.report.ORDINE.filter((t) => gruppi.some((g) => g.tipo === t)), 'All types');
    const feed = $('filtro-feed').value, tipo = $('filtro-tipo').value;
    const righe = gruppi.filter((g) => (!feed || g.feed === feed) && (!tipo || g.tipo === tipo));
    $('check-tabella').tBodies[0].replaceChildren(...righe.map((g) => el('tr', {},
      el('td', {}, el('span', { class: 'etichetta ' + g.tipo.split(' ')[0] }, g.tipo)),
      el('td', {}, g.feed), el('td', {}, g.segmento),
      el('td', { class: 'id' }, PC.report.idCompatti(g.ids)),
      el('td', {}, g.colonna), el('td', {}, g.zone.join(', ')),
      el('td', {}, g.atteso), el('td', {}, g.trovato))));
    $('check-vuota').hidden = righe.length > 0;
  }

  function disegnaVarianti() {
    const varianti = PC.report.raggruppa(ultimo.risultato.esiti.filter((e) => e.tipo === 'Variant'));
    const coppie = new Map();
    varianti.forEach((g) => {
      const k = [g.feed, g.colonna, g.atteso, PC.nomi.chiaveBrand(g.trovato).chiave].join('|');
      if (!coppie.has(k)) coppie.set(k, { feed: g.feed, colonna: g.colonna, atteso: g.atteso, trovato: PC.nomi.chiaveBrand(g.trovato).chiave, conta: 0 });
      coppie.get(k).conta += g.conta;
    });
    const box = $('check-varianti');
    box.hidden = !coppie.size;
    $('check-varianti-conta').textContent = `(${coppie.size})`;
    box.querySelector('tbody').replaceChildren(...[...coppie.values()].map((c) => el('tr', {},
      el('td', {}, c.feed), el('td', {}, c.colonna), el('td', {}, c.atteso), el('td', {}, c.trovato), el('td', {}, c.conta))));
  }

  function disegnaVisivo() {
    const box = $('check-visivo');
    box.hidden = !ultimo.schermate.length;
    box.replaceChildren(...(box.hidden ? [] : [PC.revisioneUi.scheda(ultimo, ricalcola)]));
    PC.revisioneUi.segnaScheda(box, ultimo);
  }

  // ---------- approvazione del progetto (regole in approvazione.js, finestra della piattaforma in finestra-piattaforma.js) ----------
  let finestra = 'chiusa'; // 'chiusa' | 'aperta' | 'bloccata' | 'locale'
  const piattaforma = PC.finestraPiattaforma.crea(window, {
    suEsito: ({ esito, partita }) => approvato(esito === 'approvata' ? { tipo: 'piattaforma', partita } : { tipo: 'skip' }),
    suChiusa: () => { finestra = 'chiusa'; if (ultimo) disegnaApprova(); },
  });

  function chiudiFinestra() {
    piattaforma.chiudi();
    finestra = 'chiusa';
  }

  function disegnaApprova() {
    const v = PC.approvazione.vista(ultimo, finestra);
    $('btn-approva').disabled = !v.attivi;
    $('btn-salta').disabled = !v.attivi;
    [['approva-testo', v.testo], ['approva-avviso', v.avviso]].forEach(([id, t]) => { $(id).textContent = t; $(id).hidden = !t; });
    $('approva-esito').textContent = v.esito;
    $('approva-esito').className = 'nota' + (v.tipoEsito ? ' ' + v.tipoEsito : '');
  }

  function approva() {
    if (piattaforma.aperta()) { piattaforma.davanti(); return; }
    const base = PC.approvazione.indirizzo(location, TGIPassaggio.crea('playlist').aMano());
    if (!base) finestra = 'locale';
    else finestra = piattaforma.apri(base, ultimo.idControllo, PC.approvazione.daMandare(ultimo)) ? 'aperta' : 'bloccata';
    disegnaApprova();
  }

  function approvato(come) {
    chiudiFinestra();
    PC.approvazione.approva(ultimo, come);
    disegnaBanner();
    disegnaApprova();
    salvaStorico();
  }

  function disegna() {
    $('check-risultati').hidden = false;
    disegnaRiepilogo();
    disegnaBanner();
    disegnaConferme();
    disegnaVisivo();
    disegnaApprova();
    disegnaTabella();
    disegnaVarianti();
  }

  // ---------- script Google: storico e mail (solo numeri e coppie di nomi, mai i file) ----------
  const MOTIVI = {
    'not configured': 'the service is not set up yet',
    'no recipients': 'no recipients are set in Settings',
    'rate limit': 'too many emails this hour, try again later',
    unreachable: 'the service could not be reached',
    'unknown action': 'the Google script needs updating',
  };
  const motivo = (r) => MOTIVI[r.errore] || r.errore || 'unknown error';

  function messaggioServizio(id, testoMsg, classe, riprova) {
    const p = typeof id === 'string' ? $(id) : id;
    p.hidden = !testoMsg;
    p.classList.remove('male', 'bene');
    if (classe) p.classList.add(classe);
    p.replaceChildren(testo(testoMsg || ''));
    if (riprova) {
      const b = el('button', { type: 'button', class: 'bottone' }, 'Retry');
      b.addEventListener('click', riprova);
      p.appendChild(b);
    }
  }

  const PARTITE_DIVERSE = 'Excel and package seem to be different matches';

  // In fila, uno alla volta: il salvataggio di fine controllo, se arrivasse dopo quello dell'approvazione, rimetterebbe gli errori.
  // La riga si calcola quando tocca a lei e parte anche se intanto è arrivata un'altra coppia.
  const inFila = PC.approvazione.fila();
  // controlli la cui riga non è arrivata in Statistics → motivo. Quello sullo schermo lo dice sotto il banner; gli altri in cima alla pagina,
  // col nome della partita, finché non si salvano: con più partite di fila un'approvazione persa non se ne accorgerebbe nessuno
  const nonSalvati = new Map();

  function disegnaNonSalvati() {
    const altri = [...nonSalvati].filter(([u]) => u !== ultimo);
    const box = $('check-non-salvati');
    box.hidden = !altri.length;
    box.replaceChildren(...altri.map(([u, perche]) => {
      const p = el('p', { class: 'servizio' });
      messaggioServizio(p, `Couldn't save statistics for ${u.risultatoOriginale.riepilogo.partita}: ${perche}.`, 'male', () => salvaStorico(u));
      return p;
    }));
  }

  async function salvaStorico(questo = ultimo) {
    const mostra = (...m) => { if (questo === ultimo) messaggioServizio('check-storico', ...m); };
    if (!PC.approvazione.vaInStorico(questo)) {
      mostra(`Not saved to Statistics: ${PARTITE_DIVERSE}.`, 'male');
      return;
    }
    const r = await inFila(() => PC.servizio.chiama(PC.app.regole.servizio, 'salvaControllo', PC.report.rigaControllo(questo)));
    if (r.ok) nonSalvati.delete(questo);
    else nonSalvati.set(questo, motivo(r));
    if (r.ok) mostra('');
    else mostra(`Couldn't save statistics: ${motivo(r)}.`, 'male', () => salvaStorico(questo));
    disegnaNonSalvati();
  }

  // Coppie confermate → foglio Aliases dello script come proposte, da rendere ufficiali in Settings (una volta per controllo).
  async function proponiAlias() {
    const questo = ultimo;
    const coppie = PC.alias.proposte(questo);
    if (!coppie.length || questo.aliasProposti || !PC.report.coppiaGiusta(questo.risultatoOriginale)) return;
    const r = await PC.servizio.chiama(PC.app.regole.servizio, 'proponiAlias', { partita: questo.risultatoOriginale.riepilogo.partita, coppie });
    if (questo !== ultimo) return;
    if (r.ok) {
      questo.aliasProposti = true;
      PC.alias.imposta(r.righe);
      messaggioServizio('check-alias', 'Confirmed names saved: an admin can make them official in Settings → Aliases.', 'bene');
    } else {
      messaggioServizio('check-alias', `Couldn't save the confirmed names for Settings: ${motivo(r)}.`, 'male', proponiAlias);
    }
  }

  // La mail parte una sola volta per controllo, quando ogni coppia ha una risposta e almeno una è confermata.
  async function inviaMail() {
    const questo = ultimo;
    const coppie = PC.report.coppieConfermate(questo);
    if (!coppie.length || questo.mailInviata || questo.mailInCorso) return;
    if (!PC.report.coppiaGiusta(questo.risultatoOriginale)) {
      messaggioServizio('check-invio', `No email sent: ${PARTITE_DIVERSE}.`, 'male');
      return;
    }
    questo.mailInCorso = true;
    messaggioServizio('check-invio', 'Sending email…');
    const r = await PC.servizio.chiama(PC.app.regole.servizio, 'inviaRefusi', { partita: questo.risultatoOriginale.riepilogo.partita, coppie });
    questo.mailInCorso = false;
    if (questo !== ultimo) return;
    if (r.ok) {
      questo.mailInviata = true;
      messaggioServizio('check-invio', `Sent to ${r.inviati} recipient${r.inviati === 1 ? '' : 's'}.`, 'bene');
    } else {
      messaggioServizio('check-invio', `Couldn't send email: ${motivo(r)}.`, 'male', inviaMail);
    }
  }

  function scarica() {
    if (!ultimo) return;
    const visivo = ultimo.schermate.length ? PC.revisione.testoAvanzamento(PC.revisione.avanzamento(ultimo.schermate, ultimo.risposteVisive)) : '';
    const dati = PC.report.esportaExcel(ultimo.risultato, ultimo.nomiFile, window.XLSX, visivo);
    const nome = `Playlist Check – ${ultimo.risultato.riepilogo.partita.replace(/[\\/:*?"<>|]/g, '-')}.xlsx`;
    PC.archivio.scarica(nome, new Blob([dati], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }

  function collega() {
    document.querySelectorAll('.carica').forEach((box) => {
      testoIniziale[box.dataset.tipo] = box.querySelector('.carica-file').textContent;
      const input = box.querySelector('input[type=file]');
      input.addEventListener('change', () => { if (input.files.length) carica([...input.files], box.dataset.tipo); input.value = ''; });
      box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('sopra'); });
      box.addEventListener('dragleave', () => box.classList.remove('sopra'));
      box.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        box.classList.remove('sopra');
        carica([...e.dataTransfer.files], box.dataset.tipo);
      });
    });
    // file lasciati cadere fuori dalle aree: non aprirli nel browser, smistarli per estensione
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      if (e.dataTransfer && e.dataTransfer.files.length && !$('vista-check').hidden) carica([...e.dataTransfer.files], 'excel');
    });
    $('filtro-feed').addEventListener('change', disegnaTabella);
    $('filtro-tipo').addEventListener('change', disegnaTabella);
    $('btn-scarica').addEventListener('click', scarica);
    $('btn-nuovo').addEventListener('click', nuovoControllo);
    $('btn-approva').addEventListener('click', approva);
    $('btn-salta').addEventListener('click', () => approvato({ tipo: 'skip' }));
    document.addEventListener('pc:controllo-finito', () => { ['check-storico', 'check-invio', 'check-alias'].forEach((id) => messaggioServizio(id, '')); salvaStorico(); });
    // senza coppie da confermare lo storico è già stato salvato a fine controllo: si aggiorna solo dopo le risposte
    document.addEventListener('pc:risposte-complete', async () => { const questo = ultimo; if (!questo.coppie.length) return; proponiAlias(); await inviaMail(); salvaStorico(questo); });
  }

  PC.check = { carica, ultimo: null };
  document.addEventListener('DOMContentLoaded', collega);
})(window.PC = window.PC || {});
