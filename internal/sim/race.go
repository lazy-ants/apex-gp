package sim

import (
	"math"
	"math/rand/v2"
)

// Phase is where the race is.
type Phase string

const (
	PhaseReady     Phase = "ready"     // on the grid, waiting for the player
	PhaseCountdown Phase = "countdown" // the five red lights
	PhaseRacing    Phase = "racing"
	PhaseFinished  Phase = "finished"
)

const (
	sectors      = 3
	traceStep    = 10.0 // metres between the points of the best lap's time trace
	ghostRate    = 30.0 // poses per second of the recorded lap
	jumpPenalty  = 5.0  // seconds
	reverseDelay = 0.35 // seconds of brake at a standstill before reverse engages

	driftMinSpeed = 10.0 // m/s
	driftMinAngle = 0.17 // rad, about ten degrees
	driftMinTime  = 0.8  // s a slide must last to score
	driftGrace    = 0.45 // s of straight running that still keeps a combo alive
	gridDistance  = 14.0 // the car starts this far before the line
)

// Pose is where a car was.
type Pose struct {
	X float32 `json:"x"`
	Y float32 `json:"y"`
	H float32 `json:"h"`
	Z float32 `json:"z,omitempty"` // height; absent in laps recorded before there were ramps
}

// Event is something that happened during a step. The page turns events into
// sounds and messages.
type Event struct {
	Kind  string  `json:"kind"` // lights, go, jump (a jump start), land (seconds in the air), lap, best, sector, cut, wall, finish
	Value float64 `json:"value,omitempty"`
}

// Race is one session: a car on the circuit and the clock around it.
// cruiseSpeed is the pace, in m/s, at which cars roll on after the finish.
const cruiseSpeed = 38.0

type Race struct {
	Track *Track
	Car   *Car
	Laps  int

	rng                         *rand.Rand
	cool                        *Driver // takes the car on after the finish
	stopped                     float64 // seconds held at a standstill with the brake down
	driftNow, driftTotal        float64 // points of the slide in progress, and banked ones
	driftT, driftGap, driftMult float64
	phase                       Phase
	count                       float64 // seconds since the countdown began
	hold                        float64 // seconds the five lights stay on
	lights                      int
	clock                       float64 // seconds since the lights went out
	penalty                     float64
	hint                        int
	prevS                       float64
	dist                        float64 // distance covered, negative before the line
	lap                         int     // current lap, from 1
	lapStart                    float64
	events                      []Event

	last, best  float64
	lapTimes    []float64
	sectorStart float64
	sectorNow   [sectors]float64
	sectorBest  [sectors]float64
	sectorIdx   int
	lapTrace    []float64 // time at each traceStep metres of this lap
	bestTrace   []float64
	lapPoses    []Pose
	ghostPoses  []Pose
	lastDelta   float64

	Rivals    []*Rival // computer-driven cars on the same circuit
	raceT     float64  // seconds since the lights went out, for timing the rivals
	finishPos int      // the player's place, fixed when the race ends
}

// NewRace puts a car on the grid. The seed sets how long the lights stay on.
func NewRace(seed uint64, laps int) *Race { return NewRaceOn(NewCircuit(), seed, laps) }

// NewRaceOn is NewRace on a chosen track.
func NewRaceOn(t *Track, seed uint64, laps int) *Race {
	return NewRaceWith(t, seed, laps, DefaultParams())
}

// NewRaceWith starts a race with a chosen car.
func NewRaceWith(t *Track, seed uint64, laps int, p Params) *Race {
	r := &Race{Track: t, Laps: laps, rng: rand.New(rand.NewPCG(seed, 7)), phase: PhaseReady}
	start := t.Pts[0].Sub(t.Tan[0].Scale(gridDistance))
	r.Car = NewCar(p, start, math.Atan2(t.Tan[0].Y, t.Tan[0].X))
	r.Car.RoadGrip = t.Grip
	pr := t.Project(start, -1)
	r.hint = pr.Idx
	r.prevS = pr.S
	r.dist = -gridDistance
	r.lap = 1
	r.hold = 0.6 + 1.0*r.rng.Float64()
	return r
}

