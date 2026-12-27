package sim

import (
	"math"
	"testing"
)

func racingRace(t *testing.T) *Race {
	t.Helper()
	r := NewRace(1, 1)
	r.Begin()
	for i := 0; i < 60*12 && r.Phase() != PhaseRacing; i++ {
		r.Step(1.0/60, Controls{})
	}
	if r.Phase() != PhaseRacing {
		t.Fatal("the lights never went out")
	}
	return r
}

func bodySlip(c *Car) float64 { return math.Abs(math.Atan2(c.Vy, math.Max(c.Vx, 0.1))) }

func TestReverseNeedsTheRequest(t *testing.T) {
	c := NewCar(DefaultParams(), Vec{}, 0)
	run(c, 2, Controls{Brake: 1}, OnTrack)
	if c.Vx != 0 {
		t.Fatalf("the brake alone must hold the car still, got %.2f m/s", c.Vx)
	}
	run(c, 3, Controls{Brake: 1, Reverse: true}, OnTrack)
	if c.Vx > -4 || !c.Reversing {
		t.Fatalf("reverse should drive the car backwards, got %.2f m/s reversing=%v", c.Vx, c.Reversing)
	}
	run(c, 10, Controls{Brake: 1, Reverse: true}, OnTrack)
	if c.Vx < -c.P.ReverseSpeed-0.5 {
		t.Fatalf("reverse is capped at %.0f m/s, got %.2f", c.P.ReverseSpeed, c.Vx)
	}
}

func TestReverseDoesNotEngageWhileMovingForward(t *testing.T) {
	c := NewCar(DefaultParams(), Vec{}, 0)
	c.Vx = 20
	run(c, 1, Controls{Brake: 1, Reverse: true}, OnTrack)
	if c.Reversing || c.Vx < 0 {
		t.Fatalf("braking from speed must stop the car, not reverse it: vx %.2f reversing %v", c.Vx, c.Reversing)
	}
}

func TestThrottleWhileRollingBackBrakes(t *testing.T) {
	c := NewCar(DefaultParams(), Vec{}, 0)
	c.Vx = -9
	run(c, 3, Controls{Throttle: 1}, OnTrack)
	if c.Vx < -0.5 {
		t.Fatalf("the throttle must stop a car that rolls backwards, still at %.2f", c.Vx)
	}
	slow := NewCar(DefaultParams(), Vec{}, 0)
	slow.Vx = -9
	run(slow, 1, Controls{Throttle: 1}, OnTrack)
	if slow.Vx > 3 {
		t.Fatalf("it must not launch forwards through the stop, got %.2f after one second", slow.Vx)
	}
}

func TestHoldingTheBrakeAtAStandstillReverses(t *testing.T) {
	r := racingRace(t)
	for i := 0; i < 60*1.5; i++ { // a short stop is not a request for reverse
		r.Step(1.0/60, Controls{Brake: 0.2})
	}
	if r.Car.Reversing {
		t.Fatal("a light brake at rest must not engage reverse")
	}
	for i := 0; i < 60*3; i++ { // the plain brake (the space bar) only brakes: it never backs the car up
		r.Step(1.0/60, Controls{Brake: 1})
	}
	if r.Car.Reversing || r.Car.Vx < -0.1 {
		t.Fatalf("the brake alone must not reverse, vx %.2f", r.Car.Vx)
	}
	for i := 0; i < 60*3; i++ {
		r.Step(1.0/60, Controls{Brake: 1, Reverse: true})
	}
	if r.Car.Vx > -3 || !r.View().Car.Reverse {
		t.Fatalf("holding the brake at rest should back the car up, vx %.2f", r.Car.Vx)
	}
	for i := 0; i < 60*3; i++ { // let go: it rolls to a stop and stays there
		r.Step(1.0/60, Controls{})
	}
	if r.Car.Vx < -0.5 || r.Car.Reversing {
		t.Fatalf("releasing the brake must end reverse, vx %.2f", r.Car.Vx)
	}
}

func TestReverseSteersTheRightWay(t *testing.T) {
	c := NewCar(DefaultParams(), Vec{}, 0)
	run(c, 2.5, Controls{Brake: 1, Reverse: true, Steer: 1}, OnTrack) // steer left, backing up
	if c.Heading >= 0 {
		t.Fatalf("backing up with the wheel to the left swings the nose to the right, heading %.3f", c.Heading)
	}
}

func TestBrakingInATurnStaysControllable(t *testing.T) {
	slide := func(stability bool) (float64, float64) {
		c := NewCar(DefaultParams(), Vec{}, 0)
		c.Vx, c.Stability = 40, stability
		worst := 0.0
		for i := 0; i < 360; i++ {
			c.Step(1.0/240, Controls{Brake: 1, Steer: 0.6}, OnTrack)
			worst = math.Max(worst, bodySlip(c))
		}
		return worst, c.Heading
	}
	without, _ := slide(false)
	with, heading := slide(true)
	if without < 1 {
		t.Fatalf("without the assist, hard braking and turning at 144 km/h should spin the car (slip %.2f)", without)
	}
	if with > 0.75 || with > without*0.6 {
		t.Fatalf("the assist must keep the car out of a spin: slip %.2f against %.2f", with, without)
	}
	if heading < 0.3 {
		t.Fatalf("and the car must still turn while braking, heading change %.2f", heading)
	}
}

