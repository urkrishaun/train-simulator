// Sunlight, sky light, reflections, shadows, ambient occlusion and anti-aliasing
function setupLighting(renderer, scene, camera, sun) {
  // sky captured into an environment map: sky illumination and reflections
  const sky = new THREE.Scene();
  const dome = new THREE.SphereGeometry(10, 48, 24), cols = [];
  const zenith = new THREE.Color(.12, .27, .62), horizon = new THREE.Color(.62, .72, .82),
    earth = new THREE.Color(.09, .11, .06);
  for (let i = 0; i < dome.attributes.position.count; i++) {
    const y = dome.attributes.position.getY(i) / 10;
    const c = horizon.clone().lerp(y > 0 ? zenith : earth, Math.min(1, Math.abs(y) * (y > 0 ? 1.5 : 5)));
    const x = dome.attributes.position.getX(i), z = dome.attributes.position.getZ(i), a = Math.atan2(x, z);
    if (y > -.05 && y < .1 + .06 * Math.sin(a * 9) * Math.sin(a * 23)) c.setRGB(.05, .085, .035);
    cols.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  sky.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const disc = new THREE.Mesh(new THREE.SphereGeometry(.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.4, 4.4) }));
  disc.position.set(4.6, 7.6, 3);
  sky.add(disc);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(sky, .02).texture;

  // work in linear colour with filmic tone mapping
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const done = new Set();
  const casters = [];
  scene.traverse(o => {
    if (o.isInstancedMesh && o.castShadow) casters.push({ o, z: o.instanceMatrix.array[14] });
    const m = o.material;
    if (!m || m.isShaderMaterial) return;
    const colors = m.vertexColors && o.geometry.attributes.color;
    if (colors && !done.has(colors)) {
      done.add(colors);
      const c = new THREE.Color();
      for (let i = 0; i < colors.count; i++) {
        c.fromBufferAttribute(colors, i).convertSRGBToLinear();
        colors.setXYZ(i, c.r, c.g, c.b);
      }
      colors.needsUpdate = true;
    }
    if (done.has(m)) return;
    done.add(m);
    m.color.convertSRGBToLinear();
    if (m.emissive) m.emissive.convertSRGBToLinear();
    if (m.map) { m.map.encoding = THREE.sRGBEncoding; m.map.needsUpdate = true; }
    if (m.isMeshStandardMaterial) {
      m.envMap = null; // use the shared sky map
      m.envMapIntensity = m.metalness > .5 ? 1 : .45;
    }
    m.needsUpdate = true;
  });

  // warm sun, cool sky fill, soft shadows around the train
  scene.children.filter(o => o.isHemisphereLight).forEach(h => {
    h.color.set('#bcd4f2');
    h.groundColor.set('#5c5138');
    h.intensity = .55;
  });
  sun.color.set('#ffedd0');
  sun.intensity = 2;
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 160 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.0002;
  sun.shadow.normalBias = .06;
  sun.shadow.radius = 2;
  scene.fog.color.set('#b7cbdc');

  const supported = renderer.capabilities.isWebGL2 || renderer.extensions.has('WEBGL_depth_texture');
  const target = new THREE.WebGLRenderTarget(1, 1);
  target.texture.encoding = THREE.sRGBEncoding;
  target.depthTexture = new THREE.DepthTexture(1, 1);
  target.depthTexture.type = THREE.UnsignedIntType;
  const post = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      tColor: { value: target.texture }, tDepth: { value: target.depthTexture },
      texel: { value: new THREE.Vector2() }, near: { value: 0 }, far: { value: 0 },
      focal: { value: 0 }, ao: { value: 1 }
    },
    vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D tColor, tDepth;
      uniform vec2 texel;
      uniform float near, far, focal, ao;
      varying vec2 v;
      float dist(vec2 p){
        float d = texture2D(tDepth, p).x * 2.0 - 1.0;
        return 2.0 * near * far / (far + near - d * (far - near));
      }
      float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
      vec3 at(vec2 o){ return texture2D(tColor, v + o * texel).rgb; }
      vec3 fxaa(){
        vec3 m = at(vec2(0.0));
        float nw = luma(at(vec2(-1.0,-1.0))), ne = luma(at(vec2(1.0,-1.0)));
        float sw = luma(at(vec2(-1.0,1.0))), se = luma(at(vec2(1.0,1.0))), lm = luma(m);
        float lo = min(lm, min(min(nw,ne), min(sw,se))), hi = max(lm, max(max(nw,ne), max(sw,se)));
        vec2 dir = vec2(-((nw+ne)-(sw+se)), (nw+sw)-(ne+se));
        float shrink = max((nw+ne+sw+se) * 0.03125, 0.0078125);
        dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + shrink), -8.0, 8.0);
        vec3 a = 0.5 * (at(dir * -0.1667) + at(dir * 0.1667));
        vec3 b = a * 0.5 + 0.25 * (at(dir * -0.5) + at(dir * 0.5));
        float lb = luma(b);
        return (lb < lo || lb > hi) ? a : b;
      }
      float occlusion(){
        float d = dist(v);
        if (d > 90.0 || ao < 0.5) return 1.0;
        float radius = clamp(0.7 * focal / d, 2.0, 32.0), sum = 0.0;
        float spin = fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453) * 0.8;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.3927 + spin;
          vec2 o = vec2(cos(a), sin(a)) * texel * radius * (0.4 + 0.6 * fract(float(i) * 0.37));
          // compare opposite samples so flat surfaces stay clean
          float w = 0.5 / dist(v + o) + 0.5 / dist(v - o);
          float depth = (w - 1.0 / d) * d * d;
          sum += smoothstep(0.02, 0.3, depth) * (1.0 - smoothstep(0.6, 1.6, depth));
        }
        return 1.0 - 0.6 * (sum / 8.0) * (1.0 - smoothstep(50.0, 90.0, d));
      }
      void main(){
        vec3 c = fxaa() * occlusion();
        c *= 1.0 - 0.18 * dot(v - 0.5, v - 0.5);
        c += (fract(sin(dot(v, vec2(91.7, 47.3))) * 24634.6) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`
  });
  const quad = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post));
  const size = new THREE.Vector2();
  let slow = 0;

  return {
    setAO(on) { post.uniforms.ao.value = on ? 1 : 0; slow = 0; },
    render(dt) {
      // if frames stay slow, drop ambient occlusion and resolution
      slow = dt > .03 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 90 && post.uniforms.ao.value) {
        post.uniforms.ao.value = 0;
      }
      // move the shadow map in whole texels to stop edges shimmering
      const step = 96 / sun.shadow.mapSize.x;
      const shift = Math.round(sun.target.position.z / step) * step - sun.target.position.z;
      sun.position.z += shift;
      sun.target.position.z += shift;
      casters.forEach(c => c.o.castShadow = Math.abs(c.z - camera.position.z) < 140);

      if (!supported || !post.uniforms.ao.value) return renderer.render(scene, camera);
      renderer.getDrawingBufferSize(size);
      if (size.x !== target.width || size.y !== target.height) target.setSize(size.x, size.y);
      const u = post.uniforms;
      u.texel.value.set(1 / size.x, 1 / size.y);
      u.near.value = camera.near;
      u.far.value = camera.far;
      u.focal.value = size.y * camera.projectionMatrix.elements[5] / 2;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(quad, flat);
    }
  };
}