// Phase reports where the race is.
func (r *Race) Phase() Phase { return r.phase }

// Begin starts the countdown.
func (r *Race) Begin() {
	if r.phase == PhaseReady {
		r.phase = PhaseCountdown
	}
}

// Step advances the race by dt seconds.
func (r *Race) Step(dt float64, in Controls) {
	defer r.stepRivals(dt)
	switch r.phase {
	case PhaseReady:
		r.Car.Step(dt, Controls{Brake: 1}, OnTrack)
	case PhaseCountdown:
		r.countdown(dt, in)
	case PhaseRacing:
		r.drive(dt, in)
	case PhaseFinished:
		// No sudden stop on the line: the car drives on along the circuit by itself, at a cruising pace.
		if r.cool == nil {
			r.cool = &Driver{Skill: 0.9, hint: -1}
		}
		r.cool.Ease(dt, r.Car.Speed(), cruiseSpeed)
		r.drive(dt, r.cool.Drive(r.Track, r.Car))
	}
}

func (r *Race) countdown(dt float64, in Controls) {
	r.count += dt
	if lit := int(math.Min(math.Floor(r.count)+1, 5)); lit > r.lights {
		r.lights = lit
		r.emit("lights", float64(lit))
	}
	if in.Throttle > 0.3 && r.penalty == 0 {
		r.penalty = jumpPenalty
		r.emit("jump", jumpPenalty)
	}
	r.Car.Step(dt, Controls{Brake: 1, Steer: in.Steer}, OnTrack)
	if r.count >= 5+r.hold {
		r.phase = PhaseRacing
		r.lights = 0
		r.emit("go", 0)
	}
}

// surfaceAt is what the tyres run on at a distance from the centre line.
func (t *Track) surfaceAt(lateral float64) Surface {
	switch lat := math.Abs(lateral); {
	case lat > t.HalfWidth+kerbWidth:
		return OnGrass
	case lat > t.HalfWidth:
		return OnKerb
	}
	return OnTrack
}

func (r *Race) drive(dt float64, in Controls) {
	t := r.Track
	surface := t.surfaceAt(r.Car.Lateral)
	// Reverse is only ever asked for explicitly (in.Reverse, the "back" key): the plain brake
	// never selects it. Holding the request at a standstill engages it after a short pause,
	// so that braking to a halt does not slip straight into it.
	asked := in.Reverse
	if asked && in.Brake > 0.3 && in.Throttle < 0.1 && r.Car.Vx < 0.5 {
		r.stopped += dt
	} else if !asked || in.Brake < 0.05 || in.Throttle > 0.1 {
		r.stopped = 0
	}
	in.Reverse = asked && (r.stopped > reverseDelay || (r.Car.Reversing && in.Brake > 0.05 && in.Throttle < 0.1))
	r.Car.Step(dt, in, surface)
	r.updateDrift(dt)
	pr := t.Project(r.Car.Pos, r.hint)
	if v := r.Car.hitWall(pr, t.WallDist()); v > 0 {
		r.emit("wall", v)
		r.driftNow, r.driftT, r.driftGap, r.driftMult = 0, 0, 0, 0 // a hit ends the combo with nothing banked
		pr = t.Project(r.Car.Pos, pr.Idx)
	}
	r.hint = pr.Idx
	r.Car.Lateral = pr.Lateral
	if air := r.Car.rise(dt, t, pr); air >= minAirTime {
		r.emit("land", air)
	}
	if r.phase == PhaseFinished {
		return
	}
	prev := r.clock
	r.clock += dt

	// Distance covered, kept continuous across the line.
	d := pr.S - r.prevS
	switch {
	case d < -t.Length/2:
		d += t.Length
	case d > t.Length/2:
		d -= t.Length
	}
	r.prevS = pr.S
	before := r.dist
	r.dist += d

	r.record(dt)
	r.checkSectors(before, prev, dt)

	for r.dist >= float64(r.lap)*t.Length {
		frac := (r.dist - float64(r.lap)*t.Length) / math.Max(r.dist-before, 1e-9)
		r.finishLap(r.clock - frac*dt)
		if r.phase == PhaseFinished {
			return
		}
	}
}

