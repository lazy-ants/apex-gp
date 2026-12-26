package sim

import "math"

// Params describes one car. The numbers are those of a modern mid-engined
// sports coupe on road-legal sport tyres, rounded: about 1500 kg, 350 kW, a
// six-speed gearbox and a little downforce from a small rear wing.
type Params struct {
	Name        string
	TopSpeed    float64   // m/s, where the gearbox runs out of ratios
	ShiftSpeeds []float64 // speed in m/s at which each gear changes up
	RPMLow      float64   // revs just after an upshift
	RPMHigh     float64   // the limiter
	WearRate    float64   // how fast the tyres wear
	YawDamp     float64   // N m s, stands in for what a bicycle model leaves out
	BrakeDecel  float64   // m/s^2 a driver can plan braking zones with
	PlanGrip    float64   // the share of Mu a driver can count on in a corner (0 means all of it)
	HasDRS      bool      // an adjustable rear wing
	Mass        float64   // kg, driver included
	Iz          float64   // yaw inertia, kg m^2
	A, B        float64   // centre of gravity to the front and rear axle, m
	CgHeight    float64   // m, sets how much weight shifts under braking
	Cf, Cr      float64   // cornering stiffness of the front and rear axle, N/rad
	Mu          float64   // tyre grip on dry tarmac
	Power       float64   // W
	Drag        float64   // 0.5 * rho * Cd * A
	Down        float64   // 0.5 * rho * Cl * A
	FrontShare  float64   // part of the downforce that loads the front axle
	BrakeBias   float64   // part of the braking done by the front axle
	DragDRS     float64   // drag with the rear wing flap open, as a fraction
	DownDRS     float64   // downforce with the flap open, as a fraction
	RollRes     float64   // N per m/s
}

// DefaultParams is the car everybody drives.
func DefaultParams() Params {
	return Params{
		Name: "Sports coupe", TopSpeed: 88, ShiftSpeeds: []float64{19, 32, 46, 60, 75},
		RPMLow: 3600, RPMHigh: 7600, WearRate: 2.5e-8, YawDamp: 7000, BrakeDecel: 6.5, PlanGrip: 0.7,
		Mass: 1500, Iz: 2800, A: 1.3, B: 1.4, CgHeight: 0.5,
		Cf: 110000, Cr: 135000, Mu: 1.3, Power: 400e3,
		Drag: 0.5, Down: 0.18, FrontShare: 0.4, BrakeBias: 0.62,
		DragDRS: 1, DownDRS: 1, RollRes: 12,
	}
}

// OpenWheelParams is a modern open-wheel racing car: about 800 kg, 750 kW and
// downforce that makes it faster in a corner than any road car. It is not in
// the menu; the tests use it to check that the model also holds at that extreme.
func OpenWheelParams() Params {
	return Params{
		Name: "Open-wheel", TopSpeed: 97, ShiftSpeeds: []float64{24, 40, 53, 64, 73, 80, 86},
		RPMLow: 6000, RPMHigh: 12500, WearRate: 5e-8, YawDamp: 3000, BrakeDecel: 34, HasDRS: true,
		Mass: 800, Iz: 1100, A: 2.0, B: 1.6, CgHeight: 0.3,
		Cf: 140000, Cr: 240000, Mu: 2.0, Power: 750e3,
		Drag: 0.72, Down: 2.3, FrontShare: 0.38, BrakeBias: 0.58,
		DragDRS: 0.72, DownDRS: 0.62, RollRes: 25,
	}
}

// Surface is what the car is driving on.
type Surface int

const (
	OnTrack Surface = iota
	OnKerb
	OnGrass
)

const gravity = 9.81

// Controls are the driver's inputs.
type Controls struct {
	Steer    float64 // -1 (right) to +1 (left)
	Throttle float64 // 0..1
	Brake    float64 // 0..1
	DRS      bool    // open the rear wing flap
}

// Car is the state of one car. Velocities are in the car's own frame: Vx
// forward and Vy to the left.
type Car struct {
	P       Params
	Pos     Vec
	Heading float64
	Vx, Vy  float64
	Yaw     float64 // yaw rate, rad/s

	Steer     float64 // smoothed steering input, -1..1
	Throttle  float64 // smoothed pedals
	Brake     float64
	Delta     float64 // steering angle of the front wheels, rad
	DRSOpen   bool
	Gear      int
	RPM       float64
	Wear      float64 // 0 (new) to 1 (finished); grip falls as it grows
	Surf      Surface
	Lateral   float64 // metres from the centre line
	Hit       float64 // speed of the last barrier hit, m/s; reset by the caller
	SlipF     float64 // slip angles of the axles, rad
	SlipR     float64
	AccX      float64 // m/s^2 in the car's frame
	AccY      float64
	WheelSpin float64 // 0..1, how much the driven wheels break away
	Lock      float64 // 0..1, how much the brakes lock the front wheels
	Tyre      float64 // grip multiplier from wear, for display
	Assist    bool    // traction control: cuts the power when the rear starts to slide

	prevAx float64
}

