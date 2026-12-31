/**
 * "Tori.education" Lifelike Golden Tabby Cat Brand Animation Engine (120Hz GPU-Composited SVG + RAF).
 *
 * Exact user-directed storyboard:
 * 1. 0.00s - 0.28s : Bold capital "T" appears first (centered on black intro screen).
 * 2. 0.28s - 0.84s : "o r i" runs out smoothly from the right edge of "T" -> bold "Tori"
 *                    (every letter aligned strictly on the same baseline; "i" stays completely straight).
 * 3. 0.84s - 2.08s : Lifelike full-body golden ginger tabby cat (anatomical feline skull/muzzle,
 *                    almond amber eyes, supple arched spine, 2-segment articulated legs, S-curved tabby tail)
 *                    walks gracefully from right -> left BEHIND "Tori".
 * 4. 2.08s - 2.30s : Cat turns right on the left of "T" and crouches low in a realistic feline pounce stance.
 * 5. 2.30s - 2.86s : Cat leaps UP and lands squarely ON TOP OF "Tori" (paws resting on the cap-height of "Tori").
 * 6. 2.86s - 3.16s : Brief balanced perch & elegant stride/crouch on top of "Tori", looking down at the dot slot.
 * 7. 3.16s - 3.68s : Cat leaps DOWN off "Tori" onto the baseline after "i" and morphs into the golden dot ".".
 * 8. 3.68s - 4.44s : "education" (medium weight, slightly smaller than bold "Tori") reveals letter by letter.
 * 9. Intro mode    : Brief hold on "Tori.education", then lifts black curtain with smooth web reveal bloom.
 *    Footer mode   : Holds cleanly on "Tori.education", resets smoothly, and loops while visible in viewport.
 */

const EDU_LETTERS = ["e", "d", "u", "c", "a", "t", "i", "o", "n"];

