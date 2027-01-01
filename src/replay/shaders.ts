/** What runs on the phone's graphics chip. Light is worked out in linear colour, then squeezed to what a screen can show. */

const SKY = /* glsl */ `
uniform vec3 uSun, uSunColour, uZenith, uHorizon, uGroundLight, uEye;
uniform float uNight, uHaze, uTime;
const float PI = 3.14159265;
float rnd(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + vec2(1, 1)), f.x), f.y); }
/** The light coming from each direction: this is what everything reflects. */
vec3 sky(vec3 d, float rough) {
  float up = d.z;
  vec3 c = mix(uHorizon, uZenith, pow(clamp(up, 0., 1.), mix(.45, .8, rough)));
  float cloud = smoothstep(.45, .8, noise(d.xy / (abs(up) + .18) * 1.6 + uTime * .01) * .6 + noise(d.xy / (abs(up) + .18) * 4.1) * .4);
  c = mix(c, uHorizon * 1.15 + uSunColour * .05, cloud * .55 * (1. - rough) * smoothstep(0., .2, up));
  c = mix(uGroundLight, c, smoothstep(-.12 - rough * .5, .06 + rough * .5, up));
  return c + uSunColour * pow(max(dot(d, uSun), 0.), mix(420., 10., sqrt(rough))) * mix(3., .12, sqrt(rough)) * smoothstep(-.05, .02, uSun.z);
}
/** How shiny something looks: the usual physically based sums, with Fresnel, roughness and shadowing. */
vec3 shine(vec3 N, vec3 V, vec3 L, vec3 F0, float rough) {
  vec3 H = normalize(V + L);
  float a = rough * rough, a2 = a * a, nh = max(dot(N, H), 0.), nv = max(dot(N, V), .05), nl = max(dot(N, L), 0.);
  float d = nh * nh * (a2 - 1.) + 1., k = (rough + 1.) * (rough + 1.) / 8.;
  float D = a2 / (PI * d * d), G = (nv / (nv * (1. - k) + k)) * (nl / (nl * (1. - k) + k));
  vec3 F = F0 + (1. - F0) * pow(1. - max(dot(H, V), 0.), 5.);
  return D * G * F / (4. * nv * max(nl, .05)) * nl;
}
vec3 film(vec3 c) { c *= .8; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
vec3 haze(vec3 c, float far) { return mix(c, uHorizon, (1. - exp(-far * uHaze)) * .85); }
`;
const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
/** How deep something is, spread evenly over only what this film needs. The map's own range is so long that two walls close together flicker. */
const DEPTH = /* glsl */ `uniform vec2 uRange;\nvec4 deep(vec4 p) { p.z = ((uRange.y + uRange.x) * p.w - 2. * uRange.x * uRange.y) / (uRange.y - uRange.x); return p; }\n`;
const PLACES = /* glsl */ `
/** Places that matter right now: where, how wide, and how strongly they glow. */
uniform vec4 uPlace[6];
uniform vec3 uPlaceColour[6];
vec3 glow(vec2 p, float z, float wave) {
  vec3 c = vec3(0);
  for (int i = 0; i < 6; i++) {
    float far = distance(p, uPlace[i].xy), r = uPlace[i].z;
    if (uPlace[i].w <= 0. || far > r * 1.6) continue;
    float ring = exp(-pow((far + z * .35 - mod(uTime * 26., r * 1.9)) / 5., 2.));
    float stripes = smoothstep(.72, .95, sin((z - uTime * 7.) * .55)) * .55;
    c += uPlaceColour[i] * uPlace[i].w * (ring * 1.5 * wave + (.2 + stripes) * smoothstep(r, r * .25, far));
  }
  return c;
}
`;

