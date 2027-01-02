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
/** Everything outside the zone is red: its middle, and how wide it is, or 0 if there isn't one. */
uniform vec3 uZone; uniform float uRed;
vec3 outside(vec3 c, vec2 p) { if (uZone.z <= 0.) return c; float k = smoothstep(-3., 9., distance(p, uZone.xy) - uZone.z) * uRed; return mix(c, vec3(.95, .07, .05) * (.16 + dot(c, vec3(.45))), k); }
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
// Which way it's turned, how much bigger it is, and how high up. Only bus stops and buses use this.
uniform vec4 uTurn;
out vec3 vAt; out float vAlong; flat out vec2 vBlock; flat out vec3 vFace; flat out vec4 vColour;
void main() {
  mat2 spin = mat2(uTurn.x, uTurn.y, -uTurn.y, uTurn.x);
  vec3 aAt = aCorner.xyz * .05 * uTurn.z;
  aAt = vec3(spin * aAt.xy + uShift, aAt.z + uTurn.w);
  vec4 aBlock = vec4(aCorner.w * .05, aKind.x * .05, 0., aKind.y / 65535.);
  // The city rises out of the ground at the very start.
  float rise = clamp(uGrow * 1.9 - aBlock.w * .9, 0., 1.);
  rise = 1. - pow(1. - rise, 3.);
  // Some buildings are mapped twice, one inside the other, so each is a slightly different size.
  aAt += aFace * aBlock.w * .5;
  vec3 p = vec3(aAt.xy, aAt.z * rise);
  vAt = p; vAlong = aBlock.x; vBlock = aBlock.yw; vFace = vec3(spin * aFace.xy, aFace.z); vColour = aColour;
  // For a shadow, slide each corner along the sunlight until it meets the ground.
  if (uShadow.z > 0.) p = vec3(p.xy - uShadow.xy * p.z, .05);
  gl_Position = deep(uView * vec4(p.xy, p.z * uFlip, 1.));
}`;

export const SHADOW_FRAG = `${HEAD}uniform vec4 uTint; out vec4 o; void main() { o = uTint; }`;

export const BUILDING_FRAG = `${HEAD}${SKY}${PLACES}
in vec3 vAt; in float vAlong; flat in vec2 vBlock; flat in vec3 vFace; flat in vec4 vColour;
uniform vec4 uWho[4];
uniform float uMirror, uLit, uGap;
out vec4 o;
void main() {
  float along = vAlong, high = vBlock.x, seed = vBlock.y, z = vAt.z;
  vec3 N = normalize(vFace), eye = uMirror > 0. ? vec3(uEye.xy, -uEye.z) : uEye, toEye = eye - vAt, V = normalize(toEye);
  float far = length(toEye);
  // Open up the city between the camera and anyone it would hide. Whatever is level with them or behind them stays as it is.
  float open = 400.;
  for (int i = 0; i < 4; i++) {
    vec4 who = uWho[i]; if (who.z <= 0.) continue;
    vec2 line = who.xy - uEye.xy; float len = length(line), t = dot(vAt.xy - uEye.xy, line) / (len * len);
    if (t > 1. - .8 / len) continue;
    t = max(t, 0.);
    // It's narrow beside them, and wider nearer the camera.
    float gap = uGap * clamp((1. - t) * len / 26., .24, 1.);
    float off = distance(vAt.xy, uEye.xy + line * t), low = max(uEye.z * (1. - t) * .8 - 2., .35);
    open = min(open, 400. * pow(low / 400., who.z * smoothstep(gap * 1.9, gap, off)));
  }
  if (z > open) discard;
  // Bridges and landmarks are in their own plain colours, and have two sides to everything.
  bool plain = vColour.a > .3 && vColour.a < .8;
  // Glass in a bus shelter is see-through, by leaving out most of its dots.
  if (plain && vColour.a > .6 && mod(gl_FragCoord.x + 2. * gl_FragCoord.y, 4.) > .9) discard;
  if (plain && dot(N, V) < 0.) N = -N;
  // What's left is filled in, like a slice through a model.
  if (dot(N, V) < 0. && N.z < .5) { o = vec4(film(haze(mix(uHorizon, uZenith, .4) * .32 + uSunColour * max(uSun.z, 0.) * .14, far)), 1.); return; }

  // What it's made of: stone, brick, stucco, concrete or glass.
  float kind = fract(seed * 7.13);
  bool glass = !plain && (high > 45. ? kind < .75 : kind < .06);
  vec3 base = glass ? vec3(.16, .2, .23) : kind < .3 ? vec3(.5, .45, .36) : kind < .52 ? vec3(.44, .33, .21) : kind < .7 ? vec3(.34, .17, .115) : kind < .86 ? vec3(.62, .6, .54) : vec3(.36, .36, .355);
  if (vColour.a > .5 && !glass) base = mix(base, pow(vColour.rgb, vec3(2.2)), .75);
  base *= .86 + .28 * fract(seed * 31.7);
  if (plain) base = pow(vColour.rgb, vec3(2.2)) * (.9 + .15 * noise(vAt.xy * .7 + z * 1.3));
  float rough = .88, metal = 0.; vec3 light = vec3(0);

  if (plain) light += vec3(1., .6, .28) * base * .35 * uNight + (base + .02) * vAlong * (.12 + 1.5 * uNight);
  else if (N.z < .5) {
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
  if (N.z > .5 || plain) shut = 1.;
  vec3 F0 = mix(vec3(.04), base, metal), R = reflect(-V, N);
  float nl = max(dot(N, uSun), 0.) * smoothstep(-.02, .05, uSun.z);
  vec3 F = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - max(dot(N, V), 0.), 5.);
  vec3 c = base * (1. - F) * (sky(N, 1.) * 1.05 * shut + uSunColour * nl * .9);
  c += sky(R, rough) * F * mix(1., 2.2, step(rough, .2)) * shut + shine(N, V, uSun, F0, rough) * uSunColour;
  c += light + glow(vAt.xy, z, 1.);
  c = haze(outside(c, vAt.xy), far);
  if (z > open - .7 && open < 200.) c = mix(c, vec3(1.), .35);
  if (uMirror > 0.) { c *= vec3(.62, .74, .8); if (z < .3) discard; }
  o = vec4(film(c), 1.);
}`;

/** The same as a building, but with writing on: for signs at bus stops, and the front of a bus. */
export const CARD_VERT = BUILDING_VERT.replace('out vec3 vAt;', 'uniform vec2 uCard; out vec2 vArt;\nout vec3 vAt;')
  .replace('* .05 * uTurn.z;', '* .05 * uTurn.z;\n  vArt = vec2(aCorner.y, -aCorner.z) * .05 * .125 + .5;\n  aAt.yz *= uCard;');
export const CARD_FRAG = BUILDING_FRAG.replace('in vec3 vAt;', 'uniform sampler2D uArt; in vec2 vArt;\nin vec3 vAt;').replace('if (plain) base = pow(vColour.rgb, vec3(2.2)) * (.9 + .15 * noise(vAt.xy * .7 + z * 1.3));', 'base = pow(texture(uArt, vArt).rgb, vec3(2.2)) * .97;');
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
  o = uOver > 0. ? vec4(film(haze(outside(c + spark, vAt), far)), mix(.34, .82, broken) + (1. - fres) * .12) : vec4(film(haze(outside(c, vAt), far)), 1.);
}`;