// Drifting scores while the car travels well sideways at speed, on the track. The
// multiplier grows the longer the slide lasts; a short straight spell banks the
// points, and a wall or a cut loses them.
func (r *Race) updateDrift(dt float64) {
	c := r.Car
	angle := math.Abs(math.Atan2(c.Vy, math.Max(c.Vx, 0.1)))
	sliding := c.Vx > driftMinSpeed && angle > driftMinAngle && c.Surf != OnGrass && !c.Airborne
	if sliding {
		r.driftT += dt
		r.driftGap = 0
		r.driftMult = 1 + math.Floor(r.driftT/2)*0.5
		r.driftNow += c.Vx * math.Min(angle, 0.9) * dt * 10 * r.driftMult
		return
	}
	if r.driftNow == 0 {
		return
	}
	if r.driftGap += dt; r.driftGap > driftGrace {
		r.bankDrift()
	}
}

func (r *Race) bankDrift() {
	if r.driftT >= driftMinTime {
		r.driftTotal += r.driftNow
		r.emit("drift", math.Round(r.driftNow))
	}
	r.driftNow, r.driftT, r.driftGap, r.driftMult = 0, 0, 0, 0
}

func (r *Race) record(dt float64) {
	lapDist := r.dist - float64(r.lap-1)*r.Track.Length
	if lapDist < 0 {
		lapDist = 0
	}
	for float64(len(r.lapTrace))*traceStep <= lapDist {
		r.lapTrace = append(r.lapTrace, r.clock-r.lapStart)
	}
	for float64(len(r.lapPoses))/ghostRate <= r.clock-r.lapStart {
		r.lapPoses = append(r.lapPoses, Pose{float32(r.Car.Pos.X), float32(r.Car.Pos.Y), float32(r.Car.Heading), float32(r.Car.Z)})
	}
	r.lastDelta = 0
	if len(r.bestTrace) > 0 {
		r.lastDelta = (r.clock - r.lapStart) - interp(r.bestTrace, lapDist/traceStep)
	}
}

func interp(tr []float64, x float64) float64 {
	if len(tr) == 0 {
		return 0
	}
	if x <= 0 {
		return tr[0]
	}
	i := int(x)
	if i >= len(tr)-1 {
		return tr[len(tr)-1]
	}
	f := x - float64(i)
	return tr[i]*(1-f) + tr[i+1]*f
}

func (r *Race) checkSectors(before, prevClock, dt float64) {
	t := r.Track
	lapDist := r.dist - float64(r.lap-1)*t.Length
	for r.sectorIdx < sectors-1 && lapDist >= t.Length*float64(r.sectorIdx+1)/sectors {
		now := r.clock
		r.sectorNow[r.sectorIdx] = now - r.sectorStart
		r.emit("sector", float64(r.sectorIdx))
		r.sectorStart = now
		r.sectorIdx++
	}
}

