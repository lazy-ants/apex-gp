package sim

import (
	"math"
	"sort"
)

// Rival is a computer-driven car in the race.
type Rival struct {
	ID      string // the car it drives, as in the menu
	Car     *Car
	Driver  *Driver
	cool    *Driver // drives on after the finish
	base    float64 // the skill this rival has at the normal pace
	finishT float64 // race time at which it crossed the line after the last lap, 0 until it does

	hint  int
	prevS float64
	dist  float64 // distance covered, negative before the line
}

// RivalView is what the page needs to draw a rival.
type RivalView struct {
	ID       string  `json:"id"`
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Heading  float64 `json:"h"`
	Speed    float64 `json:"speed"`
	Delta    float64 `json:"delta"`
	Gear     int     `json:"gear"`
	RPM      float64 `json:"rpm"`
	Throttle float64 `json:"throttle"`
	Brake    float64 `json:"brake"`
	Z        float64 `json:"z"`
	Clear    float64 `json:"clear"`
	Pitch    float64 `json:"pitch"`
}

const (
	carLength = 4.6 // for contacts between cars
	carWidth  = 1.95
)

// AddRivals puts one computer-driven car of each given kind on the grid, ahead of the
// player and spread across the road. Their skill differs a little, so the field spreads out.
func (r *Race) AddRivals(specs []CarSpec) {
	t := r.Track
	for i, s := range specs {
		behind := gridDistance - 5.5*float64(i/2+1) // two to a row, the rows 5.5 m apart, all behind the line
		side := 2.3
		if i%2 == 1 {
			side = -2.3
		}
		pos := t.Pts[0].Sub(t.Tan[0].Scale(behind)).Add(t.Tan[0].Left().Scale(side))
		c := NewCar(s.Params, pos, math.Atan2(t.Tan[0].Y, t.Tan[0].X))
		c.Wet = r.Car.Wet
		c.RoadGrip = t.Grip
		skill := 0.80 + 0.04*float64(i%3)
		d := NewDriver(skill)
		d.Lane = -side * 0.5
		pr := t.Project(pos, -1)
		r.Rivals = append(r.Rivals, &Rival{ID: s.ID, Car: c, Driver: d, base: skill, hint: pr.Idx, prevS: pr.S, dist: -behind})
	}
}

// SetWet makes the road wet for every car.
func (r *Race) SetWet(wet float64) {
	r.Car.Wet = wet
	for _, v := range r.Rivals {
		v.Car.Wet = wet
	}
}

func (r *Race) stepRivals(dt float64) {
	if len(r.Rivals) == 0 {
		return
	}
	t := r.Track
	if r.phase == PhaseRacing || r.phase == PhaseFinished {
		r.raceT += dt
	}
	for _, v := range r.Rivals {
		in := Controls{Brake: 1}
		finished := v.dist >= float64(r.Laps)*t.Length
		switch {
		case (r.phase == PhaseRacing || r.phase == PhaseFinished) && !finished:
			v.Driver.Others, v.Driver.Dt = r.othersSeenBy(v), dt
			in = v.Driver.Drive(t, v.Car) // they carry on to the line after the player has finished
		case finished:
			if v.cool == nil {
				v.cool = &Driver{Skill: 0.9, Lane: v.Driver.Lane, hint: -1}
			}
			v.cool.Ease(dt, v.Car.Speed(), cruiseSpeed)
			in = v.cool.Drive(t, v.Car) // they roll on too, not stop on the line
		}
		v.Car.Step(dt, in, t.surfaceAt(v.Car.Lateral))
		pr := t.Project(v.Car.Pos, v.hint)
		if v.Car.hitWall(pr, t.WallDist()) > 0 {
			pr = t.Project(v.Car.Pos, pr.Idx)
		}
		v.hint = pr.Idx
		v.Car.Lateral = pr.Lateral
		v.Car.rise(dt, t, pr)
		d := pr.S - v.prevS
		switch {
		case d < -t.Length/2:
			d += t.Length
		case d > t.Length/2:
			d -= t.Length
		}
		v.prevS = pr.S
		before := v.dist
		v.dist += d
		if goal := float64(r.Laps) * t.Length; v.finishT == 0 && v.dist >= goal && v.dist > before {
			v.finishT = r.raceT - dt*(v.dist-goal)/(v.dist-before) // the moment of crossing, between two steps
		}
	}
	if v := r.resolveContacts(); v > 1 {
		r.emit("bump", v)
	}
}

// place is the player's position, 1 for the lead.
func (r *Race) place() int {
	if r.finishPos > 0 {
		return r.finishPos
	}
	p := 1
	for _, v := range r.Rivals {
		if v.dist > r.dist {
			p++
		}
	}
	return p
}

func (r *Race) rivalViews() []RivalView {
	out := make([]RivalView, 0, len(r.Rivals))
	for _, v := range r.Rivals {
		c := v.Car
		out = append(out, RivalView{ID: v.ID, X: c.Pos.X, Y: c.Pos.Y, Heading: c.Heading, Speed: c.Speed(), Delta: c.Delta, Gear: c.Gear, RPM: c.RPM, Throttle: c.Throttle, Brake: c.Brake, Z: c.Z, Clear: c.Clear, Pitch: c.Pitch})
	}
	return out
}

