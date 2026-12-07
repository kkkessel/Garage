(function () {
  'use strict';

  const initial = { yaw: 0.96, pitch: 0.24 };
  const fullTurn = Math.PI * 2;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const unit = vector => {
    const magnitude = Math.hypot(...vector);
    return vector.map(value => value / magnitude);
  };
  const cross = (a, b) => [
    a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0],
  ];

  const projectionVertex = `
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    attribute vec4 aMaterial;
    uniform mat4 uView;
    uniform vec2 uZoom;
    varying vec3 vPoint;
    varying vec3 vNormal;
    varying vec4 vMaterial;
    void main() {
      vPoint = aPosition / 10000.0;
      vNormal = aNormal;
      vMaterial = aMaterial;
      vec4 point = uView * vec4(vPoint, 1.0);
      float perspective = 1.0 - 0.048 * (point.z + 7.6);
      gl_Position = vec4(point.xy * uZoom, -0.095 * point.z - 0.72, perspective);
    }
  `;

  const materialFragment = `
    precision mediump float;
    uniform vec3 uEye;
    uniform vec3 uPaint;
    uniform sampler2D uEnvironment;
    varying vec3 vPoint;
    varying vec3 vNormal;
    varying vec4 vMaterial;

    vec3 studio(vec3 direction, float blur) {
      float latitude = 0.5 - asin(clamp(direction.y, -1.0, 1.0)) * 0.31830989;
      float longitude = atan(direction.z, direction.x) * 0.15915494 + 0.625;
      vec3 encoded = texture2D(uEnvironment, vec2(longitude, latitude), blur).rgb;
      return exp2(encoded * 5.0) - 1.0;
    }

    vec3 linearColor(vec3 color) { return pow(color, vec3(2.2)); }

    float cabinShape(vec3 from, vec3 ray, vec3 center, vec3 axes) {
      vec3 origin = (from - center) / axes;
      vec3 direction = ray / axes;
      float travel = -dot(origin, direction) / dot(direction, direction);
      vec3 closest = origin + max(0.0, travel) * direction;
      return (1.0 - smoothstep(0.77, 1.08, dot(closest, closest))) * step(0.0, travel);
    }

    vec3 interior(vec3 point, vec3 ray) {
      float leftSeat = cabinShape(point, ray, vec3(-.29,.97,-.13), vec3(.175,.22,.11));
      float rightSeat = cabinShape(point, ray, vec3(.29,.97,-.13), vec3(.175,.22,.11));
      float leftRest = cabinShape(point, ray, vec3(-.29,1.165,-.17), vec3(.105,.077,.075));
      float rightRest = cabinShape(point, ray, vec3(.29,1.165,-.17), vec3(.105,.077,.075));
      float seats = max(max(leftSeat, rightSeat), max(leftRest, rightRest));
      float dash = cabinShape(point, ray, vec3(0.0,.889,.565), vec3(.56,.053,.27));
      float wheel = cabinShape(point, ray, vec3(-.32, .98, .42), vec3(.115, .101, .025));
      float rearSeat = cabinShape(point, ray, vec3(0.0,.976,-.83), vec3(.48,.12,.08));
      return vec3(.003,.004,.004) + seats * vec3(.009,.010,.0095)
        + rearSeat * vec3(.007,.008,.008) + dash * .007 - wheel * .002;
    }

    void main() {
      vec3 n = normalize(vNormal);
      vec3 v = normalize(uEye - vPoint);
      vec3 r = reflect(-v, n);
      vec3 key = normalize(vec3(0.35, 0.82, 0.45));
      vec3 fill = normalize(vec3(-0.74, 0.37, -0.46));
      float nDotV = clamp(dot(n, v), 0.0, 1.0);
      float incidence = pow(1.0 - nDotV, 5.0);
      float f = 0.04 + 0.96 * incidence;
      float lit = max(dot(n, key), 0.0);
      float backlight = max(dot(n, fill), 0.0);
      float sky = clamp(n.y * 0.5 + 0.5, 0.0, 1.0);
      float exposure = 0.46 + 0.62 * lit + 0.26 * backlight + 0.19 * sky;
      vec3 base = linearColor(vMaterial.rgb);
      float kind = floor(vMaterial.a * 255.0 + 0.5);
      vec3 color;

      if (kind == 1.0) {
        vec3 pigment = linearColor(uPaint);
        vec3 diffuse = pigment * exposure;
        vec3 env = studio(r, 1.1);
        vec3 flake = pigment * studio(r, 2.8) * (0.22 + 0.12 * sky);
        float bounce = smoothstep(.06,.27,r.y) * (1.0 - smoothstep(.38,.57,r.y));
        color = diffuse + flake + env * (0.035 + 0.24 * f)
          + vec3(.034,.039,.045) * bounce * (.65 + nDotV*.35);
      } else if (kind == 2.0) {
        vec3 transmission = mix(interior(vPoint,-v), base * .45, .55) * (1.0 - f);
        color = transmission + studio(r, .5) * (0.036 + 0.24 * f);
      } else if (kind == 3.0) {
        vec3 env = studio(r, 1.25);
        color = base * (0.31 + 0.45 * lit + 0.55 * env) + env * 0.085;
      } else if (kind == 4.0) {
        color = base * (0.62 + 0.28 * lit + 0.13 * backlight) + studio(r,.9) * (0.058 + 0.15 * f);
      } else if (kind == 5.0) {
        color = base * (0.67 + 0.52 * lit) + studio(r,1.3) * (base * .15 + 0.013 + 0.105 * f);
      } else if (kind == 6.0) {
        color = base * (0.55 + 0.47 * lit + 0.20 * sky) + studio(r,3.8) * (0.006 + 0.022 * f);
      } else {
        color = base * exposure + studio(r, 4.0) * (0.012 + 0.022 * f);
      }
      color *= 1.12;
      vec3 mapped = color / (1.0 + 0.38 * color);
      gl_FragColor = vec4(pow(clamp(mapped, 0.0, 1.0), vec3(0.454545)), 1.0);
    }
  `;

  const shadowVertex = `
    attribute vec3 aPosition;
    attribute vec2 aUV;
    attribute float aStrength;
    uniform mat4 uView;
    uniform vec2 uZoom;
    varying vec2 vUV;
    varying float vStrength;
    void main() {
      vUV = aUV;
      vStrength = aStrength;
      vec4 point = uView * vec4(aPosition, 1.0);
      float perspective = 1.0 - 0.048 * (point.z + 7.6);
      gl_Position = vec4(point.xy * uZoom, -0.095 * point.z - 0.72, perspective);
    }
  `;
  const shadowFragment = `
    precision mediump float;
    varying vec2 vUV;
    varying float vStrength;
    void main() {
      float softness = 1.0 - smoothstep(0.08, 1.0, dot(vUV, vUV));
      gl_FragColor = vec4(0.04, 0.065, 0.12, vStrength * softness);
    }
  `;

  function compile(gl, vertexSource, fragmentSource, names, attributes) {
    const shader = (type, source) => {
      const result = gl.createShader(type);
      gl.shaderSource(result, source);
      gl.compileShader(result);
      if (!gl.getShaderParameter(result, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(result));
      return result;
    };
    const vert = shader(gl.VERTEX_SHADER, vertexSource);
    const frag = shader(gl.FRAGMENT_SHADER, fragmentSource);
    const program = gl.createProgram();
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    for (const [index, name] of attributes.entries()) gl.bindAttribLocation(program, index, name);
    gl.linkProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return { program, uniforms: Object.fromEntries(names.map(name => [name, gl.getUniformLocation(program, name)])) };
  }

  function decode(source) {
    const binary = atob(source);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  let parsedMesh;

  function parseMesh() {
    if (parsedMesh) return parsedMesh;
    const geometry = new DataView(decode(window.GarageSTL).buffer);
    const appearance = decode(window.GarageSurface);
    const triangleCount = geometry.getUint32(80, true);
    const vertexCount = new DataView(appearance.buffer).getUint32(0, true);
    const cornerOffset = 4 + 10 * vertexCount;
    if (geometry.byteLength !== 84 + 50 * triangleCount || appearance.length !== cornerOffset + 6 * triangleCount) {
      throw new Error('Invalid STL geometry or surface data.');
    }
    const indices = new Uint16Array(appearance.buffer, cornerOffset);
    const buffer = new ArrayBuffer(16 * vertexCount);
    const points = new Uint8Array(buffer);
    const coords = new DataView(buffer);
    for (let index = 0; index < vertexCount; index++) {
      const start = 4 + 10 * index;
      points.set(appearance.subarray(start, start + 10), 16 * index + 6);
    }
    const populated = new Uint8Array(vertexCount);
    for (let triangle = 0; triangle < triangleCount; triangle++) {
      const position = 96 + 50 * triangle;
      for (let corner = 0; corner < 3; corner++) {
        const index = indices[3 * triangle + corner];
        if (populated[index]) continue;
        const source = position + 12 * corner;
        const destination = index * 16;
        // The STL is Z-up in millimetres. The renderer is Y-up in metres.
        coords.setInt16(destination, Math.round(geometry.getFloat32(source, true) * 10), true);
        coords.setInt16(destination + 2, Math.round(geometry.getFloat32(source + 8, true) * 10), true);
        coords.setInt16(destination + 4, Math.round(-geometry.getFloat32(source + 4, true) * 10), true);
        populated[index] = 1;
      }
    }
    parsedMesh = { points, indices };
    return parsedMesh;
  }

  function createGraphics(canvas, capture = false) {
    const gl = canvas.getContext('webgl', {
      alpha: true, antialias: true, depth: true, premultipliedAlpha: true,
      preserveDrawingBuffer: capture,
    });
    if (!gl || !window.GarageSTL || !window.GarageSurface || !window.GarageReflections) return null;
    const model = compile(gl, projectionVertex, materialFragment, ['uEye', 'uPaint', 'uView', 'uZoom', 'uEnvironment'],
      ['aPosition', 'aNormal', 'aMaterial']);
    const shadow = compile(gl, shadowVertex, shadowFragment, ['uView', 'uZoom'], ['aPosition', 'aUV', 'aStrength']);
    const mesh = parseMesh();
    const environment = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, environment);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 256, 128, 0, gl.RGB, gl.UNSIGNED_BYTE, decode(window.GarageReflections));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);

    function upload(type, data) {
      const buffer = gl.createBuffer();
      gl.bindBuffer(type, buffer);
      gl.bufferData(type, data, gl.STATIC_DRAW);
      return buffer;
    }

    const points = upload(gl.ARRAY_BUFFER, mesh.points);
    const elements = upload(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    const shadows = [];
    function ellipse(x, z, width, length, strength) {
      for (const [u, v] of [[-1,-1], [1,-1], [-1,1], [-1,1], [1,-1], [1,1]]) {
        shadows.push(x + width*u, 0.001, z + length*v, u, v, strength);
      }
    }
    ellipse(0, -0.014, 1.11, 2.36, 0.27);
    for (const x of [-0.704, 0.704]) {
      for (const z of [-1.246, 1.246]) ellipse(x, z, 0.21, 0.32, 0.37);
    }
    const shadowsBuffer = upload(gl.ARRAY_BUFFER, new Float32Array(shadows));

    function draw(yaw, pitch, paint) {
      const radius = 7.6;
      const eye = [radius * Math.sin(yaw) * Math.cos(pitch), 0.70 + radius * Math.sin(pitch),
        radius * Math.cos(yaw) * Math.cos(pitch)];
      const axis = unit([eye[0], eye[1] - 0.70, eye[2]]);
      const right = unit(cross([0, 1, 0], axis));
      const up = cross(axis, right);
      const view = [
        right[0], up[0], axis[0], 0,
        right[1], up[1], axis[1], 0,
        right[2], up[2], axis[2], 0,
        -dot(right, eye), -dot(up, eye), -dot(axis, eye), 1,
      ];
      const width = Math.max(4.93, canvas.width / canvas.height * 2.47);
      const zoom = [2 / width, 2 * canvas.width / (canvas.height * width)];

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(shadow.program);
      gl.uniformMatrix4fv(shadow.uniforms.uView, false, view);
      gl.uniform2fv(shadow.uniforms.uZoom, zoom);
      gl.bindBuffer(gl.ARRAY_BUFFER, shadowsBuffer);
      gl.enableVertexAttribArray(0);
      gl.enableVertexAttribArray(1);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
      gl.drawArrays(gl.TRIANGLES, 0, shadows.length / 6);

      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(model.program);
      gl.uniformMatrix4fv(model.uniforms.uView, false, view);
      gl.uniform2fv(model.uniforms.uZoom, zoom);
      gl.uniform3fv(model.uniforms.uEye, eye);
      gl.uniform3fv(model.uniforms.uPaint, paint);
      gl.uniform1i(model.uniforms.uEnvironment, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
      gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, 0);
      gl.vertexAttribPointer(1, 3, gl.SHORT, true, 16, 6);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 16, 12);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    }
    return { draw };
  }

  function start(stage, canvas, image) {
    let yaw = initial.yaw;
    let pitch = initial.pitch;
    let color = 'sochi';
    let paint = window.GarageData.colors.sochi.rgb;
    let graphics;
    let frame = 0;
    let active = true;
    let pointer = null;
    let move = null;
    let previousImage = '';
    let width = 0;
    let height = 0;

    function initialize() {
      try {
        graphics = createGraphics(canvas);
      } catch {
        graphics = null;
      }
      canvas.hidden = !graphics;
      image.classList.toggle('visible', !graphics);
      stage.dataset.renderer = graphics ? 'webgl' : 'frames';
      requestDraw();
    }

    function requestDraw() {
      if (!frame && active && !document.hidden) frame = requestAnimationFrame(render);
    }

    function render(time) {
      frame = 0;
      if (!active || document.hidden) return;
      if (move) {
        const progress = clamp((time - move.time) / move.duration, 0, 1);
        const ease = 1 - (1 - progress)**3;
        yaw = move.fromYaw + move.deltaYaw * ease;
        pitch = move.fromPitch + move.deltaPitch * ease;
        if (progress === 1) move = null;
        else requestDraw();
      }
      if (graphics) {
        if (width < 1 || height < 1) return;
        graphics.draw(yaw, pitch, paint);
        return;
      }
      const frames = window.GarageFallback?.[color] || window.GarageFallback?.sochi;
      if (frames?.length) {
        const offset = ((yaw - initial.yaw) % fullTurn + fullTurn) % fullTurn;
        const index = Math.round(offset / fullTurn * frames.length) % frames.length;
        const source = frames[index];
        if (source !== previousImage) {
          image.src = source;
          previousImage = source;
        }
      }
    }

    function resize() {
      if (!active) return;
      const bounds = stage.getBoundingClientRect();
      width = Math.round(bounds.width);
      height = Math.round(bounds.height);
      const ratio = Math.min(window.devicePixelRatio || 1, 1.8);
      const nextWidth = Math.max(1, Math.round(width * ratio));
      const nextHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== nextWidth) canvas.width = nextWidth;
      if (canvas.height !== nextHeight) canvas.height = nextHeight;
      requestDraw();
    }

    function go(nextYaw, nextPitch, duration = 180) {
      if (motion.matches) {
        move = null;
        yaw = nextYaw;
        pitch = nextPitch;
      } else {
        move = { time: performance.now(), duration, fromYaw: yaw, fromPitch: pitch,
          deltaYaw: nextYaw - yaw, deltaPitch: nextPitch - pitch };
      }
      requestDraw();
    }

    stage.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || pointer) return;
      move = null;
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, time: performance.now() };
      stage.setPointerCapture(event.pointerId);
      stage.classList.add('dragging');
    });
    stage.addEventListener('pointermove', event => {
      if (pointer?.id !== event.pointerId) return;
      const distance = event.clientX - pointer.x;
      yaw -= distance * 0.012;
      pitch = clamp(pitch + (event.clientY - pointer.y) * 0.008, 0.075, 0.80);
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.dx = distance;
      pointer.time = performance.now();
      requestDraw();
    });
    function end(event) {
      if (pointer?.id !== event.pointerId) return;
      if (event.type === 'pointerup' && performance.now() - pointer.time < 65 && !motion.matches) {
        const delta = clamp(pointer.dx * -0.018, -0.29, 0.29);
        if (Math.abs(delta) > 0.03) go(yaw + delta, pitch, 200);
      }
      pointer = null;
      stage.classList.remove('dragging');
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(name, end);

    stage.addEventListener('keydown', event => {
      const change = { ArrowLeft: [-0.24, 0], ArrowRight: [0.24, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[event.key];
      if (!change) return;
      event.preventDefault();
      go(yaw + change[0], clamp(pitch + change[1], 0.075, 0.80));
    });
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      graphics = null;
      canvas.hidden = true;
      stage.dataset.renderer = 'frames';
      image.classList.add('visible');
      requestDraw();
    });
    canvas.addEventListener('webglcontextrestored', initialize);
    document.addEventListener('visibilitychange', requestDraw);
    new ResizeObserver(resize).observe(stage);
    initialize();
    resize();

    return {
      setColor(nextColor, nextPaint) {
        color = nextColor;
        paint = nextPaint;
        requestDraw();
      },
      reset() {
        const nearest = initial.yaw + Math.round((yaw - initial.yaw) / fullTurn) * fullTurn;
        go(nearest, initial.pitch, 225);
      },
      setActive(visible) {
        active = visible;
        if (visible) resize();
        else if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
          move = null;
        }
      },
    };
  }

  window.GarageCar = { start, createGraphics, initial };
})();
