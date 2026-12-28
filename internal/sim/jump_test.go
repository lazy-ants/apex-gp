package sim

import (
	"math"
	"testing"
)

func circuit(t *testing.T, id string) *Track {
	t.Helper()
	c, err := CircuitByID(id)
	if err != nil {
		t.Fatal(err)
	}
	return c.Build()
}

// approach puts the player's car on the road before a ramp at a speed and drives it straight over.
// It returns the longest flight, the greatest height and the race.
func approach(t *testing.T, tr *Track, j Jump, speed, lateral, throttle, dt float64) (flight, top float64, r *Race) {
	t.Helper()
	r = NewRaceWith(tr, 1, 3, RearEngineParams())
	r.phase = PhaseRacing
	pt, tan, _ := tr.At(j.Lip - j.Length - 10)
	r.Car.Pos = pt.Add(tan.Left().Scale(lateral))
	r.Car.Heading = math.Atan2(tan.Y, tan.X)
	r.Car.Vx = speed
	r.Car.Lateral = lateral
	pr := tr.Project(r.Car.Pos, -1)
	r.hint, r.prevS = pr.Idx, pr.S
	for i := 0; i < int(4/dt); i++ {
		r.Step(dt, Controls{Throttle: throttle})
		top = math.Max(top, r.Car.Z)
		for _, e := range r.View().Events {
			if e.Kind == "land" {
				flight = math.Max(flight, e.Value)
			}
		}
	}
	return flight, top, r
}

func TestEveryCircuitHasARampOnAStraight(t *testing.T) {
	for _, c := range Circuits() {
		tr := c.Build()
		if len(tr.Jumps) == 0 {
			t.Errorf("%s has no ramp", c.ID)
		}
		for _, j := range tr.Jumps {
			for s := j.Lip - j.Length; s < j.Lip+70; s += 2 {
				if _, _, k := tr.At(s); math.Abs(k) > 1.0/300 {
					t.Errorf("%s: the ramp at %.0f m or its landing is in a bend (radius %.0f m at %.0f m)", c.ID, j.Lip, 1/math.Abs(k), s)
					break
				}
			}
		}
	}
}

func TestAFastCarFliesAndASlowOneRollsOver(t *testing.T) {
	tr := circuit(t, "monza")
	j := tr.Jumps[0]
	fast, high, r := approach(t, tr, j, 60, 0, 0.4, 1.0/60)
	if fast < 0.9 || fast > 1.6 {
		t.Errorf("at 60 m/s the car should fly for about a second, got %.2f s", fast)
	}
	if high < 1.5 || high > 4 {
		t.Errorf("and rise a couple of metres, got %.1f m", high)
	}
	if r.Car.Z != 0 || r.Car.Airborne || r.Car.Speed() < 45 {
		t.Errorf("and land on its wheels and drive on: height %.2f, speed %.0f", r.Car.Z, r.Car.Speed())
	}
	if slow, top, _ := approach(t, tr, j, 4, 0, 0, 1.0/60); slow > 0 || top > j.Height+0.05 {
		t.Errorf("at 4 m/s the car only rolls over: %.2f s in the air, %.2f m high", slow, top)
	}
	if flight, top, _ := approach(t, tr, j, 60, tr.HalfWidth+1.5, 0.4, 1.0/60); flight > 0 || top > 0 {
		t.Errorf("beside the road there is no ramp: %.2f s, %.2f m", flight, top)
	}
}

func TestTheFlightDoesNotDependOnTheStep(t *testing.T) {
	tr := circuit(t, "monza")
	a, _, _ := approach(t, tr, tr.Jumps[0], 55, 0, 0.4, 1.0/60)
	b, _, _ := approach(t, tr, tr.Jumps[0], 55, 0, 0.4, 1.0/240)
	if math.Abs(a-b) > 0.1 {
		t.Errorf("%.2f s at 60 steps a second, %.2f s at 240", a, b)
	}
}

func TestInTheAirTheControlsDoNothing(t *testing.T) {
	fly := func(in Controls) *Car {
		c := NewCar(RearEngineParams(), Vec{}, 0)
		c.Vx, c.Airborne = 50, true
		for i := 0; i < 120; i++ {
			c.Step(1.0/240, in, OnTrack)
		}
		return c
	}
	a, b := fly(Controls{}), fly(Controls{Steer: 1, Brake: 1, Handbrake: true})
	if a.Pos != b.Pos || a.Heading != b.Heading {
		t.Errorf("steering and braking moved a flying car: %v against %v", a.Pos, b.Pos)
	}
	if a.Speed() < 49 {
		t.Errorf("only the wind slows it, got %.1f m/s", a.Speed())
	}
}

