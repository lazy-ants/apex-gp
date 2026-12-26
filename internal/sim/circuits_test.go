package sim

import (
	"math"
	"testing"
)

func TestEveryCircuitIsADrivableClosedLoop(t *testing.T) {
	for _, c := range Circuits() {
		t.Run(c.ID, func(t *testing.T) {
			tr := c.Build()
			if tr.Length < 3000 || tr.Length > 7000 {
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
			for i := 0; i < 60*200 && r.Phase() != PhaseFinished; i++ {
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
			if v.Best < 45 || v.Best > 125 {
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