export const BUILDING_VERT = `${HEAD}${DEPTH}
layout(location = 0) in vec4 aCorner;
layout(location = 1) in vec2 aKind;
layout(location = 2) in vec3 aFace;
layout(location = 3) in vec4 aColour;
uniform mat4 uView;
uniform float uGrow, uFlip;
uniform vec3 uShadow;
uniform vec2 uShift;
out vec3 vAt; out float vAlong; flat out vec2 vBlock; flat out vec3 vFace; flat out vec4 vColour;
void main() {
  vec3 aAt = aCorner.xyz * .05 + vec3(uShift, 0.);
  vec4 aBlock = vec4(aCorner.w * .05, aKind.x * .05, 0., aKind.y / 65535.);
  // The city rises out of the ground at the very start.
  float rise = clamp(uGrow * 1.9 - aBlock.w * .9, 0., 1.);
  rise = 1. - pow(1. - rise, 3.);
  // Some buildings are mapped twice, one inside the other, so each is a slightly different size.
  aAt += aFace * aBlock.w * .5;
  vec3 p = vec3(aAt.xy, aAt.z * rise);
  vAt = p; vAlong = aBlock.x; vBlock = aBlock.yw; vFace = aFace; vColour = aColour;
  // For a shadow, slide each corner along the sunlight until it meets the ground.
  if (uShadow.z > 0.) p = vec3(p.xy - uShadow.xy * p.z, .05);
  gl_Position = deep(uView * vec4(p.xy, p.z * uFlip, 1.));
}`;

export const SHADOW_FRAG = `${HEAD}uniform vec4 uTint; out vec4 o; void main() { o = uTint; }`;

