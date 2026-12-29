// Scenery only: terrain, track, vegetation, mountains and sky
function buildEnvironment(scene, renderer, camera) {
  const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
  const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const noise = (x, z) => Math.sin(x * .061 + z * .023) * .5 + Math.sin(z * .047 - x * .031) * .3 + Math.sin((x + z) * .13) * .2;
  const height = (x, z) => -.1 + smooth((Math.abs(x) - 18) / 45) * (noise(x, z) * 6 + 3);
  const std = o => new THREE.MeshStandardMaterial(Object.assign({ roughness: .9 }, o));

  function texture(size, paint, rx = 1, ry = 1) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    paint(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }
  const speckle = (colors, count, w, h) => (g, s) => {
    g.fillStyle = colors[0];
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < count; i++) {
      g.fillStyle = colors[i % colors.length];
      g.fillRect(rnd(s), rnd(s), rnd(w, 1), rnd(h, 1));
    }
  };
  const leafTex = texture(256, g => {
    for (let i = 0; i < 260; i++) {
      const a = rnd(6.28), r = Math.sqrt(rnd()) * 115;
      g.fillStyle = `hsl(${rnd(115, 75)},${rnd(60, 35)}%,${rnd(42, 18)}%)`;
      g.beginPath();
      g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 13, 6, rnd(6.28), 0, 6.3);
      g.fill();
    }
  });
  const tuftTex = texture(128, g => {
    for (let i = 0; i < 70; i++) {
      const x = rnd(108, 20);
      g.strokeStyle = `hsl(${rnd(105, 65)},45%,${rnd(48, 25)}%)`;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, 128);
      g.quadraticCurveTo(x, 80, x + rnd(20, -20), rnd(90, 15));
      g.stroke();
    }
  });
  const foliage = map => std({ map, alphaTest: .5, side: THREE.DoubleSide, emissive: '#182808' });

  // Joins several geometries into one, so each tree is a single instance
  function merge(parts) {
    const out = new THREE.BufferGeometry();
    const flat = parts.map(p => p.index ? p.toNonIndexed() : p);
    [['position', 3], ['normal', 3], ['uv', 2]].forEach(([name, n]) => {
      const data = [];
      flat.forEach(p => p.attributes[name].array.forEach(v => data.push(v)));
      out.setAttribute(name, new THREE.Float32BufferAttribute(data, n));
    });
    return out;
  }
  function clump(count, spreadX, spreadY, y, size) {
    const list = [];
    for (let i = 0; i < count; i++) {
      const p = new THREE.PlaneGeometry(size, size);
      const a = rnd(6.28), v = rnd(1, -1), r = Math.sqrt(1 - v * v) * rnd(1, .4);
      p.rotateX(rnd(.8, -.8)).rotateY(rnd(6.28));
      p.translate(Math.cos(a) * r * spreadX, y + v * spreadY, Math.sin(a) * r * spreadX);
      list.push(p);
    }
    const g = merge(list);
    // upward normals keep the foliage evenly lit
    const n = g.attributes.normal;
    const q = g.attributes.position, d = new THREE.Vector3();
    for (let i = 0; i < n.count; i++) {
      d.set(q.getX(i) / spreadX, (q.getY(i) - y) / spreadY + .35, q.getZ(i) / spreadX).normalize();
      n.setXYZ(i, d.x, d.y, d.z);
    }
    return g;
  }
  function trunk(h) {
    const list = [new THREE.CylinderGeometry(.18, .42, h, 8).translate(0, h / 2, 0)];
    for (let i = 0; i < 6; i++) {
      const b = new THREE.CylinderGeometry(.05, .14, 2.8, 5).translate(0, 1.4, 0);
      b.rotateZ(rnd(1.1, .6)).rotateY(i * 1.05).translate(0, h * rnd(.95, .55), 0);
      list.push(b);
    }
    return merge(list);
  }
  const bark = std({ map: texture(64, speckle(['#5a4330', '#3e2d20', '#77604a'], 300, 3, 16)) });
  const leafMat = foliage(leafTex);
  const leafDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: .5 });
  const kinds = [
    [trunk(5), clump(150, 3.3, 2.6, 6, 1.35)],   // broad
    [trunk(7), clump(130, 1.9, 4, 7, 1.2)]       // tall
  ];
  const bushGeo = clump(14, 1, .6, .6, 1.3);
  const tuftGeo = merge([0, 1.05, 2.1].map(a => new THREE.PlaneGeometry(1, .7).translate(0, .35, 0).rotateY(a)));
  const tuftMat = foliage(tuftTex);

  // Track materials
  const steel = std({ color: '#8d9096', metalness: .65, roughness: .35 });
  const rust = std({ color: '#5b4234', metalness: .4, roughness: .6 });
  const wood = std({ map: texture(128, speckle(['#4b3526', '#35251a', '#66503c'], 500, 30, 2)) });
  const gravel = ['#8b857c', '#6d675f', '#a9a298', '#565049'];
  const ballast = std({ map: texture(128, speckle(gravel, 1600, 5, 5), .5, .5) });
  const stone = std({ color: '#928b80', flatShading: true });
  const bed = new THREE.Shape([[-2.7, -.15], [-1.8, .17], [1.8, .17], [2.7, -.15]].map(p => new THREE.Vector2(p[0], p[1])));

  const grass = texture(256, speckle(['#b9c2a0', '#8f9c72', '#d6d9b4', '#a39a76', '#7d8c5c'], 5000, 3, 7), 45, 30);
  const ground = std({ map: grass, vertexColors: true });
  const green = new THREE.Color('#d6ecbc'), dry = new THREE.Color('#fff0b8'), dark = new THREE.Color('#a9c296');

  const dummy = new THREE.Object3D();
  function scatter(group, geo, material, count, place, shadow) {
    const m = new THREE.InstancedMesh(geo, material, count);
    for (let i = 0; i < count; i++) {
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      place(dummy, i);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.frustumCulled = false;
    m.castShadow = !!shadow;
    m.receiveShadow = true;
    group.add(m);
    return m;
  }
  // random spot beside the line, standing on the terrain
  const beside = (z0, near, far, lo, hi) => d => {
    const x = (Math.random() < .5 ? -1 : 1) * rnd(far, near), z = z0 - rnd(250);
    d.position.set(x, height(x, z), z);
    d.rotation.y = rnd(6.28);
    d.scale.setScalar(rnd(hi, lo));
  };

  const chunks = [];
  for (let i = 0; i < 24; i++) {
    const group = new THREE.Group(), z0 = 250 - i * 250, mid = z0 - 125;
    scene.add(group);
    chunks.push({ group, mid });

    const land = new THREE.PlaneGeometry(500, 250, 100, 25).rotateX(-Math.PI / 2).translate(0, 0, mid);
    const p = land.attributes.position, colors = [];
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k), c = green.clone();
      p.setY(k, height(x, z));
      c.lerp(dry, smooth(noise(z * .7, x * 1.3))).lerp(dark, smooth(noise(x * 1.9, z * 1.7)));
      colors.push(c.r, c.g, c.b);
    }
    land.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    land.computeVertexNormals();
    const terrain = new THREE.Mesh(land, ground);
    terrain.receiveShadow = true;
    group.add(terrain);

    const bedMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(bed, { depth: 250, bevelEnabled: false }), ballast);
    bedMesh.position.z = z0 - 250;
    bedMesh.receiveShadow = true;
    group.add(bedMesh);
    [-.8, .8].forEach(x => [[.2, .04, .25, rust], [.05, .14, .34, rust], [.1, .06, .42, steel]].forEach(([w, h, y, m]) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(w, h, 250), m);
      rail.position.set(x, y, mid);
      rail.receiveShadow = true;
      group.add(rail);
    }));
    scatter(group, new THREE.BoxGeometry(2.8, .12, .28), wood, 384, (d, k) => d.position.set(0, .17, z0 - k * .651));
    scatter(group, new THREE.BoxGeometry(.34, .05, .18), rust, 1536, (d, k) =>
      d.position.set([-.8, .8][k % 2] + (k % 4 < 2 ? -.04 : .04), .25, z0 - (k >> 2) * .651));
    scatter(group, new THREE.DodecahedronGeometry(.09), stone, 700, d => {
      d.position.set(rnd(2.2, -2.2), .14, z0 - rnd(250));
      d.rotation.set(rnd(3), rnd(3), rnd(3));
      d.scale.setScalar(rnd(1.3, .5));
    });

    kinds.forEach(([wooden, leaves]) => {
      const spots = [];
      for (let k = 0; k < 24; k++) {
        const d = new THREE.Object3D();
        beside(z0, k < 8 ? 15 : 30, k < 8 ? 30 : 140, .7, 1.35)(d);
        spots.push(d);
      }
      const copy = (d, k) => {
        d.position.copy(spots[k].position);
        d.rotation.copy(spots[k].rotation);
        d.scale.copy(spots[k].scale);
      };
      scatter(group, wooden, bark, 24, copy, true);
      scatter(group, leaves, leafMat, 24, copy, true).customDepthMaterial = leafDepth;
    });
    scatter(group, bushGeo, leafMat, 70, beside(z0, 16, 80, .5, 1.5));
    scatter(group, tuftGeo, tuftMat, 500, beside(z0, 3.2, 35, .5, 1.3));
  }

  // Mountains and sky travel with the camera
  const horizon = new THREE.Group();
  scene.add(horizon);
  [[700, 110, '#7f9ab8'], [580, 60, '#62806a']].forEach(([radius, tall, color], layer) => {
    const g = new THREE.CylinderGeometry(radius, radius, 1, 180, 1, true);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      const ridge = .6 + .22 * Math.sin(a * 7 + layer) + .12 * Math.sin(a * 17) + .06 * Math.sin(a * 41);
      p.setY(i, p.getY(i) > 0 ? tall * ridge : -20);
    }
    const shades = [], base = new THREE.Color('#b4c8da'), top = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      const c = base.clone().lerp(top, p.getY(i) > 0 ? .9 : 0);
      shades.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
    horizon.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
  });
  horizon.add(new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 v;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+1.0), f.x), f.y); }
      void main(){
        vec3 d = normalize(v);
        vec3 sky = mix(vec3(0.74,0.83,0.90), vec3(0.22,0.47,0.82), smoothstep(0.0, 0.5, d.y));
        vec2 p = d.xz / (d.y + 0.12) * 1.6;
        float c = n(p)*0.55 + n(p*2.3)*0.27 + n(p*5.1)*0.12 + n(p*11.0)*0.06;
        gl_FragColor = vec4(mix(sky, vec3(1.0), smoothstep(0.5, 0.75, c) * smoothstep(0.02, 0.25, d.y)), 1.0);
      }`
  })));

  scene.background = null;
  scene.fog = new THREE.Fog('#b9cfe0', 100, 560);
  camera.far = 1600;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));

  const look = new THREE.Vector3();
  return {
    materials: { ground, ballast, wood, bark, leaf: leafMat, leafDepth },
    update() {
      camera.getWorldDirection(look);
      horizon.position.set(camera.position.x, 0, camera.position.z);
      // draw nearby chunks, and distant ones only if the camera faces them
      chunks.forEach(c => {
        const d = c.mid - camera.position.z;
        c.group.visible = Math.abs(d) < 260 || (d * look.z > 0 && Math.abs(d) < 620);
      });
    }
  };
}
