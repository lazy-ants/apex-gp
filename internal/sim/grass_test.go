package sim

import "testing"

// timeTo100 is how long the car takes to reach 100 km/h from a standstill, with
// full throttle on the given surface.
func timeTo100(surf Surface) float64 {
	c := NewCar(DefaultParams(), Vec{}, 0)
	for i := 0; i < 240*30; i++ {
		c.Step(1.0/240, Controls{Throttle: 1}, surf)
		if c.Vx >= 100/3.6 {
			return float64(i) / 240
		}
	}
	return 30
}

func TestGrassDoesNotTrapTheCar(t *testing.T) {
	track, grass := timeTo100(OnTrack), timeTo100(OnGrass)
	if grass > track*1.6 {
		t.Fatalf("pulling out of the grass takes %.1f s against %.1f s on the track", grass, track)
	}
	if grass < track {
		t.Fatalf("grass cannot be faster than tarmac: %.1f s against %.1f s", grass, track)
	}
}

func TestGrassSlowsTheCarButNotToACrawl(t *testing.T) {
	c := NewCar(DefaultParams(), Vec{}, 0)
	c.Vx = 40
	run(c, 3, Controls{}, OnGrass)
	if c.Vx > 36 {
		t.Fatalf("grass should drag on a coasting car, still at %.1f m/s", c.Vx)
	}
	if c.Vx < 20 {
		t.Fatalf("but not stop it in three seconds, down to %.1f m/s", c.Vx)
	}
}

func TestGrassCornersWithEnoughGrip(t *testing.T) {
	turn := func(surf Surface) float64 {
		c := NewCar(DefaultParams(), Vec{}, 0)
		c.Vx = 15
		run(c, 2, Controls{Steer: 0.5, Throttle: 0.3}, surf)
		return c.Heading
	}
	if g, tr := turn(OnGrass), turn(OnTrack); g < tr*0.6 {
		t.Fatalf("on grass the car should still steer: turned %.2f rad against %.2f on tarmac", g, tr)
	}
}
