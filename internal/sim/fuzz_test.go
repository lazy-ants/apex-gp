package sim

import (
	"math"
	"math/rand/v2"
	"testing"
)

// A driver pressing keys at random, in every car on every circuit: the state must stay
// finite and sane, and the car must never leave the barrier.
func TestRandomDrivingKeepsTheStateSane(t *testing.T) {
	for _, circuit := range Circuits() {
		for _, spec := range allCars() {
			rng := rand.New(rand.NewPCG(7, uint64(len(spec.ID))))
			r := NewRaceWith(circuit.Build(), 5, 3, spec.Params)
			r.Begin()
			var in Controls
			wall := r.Track.WallDist()
			for i := 0; i < 60*240; i++ {
				if i%30 == 0 { // a new random "key state" every half second
					in = Controls{
						Steer:     float64(rng.IntN(3) - 1),
						Throttle:  float64(rng.IntN(2)),
						Brake:     float64(rng.IntN(2)),
						Handbrake: rng.IntN(4) == 0,
					}
				}
				r.Step(1.0/60, in)
				c := r.Car
				for _, v := range []float64{c.Pos.X, c.Pos.Y, c.Heading, c.Vx, c.Vy, c.Yaw, c.RPM, c.Wear} {
					if math.IsNaN(v) || math.IsInf(v, 0) {
						t.Fatalf("%s/%s: a value went non-finite at step %d: %+v", circuit.ID, spec.ID, i, *c)
					}
				}
				if c.Speed() > spec.Params.TopSpeed*1.25 || math.Abs(c.Yaw) > 8 {
					t.Fatalf("%s/%s: speed %.1f m/s, yaw rate %.1f rad/s at step %d", circuit.ID, spec.ID, c.Speed(), c.Yaw, i)
				}
				if r.Phase() == PhaseRacing && math.Abs(c.Lateral) > wall+1 {
					t.Fatalf("%s/%s: the car is %.1f m from the centre line, behind the barrier at %.1f (step %d)", circuit.ID, spec.ID, c.Lateral, wall, i)
				}
			}
		}
	}
}

func TestHugeAndTinyTimeStepsAreSafe(t *testing.T) {
	for _, dt := range []float64{0, 1e-9, 0.1, 0.5} {
		c := NewCar(DefaultParams(), Vec{}, 0)
		for i := 0; i < 50; i++ {
			c.Step(dt, Controls{Throttle: 1, Steer: 0.5}, OnTrack)
		}
		if math.IsNaN(c.Vx) || math.IsNaN(c.Pos.X) || c.Vx < 0 || c.Vx > 200 {
			t.Fatalf("dt %.1e: vx %.2f pos %.2f", dt, c.Vx, c.Pos.X)
		}
	}
}
