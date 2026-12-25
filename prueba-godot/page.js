// Lo que la página hace por el juego en el móvil: pantalla completa siempre que
// esté en horizontal, y la ayuda de una sola vez para el iPhone, que no la
// permite. Se hace aquí y no en Godot porque el navegador solo la concede dentro
// del propio toque o del propio giro. Pruebas: tools/godot/tests/page.test.mjs.
window.carlPage = (function () {
  'use strict';
  const HINT = 'carl-iphone-hint', doc = window.document, root = doc.documentElement, turn = window.screen.orientation;
  const request = root.requestFullscreen || root.webkitRequestFullscreen, exit = doc.exitFullscreen || doc.webkitExitFullscreen;
  const matches = (query) => window.matchMedia(query).matches;
  let isAsking = false, isHintSeen = false;

  /** Móvil o tableta: se maneja con el dedo. Un portátil táctil tiene ratón. */
  const isHandheld = () => window.navigator.maxTouchPoints > 0 && matches('(pointer: coarse)');
  const isLandscape = () => (turn && turn.type ? turn.type.startsWith('landscape') : matches('(orientation: landscape)'));
  const isInstalled = () => window.navigator.standalone === true || matches('(display-mode: standalone)') || matches('(display-mode: fullscreen)');
  const element = () => doc.fullscreenElement || doc.webkitFullscreenElement;

  /** Los nombres antiguos no devuelven promesa, y una negativa puede ser un error. */
  function attempt(action) {
    try { return Promise.resolve(action()).then(() => true, () => false); } catch { return Promise.resolve(false); }
  }

  function enter() {
    if (isAsking || !request || !isHandheld() || !isLandscape() || element() || isInstalled()) return;
    isAsking = true;
    attempt(() => request.call(root, { navigationUI: 'hide' })).then((entered) => {
      isAsking = false;
      if (!entered) return; // se volverá a pedir al siguiente toque
      // Fijada en horizontal, girar el móvil ya no gira el juego. Si no se puede
      // fijar, en vertical se sale.
      attempt(() => { if (!turn || !turn.lock) throw new Error('sin lock'); return turn.lock('landscape'); }).then(leaveIfPortrait);
    });
  }

  function leaveIfPortrait() {
    if (isHandheld() && element() && !isLandscape()) attempt(() => exit.call(doc));
  }

  // Al levantar el último dedo: cambiar de tamaño con otro puesto movería el
  // joystick. No se detiene el evento: el toque llega también al juego.
  window.addEventListener('touchend', (event) => { if (event.touches.length === 0) enter(); }, { capture: true, passive: true });
  const onTurn = () => { if (isLandscape()) enter(); else leaveIfPortrait(); };
  if (turn && turn.addEventListener) turn.addEventListener('change', onTurn);
  else window.addEventListener('orientationchange', onTurn);

  /** ¿Es un iPhone sin pantalla completa al que aún no se le ha explicado? */
  function needsHint() {
    if (request || isInstalled() || !/iPhone|iPod/.test(window.navigator.userAgent) || isHintSeen) return false;
    try { return window.localStorage.getItem(HINT) === null; } catch { return true; }
  }
  function hintSeen() {
    isHintSeen = true;
    try { window.localStorage.setItem(HINT, '1'); } catch { /* con el almacén bloqueado, hasta la próxima visita */ }
  }

  /** Lo que tapan la muesca y la barra del sistema, en píxeles de la página: «izquierda arriba derecha abajo». */
  function insets() {
    const style = window.getComputedStyle(doc.getElementById('safe-area'));
    return ['Left', 'Top', 'Right', 'Bottom'].map((side) => parseFloat(style['padding' + side]) || 0).join(' ');
  }
  return { isHandheld, needsHint, hintSeen, insets };
}());