export const TREE_VERT = `${HEAD}${DEPTH}
layout(location = 0) in vec3 aBall;
layout(location = 1) in vec4 aTree;
uniform mat4 uView; uniform float uGrow, uTime; uniform vec3 uShadow, uEye; uniform vec2 uShift; uniform vec4 uWho[4]; uniform float uGap;
out vec3 vN, vAt; out float vSeed, vUp;
void main() {
  // A tree that's in the way of whoever it's watching shrinks out of sight.
  vec2 stem = aTree.xy + uShift; float clear = 1.;
  for (int i = 0; i < 4; i++) {
    if (uWho[i].z <= 0.) continue;
    vec2 sight = uWho[i].xy - uEye.xy; float along = clamp(dot(stem - uEye.xy, sight) / dot(sight, sight), 0., 1.);
    clear = min(clear, 1. - uWho[i].z * step(along, .995) * (1. - smoothstep(uGap * 1.1, uGap * 1.9, distance(stem, uEye.xy + sight * along))) * smoothstep(.85, 1.1, aTree.z / max(uEye.z * (1. - along), .1)));
  }
  float s = aTree.w, high = aTree.z * clear * clamp(uGrow * 2. - s, 0., 1.), wide = high * (.36 + .1 * s);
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
  o = vec4(film(haze(outside(c + glow(vAt.xy, vAt.z, 1.) * .5 + leaf * uNight * .05, vAt.xy), distance(uEye, vAt))), 1.);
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

/** The little people, like the one on a fire exit sign: a round head, and a body and limbs with round ends. No face, and one flat colour. */
export const PARTS = 10;
const STANDING = /* glsl */ `
uniform mat4 uView;
/** Where they stand, how high off the ground, and how tall. Then which way they face, their roll and pitch, and how squashed. */
uniform vec4 uWhere, uPose; uniform vec3 uShadow; uniform float uTall, uRim;
mat3 about(vec3 a, float t) { float c = cos(t), s = sin(t), k = 1. - c; return mat3(c + a.x * a.x * k, a.y * a.x * k + a.z * s, a.z * a.x * k - a.y * s, a.x * a.y * k - a.z * s, c + a.y * a.y * k, a.z * a.y * k + a.x * s, a.x * a.z * k + a.y * s, a.y * a.z * k - a.x * s, c + a.z * a.z * k); }
/** From measurements of someone's body to where that is in the city. */
void stand(inout vec3 p, inout vec3 n) {
  p.xy *= 2. - uPose.w; p.z *= uPose.w;
  vec3 mid = vec3(0, 0, uTall * .5);
  mat3 turn = about(vec3(0, 1, 0), uPose.y) * about(vec3(1, 0, 0), uPose.z);
  p = turn * (p - mid) + mid; n = turn * n;
  // Facing north is up the map, and the map's y goes down.
  float c = cos(uPose.x), s = sin(uPose.x);
  vec3 right = vec3(c, s, 0), ahead = vec3(s, -c, 0);
  p = uWhere.xyz + vec3(0, 0, uWhere.w) + right * p.x + ahead * p.y + vec3(0, 0, p.z);
  n = right * n.x + ahead * n.y + vec3(0, 0, n.z);
}
vec3 fallen(vec3 q) { return uShadow.z > 0. ? vec3(q.xy - uShadow.xy * max(q.z - uWhere.z, 0.), uWhere.z + .07) : q; }
`;
/** Hats, and phones. They move with whatever part of the body they're on. */
export const PROP_VERT = `${HEAD}${DEPTH}${STANDING}
layout(location = 0) in vec3 aAt; layout(location = 1) in vec3 aOut; layout(location = 2) in vec3 aInk;
/** Where on the body it is, and how far it leans forward. */
uniform vec4 uOn; uniform vec3 uTint; uniform float uTime;
out vec3 vN, vAt, vInk;
void main() {
  vec3 p = aAt, n = aOut, c = aInk;
  if (c.x < -1.9) { c += 2.; float a = uTime * 14., k = cos(a), s = sin(a); p.xy = mat2(k, s, -s, k) * p.xy; n.xy = mat2(k, s, -s, k) * n.xy; }
  mat3 lean = about(vec3(1, 0, 0), -uOn.w);
  p = (lean * p + uOn.xyz) * uTall; n = lean * n; p += n * uRim;
  stand(p, n); vAt = p; vN = n; vInk = c.x < 0. ? uTint * -c.x : c * c;
  gl_Position = deep(uView * vec4(fallen(p), 1.));
}`;
export const PROP_FRAG = `${HEAD}
in vec3 vN, vAt, vInk;
uniform vec3 uSun, uEye; uniform float uNight, uKind, uSolid;
out vec4 o;
void main() {
  vec3 N = normalize(vN), V = normalize(uEye - vAt);
  if (uKind > 8.) { o = vec4(0, 0, 0, .16 * uSolid); return; }
  if (uKind > .5) { if (dot(N, V) > 0.) discard; o = vec4(uSolid); return; }
  if (dot(N, V) < 0.) N = -N;
  o = vec4(pow(vInk, vec3(1. / 2.2)) * (.84 + .16 * dot(N, normalize(vec3(uSun.xy, max(uSun.z, .4))))) * mix(1., .86, uNight) * uSolid, uSolid);
}`;
export const FIGURE_VERT = `${HEAD}${DEPTH}${STANDING}
layout(location = 0) in vec4 aBall;
/** Each part runs from one point to another, with a thickness, for someone 1 tall. */
uniform vec4 uFrom[${PARTS}]; uniform vec3 uTo[${PARTS}];
out vec3 vN, vAt; out float vAlong;
void main() {
  int k = int(aBall.w + .5);
  vec3 from = uFrom[k].xyz, to = uTo[k], way = to - from; float far = length(way);
  way = far < 1e-4 ? vec3(0, 0, 1) : way / far;
  vec3 side = normalize(cross(way, abs(way.y) > .9 ? vec3(1, 0, 0) : vec3(0, 1, 0))), up = cross(way, side);
  vec3 n = side * aBall.x + up * aBall.y + way * aBall.z;
  vec3 p = ((aBall.z > 0. ? to : from) + n * uFrom[k].w) * uTall + n * uRim;
  stand(p, n); vAt = p; vN = n; vAlong = aBall.z > 0. ? 1. : 0.;
  gl_Position = deep(uView * vec4(fallen(p), 1.));
}`;
export const FIGURE_FRAG = `${HEAD}${SKY}
in vec3 vN, vAt; in float vAlong;
/** Kind 0 is a person, 1 the white line round them, 2 a striped post, and 9 a shadow. */
uniform vec4 uInk; uniform float uKind;
out vec4 o;
void main() {
  if (uKind > 8.) { o = uInk; return; }
  vec3 N = normalize(vN), V = normalize(uEye - vAt);
  if (uKind > .5 && uKind < 1.5) { if (dot(N, V) > 0.) discard; o = vec4(uInk.rgb * uInk.a, uInk.a); return; }
  vec3 base = uInk.rgb;
  if (uKind > 1.5) base = mix(vec3(.85), base, step(.5, fract(vAlong * 2.5)));
  // Flat, like a sign, with only a little shape from the light.
  float shape = .86 + .14 * dot(N, normalize(vec3(uSun.xy, max(uSun.z, .4))));
  o = vec4(base * shape * mix(1., .86, uNight) * uInk.a, uInk.a);
}`;

/** Bits that fly about when something happens: coins, smoke, sparks, ice and confetti. Each is a small square that always faces the camera. */
export const BITS_VERT = `${HEAD}${DEPTH}
layout(location = 0) in vec3 aBit;
uniform mat4 uView; uniform vec3 uWhere, uRight, uUp; uniform float uMode, uAge, uBig;
out vec2 vSpot; out vec4 vR; out float vLife;
float r1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
void main() {
  float id = aBit.z; vec4 r = vec4(r1(id), r1(id + 41.), r1(id + 97.), r1(id + 151.));
  float a = r.x * 6.2831853, t = uAge, size = .1, life = 1.; vec3 dir = vec3(cos(a), sin(a), 0), p = vec3(0); vec2 flat2 = vec2(1);
  if (uMode < .5) { // coins: thrown up, and bouncing
    t = max(0., t - r.w * .9); float v = 4.5 + 3. * r.y, fall = 2. * v / 9.8, up = mod(t, fall), n = floor(t / fall);
    float h = n < .5 ? v * up - 4.9 * up * up : max(0., (v * up - 4.9 * up * up) * .25 * step(n, 1.5));
    p = dir * (.35 + t * (.7 + r.z * 1.3)) * smoothstep(2.6, 0., t * .6) + vec3(0, 0, 1.4 * step(n, .5) * (1. - up / fall) + h); size = .2; flat2.x = .25 + .75 * abs(cos(t * 9. + id)); life = step(id, 70.) * step(.001, t) * smoothstep(3.4, 2.6, t);
  } else if (uMode < 1.5) { // a blast: fire, then smoke
    float R = (2.2 + 3.6 * r.y) * (1. - exp(-4.5 * t)), e = acos(1. - r.z * .95);
    p = vec3(dir.xy * sin(e), cos(e)) * R + vec3(0, 0, .5 + t * .7); size = mix(.35, 1.7, clamp(t * .8, 0., 1.)) * (.6 + r.w * .7); life = smoothstep(2.3, .5, t) * smoothstep(0., .05, t);
  } else if (uMode < 2.5) { // drawn up and round
    float z = fract(r.z + t * .42); a += t * 5. + z * 5.; p = vec3(cos(a), sin(a), 0) * (1.15 - z * .75) + vec3(0, 0, z * 3.6); size = .13 * (1.3 - z); life = smoothstep(0., .15, z) * smoothstep(1., .7, z) * smoothstep(0., .4, t) * smoothstep(5., 4., t);
  } else if (uMode < 3.5) { // a cloud closing in
    float e = r.z * 3.14159; float k = mix(3.4, 1.15, smoothstep(0., 1., t)); a += t * .5 * (r.w - .5);
    p = vec3(cos(a) * sin(e), sin(a) * sin(e), cos(e) * .8) * vec3(1.25, 1.25, .5) * k * (.7 + .4 * r.y) + vec3(0, 0, .75 + .25 * sin(t + id)); size = .55 + .4 * r.w; life = step(id, 46.) * smoothstep(0., .5, t) * smoothstep(5.2, 4., t) * .5;
  } else if (uMode < 4.5) { // lightning, twice
    float strike = mod(t, 1.7), z = id / 220., step_ = floor(t / 1.7), k = floor(z * 16.), f = fract(z * 16.);
    vec2 j0 = vec2(r1(k + step_ * 9.), r1(k + 50. + step_ * 9.)) - .5, j1 = vec2(r1(k + 1. + step_ * 9.), r1(k + 51. + step_ * 9.)) - .5;
    p = vec3(mix(j0, j1, f) * 3.2 * min(1., z * 4.), z * 26.); size = .5; life = step(t, 3.4) * (strike < .1 ? 1. : strike < .18 ? .1 : smoothstep(.55, .18, strike));
  } else if (uMode < 5.5) { // ice spreading underfoot, with a few chips
    float R = sqrt(r.y) * 2.5 * (1. - exp(-3. * t)); p = dir * R + vec3(0, 0, .06 + step(.8, r.w) * max(0., 2.4 * t - 4.9 * t * t)); size = .2 + .2 * r.z; flat2.y = .5; life = smoothstep(0., .2, t) * smoothstep(5.2, 4.2, t) * .8;
  } else if (uMode < 6.5) { // confetti
    t = max(0., t - r.w * .35); float v = 7. + 5. * r.y; p = dir * (1. - exp(-1.3 * t)) * (1.5 + 3.6 * r.z) + vec3(0, 0, 1.6 + v * (1. - exp(-1.9 * t)) / 1.9 * 1.4 - 1.05 * t * t * .6); p.z = max(p.z, .08); size = .13; flat2 = vec2(1., .25 + .75 * abs(sin(t * 7. + id))); life = step(.001, t) * smoothstep(5.5, 4.6, t);
  } else if (uMode < 7.5) { // dust kicked out along the ground
    float R = (1. + 3.2 * r.y) * (1. - exp(-3.4 * t)); p = dir * R + vec3(0, 0, .25 + r.z * .5 + t * .25); size = .35 + .5 * t; life = smoothstep(1.7, .2, t) * .5 * smoothstep(0., .06, t);
  } else if (uMode < 8.5) { // static, jumping from place to place
    float f = floor(t * 13. + r.w * 7.); a = r1(id + f * 3.1) * 6.2831853; p = vec3(cos(a), sin(a), 0) * (.55 + .5 * r1(id + f)) + vec3(0, 0, r1(id + f * 1.7) * 3.); size = .07 + .1 * r.y; flat2 = vec2(.35, 1.6); life = step(.45, r1(f + id * .5)) * smoothstep(5., 4., t);
  } else { // stars going round their head
    float k = mod(id, 6.); a = k * 1.0471976 + t * 4.2; p = vec3(cos(a) * .95, sin(a) * .95, 3.1 + .12 * sin(t * 6. + k)); size = .2; life = step(id, 17.5) * smoothstep(0., .3, t) * smoothstep(5., 4.2, t);
  }
  vSpot = aBit.xy; vR = r; vLife = life;
  vec3 at = uWhere + p * uBig + (uRight * aBit.x * flat2.x + uUp * aBit.y * flat2.y) * size * uBig;
  gl_Position = life <= 0. ? vec4(0, 0, -2, 1) : deep(uView * vec4(at, 1.));
}`;
export const BITS_FRAG = `${HEAD}
in vec2 vSpot; in vec4 vR; in float vLife;
uniform float uMode, uAge, uNight; uniform vec3 uInk;
out vec4 o;
void main() {
  float d = length(vSpot), soft = smoothstep(1., .2, d), hard = 1. - smoothstep(.85, 1., d); vec3 c = uInk; float a = soft, solid = 0.;
  if (uMode < .5) { c *= .75 + .5 * smoothstep(-.6, .6, vSpot.y); c = mix(c, c * .6, step(.62, d)); a = hard; solid = 1.; }
  else if (uMode < 1.5) { float hot = clamp(1.25 - uAge * 1.6 - vR.w * .3, 0., 1.); c = mix(vec3(.1, .09, .09) + .1 * vR.z, mix(vec3(1., .25, .03), vec3(1., .85, .4), hot), hot); a = soft * .8; solid = 1. - hot; }
  else if (uMode < 2.5) a = soft;
  else if (uMode < 3.5) { a = smoothstep(1., 0., d) * .75; solid = 1.; }
  else if (uMode < 4.5) { c = mix(c, vec3(1), smoothstep(.5, 0., d)); a = soft * 1.4; solid = .7; }
  else if (uMode < 5.5) { a = hard * (.35 + .4 * vR.w); c = mix(c, vec3(1), step(.3, vSpot.x + vSpot.y) * .5); solid = .8; }
  else if (uMode < 6.5) { c = vR.x < .5 ? c : vR.x < .72 ? mix(c, vec3(1.), .45) : vR.x < .88 ? c * .6 : vec3(1.); a = 1.; solid = 1.; }
  else if (uMode < 7.5) solid = 1.;
  else if (uMode < 8.5) a = soft * 1.3;
  else { float k = atan(vSpot.y, vSpot.x), star = .45 + .5 * pow(abs(cos(k * 2.5 + .785)), 2.2); a = 1. - smoothstep(star - .08, star, d); solid = 1.; }
  c *= mix(1., .6, uNight * solid * step(uMode, 7.5) * step(.5, uMode));
  a *= vLife;
  o = vec4(c * a, a * solid);
}`;
