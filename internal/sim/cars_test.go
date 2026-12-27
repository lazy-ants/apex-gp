package sim

import (
	"math"
	"testing"
)

// allCars is every car the physics is checked with: the menu and the older extremes.
func allCars() []CarSpec { return append(Cars(), OtherCars()...) }

func TestEveryCarHasADistinctCharacter(t *testing.T) {
	cars := allCars()
	menu := Cars()
	if len(menu) != 3 || menu[0].ID != "rear" || menu[1].ID != "ev" || menu[2].ID != "evgt" {
		t.Fatalf("the menu offers the rear-engine sport, the two electric cars, got %v", menu)
	}
	seen := map[string]bool{}
	for _, c := range cars {
		if seen[c.ID] || c.Name == "" || c.Blurb == "" {
			t.Fatalf("car %q: ids are unique and every car has a name and a blurb", c.ID)
		}
		seen[c.ID] = true
		if got, err := CarByID(c.ID); err != nil || got.Name != c.Name {
			t.Fatalf("CarByID(%q) = %v, %v", c.ID, got.Name, err)
		}
	}
	if _, err := CarByID("nope"); err == nil {
		t.Fatal("an unknown id is an error")
	}
}

func TestEveryCarAccelerationAndTopSpeedAreBelievable(t *testing.T) {
	want := map[string][4]float64{ // 0-100 min/max seconds, top speed min/max km/h
		"gt":     {3.0, 4.8, 285, 325},
		"hatch":  {4.8, 8.5, 205, 240},
		"muscle": {3.0, 4.8, 255, 305},
		"rear":   {2.8, 4.6, 270, 320},
		"ev":     {1.9, 3.0, 290, 325},
		"evgt":   {2.4, 3.8, 240, 275},
		"super":  {2.2, 3.4, 320, 365},
	}
	for _, spec := range allCars() {
		w := want[spec.ID]
		c := NewCar(spec.Params, Vec{}, 0)
		var t100 float64
		for i := 0; i < 240*60; i++ {
			c.Step(1.0/240, Controls{Throttle: 1}, OnTrack)
			if t100 == 0 && c.Vx >= 100/3.6 {
				t100 = float64(i) / 240
			}
		}
		top := c.Vx * 3.6
		if t100 < w[0] || t100 > w[1] {
			t.Errorf("%s: 0-100 km/h in %.1f s, want %.1f to %.1f", spec.ID, t100, w[0], w[1])
		}
		if top < w[2] || top > w[3] {
			t.Errorf("%s: top speed %.0f km/h, want %.0f to %.0f", spec.ID, top, w[2], w[3])
		}
	}
}

func TestEveryCarBrakesAndCornersWithinHumanLimits(t *testing.T) {
	for _, spec := range allCars() {
		c := NewCar(spec.Params, Vec{}, 0)
		c.Vx = 200 / 3.6
		dist := 0.0
		for i := 0; i < 240*20 && c.Vx > 0.2; i++ {
			c.Step(1.0/240, Controls{Brake: 1}, OnTrack)
			dist += c.Vx / 240
		}
		if dist < 90 || dist > 190 {
			t.Errorf("%s: 200 km/h to a stop in %.0f m", spec.ID, dist)
		}
		d := NewCar(spec.Params, Vec{}, 0)
		d.Vx = 25
		peak := 0.0
		for i := 0; i < 240*4; i++ {
			d.Step(1.0/240, Controls{Steer: 1, Throttle: 0.4}, OnTrack)
			peak = math.Max(peak, math.Abs(d.AccY))
		}
		if g := peak / gravity; g < 0.8 || g > 2.1 {
			t.Errorf("%s: %.2f g in a steady corner", spec.ID, g)
		}
	}
}

func TestEveryCarLapsACircuit(t *testing.T) {
	c, err := CircuitByID("apex")
	if err != nil {
		t.Fatal(err)
	}
	for _, spec := range allCars() {
		r := NewRaceWith(c.Build(), 1, 1, spec.Params)
		d := NewDriver(0.9)
		r.Begin()
		for i := 0; i < 60*400 && r.Phase() != PhaseFinished; i++ {
			in := Controls{}
			if r.Phase() == PhaseRacing {
				in = d.Drive(r.Track, r.Car)
			}
			r.Step(1.0/60, in)
		}
		if v := r.View(); r.Phase() != PhaseFinished || v.Best <= 0 {
			t.Errorf("%s: the built-in driver did not set a valid lap (best %.1f)", spec.ID, v.Best)
		} else {
			t.Logf("%s: %.1f s", spec.ID, v.Best)
		}
	}
}

func TestSlowerCarsTakeLongerAround(t *testing.T) {
	lap := func(id string) float64 {
		spec, _ := CarByID(id)
		c, _ := CircuitByID("apex")
		r := NewRaceWith(c.Build(), 1, 1, spec.Params)
		d := NewDriver(0.9)
		r.Begin()
		for i := 0; i < 60*400 && r.Phase() != PhaseFinished; i++ {
			in := Controls{}
			if r.Phase() == PhaseRacing {
				in = d.Drive(r.Track, r.Car)
			}
			r.Step(1.0/60, in)
		}
		return r.View().Best
	}
	if h, s := lap("hatch"), lap("super"); !(s < h) {
		t.Fatalf("the supercar (%.1f s) must lap faster than the hot hatch (%.1f s)", s, h)
	}
}