func (r *Race) finishLap(at float64) {
	lapTime := at - r.lapStart
	r.sectorNow[sectors-1] = at - r.sectorStart
	r.last = lapTime
	r.lapTimes = append(r.lapTimes, lapTime)
	if r.best == 0 || lapTime < r.best {
		r.best = lapTime
		r.bestTrace = append([]float64(nil), r.lapTrace...)
		r.bestTrace = append(r.bestTrace, lapTime)
		r.ghostPoses = append([]Pose(nil), r.lapPoses...)
		r.emit("best", lapTime)
	}
	for i, s := range r.sectorNow {
		if r.sectorBest[i] == 0 || s < r.sectorBest[i] {
			r.sectorBest[i] = s
		}
	}
	r.emit("lap", lapTime)
	if r.lap >= r.Laps {
		r.phase = PhaseFinished
		r.finishPos = r.place()
		r.emit("finish", r.TotalTime())
		return
	}
	r.lap++
	r.lapStart = at
	r.sectorStart = at
	r.sectorIdx = 0
	r.sectorNow = [sectors]float64{}
	r.lapTrace = r.lapTrace[:0]
	r.lapPoses = r.lapPoses[:0]
	r.lastDelta = 0 // a new lap starts level with the best one
}

// TotalTime is the race time with penalties.
func (r *Race) TotalTime() float64 {
	var sum float64
	for _, l := range r.lapTimes {
		sum += l
	}
	return sum + r.penalty
}

func (r *Race) emit(kind string, v float64) { r.events = append(r.events, Event{kind, v}) }

// CarView is what the page needs to draw and sound the car.
type CarView struct {
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Heading  float64 `json:"heading"`
	Speed    float64 `json:"speed"` // m/s
	Vx       float64 `json:"vx"`
	Vy       float64 `json:"vy"`
	Yaw      float64 `json:"yaw"`
	Delta    float64 `json:"delta"` // steering angle of the front wheels
	Gear     int     `json:"gear"`
	RPM      float64 `json:"rpm"`
	Throttle float64 `json:"throttle"`
	Brake    float64 `json:"brake"`
	DRS      bool    `json:"drs"`
	Surface  int     `json:"surface"` // 0 track, 1 kerb, 2 grass
	Lateral  float64 `json:"lateral"`
	SlipF    float64 `json:"slipF"`
	SlipR    float64 `json:"slipR"`
	AccX     float64 `json:"accX"`
	AccY     float64 `json:"accY"`
	Spin     float64 `json:"spin"` // driven wheels breaking away
	Lock     float64 `json:"lock"` // front wheels locking
	Reverse  bool    `json:"reverse"`
	Wear     float64 `json:"wear"`
	Grip     float64 `json:"grip"`
	Z        float64 `json:"z"`     // height, metres
	Clear    float64 `json:"clear"` // metres of air under the wheels
	Pitch    float64 `json:"pitch"` // rad, nose up
	Air      bool    `json:"air"`
}

// View is everything the page draws in one frame.
type View struct {
	Phase     Phase       `json:"phase"`
	Lights    int         `json:"lights"`
	Car       CarView     `json:"car"`
	Lap       int         `json:"lap"`
	Laps      int         `json:"laps"`
	LapTime   float64     `json:"lapTime"`
	Last      float64     `json:"last"`
	Best      float64     `json:"best"`
	Delta     float64     `json:"delta"`
	HasDelta  bool        `json:"hasDelta"`
	Sector    int         `json:"sector"`
	Sectors   []float64   `json:"sectors"`
	BestSec   []float64   `json:"bestSectors"`
	Penalty   float64     `json:"penalty"`
	Total     float64     `json:"total"`
	Progress  float64     `json:"progress"`   // 0..1 around the lap
	Drift     float64     `json:"drift"`      // points of the slide in progress
	DriftMul  float64     `json:"driftMul"`   // its multiplier
	DriftSum  float64     `json:"driftTotal"` // banked points
	Ghost     *Pose       `json:"ghost,omitempty"`
	Rivals    []RivalView `json:"rivals,omitempty"`
	Position  int         `json:"position"`            // the player's place, 1 is the lead
	Field     int         `json:"field"`               // cars in the race
	Standings []Standing  `json:"standings,omitempty"` // the whole field, once the player has finished
	Events    []Event     `json:"events,omitempty"`
}

