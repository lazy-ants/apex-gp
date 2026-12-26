package sim

import (
	"math"
	"testing"
)

func rivalRace(t *testing.T, n int) *Race {
	t.Helper()
	c, err := CircuitByID("apex")
	if err != nil {
		t.Fatal(err)
	}
	r := NewRaceWith(c.Build(), 5, 1, RearEngineParams())
	r.AddRivals(Cars()[:n])
	r.Begin()
	return r
}

func TestRivalsLapTheCircuitAndTheFieldIsRanked(t *testing.T) {
	r := rivalRace(t, 3)
	for i := 0; i < 60*400 && r.Phase() != PhaseFinished; i++ {
		in := Controls{}
		if r.Phase() == PhaseRacing {
			in = NewDriverFor(r).Drive(r.Track, r.Car)
		}
		r.Step(1.0/60, in)
	}
	if r.Phase() != PhaseFinished {
		t.Fatal("the player (driven by the built-in driver) should finish")
	}
	v := r.View()
	if v.Field != 4 || len(v.Rivals) != 3 {
		t.Fatalf("the field is the player and three rivals, got %d and %d rivals", v.Field, len(v.Rivals))
	}
	if v.Position < 1 || v.Position > 4 {
		t.Fatalf("position %d", v.Position)
	}
	for i := 0; i < 60*200; i++ { // the rivals take a little longer than the player
		r.Step(1.0/60, Controls{})
	}
	for _, rv := range r.Rivals {
		if rv.dist < r.Track.Length {
			t.Errorf("rival %s covered only %.0f m of a %.0f m lap", rv.ID, rv.dist, r.Track.Length)
		}
		if rv.Car.Speed() > 1 {
			t.Errorf("rival %s should have slowed down after the finish", rv.ID)
		}
	}
	if got := r.Standings(); len(got) != 4 {
		t.Fatalf("standings %v", got)
	}
}

// NewDriverFor is a fresh driver of the player's car.
var playerDrivers = map[*Race]*Driver{}

func NewDriverFor(r *Race) *Driver {
	if d, ok := playerDrivers[r]; ok {
		return d
	}
	d := NewDriver(0.9)
	playerDrivers[r] = d
	return d
}

func TestRivalsStartBehindTheLineAndWaitForTheLights(t *testing.T) {
	r := rivalRace(t, 3)
	for i := 0; i < 60*3; i++ {
		r.Step(1.0/60, Controls{})
	}
	for _, rv := range r.Rivals {
		if rv.Car.Speed() > 0.1 || rv.dist >= 0 {
			t.Errorf("%s should wait on the grid behind the line: speed %.2f, dist %.1f", rv.ID, rv.Car.Speed(), rv.dist)
		}
	}
	if r.View().Position != 4 {
		t.Fatalf("the player starts at the back, got place %d", r.View().Position)
	}
}

func TestCarsDoNotDriveThroughEachOther(t *testing.T) {
	r := rivalRace(t, 1)
	rv := r.Rivals[0]
	// Put the rival right in front of the player, at rest, and drive into it.
	f := fromAngle(r.Car.Heading)
	rv.Car.Pos = r.Car.Pos.Add(f.Scale(8))
	rv.Car.Heading = r.Car.Heading
	rv.Car.Vx, rv.Car.Vy = 0, 0
	r.phase = PhaseRacing
	for i := 0; i < 60*6; i++ {
		r.Step(1.0/60, Controls{Throttle: 1})
		rel := rv.Car.Pos.Sub(r.Car.Pos)
		if math.Abs(rel.Dot(f)) < carLength-0.3 && math.Abs(rel.Dot(f.Left())) < carWidth-0.3 && r.Car.Speed() > 1 {
			// inside each other's bodies while still moving at speed: the contact did not work
			t.Fatalf("the cars overlap at step %d: along %.2f across %.2f", i, rel.Dot(f), rel.Dot(f.Left()))
		}
	}
}

func TestContactsTakeSpeedOffTheFasterCar(t *testing.T) {
	r := rivalRace(t, 1)
	a, b := r.Car, r.Rivals[0].Car
	f := fromAngle(a.Heading)
	a.Pos = Vec{}
	b.Pos = f.Scale(4.2)
	b.Heading = a.Heading
	a.Vx, b.Vx = 30, 10
	if v := r.resolveContacts(); v < 15 {
		t.Fatalf("closing speed should be about 20 m/s, got %.1f", v)
	}
	if a.Vx >= 30 || b.Vx <= 10 {
		t.Fatalf("the faster car slows and the slower speeds up: %.1f and %.1f", a.Vx, b.Vx)
	}
	if a.Vx > b.Vx+0.01 {
		t.Fatalf("after the contact the cars must be separating, not still closing: %.1f and %.1f", a.Vx, b.Vx)
	}
}

func TestAWetRaceMakesEveryCarWet(t *testing.T) {
	r := rivalRace(t, 2)
	r.SetWet(1)
	for _, rv := range r.Rivals {
		if rv.Car.Wet != 1 {
			t.Fatalf("%s should be on a wet road", rv.ID)
		}
	}
}