// NewCar puts a car at rest.
func NewCar(p Params, pos Vec, heading float64) *Car {
	return &Car{P: p, Pos: pos, Heading: heading, Gear: 1, Assist: true}
}

// Speed is the speed over the ground in m/s.
func (c *Car) Speed() float64 { return math.Hypot(c.Vx, c.Vy) }

func (c *Car) updateGearbox() {
	sp := c.P.ShiftSpeeds
	top := len(sp) + 1
	v := c.Vx
	for c.Gear < top && v > sp[c.Gear-1] {
		c.Gear++
	}
	for c.Gear > 1 && v < sp[c.Gear-2]*0.86 {
		c.Gear--
	}
	hi := c.P.TopSpeed
	if c.Gear < top {
		hi = sp[c.Gear-1]
	}
	lo := 0.0
	if c.Gear > 1 {
		lo = sp[c.Gear-2] * 0.8
	}
	c.RPM = c.P.RPMLow + (c.P.RPMHigh-c.P.RPMLow)*clamp((v-lo)/(hi-lo), 0, 1)
	if v < 3 {
		c.RPM = c.P.RPMLow*0.65 + c.P.RPMLow*0.35*c.Throttle
	}
}

// steerLimit is the largest front wheel angle at a speed. At a crawl it is the
// lock of the wheels. Faster, it is the angle that takes the car round the
// tightest bend its grip allows plus the angle the tyres need to slide a
// little, so full steering is never more than the car can use.
func (p Params) steerLimit(v float64) float64 {
	a := p.Mu * (gravity + p.Down*v*v/p.Mass)
	return math.Min(0.45, (p.A+p.B)*a/(v*v+16)+0.07)
}

// Step advances the car by dt seconds on the given surface. A small fixed
// internal step keeps the tyre model stable.
func (c *Car) Step(dt float64, in Controls, surf Surface) {
	const h = 1.0 / 240
	n := int(math.Ceil(dt / h))
	sub := dt / float64(n)
	for i := 0; i < n; i++ {
		c.sub(sub, in, surf)
	}
}