export const BUILDING_FRAG = `${HEAD}${SKY}${PLACES}
in vec3 vAt; in float vAlong; flat in vec2 vBlock; flat in vec3 vFace; flat in vec4 vColour;
uniform vec2 uTarget;
uniform float uCut, uMirror, uLit;
out vec4 o;
void main() {
  float along = vAlong, high = vBlock.x, seed = vBlock.y, z = vAt.z;
  vec3 N = normalize(vFace), eye = uMirror > 0. ? vec3(uEye.xy, -uEye.z) : uEye, toEye = eye - vAt, V = normalize(toEye);
  float far = length(toEye);
  // Open up the city between the camera and whoever it's watching.
  vec2 line = uTarget - uEye.xy; float t = clamp(dot(vAt.xy - uEye.xy, line) / dot(line, line), 0., 1.);
  float off = distance(vAt.xy, uEye.xy + line * t), open = mix(400., max(uEye.z * (1. - t) * .8 - 2., 2.5), uCut * smoothstep(38., 20., off) * step(t, .995));
  if (z > open) discard;
  // What's left is filled in, like a slice through a model.
  if (dot(N, V) < 0. && N.z < .5) { o = vec4(film(haze(mix(uHorizon, uZenith, .4) * .32 + uSunColour * max(uSun.z, 0.) * .14, far)), 1.); return; }

  // What it's made of: stone, brick, stucco, concrete or glass.
  float kind = fract(seed * 7.13);
  bool glass = high > 45. ? kind < .75 : kind < .06;
  vec3 base = glass ? vec3(.16, .2, .23) : kind < .3 ? vec3(.5, .45, .36) : kind < .52 ? vec3(.44, .33, .21) : kind < .7 ? vec3(.34, .17, .115) : kind < .86 ? vec3(.62, .6, .54) : vec3(.36, .36, .355);
  if (vColour.a > .5 && !glass) base = mix(base, pow(vColour.rgb, vec3(2.2)), .75);
  base *= .86 + .28 * fract(seed * 31.7);
  float rough = .88, metal = 0.; vec3 light = vec3(0);

  if (N.z < .5) {
    // Windows, as a pattern of floors and bays, with reveals that catch the light.
    float floorH = glass ? 3.9 : 3.25, bay = glass ? 1.9 : 2.3 + 1.1 * fract(seed * 13.3);
    vec2 uv = vec2(along / bay, z / floorH), cell = floor(uv), f = fract(uv), px = fwidth(uv);
    vec2 w0 = glass ? vec2(.05, .07) : vec2(.27, .24), w1 = glass ? vec2(.95, .93) : vec2(.73, .8);
    vec2 aa = px * .75 + .012, in2 = smoothstep(w0 - aa, w0 + aa, f) * (1. - smoothstep(w1 - aa, w1 + aa, f));
    float window = in2.x * in2.y * step(floorH * .25, z) * step(z, high - .6), blur = clamp(max(px.x, px.y) * 1.5 - .35, 0., 1.);
    window = mix(window, (w1.x - w0.x) * (w1.y - w0.y), blur);
    vec3 side = vec3(-N.y, N.x, 0.);
    vec2 bevel = (smoothstep(w0 - .07, w0, f) * (1. - smoothstep(w0, w0 + .05, f)) - smoothstep(w1 - .05, w1, f) * (1. - smoothstep(w1, w1 + .07, f))) * (1. - blur);
    vec3 wallN = normalize(N + side * bevel.x * .6 + vec3(0, 0, 1) * bevel.y * .6 + (noise(vec2(along, z) * 5.) - .5) * .12 * side * (1. - blur));
    // Courses of brick or stone, close up.
    float course = smoothstep(.0, .12, abs(fract(z * 3.1) - .5) - .36);
    base *= 1. - .14 * course * (1. - clamp(fwidth(z * 3.1) * 2., 0., 1.));
    // A cornice along the top, and a shop or doorway storey at the bottom.
    base *= mix(1., 1.16, smoothstep(high - 1., high - .7, z));
    // Glass isn't perfectly flat, so each pane leans its own way.
    vec3 paneN = normalize(N + (vec3(rnd(cell + seed), rnd(cell.yx + seed * 3.), rnd(cell + 9. * seed)) - .5) * .05 * (1. - blur));
    N = normalize(mix(wallN, paneN, window));
    base = mix(base, vec3(.045, .055, .065), window); rough = mix(rough, .09, window);
    float on = step(1. - uLit * (glass ? .4 : .4), rnd(cell + floor(seed * 971.)));
    on = mix(on, uLit * .42, blur);
    vec3 lamp = mix(vec3(1., .62, .27), vec3(.85, .92, 1.), step(.8, rnd(cell + 3.)) * .8 + (glass ? .25 : 0.));
    light += lamp * on * window * (.7 + 1.3 * rnd(cell + 5.)) * (glass ? .6 : 1.) * uNight;
    // Shops and street lamps light the bottom of a street at night.
    light += vec3(1., .6, .28) * .2 * uNight * exp(-z / 5.);
  } else {
    // Roofs: lead, slate or gravel, with a few patches.
    base = mix(vec3(.2, .215, .235), base * .6, .4) * (.9 + .2 * noise(vAt.xy * .35 + seed * 40.));
    rough = .8;
  }

  // Corners where little light gets in: at the foot of a wall, and deep in a street.
  float shut = mix(.34, 1., smoothstep(0., 14., z)) * mix(.86, 1., smoothstep(0., high, z));
  if (N.z > .5) shut = 1.;
  vec3 F0 = mix(vec3(.04), base, metal), R = reflect(-V, N);
  float nl = max(dot(N, uSun), 0.) * smoothstep(-.02, .05, uSun.z);
  vec3 F = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - max(dot(N, V), 0.), 5.);
  vec3 c = base * (1. - F) * (sky(N, 1.) * 1.05 * shut + uSunColour * nl * .9);
  c += sky(R, rough) * F * mix(1., 2.2, step(rough, .2)) * shut + shine(N, V, uSun, F0, rough) * uSunColour;
  c += light + glow(vAt.xy, z, 1.);
  c = haze(c, far);
  if (z > open - .7 && uCut > 0. && open < 200.) c = mix(c, vec3(1.), .35);
  if (uMirror > 0.) { c *= vec3(.62, .74, .8); if (z < .3) discard; }
  o = vec4(film(c), 1.);
}`;

