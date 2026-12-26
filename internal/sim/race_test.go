package sim

import (
	"math"
	"testing"
)

const frame = 1.0 / 60

// startRace begins a race and runs the countdown until the lights go out.
func startRace(t *testing.T, laps int) *Race {
	t.Helper()
	r := NewRace(1, laps)
	r.Begin()
	for i := 0; i < 60*10 && r.Phase() != PhaseRacing; i++ {
		r.Step(frame, Controls{})
	}
	if r.Phase() != PhaseRacing {
		t.Fatalf("the lights never went out")
	}
	return r
}

// lapWith drives the race with a driver until the phase is finished or the
// time runs out, and returns every event it saw.
func driveRace(r *Race, d *Driver, maxSecs float64) []Event {
	var events []Event
	for tm := 0.0; tm < maxSecs && r.Phase() != PhaseFinished; tm += frame {
		r.Step(frame, d.Drive(r.Track, r.Car))
		events = append(events, r.View().Events...)
	}
	return events
}

func TestTheCarWaitsOnTheGrid(t *testing.T) {
	r := NewRace(1, 3)
	for i := 0; i < 120; i++ {
		r.Step(frame, Controls{Throttle: 1})
	}
	if r.Car.Speed() > 0.01 || r.Phase() != PhaseReady {
		t.Fatalf("the car must not move before the countdown: %v %.2f", r.Phase(), r.Car.Speed())
	}
}

func TestFiveLightsThenOut(t *testing.T) {
	r := NewRace(2, 3)
	r.Begin()
	var lit []float64
	var go_ bool
	for i := 0; i < 60*10 && !go_; i++ {
		r.Step(frame, Controls{})
		for _, e := range r.View().Events {
			if e.Kind == "lights" {
				lit = append(lit, e.Value)
			}
			if e.Kind == "go" {
				go_ = true
			}
		}
	}
	if len(lit) != 5 || lit[0] != 1 || lit[4] != 5 {
		t.Fatalf("the lights should come on one by one, got %v", lit)
	}
	if !go_ || r.Phase() != PhaseRacing {
		t.Fatalf("the race should start when the lights go out")
	}
	if r.Car.Speed() > 0.5 {
		t.Fatalf("the car was held until the lights went out")
	}
}

func TestSameSeedSameLightsDelay(t *testing.T) {
	a, b := NewRace(5, 3), NewRace(5, 3)
	c := NewRace(6, 3)
	if a.hold != b.hold || a.hold == c.hold {
		t.Fatalf("the delay should depend on the seed only: %v %v %v", a.hold, b.hold, c.hold)
	}
	if a.hold < 0.6 || a.hold > 1.6 {
		t.Fatalf("the lights should stay on for 0.6 to 1.6 s, got %.2f", a.hold)
	}
}

func TestAJumpStartCostsFiveSeconds(t *testing.T) {
	r := NewRace(1, 1)
	r.Begin()
	for i := 0; i < 120; i++ {
		r.Step(frame, Controls{Throttle: 1})
	}
	var jumps int
	for _, e := range r.View().Events {
		if e.Kind == "jump" {
			jumps++
		}
	}
	if jumps != 1 || r.TotalTime() != 5 {
		t.Fatalf("expected one jump start worth 5 s, got %d and %.1f s", jumps, r.TotalTime())
	}
}

func TestADriverCompletesLapsInARealisticTime(t *testing.T) {
	r := startRace(t, 3)
	events := driveRace(r, NewDriver(0.92), 500)
	if r.Phase() != PhaseFinished {
		t.Fatalf("three laps were not finished in 500 s, lap %d", r.lap)
	}
	if len(r.lapTimes) != 3 {
		t.Fatalf("got %d lap times", len(r.lapTimes))
	}
	for i, lt := range r.lapTimes {
		if lt < 70 || lt > 135 {
			t.Fatalf("lap %d took %.1f s, a lap here is 70 to 135 s", i+1, lt)
		}
	}
	if r.lapTimes[0] <= r.lapTimes[1] {
		t.Fatalf("a lap from a standing start should be the slowest: %v", r.lapTimes)
	}
	var walls int
	for _, e := range events {
		if e.Kind == "wall" {
			walls++
		}
	}
	if walls > 0 {
		t.Fatalf("a clean driver hit the barrier %d times", walls)
	}
}

func TestEveryLapIsValidForAClearDriver(t *testing.T) {
	r := startRace(t, 2)
	driveRace(r, NewDriver(0.9), 300)
	if r.best == 0 || len(r.ghostPoses) == 0 {
		t.Fatalf("a valid lap should set the best time and record a ghost")
	}
}

func TestSectorTimesAddUpToTheLap(t *testing.T) {
	r := startRace(t, 2)
	driveRace(r, NewDriver(0.9), 300)
	var sum float64
	for _, s := range r.sectorNow {
		if s <= 5 {
			t.Fatalf("a sector of %.1f s is too short: %v", s, r.sectorNow)
		}
		sum += s
	}
	if math.Abs(sum-r.last) > 0.05 {
		t.Fatalf("sectors %v add to %.2f but the lap was %.2f", r.sectorNow, sum, r.last)
	}
}