// Standings lists the cars from the lead: "player" and the rivals' ids.
func (r *Race) Standings() []string {
	type entry struct {
		id   string
		dist float64
	}
	all := []entry{{"player", r.dist}}
	for _, v := range r.Rivals {
		all = append(all, entry{v.ID, v.dist})
	}
	sort.SliceStable(all, func(i, j int) bool { return all[i].dist > all[j].dist })
	ids := make([]string, len(all))
	for i, e := range all {
		ids[i] = e.id
	}
	return ids
}

// worldVelocity is the velocity over the ground.
func (c *Car) worldVelocity() Vec {
	f := fromAngle(c.Heading)
	return f.Scale(c.Vx).Add(f.Left().Scale(c.Vy))
}

func (c *Car) setWorldVelocity(v Vec) {
	f := fromAngle(c.Heading)
	c.Vx, c.Vy = v.Dot(f), v.Dot(f.Left())
}

// resolveContacts keeps the cars apart: two bodies that overlap are pushed out of each
// other along the shorter way out and lose most of the speed they were closing at.
// It returns the speed the player's car closed at in the hardest contact.
func (r *Race) resolveContacts() float64 {
	hardest := 0.0
	cars := []*Car{r.Car}
	for _, v := range r.Rivals {
		cars = append(cars, v.Car)
	}
	for i := 0; i < len(cars); i++ {
		for j := i + 1; j < len(cars); j++ {
			a, b := cars[i], cars[j]
			if math.Abs(a.Z-b.Z) > clearOf {
				continue // one is flying over the other
			}
			f := fromAngle(a.Heading)
			rel := b.Pos.Sub(a.Pos)
			dx, dy := rel.Dot(f), rel.Dot(f.Left())
			// b's heading may differ, so grow the box by how far b is turned across.
			turn := math.Abs(math.Sin(wrapAngle(b.Heading - a.Heading)))
			halfX := carLength/2 + carLength/2*(1-turn) + carWidth/2*turn
			halfY := carWidth/2 + carWidth/2*(1-turn) + carLength/2*turn
			px, py := halfX-math.Abs(dx), halfY-math.Abs(dy)
			if px <= 0 || py <= 0 {
				continue
			}
			var n Vec // from a to b
			var depth float64
			if px < py {
				n, depth = f.Scale(math.Copysign(1, dx)), px
			} else {
				n, depth = f.Left().Scale(math.Copysign(1, dy)), py
			}
			a.Pos = a.Pos.Sub(n.Scale(depth / 2))
			b.Pos = b.Pos.Add(n.Scale(depth / 2))
			va, vb := a.worldVelocity(), b.worldVelocity()
			closing := vb.Sub(va).Dot(n)
			if closing < 0 {
				j := -(1 + 0.15) * closing / (1/a.P.Mass + 1/b.P.Mass)
				a.setWorldVelocity(va.Sub(n.Scale(j / a.P.Mass)))
				b.setWorldVelocity(vb.Add(n.Scale(j / b.P.Mass)))
				if i == 0 {
					hardest = math.Max(hardest, -closing)
				}
			}
		}
	}
	return hardest
}

// Rival pace levels, as the menu offers them.
const (
	PaceEasy   = 0
	PaceNormal = 1
	PaceHard   = 2
)

// SetRivalPace makes the rivals slower (PaceEasy) or faster (PaceHard) than normal: each uses a
// share of the grip that is a little smaller or larger than its own normal one. Unknown levels
// mean normal.
func (r *Race) SetRivalPace(level int) {
	shift := 0.0
	switch level {
	case PaceEasy:
		shift = -0.12
	case PaceHard:
		shift = 0.1
	}
	for _, v := range r.Rivals {
		v.Driver.Skill = math.Min(0.97, v.base+shift)
	}
}

// Standing is one line of the results.
type Standing struct {
	ID       string  `json:"id"`
	Player   bool    `json:"player"`
	Finished bool    `json:"finished"`
	Time     float64 `json:"time"` // race time in seconds, 0 for a car still on its way
}

// FinalStandings lists the whole field in the order of the finish: the cars that have crossed
// the line by their times, then the ones still racing by how far they have got. The player is
// timed by the race clock with penalties, the rivals by the moment they crossed the line.
func (r *Race) FinalStandings() []Standing {
	type entry struct {
		Standing
		dist float64
	}
	all := []entry{{Standing{ID: "player", Player: true, Finished: r.phase == PhaseFinished, Time: r.TotalTime()}, r.dist}}
	if r.phase != PhaseFinished {
		all[0].Time = 0
	}
	for _, v := range r.Rivals {
		all = append(all, entry{Standing{ID: v.ID, Finished: v.finishT > 0, Time: v.finishT}, v.dist})
	}
	sort.SliceStable(all, func(i, j int) bool {
		a, b := all[i], all[j]
		switch {
		case a.Finished && b.Finished:
			return a.Time < b.Time
		case a.Finished != b.Finished:
			return a.Finished
		}
		return a.dist > b.dist
	})
	out := make([]Standing, len(all))
	for i, e := range all {
		out[i] = e.Standing
	}
	return out
}

// othersSeenBy lists the player and the other rivals as obstacles for one rival, with the distance
// along the road from that rival (positive when the other car is ahead).
func (r *Race) othersSeenBy(me *Rival) []Obstacle {
	out := make([]Obstacle, 0, len(r.Rivals))
	out = append(out, Obstacle{Ds: r.dist - me.dist, Lat: r.Car.Lateral, Speed: r.Car.Speed()})
	for _, o := range r.Rivals {
		if o != me {
			out = append(out, Obstacle{Ds: o.dist - me.dist, Lat: o.Car.Lateral, Speed: o.Car.Speed()})
		}
	}
	return out
}
