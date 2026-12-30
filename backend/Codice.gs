/**
 * Playlist Check — script Google: storico dei controlli e suo reset, mail dei refusi/alias confermati, destinatari, alias approvati.
 *
 * Va incollato nell'editor Apps Script di un Google Sheet (Estensioni → Apps Script) e pubblicato come
 * applicazione web ("Esegui come: me", "Chi ha accesso: chiunque"). Proprietà dello script:
 *   CODICE          codice segreto, lo stesso delle regole cifrate della pagina
 *   ADMIN_PASSWORD  password admin per Settings: alla prima chiamata diventa ADMIN_HASH + ADMIN_SALE e sparisce
 * Nessun file della pagina arriva qui: solo numeri del controllo e coppie di nomi confermate.
 */

var LIMITE_MAIL_ORA = 20;
var LIMITE_TENTATIVI_ADMIN = 5; // password admin sbagliate…
var FINESTRA_TENTATIVI_MS = 15 * 60 * 1000; // …in 15 minuti, poi si aspetta
var CAMPI_CONTROLLO = ['idControllo', 'dataControllo', 'dataEvento', 'partita', 'casa', 'ospite', 'venue', 'fileExcel', 'fileAir',
  'celle', 'corrette', 'errori', 'refusiTrovati', 'confermati', 'respinti', 'avvisi', 'sistema'];
var EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
// Foglio Aliases: coppie confermate nei controlli (proposed) e approvate in Settings (official). chiave = NOMEEXCEL|CHIAVEAIR
var CAMPI_ALIAS = ['chiave', 'excel', 'air', 'tipo', 'stato', 'volte', 'ultimaData', 'ultimaPartita', 'approvatoIl'];
var CHIAVE_ALIAS = /^[A-Z0-9]+\|[A-Z0-9]+$/;
// Campi testo che Google Sheets trasformerebbe in date (con lo slittamento del fuso orario): si salvano con l'apostrofo.
var CAMPI_DATA = ['dataControllo', 'dataEvento'];

function doPost(e) {
  var risposta;
  var richiesta;
  try {
    richiesta = JSON.parse(e.postData.contents);
  } catch (err) {
    richiesta = null;
  }
  // Le richieste arrivano anche insieme (es. due salvataggi dello stesso controllo): una alla volta, sotto il blocco dello script.
  var blocco = LockService.getScriptLock();
  try {
    blocco.waitLock(20000);
  } catch (err) {
    return risposta_({ ok: false, errore: 'busy' });
  }
  try {
    risposta = richiesta ? gestisci(richiesta) : { ok: false, errore: 'bad request' };
  } catch (err) {
    // il motivo serve per capire i problemi di configurazione (es. script non creato dal foglio Google)
    console.error(err);
    risposta = { ok: false, errore: 'bad request', dettaglio: String((err && err.message) || err) };
  } finally {
    blocco.releaseLock();
  }
  return risposta_(risposta);
}

function risposta_(r) {
  return ContentService.createTextOutput(JSON.stringify(r)).setMimeType(ContentService.MimeType.JSON);
}

function gestisci(r) {
  var p = PropertiesService.getScriptProperties();
  proteggiPasswordAdmin(p);
  if (!r || !p.getProperty('CODICE') || r.codice !== p.getProperty('CODICE')) return { ok: false, errore: 'unauthorised' };
  var dati = r.dati || {};
  switch (r.azione) {
    case 'salvaControllo': return salvaControllo(dati);
    case 'elencoControlli': return { ok: true, righe: elencoControlli() };
    case 'azzeraControlli': return verificaAdmin(p, dati.password) || azzeraControlli(dati.sistema);
    case 'destinatari': return { ok: true, indirizzi: destinatari() };
    case 'salvaDestinatari': return verificaAdmin(p, dati.password) || salvaDestinatari(dati.indirizzi);
    case 'inviaRefusi': return inviaRefusi(p, dati);
    case 'mailDiProva': return verificaAdmin(p, dati.password) || mailDiProva(p);
    case 'alias': return { ok: true, righe: righeAlias() };
    case 'proponiAlias': return proponiAlias(dati);
    case 'approvaAlias': return verificaAdmin(p, dati.password) || approvaAlias(dati.chiave);
    case 'rimuoviAlias': return verificaAdmin(p, dati.password) || rimuoviAlias(dati.chiave);
    default: return { ok: false, errore: 'unknown action' };
  }
}

