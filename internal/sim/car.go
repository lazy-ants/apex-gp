package sim

import "math"

// Params describes one car. The numbers are those of a modern mid-engined
// sports coupe on road-legal sport tyres, rounded: about 1500 kg, 350 kW, a
// six-speed gearbox and a little downforce from a small rear wing.
type Params struct {
	Name         string
	TopSpeed     float64   // m/s, where the gearbox runs out of ratios
	ShiftSpeeds  []float64 // speed in m/s at which each gear changes up
	RPMLow       float64   // revs just after an upshift
	RPMHigh      float64   // the limiter
	WearRate     float64   // how fast the tyres wear
	YawDamp      float64   // N m s, stands in for what a bicycle model leaves out
	BrakeDecel   float64   // m/s^2 a driver can plan braking zones with
	PlanGrip     float64   // the share of Mu a driver can count on in a corner (0 means all of it)
	LooseGrip    float64   // 0..1: the share of a loose road's grip loss that this car's tyres and suspension avoid
	AWD          float64   // share of the drive sent to the front axle: 0 is rear-wheel drive
	Electric     bool      // one speed, no gearbox: the page shows a drive mode and plays a motor, not an engine
	ReverseSpeed float64   // m/s, top speed in reverse
	ReverseAccel float64   // m/s^2 pulling the car backwards
	HasDRS       bool      // an adjustable rear wing
	Mass         float64   // kg, driver included
	Iz           float64   // yaw inertia, kg m^2
	A, B         float64   // centre of gravity to the front and rear axle, m
	CgHeight     float64   // m, sets how much weight shifts under braking
	Cf, Cr       float64   // cornering stiffness of the front and rear axle, N/rad
	Mu           float64   // tyre grip on dry tarmac
	Power        float64   // W
	Drag         float64   // 0.5 * rho * Cd * A
	Down         float64   // 0.5 * rho * Cl * A
	FrontShare   float64   // part of the downforce that loads the front axle
	BrakeBias    float64   // part of the braking done by the front axle
	DragDRS      float64   // drag with the rear wing flap open, as a fraction
	DownDRS      float64   // downforce with the flap open, as a fraction
	RollRes      float64   // N per m/s
}

