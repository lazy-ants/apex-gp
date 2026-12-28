package sim

import "math"

// Jump is a ramp across the whole road: it rises ever more steeply to a lip and falls away behind it.
// A car that is fast enough leaves the ground there.
type Jump struct {
	Lip    float64 // distance along the circuit of the highest point, metres
	Length float64 // of the way up, metres
	Height float64 // at the lip, metres
}

const (
	jumpBack    = 3.0 // metres from the lip back down to the road
	maxClimb    = 8.0 // m/s, the most a ramp throws a car upwards (the back of one taken the wrong way is steep)
	clearOf     = 1.2 // metres of height at which one car passes over another
	minAirTime  = 0.4 // seconds in the air that count as a jump
	airYawDecay = 3.0 // per second: a car in the air stops turning, so that it lands the way it flies
)

// ground is the height of the road and its slope in the direction of travel. The ramps end at the white
// lines, so a car on the kerb or the grass drives round them.
func (t *Track) ground(s, lateral float64) (height, slope float64) {
	if math.Abs(lateral) > t.HalfWidth {
		return 0, 0
	}
	for _, j := range t.Jumps {
		x := math.Mod(s-(j.Lip-j.Length), t.Length)
		if x < 0 {
			x += t.Length
		}
		switch {
		case x <= j.Length:
			f := x / j.Length
			return j.Height * f * f, 2 * j.Height * f / j.Length
		case x < j.Length+jumpBack:
			return j.Height * (1 - (x-j.Length)/jumpBack), -j.Height / jumpBack
		}
	}
	return 0, 0
}

// rise moves the car up and down: it follows the road until the road falls away faster than the car
// does, and then flies. It returns the seconds spent in the air when a flight ends, otherwise 0.
func (c *Car) rise(dt float64, t *Track, pr Proj) (airTime float64) {
	ground, slope := t.ground(pr.S, pr.Lateral)
	along := c.worldVelocity().Dot(pr.Tan)
	z := c.Z + c.Vz*dt - gravity*dt*dt/2
	if z > ground {
		c.Z, c.Vz = z, c.Vz-gravity*dt
		c.Airborne = true
		c.air += dt
	} else {
		airTime, c.air = c.air, 0
		c.Airborne = false
		// The road pushes, it does not pull: just past the lip the car keeps the climb it has.
		c.Z, c.Vz = ground, math.Max(c.Vz-gravity*dt, math.Min(slope*along, maxClimb))
	}
	c.Clear = c.Z - ground
	want, rate := math.Atan(slope)*math.Cos(wrapAngle(c.Heading-math.Atan2(pr.Tan.Y, pr.Tan.X))), 14.0
	if c.Airborne {
		want, rate = 0.8*math.Atan2(c.Vz, math.Max(c.Speed(), 5)), 3.0
	}
	c.Pitch += (want - c.Pitch) * math.Min(1, rate*dt)
	return airTime
}

// glide is one step of a car in the air: the tyres touch nothing, so there is only the wind.
func (c *Car) glide(dt, drag float64) {
	c.Yaw *= math.Max(0, 1-airYawDecay*dt)
	slow := drag * c.Speed() / c.P.Mass
	ax, ay := -slow*c.Vx, -slow*c.Vy
	turn := c.Yaw * dt // the velocity keeps its direction over the ground while the body turns under it
	vx, vy := c.Vx+ax*dt, c.Vy+ay*dt
	c.Vx, c.Vy = vx*math.Cos(turn)+vy*math.Sin(turn), vy*math.Cos(turn)-vx*math.Sin(turn)
	c.AccX, c.AccY, c.SlipF, c.SlipR, c.WheelSpin, c.Lock = ax, ay, 0, 0, 0, 0
	c.prevAx = 0
	c.Pos = c.Pos.Add(c.worldVelocity().Scale(dt))
	c.Heading = wrapAngle(c.Heading + turn)
	c.updateGearbox()
}
