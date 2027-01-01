/** One figure turning slowly on the spot, to see a hat from every side. */
import type { Wearing } from '../hats';
import { body, PROP_NUMBERS, props } from './props';
import { limbs } from './scenes';
import { FIGURE_FRAG, FIGURE_VERT, PARTS, PROP_FRAG, PROP_VERT } from './shaders';

export class Turntable {
  wearing: Wearing | null = null;
  chaser = true;
  private gl: WebGL2RenderingContext;
  private programs: WebGLProgram[];
  private shapes: { vao: WebGLVertexArrayObject; n: number }[] = [];
  private where = props().where;
  private on = false;

  /** Throws if the phone can't draw it. */
  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true });
    if (!gl) throw new Error('needs WebGL 2');
    this.gl = gl;
    this.programs = ([[FIGURE_VERT, FIGURE_FRAG], [PROP_VERT, PROP_FRAG]] as const).map(([vert, frag]) => {
      const p = gl.createProgram()!;
      for (const [type, text] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'program');
      return p;
    });
    const buffer = (data: AllowSharedBufferSource, target: number) => { gl.bindBuffer(target, gl.createBuffer()); gl.bufferData(target, data, gl.STATIC_DRAW); };
    const { points, faces } = body(PARTS), person = gl.createVertexArray()!, worn = gl.createVertexArray()!;
    gl.bindVertexArray(person); buffer(points, gl.ARRAY_BUFFER); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); buffer(faces, gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(worn); buffer(props().numbers as Float32Array<ArrayBuffer>, gl.ARRAY_BUFFER);
    for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, PROP_NUMBERS * 4, i * 12); }
    gl.bindVertexArray(null);
    this.shapes = [{ vao: person, n: faces.length }, { vao: worn, n: 0 }];
  }
  start() { if (!this.on) { this.on = true; this.frame(); } }
  stop() { this.on = false; }
  private frame = () => { if (!this.on) return; this.draw(performance.now() / 1000); requestAnimationFrame(this.frame); };

  private draw(t: number) {
    const { gl, canvas, programs, shapes } = this, k = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    // Looking north from a little above, at the head and shoulders. South is towards the camera.
    const eye = [0, 7.4, 3.1], up = 1.52, far = 7.4, lens = 6.4, view = new Float32Array(16);
    const tilt = Math.atan2(eye[2] - up, far), c = Math.cos(tilt), s = Math.sin(tilt), wide = (lens * h) / w;
    // Right is east, up leans away from the camera, and depth is how far north of it.
    const row = (x: number[], i: number) => x.forEach((v, j) => { view[j * 4 + i] = v; });
    const d = [0, -c, -s], above = [0, -s, c], dot = (a: number[]) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
    row([wide, 0, 0, 0], 0); row([...above.map((v) => v * lens), dot(above) * lens], 1); row([...d, dot(d)], 2); row([...d, dot(d)], 3);
    const pose = { lift: 0, spin: 0, roll: 0, tip: 0, squash: 1 + 0.01 * Math.sin(t * 2.2), arms: 0, gait: 0, stride: 0 }, { from, to } = limbs(pose), hat = this.wearing && this.where.get(this.wearing.hat);
    const facing = Math.PI + Math.sin(t * 0.7) * 1.15;
    for (const [i, p] of programs.entries()) {
      if (i && !hat) break;
      gl.useProgram(p);
      const at = (name: string) => gl.getUniformLocation(p, name);
      gl.uniformMatrix4fv(at('uView'), false, view); gl.uniform2f(at('uRange'), 1, 30); gl.uniform3f(at('uEye'), eye[0], eye[1], eye[2]); gl.uniform3f(at('uSun'), -0.45, 0.5, 0.74); gl.uniform1f(at('uNight'), 0); gl.uniform3f(at('uShadow'), 0, 0, 0); gl.uniform1f(at('uTime'), t);
      gl.uniform4f(at('uWhere'), 0, 0, 0, 0); gl.uniform1f(at('uTall'), 2); gl.uniform4f(at('uPose'), facing, 0, 0, pose.squash);
      gl.bindVertexArray(shapes[i].vao);
      if (!i) { gl.uniform4fv(at('uFrom[0]'), from); gl.uniform3fv(at('uTo[0]'), to); }
      else { const n = parseInt(this.wearing!.ink.slice(1), 16); gl.uniform4f(at('uOn'), from[0], from[1], from[2], 0); gl.uniform3f(at('uTint'), ((n >> 16) / 255) ** 2.2, (((n >> 8) & 255) / 255) ** 2.2, ((n & 255) / 255) ** 2.2); gl.uniform1f(at('uSolid'), 1); }
      const ink = this.chaser ? [0.106, 0.247, 0.627] : [0.9, 0.29, 0.04];
      for (const [kind, rim] of [[1, 0.02], [0, 0]]) {
        gl.uniform1f(at('uKind'), kind); gl.uniform1f(at('uRim'), rim);
        if (!i) { const [a, b, e] = kind ? [1, 1, 1] : ink; gl.uniform4f(at('uInk'), a, b, e, 1); gl.drawElements(gl.TRIANGLES, shapes[0].n, gl.UNSIGNED_SHORT, 0); } else gl.drawArrays(gl.TRIANGLES, hat![0], hat![1]);
      }
    }
    gl.bindVertexArray(null);
  }
}
