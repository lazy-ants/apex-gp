// Package sim holds the rules of the game: the circuit, the car, the timing and
// a driver that can race by itself. It draws nothing and reads no clock, so the
// same inputs always give the same race.
package sim

import "math"

// Vec is a point or a direction on the ground, in metres. X points east and Y
// north; a heading of 0 faces east and turning left raises it.
type Vec struct{ X, Y float64 }

func (a Vec) Add(b Vec) Vec           { return Vec{a.X + b.X, a.Y + b.Y} }
func (a Vec) Sub(b Vec) Vec           { return Vec{a.X - b.X, a.Y - b.Y} }
func (a Vec) Scale(k float64) Vec     { return Vec{a.X * k, a.Y * k} }
func (a Vec) Dot(b Vec) float64       { return a.X*b.X + a.Y*b.Y }
func (a Vec) Cross(b Vec) float64     { return a.X*b.Y - a.Y*b.X }
func (a Vec) Len() float64            { return math.Hypot(a.X, a.Y) }
func (a Vec) Left() Vec               { return Vec{-a.Y, a.X} }
func fromAngle(a float64) Vec         { return Vec{math.Cos(a), math.Sin(a)} }
func clamp(v, lo, hi float64) float64 { return math.Max(lo, math.Min(hi, v)) }

// wrapAngle brings an angle into (-pi, pi].
func wrapAngle(a float64) float64 {
	for a > math.Pi {
		a -= 2 * math.Pi
	}
	for a <= -math.Pi {
		a += 2 * math.Pi
	}
	return a
}
