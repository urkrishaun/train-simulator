// High-resolution tiling textures with normal maps. Photo textures in /textures override them.
function setupMaterials(renderer, m) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const rnd = (a, b = 0) => b + Math.random() * (a - b);
  function canvas(size, base, paint) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.fillStyle = base;
    g.fillRect(0, 0, size, size);
    paint(g, size);
    return c;
  }
  // draw a shape again across the edges so the tile has no seams
  function wrapped(size, x, y, r, draw) {
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size])
      if (x + dx > -r && x + dx < size + r && y + dy > -r && y + dy < size + r) draw(x + dx, y + dy);
  }
  function normalFrom(c, strength) {
    const s = c.width, src = c.getContext('2d').getImageData(0, 0, s, s).data;
    const out = document.createElement('canvas');
    out.width = out.height = s;
    const g = out.getContext('2d'), img = g.createImageData(s, s);
    const h = (x, y) => src[(((y + s) % s) * s + (x + s) % s) * 4 + 1] / 255;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * strength, ny = (h(x, y + 1) - h(x, y - 1)) * strength;
      const len = Math.hypot(nx, ny, 1);
      img.data.set([(nx / len * .5 + .5) * 255, (ny / len * .5 + .5) * 255, (1 / len * .5 + .5) * 255, 255], (y * s + x) * 4);
    }
    g.putImageData(img, 0, 0);
    return out;
  }
  function apply(material, image, rx, ry, strength, file) {
    const make = source => {
      const t = new THREE.CanvasTexture(source);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      t.anisotropy = aniso;
      return t;
    };
    material.map = make(image);
    material.normalMap = make(normalFrom(image, strength));
    // optional photo textures: textures/<file>.jpg and textures/<file>_normal.jpg
    [['map', '.jpg'], ['normalMap', '_normal.jpg']].forEach(([slot, end]) => {
      new THREE.TextureLoader().load('textures/' + file + end, photo => {
        photo.wrapS = photo.wrapT = THREE.RepeatWrapping;
        photo.repeat.set(rx, ry);
        photo.anisotropy = aniso;
        if (slot === 'map') photo.encoding = THREE.sRGBEncoding;
        material[slot] = photo;
        material.needsUpdate = true;
      }, undefined, () => {});
    });
  }

  // grass over soil: thousands of individual blades
  const grass = canvas(1024, '#8d8a6c', (g, s) => {
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = `hsl(${rnd(48, 30)},${rnd(30, 12)}%,${rnd(58, 32)}%)`;
      wrapped(s, rnd(s), rnd(s), 6, (x, y) => g.fillRect(x, y, rnd(6, 2), rnd(6, 2)));
    }
    for (let i = 0; i < 16000; i++) {
      const a = rnd(6.28), len = rnd(22, 8), bend = rnd(8, -8);
      g.strokeStyle = `hsl(${rnd(100, 58)},${rnd(42, 14)}%,${rnd(78, 45)}%)`;
      g.lineWidth = rnd(2.6, 1);
      wrapped(s, rnd(s), rnd(s), 30, (x, y) => {
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * len / 2 + bend, y + Math.sin(a) * len / 2, x + Math.cos(a) * len, y + Math.sin(a) * len);
        g.stroke();
      });
    }
  });
  apply(m.ground, grass, 125, 62, 2.5, 'ground');

  // angular crushed stone with a lit and a shaded side
  const gravel = canvas(1024, '#453f38', (g, s) => {
    for (let i = 0; i < 3800; i++) {
      const r = rnd(24, 9), light = rnd(66, 30), hue = rnd(40, 20);
      const pts = Array.from({ length: 6 }, (_, k) => [Math.cos(k * 1.047 + rnd(.6)) * r * rnd(1.2, .7), Math.sin(k * 1.047 + rnd(.6)) * r * rnd(1.2, .7)]);
      wrapped(s, rnd(s), rnd(s), 32, (x, y) => {
        const shade = g.createLinearGradient(x - r, y - r, x + r, y + r);
        shade.addColorStop(0, `hsl(${hue},9%,${light + 14}%)`);
        shade.addColorStop(1, `hsl(${hue},9%,${light - 18}%)`);
        g.fillStyle = shade;
        g.beginPath();
        pts.forEach(([px, py]) => g.lineTo(x + px, y + py));
        g.fill();
      });
    }
  });
  apply(m.ballast, gravel, .5, .5, 4, 'gravel');

  const grain = (base, hue, count, long, vertical) => canvas(512, base, (g, s) => {
    for (let i = 0; i < count; i++) {
      g.fillStyle = `hsla(${hue},${rnd(32, 14)}%,${rnd(48, 8)}%,.8)`;
      const w = rnd(long, 20), t = rnd(5, 1);
      wrapped(s, rnd(s), rnd(s), long, (x, y) => g.fillRect(x, y, vertical ? t : w, vertical ? w : t));
    }
  });
  apply(m.wood, grain('#4a3829', 26, 1800, 220, false), 1, 1, 3, 'sleeper');
  apply(m.bark, grain('#55473a', 28, 2200, 110, true), 2, 2, 5, 'bark');

  // a spray of separate leaves, each with a midrib
  const leaves = canvas(512, 'rgba(0,0,0,0)', g => {
    for (let i = 0; i < 230; i++) {
      const a = rnd(6.28), d = Math.sqrt(rnd(1)) * 215, len = rnd(34, 20), light = rnd(42, 18);
      g.save();
      g.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d);
      g.rotate(a + rnd(1, -1));
      g.fillStyle = `hsl(${rnd(108, 70)},${rnd(52, 30)}%,${light}%)`;
      g.beginPath();
      g.moveTo(-len, 0);
      g.quadraticCurveTo(0, -len * .6, len, 0);
      g.quadraticCurveTo(0, len * .6, -len, 0);
      g.fill();
      g.strokeStyle = `hsl(80,35%,${light + 14}%)`;
      g.beginPath();
      g.moveTo(-len, 0);
      g.lineTo(len * .8, 0);
      g.stroke();
      g.restore();
    }
  });
  const leafMap = new THREE.CanvasTexture(leaves);
  leafMap.anisotropy = aniso;
  m.leaf.map = leafMap;
  m.leafDepth.map = leafMap;
}
