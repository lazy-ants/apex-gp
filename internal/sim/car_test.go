package sim

import (
	"math"
	"reflect"
	"testing"
)

// The long-standing physics tests run the open-wheel car, the extreme the model
// has to hold at; the sports coupe that the game uses has its own tests in gt_test.go.
func newTestCar() *Car { return NewCar(OpenWheelParams(), Vec{}, 0) }

func run(c *Car, secs float64, in Controls, surf Surface) {
	for t := 0.0; t < secs; t += 1.0 / 60 {
		c.Step(1.0/60, in, surf)
	}
}

func TestStandingStartIsFastButNotAbsurd(t *testing.T) {
	c := newTestCar()
	var t100 float64
	for tm := 0.0; tm < 8; tm += 1.0 / 60 {
		c.Step(1.0/60, Controls{Throttle: 1}, OnTrack)
		if t100 == 0 && c.Vx*3.6 >= 100 {
			t100 = tm
		}
	}
	if t100 < 1.7 || t100 > 3.2 {
		t.Fatalf("0 to 100 km/h took %.2f s, want a quick but believable 1.7 to 3.2 s", t100)
	}
}

func TestTopSpeedIsAboutThreeHundredAndFiftyKmh(t *testing.T) {
	c := newTestCar()
	run(c, 60, Controls{Throttle: 1}, OnTrack)
	kmh := c.Vx * 3.6
	if kmh < 320 || kmh > 365 {
		t.Fatalf("top speed %.0f km/h", kmh)
	}
	if math.Abs(c.Vy) > 0.01 || math.Abs(c.Heading) > 1e-3 {
		t.Fatalf("a car on a straight with the wheel centred must stay straight: vy=%.3f heading=%.4f", c.Vy, c.Heading)
	}
}

func TestOpeningTheRearWingGivesMoreTopSpeed(t *testing.T) {
	a, b := newTestCar(), newTestCar()
	run(a, 60, Controls{Throttle: 1}, OnTrack)
	run(b, 60, Controls{Throttle: 1, DRS: true}, OnTrack)
	if !b.DRSOpen || a.DRSOpen {
		t.Fatalf("the flap should be open only when asked for")
	}
	if b.Vx <= a.Vx+4 {
		t.Fatalf("DRS gave %.1f m/s against %.1f m/s", b.Vx, a.Vx)
	}
}

func TestTheFlapStaysShutInACornerAndUnderBraking(t *testing.T) {
	c := newTestCar()
	run(c, 20, Controls{Throttle: 1}, OnTrack)
	run(c, 0.5, Controls{Throttle: 1, DRS: true, Steer: 1}, OnTrack)
	if c.DRSOpen {
		t.Fatalf("with the wheel turned the flap must close")
	}
	run(c, 0.3, Controls{Brake: 1, DRS: true}, OnTrack)
	if c.DRSOpen {
		t.Fatalf("under braking the flap must close")
	}
}

func TestBrakingFromTopSpeedTakesAboutTheRightDistance(t *testing.T) {
	c := newTestCar()
	c.Vx = 90
	dist := 0.0
	for tm := 0.0; tm < 10 && c.Vx > 1; tm += 1.0 / 240 {
		x0 := c.Pos.X
		c.Step(1.0/240, Controls{Brake: 1}, OnTrack)
		dist += c.Pos.X - x0
	}
	if dist < 110 || dist > 260 {
		t.Fatalf("stopping from 324 km/h took %.0f m", dist)
	}
	if c.Vx < -0.5 {
		t.Fatalf("the brakes must not push the car backwards, vx=%.2f", c.Vx)
	}
}

func TestDownforceMakesAFastCornerPossible(t *testing.T) {
	steady := func(speed float64) float64 {
		c := newTestCar()
		c.Vx = speed
		in := Controls{Steer: 1, Throttle: 1}
		var sum float64
		var count int
		for tm := 0.0; tm < 6; tm += 1.0 / 120 {
			c.Step(1.0/120, in, OnTrack)
			if tm > 4 {
				sum += math.Abs(c.AccY)
				count++
			}
		}
		return sum / float64(count) / gravity
	}
	slow, fast := steady(30), steady(80)
	if slow < 1.5 || slow > 4.5 {
		t.Fatalf("at 30 m/s the car pulls %.1f g sideways", slow)
	}
	if fast < 2.5 || fast > 7 || fast < slow*0.85 {
		t.Fatalf("at 80 m/s the car pulls %.1f g sideways, downforce should lift it well above the slow corner", fast)
	}
}

func TestSteeringAtSpeedIsGentlerThanAtAWalk(t *testing.T) {
	p := OpenWheelParams()
	if p.steerLimit(5) < 0.3 || p.steerLimit(90) > 0.14 || p.steerLimit(90) < 0.05 {
		t.Fatalf("steering limits look wrong: %.3f at 5 m/s, %.3f at 90 m/s", p.steerLimit(5), p.steerLimit(90))
	}
	if p.steerLimit(30) <= p.steerLimit(60) {
		t.Fatalf("the limit must fall as the car gets faster")
	}
}

