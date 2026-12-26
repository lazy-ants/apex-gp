package sim

import (
	"math"
	"testing"
)

func TestCircuitIsClosedAndEvenlySpaced(t *testing.T) {
	tr := NewCircuit()
	if tr.Length < 3000 || tr.Length > 5500 {
		t.Fatalf("a lap of %.0f m is not a grand prix circuit", tr.Length)
	}
	n := len(tr.Pts)
	for i := 0; i < n; i++ {
		d := tr.Pts[(i+1)%n].Sub(tr.Pts[i]).Len()
		if math.Abs(d-tr.Step) > 0.35*tr.Step {
			t.Fatalf("segment %d is %.2f m long, want about %.2f", i, d, tr.Step)
		}
	}
}

func TestCircuitStartsOnAStraightHeadingEast(t *testing.T) {
	tr := NewCircuit()
	if tr.Tan[0].X < 0.99 {
		t.Fatalf("the start line should face east, got %+v", tr.Tan[0])
	}
	if math.Abs(tr.Kappa[0]) > 0.0005 {
		t.Fatalf("the start line should be on a straight, curvature %.5f", tr.Kappa[0])
	}
}

func TestCircuitIsDrivableAndHasVariety(t *testing.T) {
	tr := NewCircuit()
	minR, maxK, left, right := math.MaxFloat64, 0.0, 0.0, 0.0
	for _, k := range tr.Kappa {
		if a := math.Abs(k); a > 1e-6 {
			minR = math.Min(minR, 1/a)
			maxK = math.Max(maxK, a)
		}
		if k > 0.002 {
			left += tr.Step
		}
		if k < -0.002 {
			right += tr.Step
		}
	}
	if minR < 22 {
		t.Fatalf("the tightest corner has a radius of %.1f m, too sharp for a racing car", minR)
	}
	if minR > 60 {
		t.Fatalf("the tightest corner has a radius of %.1f m, there is no slow corner", minR)
	}
	if left < 300 || right < 300 {
		t.Fatalf("the circuit needs left and right corners, got %.0f m and %.0f m", left, right)
	}
}

func TestCircuitDoesNotTouchItself(t *testing.T) {
	tr := NewCircuit()
	n := len(tr.Pts)
	min := 2*tr.WallDist() + 10 // two barriers and a gap
	for i := 0; i < n; i++ {
		for j := i + 1; j < n; j++ {
			along := math.Min(float64(j-i), float64(n-(j-i))) * tr.Step
			if along < 4*min {
				continue
			}
			if d := tr.Pts[i].Sub(tr.Pts[j]).Len(); d < min {
				t.Fatalf("points %d and %d are %.1f m apart, closer than %.1f m", i, j, d, min)
			}
		}
	}
}

func TestProjectFindsTheNearestPointAndTheSide(t *testing.T) {
	tr := NewCircuit()
	p0 := tr.Pts[10].Add(tr.Tan[10].Left().Scale(3))
	pr := tr.Project(p0, -1)
	if math.Abs(pr.Lateral-3) > 0.1 {
		t.Fatalf("3 m to the left should read +3, got %.2f", pr.Lateral)
	}
	if math.Abs(pr.S-tr.S[10]) > 0.6 {
		t.Fatalf("expected about %.1f m along, got %.1f", tr.S[10], pr.S)
	}
	pr = tr.Project(tr.Pts[10].Add(tr.Tan[10].Left().Scale(-5)), 8)
	if math.Abs(pr.Lateral+5) > 0.1 {
		t.Fatalf("5 m to the right should read -5, got %.2f", pr.Lateral)
	}
}

func TestProjectWithAHintWrapsAroundTheLine(t *testing.T) {
	tr := NewCircuit()
	n := len(tr.Pts)
	pr := tr.Project(tr.Pts[3], n-4)
	if pr.Idx != 3 && pr.Idx != 2 {
		t.Fatalf("a hint just before the line should still find a point just after it, got %d", pr.Idx)
	}
}

func TestAtInterpolatesAndWraps(t *testing.T) {
	tr := NewCircuit()
	p, tan, _ := tr.At(tr.Length + 10)
	q, _, _ := tr.At(10)
	if p.Sub(q).Len() > 1e-6 {
		t.Fatalf("one lap further should be the same place")
	}
	if math.Abs(tan.Len()-1) > 1e-9 {
		t.Fatalf("direction should be a unit vector")
	}
	if p2, _, _ := tr.At(-5); p2.Sub(tr.Pts[len(tr.Pts)-1]).Len() > 6 {
		t.Fatalf("negative distances should wrap")
	}
}
