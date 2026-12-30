// Elementi di pagina finti per provare gli script dell'interfaccia in Node: solo quello che usano davvero.
// textContent mette insieme i figli, come nel browser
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

module.exports = { nodo, pulsanti };
