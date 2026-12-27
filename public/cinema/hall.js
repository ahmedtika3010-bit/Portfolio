// The hall: a dark corridor where every project is a lit screen, drawn in WebGL2 without a library.
// The page scroll moves the camera: 0 is the wide shot, 1..n stops in front of a screen, n + 1 leaves.
//
// The camera never tilts. Placing a screen left, right, up or down in the frame is done by shifting the
// lens, like architectural photography, so vertical edges stay vertical.
(() => {
  'use strict';

  const HEIGHT = 2; // of a screen, in metres
  const LIFT = 0.14; // gap between a screen and the floor
  const SPACING = 3.4;
  const AISLE = [2.65, 2]; // from the middle of the corridor to the middle of a screen: wide and narrow windows
  const ANGLE = 0.6; // how far the screens turn towards the visitor
  const MAX = 12;

  const CAMERA = `
    uniform vec3 u_eye; uniform vec2 u_yaw; uniform vec4 u_lens; // yaw: cos, sin. lens: 1/tanX, 1/tanY, shiftX, shiftY
    vec4 project(vec3 p) {
      vec3 r = p - u_eye;
      float x = r.x * u_yaw.x + r.z * u_yaw.y, z = r.x * u_yaw.y - r.z * u_yaw.x;
      return vec4(x * u_lens.x + u_lens.z * z, r.y * u_lens.y + u_lens.w * z, z - 0.3, z);
    }`;
  const HEAD = '#version 300 es\nprecision highp float;\n';
  const HASH = 'float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }';

  const ROOM_V = `${HEAD}in vec2 a; out vec2 v; void main() { v = a; gl_Position = vec4(a, 0.0, 1.0); }`;
  const ROOM_F = `${HEAD}${HASH}
    in vec2 v; out vec4 o;
    uniform vec3 u_eye, u_ground, u_a, u_b; uniform vec2 u_yaw; uniform vec4 u_lens;
    uniform int u_count; uniform vec4 u_place[${MAX}]; uniform vec4 u_tone[${MAX}]; // place: x, z, half width, side. tone: rgb, power
    uniform float u_glow;
    void main() {
      vec2 tan2 = (v - u_lens.zw) / u_lens.xy;
      float turn = atan(u_yaw.y, u_yaw.x);
      // The light at the end of the corridor, in the two accent colours.
      vec2 far = vec2(atan(tan2.x) + turn, abs(tan2.y));
      float mist = exp(-far.y * 5.5);
      float left = exp(-pow((far.x + 0.17) * 2.3, 2.0)), right = exp(-pow((far.x - 0.2) * 2.3, 2.0));
      vec3 light = u_a * left + u_b * right;
      vec3 col = u_ground + (1.0 - exp(-light * (mist * 0.72 + exp(-dot(far * vec2(1.6, 3.4), far * vec2(1.6, 3.4)) * 5.0) * 1.05) * u_glow)) * 0.92;
      if (tan2.y < 0.0) {
        vec3 dir = vec3(u_yaw.y + tan2.x * u_yaw.x, tan2.y, -u_yaw.x + tan2.x * u_yaw.y);
        vec3 hit = u_eye + dir * (-u_eye.y / tan2.y);
        float away = distance(hit.xz, u_eye.xz);
        vec3 pool = vec3(0.0);
        for (int i = 0; i < u_count; i++) {
          vec4 s = u_place[i];
          vec2 axis = vec2(cos(s.w), sin(s.w));
          vec2 d = hit.xz - s.xy;
          float along = clamp(dot(d, axis), -s.z, s.z);
          float dist = length(d - axis * along);
          float front = 0.35 + 0.65 * smoothstep(-0.5, 0.6, dot(d, vec2(-axis.y, axis.x)));
          pool += u_tone[i].rgb * u_tone[i].a * front * exp(-dist * 1.25) * 0.55;
        }
        // Large polished slabs; the joints catch the light and give the walk its pace.
        vec2 slab = hit.xz / 1.7;
        vec2 line = abs(fract(slab) - 0.5), w = max(fwidth(slab), vec2(1e-4));
        float joint = 1.0 - min(smoothstep(0.0, 1.6, (0.5 - line.x) / w.x), smoothstep(0.0, 1.6, (0.5 - line.y) / w.y));
        float haze = exp(-away * 0.1);
        float grain = 0.86 + 0.28 * hash(floor(hit.xz * 46.0));
        // The floor mirrors that light: whole at the horizon, fading towards the visitor.
        col = mix(u_ground * 0.72, col, exp(tan2.y * 7.0)) + pool * mix(1.0, grain, haze) * haze;
        col += (vec3(0.055) + pool * 0.75) * joint * haze * 0.6;
      }
      col += (hash(gl_FragCoord.xy) - 0.5) / 110.0; // dither, no banding
      o = vec4(col, 1.0);
    }`;

  const SCREEN_V = `${HEAD}${CAMERA}
    in vec2 a; out vec2 v; out float v_deep;
    uniform vec4 u_at; uniform vec2 u_size; uniform float u_pad, u_mirror; // at: x, z, angle, bottom
    void main() {
      v = a * (u_size + u_pad * 2.0);
      float y = u_at.w + u_size.y * 0.5 + v.y;
      vec3 p = vec3(u_at.x + cos(u_at.z) * v.x, u_mirror > 0.5 ? -y : y, u_at.y + sin(u_at.z) * v.x);
      gl_Position = project(p);
      v_deep = gl_Position.w;
    }`;
  const SCREEN_F = `${HEAD}${HASH}
    in vec2 v; in float v_deep; out vec4 o;
    uniform sampler2D u_tex; uniform vec2 u_size; uniform vec3 u_color, u_haze;
    uniform float u_on, u_soft, u_mirror, u_halo, u_dim;
    float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
    void main() {
      float d = box(v, u_size * 0.5, 0.075);
      float fog = exp(-pow(max(v_deep - 2.0, 0.0) * 0.056, 2.0));
      if (u_halo > 0.5) { // the light a screen throws on the air around it
        float g = exp(-max(d, 0.0) * 3.2) * smoothstep(1.3, 0.0, d);
        o = vec4(u_color * g * 0.34 * u_on * fog * u_dim, 0.0);
        return;
      }
      float edge = max(fwidth(d), 0.001) * (1.0 + u_soft * 2.2);
      float a = smoothstep(edge * 0.5, -edge * 0.5, d);
      if (a <= 0.0) discard;
      vec2 uv = v / u_size + 0.5; uv.y = 1.0 - uv.y;
      float up = v.y + u_size.y * 0.5, soft = u_soft;
      if (u_mirror > 0.5) {
        soft = max(soft, 1.2 + up * 2.2);
        uv.x += (hash(floor(vec2(up * 70.0, 3.0))) - 0.5) * 0.002 * (0.4 + up);
      }
      vec2 px = exp2(soft) / vec2(textureSize(u_tex, 0));
      vec3 c = soft < 0.15 ? texture(u_tex, uv).rgb : (
        texture(u_tex, uv, soft).rgb * 2.0 +
        texture(u_tex, uv + px * vec2(0.7, 0.4), soft).rgb + texture(u_tex, uv + px * vec2(-0.4, 0.7), soft).rgb +
        texture(u_tex, uv + px * vec2(-0.7, -0.4), soft).rgb + texture(u_tex, uv + px * vec2(0.4, -0.7), soft).rgb) / 6.0;
      c = mix(vec3(0.025, 0.03, 0.055), c, u_on) * u_dim;
      c += u_color * smoothstep(-0.02, 0.0, d) * (0.25 + 0.5 * u_on); // lit rim
      c = mix(u_haze, c, fog); // distance takes the picture first, the shape only at the very end
      a *= smoothstep(0.0, 0.4, fog);
      if (u_mirror > 0.5) a *= 0.5 * exp(-up * 1.35);
      o = vec4(c * a, a);
    }`;

  const DUST_V = `${HEAD}${CAMERA}
    in vec3 a; uniform float u_time, u_px; out float v_a;
    void main() {
      vec3 p = a; p.z = u_eye.z - mod(a.z + u_eye.z, 16.0);
      p.x += sin(u_time * 0.13 + a.z * 7.0) * 0.4; p.y += sin(u_time * 0.17 + a.x * 5.0) * 0.18;
      gl_Position = project(p);
      float z = max(gl_Position.w, 0.3);
      gl_PointSize = clamp(u_px * 0.02 / z, 1.0, 9.0);
      v_a = smoothstep(0.4, 2.0, z) * smoothstep(16.0, 8.0, z);
    }`;
  const DUST_F = `${HEAD}in float v_a; out vec4 o; uniform vec3 u_color;
    void main() { float d = length(gl_PointCoord - 0.5); o = vec4(u_color * smoothstep(0.5, 0.0, d) * v_a * 0.3, 0.0); }`;

  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  // screens: [{ name, image }], the first `stops` of them get a stop. Returns null without WebGL2.
  window.createHall = function createHall(canvas, { screens, stops, accents, still, onTone, onLost }) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    const program = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(p, s);
      }
      gl.bindAttribLocation(p, 0, 'a');
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const log = gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n') || gl.getProgramInfoLog(p);
        console.warn('Hall:', log);
        return null;
      }
      const at = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(p, i);
        at[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
      }
      return { p, at };
    };
    const room = program(ROOM_V, ROOM_F), pane = program(SCREEN_V, SCREEN_F), dust = program(DUST_V, DUST_F);
    if (!room || !pane || !dust) return null;

    const shape = (size, values) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
      return vao;
    };
    const full = shape(2, [-1, -1, 1, -1, -1, 1, 1, 1]);
    const quad = shape(2, [-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
    const MOTES = innerWidth < 700 ? 60 : 130;
    const motes = shape(3, Array.from({ length: MOTES }, () => [(Math.random() - 0.5) * 9, Math.random() * 3.2, Math.random() * 16]).flat());
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // premultiplied; alpha 0 adds light
    gl.disable(gl.DEPTH_TEST);

    const [accentA, accentB] = accents.map(rgb);
    const ground = rgb('#05070f');
    const haze = ground.map((v, k) => v + (accentA[k] + accentB[k]) * 0.07);

    // ---------------------------------------------------------- screens ----

    const items = screens.slice(0, MAX).map((screen, i) => {
      const side = i % 2 ? -1 : 1;
      return { ...screen, i, side, x: side * AISLE[0], z: -i * SPACING, angle: side * ANGLE, width: HEIGHT * 1.6, on: 0, lit: 0, tone: i % 2 ? accentB : accentA, texture: null };
    });
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    const longest = innerWidth < 700 ? 1024 : 1600;

    function upload(item, source, width, height) {
      item.texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, item.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      item.width = HEIGHT * clamp(width / height, 1.2, 2.1);
      item.lit = performance.now();
      wake();
    }

    // No picture, or its host refuses to share it: a screen with the name on the accent gradient.
    function poster(item) {
      const c = document.createElement('canvas');
      [c.width, c.height] = [1280, 800];
      const ctx = c.getContext('2d');
      const fill = ctx.createLinearGradient(0, 0, 1280, 800);
      fill.addColorStop(0, accents[0]);
      fill.addColorStop(1, accents[1]);
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, 1280, 800);
      ctx.fillStyle = '#05070f';
      ctx.textAlign = 'center';
      ctx.font = '700 104px Archivo, sans-serif';
      ctx.fillText(item.name, 640, 435, 1120);
      upload(item, c, 1280, 800);
    }

    async function load(item) {
      if (!item.image) return poster(item);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.src = item.image;
      try {
        await img.decode();
        const k = Math.min(1, longest / img.naturalWidth);
        // Browsers that cannot resize here take the picture as it is.
        const bitmap = await createImageBitmap(img, { resizeWidth: Math.round(img.naturalWidth * k), resizeHeight: Math.round(img.naturalHeight * k), resizeQuality: 'high' }).catch(() => null);
        const tone = onTone?.(item.i, img);
        if (tone) item.tone = tone;
        upload(item, bitmap ?? img, img.naturalWidth, img.naturalHeight);
        bitmap?.close();
      } catch {
        poster(item);
      }
    }
    // The nearest two first, then the rest one by one, so the hall lights up from the front.
    (async () => {
      await Promise.all(items.slice(0, 2).map(load));
      for (let i = 2; i < items.length; i += 2) await Promise.all(items.slice(i, i + 2).map(load));
    })();

    // ----------------------------------------------------------- camera ----

    let W = 1, H = 1, tanX = 0.6, tanY = 0.36, narrow = false;
    function resize() {
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (box.width * box.height)));
      W = canvas.width = Math.round(box.width * ratio);
      H = canvas.height = Math.round(box.height * ratio);
      const aspect = W / H;
      narrow = aspect < 0.95;
      items.forEach((s) => { s.x = s.side * AISLE[narrow ? 1 : 0]; });
      tanY = Math.tan(0.36);
      tanX = tanY * aspect;
      if (tanX < 0.44) { tanX = 0.44; tanY = tanX / aspect; }
      wake();
    }

    const eyeY = 1.3;
    function wide() {
      return { x: 0, z: narrow ? 5.6 : 6.4, yaw: 0, sx: 0, sy: narrow ? -0.46 : -0.4 - clamp(1 - innerHeight / 780) * 0.45, focus: 7, soft: 0.05, near: -1 };
    }
    function stop(i, u) { // u: -1..1 while passing, for the slow push
      const s = items[i];
      const share = narrow ? 0.9 : 0.53;
      const far = Math.max(s.width / (2 * share * tanX), HEIGHT / (2 * (narrow ? 0.5 : 0.64) * tanY)) * (1 - u * 0.05) * (1 - dive * 0.42);
      const yaw = s.angle * 0.74;
      const side = Math.sign(s.angle);
      const lift = (LIFT + HEIGHT / 2 - eyeY) / (far * tanY);
      return { x: s.x - Math.sin(yaw) * far, z: s.z + Math.cos(yaw) * far, yaw, sx: narrow ? 0 : side * 0.4 * (1 - dive), sy: (narrow ? 0.36 : 0.05) * (1 - dive) - lift, focus: far, soft: 0.42, near: i };
    }
    function leave() {
      return { x: 0, z: -(items.length - 1) * SPACING - 1.5, yaw: 0, sx: 0, sy: -0.1, focus: 8, soft: 0.05, near: -1 };
    }
    function poseAt(p) {
      const i = Math.floor(p), f = p - i;
      const at = (n, u) => (n <= 0 ? wide() : n > stops ? leave() : stop(n - 1, u));
      const a = at(i, f), b = at(i + 1, f - 1);
      const t = i === 0 ? smooth(0, 0.86, f) : i === stops ? smooth(0.16, 1, f) ** 1.3 : smooth(0.17, 0.83, f);
      const pose = {};
      for (const k of ['x', 'z', 'yaw', 'sx', 'sy', 'focus', 'soft']) pose[k] = mix(a[k], b[k], t);
      pose.near = t < 0.5 ? a.near : b.near;
      pose.calm = Math.abs(t - 0.5) * 2;
      return pose;
    }

    // ------------------------------------------------------------- draw ----

    let progress = 0, shown = 0, dive = 0, diveTo = 0;
    let px = 0, py = 0, tx = 0, ty = 0; // pointer, eased and aimed
    let running = false, visible = true, last = 0, born = 0, lens = null;

    function lensAt(now) {
      const pose = poseAt(shown);
      const arrive = still ? 0 : (1 - smooth(0, 2600, now - born)) * 2.4 * (1 - clamp(shown));
      const sway = still ? 0 : 1;
      return { ...pose, x: pose.x + px * 0.32 * (1 - dive), z: pose.z + arrive, yaw: pose.yaw - px * 0.03, y: eyeY + py * -0.12 * sway + Math.sin(now * 0.0006) * 0.012 * sway };
    }

    const project = (x, y, z) => { // the same camera as the shader, for hit tests
      const [dx, dy, dz] = [x - lens.x, y - lens.y, z - lens.z];
      const [c, s] = [Math.cos(lens.yaw), Math.sin(lens.yaw)];
      const deep = dx * s - dz * c;
      return deep < 0.3 ? null : [((dx * c + dz * s) / tanX / deep + lens.sx) * 0.5 + 0.5, 0.5 - (dy / tanY / deep + lens.sy) * 0.5];
    };

    function frame(now) {
      if (!running) return;
      const dt = Math.min(50, now - last) || 16;
      last = now;
      if (!born) born = now;
      const ease = (rate) => (still ? 1 : 1 - Math.exp(-dt * rate));
      shown += (progress - shown) * ease(0.0075);
      if (Math.abs(progress - shown) < 0.0004) shown = progress;
      dive += (diveTo - dive) * ease(0.009);
      px += (tx - px) * ease(0.004);
      py += (ty - py) * ease(0.004);
      lens = lensAt(now);

      let settling = false;
      for (const s of items) {
        if (!s.lit) continue;
        s.on = still ? 1 : smooth(0, 1100, now - Math.max(s.lit, born + 250 + s.i * 150));
        if (s.on < 1) settling = true;
      }

      gl.viewport(0, 0, W, H);
      const camera = ({ p, at }) => {
        gl.useProgram(p);
        gl.uniform3f(at.u_eye, lens.x, lens.y, lens.z);
        gl.uniform2f(at.u_yaw, Math.cos(lens.yaw), Math.sin(lens.yaw));
        gl.uniform4f(at.u_lens, 1 / tanX, 1 / tanY, lens.sx, lens.sy);
        return at;
      };

      let at = camera(room);
      gl.bindVertexArray(full);
      gl.uniform3fv(at.u_ground, ground);
      gl.uniform3fv(at.u_a, accentA);
      gl.uniform3fv(at.u_b, accentB);
      gl.uniform1f(at.u_glow, 1 + smooth(stops + 0.2, stops + 1, shown) * 0.35);
      gl.uniform1i(at.u_count, items.length);
      const weight = (s) => (lens.near < 0 || s.i === lens.near ? 1 : mix(1, 0.3, lens.calm));
      gl.uniform4fv(at.u_place, items.flatMap((s) => [s.x, s.z, s.width / 2, s.angle]));
      gl.uniform4fv(at.u_tone, items.flatMap((s) => [...s.tone, s.on * weight(s)]));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      at = camera(pane);
      gl.bindVertexArray(quad);
      gl.uniform1i(at.u_tex, 0);
      gl.uniform3fv(at.u_haze, haze);
      const ahead = items
        .map((s) => ({ s, deep: (s.x - lens.x) * Math.sin(lens.yaw) - (s.z - lens.z) * Math.cos(lens.yaw) }))
        .filter(({ s, deep }) => s.texture && deep > -1.5 && deep < 42)
        .sort((a, b) => b.deep - a.deep);
      const draw = (mirror, halo) => {
        for (const { s, deep } of ahead) {
          gl.bindTexture(gl.TEXTURE_2D, s.texture);
          gl.uniform4f(at.u_at, s.x, s.z, s.angle, LIFT);
          gl.uniform2f(at.u_size, s.width, HEIGHT);
          gl.uniform1f(at.u_pad, halo ? 1.3 : 0.02);
          gl.uniform1f(at.u_mirror, mirror);
          gl.uniform1f(at.u_halo, halo);
          gl.uniform3fv(at.u_color, s.tone);
          gl.uniform1f(at.u_on, s.on);
          gl.uniform1f(at.u_dim, weight(s));
          gl.uniform1f(at.u_soft, s.i === lens.near && lens.calm > 0.9 ? 0 : clamp(Math.abs(deep - lens.focus) * lens.soft - 0.25, 0, 3));
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
      };
      draw(1, 0);
      draw(0, 1);
      draw(0, 0);

      if (!still) {
        at = camera(dust);
        gl.bindVertexArray(motes);
        gl.uniform1f(at.u_time, now / 1000);
        gl.uniform1f(at.u_px, H / tanY);
        gl.uniform3f(at.u_color, 0.75, 0.82, 1);
        gl.drawArrays(gl.POINTS, 0, MOTES);
      }

      if (still && !settling) { running = false; return; }
      requestAnimationFrame(frame);
    }
    function wake() {
      if (running || !visible || document.hidden) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }

    new ResizeObserver(resize).observe(canvas);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); else running = false; }).observe(canvas);
    document.addEventListener('visibilitychange', () => { if (document.hidden) running = false; else wake(); });
    canvas.addEventListener('webglcontextlost', () => { running = false; visible = false; onLost?.(); });
    resize();

    return {
      get shown() { return shown; },
      go(p) { progress = p; wake(); },
      dive(on) { diveTo = on ? 1 : 0; wake(); },
      aim(x, y) { tx = x; ty = y; },
      // Which screen is under this point of the canvas (0..1)?
      pick(x, y) {
        if (!lens) return -1;
        let best = -1, near = Infinity;
        for (const s of items) {
          const [c, n] = [Math.cos(s.angle) * s.width / 2, Math.sin(s.angle) * s.width / 2];
          const corners = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([k, up]) => project(s.x + c * k, LIFT + HEIGHT * up, s.z + n * k));
          if (corners.includes(null)) continue;
          const inside = corners.every(([ax, ay], k) => { const [bx, by] = corners[(k + 1) % 4]; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) <= 0; });
          const deep = (s.x - lens.x) * Math.sin(lens.yaw) - (s.z - lens.z) * Math.cos(lens.yaw);
          if (inside && deep < near) { near = deep; best = s.i; }
        }
        return best;
      },
    };
  };
})();