// DefaultParams is the car everybody drives.
func DefaultParams() Params {
	return Params{
		Name: "Sports coupe", TopSpeed: 88, ShiftSpeeds: []float64{19, 32, 46, 60, 75},
		RPMLow: 3600, RPMHigh: 7600, WearRate: 2.5e-8, YawDamp: 7000, BrakeDecel: 6.5, PlanGrip: 0.7,
		Mass: 1500, Iz: 2800, A: 1.3, B: 1.4, CgHeight: 0.5,
		Cf: 110000, Cr: 135000, Mu: 1.3, Power: 400e3,
		Drag: 0.5, Down: 0.18, FrontShare: 0.4, BrakeBias: 0.62,
		DragDRS: 1, DownDRS: 1, RollRes: 12, ReverseSpeed: 12, ReverseAccel: 3.2,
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
		DragDRS: 0.72, DownDRS: 0.62, RollRes: 25, ReverseSpeed: 12, ReverseAccel: 3.2,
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

// driftHold is the body slip angle (rad) the stability assist leaves to the driver: about 15 degrees.
const driftHold = 0.26

// turnDriveShare is the most of an axle's grip the engine may use at full lock with the stability help on.
// It leaves the axle about 94% of its grip for turning.
const turnDriveShare = 0.35

// Controls are the driver's inputs.
type Controls struct {
	Steer     float64 // -1 (right) to +1 (left)
	Throttle  float64 // 0..1
	Brake     float64 // 0..1
	DRS       bool    // open the rear wing flap
	Handbrake bool    // locks the rear wheels: the way to start a drift
	Reverse   bool    // select reverse: used once the car is (nearly) at a standstill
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
	Hand      float64 // 0..1, how far the handbrake is pulled
	Reversing bool    // reverse gear is engaged and driving the car backwards
	Gear      int
	RPM       float64
	Wear      float64 // 0 (new) to 1 (finished); grip falls as it grows
	RoadGrip  float64 // the road's share of tarmac grip (0 means 1); set from the circuit
	Wet       float64 // 0 (dry) to 1 (soaked): a wet road costs a third of the grip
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
	Stability bool    // helps a human driver: eases the brakes in a turn and steers into a big slide

	Z        float64 // metres above the road's own level
	Vz       float64 // m/s, upwards
	Clear    float64 // metres between the wheels and the ground below
	Pitch    float64 // rad, nose up
	Airborne bool

	air    float64 // seconds since the wheels left the ground
	prevAx float64
}

// NewCar puts a car at rest.
// WetGripLoss is the share of grip a soaked road takes away.
const WetGripLoss = 0.3

func NewCar(p Params, pos Vec, heading float64) *Car {
	return &Car{P: p, Pos: pos, Heading: heading, Gear: 1, Assist: true, Stability: true}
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
	if c.Stability && c.Vx > 8 {
		// Stability: when the tail steps well out, the wheels turn into the slide by themselves,
		// a little less the harder the driver steers. A small angle is left alone so the car can drift.
		beta := math.Atan2(c.Vy, c.Vx)
		if over := math.Abs(beta) - driftHold; over > 0 {
			c.Delta += math.Copysign(math.Min(0.9*over, 0.3), beta) * (1 - 0.6*math.Abs(c.Steer))
		}
	}
	// Reverse engages only from a standstill, and drops out as soon as the driver asks for
	// forward again. Rolling backwards with the throttle down means braking.
	c.Reversing = in.Reverse && c.Vx < 0.5
	brk := c.Brake
	if c.Reversing {
		brk = 0
	} else if c.Vx < -0.5 {
		// Nobody is driving it backwards any more: the throttle brakes it hard, coasting brakes it gently.
		brk = math.Max(brk, math.Max(in.Throttle, 0.35))
	}
	c.DRSOpen = p.HasDRS && in.DRS && math.Abs(c.Steer) < 0.15 && c.Brake < 0.05 && c.Throttle > 0.9 && c.Vx > 40

	grip := p.Mu * (1 - 0.25*c.Wear) * (1 - WetGripLoss*c.Wet)
	c.Tyre = 1 - 0.25*c.Wear
	drag, down := p.Drag, p.Down
	if c.DRSOpen {
		drag *= p.DragDRS
		down *= p.DownDRS
	}
	if c.Airborne {
		c.glide(dt, drag)
		return
	}
	extraDrag := 0.0
	if surf != OnGrass && c.RoadGrip > 0 {
		grip *= 1 - (1-c.RoadGrip)*(1-c.P.LooseGrip)
	}
	switch surf {
	case OnKerb:
		grip *= 0.96
	case OnGrass:
		grip *= 0.75
		extraDrag = 1200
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
	drive *= 1 - clamp(brk*2, 0, 1) // the brake pedal wins over the throttle, as a driver's foot would
	driveF := drive * p.AWD         // all-wheel drive sends its share to the front axle
	drive -= driveF
	if c.Assist { // traction control keeps some grip for cornering, but lets the tail step out
		ar := math.Abs(c.SlipR)
		cut := clamp(1-(ar-0.03)/0.08, 0.15, 1)
		if c.Stability { // a human may power the tail out: later and softer cut
			cut = clamp(1-(ar-0.10)/0.20, 0.45, 1)
		}
		cut = 1 - (1-cut)*clamp((c.Vx-2)/4, 0, 1) // slip angles mean nothing at walking pace
		drive = math.Min(drive, 0.97*grip*nR*cut)
	}
	if c.Assist {
		driveF = math.Min(driveF, 0.97*grip*nF)
	}
	if c.Stability {
		// The tyres share their grip between pulling and turning. A keyboard throttle is all or nothing,
		// so with the wheel turned the power is held back to what leaves both axles most of their grip to turn with.
		share := 0.97 - (0.97-turnDriveShare)*math.Min(math.Abs(c.Steer), 1)*clamp((c.Vx-5)/10, 0, 1)
		drive = math.Min(drive, share*grip*nR)
		driveF = math.Min(driveF, share*grip*nF)
	}
	if c.Reversing {
		drive, driveF = 0, 0
		if c.Vx > -p.ReverseSpeed {
			drive = -p.ReverseAccel * p.Mass
		}
	}
	brakeTotal := brk * 0.8 * grip * (nF + nR)
	if c.Stability {
		// Brake and steering share the front grip. Easing the brakes while the wheel is
		// turned leaves the tyres something to turn with, so the car still goes round.
		brakeTotal *= 1 - 0.5*math.Min(math.Abs(c.Steer), 1)*clamp(c.Vx/15, 0, 1)
	}
	// The brakes oppose the motion, whichever way the car is rolling, and stop
	// it dead instead of pushing it the other way.
	dir := 1.0
	if c.Vx < 0 {
		dir = -1
	}
	// The last two m/s ease off like a real car's brakes settling as it stops, instead of
	// a full-strength deceleration that ends in a wall. The clamp below still guarantees
	// the car stops and never rolls the other way.
	brakeTotal *= 0.18 + 0.82*clamp(math.Abs(c.Vx)/2.2, 0, 1)
	if math.Abs(c.Vx) < 0.3 {
		brakeTotal = math.Min(brakeTotal, math.Abs(c.Vx)*p.Mass/dt)
	}
	fxFront := driveF - brakeTotal*p.BrakeBias*dir
	fxRear := drive - brakeTotal*(1-p.BrakeBias)*dir
	hb := 0.0
	if in.Handbrake && c.Vx > 3 {
		hb = 1
	}
	c.Hand = moveToward(c.Hand, hb, 10*dt)
	capF, capR := grip*nF, grip*nR*(1-0.78*c.Hand) // a pulled handbrake takes most of the rear grip
	fxRear -= 0.12 * capR * c.Hand * dir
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
	// The same goes for the force the tyres make sideways: a steered front tyre at a crawl
	// would otherwise drag the car to a halt against its own throttle.
	fyF *= blend
	fyR *= blend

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
	// For a human it works against the difference from the turn the wheel asks for: damping the turn itself
	// would push the nose wide in every bend.
	wanted := 0.0
	if c.Stability && c.Vx > 0 {
		most := 0.95 * grip * (nF + nR) / p.Mass / math.Max(c.Vx, 4) // no more than the tyres can hold
		wanted = clamp(c.Vx*math.Tan(c.Delta)/L, -most, most)
		wanted *= 1 - clamp((math.Abs(ar)-0.05)/0.07, 0, 1) // the tail is sliding: all the damping against a spin
	}
	mz -= p.YawDamp * (c.Yaw - wanted)

	ax := fx/p.Mass + c.Yaw*c.Vy
	ay := fy/p.Mass - c.Yaw*c.Vx
	wasMoving := c.Vx
	c.Vx += ax * dt
	if brk > 0 && drive == 0 && driveF == 0 && wasMoving*c.Vx < 0 { // braked to a halt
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

// The size of the body that is kept clear of the barrier.
const (
	carHalfLength = 2.3
	carHalfWidth  = 0.95
)

// hitWall pushes the car back inside the barrier and takes speed off it. It
// returns the speed it hit with, or zero when there was no contact.
func (c *Car) hitWall(pr Proj, wall float64) float64 {
	fwd := fromAngle(c.Heading)
	// The body, not just its centre, stops at the wall: the corners of a car that is turned
	// towards the barrier reach out further than half its width.
	across := math.Abs(fwd.Dot(pr.Tan.Left()))
	along := math.Abs(fwd.Dot(pr.Tan))
	reach := carHalfLength*across + carHalfWidth*along
	over := math.Abs(pr.Lateral) + reach - wall
	if over <= 0 {
		return 0
	}
	side := 1.0
	if pr.Lateral < 0 {
		side = -1
	}
	normal := pr.Tan.Left().Scale(side) // points into the barrier
	c.Pos = c.Pos.Sub(normal.Scale(over + 0.05))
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
