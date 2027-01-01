/**
 * "Tori.education" 100%-Exact Pixel-Art Golden Tabby Cat (`mascot-cat-butterfly`)
 * & Editorial Kinetic Typography Engine.
 *
 * Pure function of time t (`renderAtTime(t)`):
 * - Exact 22-color pixel-art palette & native 52x44 art-pixel head (both open eyes & Frame-4 "^ ^" happy blink)
 *   sampled directly from `static/img/mascots/mascot-cat-butterfly.webp` & `mascot-cat-butterfly-sheet.webp`.
 * - Articulated 152x124 art-pixel skeletal + 2-bone IK body rendered with crisp palette quantization,
 *   1-art-pixel `#38261c` dark espresso outline, and `imageSmoothingEnabled = false`:
 *   curved orange mackerel tabby stripes, prominent V-shaped warm-cream chest bib,
 *   4 golden-striped legs with rounded snowy-cream mitten paws & vertical brown toe ticks,
 *   and a rounded golden-striped cream-tipped tail wagging smoothly side-to-side during a leisurely 4.20s walk.
 * - All approved typography ("Syne" 800 + "Space Grotesk" 500), elastic letter squash/rebound on "Tori",
 *   single-spot perch on "o"-"r", leap down into the 3D golden dot "." + shockwave, domino-wave "education",
 *   golden sheen sweep, intro curtain reveal, and looping footer preserved 100% intact.
 */

import { playCatMeowSfx } from "./game_sfx.js";

const EDU_LETTERS = ["e", "d", "u", "c", "a", "t", "i", "o", "n"];

// Exact 22-color pixel-art palette sampled from mascot-cat-butterfly.webp
const PIXEL_PALETTE_HEX = [
  "#38261c", // A (0): dark warm espresso outline
  "#281c16", // B (1): deep eye pupil
  "#5c3c28", // C (2): warm dark brown shadow / mouth
  "#7c5234", // D (3): medium brown crease / toe tick
  "#a66634", // E (4): deep orange-brown stripe shadow
  "#c87a38", // F (5): signature tabby orange stripe
  "#dc9448", // G (6): warm shaded golden fur
  "#ecac5a", // H (7): mid golden fur
  "#f2b864", // I (8): main golden tabby coat
  "#f8c876", // J (9): sunlit bright golden highlight
  "#d4a048", // K (10): golden-amber eye iris crescent
  "#e4847e", // L (11): cute rose-pink nose
  "#ea9e8a", // M (12): warm peach-pink inner ear
  "#d4806e", // N (13): shaded inner ear pink
  "#f2b8a4", // O (14): soft light pink ear highlight
  "#d8b68e", // P (15): warm tan-cream chin/chest shadow
  "#e8cca4", // Q (16): shaded warm cream
  "#f4e0be", // R (17): soft warm cream muzzle
  "#faf0d8", // S (18): bright snowy-cream muzzle/blaze/bib/paws/tail-tip
  "#fffaf0", // T (19): pure crisp white eye glint & whiskers
  "#8c6240", // U (20): soft warm taupe eye rim
  "#b88456", // V (21): warm light brown shadow
];

const PALETTE_RGB = PIXEL_PALETTE_HEX.map((hex) => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
]);

