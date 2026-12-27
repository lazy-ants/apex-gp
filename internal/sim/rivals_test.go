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
		if v := rv.Car.Speed(); v > cruiseSpeed+3 {
			t.Errorf("rival %s should have eased off to the cruising pace after the finish, still at %.1f m/s", rv.ID, v)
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

func TestCarsRollOnAfterTheFinishInsteadOfStopping(t *testing.T) {
	r := NewRaceOn(circuits[3].Build(), 1, 1)
	r.AddRivals(Cars()[:2])
	d := NewDriver(0.9)
	r.Begin()
	for i := 0; i < 60*400 && r.Phase() != PhaseFinished; i++ {
		in := Controls{}
		if r.Phase() == PhaseRacing {
			in = d.Drive(r.Track, r.Car)
		}
		r.Step(1.0/60, in)
	}
	if r.Phase() != PhaseFinished {
		t.Fatal("the lap was not finished")
	}
	start := r.Car.Pos
	for i := 0; i < 60*12; i++ {
		r.Step(1.0/60, Controls{})
	}
	if v := r.Car.Speed(); v < 20 {
		t.Fatalf("the car should roll on at a cruising pace after the line, not stop: %.1f m/s", v)
	}
	if v := r.Car.Speed(); v > cruiseSpeed+3 {
		t.Fatalf("the roll-out is capped at the cruising pace, got %.1f m/s", v)
	}
	if run := r.Car.Pos.Sub(start).Len(); run < 250 {
		t.Fatalf("the car should drive far after the finish, covered %.0f m", run)
	}
	if l := math.Abs(r.Car.Lateral); l > r.Track.HalfWidth {
		t.Fatalf("the car should stay on the road while rolling on, %.1f m off the line", l)
	}
	for _, v := range r.Rivals {
		if v.Car.Speed() < 5 {
			t.Fatalf("a rival that finished stopped dead (%.1f m/s)", v.Car.Speed())
		}
	}
}

func TestRivalPaceMakesTheFieldSlowerOrFaster(t *testing.T) {
	finish := func(level int) float64 {
		r := NewRaceOn(circuits[3].Build(), 5, 1)
		r.AddRivals(Cars()[:3])
		r.SetRivalPace(level)
		r.Begin()
		for i := 0; i < 60*400; i++ {
			r.Step(1.0/60, Controls{})
			done := true
			for _, v := range r.Rivals {
				if v.dist < r.Track.Length {
					done = false
				}
			}
			if done {
				return float64(i) / 60
			}
		}
		t.Fatalf("pace %d: the rivals did not finish a lap", level)
		return 0
	}
	easy, normal, hard := finish(PaceEasy), finish(PaceNormal), finish(PaceHard)
	if !(easy > normal && normal > hard) {
		t.Fatalf("the lap should take longer at the easy pace than the normal one, and the hard one be fastest: easy %.1f s, normal %.1f s, hard %.1f s", easy, normal, hard)
	}
	r := NewRaceOn(circuits[3].Build(), 5, 1)
	r.AddRivals(Cars()[:3])
	r.SetRivalPace(99)
	for _, v := range r.Rivals {
		if v.Driver.Skill != v.base {
			t.Fatalf("an unknown level means normal: skill %.2f, normal %.2f", v.Driver.Skill, v.base)
		}
	}
	r.SetRivalPace(PaceHard)
	for _, v := range r.Rivals {
		if v.Driver.Skill > 0.97 {
			t.Fatalf("a rival must not drive beyond its limit: %.2f", v.Driver.Skill)
		}
	}
}

func TestFinalStandingsAreInTheOrderOfTheFinish(t *testing.T) {
	r := NewRaceOn(circuits[3].Build(), 7, 1)
	r.AddRivals(Cars()[:3])
	d := NewDriver(0.9)
	r.Begin()
	if len(r.View().Standings) != 0 {
		t.Fatal("no standings before the race is over")
	}
	for i := 0; i < 60*400 && r.Phase() != PhaseFinished; i++ {
		in := Controls{}
		if r.Phase() == PhaseRacing {
			in = d.Drive(r.Track, r.Car)
		}
		r.Step(1.0/60, in)
	}
	for i := 0; i < 60*60; i++ { // let the others finish
		r.Step(1.0/60, Controls{})
	}
	st := r.View().Standings
	if len(st) != 4 {
		t.Fatalf("the whole field is listed, got %d", len(st))
	}
	players, prev := 0, 0.0
	for i, s := range st {
		if s.Player {
			players++
			if i+1 != r.View().Position {
				t.Errorf("the player is listed %d-th but the HUD says P%d", i+1, r.View().Position)
			}
		}
		if !s.Finished || s.Time <= 0 {
			t.Fatalf("every car finished a lap by now: %+v", s)
		}
		if s.Time < prev {
			t.Fatalf("the standings must go by finishing time: %.2f after %.2f", s.Time, prev)
		}
		prev = s.Time
	}
	if players != 1 {
		t.Fatalf("the player appears %d times", players)
	}
	// Right after the player finishes, a car still on the road comes after all that have finished.
	r2 := NewRaceOn(circuits[3].Build(), 7, 1)
	r2.AddRivals(Cars()[:1])
	r2.Rivals[0].Driver.Skill = 0.3 // far too slow to finish in time
	r2.Begin()
	d2 := NewDriver(0.9)
	for i := 0; i < 60*400 && r2.Phase() != PhaseFinished; i++ {
		in := Controls{}
		if r2.Phase() == PhaseRacing {
			in = d2.Drive(r2.Track, r2.Car)
		}
		r2.Step(1.0/60, in)
	}
	got := r2.View().Standings
	if len(got) != 2 || !got[0].Player || got[1].Finished || got[1].Time != 0 {
		t.Fatalf("the player finished first, the slow rival is still racing: %+v", got)
	}
}

// placeBehind puts a rival on the road the given number of metres behind the player, on the player's line and at
// the player's speed.
func placeBehind(r *Race, v *Rival, metres float64) {
	pr := r.Track.Project(r.Car.Pos, -1)
	s := pr.S - metres
	pt, tan, _ := r.Track.At(s)
	v.Car.Pos = pt.Add(tan.Left().Scale(r.Car.Lateral))
	v.Car.Heading = math.Atan2(tan.Y, tan.X)
	v.Car.Vx, v.Car.Vy, v.Car.Yaw = r.Car.Vx, 0, 0
	v.dist = r.dist - metres
	v.prevS = s
	v.hint = -1
	v.Driver.hint = -1
	v.Driver.Lane = 0
	v.Driver.laneNow = 0
}

func TestARivalOvertakesASlowerCarInsteadOfFollowingIt(t *testing.T) {
	for _, level := range []int{PaceNormal, PaceHard} {
		r := rivalRace(t, 1)
		r.SetRivalPace(level)
		slow := NewDriver(0.9)
		slow.Cap = 24
		for i := 0; i < 60*14; i++ { // the lights, then a few seconds of racing
			in := Controls{}
			if r.Phase() == PhaseRacing {
				in = slow.Drive(r.Track, r.Car)
			}
			r.Step(1.0/60, in)
		}
		if r.Phase() != PhaseRacing {
			t.Fatalf("pace %d: the race should be on", level)
		}
		v := r.Rivals[0]
		placeBehind(r, v, 45)
		var widest float64 // how far from the player's line the rival went to pass
		for i := 0; i < 60*20; i++ {
			r.Step(1.0/60, slow.Drive(r.Track, r.Car))
			if gap := r.dist - v.dist; gap > -carLength && gap < 40 {
				widest = math.Max(widest, math.Abs(v.Car.Lateral-r.Car.Lateral))
			}
		}
		if v.dist <= r.dist+carLength {
			t.Fatalf("pace %d: the rival is still behind (rival %.0f m, player %.0f m): it did not pass", level, v.dist, r.dist)
		}
		if widest < carWidth+0.5 {
			t.Fatalf("pace %d: the rival never left the player's line (widest gap %.1f m)", level, widest)
		}
	}
}

func TestARivalDoesNotRamACarOnItsLineWhenItCannotPassYet(t *testing.T) {
	r := rivalRace(t, 1)
	slow := NewDriver(0.9)
	slow.Cap = 12
	for i := 0; i < 60*12; i++ {
		in := Controls{}
		if r.Phase() == PhaseRacing {
			in = slow.Drive(r.Track, r.Car)
		}
		r.Step(1.0/60, in)
	}
	v := r.Rivals[0]
	placeBehind(r, v, 30)
	v.Driver.Others = nil
	for i := 0; i < 60*6; i++ {
		r.Step(1.0/60, slow.Drive(r.Track, r.Car))
		for _, e := range r.View().Events {
			if e.Kind == "bump" && e.Value > 3 {
				t.Fatalf("a hard contact (%.1f m/s) at step %d: the rival ran into the slow car", e.Value, i)
			}
		}
	}
}
