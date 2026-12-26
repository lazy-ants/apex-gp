package sim

import (
	"math"
	"testing"
)

func newGT() *Car { return NewCar(DefaultParams(), Vec{}, 0) }

func TestGTAcceleratesLikeAQuickRoadCar(t *testing.T) {
	c := newGT()
	var t100 float64
	for tm := 0.0; tm < 12; tm += 1.0 / 60 {
		c.Step(1.0/60, Controls{Throttle: 1}, OnTrack)
		if t100 == 0 && c.Vx*3.6 >= 100 {
			t100 = tm
		}
	}
	if t100 < 3.0 || t100 > 4.8 {
		t.Fatalf("0 to 100 km/h took %.2f s, want 3.0 to 4.8 s", t100)
	}
}

func TestGTTopSpeedAndStraightLineStability(t *testing.T) {
	c := newGT()
	run(c, 90, Controls{Throttle: 1}, OnTrack)
	if kmh := c.Vx * 3.6; kmh < 285 || kmh > 325 {
		t.Fatalf("top speed %.0f km/h", kmh)
	}
	if math.Abs(c.Vy) > 0.01 || math.Abs(c.Heading) > 1e-3 {
		t.Fatalf("a car on a straight with the wheel centred must stay straight")
	}
}

func TestGTHasNoAdjustableWing(t *testing.T) {
	c := newGT()
	run(c, 30, Controls{Throttle: 1, DRS: true}, OnTrack)
	if c.DRSOpen {
		t.Fatalf("a road car has no DRS")
	}
}

func TestGTBrakesFromTwoHundredInARoadCarDistance(t *testing.T) {
	c := newGT()
	c.Vx = 200 / 3.6
	dist := 0.0
	for tm := 0.0; tm < 15 && c.Vx > 0.5; tm += 1.0 / 240 {
		x0 := c.Pos.X
		c.Step(1.0/240, Controls{Brake: 1}, OnTrack)
		dist += c.Pos.X - x0
	}
	if dist < 110 || dist > 190 {
		t.Fatalf("stopping from 200 km/h took %.0f m", dist)
	}
}

func TestGTCornersAtAboutOneAndAQuarterG(t *testing.T) {
	c := newGT()
	c.Vx = 30
	var sum float64
	var n int
	for tm := 0.0; tm < 6; tm += 1.0 / 120 {
		c.Step(1.0/120, Controls{Steer: 1, Throttle: 0.4}, OnTrack)
		if tm > 4 {
			sum += math.Abs(c.AccY)
			n++
		}
	}
	if g := sum / float64(n) / gravity; g < 0.9 || g > 1.5 {
		t.Fatalf("pulls %.2f g in a steady corner", g)
	}
}

func TestGTGearboxHasSixGears(t *testing.T) {
	c := newGT()
	seen := map[int]bool{}
	for tm := 0.0; tm < 60; tm += 1.0 / 60 {
		c.Step(1.0/60, Controls{Throttle: 1}, OnTrack)
		seen[c.Gear] = true
		if c.RPM < 1500 || c.RPM > c.P.RPMHigh+1 {
			t.Fatalf("rpm %.0f out of range in gear %d", c.RPM, c.Gear)
		}
	}
	if len(seen) != 6 || c.Gear != 6 {
		t.Fatalf("a six-speed box should use six gears, saw %v", seen)
	}
}
