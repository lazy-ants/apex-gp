package sim

import "fmt"

// Circuit describes one of the tracks the player can pick. The layouts are
// drawn by hand after real autodromes and simplified: the corner order, the
// long straights and the general shape are there, the exact radii, the
// run-off and the elevation are not.
type Circuit struct {
	ID        string
	Name      string
	Inspired  string // the real place the layout follows
	HalfWidth float64
	Gravel    bool // a loose surface: the road has less grip than tarmac
	ctrl      []Vec
	scale     float64
	// Ramps, each on a straight long enough to fly, land and still brake for the bend after it.
	jumps []Jump
}

// Circuits lists the tracks in menu order.
func Circuits() []Circuit { return circuits }

// Build makes the track. Every layout starts on a straight facing east.
func (c Circuit) Build() *Track {
	pts := make([]Vec, len(c.ctrl))
	for i, p := range c.ctrl {
		pts[i] = p.Scale(c.scale)
	}
	t := newTrack(pts, c.HalfWidth, 4)
	t.Grip = 1
	t.Jumps = c.jumps
	if c.Gravel {
		t.Gravel, t.Grip = true, GravelGrip
	}
	return t
}

// CircuitByID finds a track by its id.
func CircuitByID(id string) (Circuit, error) {
	for _, c := range circuits {
		if c.ID == id {
			return c, nil
		}
	}
	return Circuit{}, fmt.Errorf("unknown circuit %q", id)
}

// GravelGrip is the share of tarmac grip a gravel road gives.
const GravelGrip = 0.82

var circuits = []Circuit{
	{
		ID: "monza", Name: "Parco Reale", Inspired: "Monza", HalfWidth: 7.5, scale: 0.8,
		// Clockwise: a very long start straight, a chicane, a fast right sweep,
		// a second chicane, two right handers, a long straight, a three-part
		// chicane and a big right-hand final corner.
		jumps: []Jump{{500, 18, 0.8}, {2500, 18, 0.8}, {4330, 18, 0.8}},
		ctrl: []Vec{
			{0, 0}, {500, 0}, {1000, 0}, {1300, 0},
			{1380, -40}, {1450, -75}, {1530, -70}, {1640, -100},
			{1850, -170}, {2020, -300}, {2090, -480},
			{2095, -600}, {2070, -660}, {2095, -730},
			{2070, -840}, {1990, -920}, {1870, -960},
			{1500, -990}, {1100, -1030},
			{820, -1070}, {730, -1040}, {660, -1075}, {580, -1050},
			{300, -1090}, {100, -1110},
			{-120, -1080}, {-250, -980}, {-290, -820},
			{-290, -520}, {-240, -250}, {-180, -90}, {-100, 0},
		},
	},
	{
		ID: "spa", Name: "Forêt Rapide", Inspired: "Spa-Francorchamps", HalfWidth: 7.5, scale: 0.78,
		// Clockwise: a hairpin right after the line, a plunge through a
		// left-right compression, a very long straight, a chicane, a hairpin,
		// a double-apex left, a long run back and a fast left-hand kink.
		jumps: []Jump{{1500, 18, 0.8}, {3370, 18, 0.8}, {4500, 18, 0.8}},
		ctrl: []Vec{
			{0, 0}, {250, 0}, {370, -5},
			{450, -45}, {455, -125}, {400, -175}, {320, -190},
			{200, -270}, {90, -400}, {40, -520},
			{25, -610}, {60, -690}, {150, -725},
			{500, -730}, {1000, -730}, {1500, -730}, {1850, -735},
			{1950, -765}, {2010, -815}, {2090, -840},
			{2230, -900}, {2330, -1000}, {2350, -1110}, {2270, -1185}, {2160, -1170},
			{1850, -1160}, {1560, -1190},
			{1380, -1270}, {1300, -1390}, {1230, -1500}, {1120, -1560},
			{700, -1585}, {200, -1585}, {-150, -1560},
			{-340, -1470}, {-380, -1280}, {-360, -1000}, {-375, -700}, {-340, -420},
			{-310, -240}, {-250, -120}, {-170, -40}, {-90, 0},
		},
	},
	{
		ID: "interlagos", Name: "Colina Verde", Inspired: "Interlagos", HalfWidth: 7.5, scale: 1.05,
		// Counter-clockwise: an S after the main straight, a left curve into a
		// long return straight, a downhill left, a run of left handers with a
		// hairpin, and a quick right-hand return to the line.
		jumps: []Jump{{320, 18, 0.8}, {1700, 18, 0.8}, {2640, 18, 0.8}},
		ctrl: []Vec{
			{0, 0}, {320, 0}, {640, 0},
			{720, 25}, {770, 80}, {830, 105},
			{930, 150}, {965, 260}, {910, 345},
			{700, 372}, {400, 380}, {100, 385},
			{-90, 365}, {-190, 290}, {-215, 150}, {-210, -30},
			{-195, -240}, {-130, -360}, {-30, -395},
			{120, -385}, {250, -350}, {330, -265},
			{320, -175}, {230, -145},
			{100, -140}, {-20, -135}, {-110, -105}, {-105, -45}, {-70, 0},
		},
	},
	{
		ID: "apex", Name: "Apex Park", Inspired: "", HalfWidth: 7.5, scale: 1.45,
		jumps: []Jump{{130, 18, 0.8}, {3440, 18, 0.8}},
		ctrl: []Vec{
			{250, 0}, {520, 0}, {690, 10}, {790, 70}, {825, 160}, {800, 255},
			{730, 320}, {640, 335}, {560, 310}, {490, 345}, {420, 400}, {330, 420},
			{230, 385}, {170, 330}, {100, 375}, {10, 400}, {-70, 370}, {-150, 300},
			{-115, 215}, {-175, 135}, {-100, 60}, {-10, 20},
		},
	},
	{
		// A narrow gravel stage through a pine forest: not copied from anywhere.
		ID: "pine", Name: "Pine Stage", HalfWidth: 4.2, Gravel: true, scale: 1,
		jumps: []Jump{{130, 14, 0.6}},
		ctrl: []Vec{
			{0, 0}, {160, 0}, {320, -10}, {440, -60}, {500, -150}, {490, -270},
			{420, -345}, {320, -365}, {255, -440}, {265, -545}, {335, -625},
			{315, -735}, {210, -800}, {80, -775}, {-5, -705}, {-45, -600},
			{-130, -540}, {-245, -565}, {-320, -480}, {-310, -355}, {-235, -270},
			{-140, -240}, {-125, -150}, {-110, -70}, {-70, -10}, {-30, 0},
		},
	},
}
