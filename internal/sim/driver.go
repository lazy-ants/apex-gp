package sim

import "math"

// Driver steers and works the pedals for a car. It follows the centre line
// with a look-ahead point and brakes for every bend it can see, so it drives a
// clean lap without any help. The tests use it, and it can race as an
// opponent.
type Driver struct {
	Skill float64 // 0..1, the share of the grip it dares to use
	Cap   float64 // when above zero, the speed in m/s it will not exceed
	Lane  float64 // metres to the left of the line it follows, so that a field does not drive in single file
	hint  int

	// Others are the cars the driver can see, set by the race before every step. With them it
	// overtakes a slower car instead of following it through the bend, and never drives into one.
	Others  []Obstacle
	Dt      float64 // the step of the race, for easing the lane
	laneNow float64 // the lane it is steering for at the moment, eased towards the wanted one
	passing float64 // the side it passes on, 1 left, -1 right, 0 when nobody is in the way

	plan     []float64 // target speed at every point of the circuit
	planFor  *Track
	planWear float64
}

// Obstacle is another car on the road, as one driver sees it.
type Obstacle struct {
	Ds    float64 // metres ahead along the road, negative when it is behind
	Lat   float64 // metres left of the centre line
	Speed float64 // m/s
}

// overtake works out the lane to steer for and the speed not to exceed. A car ahead that is in the way
// (it would be hit if this driver kept its own lane) is passed on the side with more room, and the
// side is kept until the car is well behind; meanwhile the speed never goes much above the speed of a
// car right ahead on the same line, so a pass that cannot be made yet turns into following.
func (d *Driver) overtake(tr *Track, pr Proj, v float64) (lane, limit float64) {
	lane, limit = d.Lane, math.Inf(1)
	horizon := 14 + 1.5*v
	room := tr.HalfWidth - 1.5
	var block *Obstacle
	for i := range d.Others {
		o := &d.Others[i]
		if o.Ds < -carLength-2 || o.Ds > horizon {
			continue
		}
		if o.Ds > 0 && o.Speed > v+3 {
			continue // pulling away: nothing to pass
		}
		if math.Abs(o.Lat-d.Lane) < carWidth+0.8 && (block == nil || o.Ds < block.Ds) {
			block = o
		}
		// Right ahead on my present line: do not run into it, whatever the plan for the lane.
		if o.Ds > 0 && math.Abs(o.Lat-pr.Lateral) < carWidth+0.5 {
			gap := math.Max(o.Ds-carLength, 0)
			limit = math.Min(limit, o.Speed+0.8+0.35*gap)
		}
	}
	if block == nil {
		d.passing = 0
		return lane, limit
	}
	if d.passing == 0 {
		d.passing = 1
		if room-block.Lat < room+block.Lat || (block.Lat == 0 && pr.Lateral < 0) { // more room on the right
			d.passing = -1
		}
	}
	lane = block.Lat + d.passing*(carWidth+1.0)
	if math.Abs(lane) > room { // that side is too narrow: take the other one
		d.passing = -d.passing
		lane = block.Lat + d.passing*(carWidth+1.0)
	}
	lane = clamp(lane, -room, room)
	return lane, limit
}

// yawDamping is how much steering angle the driver takes off for every rad/s the car turns more than
// its line asks for.
const yawDamping = 0.25

// rollOutDecel is how fast a capped driver lowers its speed limit, m/s per second.
const rollOutDecel = 4.0

// Ease lowers the speed limit of a roll-out: it starts at the car's speed and comes down to floor
// at rollOutDecel, so the car slows smoothly instead of braking hard on the line.
func (d *Driver) Ease(dt, speed, floor float64) {
	if d.Cap <= 0 {
		d.Cap = math.Max(speed, floor)
	}
	d.Cap = math.Max(floor, d.Cap-rollOutDecel*dt)
}

// NewDriver returns a driver that uses the given share of the grip.
func NewDriver(skill float64) *Driver { return &Driver{Skill: skill, hint: -1} }