// View returns the state for drawing and clears the events.
func (r *Race) View() View {
	c := r.Car
	v := View{
		Phase: r.phase, Lights: r.lights, Lap: r.lap, Laps: r.Laps,
		Last: r.last, Best: r.best, Penalty: r.penalty, Total: r.TotalTime(),
		Sector: r.sectorIdx, Sectors: append([]float64(nil), r.sectorNow[:]...), BestSec: append([]float64(nil), r.sectorBest[:]...),
		Events: r.events, Drift: math.Round(r.driftNow), DriftMul: r.driftMult, DriftSum: math.Round(r.driftTotal),
		Car: CarView{
			X: c.Pos.X, Y: c.Pos.Y, Heading: c.Heading, Speed: c.Speed(), Vx: c.Vx, Vy: c.Vy, Yaw: c.Yaw,
			Delta: c.Delta, Gear: c.Gear, RPM: c.RPM, Throttle: c.Throttle, Brake: c.Brake, DRS: c.DRSOpen,
			Surface: int(c.Surf), Lateral: c.Lateral, SlipF: c.SlipF, SlipR: c.SlipR, AccX: c.AccX, AccY: c.AccY,
			Spin: c.WheelSpin, Lock: c.Lock, Reverse: c.Reversing, Wear: c.Wear, Grip: c.Tyre,
			Z: c.Z, Clear: c.Clear, Pitch: c.Pitch, Air: c.Airborne,
		},
	}
	if c.Airborne {
		v.Car.Surface = int(OnTrack) // no rumble from a kerb or the grass it flies over
	}
	r.events = nil
	if r.phase == PhaseRacing || r.phase == PhaseFinished {
		v.LapTime = r.clock - r.lapStart
		if r.phase == PhaseFinished {
			v.LapTime = r.last
		}
		v.HasDelta = len(r.bestTrace) > 0 && r.phase == PhaseRacing
		v.Delta = r.lastDelta
		lapDist := r.dist - float64(r.lap-1)*r.Track.Length
		v.Progress = clamp(lapDist/r.Track.Length, 0, 1)
		if i := int((r.clock - r.lapStart) * ghostRate); i >= 0 && i < len(r.ghostPoses) && r.phase == PhaseRacing {
			g := r.ghostPoses[i]
			v.Ghost = &g
		}
	}
	v.Rivals, v.Position, v.Field = r.rivalViews(), r.place(), len(r.Rivals)+1
	if r.phase == PhaseFinished && len(r.Rivals) > 0 {
		v.Standings = r.FinalStandings()
	}
	return v
}

// TrackView is the circuit for the page, sent once.
type TrackView struct {
	Points    []float64  `json:"points"` // x, y pairs, Step metres apart
	Kappa     []float64  `json:"kappa"`
	HalfWidth float64    `json:"halfWidth"`
	Kerb      float64    `json:"kerb"`
	Wall      float64    `json:"wall"`
	Gravel    bool       `json:"gravel"`
	Length    float64    `json:"length"`
	Step      float64    `json:"step"`
	Jumps     []JumpView `json:"jumps"`
}

// JumpView is a ramp for the renderer.
type JumpView struct {
	Lip    float64 `json:"lip"`
	Length float64 `json:"length"`
	Height float64 `json:"height"`
	Back   float64 `json:"back"`
}

// TrackView describes the circuit for the renderer.
func (r *Race) TrackView() TrackView {
	t := r.Track
	tv := TrackView{HalfWidth: t.HalfWidth, Kerb: kerbWidth, Wall: t.WallDist(), Length: t.Length, Step: t.Step, Gravel: t.Gravel}
	tv.Jumps = []JumpView{}
	for _, j := range t.Jumps {
		tv.Jumps = append(tv.Jumps, JumpView{j.Lip, j.Length, j.Height, jumpBack})
	}
	for i, p := range t.Pts {
		tv.Points = append(tv.Points, math.Round(p.X*100)/100, math.Round(p.Y*100)/100)
		tv.Kappa = append(tv.Kappa, math.Round(t.Kappa[i]*1e5)/1e5)
	}
	return tv
}
