package sim

import "math"

// Track is a closed circuit described by evenly spaced points on its centre
// line. Index 0 is the start and finish line.
type Track struct {
	Pts       []Vec     // centre line, Step metres apart
	Tan       []Vec     // unit direction of travel at each point
	Kappa     []float64 // curvature in 1/m, positive when the road bends left
	S         []float64 // distance from the line at each point
	Length    float64
	HalfWidth float64 // racing surface, from the centre line to the white line
	Step      float64
}

const (
	kerbWidth = 2.0  // red and white kerb outside the white line
	runOff    = 12.0 // grass between the kerb and the barrier
	// WallDist is how far from the centre line the barrier stands.
	wallExtra = kerbWidth + runOff
)

// NewCircuit builds the built-in circuit: a long straight into a hairpin, a
// sweeping right hander, a chicane and a fast left hand loop back to the line.
func NewCircuit() *Track {
	ctrl := []Vec{
		{250, 0}, {520, 0}, {690, 10}, {790, 70}, {825, 160}, {800, 255},
		{730, 320}, {640, 335}, {560, 310}, {490, 345}, {420, 400}, {330, 420},
		{230, 385}, {170, 330}, {100, 375}, {10, 400}, {-70, 370}, {-150, 300},
		{-115, 215}, {-175, 135}, {-100, 60}, {-10, 20},
	}
	for i := range ctrl {
		ctrl[i] = ctrl[i].Scale(1.45)
	}
	return newTrack(ctrl, 7.5, 4)
}

// newTrack smooths the control points with a closed Catmull-Rom spline and
// resamples it to even spacing. The first control point is the start line.
func newTrack(ctrl []Vec, halfWidth, step float64) *Track {
	n := len(ctrl)
	var dense []Vec
	for i := 0; i < n; i++ {
		p0, p1, p2, p3 := ctrl[(i+n-1)%n], ctrl[i], ctrl[(i+1)%n], ctrl[(i+2)%n]
		for k := 0; k < 40; k++ {
			dense = append(dense, catmull(p0, p1, p2, p3, float64(k)/40))
		}
	}
	// Even spacing by arc length.
	cum := make([]float64, len(dense)+1)
	for i := range dense {
		cum[i+1] = cum[i] + dense[(i+1)%len(dense)].Sub(dense[i]).Len()
	}
	total := cum[len(dense)]
	count := int(math.Round(total / step))
	t := &Track{HalfWidth: halfWidth, Step: total / float64(count), Length: total}
	j := 0
	for i := 0; i < count; i++ {
		target := float64(i) * t.Step
		for cum[j+1] < target {
			j++
		}
		f := (target - cum[j]) / (cum[j+1] - cum[j])
		a, b := dense[j], dense[(j+1)%len(dense)]
		t.Pts = append(t.Pts, a.Add(b.Sub(a).Scale(f)))
		t.S = append(t.S, target)
	}
	t.Tan = make([]Vec, count)
	for i := range t.Pts {
		d := t.Pts[(i+1)%count].Sub(t.Pts[(i+count-1)%count])
		t.Tan[i] = d.Scale(1 / d.Len())
	}
	raw := make([]float64, count)
	for i := range t.Pts {
		a, b := math.Atan2(t.Tan[(i+count-1)%count].Y, t.Tan[(i+count-1)%count].X), math.Atan2(t.Tan[(i+1)%count].Y, t.Tan[(i+1)%count].X)
		raw[i] = wrapAngle(b-a) / (2 * t.Step)
	}
	t.Kappa = make([]float64, count) // a short moving average removes the sampling noise
	for i := range raw {
		var sum float64
		for k := -2; k <= 2; k++ {
			sum += raw[(i+k+count)%count]
		}
		t.Kappa[i] = sum / 5
	}
	return t
}

func catmull(p0, p1, p2, p3 Vec, t float64) Vec {
	t2, t3 := t*t, t*t*t
	f := func(a, b, c, d float64) float64 {
		return 0.5 * (2*b + (-a+c)*t + (2*a-5*b+4*c-d)*t2 + (-a+3*b-3*c+d)*t3)
	}
	return Vec{f(p0.X, p1.X, p2.X, p3.X), f(p0.Y, p1.Y, p2.Y, p3.Y)}
}

// Proj says where a point is relative to the circuit.
type Proj struct {
	Idx     int     // segment, between Pts[Idx] and Pts[Idx+1]
	S       float64 // distance along the circuit from the line
	Lateral float64 // metres from the centre line, positive to the left
	Point   Vec     // the nearest point on the centre line
	Tan     Vec     // direction of travel there
}

// Project finds the nearest point on the centre line. With hint >= 0 it looks
// only a short way around that segment, which is what a moving car needs.
func (t *Track) Project(p Vec, hint int) Proj {
	n := len(t.Pts)
	lo, hi := 0, n-1
	if hint >= 0 {
		lo, hi = hint-15, hint+15
	}
	best := Proj{}
	bestD := math.MaxFloat64
	for k := lo; k <= hi; k++ {
		i := ((k % n) + n) % n
		a, b := t.Pts[i], t.Pts[(i+1)%n]
		ab := b.Sub(a)
		f := clamp(p.Sub(a).Dot(ab)/ab.Dot(ab), 0, 1)
		q := a.Add(ab.Scale(f))
		d := p.Sub(q)
		if d2 := d.Dot(d); d2 < bestD {
			bestD = d2
			tan := ab.Scale(1 / ab.Len())
			best = Proj{Idx: i, S: t.S[i] + f*t.Step, Lateral: tan.Cross(d), Point: q, Tan: tan}
		}
	}
	return best
}

// WallDist is the distance of the barrier from the centre line.
func (t *Track) WallDist() float64 { return t.HalfWidth + wallExtra }

// At returns the point, direction and curvature at a distance along the circuit.
func (t *Track) At(s float64) (Vec, Vec, float64) {
	n := len(t.Pts)
	s = math.Mod(s, t.Length)
	if s < 0 {
		s += t.Length
	}
	i := int(s / t.Step)
	f := s/t.Step - float64(i)
	i %= n
	a, b := t.Pts[i], t.Pts[(i+1)%n]
	tan := t.Tan[i].Scale(1 - f).Add(t.Tan[(i+1)%n].Scale(f))
	return a.Add(b.Sub(a).Scale(f)), tan.Scale(1 / tan.Len()), t.Kappa[i]*(1-f) + t.Kappa[(i+1)%n]*f
}
