import { useEffect, useRef } from "react";
import bearUrl from "../assets/pink-bear.svg";

type Bear = {
  x: number; y: number; vx: number; vy: number; r: number; angle: number; spin: number;
  landed: number; stay: number; alpha: number; dissolving: boolean; lastDust: number;
};
type SparkKind = "trail" | "click" | "impact" | "dissolve" | "celebration";
type Spark = {
  x: number; y: number; vx: number; vy: number; size: number; age: number; life: number;
  color: number; heart: boolean; gravity: number; kind: SparkKind;
};
type Dust = { u: number; v: number; depth: number; phase: number; speed: number; size: number; color: number };
type Ripple = { x: number; y: number; radius: number; age: number };
type Comet = { x: number; y: number; vx: number; vy: number; age: number; life: number; color: number; dustAt: number };
type SkyDust = { x: number; y: number; age: number; life: number; size: number; color: number };
type HeartBloom = { x: number; y: number; age: number };
const colors = ["#f69bc6", "#c3a2eb", "#ffce86", "#b1e4dc", "#ffffff", "#e9a5d4"];
const heartColors = ["#f58cbd", "#ffacd2", "#dfb0ed", "#f8bedc", "#e99bc9", "#ffd0e4"];

function starPath(context: CanvasRenderingContext2D, radius: number) {
  context.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4, r = i % 2 ? radius * .2 : radius;
    context.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
  }
  context.closePath();
}

function heartPath(context: CanvasRenderingContext2D, radius: number) {
  context.beginPath(); context.moveTo(0, radius * .82);
  context.bezierCurveTo(-radius * 1.35, -radius * .05, -radius * .84, -radius * 1.25, 0, -radius * .48);
  context.bezierCurveTo(radius * .84, -radius * 1.25, radius * 1.35, -radius * .05, 0, radius * .82);
  context.closePath();
}

// Glows are painted once into small sprites, not blurred again on every frame.
function makeGlitter(color: string, kind: "star" | "heart" | "dot") {
  const surface = document.createElement("canvas");
  surface.width = surface.height = 64;
  const c = surface.getContext("2d")!;
  c.translate(32, 32);
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 30);
  glow.addColorStop(0, "#ffffffea"); glow.addColorStop(.25, `${color}99`); glow.addColorStop(1, `${color}00`);
  c.fillStyle = glow; c.fillRect(-32, -32, 64, 64);
  c.fillStyle = color;
  if (kind === "heart") {
    heartPath(c, 23); c.fill();
    c.strokeStyle = "#ffffffbd"; c.lineWidth = 1.3; c.stroke();
  } else if (kind === "dot") {
    c.beginPath(); c.arc(0, 0, 8, 0, Math.PI * 2); c.fill();
  } else { starPath(c, 21); c.fill(); }
  c.fillStyle = "#fff";
  if (kind === "star") { starPath(c, 12); c.fill(); }
  else { c.beginPath(); c.arc(kind === "heart" ? -6 : 0, kind === "heart" ? -8 : 0, kind === "heart" ? 3 : 4, 0, Math.PI * 2); c.fill(); }
  return surface;
}

