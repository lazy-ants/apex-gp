// Raindrops on the camera lens: a handful of round drops that appear, sit for a few
// seconds, slowly run down and fade. State is kept in screen fractions, so it does not
// depend on the size of the window and can be tested without a canvas.
export const MAX_DROPS = 36;

export class Drops {
  constructor(rand = Math.random) {
    this.rand = rand;
    this.list = [];
    this.carry = 0; // fraction of a drop owed by the spawn rate
  }

  // Drops per second: a few when standing, more at speed, none without rain.
  static rate(on, speed) { return on ? 1.2 + Math.min(speed, 80) * 0.06 : 0; }

  step(dt, on, speed) {
    const r = this.rand;
    this.carry += Drops.rate(on, speed) * dt;
    while (this.carry >= 1) {
      this.carry -= 1;
      if (this.list.length < MAX_DROPS) {
        this.list.push({ x: r(), y: r() * 0.9, r: 0.012 + r() * r() * 0.04, age: 0, life: 3 + r() * 4.5, vy: 0 });
      }
    }
    for (const d of this.list) {
      // Without rain the drops dry up quickly.
      d.age += dt * (on ? 1 : 3);
      // A big drop gets heavy after a moment and runs down the glass, the wind pushes it back.
      if (d.r > 0.024 && d.age > 0.8) d.vy = Math.min(d.vy + dt * d.r * 0.5, d.r * 0.5);
      d.y += d.vy * dt;
      d.x -= speed * 0.00004 * dt * 60 * d.r * 20;
    }
    this.list = this.list.filter(d => d.age < d.life && d.y < 1.05 && d.x > -0.05);
  }

  // How visible a drop is, 0..1: it fades in quickly and out slowly.
  static alpha(d) {
    const t = d.age / d.life;
    return Math.min(1, d.age * 5) * (1 - t * t);
  }

  draw(ctx, w, h) {
    ctx.clearRect(0, 0, w, h);
    for (const d of this.list) {
      const a = Drops.alpha(d), x = d.x * w, y = d.y * h, rad = d.r * h;
      // A drop is a little lens: dark rim, a lighter body that shows the scene turned upside down,
      // and a bright highlight at the top left.
      const body = ctx.createRadialGradient(x - rad * 0.3, y - rad * 0.3, rad * 0.1, x, y, rad);
      body.addColorStop(0, `rgba(235,242,250,${0.5 * a})`);
      body.addColorStop(0.7, `rgba(150,170,190,${0.26 * a})`);
      body.addColorStop(1, `rgba(20,28,38,${0.6 * a})`);
      ctx.fillStyle = body;
      ctx.beginPath(); ctx.ellipse(x, y, rad, rad * 1.12, 0, 0, 7); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.75 * a})`;
      ctx.beginPath(); ctx.ellipse(x - rad * 0.38, y - rad * 0.42, rad * 0.18, rad * 0.12, -0.6, 0, 7); ctx.fill();
      if (d.vy > 0) { // the trail of a running drop
        ctx.strokeStyle = `rgba(190,205,220,${0.14 * a})`; ctx.lineWidth = Math.max(1, rad * 0.5);
        ctx.beginPath(); ctx.moveTo(x, y - rad); ctx.lineTo(x, y - rad - Math.min(d.age, 3) * rad * 2.2); ctx.stroke();
      }
    }
  }
}