func TestDeltaIsNearZeroWhenRepeatingTheBestLap(t *testing.T) {
	r := startRace(t, 3)
	d := NewDriver(0.9)
	var worst float64
	for tm := 0.0; tm < 400 && r.Phase() != PhaseFinished; tm += frame {
		r.Step(frame, d.Drive(r.Track, r.Car))
		v := r.View()
		if r.lap == 3 && v.HasDelta {
			worst = math.Max(worst, math.Abs(v.Delta))
		}
	}
	if r.lap != 3 {
		t.Fatalf("race did not reach the third lap")
	}
	if worst > 2.5 {
		t.Fatalf("two flying laps by the same driver differ by up to %.2f s", worst)
	}
}

func TestSlowerLapsAreAheadInTheDeltaOnlyWhenFaster(t *testing.T) {
	r := startRace(t, 2)
	d := NewDriver(0.9)
	slow := NewDriver(0.5)
	// first lap quick, second lap with a more timid driver
	var lateDelta float64
	for tm := 0.0; tm < 500 && r.Phase() != PhaseFinished; tm += frame {
		drv := d
		if r.lap == 2 {
			drv = slow
		}
		r.Step(frame, drv.Drive(r.Track, r.Car))
		v := r.View()
		if r.lap == 2 && v.HasDelta {
			lateDelta = v.Delta
		}
	}
	if lateDelta < 2 {
		t.Fatalf("a timid second lap should fall behind the best lap, delta %.2f", lateDelta)
	}
}

func TestLeavingTheTrackDoesNotVoidTheLap(t *testing.T) {
	r := startRace(t, 2)
	d := NewDriver(0.9)
	for tm := 0.0; tm < 200 && r.Phase() != PhaseFinished; tm += frame {
		in := d.Drive(r.Track, r.Car)
		if r.lap == 1 && r.dist > 600 && r.dist < 750 { // drive straight over the grass
			in.Steer = 0
		}
		r.Step(frame, in)
		for _, e := range r.View().Events {
			if e.Kind == "cut" {
				t.Fatalf("running wide is no longer an event")
			}
		}
		if r.lap == 2 {
			break
		}
	}
	if r.best == 0 || len(r.ghostPoses) == 0 {
		t.Fatalf("a lap with an off-track excursion still counts: best=%.2f", r.best)
	}
}

func TestTheBarrierKeepsTheCarOnTheMap(t *testing.T) {
	r := startRace(t, 1)
	for i := 0; i < 60*40; i++ {
		r.Step(frame, Controls{Throttle: 1, Steer: 0.3})
		if math.Abs(r.Track.Project(r.Car.Pos, -1).Lateral) > r.Track.WallDist()+0.5 {
			t.Fatalf("the car left the circuit at step %d", i)
		}
	}
}

func TestTheViewCarriesWhatThePageNeeds(t *testing.T) {
	r := startRace(t, 3)
	r.Step(frame, Controls{Throttle: 1})
	v := r.View()
	if v.Phase != PhaseRacing || v.Laps != 3 || v.Lap != 1 {
		t.Fatalf("bad view %+v", v)
	}
	if len(v.Sectors) != 3 || len(v.BestSec) != 3 {
		t.Fatalf("expected three sectors")
	}
	if tv := r.TrackView(); len(tv.Points) != 2*len(r.Track.Pts) || tv.HalfWidth != r.Track.HalfWidth || tv.Wall <= tv.HalfWidth {
		t.Fatalf("bad track view")
	}
}

func TestTheRaceIsDeterministic(t *testing.T) {
	a, b := startRace(t, 1), startRace(t, 1)
	da, db := NewDriver(0.9), NewDriver(0.9)
	for i := 0; i < 60*30; i++ {
		a.Step(frame, da.Drive(a.Track, a.Car))
		b.Step(frame, db.Drive(b.Track, b.Car))
	}
	if a.Car.Pos != b.Car.Pos || a.dist != b.dist {
		t.Fatalf("two identical races differ")
	}
}

func TestTheWholeBodyStaysInsideTheBarrier(t *testing.T) {
	r := startRace(t, 1)
	worst := 0.0
	for tm := 0.0; tm < 25; tm += frame {
		r.Step(frame, Controls{Throttle: 1, Steer: -0.4}) // drive into the right-hand wall at an angle
		pr := r.Track.Project(r.Car.Pos, -1)
		fwd := fromAngle(r.Car.Heading)
		reach := carHalfLength*math.Abs(fwd.Dot(pr.Tan.Left())) + carHalfWidth*math.Abs(fwd.Dot(pr.Tan))
		if e := math.Abs(pr.Lateral) + reach - r.Track.WallDist(); e > worst {
			worst = e
		}
	}
	if worst > 0.2 {
		t.Fatalf("a corner of the car went %.2f m into the barrier", worst)
	}
}