// ---------- password admin: in chiaro solo finché non arriva la prima chiamata ----------
function impronta(sale, testo) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sale + testo)
    .map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function proteggiPasswordAdmin(p) {
  var chiara = p.getProperty('ADMIN_PASSWORD');
  if (!chiara) return;
  var sale = Utilities.getUuid();
  p.setProperties({ ADMIN_SALE: sale, ADMIN_HASH: impronta(sale, chiara) });
  p.deleteProperty('ADMIN_PASSWORD');
}

function adminOk(p, password) {
  var sale = p.getProperty('ADMIN_SALE');
  return Boolean(password && sale && impronta(sale, String(password)) === p.getProperty('ADMIN_HASH'));
}

// null se la password admin va bene, altrimenti la risposta d'errore. Dopo LIMITE_TENTATIVI_ADMIN tentativi sbagliati
// nella finestra si aspetta, anche con la password giusta; un accesso giusto azzera il conto.
function verificaAdmin(p, password) {
  var adesso = new Date().getTime();
  var stato = JSON.parse(p.getProperty('ADMIN_ERRORI') || '{"n":0,"da":0}');
  if (adesso - stato.da > FINESTRA_TENTATIVI_MS) stato = { n: 0, da: adesso };
  if (stato.n >= LIMITE_TENTATIVI_ADMIN) return { ok: false, errore: 'too many attempts' };
  if (adminOk(p, password)) {
    if (stato.n) p.deleteProperty('ADMIN_ERRORI');
    return null;
  }
  stato.n++;
  p.setProperty('ADMIN_ERRORI', JSON.stringify(stato));
  return { ok: false, errore: 'wrong admin password' };
}

// ---------- fogli ----------
// Testi che Google Sheets leggerebbe come formule (iniziano con = + - @, tab o a capo): salvati come testo con l'apostrofo.
function comeTesto(v) {
  return typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
}

function foglio(nome, intestazione) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('no spreadsheet: create the script from the Google Sheet (Extensions → Apps Script)');
  var f = ss.getSheetByName(nome);
  if (!f) {
    f = ss.insertSheet(nome);
    if (intestazione) { f.appendRow(intestazione); f.setFrozenRows(1); }
  }
  return f;
}

function salvaControllo(d) {
  if (!d || !d.idControllo) return { ok: false, errore: 'missing idControllo' };
  var f = foglio('Checks', CAMPI_CONTROLLO);
  // un foglio di prima, con meno colonne, prende l'intestazione nuova (es. sistema Hub/Vault)
  var testa = f.getDataRange().getValues()[0] || [];
  if (testa.length < CAMPI_CONTROLLO.length) f.getRange(1, 1, 1, CAMPI_CONTROLLO.length).setValues([CAMPI_CONTROLLO]);
  var riga = CAMPI_CONTROLLO.map(function (c) {
    var v = d[c] === undefined || d[c] === null ? '' : d[c];
    return CAMPI_DATA.indexOf(c) >= 0 && v !== '' ? "'" + v : comeTesto(v);
  });
  var valori = f.getDataRange().getValues();
  for (var i = 1; i < valori.length; i++) {
    if (String(valori[i][0]) === String(d.idControllo)) {
      f.getRange(i + 1, 1, 1, riga.length).setValues([riga]);
      return { ok: true };
    }
  }
  f.appendRow(riga);
  return { ok: true };
}

// Righe di un foglio come oggetti (senza intestazione), con le date in ISO e senza l'apostrofo dei testi.
function oggetti(f, campi) {
  return f.getDataRange().getValues().slice(1).map(function (r) {
    var o = {};
    campi.forEach(function (c, i) {
      var v = r[i] instanceof Date ? r[i].toISOString() : r[i] === undefined ? '' : r[i];
      o[c] = typeof v === 'string' && v.charAt(0) === "'" ? v.slice(1) : v;
    });
    return o;
  });
}