// Little-endian ABGR Uint32 colors for ultra-fast Uint32Array pixel-art blitting
const PALETTE_U32 = new Uint32Array(
  PALETTE_RGB.map(([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0)
);
const OUTLINE_U32 = PALETTE_U32[0]; // #38261c

const HEAD_W = 52;
const HEAD_H = 44;

// Exact 52x44 native art-pixel head from mascot-cat-butterfly.webp (open eyes)
const HEAD_OPEN_ROWS = [
  ".......................................AA...........",
  "......................................CUUC..........",
  ".....................................CVGHV..........",
  "....................................UVFVOVC.........",
  "....CCCCA..........................DVGEMMMVA........",
  "...CUVVVUC........................DVHEVMMMVA........",
  "...UIHVVHHAA.....................CKJFVMMMMVA........",
  "..APIMNLFKJVD...................UVHHELMMMMVA........",
  "..APMMMMNEKJKC.................CFGIVVMMMMMVA........",
  "..APMMMMMMVVIHUA.....AAAAAAACCCUVGGFMPQQRMUA........",
  "..APMMMMMMLVHIIVCCACCUVVUUUEVEEFKHKVMQROMMVA........",
  "..APMMMMMOMNEHIIHDUFVGHIHFGGHIGGIJJNNQRQMMVA........",
  "..APMMMMORRONFIIIIIIHGGHIGFGGIHGGIIJPOPPQQPPT.......",
  "..CPMMMMMQSSOEFIIIIIIIGGIIHFGKIGGIIJJJNMQMUA........",
  "..APMMMMQQRQQKGIIIIIIIHGGJIKFGIHGGIJJJQMMLUA........",
  "..CPNMMMPPQQPIIIIIIIJJJHFFGIGGHHGHKHJQQIFEUA........",
  "..CHVMMMMRRRIIIIIIIIIIIGHHFGHGGHGJHGIJIIIGDA........",
  "..AVHNMMLPQIIIIIIIIIIIHFKJKFHHFHKIIGKJJJIIUA........",
  "..CVIVNNEJIIIIIIIIKHIJIFFJJGHIHIIIJJJJQQJIIU........",
  "..AVHHVVFIIIIIIIIHHHIJJHGIIIIIIIIIJJQDAAUIIVC.......",
  "..AEKIFEKIIIIIIIIIJJJIJJIJIIIIIIIIJQPAACCUIIVC......",
  "..CVFIIFHIIIIIIIIIJDAAADQQJIIIIIIIJVAAACDCDJVA......",
  "...UFKIIIIIIIIIIIJUACAAAAQJIIIIIIIJVAVVADUDHHU......",
  "...CEGIIIIIIIIIIJVBDUACAAPQJIIIIIIJVAAAAUVUKGVC.....",
  "...CDVIIIIIIIIIJVAUVBDQAAAPJIIIJQQJVAAAAUHNJJIU.....",
  "...CVGIIIIIIIIIIEAVVACCAACDJIIJRRSQVDDAAPPPJJIVA....",
  "...CVGIIIIIIHGFGVAHHBAAAAVAHIIQSSSRQVUCDVHJHGGVC....",
  "...CVKIIIIIGFFFIJCHJUAAADPAHIJSSSSRRQPPIJJIGVKQPP...",
  "...VGKHIIIFFFHHIIJCQQVACEJJIJRSSOMLNRRQJJIJRRJKUA...",
  "..CVGKIIIFFFHIIIIIJEKKVVJJJQRSSMNMMLVRSSQQJPKVGUA...",
  "..CVGGIIGFFFIIGGKKHIJJIIJJRSSSSPUVNVOSSSRQQQQQQQPTT.",
  "..CVGGHFFFGIIIGGGGGHIJJJJRSSSSSSRMUMSSSSRRQJJIEDA...",
  "..CVFFFFFFIIIIIIIJQQRRRRSSSSSSSSSRPRSSSSSRPJJIFD....",
  "..AUEEFFFHJIIJRRQHIIJJJQRSSSSSSSSRVQSSSQQRRRRQVC....",
  "..ADEEFHJJJRRJIHFFIIIJRRSSSSSSSSRMUVSSQPSSSQIIQS....",
  "...AEGGHJJJJJFFFGIIJJJPRSSPQSSSQVVRPVVPSSSSRJKC.....",
  "...AEGGGHJGGFFFFHIIIPRRSSSSPVVVVQSSSRRSSSSSRJVA.....",
  "...ACVFFFFFFFFHIIIIQRSSSSSSSSSSSSSSSSSSSSSRPMU......",
  ".....UVFFFFFFHIIIIRRSSSSSSSSSSSSSSSSSSSSSRQPVC......",
  "............IIIIIQIQSSSSSSSSSSSSSSSSSS..............",
  ".............IIIQIIQSSSSSSSSSSSSSSSSS...............",
  "...............JIIIQRSSSSSSSSSSSSSS.................",
  "..................IPQRRRSSSSSSRR....................",
  ".....................PPQRSSSR.......................",
];

// Exact 52x44 native art-pixel head from Frame 4 of mascot-cat-butterfly-sheet.webp (happy "^ ^" blink)
const HEAD_BLINK_ROWS = [
  "....................................................",
  ".......................................ACC..........",
  "......................................CPPVA.........",
  ".....CCA.............................UMVHVA.........",
  "...CVPPPC...........................DIENMMU.........",
  "...DHKVVPVC.......................CUIVVMMMUA........",
  "..APINLVVPJC.....................CVHPVMMMMVC........",
  "..APMMMMNEHPD...................UVHIVNMMMMVC........",
  "..APMMMMMNVJPDC................AEHINNMMMMMVC........",
  "..APMMMMMMNVJID.....AAACACACACCUFGHVMORPMMUC........",
  "..APMMMMMMMVVIIUACCCVHPVVVVPPVVGFKVVMPRROMUC........",
  "..APMMMMQROMVGIIHUHHFFIIFFFGHHGHIIKVPORPMMUA........",
  "..APMMMMPRSQNVHIIHHIGGGJKFFFGJGGIIIHIPQRPMUA........",
  "..APMMMMRSRRPEHIIIIIJGGHIHFFGIHGGIIIJJVPPPNUT.......",
  "..AVMMMOQQQOPIIIIIIIIHFFIIIFGIIGGIIIJJHPQMUA........",
  "..CVNMMMMQRPIIIIIIIIIIKFFKIKFGHFFGIIJJJKELUA........",
  "..AHVMMMMRQIIIIIIIIIIIIFFFFHGGKGIHGIJJIIGVUA........",
  "..AIGVNLHIIIIIIIIIIIIHFGIKFGHFKGIHGGJJIIIVCA........",
  "..AVHVNEIIIIIIIIIIHIIHFFIIGKHGHKIIKGJIIIIIEC........",
  "..AVHHEEIIIIIIIIIHKKIIGFIIIIIIIIIIIGIIIIIIVU........",
  "..AVGIGHIIIIIIIIIIIIIIIIIIIIIIIIIIIJJIIIIIIVA.......",
  "..AVGIIIIIIIIIIIIIIIIIIJJIIIIIIIIIJJJJJJIIIHC.......",
  "..CDVHIIIIIIIIIIIIIIIIIJJJIIIIIIIIJJVCCCEIIHU.......",
  "..ADVHIIIIIIIIIIIIHHHHIJJJIIIIIIIJJPAACCAEHGVV......",
  "..AUGIIIIIIIIIIIIICAAACVJJIIIIIJIJIDAVJJEEIGGD......",
  "..AVGIIIIIIIIIIIJAABAAAADJIIIIJRJIVAPIIIIIJIHVA.....",
  "..CVGIIIIHKFFGIJCAVJJJIUACIIIJRSSJHEIIIIIIIIHVD.....",
  ".AVGHHIIIGFFFHIJCKJIIIIIDAIIJRSSSRQIIIIIIIKKKKVASSSS",
  ".AVGHIIIGFFFIIIIJIJIIIIIIIIJQSSSSSRJIIIIIHKJQRPA....",
  ".AGGGIIHFFFIIHHHHIIIIIIIIIJQRROMOMNRQQJJJQJKGGUC....",
  ".CGGGHGFFFHIIGGGGGHIIIIIJQRSSMVLMNURSSRRRPKKKVUC....",
  ".AGGFFFFFJIIIKKGKHIJJJJQSSSSSRUVMUMSSSSRQRQQQQQRST..",
  ".CFFFFFFIIJJJJJJQQQQQQRSSSSSSSRPDPSSSSSSQJJJIVC.....",
  ".AUEFFGIIJJQQQJHHIIJQQRSSSSSSSSQVRSSSSRSRQQJIVC.....",
  "..CEFGJIJQQJGGGGHIJJRRSSSSSSSSSRVPSSSQPSSRRQQVA.....",
  "..AVGGGHHGGFFFGJIJQQQRSSPPSSSRPNMVPQPPSSSSQIHQSS....",
  "..AUFFFFFFFFFKHJJJQRRSSSRPQQQPPQRQVVQSSSSSQIEC......",
  "...AEFFFFFFFGIJJJQRSSSSSSSVVVPSSSSSSSSSSSRPPV.......",
  "....CFGGGGHIIIJQQRSSSSSSSSSSSSSSSSSSSSSSRQQU........",
  "............JIQJPRSSSSSSSSSSSSSSSSSSSS..............",
  ".............JIIIRSSSSSSSSSSSSSSSSSSS...............",
  "...............IIQRRSSSSSSSSSSSSSSS.................",
  "..................QQRRSSSSSSSRRR....................",
  ".....................QRRRRRRR.......................",
];

function decodeHeadSprite(rows) {
  const buf = new Uint32Array(HEAD_W * HEAD_H);
  for (let y = 0; y < HEAD_H; y++) {
    const row = rows[y] || "";
    for (let x = 0; x < HEAD_W; x++) {
      const code = row.charCodeAt(x) - 65; // 'A' = 0
      if (code >= 0 && code < PALETTE_U32.length) {
        buf[y * HEAD_W + x] = PALETTE_U32[code];
      }
    }
  }
  return buf;
}

const HEAD_OPEN_U32 = decodeHeadSprite(HEAD_OPEN_ROWS);
const HEAD_BLINK_U32 = decodeHeadSprite(HEAD_BLINK_ROWS);

function clamp01(x) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

function clamp(x, lo, hi) {
  return x <= lo ? lo : x >= hi ? hi : x;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

function easeInCubic(t) {
  const u = clamp01(t);
  return u * u * u;
}

function easeInOutCubic(t) {
  const u = clamp01(t);
  return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
}

function easeOutQuint(t) {
  const u = 1 - clamp01(t);
  return 1 - u * u * u * u * u;
}

function easeOutBack(t, s = 1.65) {
  const u = clamp01(t) - 1;
  return 1 + (s + 1) * u * u * u + s * u * u;
}

function isReducedMotion() {
  return Boolean(
    typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Analytical 2-bone Inverse Kinematics solver in 2D screen space (+x right, +y down).
 */
function solveIK(ax, ay, bx, by, L1, L2, bendSign) {
  const dx = bx - ax;
  const dy = by - ay;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(L1 - L2) + 0.5;
  const maxDist = (L1 + L2) * 0.996;
  const d = clamp(rawDist, minDist, maxDist);
  const ux = rawDist > 1e-4 ? dx / rawDist : 0;
  const uy = rawDist > 1e-4 ? dy / rawDist : 1;

  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const px = ax + a * ux;
  const py = ay + a * uy;

  const nx = bendSign * uy;
  const ny = -bendSign * ux;
  return {
    jx: px + h * nx,
    jy: py + h * ny,
    ex: ax + d * ux,
    ey: ay + d * uy,
  };
}

function quadPoint(p0, p1, p2, u) {
  const m = 1 - u;
  return {
    x: m * m * p0.x + 2 * m * u * p1.x + u * u * p2.x,
    y: m * m * p0.y + 2 * m * u * p1.y + u * u * p2.y,
    tx: 2 * m * (p1.x - p0.x) + 2 * u * (p2.x - p1.x),
    ty: 2 * m * (p1.y - p0.y) + 2 * u * (p2.y - p1.y),
  };
}

function drawTaperedSegment(ctx, x0, y0, r0, x1, y1, r1, fillStyle) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 0.25) {
    ctx.beginPath();
    ctx.arc(x0, y0, Math.max(r0, r1), 0, Math.PI * 2);
    ctx.fillStyle = fillStyle;
    ctx.fill();
    return;
  }
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const ang = Math.atan2(dy, dx);

  ctx.beginPath();
  ctx.moveTo(x0 + nx * r0, y0 + ny * r0);
  ctx.lineTo(x1 + nx * r1, y1 + ny * r1);
  ctx.arc(x1, y1, r1, ang + Math.PI / 2, ang - Math.PI / 2, true);
  ctx.lineTo(x0 - nx * r0, y0 - ny * r0);
  ctx.arc(x0, y0, r0, ang - Math.PI / 2, ang + Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

// ==================== PIXEL-ART CAT BODY PARTS (drawn in native art-pixel coordinates!) ====================
// Art-pixel canvas dimensions (1 art pixel = 1 buffer pixel, blitted crisply with imageSmoothingEnabled=false)
const ART_W = 152;
const ART_H = 124;
const ART_OX = 76;  // Horizontal origin (cat center)
const ART_OY = 104; // Vertical origin (ground y = 0)

/**
 * Draws the striped golden tabby tail with rounded snowy-cream tip matching mascot-cat-butterfly.webp!
 */
function drawPixelTabbyTail(ctx, base, opts) {
  const {
    uprightAmount = 1,
    tailWavePhase = 0,
    waveAmp = 1.35,
    crouchAngle = -Math.PI * 0.86,
    tailCurl = 0.08,
  } = opts;

  const segCount = 9;
  const segLen = 5.4;
  const pts = [{ x: base.x, y: base.y }];

  // Upright S-curved tail while walking (like mascot-cat-butterfly-sheet frames 2-4!), wagging side-to-side!
  const baseAng = lerp(crouchAngle, -Math.PI * 0.56, clamp01(uprightAmount));

  for (let i = 1; i <= segCount; i++) {
    const f = i / segCount;
    const travelWave = Math.sin(tailWavePhase - i * 0.56) * (0.12 + f * 0.34) * waveAmp;
    const tipWag = Math.sin(tailWavePhase - 3.8) * 0.2 * f * f * uprightAmount;
    const archBias = (1 - uprightAmount) * f * f * (0.38 + tailCurl * 0.85);
    const segAng = baseAng + travelWave + tipWag + archBias;
    const prev = pts[i - 1];
    pts.push({
      x: prev.x + Math.cos(segAng) * segLen,
      y: prev.y + Math.sin(segAng) * segLen,
    });
  }

  // Uniform plush kitten tail (~9 art px wide) with alternating golden + orange tabby rings & snowy-cream tip!
  for (let i = 0; i < segCount; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const r0 = i === 0 ? 4.4 : i >= segCount - 2 ? 4.8 : 4.6;
    const r1 = i === segCount - 1 ? 4.6 : 4.6;

    let col = "#f2b864"; // golden base
    if (i >= segCount - 2) {
      col = "#faf0d8"; // snowy-cream tip (exact mascot-cat-butterfly tail tip!)
    } else if (i % 2 === 1) {
      col = "#c87a38"; // crisp warm orange tabby rings
    }
    drawTaperedSegment(ctx, p0.x, p0.y, r0, p1.x, p1.y, r1, col);
  }

  // Sunlit highlight ridge & cream tip shading
  const last = pts[segCount];
  const prevLast = pts[segCount - 1];
  ctx.beginPath();
  ctx.arc(last.x, last.y, 4.7, 0, Math.PI * 2);
  ctx.fillStyle = "#faf0d8";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(prevLast.x + 1.2, prevLast.y + 1.2, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = "#e8cca4";
  ctx.fill();
}

/**
 * Draws a pixel-art golden tabby hind leg ending in a rounded snowy-cream mitten paw + 2 brown toe ticks!
 */
function drawPixelTabbyHindLeg(ctx, hip, paw, isNear, opts) {
  const { hockTilt = 0.42, pawPitch = 0, curl = 0 } = opts;
  const L_femur = 19.5;
  const L_tibia = 19.0;
  const L_meta = 11.2;

  const hx = paw.x - Math.sin(hockTilt) * L_meta;
  const hy = paw.y - Math.cos(hockTilt) * L_meta;

  const ik = solveIK(hip.x, hip.y, hx, hy, L_femur, L_tibia, +1);
  const knee = { x: ik.jx, y: ik.jy };
  const hock = { x: ik.ex, y: ik.ey };

  const baseCol = isNear ? "#f2b864" : "#dc9448";
  const stripeCol = isNear ? "#c87a38" : "#a66634";
  const pawCol = isNear ? "#faf0d8" : "#e8cca4";
  const pawShade = isNear ? "#e8cca4" : "#d8b68e";

  // Plump rounded kitten haunch/thigh (matching mascot-cat-butterfly.webp!)
  ctx.beginPath();
  ctx.moveTo(hip.x - 9.5, hip.y - 2);
  ctx.quadraticCurveTo(hip.x + 9, hip.y - 2, knee.x + 7.5, knee.y);
  ctx.quadraticCurveTo(knee.x + 4.5, knee.y + 6, hock.x + 4.2, hock.y + 1);
  ctx.lineTo(hock.x - 4.4, hock.y + 1.5);
  ctx.quadraticCurveTo(hip.x - 13, (hip.y + hock.y) * 0.5, hip.x - 9.5, hip.y - 2);
  ctx.closePath();
  ctx.fillStyle = baseCol;
  ctx.fill();

  // Curved orange tabby stripes on thigh
  ctx.strokeStyle = stripeCol;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  for (let i = 0; i < 2; i++) {
    const f = 0.28 + i * 0.3;
    const sx = lerp(hip.x - 6, hock.x, f);
    const sy = lerp(hip.y + 1, hock.y - 3, f);
    ctx.beginPath();
    ctx.moveTo(sx - 4, sy - 1);
    ctx.quadraticCurveTo(sx + 2, sy + 1, sx + 7, sy - 1);
    ctx.stroke();
  }

  // Lower ankle segment
  drawTaperedSegment(ctx, hock.x, hock.y, 4.4, paw.x, paw.y - 2.5, 4.0, baseCol);

  // Subtle dark front thigh crease on near leg (exact interior separation line from mascot-cat-butterfly.webp!)
  if (isNear) {
    ctx.strokeStyle = "#38261c";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(knee.x + 6.5, knee.y - 1);
    ctx.quadraticCurveTo(knee.x + 4.2, (knee.y + paw.y) * 0.52, paw.x + 4.2, paw.y - 5.5);
    ctx.stroke();
  }

  // Rounded snowy-cream mitten hind paw + 2 crisp brown vertical toe ticks!
  ctx.save();
  ctx.translate(paw.x + 1.2, paw.y - 3.0);
  ctx.rotate(pawPitch + curl * 0.35);
  ctx.beginPath();
  ctx.ellipse(1.2, 0.2, 6.2, 3.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = pawCol;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-1.4, 0.6, 3.2, 2.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = pawShade;
  ctx.fill();
  // Crisp brown vertical toe divider ticks
  ctx.fillStyle = "#7c5234";
  ctx.fillRect(1.5, -0.5, 1.3, 3.5);
  ctx.fillRect(4.3, -0.5, 1.3, 3.3);
  ctx.restore();
}

/**
 * Draws a pixel-art golden-striped kitten foreleg ending in a snowy-cream mitten paw + 2 brown toe ticks!
 */
function drawPixelTabbyFrontLeg(ctx, shoulder, paw, isNear, opts) {
  const { wristDroop = 0, pawPitch = 0 } = opts;
  const L_upper = 18.0;
  const L_fore = 18.0;

  const wx = paw.x - Math.cos(pawPitch) * 2.0 - wristDroop * 3.0;
  const wy = paw.y - 4.4 - wristDroop * 1.5;

  const ik = solveIK(shoulder.x, shoulder.y, wx, wy, L_upper, L_fore, -1);
  const elbow = { x: ik.jx, y: ik.jy };
  const wrist = { x: ik.ex, y: ik.ey };

  const baseCol = isNear ? "#f2b864" : "#dc9448";
  const stripeCol = isNear ? "#c87a38" : "#a66634";
  const pawCol = isNear ? "#faf0d8" : "#e8cca4";

  drawTaperedSegment(ctx, shoulder.x, shoulder.y, 6.4, elbow.x, elbow.y, 5.2, baseCol);
  drawTaperedSegment(ctx, elbow.x, elbow.y, 5.0, wrist.x, wrist.y, 4.4, baseCol);

  // Signature horizontal orange tabby stripes across the golden forelegs (mascot-cat-butterfly.webp!)
  ctx.strokeStyle = stripeCol;
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const f = 0.16 + i * 0.3;
    const bx = lerp(elbow.x, wrist.x, f);
    const by = lerp(elbow.y, wrist.y, f);
    ctx.beginPath();
    ctx.moveTo(bx - 4.2, by - 0.5);
    ctx.lineTo(bx + 3.8, by + 0.5);
    ctx.stroke();
  }

  // Crisp 1px interior separation edge on near front leg against the white V-chest bib!
  if (isNear) {
    ctx.strokeStyle = "#38261c";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(elbow.x - 4.6, elbow.y + 1);
    ctx.lineTo(wrist.x - 4.0, wrist.y);
    ctx.stroke();
    ctx.strokeStyle = "#7c5234";
    ctx.beginPath();
    ctx.moveTo(elbow.x + 4.4, elbow.y + 2);
    ctx.lineTo(wrist.x + 3.8, wrist.y);
    ctx.stroke();
  }

  // Snowy-cream mitten front paw with 2 crisp vertical brown toe ticks!
  ctx.save();
  ctx.translate(wrist.x + 0.8, wrist.y + 1.4);
  ctx.rotate(pawPitch + wristDroop * 0.72);
  ctx.beginPath();
  ctx.ellipse(1.4, 0.8, 5.8, 3.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = pawCol;
  ctx.fill();
  ctx.fillStyle = "#7c5234";
  ctx.fillRect(1.2, 0.2, 1.3, 3.5);
  ctx.fillRect(4.0, 0.2, 1.3, 3.3);
  ctx.restore();
}

/**
 * Draws the cuddly golden tabby torso + prominent V-shaped fluffy warm-cream chest bib + mackerel stripes!
 */
function drawPixelTabbyTorso(ctx, pelvis, midSpine, shoulder, scapulaLift) {
  const N = 12;
  const dorsal = [];
  const ventral = [];
  const spinePts = [];

  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const pt = quadPoint(pelvis, midSpine, shoulder, u);
    const tLen = Math.hypot(pt.tx, pt.ty) || 1;
    const tx = pt.tx / tLen;
    const ty = pt.ty / tLen;
    const upX = ty;
    const upY = -tx;

    const env = Math.sin(clamp01(u) * Math.PI * 0.86 + 0.24);
    const scap = scapulaLift * Math.exp(-Math.pow((u - 0.8) / 0.18, 2));
    const dorsalR = 11.5 + 6.0 * env + scap * 18;
    const ventralR = 12.2 + 6.2 * env + Math.exp(-Math.pow((u - 0.82) / 0.24, 2)) * 3.8;

    dorsal.push({ x: pt.x + upX * dorsalR, y: pt.y + upY * dorsalR });
    ventral.push({ x: pt.x - upX * ventralR, y: pt.y - upY * ventralR });
    spinePts.push({ x: pt.x, y: pt.y, upX, upY, dorsalR, ventralR, u });
  }

  const traceHull = () => {
    ctx.beginPath();
    ctx.moveTo(dorsal[0].x, dorsal[0].y);
    for (let i = 1; i <= N; i++) {
      const prev = dorsal[i - 1];
      const cur = dorsal[i];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
    }
    ctx.lineTo(dorsal[N].x, dorsal[N].y);
    ctx.quadraticCurveTo(shoulder.x + 16, shoulder.y + 4, ventral[N].x, ventral[N].y);
    for (let i = N - 1; i >= 0; i--) {
      const prev = ventral[i + 1];
      const cur = ventral[i];
      ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + cur.x) * 0.5, (prev.y + cur.y) * 0.5);
    }
    ctx.quadraticCurveTo(pelvis.x - 14, pelvis.y + 1, dorsal[0].x, dorsal[0].y);
    ctx.closePath();
  };

  ctx.save();
  traceHull();
  ctx.fillStyle = "#f2b864"; // exact main golden coat
  ctx.fill();
  ctx.clip();

  // Sunlit top dorsal band (#f8c876) & soft lower flank shade (#dc9448)
  ctx.beginPath();
  ctx.moveTo(dorsal[0].x, dorsal[0].y);
  for (let i = 1; i <= N; i++) ctx.lineTo(dorsal[i].x, dorsal[i].y);
  for (let i = N; i >= 0; i--) {
    const sp = spinePts[i];
    ctx.lineTo(dorsal[i].x - sp.upX * 5.2, dorsal[i].y - sp.upY * 5.2);
  }
  ctx.closePath();
  ctx.fillStyle = "#f8c876";
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(ventral[0].x, ventral[0].y);
  for (let i = 1; i <= N; i++) ctx.lineTo(ventral[i].x, ventral[i].y);
  for (let i = N; i >= 0; i--) {
    const sp = spinePts[i];
    ctx.lineTo(ventral[i].x + sp.upX * 5.0, ventral[i].y + sp.upY * 5.0);
  }
  ctx.closePath();
  ctx.fillStyle = "#dc9448";
  ctx.fill();

  // Signature curved orange mackerel tabby stripes along back & flanks (#c87a38)
  ctx.strokeStyle = "#c87a38";
  ctx.lineWidth = 3.0;
  ctx.lineCap = "round";
  const stripeIdx = [2, 4, 6, 8, 10];
  for (let k = 0; k < stripeIdx.length; k++) {
    const idx = stripeIdx[k];
    const sp = spinePts[idx];
    const dPt = dorsal[idx];
    const vPt = ventral[idx];
    ctx.beginPath();
    ctx.moveTo(dPt.x - 1, dPt.y);
    ctx.quadraticCurveTo(sp.x - 2, sp.y + 1, lerp(dPt.x, vPt.x, 0.72) - 4, lerp(dPt.y, vPt.y, 0.72));
    ctx.stroke();
  }

  // Prominent V-shaped fluffy warm-cream chest bib (#faf0d8 + #e8cca4 shade, matching mascot-cat-butterfly.webp!)
  ctx.beginPath();
  ctx.moveTo(shoulder.x - 2, shoulder.y - 11);
  ctx.lineTo(shoulder.x + 22, shoulder.y - 8);
  ctx.lineTo(shoulder.x + 18, shoulder.y + 14);
  ctx.quadraticCurveTo(shoulder.x + 9, shoulder.y + 22, shoulder.x + 3, shoulder.y + 16);
  ctx.quadraticCurveTo(shoulder.x - 2, shoulder.y + 8, shoulder.x - 4, shoulder.y - 4);
  ctx.closePath();
  ctx.fillStyle = "#faf0d8";
  ctx.fill();

  // Warm cream shadow rim along bottom/left of the V-bib
  ctx.beginPath();
  ctx.moveTo(shoulder.x - 4, shoulder.y - 4);
  ctx.quadraticCurveTo(shoulder.x - 2, shoulder.y + 8, shoulder.x + 3, shoulder.y + 16);
  ctx.quadraticCurveTo(shoulder.x + 10, shoulder.y + 21, shoulder.x + 17, shoulder.y + 13);
  ctx.strokeStyle = "#e8cca4";
  ctx.lineWidth = 3.2;
  ctx.stroke();

  ctx.restore();
}

/**
 * Quantizes the 152x124 offscreen body buffer to the exact 22-color mascot-cat-butterfly palette,
 * adds a crisp 1-art-pixel `#38261c` outer outline, and stamps the 100%-exact 52x44 head sprite on top!
 */
function finalizePixelCatBuffer(offCtx, neckArtX, neckArtY, headAngle, blink) {
  const imgData = offCtx.getImageData(0, 0, ART_W, ART_H);
  const data = imgData.data;
  const u32 = new Uint32Array(data.buffer);
  const len = ART_W * ART_H;

  // Step 1: Hard alpha threshold + nearest exact palette snap (eliminates ALL blurry anti-aliasing!)
  const opaqueMask = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const a = data[i * 4 + 3];
    if (a < 115) {
      u32[i] = 0;
    } else {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      let bestIdx = 0;
      let bestDist = 1e9;
      for (let p = 0; p < PALETTE_RGB.length; p++) {
        const pr = PALETTE_RGB[p][0];
        const pg = PALETTE_RGB[p][1];
        const pb = PALETTE_RGB[p][2];
        const dr = r - pr;
        const dg = g - pg;
        const db = b - pb;
        const dist = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = p;
        }
      }
      u32[i] = PALETTE_U32[bestIdx];
      opaqueMask[i] = 1;
    }
  }

  // Step 2: Crisp 1-art-pixel `#38261c` dark warm-brown silhouette outline around the body, legs & tail
  for (let y = 1; y < ART_H - 1; y++) {
    const rowOff = y * ART_W;
    for (let x = 1; x < ART_W - 1; x++) {
      const idx = rowOff + x;
      if (opaqueMask[idx]) continue;
      if (
        opaqueMask[idx - 1] ||
        opaqueMask[idx + 1] ||
        opaqueMask[idx - ART_W] ||
        opaqueMask[idx + ART_W]
      ) {
        u32[idx] = OUTLINE_U32;
      }
    }
  }

  // Step 3: Stamp the 100%-exact 52x44 pixel-art head from mascot-cat-butterfly.webp (with inverse NN rotation!)
  const headSrc = blink > 0.62 ? HEAD_BLINK_U32 : HEAD_OPEN_U32;
  // Neck pivot inside the 52x44 head sprite sits at (24, 34) right above the rounded cream chin
  const pivX = 24;
  const pivY = 34;
  const clampedAng = clamp(headAngle, -0.34, 0.34);
  const cosA = Math.cos(-clampedAng);
  const sinA = Math.sin(-clampedAng);

  // Bounding box in destination buffer
  const dstMinX = Math.max(0, Math.floor(neckArtX - 36));
  const dstMaxX = Math.min(ART_W - 1, Math.ceil(neckArtX + 36));
  const dstMinY = Math.max(0, Math.floor(neckArtY - 42));
  const dstMaxY = Math.min(ART_H - 1, Math.ceil(neckArtY + 18));

  for (let dy = dstMinY; dy <= dstMaxY; dy++) {
    const ry = dy - neckArtY;
    for (let dx = dstMinX; dx <= dstMaxX; dx++) {
      const rx = dx - neckArtX;
      const sx = Math.round(rx * cosA - ry * sinA + pivX);
      const sy = Math.round(rx * sinA + ry * cosA + pivY);
      if (sx < 0 || sx >= HEAD_W || sy < 0 || sy >= HEAD_H) continue;
      const col = headSrc[sy * HEAD_W + sx];
      if (col !== 0) {
        u32[dy * ART_W + dx] = col;
      }
    }
  }

  offCtx.putImageData(imgData, 0, 0);
}

/**
 * Draws the 3D-lit luminous golden brand dot "." with specular highlight & impact shockwave ring.
 */
function drawGoldenDot(ctx, cx, cy, radius, alpha, ringProgress, isDarkBg) {
  if (alpha <= 0.005 || radius <= 0.2) return;
  ctx.save();
  ctx.globalAlpha = clamp01(alpha);

  if (ringProgress > 0.001 && ringProgress < 0.999) {
    const rp = easeOutCubic(ringProgress);
    const ringAlpha = (1 - rp) * 0.72;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * (1.05 + rp * 2.15), 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 214, 92, ${ringAlpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, radius * 0.16 * (1 - rp * 0.7));
    ctx.stroke();

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - 0.35;
      const dist = radius * (1.1 + rp * 2.55);
      const sx = cx + Math.cos(a) * dist;
      const sy = cy + Math.sin(a) * dist;
      const sr = Math.max(1, radius * 0.18 * (1 - rp));
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 232, 138, ${((1 - rp) * 0.88).toFixed(3)})`;
      ctx.fill();
    }
  }

  if (isDarkBg) {
    const glow = ctx.createRadialGradient(cx, cy, radius * 0.2, cx, cy, radius * 2.3);
    glow.addColorStop(0, "rgba(255, 198, 66, 0.36)");
    glow.addColorStop(1, "rgba(255, 198, 66, 0)");
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 2.3, 0, Math.PI * 2);
    ctx.fillStyle = glow;
    ctx.fill();
  }

  const grad = ctx.createRadialGradient(
    cx - radius * 0.34,
    cy - radius * 0.36,
    radius * 0.08,
    cx,
    cy,
    radius * 1.04
  );
  grad.addColorStop(0, "#fff4b0");
  grad.addColorStop(0.36, "#f7b32b");
  grad.addColorStop(0.82, "#d87c10");
  grad.addColorStop(1, "#9a4a05");

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  ctx.translate(cx - radius * 0.32, cy - radius * 0.34);
  ctx.rotate(-0.52);
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 0.3, radius * 0.14, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.64)";
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/**
 * World-locked zero-slip leisurely feline walk step (in art-pixel units).
 */
function computeZeroSlipStep(walkDistArt, strideLenArt, phaseOffset, neutralArtX, liftArtH) {
  const cycles = walkDistArt / strideLenArt + phaseOffset;
  const stepIdx = Math.floor(cycles);
  const u = cycles - stepIdx;
  const stanceFrac = 0.69;

  const halfStride = strideLenArt * 0.44;
  if (u < stanceFrac) {
    const s = u / stanceFrac;
    return {
      x: neutralArtX + lerp(halfStride, -halfStride, s),
      y: 0,
      swing: 0,
      droop: 0,
    };
  }
  const w = (u - stanceFrac) / (1 - stanceFrac);
  const lift = Math.sin(Math.pow(w, 0.88) * Math.PI);
  const wristFold = Math.sin(clamp01(w * 1.15) * Math.PI) * (1 - smoothstep(0.72, 1.0, w));
  return {
    x: neutralArtX + lerp(-halfStride, halfStride, easeInOutCubic(w)),
    y: -lift * liftArtH,
    swing: lift,
    droop: wristFold * 0.78,
  };
}

function dampedSpringImpulse(dt, amp, riseSec = 0.055, decay = 7.4, freq = 20.5) {
  if (dt <= 0 || dt > 1.3) return 0;
  if (dt < riseSec) {
    return amp * Math.sin((dt / riseSec) * (Math.PI * 0.5));
  }
  const u = dt - riseSec;
  return amp * Math.exp(-decay * u) * Math.cos(freq * u);
}

/**
 * Mounts the reusable "Tori.education" pixel-art golden tabby cat + kinetic typography animation.
 */
export function mountToriBrandAnimation(containerEl, options = {}) {
  if (!containerEl) {
    return { play() {}, replay() {}, pause() {}, destroy() {}, setTime() {}, getDebugState() { return {}; } };
  }

  const variant = options.variant === "intro" ? "intro" : "footer";
  const loop = options.loop ?? variant === "footer";
  const autoPlay = options.autoPlay !== false;
  const onComplete = typeof options.onComplete === "function" ? options.onComplete : null;
  const isDarkBg = variant === "intro";

  containerEl.innerHTML = `
    <div class="tori-brand-lockup is-${variant}" role="img" aria-label="Tori.education">
      <div class="tori-brand-inner">
        <span class="tori-baseline-probe" aria-hidden="true"></span>
        <span class="tori-word-tori" aria-hidden="true">
          <span class="tori-letter-t">T</span><span class="tori-ori-mask"><span class="tori-ori-track"><span class="tori-ori-char">o</span><span class="tori-ori-char">r</span><span class="tori-ori-char">i</span></span></span>
        </span>
        <span class="tori-cat-slot" aria-hidden="true"></span>
        <span class="tori-word-edu" aria-hidden="true">
          ${EDU_LETTERS.map((ch) => `<span class="tori-edu-char">${ch}</span>`).join("")}
        </span>
        <canvas class="tori-cat-canvas" aria-hidden="true"></canvas>
      </div>
    </div>
  `;

  const lockup = containerEl.querySelector(".tori-brand-lockup");
  const inner = containerEl.querySelector(".tori-brand-inner");
  const baselineProbe = containerEl.querySelector(".tori-baseline-probe");
  const toriWord = containerEl.querySelector(".tori-word-tori");
  const letterT = containerEl.querySelector(".tori-letter-t");
  const oriTrack = containerEl.querySelector(".tori-ori-track");
  const oriChars = [...containerEl.querySelectorAll(".tori-ori-char")];
  const toriChars = [letterT, ...oriChars];
  const catSlot = containerEl.querySelector(".tori-cat-slot");
  const eduChars = [...containerEl.querySelectorAll(".tori-edu-char")];
  const catCanvas = containerEl.querySelector(".tori-cat-canvas");
  const ctx = catCanvas.getContext("2d");

  // Reusable 152x124 offscreen art-pixel canvas for razor-crisp pixel art (0 allocations per frame!)
  const offCanvas = document.createElement("canvas");
  offCanvas.width = ART_W;
  offCanvas.height = ART_H;
  const offCtx = offCanvas.getContext("2d", { willReadFrequently: true });

  let metrics = {
    innerW: 640,
    innerH: 120,
    toriLeft: 0,
    toriRight: 210,
    toriCenterX: 105,
    toriFontPx: 112,
    xHeightPx: 56,
    perchSurfaceY: 38,
    perchX: 122,
    tW: 64,
    slotCx: 226,
    baselineY: 94,
    catS: 78,
    artScale: 1.05,
    dotRadius: 11,
    tShiftX: 220,
    toriShiftX: 160,
    padLeft: 210,
    padRight: 185,
    padTop: 215,
    padBottom: 48,
    dpr: 1,
  };

  let lastDebugState = {
    time: 0,
    phase: "init",
    catX: 0,
    catY: 0,
    zIndex: 1,
    morphToDot: 0,
    perchX: 0,
    tailUpright: false,
    letterScales: { T: 1, o: 1, r: 1, i: 1 },
  };

  const measure = () => {
    const prevInner = inner.style.transform;
    const prevTrack = oriTrack.style.transform;
    const prevCharTransforms = toriChars.map((el) => el.style.transform);
    inner.style.transform = "none";
    oriTrack.style.transform = "none";
    for (const el of toriChars) el.style.transform = "none";

    const innerRect = inner.getBoundingClientRect();
    const toriRect = toriWord.getBoundingClientRect();
    const tRect = letterT.getBoundingClientRect();
    const oRect = oriChars[0]?.getBoundingClientRect();
    const rRect = oriChars[1]?.getBoundingClientRect();
    const slotRect = catSlot.getBoundingClientRect();
    const baseRect = baselineProbe.getBoundingClientRect();

    inner.style.transform = prevInner;
    oriTrack.style.transform = prevTrack;
    for (let i = 0; i < toriChars.length; i++) {
      toriChars[i].style.transform = prevCharTransforms[i];
    }

    if (innerRect.width <= 0 || toriRect.height <= 0) return;

    const toriFontPx = parseFloat(getComputedStyle(toriWord).fontSize) || toriRect.height;
    const baselineY = baseRect.bottom - innerRect.top;
    const xHeightPx = toriFontPx * 0.502;
    const perchSurfaceY = baselineY - xHeightPx;

    const toriLeft = toriRect.left - innerRect.left;
    const toriRight = toriRect.right - innerRect.left;
    const oCx = oRect && oRect.width > 0 ? oRect.left - innerRect.left + oRect.width * 0.5 : toriLeft + (toriRight - toriLeft) * 0.44;
    const rCx = rRect && rRect.width > 0 ? rRect.left - innerRect.left + rRect.width * 0.5 : toriLeft + (toriRight - toriLeft) * 0.72;
    const perchX = (oCx + rCx) * 0.52;

    // Standing pixel cat is ~88 art px tall -> scale so cat height ~ 0.90 * toriFontPx!
    const catS = Math.max(36, toriFontPx * 0.78);
    const artScale = Math.max(0.55, (toriFontPx * 0.92) / 88);
    const dotRadius = Math.max(4.6, toriFontPx * 0.095);

    const padLeft = Math.ceil(catS * 3.0);
    const padRight = Math.ceil(catS * 2.5);
    const padTop = Math.ceil(toriFontPx * 2.1);
    const padBottom = Math.ceil(toriFontPx * 0.48);
    const cssW = Math.ceil(innerRect.width + padLeft + padRight);
    const cssH = Math.ceil(innerRect.height + padTop + padBottom);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    catCanvas.style.left = `${-padLeft}px`;
    catCanvas.style.top = `${-padTop}px`;
    catCanvas.style.width = `${cssW}px`;
    catCanvas.style.height = `${cssH}px`;
    const targetW = Math.max(2, Math.round(cssW * dpr));
    const targetH = Math.max(2, Math.round(cssH * dpr));
    if (catCanvas.width !== targetW || catCanvas.height !== targetH) {
      catCanvas.width = targetW;
      catCanvas.height = targetH;
    }

    metrics = {
      innerW: innerRect.width,
      innerH: innerRect.height,
      toriLeft,
      toriRight,
      toriCenterX: (toriLeft + toriRight) * 0.5,
      toriFontPx,
      xHeightPx,
      perchSurfaceY,
      perchX,
      tW: tRect.width,
      slotCx: slotRect.left - innerRect.left + slotRect.width * 0.5,
      baselineY,
      catS,
      artScale,
      dotRadius,
      tShiftX: Math.max(0, (innerRect.width - tRect.width) * 0.5),
      toriShiftX: Math.max(0, (innerRect.width - toriRect.width) * 0.48),
      padLeft,
      padRight,
      padTop,
      padBottom,
      dpr,
    };
  };

  // ==================== TIMELINE CHECKPOINTS (balanced 2.80s walk, 100% identical visuals & effects!) ====================
  const T_T_END = 0.34;
  const T_ORI_START = 0.32;
  const T_ORI_END = 0.96;
  const T_WALK_START = 0.96;
  const T_WALK_END = 3.76;        // Balanced 2.80s stroll wagging striped cream-tipped tail (1.5x brisker!)
  const T_TURN_END = 3.98;        // Smooth foreshortened turn to face right
  const T_CROUCH_END = 4.26;      // Cute pounce crouch aiming up at "o"-"r"
  const T_LAUNCH_END = 4.38;      // Hind-leg push-off
  const T_LAND_FRONT = 4.74;      // Forepaws touch down on "r" -> elastic impact #1
  const T_LAND_BACK = 4.80;       // Hindpaws touch down on "o" (~60ms later)
  const T_JUMP_UP_END = 4.92;     // Soft landing absorption complete
  const T_COIL_DOWN_START = 5.14; // Poised balance & downward gaze -> coil at EXACT SAME perchX
  const T_PERCH_END = 5.38;       // Leap down launch from EXACT SAME perchX -> elastic recoil #2
  const T_JUMP_DOWN_END = 5.90;   // Graceful dive & curl morph into golden dot "."
  const T_EDU_START = 5.86;       // Shockwave domino-wave reveal of "education"
  const T_SHEEN_START = 6.58;     // Unified diagonal warm-gold specular light sweep
  const T_SHEEN_END = 7.16;
  const PLAY_DURATION = 7.28;
  const FOOTER_HOLD_END = 9.70;
  const FOOTER_RESET_END = 10.40;

  const computeToriLetterElastic = (t, idx) => {
    const landDelays = [0.09, 0.055, 0.0, 0.025];
    const landAmps = [-0.06, -0.165, -0.185, -0.115];
    const landTilts = [1.4, 2.4, -2.2, -2.6];

    const dtLand = t - (T_LAND_FRONT + landDelays[idx]);
    let dSy = dampedSpringImpulse(dtLand, landAmps[idx], 0.052, 7.2, 20.0);

    const coilWeights = [0.02, 0.068, 0.075, 0.032];
    if (t >= T_COIL_DOWN_START && t < T_PERCH_END) {
      const cp = smoothstep(T_COIL_DOWN_START, T_PERCH_END, t);
      dSy -= coilWeights[idx] * cp;
    }

    const recoilAmps = [0.028, 0.088, 0.096, 0.048];
    const dtRecoil = t - (T_PERCH_END + (idx === 0 ? 0.04 : 0));
    dSy += dampedSpringImpulse(dtRecoil, recoilAmps[idx], 0.045, 7.8, 21.5);

    const sy = clamp(1 + dSy, 0.76, 1.14);
    const sx = 1 / Math.sqrt(sy);
    const tiltDeg = (1 - sy) * landTilts[idx] * 6.5;
    return { sy, sx, tiltDeg };
  };

  const renderAtTime = (rawTime) => {
    const m = metrics;
    const t = Math.max(0, rawTime);
    const S = m.catS;
    const aScale = m.artScale;

    // 1. Optical horizontal centering glide (preserved unchanged)
    let shiftX = 0;
    const centerFactor = variant === "intro" ? 1 : 0.62;
    if (t < T_ORI_START) {
      shiftX = m.tShiftX * centerFactor;
    } else if (t < T_ORI_END) {
      const k = easeOutQuint((t - T_ORI_START) / (T_ORI_END - T_ORI_START));
      shiftX = lerp(m.tShiftX, m.toriShiftX, k) * centerFactor;
    } else if (t < T_PERCH_END) {
      shiftX = m.toriShiftX * centerFactor;
    } else if (t < T_JUMP_DOWN_END + 0.36) {
      const k = easeInOutCubic((t - T_PERCH_END) / (T_JUMP_DOWN_END + 0.36 - T_PERCH_END));
      shiftX = m.toriShiftX * (1 - k) * centerFactor;
    } else if (t <= FOOTER_HOLD_END) {
      shiftX = 0;
    } else {
      const k = easeInOutCubic((t - FOOTER_HOLD_END) / (FOOTER_RESET_END - FOOTER_HOLD_END));
      shiftX = m.tShiftX * k * centerFactor;
    }
    inner.style.transform = `translate3d(${shiftX.toFixed(2)}px, 0, 0)`;

    const sheenWave = (normPos) => {
      if (t < T_SHEEN_START || t > T_SHEEN_END) return 0;
      const head = lerp(-0.25, 1.25, easeInOutCubic((t - T_SHEEN_START) / (T_SHEEN_END - T_SHEEN_START)));
      return Math.exp(-Math.pow((normPos - head) / 0.16, 2));
    };

    const elT = computeToriLetterElastic(t, 0);
    const elO = computeToriLetterElastic(t, 1);
    const elR = computeToriLetterElastic(t, 2);
    const elI = computeToriLetterElastic(t, 3);
    const toriElastic = [elT, elO, elR, elI];

    // 2. Kinetic Entrance of "T" (preserved unchanged)
    const tSheen = sheenWave(0.06);
    if (t < T_T_END) {
      const p = clamp01(t / T_T_END);
      const pop = easeOutBack(p, 1.45);
      const yPct = lerp(44, 0, easeOutQuint(p));
      const skew = lerp(-13, 0, easeOutCubic(p));
      const sy = lerp(1.16, 1, pop);
      const sx = 1 / Math.sqrt(Math.max(0.5, sy));
      const clipBottom = Math.max(0, lerp(100, -14, easeOutCubic(p)));
      const goldFlash = Math.sin(p * Math.PI) * 0.72;

      letterT.style.opacity = String(clamp01(p * 4.2));
      letterT.style.clipPath = `inset(-24% -24% ${clipBottom.toFixed(1)}% -24%)`;
      letterT.style.transform = `translate3d(0, ${yPct.toFixed(1)}%, 0) skewX(${skew.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      letterT.style.textShadow = goldFlash > 0.05
        ? `0 0 ${(goldFlash * 18).toFixed(1)}px rgba(255, 206, 84, ${(goldFlash * 0.55).toFixed(2)})`
        : "none";
    } else {
      const impactGlow = Math.abs(1 - elT.sy) * 4.5 + tSheen * 0.75;
      letterT.style.opacity = "1";
      letterT.style.clipPath = "none";
      letterT.style.transform = `rotate(${elT.tiltDeg.toFixed(2)}deg) scale(${elT.sx.toFixed(4)}, ${elT.sy.toFixed(4)})`;
      letterT.style.textShadow = impactGlow > 0.06
        ? `0 0 ${(impactGlow * 14).toFixed(1)}px rgba(255, 202, 72, ${Math.min(0.62, impactGlow * 0.48).toFixed(2)})`
        : "none";
    }

    // 3. Slingshot Accordion Sprint of "o r i" (preserved unchanged)
    if (t < T_ORI_START) {
      oriTrack.style.transform = "translate3d(-112%, 0, 0)";
      for (const ch of oriChars) {
        ch.style.opacity = "0";
        ch.style.transform = "none";
        ch.style.textShadow = "none";
      }
    } else if (t < T_ORI_END) {
      const p = clamp01((t - T_ORI_START) / (T_ORI_END - T_ORI_START));
      const slide = easeOutBack(p, 0.75);
      const velSkew = Math.sin(p * Math.PI) * -13.5 * (1 - p * 0.55);
      oriTrack.style.transform = `translate3d(${(-112 * (1 - slide)).toFixed(2)}%, 0, 0)`;

      for (let i = 0; i < oriChars.length; i++) {
        const cp = clamp01((p - i * 0.075) / (1 - i * 0.075));
        const brake = Math.sin(cp * Math.PI);
        const accordionX = (1 - easeOutCubic(cp)) * -(10 + i * 7);
        const stretchX = 1 + brake * 0.14;
        const stretchY = 1 / Math.sqrt(stretchX);
        const trail = brake * (1 - cp * 0.4);
        oriChars[i].style.opacity = String(clamp01(cp * 3.8));
        oriChars[i].style.transform = `translate3d(${accordionX.toFixed(1)}px, 0, 0) skewX(${(velSkew * (0.85 + i * 0.14)).toFixed(2)}deg) scale(${stretchX.toFixed(3)}, ${stretchY.toFixed(3)})`;
        oriChars[i].style.textShadow = trail > 0.06
          ? `${(-trail * 8).toFixed(1)}px 0 ${(trail * 10).toFixed(1)}px rgba(245, 166, 35, ${(trail * 0.65).toFixed(2)})`
          : "none";
      }
    } else if (t <= FOOTER_HOLD_END) {
      oriTrack.style.transform = "translate3d(0%, 0, 0)";
      for (let i = 0; i < oriChars.length; i++) {
        const el = toriElastic[i + 1];
        const chSheen = sheenWave(0.14 + i * 0.08);
        const glow = Math.abs(1 - el.sy) * 4.2 + chSheen * 0.85;
        oriChars[i].style.opacity = "1";
        oriChars[i].style.transform = `rotate(${el.tiltDeg.toFixed(2)}deg) scale(${el.sx.toFixed(4)}, ${el.sy.toFixed(4)})`;
        oriChars[i].style.textShadow = glow > 0.05
          ? `0 0 ${(glow * 14).toFixed(1)}px rgba(255, 206, 78, ${Math.min(0.72, glow * 0.55).toFixed(2)})`
          : "none";
      }
    } else {
      const rp = clamp01((t - FOOTER_HOLD_END) / 0.46);
      const slide = easeInCubic(rp);
      oriTrack.style.transform = `translate3d(${(-112 * slide).toFixed(2)}%, 0, 0)`;
      for (const ch of oriChars) {
        ch.style.opacity = String(1 - slide);
        ch.style.transform = "none";
        ch.style.textShadow = "none";
      }
    }

    // 4. Shockwave Domino-Wave Reveal of "education" (preserved unchanged)
    if (t < T_EDU_START) {
      for (const el of eduChars) {
        el.style.opacity = "0";
        el.style.transform = "translate3d(-10px, 52%, 0) rotate(-14deg) skewX(-12deg) scale(0.75, 0.14)";
        el.style.textShadow = "none";
      }
    } else if (t <= FOOTER_HOLD_END) {
      for (let i = 0; i < eduChars.length; i++) {
        const p = clamp01((t - (T_EDU_START + i * 0.048)) / 0.34);
        const el = eduChars[i];
        const chSheen = sheenWave(0.42 + i * 0.062);

        if (p <= 0.001) {
          el.style.opacity = "0";
          el.style.transform = "translate3d(-10px, 52%, 0) rotate(-14deg) skewX(-12deg) scale(0.75, 0.14)";
          el.style.textShadow = "none";
        } else if (p >= 0.999) {
          el.style.opacity = "1";
          el.style.transform = "translate3d(0, 0, 0) scale(1, 1)";
          el.style.textShadow = chSheen > 0.06
            ? `0 0 ${(chSheen * 14).toFixed(1)}px rgba(255, 206, 78, ${(chSheen * 0.65).toFixed(2)})`
            : "none";
        } else {
          const pop = easeOutBack(p, 1.72);
          const sy = Math.max(0.14, pop);
          const sx = 1 / Math.sqrt(Math.min(1.18, sy));
          const tx = lerp(-10, 0, easeOutCubic(p));
          const ty = lerp(46, 0, easeOutQuint(p));
          const rot = lerp(-13, 0, easeOutBack(p, 1.2));
          const skew = lerp(-11, 0, easeOutCubic(p));
          const crestGold = Math.sin(p * Math.PI) * 0.9 + chSheen * 0.8;

          el.style.opacity = String(clamp01(p * 3.8));
          el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}%, 0) rotate(${rot.toFixed(2)}deg) skewX(${skew.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
          el.style.textShadow = crestGold > 0.08
            ? `0 0 ${(crestGold * 16).toFixed(1)}px rgba(255, 200, 68, ${Math.min(0.75, crestGold * 0.62).toFixed(2)})`
            : "none";
        }
      }
    } else {
      const rt = clamp01((t - FOOTER_HOLD_END) / 0.44);
      for (let i = 0; i < eduChars.length; i++) {
        const rev = eduChars.length - 1 - i;
        const p = 1 - clamp01((rt - rev * 0.036) / 0.46);
        eduChars[i].style.opacity = String(p);
        eduChars[i].style.transform = `translate3d(0, ${((1 - p) * 26).toFixed(1)}%, 0) scale(${lerp(0.86, 1, p).toFixed(3)})`;
        eduChars[i].style.textShadow = "none";
      }
    }

    // ==================== 5. 100%-EXACT PIXEL-ART BUTTERFLY TABBY CAT ====================
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, catCanvas.width, catCanvas.height);
    ctx.setTransform(m.dpr, 0, 0, m.dpr, m.padLeft * m.dpr, m.padTop * m.dpr);

    const walkStartX = m.toriRight + S * 0.96;
    const walkEndX = m.toriLeft - S * 0.88;
    const perchX = m.perchX;
    const avgPerchSy = (elO.sy + elR.sy) * 0.5;
    const perchElasticDropY = (1 - avgPerchSy) * m.xHeightPx;
    const perchY = m.perchSurfaceY + perchElasticDropY;
    const dotRestY = m.baselineY - m.dotRadius * 0.88;

    let phase = "hidden";
    let zIndex = 1;
    let catX = walkStartX;
    let catY = m.baselineY;
    let turnYaw = -1;
    let catOpacity = 0;
    let morphToDot = 0;
    let dotScale = 1;
    let ringProgress = 0;

    // Art-pixel skeletal coordinates (origin at ground y=0, +x right, +y down)
    let pelvis = { x: -23, y: -36 };
    let midSpine = { x: -2, y: -36 };
    let shoulder = { x: 16, y: -38 };
    let neck = { x: 24, y: -50 };
    let headAngle = 0.0;
    let blink = 0;
    let scapulaLift = 0;
    let bodyPitch = 0;
    let shadowAlpha = 0;
    let shadowY = m.baselineY;
    let shadowRx = S * 0.62;

    let tailOpts = {
      uprightAmount: 1,
      tailWavePhase: t * 5.2,
      waveAmp: 1.35,
      crouchAngle: -Math.PI * 0.88,
      tailCurl: 0.08,
    };

    let pawBL = { x: -22, y: 0, hockTilt: 0.4, pawPitch: 0, curl: 0 };
    let pawBR = { x: -15, y: 0, hockTilt: 0.4, pawPitch: 0, curl: 0 };
    let pawFL = { x: 15, y: 0, wristDroop: 0, pawPitch: 0 };
    let pawFR = { x: 23, y: 0, wristDroop: 0, pawPitch: 0 };

    // Stage A (0.96 -> 5.16): Slow, unhurried 4.20s stroll BEHIND "Tori" wagging striped cream-tipped tail!
    if (t >= T_WALK_START && t < T_WALK_END) {
      phase = "walk";
      zIndex = 1;
      const p = clamp01((t - T_WALK_START) / (T_WALK_END - T_WALK_START));
      const walkProg = lerp(p, easeInOutCubic(p), 0.28);
      catX = lerp(walkStartX, walkEndX, walkProg);
      catY = m.baselineY;
      turnYaw = -1;
      catOpacity = smoothstep(0, 0.08, p);

      const totalDistArt = Math.abs(walkStartX - walkEndX) / aScale;
      const walkedDistArt = walkProg * totalDistArt;
      const strideLenArt = 32; // Compact cute kitten steps (~6.5 padded steps over 4.20s!)
      const liftArtH = 6.2;

      const sBL = computeZeroSlipStep(walkedDistArt, strideLenArt, 0.0, -21, liftArtH);
      const sFL = computeZeroSlipStep(walkedDistArt, strideLenArt, 0.24, 15, liftArtH);
      const sBR = computeZeroSlipStep(walkedDistArt, strideLenArt, 0.5, -18, liftArtH);
      const sFR = computeZeroSlipStep(walkedDistArt, strideLenArt, 0.74, 19, liftArtH);

      const gaitRad = (walkedDistArt / strideLenArt) * Math.PI * 2;
      pawBL = { x: sBL.x, y: sBL.y, hockTilt: 0.4 + sBL.swing * 0.2, pawPitch: -sBL.swing * 0.16, curl: sBL.swing * 0.28 };
      pawBR = { x: sBR.x, y: sBR.y, hockTilt: 0.4 + sBR.swing * 0.2, pawPitch: -sBR.swing * 0.16, curl: sBR.swing * 0.28 };
      pawFL = { x: sFL.x, y: sFL.y, wristDroop: sFL.droop, pawPitch: sFL.swing * 0.12 };
      pawFR = { x: sFR.x, y: sFR.y, wristDroop: sFR.droop, pawPitch: sFR.swing * 0.12 };

      const shoulderBob = Math.sin(gaitRad * 2) * 1.1;
      const pelvisBob = Math.sin(gaitRad * 2 + 1.35) * 1.2;
      scapulaLift = Math.max(0, Math.sin(gaitRad + 1.05)) * 0.06;

      pelvis = { x: -23, y: -36 + pelvisBob };
      midSpine = { x: -2, y: -36 + (shoulderBob + pelvisBob) * 0.42 };
      shoulder = { x: 16, y: -38 - shoulderBob };
      neck = { x: 23, y: -50 + shoulderBob * 0.2 };
      headAngle = Math.sin(gaitRad) * 0.03;

      // Striped cream-tipped tail raised & wagging playfully back and forth (vẫy đuôi qua lại)!
      tailOpts = {
        uprightAmount: 1.0,
        tailWavePhase: (t - T_WALK_START) * 5.6,
        waveAmp: 1.38,
        crouchAngle: -Math.PI * 0.86,
        tailCurl: 0.06,
      };

      // Two adorable happy "^ ^" blinks during the slow 4.20s stroll
      blink =
        Math.exp(-Math.pow((p - 0.32) / 0.024, 2)) +
        Math.exp(-Math.pow((p - 0.72) / 0.024, 2));
      shadowAlpha = catOpacity * (isDarkBg ? 0.24 : 0.28);
      shadowY = m.baselineY;
      shadowRx = S * 0.64;
    }
    // Stage B (5.16 -> 5.66): Smooth turn + cute pounce crouch aiming UP at "Tori"
    else if (t >= T_WALK_END && t < T_CROUCH_END) {
      phase = "crouch";
      zIndex = 5;
      catX = walkEndX;
      catY = m.baselineY;
      catOpacity = 1;

      const turnP = clamp01((t - T_WALK_END) / (T_TURN_END - T_WALK_END));
      const rawYaw = lerp(-1, 1, easeInOutCubic(turnP));
      turnYaw = Math.abs(rawYaw) < 0.24 ? (rawYaw < 0 ? -0.24 : 0.24) : rawYaw;

      const coilP = smoothstep(T_TURN_END - 0.04, T_CROUCH_END, t);
      pelvis = { x: -24 - coilP * 4, y: lerp(-36, -26, coilP) };
      midSpine = { x: -3, y: lerp(-36, -29, coilP) };
      shoulder = { x: 16 - coilP * 2, y: lerp(-38, -31, coilP) };
      neck = { x: lerp(23, 22, coilP), y: lerp(-50, -44, coilP) };
      headAngle = lerp(0.0, -0.24, coilP);

      tailOpts = {
        uprightAmount: 1 - coilP,
        tailWavePhase: t * 5.0,
        waveAmp: lerp(1.0, 0.38, coilP),
        crouchAngle: -Math.PI * 0.92,
        tailCurl: lerp(0.06, 0.25, coilP),
      };

      pawBL = { x: -22, y: 0, hockTilt: lerp(0.4, 0.58, coilP), pawPitch: 0, curl: 0 };
      pawBR = { x: -15, y: 0, hockTilt: lerp(0.4, 0.58, coilP), pawPitch: 0, curl: 0 };
      pawFL = { x: 15, y: 0, wristDroop: 0, pawPitch: 0 };
      pawFR = { x: 23, y: 0, wristDroop: 0, pawPitch: 0 };
      shadowAlpha = isDarkBg ? 0.26 : 0.3;
      shadowY = m.baselineY;
      shadowRx = S * lerp(0.62, 0.7, coilP);
    }
    // Stage C (5.66 -> 6.32): Natural feline leap UP onto SINGLE perch spot on "Tori" ("o"-"r")!
    else if (t >= T_CROUCH_END && t < T_JUMP_UP_END) {
      phase = "jump_up";
      zIndex = 5;
      turnYaw = 1;
      catOpacity = 1;

      if (t < T_LAUNCH_END) {
        const u = clamp01((t - T_CROUCH_END) / (T_LAUNCH_END - T_CROUCH_END));
        const e = easeInCubic(u);
        catX = lerp(walkEndX, walkEndX + (perchX - walkEndX) * 0.14, e);
        catY = lerp(m.baselineY, m.baselineY - m.xHeightPx * 0.16, e);
        bodyPitch = lerp(-0.08, -0.44, e);

        pelvis = { x: -28, y: lerp(-26, -38, e) };
        midSpine = { x: -2, y: lerp(-29, -41, e) };
        shoulder = { x: 19, y: lerp(-31, -43, e) };
        neck = { x: 27, y: lerp(-44, -55, e) };
        headAngle = lerp(-0.24, -0.1, e);

        tailOpts = {
          uprightAmount: 0,
          tailWavePhase: t * 4.0,
          waveAmp: 0.28,
          crouchAngle: -Math.PI * 0.88,
          tailCurl: 0.08,
        };

        pawBL = { x: lerp(-22, -36, e), y: lerp(0, 2, e), hockTilt: lerp(0.58, 0.18, e), pawPitch: 0.3 * e, curl: 0 };
        pawBR = { x: lerp(-15, -30, e), y: lerp(0, 1, e), hockTilt: lerp(0.58, 0.2, e), pawPitch: 0.28 * e, curl: 0 };
        pawFL = { x: lerp(15, 34, e), y: -16 * e, wristDroop: 0.38 * e, pawPitch: -0.18 * e };
        pawFR = { x: lerp(23, 40, e), y: -19 * e, wristDroop: 0.38 * e, pawPitch: -0.18 * e };
        shadowAlpha = (1 - e * 0.7) * (isDarkBg ? 0.22 : 0.28);
        shadowY = m.baselineY;
        shadowRx = S * (0.64 - e * 0.24);
      } else if (t < T_LAND_FRONT) {
        const u = clamp01((t - T_LAUNCH_END) / (T_LAND_FRONT - T_LAUNCH_END));
        const startX = walkEndX + (perchX - walkEndX) * 0.14;
        const startY = m.baselineY - m.xHeightPx * 0.16;
        const apexBoost = Math.max(S * 0.86, m.toriFontPx * 0.72);
        const arc = 4 * u * (1 - u);
        catX = lerp(startX, perchX, u);
        catY = lerp(startY, perchY, easeOutCubic(u)) - arc * apexBoost;

        bodyPitch = lerp(-0.44, 0.26, easeInOutCubic(u));
        const stretch = Math.sin(u * Math.PI);
        const archUp = Math.pow(arc, 1.2) * 8;

        pelvis = { x: -29 - stretch * 4, y: -38 };
        midSpine = { x: 0, y: -40 - archUp };
        shoulder = { x: 20 + stretch * 3, y: -39 };
        neck = { x: 28, y: -50 };
        headAngle = lerp(-0.1, 0.14, u);

        tailOpts = {
          uprightAmount: lerp(0, 0.24, u),
          tailWavePhase: t * 3.8,
          waveAmp: 0.34,
          crouchAngle: -Math.PI * 0.85,
          tailCurl: lerp(0.06, 0.24, u),
        };

        const reach = smoothstep(0.35, 1.0, u);
        pawFL = { x: lerp(38, 22, reach), y: lerp(-8, -1, reach), wristDroop: lerp(0.38, 0.08, reach), pawPitch: lerp(-0.16, 0.05, reach) };
        pawFR = { x: lerp(44, 28, reach), y: lerp(-10, -2, reach), wristDroop: lerp(0.38, 0.08, reach), pawPitch: lerp(-0.16, 0.05, reach) };
        const tuck = smoothstep(0.38, 1.0, u);
        pawBL = { x: lerp(-42, -22, tuck), y: lerp(-4, -9, tuck), hockTilt: lerp(0.18, 0.44, tuck), pawPitch: lerp(0.32, 0.08, tuck), curl: 0.2 };
        pawBR = { x: lerp(-36, -16, tuck), y: lerp(-3, -7, tuck), hockTilt: lerp(0.2, 0.44, tuck), pawPitch: lerp(0.3, 0.08, tuck), curl: 0.2 };
        shadowAlpha = 0;
      } else {
        const u = clamp01((t - T_LAND_FRONT) / (T_JUMP_UP_END - T_LAND_FRONT));
        const hindTouch = clamp01((t - T_LAND_FRONT) / (T_LAND_BACK - T_LAND_FRONT));
        const absorb = Math.sin(u * Math.PI);

        catX = perchX;
        catY = perchY;
        bodyPitch = lerp(0.18, 0.0, easeOutCubic(u));

        pelvis = { x: -22, y: lerp(-40, -34, easeOutCubic(hindTouch)) + absorb * 4 };
        midSpine = { x: -2, y: -36 + absorb * 4 };
        shoulder = { x: 16, y: -37 + absorb * 6 };
        neck = { x: 23, y: -49 + absorb * 5 };
        headAngle = lerp(0.12, 0.06, u);

        tailOpts = {
          uprightAmount: lerp(0.24, 0.85, easeOutCubic(u)),
          tailWavePhase: t * 4.0,
          waveAmp: 0.55,
          crouchAngle: -Math.PI * 0.72,
          tailCurl: 0.16,
        };

        pawFL = { x: 16, y: 0, wristDroop: 0, pawPitch: 0 };
        pawFR = { x: 23, y: 0, wristDroop: 0, pawPitch: 0 };
        pawBL = { x: -22, y: lerp(-9, 0, easeOutCubic(hindTouch)), hockTilt: lerp(0.46, 0.48, hindTouch), pawPitch: 0, curl: 0 };
        pawBR = { x: -15, y: lerp(-7, 0, easeOutCubic(hindTouch)), hockTilt: lerp(0.46, 0.48, hindTouch), pawPitch: 0, curl: 0 };

        shadowAlpha = (isDarkBg ? 0.28 : 0.24) * easeOutCubic(u);
        shadowY = perchY;
        shadowRx = S * 0.6;
      }
    }
    // Stage D (6.32 -> 6.78): Stay at EXACT SAME perchX -> poise, gaze down & coil!
    else if (t >= T_JUMP_UP_END && t < T_PERCH_END) {
      phase = "perch";
      zIndex = 5;
      turnYaw = 1;
      catX = perchX;
      catY = perchY;
      catOpacity = 1;

      const coilP = smoothstep(T_COIL_DOWN_START, T_PERCH_END, t);
      const settleP = smoothstep(T_JUMP_UP_END, T_COIL_DOWN_START, t);

      bodyPitch = lerp(0.0, 0.12, coilP);
      pelvis = { x: lerp(-22, -25, coilP), y: lerp(-36, -29, coilP) };
      midSpine = { x: -2, y: lerp(-36, -30, coilP) };
      shoulder = { x: lerp(16, 18, coilP), y: lerp(-37, -30, coilP) };
      neck = { x: lerp(23, 25, coilP), y: lerp(-49, -41, coilP) };
      headAngle = lerp(0.06, 0.24, clamp01(settleP * 0.45 + coilP * 0.55));

      tailOpts = {
        uprightAmount: lerp(0.85, 0.65, coilP),
        tailWavePhase: t * 4.4,
        waveAmp: 0.72,
        crouchAngle: -Math.PI * 0.68,
        tailCurl: 0.14 + coilP * 0.1,
      };

      pawBL = { x: -22, y: 0, hockTilt: lerp(0.42, 0.56, coilP), pawPitch: 0, curl: 0 };
      pawBR = { x: -15, y: 0, hockTilt: lerp(0.42, 0.56, coilP), pawPitch: 0, curl: 0 };
      pawFL = { x: 16, y: 0, wristDroop: 0, pawPitch: 0 };
      pawFR = { x: 23, y: 0, wristDroop: 0, pawPitch: 0 };

      shadowAlpha = isDarkBg ? 0.28 : 0.24;
      shadowY = perchY;
      shadowRx = S * lerp(0.6, 0.66, coilP);
    }
    // Stage E (6.78 -> 7.30): Leap DOWN from exact perchX & happy "^ ^" dive curl into golden dot "."!
    else if (t >= T_PERCH_END && t < T_JUMP_DOWN_END) {
      phase = "jump_down";
      zIndex = 5;
      turnYaw = 1;
      catOpacity = 1;

      const u = clamp01((t - T_PERCH_END) / (T_JUMP_DOWN_END - T_PERCH_END));
      const arc = 4 * u * (1 - u);
      const liftAbovePerch = Math.max(S * 0.42, m.toriFontPx * 0.26);

      catX = lerp(perchX, m.slotCx, easeInOutCubic(u));
      catY = lerp(perchY, dotRestY, easeInCubic(u)) - arc * liftAbovePerch;

      morphToDot = smoothstep(0.58, 0.98, u);
      const curlTight = easeInOutCubic(morphToDot);
      bodyPitch = lerp(-0.14, 0.64, u) * (1 - curlTight * 0.6);

      pelvis = { x: lerp(-26, -8, curlTight), y: lerp(-35, -18, curlTight) };
      midSpine = { x: 0, y: lerp(-41, -24, curlTight) };
      shoulder = { x: lerp(18, 8, curlTight), y: lerp(-34, -17, curlTight) };
      neck = { x: lerp(26, 8, curlTight), y: lerp(-44, -16, curlTight) };
      headAngle = lerp(0.16, 0.32, u);
      blink = smoothstep(0.32, 0.65, u); // Adorable Frame-4 "^ ^" happy dive!

      tailOpts = {
        uprightAmount: lerp(0.5, 0.0, u),
        tailWavePhase: t * 4.0,
        waveAmp: 0.32,
        crouchAngle: -Math.PI * 0.72,
        tailCurl: lerp(0.18, 1.0, curlTight),
      };

      pawFL = { x: lerp(34, 10, curlTight), y: lerp(-2, -4, curlTight), wristDroop: 0.38, pawPitch: 0.2 };
      pawFR = { x: lerp(40, 14, curlTight), y: lerp(-4, -6, curlTight), wristDroop: 0.38, pawPitch: 0.2 };
      pawBL = { x: lerp(-36, -10, curlTight), y: lerp(-6, -6, curlTight), hockTilt: 0.22, pawPitch: 0.24, curl: 0.3 };
      pawBR = { x: lerp(-30, -8, curlTight), y: lerp(-4, -4, curlTight), hockTilt: 0.22, pawPitch: 0.24, curl: 0.3 };

      dotScale = lerp(0.35, 1.08, easeOutBack(clamp01((u - 0.55) / 0.45), 1.25));
      ringProgress = clamp01((u - 0.88) / 0.12) * 0.22;
      shadowAlpha = 0;
    }
    // Stage F (7.30 -> FOOTER_HOLD_END): Settled luminous 3D golden dot "."
    else if (t >= T_JUMP_DOWN_END && t <= FOOTER_HOLD_END) {
      phase = "dot";
      zIndex = 5;
      catX = m.slotCx;
      catY = dotRestY;
      catOpacity = 1;
      morphToDot = 1;

      const sinceLand = t - T_JUMP_DOWN_END;
      const bounce = dampedSpringImpulse(sinceLand, 0.22, 0.04, 8.5, 22.0);
      const breathe = Math.sin(sinceLand * 2.8) * 0.024;
      dotScale = 1 + bounce + breathe;
      ringProgress = clamp01(0.22 + sinceLand / 0.52);
    }
    // Stage G (> FOOTER_HOLD_END): Clean footer loop reset fade
    else if (t > FOOTER_HOLD_END) {
      phase = "reset";
      zIndex = 4;
      const p = clamp01((t - FOOTER_HOLD_END) / (FOOTER_RESET_END - FOOTER_HOLD_END));
      catX = m.slotCx;
      catY = dotRestY;
      catOpacity = 1 - easeInCubic(p);
      morphToDot = 1;
      dotScale = lerp(1, 0.38, easeInCubic(p));
    }

    catCanvas.style.zIndex = String(zIndex);

    // Ambient contact shadow under paws
    if (shadowAlpha > 0.01 && morphToDot < 0.7) {
      ctx.save();
      ctx.globalAlpha = shadowAlpha * (1 - morphToDot);
      const shGrad = ctx.createRadialGradient(catX, shadowY, 1, catX, shadowY, shadowRx);
      shGrad.addColorStop(0, isDarkBg ? "rgba(0, 0, 0, 0.8)" : "rgba(38, 22, 8, 0.48)");
      shGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.ellipse(catX, shadowY + 1.5, shadowRx, Math.max(2.5, S * 0.07), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Render 100%-exact pixel-art golden tabby cat onto offscreen 152x124 buffer, quantize + 1px outline, and blit crisply!
    const bodyAlpha = catOpacity * clamp01(1 - morphToDot * 1.38);
    if (bodyAlpha > 0.01) {
      offCtx.setTransform(1, 0, 0, 1, 0, 0);
      offCtx.clearRect(0, 0, ART_W, ART_H);
      offCtx.save();
      offCtx.translate(ART_OX, ART_OY);

      const hipPos = { x: pelvis.x + 2, y: pelvis.y + 5 };
      const shPos = { x: shoulder.x - 1, y: shoulder.y + 5 };

      // 1. Wagging striped golden tail with snowy-cream tip
      drawPixelTabbyTail(offCtx, { x: pelvis.x - 9, y: pelvis.y - 3 }, tailOpts);
      // 2. Far hind leg & far front leg
      drawPixelTabbyHindLeg(offCtx, { x: hipPos.x + 4, y: hipPos.y - 1 }, pawBR, false, pawBR);
      drawPixelTabbyFrontLeg(offCtx, { x: shPos.x + 4, y: shPos.y - 1 }, pawFR, false, pawFR);
      // 3. Plump golden tabby torso + curved orange stripes + fluffy V-shaped cream chest bib
      drawPixelTabbyTorso(offCtx, pelvis, midSpine, shoulder, scapulaLift);
      // 4. Near hind leg & near front leg with snowy-cream mitten paws & vertical brown toe ticks
      drawPixelTabbyHindLeg(offCtx, hipPos, pawBL, true, pawBL);
      drawPixelTabbyFrontLeg(offCtx, shPos, pawFL, true, pawFL);
      offCtx.restore();

      // 5. Quantize to exact 22-color palette, add crisp 1px #38261c outline, & stamp exact 52x44 head sprite!
      finalizePixelCatBuffer(offCtx, ART_OX + neck.x, ART_OY + neck.y, headAngle, blink);

      // Blit onto main canvas with razor-sharp pixel-art scaling (imageSmoothingEnabled = false!)
      ctx.save();
      ctx.globalAlpha = bodyAlpha;
      ctx.imageSmoothingEnabled = false;
      const shrink = 1 - morphToDot * 0.62;
      ctx.translate(catX, catY);
      ctx.scale(turnYaw * aScale * shrink, aScale * shrink);
      ctx.rotate(bodyPitch);
      ctx.drawImage(offCanvas, -ART_OX, -ART_OY, ART_W, ART_H);
      ctx.restore();
    }

    // Draw the 3D-lit golden dot "."
    const dotAlpha = catOpacity * smoothstep(0.32, 0.84, morphToDot);
    if (dotAlpha > 0.005) {
      ctx.imageSmoothingEnabled = true;
      drawGoldenDot(ctx, catX, catY, m.dotRadius * Math.max(0.15, dotScale), dotAlpha, ringProgress, isDarkBg);
    }

    lastDebugState = {
      time: Number(t.toFixed(3)),
      phase,
      catX: Number(catX.toFixed(2)),
      catY: Number(catY.toFixed(2)),
      zIndex,
      morphToDot: Number(morphToDot.toFixed(3)),
      perchX: Number(perchX.toFixed(2)),
      tailUpright: phase === "walk" && tailOpts.uprightAmount >= 0.9,
      letterScales: {
        T: Number(elT.sy.toFixed(3)),
        o: Number(elO.sy.toFixed(3)),
        r: Number(elR.sy.toFixed(3)),
        i: Number(elI.sy.toFixed(3)),
      },
    };
  };

  let rafId = 0;
  let lastTs = 0;
  let elapsed = 0;
  let running = false;
  let visible = true;
  let destroyed = false;
  let completedFired = false;

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    running = false;
  };

  const tick = (tsMs) => {
    if (destroyed || !running || !visible || document.hidden) {
      rafId = 0;
      return;
    }
    const dt = lastTs > 0 ? Math.min(0.05, Math.max(0.0005, (tsMs - lastTs) * 0.001)) : 1 / 60;
    lastTs = tsMs;
    elapsed += dt;

    if (loop) {
      if (elapsed >= FOOTER_RESET_END) {
        elapsed = 0;
        measure();
      }
      renderAtTime(elapsed);
      rafId = requestAnimationFrame(tick);
    } else {
      renderAtTime(Math.min(elapsed, PLAY_DURATION));
      if (elapsed >= PLAY_DURATION) {
        stopLoop();
        if (!completedFired) {
          completedFired = true;
          onComplete?.();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    }
  };

  const startLoop = () => {
    if (destroyed) return;
    measure();
    if (isReducedMotion()) {
      elapsed = PLAY_DURATION;
      renderAtTime(PLAY_DURATION);
      if (!loop && !completedFired) {
        completedFired = true;
        setTimeout(() => onComplete?.(), 500);
      }
      return;
    }
    running = true;
    if (!rafId && visible && !document.hidden) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  const onResize = () => {
    measure();
    renderAtTime(elapsed);
  };
  const onVisibility = () => {
    if (document.hidden && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!document.hidden && running && visible) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  window.addEventListener("resize", onResize, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);

  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (!destroyed) {
        measure();
        renderAtTime(elapsed);
      }
    });
  }

  let io = null;
  if (variant === "footer" && typeof IntersectionObserver === "function") {
    visible = false;
    io = new IntersectionObserver(
      (entries) => {
        const nowVis = entries.some((en) => en.isIntersecting);
        if (nowVis && !visible) {
          visible = true;
          measure();
          if (elapsed > PLAY_DURATION) elapsed = 0;
          if (running && !rafId && !isReducedMotion()) {
            lastTs = 0;
            rafId = requestAnimationFrame(tick);
          }
        } else if (!nowVis && visible) {
          visible = false;
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
        }
      },
      { threshold: 0.1 }
    );
    io.observe(lockup);
  }

  const onFooterClick = () => {
    if (variant !== "footer") return;
    playCatMeowSfx();
    elapsed = 0;
    measure();
    startLoop();
  };
  if (variant === "footer") {
    lockup.style.cursor = "pointer";
    lockup.title = "Bấm để nghe mèo kêu & phát lại Tori.education";
    lockup.addEventListener("click", onFooterClick);
  }

  measure();
  renderAtTime(0);
  if (autoPlay) {
    startLoop();
  }

  return {
    play() {
      startLoop();
    },
    replay() {
      elapsed = 0;
      completedFired = false;
      startLoop();
    },
    pause() {
      stopLoop();
    },
    setTime(sec) {
      elapsed = Math.max(0, Number(sec) || 0);
      measure();
      renderAtTime(elapsed);
    },
    getDebugState() {
      return { ...lastDebugState, letterScales: { ...lastDebugState.letterScales } };
    },
    destroy() {
      destroyed = true;
      stopLoop();
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      lockup.removeEventListener("click", onFooterClick);
      io?.disconnect();
    },
  };
}

/**
 * Plays the full-screen pure-black "Tori.education" intro splash on website entry,
 * then reveals the Torisfl website with a smooth curtain-lift + app bloom transition.
 */
export function runIntroSplash(options = {}) {
  const splashEl = document.getElementById("toriIntroSplash");
  const stageEl = document.getElementById("toriIntroStage");
  const skipBtn = document.getElementById("toriIntroSkip");
  if (!splashEl || !stageEl) return Promise.resolve();

  const params = new URLSearchParams(window.location.search);
  if (params.get("selftest") === "1" || params.get("bench") === "1") {
    splashEl.hidden = true;
    document.documentElement.classList.remove("is-intro-locked");
    document.body.classList.remove("is-intro-locked");
    return Promise.resolve();
  }

  const seekParam = params.get("intro_seek");
  if (seekParam !== null && Number.isFinite(Number(seekParam))) {
    splashEl.hidden = false;
    document.documentElement.classList.add("is-intro-locked");
    document.body.classList.add("is-intro-locked");
    const ctrl = mountToriBrandAnimation(stageEl, {
      variant: "intro",
      loop: false,
      autoPlay: false,
    });
    const seekSec = Math.max(0, Number(seekParam));
    ctrl.setTime(seekSec);
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => ctrl.setTime(seekSec));
    }
    return new Promise(() => {});
  }

  splashEl.hidden = false;
  document.documentElement.classList.add("is-intro-locked");
  document.body.classList.add("is-intro-locked");

  return new Promise((resolve) => {
    let finished = false;
    let holdTimer = null;
    let brandCtrl = null;

    const revealWeb = () => {
      if (finished) return;
      finished = true;
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      window.removeEventListener("keydown", onKeySkip);
      splashEl.removeEventListener("click", onClickSkip);
      skipBtn?.removeEventListener("click", onClickSkip);

      document.documentElement.classList.remove("is-intro-locked");
      document.body.classList.remove("is-intro-locked");
      document.body.classList.add("is-app-revealing");
      splashEl.classList.add("is-revealing");

      const revealMs = isReducedMotion() ? 180 : 680;
      setTimeout(() => {
        brandCtrl?.destroy();
        splashEl.hidden = true;
        splashEl.classList.remove("is-revealing");
        document.body.classList.remove("is-app-revealing");
        options.onRevealComplete?.();
        resolve();
      }, revealMs);
    };

    const onClickSkip = (e) => {
      if (e.target === skipBtn || e.currentTarget === splashEl) {
        revealWeb();
      }
    };
    const onKeySkip = (e) => {
      if (e.code === "Escape" || e.code === "Enter" || e.code === "Space") {
        e.preventDefault();
        revealWeb();
      }
    };

    skipBtn?.addEventListener("click", onClickSkip);
    splashEl.addEventListener("click", onClickSkip);
    window.addEventListener("keydown", onKeySkip);

    brandCtrl = mountToriBrandAnimation(stageEl, {
      variant: "intro",
      loop: false,
      autoPlay: true,
      onComplete: () => {
        holdTimer = setTimeout(revealWeb, isReducedMotion() ? 120 : 540);
      },
    });
  });
}
