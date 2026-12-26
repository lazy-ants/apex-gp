package sim

import (
	"math"
	"testing"
)

// stopProfile brakes from a speed and returns the largest change of deceleration
// per second (jerk) while the car comes to rest, and the deceleration in the
// last metre before the stop.
func stopProfile(p Params, v0 float64) (maxJerk, lastDecel float64) {
	c := NewCar(p, Vec{}, 0)
	c.Vx = v0
	const dt = 1.0 / 240
	prev, dist := 0.0, 0.0
	var accs []float64
	for i := 0; i < 240*30 && c.Vx > 0; i++ {
		c.Step(dt, Controls{Brake: 1}, OnTrack)
		accs = append(accs, c.Vx)
		_, _ = prev, dist
	}
	// Deceleration from the speed trace, smoothed over 50 ms like the page's view of it.
	const w = 12
	dec := func(i int) float64 { return (accs[i-w] - accs[i]) / (w * dt) }
	for i := 2 * w; i < len(accs); i++ {
		if accs[i-2*w] > 5 { // only the last stretch, not the moment the pedal goes down
			continue
		}
		maxJerk = math.Max(maxJerk, math.Abs(dec(i)-dec(i-w))/(w*dt))
	}
	lastDecel = dec(len(accs) - 1)
	return
}

func TestBrakingToAStopIsNotAbrupt(t *testing.T) {
	for _, spec := range allCars() {
		jerk, last := stopProfile(spec.Params, 30)
		// Before the fix the car braked at full strength (about 9 m/s^2) right up to the
		// stop and then dropped to zero in one step, which is felt as a jolt.
		if last > 3.5 {
			t.Errorf("%s: still decelerating at %.1f m/s^2 in the last moment before the stop", spec.ID, last)
		}
		if jerk > 60 {
			t.Errorf("%s: the deceleration changes by %.0f m/s^3 near the stop", spec.ID, jerk)
		}
	}
}

func TestBrakingStillStopsTheCar(t *testing.T) {
	for _, spec := range allCars() {
		c := NewCar(spec.Params, Vec{}, 0)
		c.Vx = 30
		run(c, 8, Controls{Brake: 1}, OnTrack)
		if c.Vx != 0 {
			t.Errorf("%s: still rolling at %.3f m/s after eight seconds of full brake", spec.ID, c.Vx)
		}
	}
}
