package sim

import "fmt"

// CarSpec is one car in the menu.
type CarSpec struct {
	ID     string
	Name   string
	Blurb  string
	Params Params
}

// Cars lists the cars in the menu: a rear-engine sports coupe, a heavy electric sedan with
// hypercar acceleration and an electric GT. All are invented: the numbers describe a kind of
// car, not a particular model. The first one is the default.
func Cars() []CarSpec {
	return []CarSpec{
		{"rear", "Rear-engine Sport", "A classic rear-engined coupe: huge traction, a light nose, and a tail that swings if you lift mid-corner.", RearEngineParams()},
		{"ev", "Electric Sedan", "A heavy four-door with hypercar acceleration: all-wheel drive, one speed, silent punch.", ElectricSedanParams()},
		{"evgt", "Electric GT", "A quick all-wheel-drive electric sports saloon: strong launches, composed in the corners.", ElectricGTParams()},
		{"rally", "Rally Special", "A compact all-wheel-drive rally car on a raised suspension: it keeps its grip where the road is loose and loves gravel.", RallyParams()},
	}
}

// RallyParams: about 1300 kg and 235 kW, all-wheel drive on long-travel suspension and
// rough-road tyres. On tarmac it is a little behind the road cars; on gravel it loses only a
// fifth of the penalty the others do.
func RallyParams() Params {
	return Params{
		Name: "Rally special", TopSpeed: 60, ShiftSpeeds: []float64{12, 22, 33, 44, 53}, AWD: 0.5, LooseGrip: 0.8, // six gears
		RPMLow: 3200, RPMHigh: 7400, WearRate: 2.6e-8, YawDamp: 5200, BrakeDecel: 6.8, PlanGrip: 0.72,
		Mass: 1300, Iz: 2100, A: 1.2, B: 1.35, CgHeight: 0.56,
		Cf: 92000, Cr: 105000, Mu: 1.45, Power: 235e3,
		Drag: 0.46, Down: 0.05, FrontShare: 0.45, BrakeBias: 0.62,
		DragDRS: 1, DownDRS: 1, RollRes: 14, ReverseSpeed: 12, ReverseAccel: 3.2,
	}
}

// OtherCars are the cars that used to be in the menu. They stay as extremes for the tests
// (a light and underpowered hatch, a tail-happy muscle car, a downforce supercar) and as
// the GT coupe that DefaultParams describes.
func OtherCars() []CarSpec {
	return []CarSpec{
		{"gt", "GT Coupe", "Balanced and forgiving.", DefaultParams()},
		{"hatch", "Hot Hatch", "Light and nimble, but short of power on the straights.", HatchParams()},
		{"muscle", "Muscle", "Huge power, heavy, and a tail that likes to step out.", MuscleParams()},
		{"super", "Supercar", "Fast and glued to the road, with grip to match the speed.", SuperParams()},
	}
}

// CarByID finds a car by its menu id.
func CarByID(id string) (CarSpec, error) {
	for _, c := range append(Cars(), OtherCars()...) {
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

// RearEngineParams: about 1450 kg with the engine behind the rear axle, so most of the weight
// sits on the driven wheels. It pulls out of corners hard and turns in eagerly, and the light
// front end is what makes it understeer on the brakes and swing its tail when the throttle is lifted.
func RearEngineParams() Params {
	return Params{
		Name: "Rear-engine sport", TopSpeed: 88, ShiftSpeeds: []float64{17, 29, 42, 55, 69, 79}, // seven gears
		RPMLow: 3200, RPMHigh: 7800, WearRate: 2.8e-8, YawDamp: 6200, BrakeDecel: 6.4, PlanGrip: 0.66,
		Mass: 1450, Iz: 2300, A: 1.5, B: 1.2, CgHeight: 0.46,
		Cf: 95000, Cr: 160000, Mu: 1.35, Power: 385e3,
		Drag: 0.46, Down: 0.14, FrontShare: 0.38, BrakeBias: 0.66,
		DragDRS: 1, DownDRS: 1, RollRes: 12, ReverseSpeed: 12, ReverseAccel: 3.3,
	}
}

// ElectricSedanParams: about 2150 kg and 760 kW through all four wheels, one speed. It is
// the quickest car off the line in the game and the heaviest in the corners.
func ElectricSedanParams() Params {
	return Params{
		Name: "Electric sedan", TopSpeed: 88, ShiftSpeeds: nil, Electric: true, AWD: 0.5,
		RPMLow: 800, RPMHigh: 16000, WearRate: 3.2e-8, YawDamp: 8500, BrakeDecel: 3.6, PlanGrip: 0.4,
		Mass: 2150, Iz: 4300, A: 1.5, B: 1.5, CgHeight: 0.5,
		Cf: 165000, Cr: 175000, Mu: 1.3, Power: 760e3,
		Drag: 0.5, Down: 0.06, FrontShare: 0.4, BrakeBias: 0.6,
		DragDRS: 1, DownDRS: 1, RollRes: 15, ReverseSpeed: 12, ReverseAccel: 3.2,
	}
}

// ElectricGTParams: about 1950 kg and 500 kW, all-wheel drive, a lower top speed and a
// well balanced chassis.
func ElectricGTParams() Params {
	return Params{
		Name: "Electric GT", TopSpeed: 74, ShiftSpeeds: nil, Electric: true, AWD: 0.45,
		RPMLow: 800, RPMHigh: 15000, WearRate: 2.8e-8, YawDamp: 7500, BrakeDecel: 4.0, PlanGrip: 0.45,
		Mass: 1950, Iz: 3500, A: 1.42, B: 1.43, CgHeight: 0.46,
		Cf: 150000, Cr: 158000, Mu: 1.35, Power: 500e3,
		Drag: 0.46, Down: 0.1, FrontShare: 0.4, BrakeBias: 0.6,
		DragDRS: 1, DownDRS: 1, RollRes: 14, ReverseSpeed: 12, ReverseAccel: 3.2,
	}
}
