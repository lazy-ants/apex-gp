package sim

import (
	"math"
	"testing"
)

func TestEveryCircuitIsADrivableClosedLoop(t *testing.T) {
	for _, c := range Circuits() {
		t.Run(c.ID, func(t *testing.T) {
			tr := c.Build()
			if tr.Length < 2500 || tr.Length > 7000 {
				t.Fatalf("%s: a lap of %.0f m", c.ID, tr.Length)
			}
			if tr.Tan[0].X < 0.99 || math.Abs(tr.Kappa[0]) > 0.0015 {
				t.Fatalf("%s: the line must be on a straight facing east, tan %+v kappa %.5f", c.ID, tr.Tan[0], tr.Kappa[0])
			}
			minR, left, right := math.MaxFloat64, 0, 0
			for _, k := range tr.Kappa {
				if a := math.Abs(k); a > 1e-6 {
					minR = math.Min(minR, 1/a)
				}
				if k > 0.002 {
					left++
				} else if k < -0.002 {
					right++
				}
			}
			if minR < 18 {
				t.Fatalf("%s: a %.1f m radius is not drivable", c.ID, minR)
			}
			if left < 20 || right < 20 {
				t.Fatalf("%s: not enough corners both ways (%d left, %d right)", c.ID, left, right)
			}
			// Two stretches of road that are far apart along the lap must not
			// come closer than the barriers allow.
			n := len(tr.Pts)
			gap := 2*tr.WallDist() + 6
			for i := 0; i < n; i += 3 {
				for j := i + 1; j < n; j += 3 {
					along := math.Min(float64(j-i), float64(n-(j-i))) * tr.Step
					if along < 150 {
						continue
					}
					if d := tr.Pts[i].Sub(tr.Pts[j]).Len(); d < gap {
						t.Fatalf("%s: the road comes within %.0f m of itself at %.0f m and %.0f m", c.ID, d, tr.S[i], tr.S[j])
					}
				}
			}
		})
	}
}

func TestAutopilotLapsEveryCircuit(t *testing.T) {
	for _, c := range Circuits() {
		t.Run(c.ID, func(t *testing.T) {
			r := NewRaceOn(c.Build(), 1, 1)
			d := NewDriver(0.9)
			r.Begin()
			for i := 0; i < 60*300 && r.Phase() != PhaseFinished; i++ {
				in := Controls{}
				if r.Phase() == PhaseRacing {
					in = d.Drive(r.Track, r.Car)
				}
				r.Step(1.0/60, in)
			}
			v := r.View()
			if r.Phase() != PhaseFinished || v.Best <= 0 {
				t.Fatalf("%s: the autopilot did not finish a valid lap (phase %v, best %.1f)", c.ID, r.Phase(), v.Best)
			}
			if v.Best < 55 || v.Best > 190 {
				t.Fatalf("%s: lap time %.1f s", c.ID, v.Best)
			}
			t.Logf("%s: %.0f m in %.1f s", c.ID, r.Track.Length, v.Best)
		})
	}
}

func TestUnknownCircuit(t *testing.T) {
	if _, err := CircuitByID("nope"); err == nil {
		t.Fatal("an unknown id must be an error")
	}
}

func TestGravelRoadGivesLessGripThanTarmac(t *testing.T) {
	pine, err := CircuitByID("pine")
	if err != nil {
		t.Fatal(err)
	}
	if tr := pine.Build(); !tr.Gravel || tr.Grip >= 1 || tr.Grip < 0.6 {
		t.Fatalf("the pine stage should be gravel with a modest grip loss, got gravel=%v grip=%.2f", tr.Gravel, tr.Grip)
	}
	if tr := (Circuit{ID: "x", HalfWidth: 7, scale: 1, ctrl: circuits[0].ctrl}).Build(); tr.Gravel || tr.Grip != 1 {
		t.Fatalf("a tarmac circuit must keep full grip, got gravel=%v grip=%.2f", tr.Gravel, tr.Grip)
	}
	if g, a := pine.Build(), circuits[3].Build(); g.WallDist()-g.HalfWidth >= a.WallDist()-a.HalfWidth {
		t.Fatalf("the forest verge (%.1f m) must be narrower than the tarmac run-off (%.1f m)", g.WallDist()-g.HalfWidth, a.WallDist()-a.HalfWidth)
	}
	// The same car at the same speed with the same steering: a loose road gives a wider arc.
	arc := func(grip float64) float64 {
		car := NewCar(DefaultParams(), Vec{}, 0)
		car.RoadGrip = grip
		car.Vx = 60
		for i := 0; i < 240; i++ {
			car.Step(1.0/240, Controls{Steer: 0.6, Throttle: 0.3}, OnTrack)
		}
		return math.Abs(car.Pos.Y)
	}
	if loose, firm := arc(GravelGrip), arc(1); loose >= firm {
		t.Fatalf("on gravel the car should turn in less: lateral %.2f m vs %.2f m on tarmac", loose, firm)
	}
}

func TestLooseGripKeepsMoreOfTheTurnInOnGravel(t *testing.T) {
	// The same corner on the gravel stage: a car whose tyres and suspension cope with a loose road
	// (Params.LooseGrip) turns in more than one that does not.
	arc := func(p Params, grip float64) float64 {
		car := NewCar(p, Vec{}, 0)
		car.RoadGrip = grip
		car.Vx = 40
		for i := 0; i < 480; i++ {
			car.Step(1.0/240, Controls{Steer: 0.5, Throttle: 0.2}, OnTrack)
		}
		return math.Abs(car.Pos.Y)
	}
	loose, road := RearEngineParams(), RearEngineParams()
	loose.LooseGrip = 0.8
	gain := func(p Params) float64 { return arc(p, GravelGrip) / arc(p, 1) } // how much of its tarmac turn-in survives
	if g, r := gain(loose), gain(road); g <= r {
		t.Fatalf("on gravel the car with loose-road grip should keep more of its turn-in (%.2f) than the plain one (%.2f)", g, r)
	}
}