/** One bounded simulation owns all decorative canvases, listeners and frames. */
export default function BearMagic({ enabled, shower, celebration, cosmic, universe }: { enabled: boolean; shower: number; celebration: number; cosmic: boolean; universe: number }) {
  const mergedScene = document.documentElement.dataset.scrollLayers === "on";
  const rainRef = useRef<HTMLCanvasElement>(null);
  const dustRef = useRef<HTMLCanvasElement>(null);
  const sparkleRef = useRef<HTMLCanvasElement>(null);
  const burstRef = useRef<(() => void) | null>(null);
  const celebrationRef = useRef<(() => void) | null>(null);
  const universeRef = useRef<(() => void) | null>(null);
  const cosmicRef = useRef(cosmic);
  const lastUniverse = useRef(0);
  const lastCelebration = useRef(0);

  useEffect(() => { cosmicRef.current = cosmic; }, [cosmic]);

  useEffect(() => {
    if (!enabled) return;
    const canvas = rainRef.current!, dustCanvas = dustRef.current!, sparkCanvas = sparkleRef.current!;
    const ctx = canvas.getContext("2d"), dustCtx = dustCanvas.getContext("2d"), sparkCtx = sparkCanvas.getContext("2d");
    if (!ctx || !dustCtx || !sparkCtx) return;
    // The scene shares one transparent surface; cursor hearts retain their own
    // foreground surface. Deduplicate clearing/resizing when both refs coincide.
    const surfaces = [...new Map<HTMLCanvasElement, CanvasRenderingContext2D>([[canvas, ctx], [dustCanvas, dustCtx], [sparkCanvas, sparkCtx]])];
    const glitter = colors.map((color) => ({ star: makeGlitter(color, "star"), dot: makeGlitter(color, "dot") }));
    const hearts = heartColors.map((color) => makeGlitter(color, "heart"));
    const image = new Image(), sprite = document.createElement("canvas");
    sprite.width = 160; sprite.height = 187;
    const spriteContext = sprite.getContext("2d");
    let spriteReady = false;
    image.onload = () => { spriteContext?.drawImage(image, 0, 0, sprite.width, sprite.height); spriteReady = true; };
    image.src = bearUrl;
    let width = innerWidth, height = innerHeight, frame = 0, previous = 0, elapsed = 0, nextBear = 0;
    let running = true, pointer = { x: -100, y: -100, active: false }, lastTrail = 0, lastStats = -1;
    let bears: Bear[] = [], sparks: Spark[] = [], ripples: Ripple[] = [];
    let comets: Comet[] = [], skyDust: SkyDust[] = [], heartBlooms: HeartBloom[] = [];
    let nextComet = .1, nextFirework = 2.4, cometsBurst = 0, fireworks = 0, invocations = 0;
    let faded = 0, impacts = 0, disintegrations = 0, celebrations = 0;
    const mobile = () => width < 700;
    const dust: Dust[] = Array.from({ length: 520 }, (_, i) => ({
      u: Math.random(), v: Math.random(), depth: i % 10 < 4 ? 0 : i % 10 < 8 ? 1 : 2,
      phase: Math.random() * Math.PI * 2, speed: .4 + Math.random() * .65,
      size: i % 10 < 4 ? 1 + Math.random() * 1.4 : i % 10 < 8 ? 2 + Math.random() * 2.5 : 7 + Math.random() * 8,
      color: i % colors.length,
    }));
    const resize = () => {
      const oldWidth = width, oldHeight = height;
      width = innerWidth; height = innerHeight;
      const dpr = Math.min(devicePixelRatio || 1, mobile() ? 1.25 : 1.5);
      for (const [surface, context] of surfaces) {
        surface.width = Math.round(width * dpr); surface.height = Math.round(height * dpr);
        context.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (mobile()) bears = bears.slice(-55);
      for (const bear of bears) {
        if (mobile()) bear.r = Math.min(bear.r, 22);
        bear.x = Math.max(bear.r, Math.min(width - bear.r, bear.x * width / oldWidth));
        if (bear.landed) bear.y += height - oldHeight;
        if (Math.abs(width - oldWidth) > 100 && bear.landed) {
          bear.y = height - bear.r - 12 - Math.random() * 55; bear.vx = 0; bear.vy = 0;
        }
        bear.y = Math.min(height - bear.r - 12, bear.y);
      }
    };
    resize();

    const addBear = (initial = false, grounded = false) => {
      if (bears.length >= (mobile() ? cosmicRef.current ? 85 : 65 : cosmicRef.current ? 140 : 105)) return;
      const r = (mobile() ? 13 : 17) + Math.random() * (mobile() ? 10 : 15);
      bears.push({ x: r + Math.random() * (width - r * 2),
        y: grounded ? height - r - 10 : initial ? -Math.random() * height * .65 : -r * 3,
        vx: (Math.random() - .5) * 65, vy: initial ? 40 + Math.random() * 100 : 20, r,
        angle: (Math.random() - .5) * .7, spin: (Math.random() - .5) * 1.8,
        landed: grounded ? elapsed + .001 : 0, stay: 7 + Math.random() * 5, alpha: 1, dissolving: false, lastDust: 0 });
    };
    for (let i = 0; i < (mobile() ? 7 : 13); i++) addBear(true);
    for (let i = 0; i < (mobile() ? 5 : 10); i++) addBear(false, true);

    const sparkle = (x: number, y: number, amount: number, kind: SparkKind = "trail") => {
      const party = kind === "celebration", dissolving = kind === "dissolve", trail = kind === "trail", click = kind === "click";
      for (let i = 0; i < amount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const velocity = party ? 60 + Math.random() * 240 : trail ? 6 + Math.random() * 22 : click ? 45 + Math.random() * 120 : 25 + Math.random() * 100;
        sparks.push({ x, y, vx: Math.cos(angle) * velocity,
          vy: Math.sin(angle) * velocity - (party ? 140 : dissolving ? 35 : trail ? 22 : 38),
          size: (trail ? 7 : click ? 6 : 2) + Math.random() * (party ? 14 : trail ? 6 : dissolving ? 6 : 10), age: 0,
          life: party ? 2.6 + Math.random() * 2 : dissolving ? 1.2 + Math.random() : trail ? 1 + Math.random() * .65 : 1.1 + Math.random() * .6,
          color: Math.floor(Math.random() * colors.length), heart: trail || click || i % (party ? 2 : 4) === 0,
          gravity: party ? 65 : dissolving || trail ? -12 : click ? 25 : 35, kind });
      }
      sparks = sparks.slice(-(mobile() ? cosmicRef.current ? 320 : 220 : cosmicRef.current ? 620 : 420));
    };
    const land = (b: Bear) => {
      if (b.landed) return;
      b.landed = elapsed; impacts++;
      const y = Math.min(height - 12, b.y + b.r * .75);
      ripples.push({ x: b.x, y, radius: b.r * 2.4, age: 0 }); ripples = ripples.slice(-18);
      sparkle(b.x, y, mobile() ? 7 : 11, "impact");
    };
    const pointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const previousPointer = pointer;
      pointer = { x: event.clientX, y: event.clientY, active: true };
      if (performance.now() - lastTrail > 22) {
        const distance = previousPointer.active ? Math.hypot(pointer.x - previousPointer.x, pointer.y - previousPointer.y) : 0;
        const steps = Math.min(6, Math.max(1, Math.ceil(distance / 13)));
        for (let i = 1; i <= steps; i++) {
          const along = i / steps;
          sparkle(previousPointer.active ? previousPointer.x + (pointer.x - previousPointer.x) * along : pointer.x,
            previousPointer.active ? previousPointer.y + (pointer.y - previousPointer.y) * along : pointer.y, 1);
        }
        lastTrail = performance.now();
      }
    };
    const pointerDown = (event: PointerEvent) => {
      sparkle(event.clientX, event.clientY, mobile() ? 18 : 28, "click");
      heartBlooms.push({ x: event.clientX, y: event.clientY, age: 0 }); heartBlooms = heartBlooms.slice(-8);
    };
    const hidePointer = () => { pointer.active = false; };
    burstRef.current = () => {
      for (let i = 0; i < (mobile() ? 22 : 38); i++) addBear(true);
      sparkle(width * .5, height * .3, 35, "click");
    };
    celebrationRef.current = () => {
      celebrations++;
      sparkle(width * .5, height * .42, mobile() ? 65 : 95, "celebration");
      sparkle(width * .15, height * .7, 22, "celebration");
      sparkle(width * .85, height * .7, 22, "celebration");
    };
    const addComet = () => {
      if (comets.length >= (cosmicRef.current ? 7 : 4)) return;
      const direction = Math.random() > .5 ? 1 : -1;
      comets.push({ x: Math.random() * width, y: -35, vx: direction * (100 + Math.random() * 150),
        vy: 130 + Math.random() * 140, age: 0, life: 1.1 + Math.random() * 1.1, color: Math.floor(Math.random() * colors.length), dustAt: 0 });
    };
    universeRef.current = () => {
      invocations++;
      for (let i = 0; i < (mobile() ? 26 : 45); i++) addBear(true);
      sparkle(width * .5, height * .28, mobile() ? 65 : 105, "celebration");
      for (let i = 0; i < 3; i++) addComet();
      nextFirework = elapsed + 1.7;
    };

    const animate = (time: number) => {
      if (!running) return;
      const dt = previous ? Math.min((time - previous) / 1000, .033) : .016;
      previous = time; elapsed += dt;
      for (const [, context] of surfaces) context.clearRect(0, 0, width, height);
      // Fine dust, floating pearls, and occasional larger lens glints occupy three depths.
      const dustLimit = mobile() ? cosmicRef.current ? 270 : 170 : cosmicRef.current ? 520 : 320;
      for (let i = 0; i < dustLimit; i++) {
        // Interleave depths so small screens still receive all three layers.
        const d = dust[(i * 37) % dust.length]!;
        d.v = (d.v - dt * (3 + d.depth * 4) / height + 1) % 1;
        const pulse = Math.pow((Math.sin(elapsed * d.speed + d.phase) + 1) / 2, d.depth === 2 ? 5 : 2);
        const size = d.size * (d.depth === 2 ? .7 + pulse * .65 : 1);
        const x = d.u * width + Math.sin(elapsed * .25 + d.phase) * (8 + d.depth * 9), y = d.v * height;
        dustCtx.globalAlpha = d.depth === 2 ? .2 + pulse * .8 : .2 + pulse * .7;
        const texture = d.depth === 2 ? glitter[d.color]!.star : glitter[d.color]!.dot;
        if (d.depth === 2) {
          dustCtx.save(); dustCtx.translate(x, y); dustCtx.rotate(elapsed * .12 + d.phase);
          dustCtx.drawImage(texture, -size * 2, -size * 2, size * 4, size * 4); dustCtx.restore();
        } else dustCtx.drawImage(texture, x - size * 2, y - size * 2, size * 4, size * 4);
      }
      dustCtx.globalAlpha = 1;

      // Shooting stars leave little fragments in the sky behind the forms.
      if (elapsed > nextComet) { addComet(); nextComet = elapsed + (cosmicRef.current ? .4 : 1.35); }
      for (const comet of comets) {
        comet.age += dt; comet.x += comet.vx * dt; comet.y += comet.vy * dt;
        const fade = Math.min(1, comet.age * 5) * Math.max(0, 1 - comet.age / comet.life);
        const tailX = comet.x - comet.vx * .55, tailY = comet.y - comet.vy * .55;
        const tail = dustCtx.createLinearGradient(tailX, tailY, comet.x, comet.y);
        tail.addColorStop(0, `${colors[comet.color]}00`); tail.addColorStop(.65, `${colors[comet.color]}77`); tail.addColorStop(1, "#ffffffee");
        dustCtx.globalAlpha = fade; dustCtx.strokeStyle = tail; dustCtx.lineCap = "round"; dustCtx.lineWidth = 6;
        dustCtx.beginPath(); dustCtx.moveTo(tailX, tailY); dustCtx.quadraticCurveTo(comet.x - comet.vx * .25 - 15, comet.y - comet.vy * .25, comet.x, comet.y); dustCtx.stroke();
        dustCtx.lineWidth = 1.5; dustCtx.strokeStyle = "#fff"; dustCtx.stroke();
        dustCtx.drawImage(glitter[comet.color]!.star, comet.x - 19, comet.y - 19, 38, 38);
        if (elapsed - comet.dustAt > .065) {
          comet.dustAt = elapsed;
          skyDust.push({ x: comet.x, y: comet.y, age: 0, life: .9, size: 3 + Math.random() * 4, color: comet.color });
        }
        if (comet.age >= comet.life) {
          cometsBurst++;
          for (let i = 0; i < 10; i++) {
            const angle = i / 10 * Math.PI * 2, r = 10 + Math.random() * 23;
            skyDust.push({ x: comet.x + Math.cos(angle) * r, y: comet.y + Math.sin(angle) * r, age: 0, life: 1.2, size: 4 + Math.random() * 5, color: comet.color });
          }
        }
      }
      comets = comets.filter((c) => c.age < c.life); skyDust = skyDust.slice(-160);
      for (const d of skyDust) {
        d.age += dt; d.y += 9 * dt;
        dustCtx.globalAlpha = Math.max(0, 1 - d.age / d.life);
        dustCtx.drawImage(glitter[d.color]!.star, d.x - d.size, d.y - d.size, d.size * 2, d.size * 2);
      }
      skyDust = skyDust.filter((d) => d.age < d.life); dustCtx.globalAlpha = 1;
      if (elapsed > nextFirework) {
        fireworks++; nextFirework = elapsed + (cosmicRef.current ? 1.6 : 4.5);
        // Regular fountains hug the edges; the full show fills the sky in pairs.
        const x = cosmicRef.current ? width * (.15 + Math.random() * .7) : width * (fireworks % 2 ? .06 : .94);
        sparkle(x, height * (.22 + Math.random() * .3), mobile() ? 32 : 64, "celebration");
        if (cosmicRef.current && !mobile()) sparkle(width - x, height * (.2 + Math.random() * .3), 44, "celebration");
      }
      if (elapsed > nextBear) { addBear(); nextBear = elapsed + (mobile() ? cosmicRef.current ? .38 : .72 : cosmicRef.current ? .23 : .43); }
      for (const b of bears) {
        b.vy += 510 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.spin * dt;
        if (b.y > height * .72 && !b.landed) b.vx += ((b.x < width / 2 ? width * .18 : width * .82) - b.x) * .5 * dt;
        if (b.x < b.r || b.x > width - b.r) { b.x = Math.max(b.r, Math.min(width - b.r, b.x)); b.vx *= -.5; }
        if (b.y + b.r > height - 12) {
          b.y = height - 12 - b.r; b.vy = Math.abs(b.vy) < 25 ? 0 : -Math.abs(b.vy) * .22;
          b.vx *= .86; b.spin *= .8; land(b);
        }
      }
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < bears.length; i++) for (let j = i + 1; j < bears.length; j++) {
        const a = bears[i]!, b = bears[j]!, dx = b.x - a.x, dy = b.y - a.y;
        const minimum = (a.r + b.r) * .88, distance2 = dx * dx + dy * dy;
        if (distance2 >= minimum * minimum || distance2 < .001) continue;
        const distance = Math.sqrt(distance2), nx = dx / distance, ny = dy / distance, overlap = (minimum - distance) * .5;
        a.x -= nx * overlap; a.y -= ny * overlap; b.x += nx * overlap; b.y += ny * overlap;
        const velocity = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (velocity < 0) { const impulse = -velocity * .55; a.vx -= nx * impulse; a.vy -= ny * impulse; b.vx += nx * impulse; b.vy += ny * impulse; }
        if (Math.abs(ny) > .35 && Math.max(a.y, b.y) > height - 180) {
          if (b.landed && a.y < b.y) land(a);
          if (a.landed && b.y < a.y) land(b);
          a.spin *= .97; b.spin *= .97;
        }
      }
      for (const b of bears) {
        if (b.landed) {
          b.alpha = Math.max(0, 1 - Math.max(0, elapsed - b.landed - b.stay) / 2.8); b.vx *= .985;
          if (b.alpha < 1 && !b.dissolving) { b.dissolving = true; disintegrations++; }
          if (b.dissolving && elapsed - b.lastDust > .17) {
            b.lastDust = elapsed;
            const localX = (Math.random() - .5) * b.r * 1.8, localY = -b.r * 1.26 + (1 - b.alpha) * b.r * 2.52;
            sparkle(b.x + localX * Math.cos(b.angle) - localY * Math.sin(b.angle),
              b.y + localX * Math.sin(b.angle) + localY * Math.cos(b.angle), 2, "dissolve");
          }
        }
        if (!spriteReady) continue;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.angle); ctx.globalAlpha = b.alpha * .91;
        if (b.dissolving) {
          ctx.beginPath(); ctx.rect(-b.r * 1.2, -b.r * 1.26 + (1 - b.alpha) * b.r * 2.52, b.r * 2.4, b.r * 2.52 * b.alpha); ctx.clip();
        }
        ctx.drawImage(sprite, -b.r * 1.08, -b.r * 1.26, b.r * 2.16, b.r * 2.52); ctx.restore();
      }
      const alive = bears.filter((b) => b.alpha > 0); faded += bears.length - alive.length; bears = alive;

      for (const ring of ripples) {
        ring.age += dt;
        const progress = ring.age / .95;
        sparkCtx.save(); sparkCtx.globalAlpha = Math.max(0, (1 - progress) * .75);
        sparkCtx.strokeStyle = "#edb3d6"; sparkCtx.lineWidth = 2 * (1 - progress) + .5;
        sparkCtx.beginPath(); sparkCtx.ellipse(ring.x, ring.y, 4 + ring.radius * progress, 2 + ring.radius * progress * .28, 0, 0, Math.PI * 2); sparkCtx.stroke();
        sparkCtx.strokeStyle = "#fff"; sparkCtx.lineWidth = 1; sparkCtx.stroke(); sparkCtx.restore();
      }
      ripples = ripples.filter((ring) => ring.age < .95);
      for (const bloom of heartBlooms) {
        bloom.age += dt;
        const progress = bloom.age / 1.3, radius = 12 + progress * 64;
        sparkCtx.save(); sparkCtx.translate(bloom.x, bloom.y);
        sparkCtx.globalAlpha = Math.max(0, 1 - progress); sparkCtx.strokeStyle = "#ec9ecbd9"; sparkCtx.lineWidth = 2.5 * (1 - progress) + .5;
        heartPath(sparkCtx, radius); sparkCtx.stroke();
        sparkCtx.strokeStyle = "#fff9"; sparkCtx.lineWidth = 1;
        heartPath(sparkCtx, radius * .78); sparkCtx.stroke();
        for (let i = 0; i < 6; i++) {
          const angle = i / 6 * Math.PI * 2 + progress * .35;
          sparkCtx.drawImage(hearts[i]!, Math.cos(angle) * radius - 12, Math.sin(angle) * radius - 12, 24, 24);
        }
        sparkCtx.restore();
      }
      heartBlooms = heartBlooms.filter((b) => b.age < 1.3);
      if (pointer.active) {
        const glow = sparkCtx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, 42);
        glow.addColorStop(0, "#fff8"); glow.addColorStop(.3, "#f5b8d34d"); glow.addColorStop(1, "#f5b8d300");
        sparkCtx.fillStyle = glow; sparkCtx.fillRect(pointer.x - 42, pointer.y - 42, 84, 84);
        for (let i = 0; i < 3; i++) {
          const angle = elapsed * 1.1 + i / 3 * Math.PI * 2, radius = 22 + Math.sin(elapsed * 2 + i) * 5;
          const x = pointer.x + Math.cos(angle) * radius, y = pointer.y + Math.sin(angle) * radius;
          sparkCtx.drawImage(hearts[i]!, x - 10, y - 10, 20, 20);
        }
      }
      for (const s of sparks) {
        s.age += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += s.gravity * dt;
        const size = s.size * (1 - s.age / s.life * .6);
        if (size <= 0) continue;
        sparkCtx.save(); sparkCtx.translate(s.x, s.y); sparkCtx.rotate(s.heart ? Math.sin(s.age * 3 + s.color) * .22 : s.age * 1.8);
        sparkCtx.globalAlpha = Math.max(0, 1 - s.age / s.life);
        sparkCtx.drawImage(s.heart ? hearts[s.color]! : glitter[s.color]!.star, -size * 2, -size * 2, size * 4, size * 4); sparkCtx.restore();
      }
      sparks = sparks.filter((s) => s.age < s.life);
      if (elapsed - lastStats > .5) {
        lastStats = elapsed;
        Object.assign(canvas.dataset, { bears: String(bears.length), settled: String(bears.filter((b) => b.landed).length), faded: String(faded), impacts: String(impacts), disintegrations: String(disintegrations) });
        Object.assign(dustCanvas.dataset, { particles: String(dustLimit), layers: "3", comets: String(comets.length), cometsBurst: String(cometsBurst) });
        const mouseSparks = sparks.filter((s) => s.kind === "trail" || s.kind === "click");
        Object.assign(sparkCanvas.dataset, { particles: String(sparks.length), celebrations: String(celebrations), universes: String(invocations), fireworks: String(fireworks), mouseParticles: String(mouseSparks.length), mouseHearts: String(mouseSparks.filter((s) => s.heart).length), heartBlooms: String(heartBlooms.length) });
      }
      frame = requestAnimationFrame(animate);
    };
    const visibility = () => {
      cancelAnimationFrame(frame); previous = 0;
      if (!document.hidden && running) frame = requestAnimationFrame(animate);
    };
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", pointerMove, { passive: true });
    window.addEventListener("pointerdown", pointerDown, { passive: true });
    window.addEventListener("blur", hidePointer);
    document.documentElement.addEventListener("pointerleave", hidePointer);
    document.addEventListener("visibilitychange", visibility);
    frame = requestAnimationFrame(animate);
    return () => {
      running = false; cancelAnimationFrame(frame); burstRef.current = null; celebrationRef.current = null; universeRef.current = null; image.onload = null;
      window.removeEventListener("resize", resize); window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerdown", pointerDown); window.removeEventListener("blur", hidePointer);
      document.documentElement.removeEventListener("pointerleave", hidePointer); document.removeEventListener("visibilitychange", visibility);
      for (const [, context] of surfaces) context.clearRect(0, 0, width, height);
    };
  }, [enabled, mergedScene]);

  useEffect(() => { if (shower > 0) burstRef.current?.(); }, [shower]);
  useEffect(() => {
    if (universe && universe !== lastUniverse.current) {
      lastUniverse.current = universe; universeRef.current?.();
    }
  }, [universe]);
  useEffect(() => {
    if (celebration && celebration !== lastCelebration.current) {
      lastCelebration.current = celebration; celebrationRef.current?.();
    }
  }, [celebration]);
  return <div className="magic-layer" aria-hidden="true">
    <div className="dream-orb orb-rose" /><div className="dream-orb orb-lilac" /><div className="dream-orb orb-peach" />
    <div className="constellation">{Array.from({ length: 22 }, (_, i) => <span key={i} style={{ left: `${(i * 37 + 7) % 100}%`, top: `${(i * 23 + 3) % 100}%`, animationDelay: `${i * -.37}s`, fontSize: `${12 + i % 4 * 6}px` }}>{i % 3 === 0 ? "✧" : "✦"}</span>)}</div>
    <div className="meteor meteor-one" /><div className="meteor meteor-two" /><div className="meteor meteor-three" />
    {mergedScene ? <canvas ref={(node) => { dustRef.current = node; rainRef.current = node; }} className="fairy-dust bear-rain scene-magic" /> : <>
      <canvas ref={dustRef} className="fairy-dust" />
      <canvas ref={rainRef} className="bear-rain" />
    </>}
    <canvas ref={sparkleRef} className="pointer-magic" />
    <div className="cloud-floor" />
  </div>;
}
