// Visual model only. Nose at z = 0, tail at z = 37, rail tops at y = 0.45
function buildTrain(train, renderer) {
  // small sky-and-ground scene used for reflections
  const envScene = new THREE.Scene();
  const dome = new THREE.SphereGeometry(10, 32, 16), cols = [];
  for (let i = 0; i < dome.attributes.position.count; i++) {
    const y = dome.attributes.position.getY(i) / 10;
    const c = new THREE.Color(y > 0 ? '#e8f2fb' : '#4d5a3a').lerp(new THREE.Color('#4f86c6'), Math.max(0, y));
    cols.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  envScene.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const envMap = new THREE.PMREMGenerator(renderer).fromScene(envScene).texture;

  const std = (color, metalness, roughness, extra) =>
    new THREE.MeshStandardMaterial(Object.assign({ color, metalness, roughness, envMap }, extra));
  const red = std('#b3202c', .35, .28), blue = std('#173a63', .35, .28), cream = std('#eadfc4', .2, .35),
    silver = std('#c3c8ce', .85, .3), dark = std('#23262b', .6, .55), rubber = std('#151618', 0, .9),
    glass = std('#16242f', .9, .06), roof = std('#8a9096', .6, .45), tread = std('#77736d', .8, .35),
    head = std('#ffffff', 0, .2, { emissive: '#fff1c4', emissiveIntensity: 1.5 }),
    tail = std('#ff2020', 0, .3, { emissive: '#ff0000', emissiveIntensity: .9 });

  // parts are collected per material and merged, to keep draw calls low
  function builder(parent) {
    const bins = new Map();
    const add = (geo, m) => {
      if (!bins.has(m)) bins.set(m, []);
      bins.get(m).push(geo.index ? geo.toNonIndexed() : geo);
    };
    return {
      add,
      box: (w, h, d, m, x, y, z) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), m),
      // cylinder lying along the x or z axis
      rod: (r, len, m, x, y, z, axis = 'x', seg = 16) => {
        const g = new THREE.CylinderGeometry(r, r, len, seg);
        axis === 'x' ? g.rotateZ(Math.PI / 2) : axis === 'z' ? g.rotateX(Math.PI / 2) : g;
        add(g.translate(x, y, z), m);
      },
      finish() {
        bins.forEach((list, m) => {
          const geo = new THREE.BufferGeometry();
          ['position', 'normal'].forEach(name => {
            const data = [];
            list.forEach(g => g.attributes[name].array.forEach(v => data.push(v)));
            geo.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
          });
          const mesh = new THREE.Mesh(geo, m);
          mesh.castShadow = mesh.receiveShadow = true;
          parent.add(mesh);
        });
      }
    };
  }
  const b = builder(train);
  const shape = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const extrude = (pts, depth) => new THREE.ExtrudeGeometry(shape(pts),
    { depth, bevelEnabled: true, bevelSize: .08, bevelThickness: .08, bevelSegments: 3 });

  function windowAt(side, y, z, w, h) {
    b.box(.04, h + .14, w + .14, silver, side * 1.44, y, z);
    b.box(.04, h, w, glass, side * 1.465, y, z);
    b.box(.02, .04, w, silver, side * 1.49, y + h * .22, z);
  }
  function door(side, z) {
    b.box(.04, 2.15, 1, dark, side * 1.44, 2.55, z);
    b.box(.04, 2.05, .9, silver, side * 1.465, 2.55, z);
    b.box(.03, .75, .55, glass, side * 1.49, 3, z);
    b.box(.06, .5, .04, dark, side * 1.5, 2.3, z + .32);
    [1.3, .95].forEach(y => b.box(.35, .06, 1, dark, side * 1.35, y, z));
  }

  // Coaches
  [13, 25.5].forEach(z0 => {
    const section = [[-1.35, 1.5], [1.35, 1.5], [1.37, 3.45], [1.15, 3.9], [.6, 4.12], [-.6, 4.12], [-1.15, 3.9], [-1.37, 3.45]];
    b.add(extrude(section, 11.34).translate(0, 0, z0 + .08), blue);
    b.box(2.1, .12, 11, roof, 0, 4.17, z0 + 5.75);
    [3, 8.5].forEach(z => b.box(1.5, .22, 1.8, silver, 0, 4.3, z0 + z));
    [-1, 1].forEach(s => {
      b.box(.03, 1.15, 11.3, cream, s * 1.435, 2.85, z0 + 5.75);
      [1.95, 2.2].forEach(y => b.box(.04, .07, 11.3, red, s * 1.45, y, z0 + 5.75));
      b.box(.08, .08, 11.3, silver, s * 1.4, 3.55, z0 + 5.75);
      for (let i = 0; i < 6; i++) windowAt(s, 2.88, z0 + 2.45 + i * 1.32, 1, .85);
      door(s, z0 + .95);
      door(s, z0 + 10.55);
    });
  });

  // Locomotive with a sloped cab, drawn as a side profile
  const profile = [[.1, 1.45], [11.4, 1.45], [11.4, 3.95], [11, 4.15], [2.5, 4.15], [1.5, 3.8], [.45, 2.7], [.1, 2.3]];
  b.add(extrude(profile.map(p => [-p[0], p[1]]), 2.7).rotateY(Math.PI / 2).translate(-1.35, 0, 0), red);
  const screen = new THREE.BoxGeometry(2.2, 1.25, .06).rotateX(Math.atan2(1.05, 1.1)).translate(0, 3.27, .92);
  b.add(screen, glass);
  b.add(new THREE.BoxGeometry(.08, 1.4, .09).rotateX(Math.atan2(1.05, 1.1)).translate(0, 3.27, .9), dark);
  b.box(2.5, .28, .06, cream, 0, 2.05, -.02);
  [-.85, .85].forEach(x => {
    b.rod(.19, .1, silver, x, 1.75, -.01, 'z');
    b.rod(.14, .14, head, x, 1.75, -.02, 'z');
    b.rod(.08, .14, tail, x * .62, 1.75, -.01, 'z');
    b.rod(.09, .5, dark, x, 1.2, -.1, 'z');
    b.rod(.25, .1, silver, x, 1.2, -.33, 'z');
  });
  b.rod(.12, .12, head, 0, 4.0, 1.9, 'z');
  b.add(extrude([[-1.25, .6], [1.25, .6], [1.4, 1.2], [-1.4, 1.2]], .15).translate(0, 0, .05), dark);
  [-1, 1].forEach(s => {
    b.box(.03, .5, 9, cream, s * 1.44, 2.1, 6.4);
    windowAt(s, 3.25, 2.55, .85, .7);
    door(s, 3.8);
    for (let z = 5.3; z < 10.8; z += .22) b.box(.05, .85, .09, dark, s * 1.44, 3.1, z);
    [5.1, 8, 11].forEach(z => b.box(.05, 1.6, .05, silver, s * 1.45, 2.95, z));
  });
  [4.5, 7, 9.5].forEach(z => {
    b.rod(.75, .14, dark, 0, 4.29, z, 'y', 24);
    b.box(1.4, .03, .08, silver, 0, 4.38, z);
    b.box(.08, .03, 1.4, silver, 0, 4.38, z);
  });
  b.box(.6, .35, .8, dark, 0, 4.35, 11);

  // Underframes, bogies and wheels
  const wheelsets = [];
  [0, 13, 25.5].forEach(z0 => {
    b.box(2.5, .25, 11.3, dark, 0, 1.35, z0 + 5.75);
    [-.65, .65].forEach(x => b.rod(.3, 2.2, dark, x, .95, z0 + 5.75, 'z'));
    b.box(1.6, .5, 1, rubber, 0, .95, z0 + 4.1);
    [2.3, 9.2].forEach(bz => {
      const z = z0 + bz;
      b.box(1.7, .25, .5, dark, 0, 1.12, z);
      [-1.05, 1.05].forEach(x => {
        b.box(.16, .24, 2.7, dark, x, 1.0, z);
        [-.28, .28].forEach(o => b.rod(.13, .36, silver, x * 1.06, .82, z + o, 'y', 10));
        [-.9, .9].forEach(o => b.box(.24, .32, .4, rubber, x, .9, z + o));
      });
      [-.9, .9].forEach(o => {
        const set = new THREE.Group();
        set.position.set(0, .9, z + o);
        train.add(set);
        const w = builder(set);
        w.rod(.08, 1.9, dark, 0, 0, 0);
        [-1, 1].forEach(s => {
          w.rod(.45, .13, tread, s * .81, 0, 0, 'x', 24);
          w.rod(.52, .04, dark, s * .72, 0, 0, 'x', 24);
          w.rod(.3, .15, dark, s * .83, 0, 0);
          w.box(.03, .55, .09, silver, s * .915, 0, 0);
        });
        w.finish();
        wheelsets.push(set);
      });
    });
  });

  // Gangways and couplers between vehicles
  [[11.45, 13.05], [24.45, 25.55]].forEach(([a, c]) => {
    for (let z = a, i = 0; z < c; z += .13, i++) {
      const s = i % 2 ? .12 : 0;
      b.box(1.9 - s, 2.3 - s, .13, rubber, 0, 2.7, z + .065);
    }
    b.rod(.11, c - a + .5, dark, 0, 1.15, (a + c) / 2, 'z');
    b.box(.35, .3, .4, silver, 0, 1.15, (a + c) / 2);
  });

  // Tail end of the last coach
  b.box(1.2, 2.2, .06, silver, 0, 2.65, 37);
  b.box(.7, .8, .08, glass, 0, 3.1, 37);
  [-1.05, 1.05].forEach(x => {
    b.rod(.15, .08, dark, x, 1.8, 37, 'z');
    b.rod(.11, .12, tail, x, 1.8, 37.01, 'z');
  });
  b.finish();

  return { update: pos => wheelsets.forEach(w => w.rotation.x = -pos / .45) };
}