export const WATER_VERT = `${HEAD}${DEPTH}
layout(location = 0) in vec2 aAt;
uniform mat4 uView; uniform vec2 uShift;
out vec2 vAt;
void main() { vAt = aAt + uShift; gl_Position = deep(uView * vec4(vAt, .02, 1.)); }`;
export const WATER_FRAG = `${HEAD}${SKY}${PLACES}
in vec2 vAt;
uniform float uOver;
out vec4 o;
float waves(vec2 p) { return noise(p * .11 + uTime * vec2(.16, .07)) * 1.6 + noise(p * .33 - uTime * vec2(.21, -.17)) * .7 + noise(p * .95 + uTime * vec2(-.35, .4)) * .3; }
/** Light focused by ripples: thin bright lines that wander. */
float caustic(vec2 p) {
  float c = 0.; vec2 q = p * .16;
  for (int i = 0; i < 3; i++) { float t = uTime * .5 + float(i) * 2.1; q += vec2(sin(q.y * 1.7 + t), cos(q.x * 1.5 - t)) * .55; c += pow(1. - abs(sin(q.x + q.y * .6 + t * .3)), 9.); }
  return c / 3.;
}
void main() {
  vec3 at = vec3(vAt, 0.), V = normalize(uEye - at); float far = distance(uEye, at);
  float e = 1.2, h = waves(vAt), calm = exp(-far / 2600.);
  vec3 N = normalize(vec3((h - waves(vAt + vec2(e, 0))) * .3 * calm, (h - waves(vAt + vec2(0, e))) * .3 * calm, 1.));
  float fres = .03 + .97 * pow(1. - max(dot(N, V), 0.), 5.);
  vec3 deep = mix(vec3(.035, .1, .125), vec3(.008, .018, .035), uNight);
  vec3 c = deep * (sky(vec3(0, 0, 1), 1.) * 1.6 + uSunColour * max(uSun.z, 0.) * .5) + sky(reflect(-V, N), .12) * (fres + .1);
  vec3 spark = shine(N, V, uSun, vec3(.04), .16) * uSunColour * 1.4;
  spark += uSunColour * caustic(vAt) * .09 * max(uSun.z, 0.) * calm + glow(vAt, 0., 1.) * .7;
  // First the water itself, then, over the top of the reflections, a broken surface.
  float broken = smoothstep(.9, 1.9, h);
  o = uOver > 0. ? vec4(film(haze(c + spark, far)), mix(.34, .82, broken) + (1. - fres) * .12) : vec4(film(haze(c, far)), 1.);
}`;

export const TREE_VERT = `${HEAD}${DEPTH}
layout(location = 0) in vec3 aBall;
layout(location = 1) in vec4 aTree;
uniform mat4 uView; uniform float uGrow, uTime; uniform vec3 uShadow; uniform vec2 uShift;
out vec3 vN, vAt; out float vSeed, vUp;
void main() {
  float s = aTree.w, high = aTree.z * clamp(uGrow * 2. - s, 0., 1.), wide = high * (.36 + .1 * s);
  // Lumpy, so no two are quite the same.
  float lump = 1. + .22 * sin(aBall.x * 7. + s * 40.) * sin(aBall.y * 6. + s * 17.) * sin(aBall.z * 5. + s * 9.);
  vec3 p = vec3(aTree.xy + uShift + aBall.xy * wide * lump, high * .6 + aBall.z * high * .42 * lump);
  p.xy += vec2(sin(uTime * 1.1 + s * 30.), cos(uTime * .9 + s * 20.)) * .18 * max(aBall.z + .4, 0.);
  vN = normalize(aBall); vAt = p; vSeed = s; vUp = aBall.z;
  if (uShadow.z > 0.) p = vec3(p.xy - uShadow.xy * p.z, .05);
  gl_Position = deep(uView * vec4(p, 1.));
}`;
export const TREE_FRAG = `${HEAD}${SKY}${PLACES}
in vec3 vN, vAt; in float vSeed, vUp;
out vec4 o;
void main() {
  vec3 N = normalize(vN + (vec3(noise(vAt.xy * 1.7), noise(vAt.yz * 1.7), noise(vAt.zx * 1.7)) - .5) * 1.1), V = normalize(uEye - vAt);
  vec3 leaf = mix(vec3(.09, .17, .045), vec3(.17, .22, .06), vSeed);
  // Leaves let some light through, so they glow when the sun is behind them, and light wraps round the edge.
  float wrap = max((dot(N, uSun) + .45) / 1.45, 0.), through = pow(max(dot(-V, normalize(uSun + N * .35)), 0.), 3.);
  vec3 c = leaf * (sky(N, 1.) * mix(.45, 1.1, vUp * .5 + .5) + uSunColour * wrap * .8 * smoothstep(-.02, .05, uSun.z)) + vec3(.32, .42, .06) * uSunColour * through * .55 * smoothstep(-.02, .05, uSun.z);
  o = vec4(film(haze(c + glow(vAt.xy, vAt.z, 1.) * .5 + leaf * uNight * .05, distance(uEye, vAt))), 1.);
}`;

