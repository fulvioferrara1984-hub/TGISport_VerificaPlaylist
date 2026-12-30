// La pagina (index.html): Content-Security-Policy che limita script, stili e connessioni.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const CSP_ATTESA = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self'; font-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; object-src 'none'; base-uri 'none'; form-action 'none'";

function politica() {
  const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(HTML);
  if (!m) return null;
  return new Map(m[1].split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([nome, ...valori]) => [nome, valori]));
}

test('Content-Security-Policy: solo file del sito, connessioni solo allo script Google', () => {
  const p = politica();
  assert.ok(p, 'manca la Content-Security-Policy');
  assert.deepEqual(p.get('default-src'), ["'self'"]);
  assert.deepEqual(p.get('script-src'), ["'self'"]);
  assert.deepEqual(p.get('style-src'), ["'self'"]);
  assert.deepEqual(p.get('connect-src'), ["'self'", 'https://script.google.com', 'https://script.googleusercontent.com']);
  assert.deepEqual(p.get('object-src'), ["'none'"]);
  assert.deepEqual(p.get('base-uri'), ["'none'"]);
  assert.ok(HTML.indexOf('Content-Security-Policy') < HTML.indexOf('<script'), 'la policy va prima degli script');
});

test('nessuno script o stile scritto dentro la pagina (la policy li bloccherebbe)', () => {
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/.test(HTML), false);
  assert.equal(/<style\b/.test(HTML), false);
  assert.equal(/\sstyle="/.test(HTML), false);
  assert.equal(/\son[a-z]+="/.test(HTML), false);
});

test('Content-Security-Policy: video e immagini del visual check (blob: creati dalla pagina)', () => {
  const p = politica();
  assert.deepEqual(p.get('media-src'), ["'self'", 'blob:']);
  assert.ok(p.get('img-src').includes('blob:'));
});

test('visual check: scheda, pannello e script nella pagina', () => {
  assert.ok(HTML.includes('id="check-visivo"'));
  assert.ok(HTML.includes('id="revisione"'));
  assert.ok(HTML.indexOf('app/revisione.js') > HTML.indexOf('app/report.js'));
  assert.ok(HTML.indexOf('app/revisione-ui.js') < HTML.indexOf('app/check.js'));
  assert.equal(/\?v=(?!36")/.test(HTML), false, 'versione diversa da 36');
});

test('grafica della Piattaforma: tema applicato nel <head> prima del CSS', () => {
  const testa = HTML.slice(0, HTML.indexOf('</head>'));
  assert.ok(testa.includes('<script src="app/tema.js?v=36"></script>'), 'tema.js nel head');
  assert.ok(testa.indexOf('app/tema.js') < testa.indexOf('app/stile.css'), 'tema.js prima del CSS');
});

test('menu laterale: Workspace con Check e Statistics, More con Settings; cassetto e percorso', () => {
  const voci = [...HTML.matchAll(/<button type="button" class="voce-menu" data-vista="([a-z]+)">/g)].map((m) => m[1]);
  assert.deepEqual(voci, ['check', 'statistics', 'settings']);
  const sezioni = [...HTML.matchAll(/<p class="sezione-menu">([^<]+)<\/p>/g)].map((m) => m[1]);
  assert.deepEqual(sezioni, ['Workspace', 'More']);
  assert.ok(HTML.includes('<aside class="lato" id="menu-laterale">'));
  assert.match(HTML, /<button type="button" class="bottone leggero apri-menu" id="apri-menu" aria-label="Open menu" aria-controls="menu-laterale" aria-expanded="false">/);
  assert.ok(HTML.includes('id="velo-lato"'));
  assert.ok(HTML.includes('id="percorso-vista"'));
  assert.ok(HTML.includes('id="oggi"'));
  ['vista-check', 'vista-statistics', 'vista-settings', 'avvisi'].forEach((id) => assert.ok(HTML.includes(`id="${id}"`), id));
});

test('interruttore del tema nel menu e nella pagina di accesso; logo bianco e nero', () => {
  assert.equal((HTML.match(/class="bottone leggero interruttore-tema"/g) || []).length, 2);
  const accesso = HTML.slice(HTML.indexOf('id="accesso"'), HTML.indexOf('class="guscio"'));
  assert.ok(accesso.includes('interruttore-tema'), 'interruttore nella pagina di accesso');
  assert.ok(HTML.includes('src="Logo/TGI-Sport_white.svg"') && HTML.includes('src="Logo/TGI-Sport_navy.svg"'));
  assert.ok(!/class="schede"/.test(HTML), 'le vecchie schede in alto non ci sono più');
});

test('font e logo della grafica sono nel sito', () => {
  const radice = path.join(__dirname, '..');
  ['app/font/hanken-grotesk-latin.woff2', 'app/font/barlow-condensed-extrabold-latin.woff2', 'app/font/OFL.txt', 'Logo/TGI-Sport_white.svg', 'Logo/TGI-Sport_navy.svg'].forEach((f) => assert.ok(fs.existsSync(path.join(radice, f)), f));
});

test('lettura automatica del marchio: moduli nella pagina, libreria caricata solo quando serve, worker dal sito', () => {
  assert.ok(HTML.indexOf('app/lettura-automatica.js') > HTML.indexOf('app/nomi.js'));
  assert.ok(HTML.indexOf('app/lettura-automatica.js') < HTML.indexOf('app/lettura-automatica-ui.js'));
  assert.ok(HTML.indexOf('app/lettura-automatica-ui.js') < HTML.indexOf('app/check.js'));
  assert.equal(/<script src="lib\/tesseract/.test(HTML), false, 'tesseract non si carica all\'apertura');
  assert.deepEqual(politica().get('worker-src'), ["'self'"]);
});

test('lettura automatica: i file della libreria che lo script chiede sono nel sito, con licenza e origine', () => {
  const radice = path.join(__dirname, '..');
  const ui = fs.readFileSync(path.join(radice, 'app/lettura-automatica-ui.js'), 'utf8');
  const chiesti = [...ui.matchAll(/'([a-z0-9.-]+\.(?:js|gz))'/g)].map((m) => m[1]);
  assert.deepEqual(chiesti.sort(), ['tesseract-core-simd-lstm.wasm.js', 'tesseract.min.js', 'worker.min.js']);
  chiesti.concat(['eng.traineddata.gz', 'LICENSE.md', 'ORIGINE.txt']).forEach((f) => assert.ok(fs.existsSync(path.join(radice, 'lib/tesseract', f)), f));
});

test('visual check tutto Correct: la scheda si segna verde quando si ridisegna e quando arriva una lettura automatica', () => {
  const ui = fs.readFileSync(path.join(__dirname, '..', 'app', 'revisione-ui.js'), 'utf8');
  const check = fs.readFileSync(path.join(__dirname, '..', 'app', 'check.js'), 'utf8');
  const segna = /function segnaScheda\(box, ultimo\) \{([\s\S]*?)\n  \}/.exec(ui);
  assert.ok(segna, 'segnaScheda mancante');
  assert.match(segna[1], /PC\.revisione\.tuttoCorretto\(avanzamento\(ultimo\)\)/);
  assert.match(segna[1], /classList\.toggle\('visivo-fatto', /);
  assert.match(segna[1], /\.visivo-esito/);
  assert.match(ui, /PC\.revisioneUi = \{[^}]*\bsegnaScheda\b[^}]*\}/);
  assert.match(/function aggiornaLettura\(ultimo\) \{([\s\S]*?)\n  \}/.exec(ui)[1], /segnaScheda\(box, ultimo\)/);
  assert.match(/function disegnaVisivo\(\) \{([\s\S]*?)\n  \}/.exec(check)[1], /PC\.revisioneUi\.segnaScheda\(box, ultimo\)/);
});

test('accesso con l\'account della piattaforma: niente password né Sign out, il link per tornarci', () => {
  assert.ok(HTML.indexOf('app/passaggio.js') > 0 && HTML.indexOf('app/passaggio.js') < HTML.indexOf('app/accesso.js'), 'passaggio.js prima di accesso.js');
  ['accesso', 'accesso-form', 'accesso-testo', 'accesso-campo', 'accesso-chiave', 'accesso-errore', 'accesso-entra', 'accesso-riprova'].forEach((id) => assert.ok(HTML.includes(`id="${id}"`), id));
  assert.equal(/accesso-ricorda|btn-esci|Remember on|Sign out|Sign in|team password/i.test(HTML), false);
  assert.match(HTML, /<a [^>]*id="vai-piattaforma"[^>]* href="https:\/\/tgi-availability\.web\.app\/tools"[^>]*>.*TGI Platform<\/a>/);
});

test('la Content-Security-Policy non cambia con il passaggio dalla piattaforma', () => {
  assert.equal(/content="([^"]+)">/.exec(HTML.slice(HTML.indexOf('Content-Security-Policy')))[1], CSP_ATTESA);
});

test('Approve project: riquadro fra visual check e risultati, pulsanti spenti finché check.js non li accende', () => {
  const inizio = HTML.indexOf('id="check-approva"'), risultati = HTML.indexOf('<h2>Results</h2>');
  assert.ok(inizio > HTML.indexOf('id="check-visivo"') && inizio < risultati);
  const riquadro = HTML.slice(inizio, risultati);
  assert.match(riquadro, /<h2>Approve project<\/h2>/);
  assert.match(riquadro, /<button type="button" class="bottone primario" id="btn-approva" disabled>Approve project<\/button>/);
  assert.match(riquadro, /<button type="button" class="bottone" id="btn-salta" disabled>Skip platform validation<\/button>/);
  assert.match(riquadro, /<p [^>]*id="approva-esito" role="status"><\/p>/);
  ['approva-testo', 'approva-avviso'].forEach((id) => assert.ok(riquadro.includes(`id="${id}"`), id));
});

test('controlli non salvati: avviso fuori dai risultati, che si nascondono con la coppia nuova', () => {
  const avviso = HTML.indexOf('<div id="check-non-salvati" role="status" hidden></div>');
  assert.ok(avviso > HTML.indexOf('id="vista-check"') && avviso < HTML.indexOf('id="check-risultati"'));
});

test('Approve project: moduli dopo quelli che usano e prima di check.js', () => {
  const dove = (nome) => HTML.indexOf(`app/${nome}.js?v=36`);
  ['approvazione', 'finestra-piattaforma'].forEach((nome) => {
    ['report', 'revisione', 'passaggio'].forEach((prima) => assert.ok(dove(nome) > dove(prima) && dove(prima) > 0, `${nome} dopo ${prima}`));
    assert.ok(dove(nome) < dove('check'), `${nome} prima di check`);
  });
});

test('Reset statistics: in fondo a Statistics, nascosto finché le statistiche non arrivano, con scelta, password e conferma', () => {
  const inizio = HTML.indexOf('<section class="scheda" id="stat-reset" hidden>'), fine = HTML.indexOf('id="vista-settings"');
  assert.ok(inizio > HTML.indexOf('id="stat-tabella"') && inizio < fine);
  const riquadro = HTML.slice(inizio, fine);
  ['hub', 'vault', 'both'].forEach((n) => assert.match(riquadro, new RegExp(`<input type="radio" name="reset-sistema" id="reset-${n}">\\s*<span id="reset-${n}-testo">`)));
  assert.match(riquadro, /<input type="password" id="reset-password" autocomplete="off">/);
  assert.match(riquadro, /<div id="reset-conferma" hidden>/);
  ['reset-apri', 'reset-domanda', 'reset-si', 'reset-no', 'reset-messaggio'].forEach((id) => assert.ok(riquadro.includes(`id="${id}"`), id));
  assert.ok(HTML.indexOf('app/reset-statistiche.js') > 0 && HTML.indexOf('app/reset-statistiche.js') < HTML.indexOf('app/statistiche.js'));
});

test('Check: prima l\'esito, poi il riassunto', () => {
  const dove = ['id="check-banner"', 'id="check-storico"', 'id="check-riepilogo"', 'id="check-conferme"'].map((x) => HTML.indexOf(x));
  assert.ok(dove.every((n, i) => n > (i ? dove[i - 1] : 0)), dove.join(' '));
});

test('Check: i due file si scelgono anche con la tastiera (campo presente, non nascosto)', () => {
  const campi = HTML.match(/<input type="file"[^>]*>/g) || [];
  assert.equal(campi.length, 2);
  campi.forEach((c) => { assert.match(c, /class="carica-scelta"/); assert.equal(/\shidden/.test(c), false); });
});

test('Results: l\'ordine delle colonne è quello che il telefono etichetta (Expected la settima, Found l\'ottava)', () => {
  const testa = /id="check-tabella">\s*<thead><tr>(.*?)<\/tr>/s.exec(HTML)[1].match(/<th[^>]*>([^<]*)/g).map((t) => t.replace(/<[^>]*>/, ''));
  assert.deepEqual([testa[3], testa[6], testa[7], testa.length], ['ID', 'Expected', 'Found', 8]);
});