func TestATurningCarKeepsItsDirectionInTheAir(t *testing.T) {
	c := NewCar(RearEngineParams(), Vec{}, 0)
	c.Vx, c.Yaw, c.Airborne = 50, 0.5, true
	for i := 0; i < 240; i++ {
		c.Step(1.0/240, Controls{}, OnTrack)
	}
	if math.Abs(c.Pos.Y) > 0.5 {
		t.Errorf("nothing pushes a flying car sideways, it drifted %.1f m", c.Pos.Y)
	}
	if c.Heading > 0.25 || c.Heading < 0.05 {
		t.Errorf("it turns a little and stops turning, got %.2f rad", c.Heading)
	}
}

func TestEveryCarJumpsItsWayRoundEveryCircuitWithoutHittingAnything(t *testing.T) {
	for _, c := range Circuits() {
		for _, spec := range Cars() {
			for _, wet := range []float64{0, 1} {
				r := NewRaceWith(c.Build(), 1, 2, spec.Params)
				r.SetWet(wet)
				r.Begin()
				d := NewDriver(0.9)
				lands := 0
				for i := 0; i < 60*600 && r.Phase() != PhaseFinished; i++ {
					r.Step(1.0/60, d.Drive(r.Track, r.Car))
					for _, e := range r.View().Events {
						switch e.Kind {
						case "land":
							lands++
						case "wall":
							t.Errorf("%s, %s, wet %.0f: hit the barrier %.0f m into the lap", c.ID, spec.ID, wet, r.prevS)
						}
					}
				}
				if r.Phase() != PhaseFinished {
					t.Errorf("%s, %s, wet %.0f: did not finish", c.ID, spec.ID, wet)
				}
				if want := 2 * len(r.Track.Jumps); lands != want {
					t.Errorf("%s, %s, wet %.0f: %d flights in two laps, want %d", c.ID, spec.ID, wet, lands, want)
				}
			}
		}
	}
}

func TestACarInTheAirPassesOverAnother(t *testing.T) {
	r := rivalRace(t, 1)
	v := r.Rivals[0]
	v.Car.Pos = r.Car.Pos
	v.Car.Vx = 30
	r.Car.Z = 2
	if hit := r.resolveContacts(); hit != 0 || v.Car.Pos != r.Car.Pos {
		t.Error("cars two metres apart in height must not touch")
	}
	r.Car.Z = 0
	r.resolveContacts()
	if v.Car.Pos == r.Car.Pos {
		t.Error("on the ground they do")
	}
}

func TestTheGhostRemembersItsJumpsBetweenVisits(t *testing.T) {
	r := NewRaceWith(circuit(t, "monza"), 1, 1, RearEngineParams())
	r.Begin()
	d := NewDriver(0.95)
	for i := 0; i < 60*300 && r.Phase() != PhaseFinished; i++ {
		r.Step(1.0/60, d.Drive(r.Track, r.Car))
	}
	lap, ok := r.BestLap()
	if !ok {
		t.Fatal("no lap")
	}
	top := func(b BestLap) float32 {
		again := NewRaceWith(circuit(t, "monza"), 1, 1, RearEngineParams())
		if err := again.LoadBestLap(b); err != nil {
			t.Fatal(err)
		}
		var h float32
		for _, p := range again.ghostPoses {
			h = max(h, p.Z)
		}
		return h
	}
	if h := top(lap); h < 1 {
		t.Errorf("the loaded ghost never leaves the ground (%.2f m)", h)
	}
	lap.Heights = nil // a lap saved by an earlier version
	if h := top(lap); h != 0 {
		t.Errorf("an old lap has no heights, got %.2f m", h)
	}
}

func TestTheDriverDoesNotWeaveDownAStraight(t *testing.T) {
	// The heavy electric sedan used to swing from one edge of the road to the other at speed.
	tr := circuit(t, "monza")
	tr.Jumps = nil
	for _, spec := range Cars() {
		r := NewRaceWith(tr, 1, 2, spec.Params)
		r.Begin()
		d := NewDriver(0.97)
		worst := 0.0
		for i := 0; i < 60*400 && r.Phase() != PhaseFinished; i++ {
			r.Step(1.0/60, d.Drive(tr, r.Car))
			if r.lap == 2 && r.prevS > 250 && r.prevS < 800 {
				worst = math.Max(worst, math.Abs(r.Car.Lateral))
			}
		}
		if worst > 3 {
			t.Errorf("%s: %.1f m off the middle of the main straight", spec.ID, worst)
		}
	}
}

func TestNoTakeOffIsLostBetweenTwoSteps(t *testing.T) {
	// Where the steps fall around the lip must not matter: one just past it used to press the car down.
	tr := circuit(t, "monza")
	for v := 50.0; v < 52; v += 0.1 {
		if flight, _, _ := approach(t, tr, tr.Jumps[0], v, 0, 0.4, 1.0/60); flight < 0.8 {
			t.Errorf("at %.1f m/s the flight is only %.2f s", v, flight)
		}
	}
}