function elencoControlli() {
  return oggetti(foglio('Checks', CAMPI_CONTROLLO), CAMPI_CONTROLLO);
}

// ---------- reset di Statistics ----------
// Una riga letta dal foglio, da riscrivere com'era: getValues non dà l'apostrofo di date e testi, e senza Google Sheets li trasformerebbe.
function comeScritta(riga) {
  return riga.map(function (v, i) {
    if (v instanceof Date) v = v.toISOString();
    if (typeof v === 'string' && v.charAt(0) === "'") v = v.slice(1);
    return CAMPI_DATA.indexOf(CAMPI_CONTROLLO[i]) >= 0 && v !== '' ? "'" + v : comeTesto(v);
  });
}

// I controlli di Hub, di Vault o tutti (Both) passano da Checks a Checks archive, con la data del reset: Statistics riparte da zero e niente
// si perde. Prima la copia, poi la pulizia in una scrittura sola: se lo script si ferma in mezzo, una riga può stare in tutti e due i fogli, mai in nessuno.
function azzeraControlli(sistema) {
  if (['Hub', 'Vault', 'Both'].indexOf(sistema) < 0) return { ok: false, errore: 'unknown system' };
  var f = foglio('Checks', CAMPI_CONTROLLO);
  var valori = f.getDataRange().getValues();
  var colonna = CAMPI_CONTROLLO.indexOf('sistema');
  var quando = "'" + new Date().toISOString();
  var via = [];
  var restano = [];
  valori.slice(1).forEach(function (r) {
    if (sistema === 'Both' || (r[colonna] || 'Hub') === sistema) via.push([quando].concat(comeScritta(r)));
    else restano.push(comeScritta(r));
  });
  if (!via.length) return { ok: true, archiviati: 0 };

  var testa = ['archiviatoIl'].concat(valori[0]);
  var archivio = foglio('Checks archive', testa);
  var ultima = archivio.getLastRow();
  var mancano = ultima + via.length - archivio.getMaxRows();
  if (mancano > 0) archivio.insertRowsAfter(archivio.getMaxRows(), mancano);
  archivio.getRange(ultima + 1, 1, via.length, testa.length).setValues(via);
  SpreadsheetApp.flush();

  while (restano.length < valori.length - 1) restano.push(valori[0].map(function () { return ''; }));
  f.getRange(2, 1, restano.length, valori[0].length).setValues(restano);
  return { ok: true, archiviati: via.length };
}

// ---------- alias ----------
function righeAlias() {
  return oggetti(foglio('Aliases', CAMPI_ALIAS), CAMPI_ALIAS);
}

// Numero di riga (da 1) dell'alias con questa chiave; -1 se non c'è.
function rigaAlias(f, chiave) {
  var valori = f.getDataRange().getValues();
  for (var i = 1; i < valori.length; i++) if (String(valori[i][0]) === String(chiave)) return i + 1;
  return -1;
}

// Coppie confermate in un controllo: nuove → proposte; già presenti → contate (uno stato official resta official).
function proponiAlias(d) {
  var coppie = (d && d.coppie) || [];
  if (coppie.some(function (c) { return !CHIAVE_ALIAS.test(String(c && c.chiave)); })) return { ok: false, errore: 'invalid alias' };
  var f = foglio('Aliases', CAMPI_ALIAS);
  var adesso = "'" + new Date().toISOString();
  var partita = comeTesto(String(d.partita || ''));
  coppie.forEach(function (c) {
    var riga = rigaAlias(f, c.chiave);
    if (riga > 0) {
      var volte = Number(f.getDataRange().getValues()[riga - 1][5]) || 0;
      f.getRange(riga, 6, 1, 3).setValues([[volte + 1, adesso, partita]]);
    } else {
      f.appendRow([c.chiave, comeTesto(String(c.excel || '')), comeTesto(String(c.air || '')), comeTesto(String(c.tipo || '')), 'proposed', 1, adesso, partita, '']);
    }
  });
  return { ok: true, righe: righeAlias() };
}