function clamp01(x) {
  return x <= 0 ? 0 : x >= 1 ? 1 : x;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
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
 * Lifelike anatomical golden ginger tabby cat in side profile (facing LEFT by default: viewBox 0 0 144 96).
 * Flip horizontally via scaleX(-1) when turning & leaping rightward.
 */
function buildLifelikeTabbyCatSvgMarkup(uid) {
  return `
    <svg class="tori-cat-svg" viewBox="0 0 144 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <!-- Sunlit realistic ginger tabby coat -->
        <linearGradient id="furMain_${uid}" x1="25%" y1="5%" x2="72%" y2="96%">
          <stop offset="0%" stop-color="#f7c46a"/>
          <stop offset="32%" stop-color="#e59736"/>
          <stop offset="76%" stop-color="#cc7720"/>
          <stop offset="100%" stop-color="#a85b14"/>
        </linearGradient>
        <!-- Deeper shade for far-side limbs & back ear -->
        <linearGradient id="furShade_${uid}" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stop-color="#cc7a22"/>
          <stop offset="100%" stop-color="#8c4710"/>
        </linearGradient>
        <!-- Soft creamy chest ruff, belly & muzzle -->
        <linearGradient id="furCream_${uid}" x1="30%" y1="0%" x2="60%" y2="100%">
          <stop offset="0%" stop-color="#fffaf0"/>
          <stop offset="65%" stop-color="#f5e6cc"/>
          <stop offset="100%" stop-color="#e2cba8"/>
        </linearGradient>
        <!-- Head warm radial shading -->
        <radialGradient id="furHead_${uid}" cx="46%" cy="34%" r="66%">
          <stop offset="0%" stop-color="#f8cb74"/>
          <stop offset="56%" stop-color="#e39230"/>
          <stop offset="100%" stop-color="#b86416"/>
        </radialGradient>
        <!-- Flowing tail gradient -->
        <linearGradient id="furTail_${uid}" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#cc741c"/>
          <stop offset="55%" stop-color="#ea9f3e"/>
          <stop offset="100%" stop-color="#f7d598"/>
        </linearGradient>
        <!-- Warm golden morph dot -->
        <radialGradient id="catDot_${uid}" cx="35%" cy="28%" r="68%">
          <stop offset="0%" stop-color="#ffe98f"/>
          <stop offset="52%" stop-color="#f5a623"/>
          <stop offset="100%" stop-color="#cc6f0a"/>
        </radialGradient>
      </defs>

      <!-- Lifelike full-body golden tabby cat -->
      <g class="cat-full-body" style="transform-origin:72px 62px">
        <!-- Soft ambient contact shadow directly beneath paws -->
        <ellipse class="cat-shadow" cx="68" cy="87.5" rx="34" ry="3.8" fill="rgba(0,0,0,0.28)"/>

        <!-- Flowing tapered S-curved tabby tail (behind rump) -->
        <g class="cat-tail" style="transform-origin:103px 51px">
          <path d="M101 51 C116 49, 126 39, 127 25 C128 17, 134 14, 138 18 C140 20, 137 24, 134 26 C131 39, 122 54, 102 57 Z" fill="url(#furTail_${uid})" stroke="#4c2609" stroke-width="1.35" stroke-linejoin="round"/>
          <!-- Natural ginger tail rings -->
          <path d="M113 48 C115 50, 117 51, 118 52 M121 39 C123 40, 125 41, 127 41 M126 28 C128 29, 130 29, 132 29" stroke="#8f4510" stroke-width="2.1" stroke-linecap="round" opacity="0.72"/>
          <!-- Soft cream tail tip -->
          <path d="M133 16.5 C135.5 14.5, 139 16, 138.2 19 C137.4 21, 134.5 22.5, 132.8 21.2 Z" fill="#fff6e6"/>
        </g>

        <!-- Far hind leg (anatomical thigh -> hock -> ankle -> white paw) -->
        <g class="cat-leg-br" style="transform-origin:88px 57px">
          <path d="M84 55 C83 64, 88 70, 91 74 L89 83 C86 83.2, 84 85, 85 86.8 L93.2 86.8 C94.6 86.8, 95.4 85.4, 95.2 83.6 L96.4 73.5 C96.8 68, 94.5 60, 92 55 Z" fill="url(#furShade_${uid})" stroke="#4c2609" stroke-width="1.25" stroke-linejoin="round"/>
          <path d="M85.2 83.6 C87 82.8, 91.5 82.8, 94.8 83.8 C95.2 85.4, 94.4 86.8, 93 86.8 L85.2 86.8 C84.2 86.2, 84.4 84.4, 85.2 83.6 Z" fill="#efe0c6"/>
        </g>

        <!-- Far front leg (sloping shoulder -> slender forearm -> delicate paw) -->
        <g class="cat-leg-fr" style="transform-origin:52px 58px">
          <path d="M47 56 C47 64, 48.5 72, 49.5 82.5 L44.5 84 C43.2 84.6, 43.2 86.6, 44.8 86.8 L53.4 86.8 C54.8 86.8, 55.4 85.5, 55.2 83.6 L55.4 67 C55.6 62, 55 58, 54 55 Z" fill="url(#furShade_${uid})" stroke="#4c2609" stroke-width="1.25" stroke-linejoin="round"/>
          <path d="M44.5 83.8 C47 82.8, 51.5 82.8, 54.9 83.8 C55.2 85.4, 54.6 86.8, 53.2 86.8 L44.8 86.8 C43.4 86.4, 43.4 84.5, 44.5 83.8 Z" fill="#efe0c6"/>
        </g>

        <!-- Supple feline torso: graceful sloping shoulders, narrow waist, rounded haunches -->
        <g class="cat-torso">
          <path d="M36 42 C41 37, 50 38, 60 39.5 C71 41, 82 37.5, 93 40 C102 42, 108 49, 105 58 C102 65, 92 66.5, 81 64.5 C68 62.5, 56 64.5, 44 62.5 C36 61, 31 54, 32 47 C32.5 44.5, 34 43, 36 42 Z" fill="url(#furMain_${uid})" stroke="#4c2609" stroke-width="1.45" stroke-linejoin="round"/>
          <!-- Sunlit warm rim highlight along cat's back -->
          <path d="M43 40.5 C56 41.5, 74 39.5, 91 41.5 C97 42.3, 101 44.8, 102.5 48" stroke="#ffe4a3" stroke-width="1.8" stroke-linecap="round" opacity="0.62"/>
          <!-- Soft cream chest ruff & underbelly fur -->
          <path d="M33.2 48 C34.5 55, 38.5 60.5, 46 62 C57 63.8, 68 62.4, 79 63.6 C71 58.5, 58 58.5, 48 56.5 C42 55.2, 38 51.5, 36.5 47 Z" fill="url(#furCream_${uid})"/>
          <!-- Realistic curved mackerel tabby stripes along ribs & shoulder -->
          <path d="M51 40.5 C49 45, 49.5 50, 52 54 M59 41 C57.5 46, 58 51, 60.5 55.5 M68 41.2 C67 46.5, 67.5 51.5, 70 56 M77 40.5 C76.5 46, 77.5 51, 80.5 55.5 M86 40.2 C86.5 45.5, 88 50.5, 91 54.5 M94 42 C96 46, 97.5 50, 99 54" stroke="#9b4c11" stroke-width="2.35" stroke-linecap="round" opacity="0.72"/>
          <path d="M55 41.5 C54 44.5, 54.5 47.5, 56 49.5 M64 41.8 C63.5 45, 64 48, 65.5 50 M73 41.5 C73 44.8, 73.5 47.8, 75 50" stroke="#b35c16" stroke-width="1.5" stroke-linecap="round" opacity="0.58"/>
        </g>

        <!-- Near hind leg (muscular curved haunch -> characteristic feline hock -> slender ankle -> soft white paw) -->
        <g class="cat-leg-bl" style="transform-origin:92px 54px">
          <path d="M84 52 C82 58, 86 66, 92.5 72 L90.2 83 C86.5 83.2, 84.4 85.2, 85.4 87.2 L94.8 87.2 C96.4 87.2, 97.2 85.6, 96.8 83.8 L99.4 71.8 C101.2 64.5, 100.5 56, 96.5 50.5 C93 48, 86.5 48.5, 84 52 Z" fill="url(#furMain_${uid})" stroke="#4c2609" stroke-width="1.35" stroke-linejoin="round"/>
          <!-- Thigh tabby bars -->
          <path d="M88 56 C91 57, 94.5 58, 97.5 57.5 M89.5 62 C92.5 63, 95.5 63.5, 98 63" stroke="#9b4c11" stroke-width="1.9" stroke-linecap="round" opacity="0.72"/>
          <!-- Soft white hind paw with subtle toe lines -->
          <path d="M85.6 83.8 C87.8 82.6, 93 82.6, 96.5 83.9 C97 85.6, 96.2 87.2, 94.6 87.2 L85.6 87.2 C84.5 86.4, 84.6 84.6, 85.6 83.8 Z" fill="#fffaf0"/>
          <path d="M88.2 85.2 L88.2 87 M91.2 85.2 L91.2 87" stroke="#c8b090" stroke-width="0.9" stroke-linecap="round"/>
        </g>

        <!-- Near front leg (defined feline shoulder -> tapering forearm -> graceful white mitten paw) -->
        <g class="cat-leg-fl" style="transform-origin:44px 56px">
          <path d="M39 53 C38.5 61, 39.2 71, 38.8 82.8 L33.4 84.2 C31.8 84.8, 32 87.2, 34 87.2 L43 87.2 C44.6 87.2, 45.4 85.8, 45.2 83.8 L46.6 66 C47.2 60, 47.4 55.5, 45.8 52 C43.5 50.5, 40 51, 39 53 Z" fill="url(#furMain_${uid})" stroke="#4c2609" stroke-width="1.35" stroke-linejoin="round"/>
          <!-- Foreleg tabby stripes -->
          <path d="M39.8 61 C41.8 61.5, 44 61.5, 45.8 61 M39.6 67.5 C41.6 68, 43.6 68, 45.4 67.5" stroke="#9b4c11" stroke-width="1.75" stroke-linecap="round" opacity="0.72"/>
          <!-- Delicate white front paw -->
          <path d="M33.4 84 C36.2 82.7, 41.2 82.6, 44.8 83.9 C45.2 85.7, 44.4 87.2, 42.8 87.2 L34 87.2 C32.2 87, 32 84.9, 33.4 84 Z" fill="#fffaf0"/>
          <path d="M36 85.2 L36 87 M39.2 85.2 L39.2 87" stroke="#c8b090" stroke-width="0.9" stroke-linecap="round"/>
        </g>

        <!-- Lifelike feline head (three-quarter side profile facing left with true snout, almond eyes & tufted ears) -->
        <g class="cat-head" style="transform-origin:36px 40px">
          <!-- Far ear (behind skull) -->
          <path d="M27.5 23.5 L25 11.5 C24.8 10.2, 26.2 9.6, 27.2 10.4 L36 18.8 Z" fill="url(#furShade_${uid})" stroke="#4c2609" stroke-width="1.3" stroke-linejoin="round"/>
          <path d="M27.2 20.5 L26.5 13.8 L32.8 18.8 Z" fill="#efb4aa" opacity="0.75"/>

          <!-- Anatomical cat head & forward-sloping muzzle -->
          <path d="M44 33 C45 25, 39.5 18.5, 31 18.5 C24 18.5, 19.2 22.5, 17 28.5 L12.2 32.2 C10.8 33.4, 11 35.8, 12.6 37 C14.5 38.4, 16.5 39.6, 18.5 41 C22 43.2, 29 44.5, 36 43.5 C41.5 42.5, 43.5 38, 44 33 Z" fill="url(#furHead_${uid})" stroke="#4c2609" stroke-width="1.4" stroke-linejoin="round"/>

          <!-- Warm forehead rim highlight -->
          <path d="M21 23 C25 19.8, 31 19.4, 36.5 21" stroke="#ffe5a6" stroke-width="1.4" stroke-linecap="round" opacity="0.65"/>

          <!-- Soft cream muzzle, whisker pad & chin -->
          <path d="M12.4 33.8 C15 33, 19.5 34, 23 36.5 C25 38, 25.5 41.2, 23 42.2 C19 42.8, 14.5 39.5, 12.2 36.6 C11.4 35.5, 11.5 34.3, 12.4 33.8 Z" fill="url(#furCream_${uid})"/>

          <!-- Near pointed feline ear with inner peach fur & subtle tuft -->
          <path d="M32 23 L37.8 10.5 C38.5 9.2, 40.2 9.8, 40.4 11.2 L42.8 25.2 Z" fill="url(#furMain_${uid})" stroke="#4c2609" stroke-width="1.35" stroke-linejoin="round"/>
          <path d="M34.6 22.5 L38.4 13.8 L40.5 23.6 Z" fill="#f3b7ae"/>
          <path d="M35.4 20.5 L38.2 19.5 M36.2 22 L39.2 21.4" stroke="#fff5e2" stroke-width="0.95" stroke-linecap="round"/>

          <!-- Realistic ginger tabby forehead "M" & cheek markings -->
          <path d="M22.5 22.2 C25 22.5, 27.5 23.5, 29.5 25 M25.5 20.4 C28 21.2, 30.2 22.5, 32 24.4 M27.5 31.8 C31.5 32.5, 35.5 33.5, 38.5 35 M27 35.5 C30.5 36.4, 34 37.5, 36.5 38.8" stroke="#964810" stroke-width="1.6" stroke-linecap="round" opacity="0.78"/>

          <!-- Realistic almond-shaped amber-green feline eyes with slit pupil & catchlight -->
          <g class="cat-eyes-open">
            <!-- Near eye -->
            <path d="M21 29.6 C22.4 26.8, 26.4 26.6, 28.2 29.2 C26.6 31.8, 22.6 32, 21 29.6 Z" fill="#9bc95a" stroke="#2d1706" stroke-width="1.2"/>
            <ellipse cx="24.4" cy="29.3" rx="1.25" ry="2.2" fill="#15171c"/>
            <circle cx="23.4" cy="28.3" r="0.85" fill="#ffffff"/>
            <!-- Subtle far eye edge peeking on profile -->
            <path d="M15.4 29 C16.3 27.4, 18.2 27.4, 18.8 29 C18 30.6, 16.2 30.6, 15.4 29 Z" fill="#8cb84e" stroke="#2d1706" stroke-width="1.0"/>
            <ellipse cx="17" cy="29" rx="0.85" ry="1.6" fill="#15171c"/>
            <circle cx="16.5" cy="28.3" r="0.55" fill="#ffffff"/>
          </g>
          <!-- Soft happy feline blink/squint while leaping -->
          <g class="cat-eyes-happy" opacity="0">
            <path d="M21.2 29.5 Q24.6 26.8 28 29.6" stroke="#2d1706" stroke-width="1.75" stroke-linecap="round" fill="none"/>
            <path d="M15.4 29.2 Q17 27.6 18.6 29.2" stroke="#2d1706" stroke-width="1.45" stroke-linecap="round" fill="none"/>
          </g>

          <!-- Delicate rose-pink feline nose & gentle mouth contour -->
          <path d="M11.6 33.4 C12.4 32.6, 13.8 32.8, 14.1 33.8 C13.5 34.7, 12.2 34.7, 11.6 33.4 Z" fill="#e87a8c" stroke="#5b282c" stroke-width="0.65"/>
          <path d="M13 35.4 C14.5 37.2, 17 37.5, 19.2 36.4" stroke="#4c2609" stroke-width="1.15" stroke-linecap="round" fill="none"/>

          <!-- Fine translucent feline whiskers -->
          <path d="M17.2 35.2 L4.5 33.5 M17.4 36.6 L3.8 37.2 M18.2 37.8 L6.8 40.8" stroke="#fff8ec" stroke-width="0.95" stroke-linecap="round" opacity="0.85"/>
          <path d="M23.5 35.8 L34.5 34.6 M23.8 37.2 L35 37.6" stroke="#fff8ec" stroke-width="0.85" stroke-linecap="round" opacity="0.68"/>
        </g>
      </g>

      <!-- Warm golden dot morph target (centered at 72, 74) -->
      <g class="cat-golden-dot" style="transform-origin:72px 74px" opacity="0">
        <circle cx="72" cy="74" r="16.5" fill="url(#catDot_${uid})" stroke="#4c2609" stroke-width="2"/>
        <ellipse cx="66.5" cy="67.5" rx="5.2" ry="2.6" transform="rotate(-24 66.5 67.5)" fill="rgba(255,255,255,0.5)"/>
      </g>
    </svg>
  `;
}

let uidSeq = 0;

/**
 * Mounts the reusable "Tori.education" lifelike golden tabby cat animation inside `containerEl`.
 * @param {HTMLElement} containerEl
 * @param {{ variant?: "intro" | "footer", loop?: boolean, autoPlay?: boolean, onComplete?: () => void }} options
 */
export function mountToriBrandAnimation(containerEl, options = {}) {
  if (!containerEl) {
    return { play() {}, replay() {}, pause() {}, destroy() {}, setTime() {} };
  }

  const variant = options.variant === "intro" ? "intro" : "footer";
  const loop = options.loop ?? variant === "footer";
  const autoPlay = options.autoPlay !== false;
  const onComplete = typeof options.onComplete === "function" ? options.onComplete : null;
  const uid = `${variant}_${++uidSeq}`;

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
        <div class="tori-cat-actor" aria-hidden="true">
          ${buildLifelikeTabbyCatSvgMarkup(uid)}
        </div>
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
  const catSlot = containerEl.querySelector(".tori-cat-slot");
  const catActor = containerEl.querySelector(".tori-cat-actor");
  const eduChars = [...containerEl.querySelectorAll(".tori-edu-char")];

  const fullBodyEl = catActor.querySelector(".cat-full-body");
  const shadowEl = catActor.querySelector(".cat-shadow");
  const goldenDotEl = catActor.querySelector(".cat-golden-dot");
  const tailEl = catActor.querySelector(".cat-tail");
  const headEl = catActor.querySelector(".cat-head");
  const legFl = catActor.querySelector(".cat-leg-fl");
  const legFr = catActor.querySelector(".cat-leg-fr");
  const legBl = catActor.querySelector(".cat-leg-bl");
  const legBr = catActor.querySelector(".cat-leg-br");
  const eyesOpenEl = catActor.querySelector(".cat-eyes-open");
  const eyesHappyEl = catActor.querySelector(".cat-eyes-happy");

  let metrics = {
    innerW: 640,
    toriLeft: 0,
    toriRight: 185,
    toriCenterX: 92,
    toriH: 96,
    toriCapTop: 22,
    tW: 54,
    slotCx: 204,
    baselineY: 82,
    catW: 118,
    catH: 78,
    dotSize: 19,
    tShiftX: 230,
    toriShiftX: 165,
  };

  const measure = () => {
    const prevInner = inner.style.transform;
    const prevTrack = oriTrack.style.transform;
    inner.style.transform = "none";
    oriTrack.style.transform = "none";

    const innerRect = inner.getBoundingClientRect();
    const toriRect = toriWord.getBoundingClientRect();
    const tRect = letterT.getBoundingClientRect();
    const slotRect = catSlot.getBoundingClientRect();
    const baseRect = baselineProbe.getBoundingClientRect();

    inner.style.transform = prevInner;
    oriTrack.style.transform = prevTrack;

    if (innerRect.width <= 0 || toriRect.height <= 0) return;
    const toriH = toriRect.height;
    const baselineY = baseRect.bottom - innerRect.top;
    // Exact cap-height of Plus Jakarta Sans 800 ("T" top bar sits ~0.68 of font-size above baseline)
    const toriFontPx = parseFloat(getComputedStyle(toriWord).fontSize) || toriH;
    const toriCapTop = baselineY - toriFontPx * 0.715;

    const catH = Math.max(36, toriFontPx * 0.78);
    const catW = catH * (144 / 96);
    catActor.style.width = `${catW.toFixed(1)}px`;
    catActor.style.height = `${catH.toFixed(1)}px`;

    const toriLeft = toriRect.left - innerRect.left;
    const toriRight = toriRect.right - innerRect.left;

    metrics = {
      innerW: innerRect.width,
      toriLeft,
      toriRight,
      toriCenterX: (toriLeft + toriRight) * 0.5,
      toriH: toriFontPx,
      toriCapTop,
      tW: tRect.width,
      slotCx: slotRect.left - innerRect.left + slotRect.width / 2,
      baselineY,
      catW,
      catH,
      dotSize: Math.max(9, toriFontPx * 0.2),
      tShiftX: Math.max(0, (innerRect.width - tRect.width) * 0.5),
      toriShiftX: Math.max(0, (innerRect.width - toriRect.width) * 0.48),
    };
  };

  const setCatPose = ({
    x,
    y,
    facing = -1, // -1 = facing left (default SVG), +1 = facing right
    sx = 1,
    sy = 1,
    rot = 0,
    opacity = 1,
    zIndex = 1,
    stridePhase = 0,
    strideAmp = 0,
    leapPose = 0,
    tailDeg = 0,
    headDeg = 0,
    shadowOpacity = 1,
    happy = false,
    morphToDot = 0,
    dotScale = 1,
  }) => {
    const { catW, catH } = metrics;
    // Anchor paws at (x, y): paws touch y = 87/96 (0.906) of SVG height; dot center is at 74/96 (0.771)
    const tx = x - catW * 0.5;
    const ty = y - catH * (0.906 - morphToDot * 0.135);

    catActor.style.zIndex = String(zIndex);
    catActor.style.opacity = String(clamp01(opacity));
    const flipX = facing > 0 ? -1 : 1;
    catActor.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${(flipX * sx).toFixed(3)}, ${sy.toFixed(3)}) rotate(${rot.toFixed(2)}deg)`;

    // Fluid 4-beat feline walking stride or airborne stretch
    const fl = Math.sin(stridePhase) * strideAmp;
    const br = Math.sin(stridePhase + 0.55) * strideAmp;
    const fr = Math.sin(stridePhase + Math.PI) * strideAmp;
    const bl = Math.sin(stridePhase + Math.PI + 0.55) * strideAmp;

    const frontLeap = leapPose * 34;
    const backLeap = -leapPose * 36;

    legFl.style.transform = `rotate(${(fl + frontLeap).toFixed(1)}deg)`;
    legBr.style.transform = `rotate(${(br + backLeap).toFixed(1)}deg)`;
    legFr.style.transform = `rotate(${(fr + frontLeap * 0.85).toFixed(1)}deg)`;
    legBl.style.transform = `rotate(${(bl + backLeap * 0.85).toFixed(1)}deg)`;
    tailEl.style.transform = `rotate(${tailDeg.toFixed(1)}deg)`;
    headEl.style.transform = `rotate(${headDeg.toFixed(1)}deg)`;
    shadowEl.style.opacity = String(clamp01(shadowOpacity * (1 - morphToDot * 2)));
    eyesOpenEl.style.opacity = happy ? "0" : "1";
    eyesHappyEl.style.opacity = happy ? "1" : "0";

    // Smooth crossfade morph into the golden brand dot
    const m = clamp01(morphToDot);
    const bodyScale = 1 - m * 0.74;
    fullBodyEl.style.opacity = String(clamp01(1 - m * 1.48));
    fullBodyEl.style.transform = `scale(${bodyScale.toFixed(3)})`;

    const dotOp = clamp01((m - 0.24) / 0.58);
    const dScale = lerp(0.32, dotScale, easeOutBack(clamp01((m - 0.18) / 0.82), 1.35));
    goldenDotEl.style.opacity = String(dotOp);
    goldenDotEl.style.transform = `scale(${Math.max(0.1, dScale).toFixed(3)})`;
  };

  const setEduLetter = (el, progress) => {
    const p = clamp01(progress);
    if (p <= 0.001) {
      el.style.opacity = "0";
      el.style.transform = "translate3d(0, 6px, 0) scale(1.18, 0.08)";
      return;
    }
    if (p >= 0.999) {
      el.style.opacity = "1";
      el.style.transform = "translate3d(0, 0, 0) scale(1, 1)";
      return;
    }
    const pop = easeOutBack(p, 1.85);
    const sy = Math.max(0.08, pop);
    const sx = 1 + (1 - Math.min(1.16, sy)) * 0.26;
    el.style.opacity = String(clamp01(p * 3.6));
    el.style.transform = `translate3d(0, ${((1 - p) * 4).toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
  };

  // Timeline checkpoints (seconds)
  const T_ORI_START = 0.28;
  const T_ORI_END = 0.84;
  const T_WALK_START = 0.84;
  const T_WALK_END = 2.08;
  const T_CROUCH_END = 2.3;
  const T_JUMP_UP_END = 2.86;
  const T_PERCH_END = 3.24;
  const T_JUMP_DOWN_END = 3.74;
  const T_EDU_START = 3.74;
  const PLAY_DURATION = 4.62;
  const FOOTER_HOLD_END = 7.05;
  const FOOTER_RESET_END = 7.75;

  const renderAtTime = (rawTime) => {
    const m = metrics;
    const t = Math.max(0, rawTime);
    const dotTargetScale = m.dotSize / (m.catH * (33 / 96));

    // 1. Optical horizontal centering glide: T -> Tori -> Tori.education
    let shiftX = 0;
    const centerFactor = variant === "intro" ? 1 : 0.6;
    if (t < T_ORI_START) {
      shiftX = m.tShiftX * centerFactor;
    } else if (t < T_ORI_END) {
      const k = easeOutCubic((t - T_ORI_START) / (T_ORI_END - T_ORI_START));
      shiftX = lerp(m.tShiftX, m.toriShiftX, k) * centerFactor;
    } else if (t < T_PERCH_END) {
      shiftX = m.toriShiftX * centerFactor;
    } else if (t < T_JUMP_DOWN_END + 0.35) {
      const k = easeInOutCubic((t - T_PERCH_END) / (T_JUMP_DOWN_END + 0.35 - T_PERCH_END));
      shiftX = m.toriShiftX * (1 - k) * centerFactor;
    } else if (t <= FOOTER_HOLD_END) {
      shiftX = 0;
    } else {
      const k = easeInOutCubic((t - FOOTER_HOLD_END) / (FOOTER_RESET_END - FOOTER_HOLD_END));
      shiftX = m.tShiftX * k * centerFactor;
    }
    inner.style.transform = `translate3d(${shiftX.toFixed(2)}px, 0, 0)`;

    // 2. Letter "T" entrance (0.00 -> 0.26)
    if (t < 0.26) {
      const k = easeOutBack(t / 0.26, 1.3);
      letterT.style.opacity = String(clamp01(t / 0.15));
      letterT.style.transform = `scale(${lerp(0.8, 1, k).toFixed(3)})`;
    } else {
      letterT.style.opacity = "1";
      letterT.style.transform = "scale(1)";
    }

    // 3. "o r i" running out rightward from behind "T" (0.28 -> 0.84)
    if (t < T_ORI_START) {
      oriTrack.style.transform = "translate3d(-108%, 0, 0)";
      for (const ch of oriChars) ch.style.opacity = "0";
    } else if (t < T_ORI_END) {
      const p = (t - T_ORI_START) / (T_ORI_END - T_ORI_START);
      const slide = easeOutCubic(p);
      oriTrack.style.transform = `translate3d(${(-108 * (1 - slide)).toFixed(2)}%, 0, 0)`;
      for (let i = 0; i < oriChars.length; i++) {
        oriChars[i].style.opacity = String(clamp01((p - i * 0.08) * 3.2));
      }
    } else if (t <= FOOTER_HOLD_END) {
      oriTrack.style.transform = "translate3d(0%, 0, 0)";
      for (const ch of oriChars) ch.style.opacity = "1";
    } else {
      const rp = clamp01((t - FOOTER_HOLD_END) / 0.48);
      const slide = easeInCubic(rp);
      oriTrack.style.transform = `translate3d(${(-108 * slide).toFixed(2)}%, 0, 0)`;
      for (const ch of oriChars) ch.style.opacity = String(1 - slide);
    }

    // 4. "education" appearing letter by letter AFTER the golden dot lands (3.74 -> 4.50)
    if (t < T_EDU_START) {
      for (const el of eduChars) setEduLetter(el, 0);
    } else if (t <= FOOTER_HOLD_END) {
      for (let i = 0; i < eduChars.length; i++) {
        const lp = (t - (T_EDU_START + i * 0.062)) / 0.24;
        setEduLetter(eduChars[i], lp);
      }
    } else {
      const rt = clamp01((t - FOOTER_HOLD_END) / 0.44);
      for (let i = 0; i < eduChars.length; i++) {
        const rev = eduChars.length - 1 - i;
        const lp = 1 - clamp01((rt - rev * 0.04) / 0.5);
        setEduLetter(eduChars[i], lp);
      }
    }

    // 5. Lifelike golden tabby cat choreography!
    const walkStartX = m.toriRight + m.catW * 0.58;
    const walkEndX = m.toriLeft - m.catW * 0.48;
    const perchLandX = m.toriCenterX - m.toriH * 0.14;
    const perchLaunchX = m.toriRight - m.toriH * 0.28;
    const perchY = m.toriCapTop;
    const dotRestY = m.baselineY - m.dotSize * 0.14;

    if (t < T_WALK_START) {
      setCatPose({
        x: walkStartX,
        y: m.baselineY,
        facing: -1,
        opacity: 0,
        zIndex: 1,
      });
    }
    // Stage A (0.84 -> 2.08): Graceful feline walk right -> left BEHIND "Tori"
    else if (t < T_WALK_END) {
      const p = (t - T_WALK_START) / (T_WALK_END - T_WALK_START);
      const x = lerp(walkStartX, walkEndX, easeInOutCubic(p));
      const stridePhase = p * Math.PI * 9.5;
      const walkBob = Math.abs(Math.sin(stridePhase)) * (m.catH * 0.045);
      const fadeIn = clamp01(p * 6.5);

      setCatPose({
        x,
        y: m.baselineY - walkBob,
        facing: -1,
        sx: 1,
        sy: 1,
        rot: Math.sin(stridePhase) * 1.8,
        opacity: fadeIn,
        zIndex: 1, // Strictly behind "Tori"!
        stridePhase,
        strideAmp: 22,
        tailDeg: Math.sin(stridePhase * 0.65) * 12,
        headDeg: Math.sin(stridePhase) * 2.5,
        shadowOpacity: fadeIn,
      });
    }
    // Stage B (2.08 -> 2.30): Turn right & crouch low looking UP at "Tori"
    else if (t < T_CROUCH_END) {
      const p = (t - T_WALK_END) / (T_CROUCH_END - T_WALK_END);
      const crouch = easeInOutCubic(clamp01((p - 0.15) / 0.85));
      setCatPose({
        x: walkEndX,
        y: m.baselineY + crouch * (m.catH * 0.04),
        facing: 1,
        sx: 1 + crouch * 0.14,
        sy: 1 - crouch * 0.2,
        rot: -5 * crouch,
        opacity: 1,
        zIndex: 5, // Steps to front before leaping onto "Tori"
        strideAmp: 0,
        tailDeg: -16 * crouch,
        headDeg: -14 * crouch, // Looking UP at top of "Tori"!
        shadowOpacity: 1,
      });
    }
    // Stage C (2.30 -> 2.86): Leap UP and land gracefully ON TOP OF "Tori"!
    else if (t < T_JUMP_UP_END) {
      const p = (t - T_CROUCH_END) / (T_JUMP_UP_END - T_CROUCH_END);
      if (p < 0.78) {
        const k = p / 0.78;
        const arc = Math.sin(k * Math.PI);
        const x = lerp(walkEndX, perchLandX, easeInOutCubic(k));
        const y = lerp(m.baselineY, perchY, easeOutCubic(k)) - arc * (m.toriH * 0.56);
        const stretch = 1 + arc * 0.14;
        setCatPose({
          x,
          y,
          facing: 1,
          sx: 1 / Math.sqrt(stretch),
          sy: stretch,
          rot: lerp(-22, 10, k),
          opacity: 1,
          zIndex: 5,
          leapPose: arc,
          tailDeg: 22 * arc,
          headDeg: lerp(-12, 8, k),
          shadowOpacity: Math.max(0, 1 - arc * 1.4),
        });
      } else {
        // Soft feline landing absorption right on top of "Tori"!
        const k = (p - 0.78) / 0.22;
        const absorb = Math.sin(k * Math.PI) * 0.14;
        setCatPose({
          x: perchLandX,
          y: perchY + absorb * (m.catH * 0.12),
          facing: 1,
          sx: 1 + absorb,
          sy: 1 - absorb,
          rot: 0,
          opacity: 1,
          zIndex: 5,
          tailDeg: -12 * Math.sin(k * Math.PI),
          headDeg: 4,
          shadowOpacity: 0.85,
        });
      }
    }
    // Stage D (2.86 -> 3.24): Short poised walk along top of "Tori" -> crouch looking down at dot slot!
    else if (t < T_PERCH_END) {
      const p = (t - T_JUMP_UP_END) / (T_PERCH_END - T_JUMP_UP_END);
      if (p < 0.58) {
        const k = p / 0.58;
        const x = lerp(perchLandX, perchLaunchX, easeInOutCubic(k));
        const sp = k * Math.PI * 2.2;
        setCatPose({
          x,
          y: perchY - Math.abs(Math.sin(sp)) * (m.catH * 0.03),
          facing: 1,
          opacity: 1,
          zIndex: 5,
          stridePhase: sp,
          strideAmp: 16,
          tailDeg: Math.sin(sp) * 14 + 8,
          headDeg: 8 * k, // Looking down toward dot slot
          shadowOpacity: 0.85,
        });
      } else {
        // Gather into pounce crouch on top of "Tori" before jumping down
        const crouch = easeInOutCubic((p - 0.58) / 0.42);
        setCatPose({
          x: perchLaunchX,
          y: perchY + crouch * (m.catH * 0.04),
          facing: 1,
          sx: 1 + crouch * 0.13,
          sy: 1 - crouch * 0.18,
          rot: 7 * crouch,
          opacity: 1,
          zIndex: 5,
          tailDeg: 18 * crouch,
          headDeg: 14 * crouch, // Aiming downward at dot position
          shadowOpacity: 0.9,
        });
      }
    }
    // Stage E (3.24 -> 3.74): Leap DOWN from top of "Tori" & morph seamlessly into the golden dot "."!
    else if (t < T_JUMP_DOWN_END) {
      const p = (t - T_PERCH_END) / (T_JUMP_DOWN_END - T_PERCH_END);
      const arc = Math.sin(p * Math.PI);
      const x = lerp(perchLaunchX, m.slotCx, easeInOutCubic(p));
      const y = lerp(perchY, dotRestY, easeInCubic(p)) - arc * (m.toriH * 0.34);
      const morph = clamp01((p - 0.58) / 0.42);
      const stretch = 1 + arc * 0.15 * (1 - morph);
      const rot = lerp(-10, 26, p) * (1 - morph);

      setCatPose({
        x,
        y,
        facing: 1,
        sx: 1 / Math.sqrt(stretch),
        sy: stretch,
        rot,
        opacity: 1,
        zIndex: 5,
        leapPose: arc * (1 - morph),
        tailDeg: 20 * arc,
        headDeg: 12 * (1 - morph),
        shadowOpacity: 0,
        happy: true,
        morphToDot: morph,
        dotScale: dotTargetScale,
      });
    }
    // Stage F (3.74 -> FOOTER_HOLD_END): Settled glowing golden dot "." right after "Tori"
    else if (t <= FOOTER_HOLD_END) {
      const sinceLand = t - T_JUMP_DOWN_END;
      const landPop = sinceLand < 0.24 ? Math.sin((sinceLand / 0.24) * Math.PI) * 0.16 : 0;
      const breathe = Math.sin(sinceLand * 3.0) * 0.025;
      setCatPose({
        x: m.slotCx,
        y: dotRestY,
        facing: 1,
        opacity: 1,
        zIndex: 5,
        shadowOpacity: 0,
        morphToDot: 1,
        dotScale: dotTargetScale * (1 + landPop + breathe),
      });
    }
    // Footer loop reset fade
    else {
      const p = clamp01((t - FOOTER_HOLD_END) / (FOOTER_RESET_END - FOOTER_HOLD_END));
      const fade = 1 - easeInCubic(p);
      setCatPose({
        x: m.slotCx,
        y: dotRestY,
        facing: 1,
        sx: 0.4 + 0.6 * fade,
        sy: 0.4 + 0.6 * fade,
        opacity: fade,
        zIndex: 4,
        shadowOpacity: 0,
        morphToDot: 1,
        dotScale: dotTargetScale,
      });
    }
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
    elapsed = 0;
    measure();
    startLoop();
  };
  if (variant === "footer") {
    lockup.style.cursor = "pointer";
    lockup.title = "Phát lại hiệu ứng Tori.education";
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

      const revealMs = isReducedMotion() ? 180 : 640;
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
        holdTimer = setTimeout(revealWeb, isReducedMotion() ? 120 : 520);
      },
    });
  });
}
