package sim

import (
	"errors"
	"math"
)

// BestLap is a lap worth keeping between visits: its time, the time at every
// traceStep metres (for the live delta) and the car's path (for the ghost). Poses
// are stored as whole numbers, x and y in centimetres and the heading in
// milliradians, three numbers a pose, to keep the saved record small.
type BestLap struct {
	Time  float64   `json:"time"`
	Trace []float64 `json:"trace"`
	Poses []int32   `json:"poses"`
	// Heights has one number a pose, the height over the road in centimetres. Laps saved before there were ramps have none.
	Heights []int32 `json:"heights,omitempty"`
}

// BestLap returns the best valid lap of this race, if there is one.
func (r *Race) BestLap() (BestLap, bool) {
	if r.best == 0 || len(r.bestTrace) == 0 || len(r.ghostPoses) == 0 {
		return BestLap{}, false
	}
	b := BestLap{Time: r.best, Trace: append([]float64(nil), r.bestTrace...), Poses: make([]int32, 0, 3*len(r.ghostPoses))}
	for _, p := range r.ghostPoses {
		b.Poses = append(b.Poses, int32(math.Round(float64(p.X)*100)), int32(math.Round(float64(p.Y)*100)), int32(math.Round(float64(p.H)*1000)))
		b.Heights = append(b.Heights, int32(math.Round(float64(p.Z)*100)))
	}
	return b, true
}

// LoadBestLap makes a saved lap this race's best: the ghost drives it and the delta
// is measured against it. It only works before the lights, and it refuses a lap
// that does not fit the circuit (a record saved before the track changed).
func (r *Race) LoadBestLap(b BestLap) error {
	if r.phase != PhaseReady {
		return errors.New("a record can only be loaded before the race starts")
	}
	if !(b.Time > 20 && b.Time < 1500) {
		return errors.New("implausible lap time")
	}
	want := int(math.Floor(r.Track.Length/traceStep)) + 1
	if n := len(b.Trace); n < want-1 || n > want+2 {
		return errors.New("the record was set on a different circuit")
	}
	for i, t := range b.Trace {
		if math.IsNaN(t) || t < 0 || (i > 0 && t < b.Trace[i-1]) {
			return errors.New("the record's time trace is damaged")
		}
	}
	if math.Abs(b.Trace[len(b.Trace)-1]-b.Time) > 0.01 {
		return errors.New("the record's trace does not end at its lap time")
	}
	if len(b.Poses) == 0 || len(b.Poses)%3 != 0 || math.Abs(float64(len(b.Poses)/3)-b.Time*ghostRate) > 3*ghostRate {
		return errors.New("the record's ghost does not match its lap time")
	}
	poses := make([]Pose, 0, len(b.Poses)/3)
	for i := 0; i < len(b.Poses); i += 3 {
		p := Pose{X: float32(b.Poses[i]) / 100, Y: float32(b.Poses[i+1]) / 100, H: float32(b.Poses[i+2]) / 1000}
		if len(b.Heights) == len(b.Poses)/3 {
			p.Z = float32(b.Heights[i/3]) / 100
		}
		if i%30 == 0 { // every tenth pose is enough to tell the right circuit from a wrong one
			at := Vec{float64(p.X), float64(p.Y)}
			if at.Sub(r.Track.Pts[nearest(r.Track, at.X, at.Y)]).Len() > r.Track.WallDist()+30 {
				return errors.New("the record's ghost leaves the circuit")
			}
		}
		poses = append(poses, p)
	}
	r.best = b.Time
	r.bestTrace = append([]float64(nil), b.Trace...)
	r.ghostPoses = poses
	return nil
}

// nearest is the index of the centre line point closest to (x, y). It is slow and only
// used to validate a record when it is loaded, on every tenth pose.
func nearest(t *Track, x, y float64) int {
	best, bi := math.Inf(1), 0
	for i, p := range t.Pts {
		if d := (p.X-x)*(p.X-x) + (p.Y-y)*(p.Y-y); d < best {
			best, bi = d, i
		}
	}
	return bi
}
