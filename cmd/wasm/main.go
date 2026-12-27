//go:build js && wasm

// Command wasm exposes the race to the page. The page calls newRace(seed, laps, circuit),
// track() once, begin() to start the lights and step(dt, steer, throttle, brake,
// drs) once per frame; step returns the view as JSON.
package main

import (
	"encoding/json"
	"syscall/js"

	"github.com/lazy-ants/apex-gp/internal/sim"
)

func main() {
	var race *sim.Race
	var driver *sim.Driver // when set, it drives instead of the player

	js.Global().Set("newRace", js.FuncOf(func(_ js.Value, args []js.Value) any {
		t := sim.NewCircuit()
		if len(args) > 2 && args[2].Type() == js.TypeString {
			if c, err := sim.CircuitByID(args[2].String()); err == nil {
				t = c.Build()
			}
		}
		p := sim.DefaultParams()
		if len(args) > 3 && args[3].Type() == js.TypeString {
			if c, err := sim.CarByID(args[3].String()); err == nil {
				p = c.Params
			}
		}
		race = sim.NewRaceWith(t, uint64(args[0].Float()), args[1].Int(), p)
		if len(args) > 4 && args[4].Type() == js.TypeNumber {
			race.AddRivals(rivalSpecs(args[3], args[4].Int()))
			if len(args) > 5 && args[5].Type() == js.TypeNumber {
				race.SetRivalPace(args[5].Int())
			}
		}
		return nil
	}))
	// setWet(true) makes the road wet: less grip, longer braking.
	js.Global().Set("setWet", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if race != nil && len(args) > 0 {
			if args[0].Bool() {
				race.SetWet(1)
			} else {
				race.SetWet(0)
			}
		}
		return nil
	}))
	// circuits() lists the tracks for the menu.
	js.Global().Set("circuits", js.FuncOf(func(_ js.Value, _ []js.Value) any {
		type item struct {
			ID       string `json:"id"`
			Name     string `json:"name"`
			Inspired string `json:"inspired"`
			Gravel   bool   `json:"gravel"`
		}
		var list []item
		for _, c := range sim.Circuits() {
			list = append(list, item{c.ID, c.Name, c.Inspired, c.Gravel})
		}
		return marshal(list)
	}))
	// cars() lists the cars for the menu.
	js.Global().Set("cars", js.FuncOf(func(_ js.Value, _ []js.Value) any {
		type item struct {
			ID       string  `json:"id"`
			Name     string  `json:"name"`
			Blurb    string  `json:"blurb"`
			Gears    int     `json:"gears"`
			Electric bool    `json:"electric"`
			RPMLow   float64 `json:"rpmLow"`
			RPMHigh  float64 `json:"rpmHigh"`
		}
		var list []item
		for _, c := range sim.Cars() {
			list = append(list, item{c.ID, c.Name, c.Blurb, len(c.Params.ShiftSpeeds) + 1, c.Params.Electric, c.Params.RPMLow, c.Params.RPMHigh})
		}
		return marshal(list)
	}))
	js.Global().Set("track", js.FuncOf(func(_ js.Value, _ []js.Value) any {
		if race == nil {
			return "{}"
		}
		return marshal(race.TrackView())
	}))
	js.Global().Set("begin", js.FuncOf(func(_ js.Value, _ []js.Value) any {
		if race != nil {
			race.Begin()
		}
		return nil
	}))
	// bestLap() is the best lap of this race as JSON, or "" before there is one. loadBestLap(json)
	// makes a saved lap the one to beat, and says whether it fitted this circuit.
	js.Global().Set("bestLap", js.FuncOf(func(_ js.Value, _ []js.Value) any {
		if race == nil {
			return ""
		}
		if b, ok := race.BestLap(); ok {
			return marshal(b)
		}
		return ""
	}))
	js.Global().Set("loadBestLap", js.FuncOf(func(_ js.Value, args []js.Value) any {
		var b sim.BestLap
		if race == nil || json.Unmarshal([]byte(args[0].String()), &b) != nil {
			return false
		}
		return race.LoadBestLap(b) == nil
	}))
	js.Global().Set("setAssist", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if race != nil {
			race.Car.Assist = args[0].Bool()
		}
		return nil
	}))
	// autopilot(true) lets the built-in driver race, for demos and tests of the page.
	js.Global().Set("autopilot", js.FuncOf(func(_ js.Value, args []js.Value) any {
		driver = nil
		if args[0].Bool() {
			driver = sim.NewDriver(0.9)
		}
		return nil
	}))
	js.Global().Set("step", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if race == nil {
			return "{}"
		}
		in := sim.Controls{Steer: args[1].Float(), Throttle: args[2].Float(), Brake: args[3].Float(), Handbrake: args[4].Bool(), Reverse: len(args) > 5 && args[5].Bool()}
		if driver != nil && race.Phase() != sim.PhaseReady {
			if race.Phase() == sim.PhaseCountdown {
				in = sim.Controls{} // the driver waits for the lights like everybody else
			} else {
				in = driver.Drive(race.Track, race.Car)
			}
		}
		race.Step(args[0].Float(), in)
		return marshal(race.View())
	}))

	js.Global().Call("onGameReady")
	select {} // keep the runtime alive for the callbacks above
}

// rivalSpecs picks the cars of n rivals: the menu's cars in turn, starting with the one after
// the player's, so the field is not all the same car.
func rivalSpecs(player js.Value, n int) []sim.CarSpec {
	menu := sim.Cars()
	start := 0
	if player.Type() == js.TypeString {
		for i, c := range menu {
			if c.ID == player.String() {
				start = i + 1
			}
		}
	}
	var out []sim.CarSpec
	for i := 0; i < n && i < 4; i++ {
		out = append(out, menu[(start+i)%len(menu)])
	}
	return out
}

func marshal(v any) string {
	out, err := json.Marshal(v)
	if err != nil {
		return "{}"
	}
	return string(out)
}