function approvaAlias(chiave) {
  var f = foglio('Aliases', CAMPI_ALIAS);
  var riga = rigaAlias(f, chiave);
  if (riga < 0) return { ok: false, errore: 'unknown alias' };
  f.getRange(riga, 5, 1, 1).setValues([['official']]);
  f.getRange(riga, 9, 1, 1).setValues([["'" + new Date().toISOString()]]);
  return { ok: true, righe: righeAlias() };
}

function rimuoviAlias(chiave) {
  var f = foglio('Aliases', CAMPI_ALIAS);
  var riga = rigaAlias(f, chiave);
  if (riga < 0) return { ok: false, errore: 'unknown alias' };
  f.deleteRow(riga);
  return { ok: true, righe: righeAlias() };
}

function destinatari() {
  return foglio('Recipients').getDataRange().getValues()
    .map(function (r) { return String(r[0] || '').trim().replace(/^'/, ''); }).filter(function (x) { return x; });
}

function salvaDestinatari(indirizzi) {
  var puliti = [];
  (indirizzi || []).forEach(function (x) { x = String(x).trim(); if (x && puliti.indexOf(x) < 0) puliti.push(x); });
  var errati = puliti.filter(function (x) { return !EMAIL.test(x); });
  if (errati.length) return { ok: false, errore: 'invalid address', errati: errati };
  var f = foglio('Recipients');
  f.clearContents();
  if (puliti.length) f.getRange(1, 1, puliti.length, 1).setValues(puliti.map(function (x) { return [comeTesto(x)]; }));
  return { ok: true, indirizzi: puliti };
}

// ---------- mail ----------
// Contatore per ora (UTC) nelle proprietà: al massimo LIMITE_MAIL_ORA mail.
function prendiPermessoMail(p) {
  var ora = new Date().toISOString().slice(0, 13);
  var stato = JSON.parse(p.getProperty('MAIL_ORA') || '{}');
  if (stato.ora !== ora) stato = { ora: ora, n: 0 };
  if (stato.n >= LIMITE_MAIL_ORA) return false;
  stato.n++;
  p.setProperty('MAIL_ORA', JSON.stringify(stato));
  return true;
}

function esc(t) {
  return String(t === undefined || t === null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function inviaRefusi(p, d) {
  var a = destinatari();
  if (!a.length) return { ok: false, errore: 'no recipients' };
  if (!prendiPermessoMail(p)) return { ok: false, errore: 'rate limit' };
  var coppie = d.coppie || [];
  var celle = 'style="border:1px solid #cfd3da;padding:6px 8px;text-align:left"';
  var righe = coppie.map(function (c) {
    return '<tr>' + [c.tipo, c.feed, c.segmento, c.id, c.colonna, c.excel, c.air].map(function (v) { return '<td ' + celle + '>' + esc(v) + '</td>'; }).join('') + '</tr>';
  }).join('');
  var html = '<p>These names were confirmed as the same brand during a Playlist Check of <b>' + esc(d.partita) + '</b>. '
    + 'If they are right, an admin can make them official in Playlist Check → Settings → Aliases.</p>'
    + '<table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px"><tr>'
    + ['Type', 'Feed', 'Segment', 'ID', 'Column', 'Excel', 'AIR'].map(function (h) { return '<th ' + celle + '>' + h + '</th>'; }).join('')
    + '</tr>' + righe + '</table>';
  var testo = coppie.map(function (c) { return [c.tipo, c.feed, c.segmento, 'ID ' + c.id, c.colonna, 'Excel: ' + c.excel, 'AIR: ' + c.air].join(' · '); }).join('\n');
  MailApp.sendEmail({ to: a.join(','), subject: 'Playlist Check · possible typos · ' + d.partita, htmlBody: html, body: testo, name: 'Playlist Check' });
  return { ok: true, inviati: a.length };
}

function mailDiProva(p) {
  var a = destinatari();
  if (!a.length) return { ok: false, errore: 'no recipients' };
  if (!prendiPermessoMail(p)) return { ok: false, errore: 'rate limit' };
  MailApp.sendEmail({ to: a.join(','), subject: 'Playlist Check · test email', body: 'This is a test email from Playlist Check: the recipients are set up correctly.', name: 'Playlist Check' });
  return { ok: true, inviati: a.length };
}