func TestSteeringWhileLaunchingStillMoves(t *testing.T) {
	for _, spec := range allCars() {
		c := NewCar(spec.Params, Vec{}, 0)
		run(c, 3, Controls{Throttle: 1, Steer: 1}, OnTrack)
		if c.Vx < 8 {
			t.Errorf("%s: full lock and full throttle from rest reached only %.1f m/s in three seconds", spec.ID, c.Vx)
		}
	}
}

func TestAllWheelDriveLaunchesHarderThanRearDrive(t *testing.T) {
	rwd := EVLikeRWD()
	awd := EVLikeRWD()
	awd.AWD = 0.5
	time100 := func(p Params) float64 {
		c := NewCar(p, Vec{}, 0)
		for i := 0; i < 240*20; i++ {
			c.Step(1.0/240, Controls{Throttle: 1}, OnTrack)
			if c.Vx >= 100/3.6 {
				return float64(i) / 240
			}
		}
		return 20
	}
	if r, a := time100(rwd), time100(awd); a >= r*0.85 {
		t.Fatalf("with the same power, all-wheel drive should get off the line clearly faster: %.2f s against %.2f s", a, r)
	}
}

// EVLikeRWD is the electric sedan with its drive moved to the rear axle, for comparing drivelines.
func EVLikeRWD() Params {
	p := ElectricSedanParams()
	p.AWD = 0
	return p
}

func TestElectricCarsHaveOneSpeedAndShowARange(t *testing.T) {
	for _, id := range []string{"ev", "evgt"} {
		spec, _ := CarByID(id)
		if !spec.Params.Electric || len(spec.Params.ShiftSpeeds) != 0 {
			t.Errorf("%s: an electric car has one speed", id)
		}
		c := NewCar(spec.Params, Vec{}, 0)
		run(c, 8, Controls{Throttle: 1}, OnTrack)
		if c.Gear != 1 || c.RPM < spec.Params.RPMLow || c.RPM > spec.Params.RPMHigh+1 {
			t.Errorf("%s: gear %d, motor speed %.0f outside %.0f..%.0f", id, c.Gear, c.RPM, spec.Params.RPMLow, spec.Params.RPMHigh)
		}
	}
}

func TestAWetRoadIsSlowerToStopAndTheDriverAllowsForIt(t *testing.T) {
	stop := func(wet float64) float64 {
		c := NewCar(RearEngineParams(), Vec{}, 0)
		c.Wet = wet
		c.Vx = 60
		d := 0.0
		for i := 0; i < 240*20 && c.Vx > 0.5; i++ {
			c.Step(1.0/240, Controls{Brake: 1}, OnTrack)
			d += c.Vx / 240
		}
		return d
	}
	dry, wet := stop(0), stop(1)
	if wet < dry*1.2 {
		t.Fatalf("braking on a wet road should take clearly longer: %.0f m dry, %.0f m wet", dry, wet)
	}
	for _, id := range []string{"apex", "monza", "interlagos"} {
		if c, err := CircuitByID(id); err == nil {
			r := NewRaceWith(c.Build(), 3, 1, RearEngineParams())
			r.Car.Wet = 1
			r.Begin()
			driveRace(r, NewDriver(0.9), 400)
			if r.Phase() != PhaseFinished || r.best == 0 {
				t.Errorf("%s: the built-in driver should still finish a lap in the wet", id)
			}
		}
	}
}

// Holding the throttle must not stop the car turning: with the wheel at full lock and the speed held by
// the throttle, every car in the menu reaches about a g of cornering, at every speed from a crawl to the top.
func TestFullLockWithTheThrottleDownStillTurnsTheCar(t *testing.T) {
	for _, spec := range Cars() {
		for _, v0 := range []float64{10, 20, 30, 45, 60} {
			c := NewCar(spec.Params, Vec{}, 0)
			c.Vx = v0
			var ay float64
			for i := 0; i < 240*4; i++ {
				thr := math.Min(1, math.Max(0, (v0-c.Vx)/3+0.1))
				c.Step(1.0/240, Controls{Steer: 1, Throttle: thr}, OnTrack)
				if a := math.Abs(c.Yaw) * c.Speed(); i > 240 && a > ay {
					ay = a
				}
			}
			if ay < 8.5 {
				t.Errorf("%s at %.0f m/s: full lock with the throttle down gives only %.1f m/s² of cornering", spec.ID, v0, ay)
			}
		}
	}
	// From a standstill, with the throttle flat, the car must swing round, not plough straight on.
	for _, spec := range Cars() {
		c := NewCar(spec.Params, Vec{}, 0)
		for i := 0; i < 240*2; i++ {
			c.Step(1.0/240, Controls{Steer: 1, Throttle: 1}, OnTrack)
		}
		if c.Heading < 0.35 {
			t.Errorf("%s: two seconds of full throttle and full lock from rest turned the car by only %.0f°", spec.ID, c.Heading*180/math.Pi)
		}
	}
}