func TestHandbrakeStartsADrift(t *testing.T) {
	c := NewCar(DefaultParams(), Vec{}, 0)
	c.Vx = 30
	peak := 0.0
	for i := 0; i < 240*3; i++ {
		c.Step(1.0/240, Controls{Throttle: 1, Steer: 0.8, Handbrake: i > 20 && i < 180}, OnTrack)
		peak = math.Max(peak, bodySlip(c))
	}
	if peak < 0.3 {
		t.Fatalf("a held handbrake in a turn should put the car well sideways, peak slip %.2f", peak)
	}
	if peak > 0.9 {
		t.Fatalf("but the stability assist should keep it from spinning, peak slip %.2f", peak)
	}
	d := NewCar(DefaultParams(), Vec{}, 0)
	d.Vx = 30
	for i := 0; i < 240*3; i++ {
		d.Step(1.0/240, Controls{Throttle: 1, Steer: 0.8}, OnTrack)
		if bodySlip(d) > 0.2 {
			t.Fatalf("the same turn without the handbrake is plain grip, slip %.2f", bodySlip(d))
		}
	}
}

func TestDriftScoresAndBanks(t *testing.T) {
	r := racingRace(t)
	r.Car.Vx, r.Car.Vy = 25, 7 // about 15 degrees sideways at 90 km/h
	for i := 0; i < 60*3; i++ {
		r.updateDrift(1.0 / 60)
	}
	v := r.View()
	if v.Drift < 100 || v.DriftMul <= 1 {
		t.Fatalf("a long slide should score and grow its multiplier, got %.0f x%.1f", v.Drift, v.DriftMul)
	}
	r.Car.Vy = 0
	for i := 0; i < 60; i++ {
		r.updateDrift(1.0 / 60)
	}
	v = r.View()
	if v.Drift != 0 || v.DriftSum < 100 {
		t.Fatalf("straightening up banks the slide: now %.0f, banked %.0f", v.Drift, v.DriftSum)
	}
	banked := false
	for _, e := range v.Events {
		banked = banked || e.Kind == "drift"
	}
	if !banked {
		t.Fatal("banking emits a drift event")
	}
}

func TestShortSlideAndSlowSlideDoNotScore(t *testing.T) {
	r := racingRace(t)
	r.Car.Vx, r.Car.Vy = 25, 7
	for i := 0; i < 30; i++ { // half a second
		r.updateDrift(1.0 / 60)
	}
	r.Car.Vy = 0
	for i := 0; i < 60; i++ {
		r.updateDrift(1.0 / 60)
	}
	if r.View().DriftSum != 0 {
		t.Fatal("a slide shorter than the minimum banks nothing")
	}
	r.Car.Vx, r.Car.Vy = 6, 3 // sideways but crawling
	for i := 0; i < 60*3; i++ {
		r.updateDrift(1.0 / 60)
	}
	if r.View().Drift != 0 {
		t.Fatal("sliding slowly is not drifting")
	}
}

func TestSteeredLaunchFromRestStillMoves(t *testing.T) {
	// Regression: with the wheels at full lock and the throttle down the car used to
	// creep along at 1.6 m/s, because the steered front tyre dragged against the engine
	// and the traction control cut the power for a slip angle that means nothing at a walk.
	c := NewCar(DefaultParams(), Vec{}, 0)
	run(c, 2, Controls{Throttle: 1, Steer: 1}, OnTrack)
	if c.Vx < 8 {
		t.Fatalf("full lock and full throttle from rest reached %.1f m/s in two seconds", c.Vx)
	}
	if c.Heading < 0.3 {
		t.Fatalf("and the car must turn while it goes, heading %.2f", c.Heading)
	}
}

// turnAfter drives a car at full lock for the given time and returns how far it turned (rad), the largest
// body slip on the way and the car itself.
func turnAfter(p Params, v0, throttle, seconds float64) (turned, slip float64, c *Car) {
	c = NewCar(p, Vec{}, 0)
	c.Vx, c.Throttle = v0, throttle
	for i := 0; i < int(seconds*240); i++ {
		c.Step(1.0/240, Controls{Steer: 1, Throttle: throttle}, OnTrack)
		turned += c.Yaw / 240
		if c.Vx > 5 {
			slip = math.Max(slip, bodySlip(c))
		}
	}
	return turned, slip, c
}

// A keyboard has no half throttle, so a car that ploughs straight on with the pedal down cannot be steered at all.
func TestFullThrottleDoesNotPushTheNoseWide(t *testing.T) {
	for _, spec := range Cars() {
		for _, v0 := range []float64{12, 25, 40} {
			flat, _, _ := turnAfter(spec.Params, v0, 1, 3)
			off, _, _ := turnAfter(spec.Params, v0, 0, 3)
			if flat < 0.5*off {
				t.Errorf("%s at %.0f m/s: %.0f° in three seconds at full throttle against %.0f° without", spec.ID, v0, flat*180/math.Pi, off*180/math.Pi)
			}
		}
	}
}

func TestTheCarUsesMostOfItsGripToTurnWithoutSpinning(t *testing.T) {
	for _, spec := range Cars() {
		for _, v0 := range []float64{12, 25, 40, 60} {
			for _, throttle := range []float64{0, 1} {
				if _, slip, _ := turnAfter(spec.Params, v0, throttle, 3); slip > 0.4 {
					t.Errorf("%s at %.0f m/s, throttle %.0f: the help must not turn into a spin, slip %.2f rad", spec.ID, v0, throttle, slip)
				}
			}
		}
		_, _, c := turnAfter(spec.Params, 20, 0.35, 2)
		if g := c.Yaw * c.Speed() / gravity; g < 0.8*spec.Params.Mu {
			t.Errorf("%s: %.2f g in a steady turn is too little of the %.2f g its tyres have", spec.ID, g, spec.Params.Mu)
		}
	}
}
