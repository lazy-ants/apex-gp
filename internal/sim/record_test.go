package sim

import (
	"encoding/json"
	"testing"
)

func lapRace(t *testing.T, circuit string) (*Race, BestLap) {
	t.Helper()
	c, err := CircuitByID(circuit)
	if err != nil {
		t.Fatal(err)
	}
	r := NewRaceOn(c.Build(), 1, 1)
	d := NewDriver(0.9)
	r.Begin()
	for i := 0; i < 60*400 && r.Phase() != PhaseFinished; i++ {
		in := Controls{}
		if r.Phase() == PhaseRacing {
			in = d.Drive(r.Track, r.Car)
		}
		r.Step(1.0/60, in)
	}
	b, ok := r.BestLap()
	if !ok {
		t.Fatal("a finished valid lap must leave a best lap")
	}
	return r, b
}

func TestBestLapSurvivesAJSONRoundTrip(t *testing.T) {
	r, b := lapRace(t, "apex")
	raw, err := json.Marshal(b)
	if err != nil {
		t.Fatal(err)
	}
	if len(raw) > 400_000 {
		t.Fatalf("a saved lap is %d bytes: too big for local storage", len(raw))
	}
	var back BestLap
	if err := json.Unmarshal(raw, &back); err != nil {
		t.Fatal(err)
	}
	c, _ := CircuitByID("apex")
	next := NewRaceOn(c.Build(), 2, 1)
	if err := next.LoadBestLap(back); err != nil {
		t.Fatal(err)
	}
	if v := next.View(); v.Best != r.View().Best {
		t.Fatalf("the loaded record is the best lap: %.3f against %.3f", v.Best, r.View().Best)
	}
	// Racing against it: the ghost appears and the delta is measured against it.
	next.Begin()
	for i := 0; i < 60*12 && next.Phase() != PhaseRacing; i++ {
		next.Step(1.0/60, Controls{})
	}
	for i := 0; i < 60*5; i++ {
		next.Step(1.0/60, Controls{Throttle: 1})
	}
	v := next.View()
	if v.Ghost == nil || !v.HasDelta {
		t.Fatalf("the ghost and the delta should be there: ghost %v delta %v", v.Ghost, v.HasDelta)
	}
}

func TestBeatingALoadedRecordReplacesIt(t *testing.T) {
	_, slow := lapRace(t, "apex")
	slow.Time += 20 // pretend the saved lap was slower, with the ghost standing still at the end
	last := slow.Poses[len(slow.Poses)-3:]
	for i := 0; i < 20*int(ghostRate); i++ {
		slow.Poses = append(slow.Poses, last...)
	}
	for i := range slow.Trace {
		slow.Trace[i] += 20 * float64(i) / float64(len(slow.Trace)-1)
	}
	c, _ := CircuitByID("apex")
	r := NewRaceOn(c.Build(), 3, 1)
	if err := r.LoadBestLap(slow); err != nil {
		t.Fatal(err)
	}
	d := NewDriver(0.9)
	r.Begin()
	best := false
	for i := 0; i < 60*400 && r.Phase() != PhaseFinished; i++ {
		in := Controls{}
		if r.Phase() == PhaseRacing {
			in = d.Drive(r.Track, r.Car)
		}
		r.Step(1.0/60, in)
		for _, e := range r.events {
			best = best || e.Kind == "best"
		}
	}
	if !best || r.View().Best >= slow.Time {
		t.Fatalf("a faster lap must become the new best: best %.2f against saved %.2f", r.View().Best, slow.Time)
	}
}

func TestBadRecordsAreRefused(t *testing.T) {
	_, good := lapRace(t, "apex")
	apex, _ := CircuitByID("apex")
	monza, _ := CircuitByID("monza")
	clone := func() BestLap {
		b := good
		b.Trace = append([]float64(nil), good.Trace...)
		b.Poses = append([]int32(nil), good.Poses...)
		return b
	}
	cases := map[string]func(*BestLap){
		"a nonsense time":         func(b *BestLap) { b.Time = 3 },
		"a damaged trace":         func(b *BestLap) { b.Trace[5] = b.Trace[4] - 1 },
		"a trace that ends off":   func(b *BestLap) { b.Trace[len(b.Trace)-1] += 5 },
		"poses of a wrong length": func(b *BestLap) { b.Poses = b.Poses[:len(b.Poses)-1] },
		"a ghost off the circuit": func(b *BestLap) { b.Poses[0] += 500000 },
		"no poses":                func(b *BestLap) { b.Poses = nil },
	}
	for name, mutate := range cases {
		b := clone()
		mutate(&b)
		if err := NewRaceOn(apex.Build(), 1, 1).LoadBestLap(b); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
	if err := NewRaceOn(monza.Build(), 1, 1).LoadBestLap(good); err == nil {
		t.Error("a record from another circuit was accepted")
	}
	started := NewRaceOn(apex.Build(), 1, 1)
	started.Begin()
	if err := started.LoadBestLap(good); err == nil {
		t.Error("a record was loaded after the race began")
	}
}