func (c *Car) sub(dt float64, in Controls, surf Surface) {
	p := c.P
	c.Surf = surf
	// Pedals and the wheel move at a human speed.
	c.Steer = moveToward(c.Steer, clamp(in.Steer, -1, 1), steerRate(c.Steer, in.Steer)*dt)
	c.Throttle = moveToward(c.Throttle, clamp(in.Throttle, 0, 1), 5*dt)
	c.Brake = moveToward(c.Brake, clamp(in.Brake, 0, 1), 6*dt)
	v := math.Max(c.Vx, 0)
	c.Delta = c.Steer * p.steerLimit(v)
	c.DRSOpen = p.HasDRS && in.DRS && math.Abs(c.Steer) < 0.15 && c.Brake < 0.05 && c.Throttle > 0.9 && c.Vx > 40

	grip := p.Mu * (1 - 0.25*c.Wear)
	c.Tyre = 1 - 0.25*c.Wear
	drag, down := p.Drag, p.Down
	if c.DRSOpen {
		drag *= p.DragDRS
		down *= p.DownDRS
	}
	extraDrag := 0.0
	switch surf {
	case OnKerb:
		grip *= 0.96
	case OnGrass:
		grip *= 0.5
		extraDrag = 4000
	}
	speed2 := c.Vx*c.Vx + c.Vy*c.Vy
	fDown := down * speed2

	// Axle loads: static weight, downforce and the weight moved by braking.
	L := p.A + p.B
	shift := clamp(p.Mass*c.prevAx*p.CgHeight/L, -0.25*p.Mass*gravity, 0.25*p.Mass*gravity)
	nF := p.Mass*gravity*p.B/L + fDown*p.FrontShare - shift
	nR := p.Mass*gravity*p.A/L + fDown*(1-p.FrontShare) + shift
	nF, nR = math.Max(nF, 500), math.Max(nR, 500)

	// Longitudinal forces. The engine pushes the rear axle; the brakes act on both.
	vsafe := math.Max(math.Abs(c.Vx), 4)
	drive := c.Throttle * p.Power / vsafe
	if c.Vx < -1 {
		drive = 0
	}
	if c.Vx > p.TopSpeed { // rev limiter and top gear
		drive = 0
	}
	if c.Assist { // traction control keeps some grip for cornering
		ar := math.Abs(c.SlipR)
		drive = math.Min(drive, 0.97*grip*nR*clamp(1-(ar-0.03)/0.08, 0.15, 1))
	}
	brakeTotal := c.Brake * 0.8 * grip * (nF + nR)
	// The brakes oppose the motion, whichever way the car is rolling, and stop
	// it dead instead of pushing it the other way.
	dir := 1.0
	if c.Vx < 0 {
		dir = -1
	}
	if math.Abs(c.Vx) < 0.3 {
		brakeTotal = math.Min(brakeTotal, math.Abs(c.Vx)*p.Mass/dt)
	}
	fxFront := -brakeTotal * p.BrakeBias * dir
	fxRear := drive - brakeTotal*(1-p.BrakeBias)*dir
	capF, capR := grip*nF, grip*nR
	c.Lock = clamp(math.Abs(fxFront)/capF-0.92, 0, 0.3) / 0.3
	fxFront = clamp(fxFront, -capF, capF)
	c.WheelSpin = clamp(fxRear/capR-0.9, 0, 0.3) / 0.3
	fxRear = clamp(fxRear, -capR, capR)

	// Lateral forces from slip angles, limited by what is left of the grip
	// circle after the pedals have taken their share.
	vlat := math.Max(math.Abs(c.Vx), 2)
	af := math.Atan2(c.Vy+p.A*c.Yaw, vlat) - c.Delta
	ar := math.Atan2(c.Vy-p.B*c.Yaw, vlat)
	if c.Vx < 0 {
		af, ar = 0, 0
	}
	c.SlipF, c.SlipR = af, ar
	limF := math.Sqrt(math.Max(capF*capF-fxFront*fxFront, 0.03*capF*capF))
	limR := math.Sqrt(math.Max(capR*capR-fxRear*fxRear, 0.03*capR*capR))
	// Stiffness grows with the load on the tyre, so downforce also sharpens the steering.
	cf := p.Cf * nF / (p.Mass * gravity * p.B / L)
	cr := p.Cr * nR / (p.Mass * gravity * p.A / L)
	fyF := -limF * math.Tanh(cf*af/limF)
	fyR := -limR * math.Tanh(cr*ar/limR)

	// At walking pace the slip angle is meaningless, so blend to a plain
	// rolling model that cannot start spinning on the spot.
	blend := clamp((c.Vx-1.5)/3, 0, 1)

	cd, sd := math.Cos(c.Delta), math.Sin(c.Delta)
	fx := fxRear + fxFront*cd - fyF*sd
	fy := fyR + fyF*cd + fxFront*sd
	mz := p.A*(fyF*cd+fxFront*sd) - p.B*fyR

	resist := drag*speed2 + p.RollRes*math.Abs(c.Vx) + extraDrag*math.Min(c.Speed()/30, 1)
	if c.Vx > 0 {
		fx -= resist
	} else if c.Vx < 0 {
		fx += resist
	}
	// A little yaw damping stands in for the many effects a bicycle model leaves out.
	mz -= p.YawDamp * c.Yaw

	ax := fx/p.Mass + c.Yaw*c.Vy
	ay := fy/p.Mass - c.Yaw*c.Vx
	wasMoving := c.Vx
	c.Vx += ax * dt
	if c.Brake > 0 && drive == 0 && wasMoving*c.Vx < 0 { // braked to a halt
		c.Vx = 0
	}
	c.Vy += ay * dt * blend
	c.Yaw += mz / p.Iz * dt * blend
	if blend < 1 { // low speed: follow the wheels
		c.Yaw = c.Yaw*blend + (c.Vx*math.Tan(c.Delta)/L)*(1-blend)
		c.Vy *= blend
	}
	c.AccX = ax - c.Yaw*c.Vy
	c.AccY = ay + c.Yaw*c.Vx
	c.prevAx += (c.AccX - c.prevAx) * math.Min(dt*8, 1)

	c.Heading = wrapAngle(c.Heading + c.Yaw*dt)
	fwd := fromAngle(c.Heading)
	c.Pos = c.Pos.Add(fwd.Scale(c.Vx * dt)).Add(fwd.Left().Scale(c.Vy * dt))

	// Tyres wear with the energy lost to sliding.
	c.Wear = math.Min(1, c.Wear+p.WearRate*(math.Abs(af*fyF)+math.Abs(ar*fyR))*math.Abs(c.Vx)*dt+p.WearRate*0.04*(c.Lock+c.WheelSpin)*c.Speed()*dt*1000)
	c.updateGearbox()
}

func steerRate(cur, target float64) float64 {
	if math.Abs(target) < math.Abs(cur) || cur*target < 0 {
		return 7 // returning to centre is quicker
	}
	return 3.5
}

func moveToward(cur, target, maxStep float64) float64 {
	if math.Abs(target-cur) <= maxStep {
		return target
	}
	if target > cur {
		return cur + maxStep
	}
	return cur - maxStep
}

// hitWall pushes the car back inside the barrier and takes speed off it. It
// returns the speed it hit with, or zero when there was no contact.
func (c *Car) hitWall(pr Proj, wall float64) float64 {
	over := math.Abs(pr.Lateral) - wall
	if over <= 0 {
		return 0
	}
	side := 1.0
	if pr.Lateral < 0 {
		side = -1
	}
	normal := pr.Tan.Left().Scale(side) // points into the barrier
	c.Pos = c.Pos.Sub(normal.Scale(over + 0.05))
	fwd := fromAngle(c.Heading)
	v := fwd.Scale(c.Vx).Add(fwd.Left().Scale(c.Vy))
	vn := v.Dot(normal)
	if vn <= 0 {
		return 0
	}
	v = v.Sub(normal.Scale(1.2 * vn)).Scale(0.9)
	c.Vx, c.Vy = v.Dot(fwd), v.Dot(fwd.Left())
	c.Yaw *= 0.5
	c.Hit = vn
	return vn
}