func TestSlowTurnFollowsTheWheelsWithoutSpinning(t *testing.T) {
	c := newTestCar()
	c.Vx = 5
	run(c, 3, Controls{Steer: 1, Throttle: 0.2}, OnTrack)
	if math.Abs(c.Vy) > 1.5 {
		t.Fatalf("a slow turn should not slide sideways, vy=%.2f", c.Vy)
	}
	if c.Yaw < 0.1 {
		t.Fatalf("turning left should raise the heading, yaw=%.3f", c.Yaw)
	}
}

func TestTurningLeftRaisesTheHeadingAndRightLowersIt(t *testing.T) {
	l, r := newTestCar(), newTestCar()
	l.Vx, r.Vx = 40, 40
	run(l, 1, Controls{Steer: 0.4, Throttle: 0.5}, OnTrack)
	run(r, 1, Controls{Steer: -0.4, Throttle: 0.5}, OnTrack)
	if l.Heading <= 0.02 || r.Heading >= -0.02 {
		t.Fatalf("left %.3f right %.3f", l.Heading, r.Heading)
	}
	if l.Pos.Y <= 0 || r.Pos.Y >= 0 {
		t.Fatalf("the car must end up on the side it turned to")
	}
}

func TestGrassIsSlowAndSlippery(t *testing.T) {
	a, b := newTestCar(), newTestCar()
	a.Vx, b.Vx = 70, 70
	run(a, 3, Controls{}, OnTrack)
	run(b, 3, Controls{}, OnGrass)
	if b.Vx > a.Vx-10 {
		t.Fatalf("grass should scrub off speed: track %.1f grass %.1f", a.Vx, b.Vx)
	}
}

func TestTyresWearFasterWhenSliding(t *testing.T) {
	smooth, wild := newTestCar(), newTestCar()
	smooth.Vx, wild.Vx = 60, 60
	for i := 0; i < 600; i++ {
		smooth.Step(1.0/60, Controls{Steer: 0.25, Throttle: 0.6}, OnTrack)
		wild.Step(1.0/60, Controls{Steer: 1, Throttle: 1}, OnTrack)
	}
	if wild.Wear <= smooth.Wear*2 {
		t.Fatalf("sliding wore the tyres %.4f against %.4f", wild.Wear, smooth.Wear)
	}
	if smooth.Wear <= 0 {
		t.Fatalf("even a clean corner wears the tyres")
	}
}

func TestWornTyresGripLess(t *testing.T) {
	grip := func(wear float64) float64 {
		c := newTestCar()
		c.Vx, c.Wear = 60, wear
		var lat float64
		for tm := 0.0; tm < 5; tm += 1.0 / 120 {
			c.Step(1.0/120, Controls{Steer: 1, Throttle: 0.5}, OnTrack)
			if tm > 3 {
				lat = math.Max(lat, math.Abs(c.AccY))
			}
		}
		return lat
	}
	if grip(0.9) >= grip(0) {
		t.Fatalf("worn tyres should corner slower")
	}
}

func TestGearsClimbWithSpeed(t *testing.T) {
	c := newTestCar()
	seen := map[int]bool{}
	for tm := 0.0; tm < 40; tm += 1.0 / 60 {
		c.Step(1.0/60, Controls{Throttle: 1}, OnTrack)
		seen[c.Gear] = true
		if c.RPM < 3000 || c.RPM > 13000 {
			t.Fatalf("rpm %.0f out of range in gear %d", c.RPM, c.Gear)
		}
	}
	if len(seen) < 8 || c.Gear != 8 {
		t.Fatalf("should reach eighth gear, saw %v", seen)
	}
}

func TestSimulationIsDeterministic(t *testing.T) {
	a, b := newTestCar(), newTestCar()
	for i := 0; i < 600; i++ {
		in := Controls{Throttle: float64(i%7) / 6, Steer: math.Sin(float64(i) / 40), Brake: float64(i%11) / 30}
		a.Step(1.0/60, in, OnTrack)
		b.Step(1.0/60, in, OnTrack)
	}
	if !reflect.DeepEqual(a, b) {
		t.Fatalf("two runs with the same inputs differ")
	}
}

func TestStepSizeBarelyChangesTheOutcome(t *testing.T) {
	a, b := newTestCar(), newTestCar()
	in := Controls{Throttle: 1, Steer: 0.1}
	for i := 0; i < 300; i++ {
		a.Step(1.0/30, in, OnTrack)
	}
	for i := 0; i < 600; i++ {
		b.Step(1.0/60, in, OnTrack)
	}
	if a.Pos.Sub(b.Pos).Len() > 3 {
		t.Fatalf("30 Hz and 60 Hz disagree by %.1f m", a.Pos.Sub(b.Pos).Len())
	}
}

func TestBarrierStopsTheCar(t *testing.T) {
	tr := NewCircuit()
	c := NewCar(OpenWheelParams(), tr.Pts[40], math.Atan2(tr.Tan[40].Y, tr.Tan[40].X)+0.6)
	c.Vx = 60
	hit := 0.0
	for i := 0; i < 600; i++ {
		c.Step(1.0/60, Controls{Throttle: 1}, OnGrass)
		pr := tr.Project(c.Pos, -1)
		if v := c.hitWall(pr, tr.WallDist()); v > hit {
			hit = v
		}
		if math.Abs(tr.Project(c.Pos, -1).Lateral) > tr.WallDist()+0.2 {
			t.Fatalf("the car went through the barrier")
		}
	}
	if hit < 5 {
		t.Fatalf("expected a real impact, got %.1f m/s", hit)
	}
}