// Drive returns the controls for this moment.
func (d *Driver) Drive(tr *Track, c *Car) Controls {
	c.Stability = false // the driver plans its own braking and corrections
	pr := tr.Project(c.Pos, d.hint)
	d.hint = pr.Idx
	v := math.Max(c.Vx, 0)

	// Steering: aim at a point ahead, a little to the inside of the next bend.
	look := 9 + 0.32*v
	tgt, tan, kappa := tr.At(pr.S + look)
	_, _, kFar := tr.At(pr.S + 2.5*look)
	lane, limit := d.overtake(tr, pr, v)
	dt := d.Dt
	if dt <= 0 {
		dt = 1.0 / 60
	}
	d.laneNow = moveToward(d.laneNow, lane, 3.2*dt)                                                   // a lane change takes a second or so, not a jump
	offset := clamp((kappa+kFar)*1400, -4.5, 4.5) + d.laneNow*clamp(1-math.Abs(kappa+kFar)*600, 0, 1) // the lane is dropped in the bends
	tgt = tgt.Add(tan.Left().Scale(offset))
	fwd := fromAngle(c.Heading)
	to := tgt.Sub(c.Pos)
	alpha := math.Atan2(fwd.Cross(to), fwd.Dot(to))
	L := c.P.A + c.P.B
	delta := math.Atan(2 * L * math.Sin(alpha) / math.Max(to.Len(), 1))
	// Catch the swing of a heavy car: without this it weaves down the straights ever wider.
	delta -= yawDamping * (c.Yaw - 2*v*math.Sin(alpha)/math.Max(to.Len(), 1))
	steer := clamp(delta/c.P.steerLimit(math.Max(v, 5))*1.1, -1, 1)
	if c.Airborne { // nothing to steer with: land on straight wheels, pointing the way the car flies
		steer = clamp(math.Atan2(c.Vy, math.Max(c.Vx, 1))/c.P.steerLimit(math.Max(v, 5)), -1, 1)
	}

	// Speed: the plan holds the fastest speed for every point of the lap, with
	// the braking zones worked back from each bend.
	if d.plan == nil || d.planFor != tr || math.Abs(c.Wear-d.planWear) > 0.03 {
		d.plan, d.planFor, d.planWear = d.speedPlan(tr, c.P, c.Wear, c.Wet), tr, c.Wear
	}
	target := d.planAt(tr, pr.S+0.25*v)
	if d.Cap > 0 {
		target = math.Min(target, d.Cap)
	}
	target = math.Min(target, limit)
	var thr, brk float64
	switch {
	case v > target+0.5:
		brk = clamp((v-target)/4, 0, 1)
	default:
		thr = clamp((target-v)/3+0.15, 0, 1)
	}
	return Controls{Steer: steer, Throttle: thr, Brake: brk, DRS: c.P.HasDRS && math.Abs(steer) < 0.05 && target > 90}
}

// speedPlan gives the target speed at every point: the speed each bend allows,
// lowered ahead of it so the car can still stop in time.
func (d *Driver) speedPlan(tr *Track, p Params, wear, wet float64) []float64 {
	n := len(tr.Pts)
	road := 1.0
	if tr.Grip > 0 {
		road = 1 - (1-tr.Grip)*(1-p.LooseGrip)
	}
	grip := p.Mu * (1 - 0.25*wear) * (1 - WetGripLoss*wet) * road * d.Skill
	p.BrakeDecel *= (1 - WetGripLoss*wet) * road // the braking zones start earlier in the wet
	if p.PlanGrip > 0 {
		grip *= p.PlanGrip
	}
	plan := make([]float64, n)
	for i, k := range tr.Kappa {
		k = math.Abs(k)
		v := p.TopSpeed
		if room := k - grip*p.Down/p.Mass; room > 1e-6 {
			v = math.Min(v, math.Sqrt(grip*gravity/room))
		}
		plan[i] = math.Max(v, 12)
	}
	for pass := 0; pass < 2; pass++ { // twice round, so the line itself is no special place
		for i := n - 1; i >= 0; i-- {
			next := plan[(i+1)%n]
			// A tyre that is already cornering has less grip left for braking.
			lat := next * next * math.Abs(tr.Kappa[i])
			share := math.Sqrt(math.Max(1-(lat/(grip*gravity))*(lat/(grip*gravity)), 0.15))
			plan[i] = math.Min(plan[i], math.Sqrt(next*next+2*p.BrakeDecel*d.Skill*share*tr.Step))
		}
	}
	return plan
}

func (d *Driver) planAt(tr *Track, s float64) float64 {
	n := len(tr.Pts)
	x := math.Mod(s, tr.Length) / tr.Step
	if x < 0 {
		x += float64(n)
	}
	i := int(x)
	f := x - float64(i)
	return d.plan[i%n]*(1-f) + d.plan[(i+1)%n]*f
}
