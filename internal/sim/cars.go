package sim

import "fmt"

// CarSpec is one car in the menu.
type CarSpec struct {
	ID     string
	Name   string
	Blurb  string
	Params Params
}

// Cars lists the cars to choose from. All of them are invented: the numbers describe
// a kind of car (a grand tourer, a hot hatch, a muscle car, a mid-engined supercar),
// not a particular model. The first one is the default.
func Cars() []CarSpec {
	return []CarSpec{
		{"gt", "GT Coupe", "Balanced and forgiving. A good first car.", DefaultParams()},
		{"hatch", "Hot Hatch", "Light and nimble, but short of power on the straights.", HatchParams()},
		{"muscle", "Muscle", "Huge power, heavy, and a tail that likes to step out.", MuscleParams()},
		{"super", "Supercar", "Fast and glued to the road, with grip to match the speed.", SuperParams()},
	}
}

// CarByID finds a car by its menu id.
func CarByID(id string) (CarSpec, error) {
	for _, c := range Cars() {
		if c.ID == id {
			return c, nil
		}
	}
	return CarSpec{}, fmt.Errorf("unknown car %q", id)
}

// HatchParams: about 1150 kg and 200 kW with a short wheelbase and little downforce.
func HatchParams() Params {
	return Params{
		Name: "Hot hatch", TopSpeed: 62, ShiftSpeeds: []float64{13, 23, 34, 46}, // five gears
		RPMLow: 3000, RPMHigh: 7000, WearRate: 2.5e-8, YawDamp: 4500, BrakeDecel: 6.3, PlanGrip: 0.7,
		Mass: 1150, Iz: 1700, A: 1.15, B: 1.3, CgHeight: 0.52,
		Cf: 85000, Cr: 100000, Mu: 1.25, Power: 115e3,
		Drag: 0.42, Down: 0.04, FrontShare: 0.4, BrakeBias: 0.64,
		DragDRS: 1, DownDRS: 1, RollRes: 10, ReverseSpeed: 12, ReverseAccel: 3.2,
	}
}

// MuscleParams: about 1750 kg and 520 kW, rear tyres that give up before the front ones.
func MuscleParams() Params {
	return Params{
		Name: "Muscle", TopSpeed: 82, ShiftSpeeds: []float64{18, 30, 43, 57, 70},
		RPMLow: 2800, RPMHigh: 6600, WearRate: 3e-8, YawDamp: 7500, BrakeDecel: 4.2, PlanGrip: 0.6,
		Mass: 1750, Iz: 3400, A: 1.45, B: 1.35, CgHeight: 0.55,
		Cf: 128000, Cr: 136000, Mu: 1.2, Power: 520e3,
		Drag: 0.58, Down: 0.06, FrontShare: 0.4, BrakeBias: 0.64,
		DragDRS: 1, DownDRS: 1, RollRes: 14, ReverseSpeed: 12, ReverseAccel: 3.0,
	}
}

// SuperParams: about 1250 kg and 560 kW with real downforce and sticky tyres.
func SuperParams() Params {
	return Params{
		Name: "Supercar", TopSpeed: 95, ShiftSpeeds: []float64{19, 32, 46, 60, 74, 85}, // seven gears
		RPMLow: 4500, RPMHigh: 8800, WearRate: 3e-8, YawDamp: 5500, BrakeDecel: 7.6, PlanGrip: 0.72,
		Mass: 1250, Iz: 1900, A: 1.25, B: 1.4, CgHeight: 0.42,
		Cf: 125000, Cr: 160000, Mu: 1.5, Power: 560e3,
		Drag: 0.46, Down: 0.5, FrontShare: 0.42, BrakeBias: 0.6,
		DragDRS: 1, DownDRS: 1, RollRes: 12, ReverseSpeed: 12, ReverseAccel: 3.4,
	}
}
