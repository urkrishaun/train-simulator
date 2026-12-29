// Homepage, graphics quality and adaptive resolution
function setupMenu({ scene, renderer, camera, sun, lighting, sound }) {
  const css = document.createElement('style');
  css.textContent = `
    #menu{position:fixed;inset:0;z-index:5;display:flex;align-items:center;justify-content:flex-start;padding:5vw;
      background:linear-gradient(90deg,#0f2e2bf2,#0f2e2b99 45%,#0f2e2b00 80%);transition:opacity .6s,visibility .6s;font-family:Georgia,serif;color:#f4ead2}
    #menu.off{opacity:0;visibility:hidden}
    #menu div{max-width:380px}
    #menu h1{font-size:clamp(2.2rem,7vw,3.6rem);line-height:1.05;margin:0 0 12px}
    #menu p{line-height:1.6}
    #menu select,#menu button{font:inherit;padding:12px 16px;border-radius:4px;border:1px solid #f4ead2;background:#0f2e2b;color:#f4ead2}
    #play{display:block;margin:16px 0 0;font-size:1.3rem!important;background:#f4ead2!important;color:#0f2e2b!important;cursor:pointer}
    #bar button{padding:9px 10px}`;
  document.head.appendChild(css);
  const menu = document.createElement('section');
  menu.id = 'menu';
  menu.innerHTML = `<div><h1>Valley Line Railway</h1>
    <p>Drive from Maple to Terminus. Keep to the speed limit, sound the horn at crossings and stop at the red posts.</p>
    <p>Power and brake with the arrow keys or the buttons. Space is the emergency brake.</p>
    <label>Graphics <select id="quality"><option value="0">Smooth</option><option value="1" selected>Balanced</option><option value="2">Detailed</option></select></label>
    <button id="play">Start driving</button></div>`;
  document.body.appendChild(menu);

  let level = 1, scale = 1, total = 0, frames = 0;
  function apply() {
    const shadows = level > 0, size = level === 2 ? 2048 : 1024;
    lighting.setAO(level === 2);
    sun.castShadow = shadows;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    scale = [.8, 1, 1.25][level];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, scale));
  }
  const api = {
    open: true,
    show() { api.open = true; menu.classList.remove('off'); sound.pause(); },
    // lower the resolution when frames are slow, restore it when there is headroom
    tune(dt) {
      total += dt;
      if (++frames < 60) return;
      const average = total / frames, max = [.8, 1, 1.25][level];
      const next = average > .022 ? Math.max(.6, scale - .1) : average < .018 ? Math.min(max, scale + .05) : scale;
      if (next !== scale) renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, scale = next));
      total = frames = 0;
    }
  };
  menu.querySelector('#quality').onchange = e => { level = +e.target.value; apply(); };
  menu.querySelector('#play').onclick = e => {
    api.open = false;
    menu.classList.add('off');
    e.target.textContent = 'Continue driving';
    e.target.blur();
    sound.start();
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) api.show(); });
  apply();
  renderer.compile(scene, camera); // build shaders up front to avoid stutter
  return api;
}