/** Flags, and the light that stands over a place. Both are built from one small grid. */
export const SIGN_VERT = `${HEAD}${DEPTH}
layout(location = 0) in vec2 aGrid;
uniform mat4 uView; uniform vec4 uWhere; uniform float uKind, uTime, uBig;
out vec2 vGrid; out vec3 vN, vAt;
void main() {
  vec2 g = aGrid; vec3 p; vec3 n = vec3(0, -1, 0);
  float turn = g.x * 6.2831853;
  if (uKind < .5) { // the pole
    p = vec3(cos(turn) * .45, sin(turn) * .45, g.y * 30.); n = vec3(cos(turn), sin(turn), 0);
  } else if (uKind < 1.5) { // the cloth, rippling more the further it is from the pole
    float w = g.x * 5.5 - uTime * 5., a = g.x * 1.5;
    p = vec3(g.x * 15., sin(w + g.y * .9) * a, 29. - g.y * 9. - g.x * .7 + cos(w * .7) * g.x * .25); n = normalize(vec3(-cos(w + g.y * .9) * a * .36, 1., .12));
  } else if (uKind < 2.5) { // a shaft of light
    p = vec3(cos(turn), sin(turn), 0) * uWhere.w * (1. - g.y * .25); p.z = g.y * 170.; n = vec3(cos(turn), sin(turn), 0);
  } else if (uKind > 3.5) { // the edge of the zone
    p = vec3(cos(turn) * uWhere.w, sin(turn) * uWhere.w, g.y * 55.); n = vec3(cos(turn), sin(turn), 0);
  } else { // a dome
    float up = g.y * 1.5707963; p = vec3(cos(turn) * cos(up), sin(turn) * cos(up), sin(up) * .75) * uWhere.w; n = normalize(p);
  }
  p *= uKind < 1.5 ? uBig : 1.;
  vGrid = g; vN = n; vAt = p + vec3(uWhere.xyz); gl_Position = deep(uView * vec4(vAt, 1.));
}`;
export const SIGN_FRAG = `${HEAD}${SKY}
in vec2 vGrid; in vec3 vN, vAt;
uniform float uKind, uStrength; uniform vec3 uInk;
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vAt);
  if (uKind < 1.5) {
    if (dot(N, V) < 0.) N = -N;
    vec3 base = uKind < .5 ? vec3(.6) : uInk * .62; float rough = uKind < .5 ? .25 : .7;
    // Cloth is thin enough for the sun to shine through from behind.
    float wrap = max((dot(N, uSun) + .5) / 1.5, 0.), through = uKind < .5 ? 0. : max(dot(-N, uSun), 0.) * .8;
    vec3 c = base * (sky(N, 1.) + uSunColour * (wrap + through) * .9) + (uKind < .5 ? shine(N, V, uSun, vec3(.04), rough) * uSunColour : vec3(0)) + base * (.1 + uNight * .9);
    o = vec4(film(c), 1.);
  } else if (uKind < 2.5) {
    float edge = pow(abs(dot(N, V)), 1.6), dust = .7 + .6 * noise(vec2(vGrid.x * 30., vGrid.y * 9. - uTime * .35));
    o = vec4(uInk * edge * pow(1. - vGrid.y, 1.7) * uStrength * dust * .42, 0.);
  } else if (uKind > 3.5) {
    float m = vGrid.y * 55.;
    o = vec4(uInk * (pow(1. - vGrid.y, 2.) * .5 + smoothstep(.9, 1., sin(m * .9 - uTime * 3.)) * .18 * (1. - vGrid.y) + smoothstep(3., 0., m) * .6), 0.);
  } else {
    float rim = pow(1. - abs(dot(N, V)), 2.2), lines = smoothstep(.86, 1., abs(sin(vGrid.y * 30. - uTime * 2.))) * .35;
    o = vec4(uInk * (rim * .6 + lines * .5 + .03) * uStrength, 0.);
  }
}`;
