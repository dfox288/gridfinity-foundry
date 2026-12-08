// Lid for the light bins (groove, click and plain light bins). Shaped on the measured lips (y = u inwards from
// the outer face, z down from the lip top):
//   all:    flat top 0.71 wide, 45 deg in to 1.91 at -1.2, vertical to -3.0; over each cell joint the lip is filled
//           flat to 1.91 (Gridfinity Extended's lip_top_notches)
//   plain (v1 light bins, click bins): bulge 2.6 from -3.75 to -4.8, then 45 deg back out (2.29 at -5.25, 1.55 at -6.0)
//   groove (groove bins): the flex groove back at 1.0 from -4.0 to -5.25, its floor ledge ends at 2.29, then the same 45 deg
// The lid lies on the lip's flat top; a plug ring goes down inside the lip, 0.15 off it everywhere (so it clears the
// joint fill: no notches). Lid types:
//   groove: a bead all round the straight walls hooks 0.16 under the lip's vertical face into the top of the flex
//           groove; the ring ends above a flex label's height, so the same lid fits with no label, a flex label in front
//           or back, corner labels and dividers
//   plain:  a bead on the straight walls (not over the joints: ribs, dividers) snaps GRIP under the bulge; the ring
//           stays short at the back, so the same lid fits v1 bins and click bins (their label shelf)
//   universal (the one the catalog uses, FIT 0.10): every bin, no click. The two lips share only the vertical face (1.91, -1.2 to
//           -3.0); below it the groove lip opens out and the plain lip bulges in, and flex labels fill -4.15 to -5.15.
//           So the ring presses FIT into that face on the straight walls (not the corners, not over the joints: they
//           are stiff) and ends at -2.95, above every label, the click shelf and the bulge: friction only
// frame = true: a test frame instead of the lid (open plate, FRAME wide), marked with `mark` holes at the back.
// A pry notch in the front edge takes a fingernail.
//   openscad -D cells_x=2 -D cells_y=1 -D 'bin_type="groove"' -D 'style="stacking"' -o lid.stl click_lid.scad
cells_x = 2;
cells_y = 1;
bin_type = "groove";   // "groove": every groove bin, with or without flex labels (front, back, corner) and dividers
                       // "plain": v1 light bins and click bins (the ring stays short at the back, over a click label shelf)
FIT = 0.1;             // universal: ring into the lip's vertical face
frame = false;         // test frame: the plate only FRAME wide from the edge
FRAME = 7;
mark = 0;              // test frame: holes in the back of the plate (which fit)
style = "stacking";    // "stacking" (a Gridfinity grid on top) or "flat"
orient = "print";      // "print" or "seated" (z 0 = the bin's lip top)
GRIP = 0.2;            // bead over the feature it snaps under
CLR = 0.15;
PLATE = style == "flat" ? 1.6 : 1.2;   // lid plate (flat: 1.6, so 0.5 stays over the pry notch at the edge)
RING_IN = 3.6;         // ring inner face (u)
PRY_H = 0.6;           // pry notch height at the edge
grip = "hole";         // "hole": a fingertip hole in the front right corner (lift it without a fingernail); "notch": the pry notch only
// Hood lid: the same seat as the universal lid (ring_all, lead-in) but its own fit HOOD_FIT (-0.05: a 0.05 gap), with a hood over whatever sticks out of the
// bin (battery cells, coin cells). hood_h = inner clearance from the lip top (z 0) to the hood's ceiling, in mm; hood_u > 0
// sets it in Gridfinity units (hood_h = 7 * hood_u). The outer face is the bin's outline (it never reaches over a
// neighbour), wall HOOD_W above a 45 deg step from the ring's inner face (RING_IN), so anything inside the bin must stay
// RING_IN (3.6) in from the bin's outer face up to the lip top + 1.6. style "flat": a HOOD_ROOF roof, printed upside down
// (roof on the bed); "stacking": the lid's grid on the roof (a bin stands on the hood), printed on the ring like the
// stacking lid (the grid's ridges are knife edges, they cannot go on the bed), roof bridging. No fingertip hole (grab the
// hood); a finger recess in the front wall instead of the pry notch (finger = false: the pry notch). Use bin_type="universal".
//   openscad --backend Manifold -D cells_x=2 -D cells_y=1 -D 'bin_type="universal"' -D hood_h=12 -D 'style="flat"' -o hood.stl click_lid.scad
hood_h = 0;            // 0: a plain lid (the rest of this file); > 0: a hood lid
hood_u = 0;            // > 0: hood_h = 7 * hood_u
HOOD_W = 2.0;          // hood wall (>= 1.6 for the 0.6 nozzle)
HOOD_ROOF = 1.6;       // flat hood roof
finger = true;         // hood: a finger recess in the front wall, so a tight hood lifts off easily (false: the pry notch instead):
                       // FINGER_W wide, FINGER_D deep, open at the bottom, a flat ledge on top for the finger pad; the wall
                       // is thickened inside up to RING_IN behind it (1.2 stays), 45 deg on top so it prints both ways
FINGER_W = 20;
FINGER_D = 2.4;
FINGER_Z = 7;          // ledge height over the lip top (lowered on short hoods)
// Hood seat: with the flat lids' FIT 0.10 the hoods were far too tight (pliers). A flat lid peels off corner by corner
// (its plate bends); a hood is a stiff box that must come off straight and wedges in the 2.95 deep seat like a drawer.
// So hoods get their own fit, used only by hood_lid(): HOOD_FIT = how far the ring presses into the lip's vertical face
// on the straight walls (as FIT; 0 = just touching, negative = a gap). -0.05, a 0.05 gap: the best in the hood fit test (Reza 2026-12-08).
HOOD_FIT = -0.05;
HOOD_RIN = RING_IN;    // the ring's inner face under a hood; less (2.9) = a thinner skirt that flexes
HOLE_IN = 4.8;         // hole edge from the outer edge (the ring's inner face is at 3.6; the 0.6 chamfer stays clear of it)
$fn = 48;

W = 42 * cells_x - 0.5; D = 42 * cells_y - 0.5; R = 3.75;
HOLE = min(16, min(W, D) - 2 * HOLE_IN - 2);   // hole diameter: a fingertip, smaller on half-deep lids (2 mm of plate stays behind it)
module outline() { offset(r = R) offset(delta = -R) square([W, D], center = true); }
module at(u) { offset(delta = -u) outline(); }
// a ring between profile points: hull of thin slices, outer face from (u0, z0) to (u1, z1), the inner face cut later
module seg(u0, z0, u1, z1) { hull() { translate([0, 0, z0 - 0.005]) linear_extrude(0.01) at(u0); translate([0, 0, z1 - 0.005]) linear_extrude(0.01) at(u1); } }
module profile_solid(p) { for (i = [0 : len(p) - 2]) seg(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]); }

// outer face profiles of the ring, top down: [u, z]
TOPU = 1.91 + CLR;                                                   // 2.06: clear of the vertical lip and the joint fill
// groove: the bead hooks under the lip's vertical face into the top of the flex groove (its ceiling runs 45 deg out from
// 1.92 at -3.0 to 1.0 at -4.0), all round; the ring ends at -3.85, above a flex label (top -4.15) wherever it sits.
// plain: the bead snaps under the bulge (2.6, -3.75 to -4.8) at -5.45, the ring steps in to clear the bulge.
G_BEAD = 1.91 - 0.16;                                                // 1.75: 0.16 under the vertical lip
P_G = [[TOPU, 0.01], [TOPU, -2.95], [G_BEAD, -3.35], [G_BEAD, -3.5], [G_BEAD + 0.35, -3.85]];   // flanks 45 deg or less, tip 0.15
PL_BEAD = 2.6 - GRIP;                                                // 2.4
PL_BZ = [-5.45, -5.7];
PL_TOP = [[TOPU, 0.01], [TOPU, -2.85], [2.75, -3.54], [2.75, PL_BZ[0] + (2.75 - PL_BEAD)]];
P_PLAIN = concat(PL_TOP, [[2.75, PL_BZ[0] + (2.75 - PL_BEAD) - 0.01]]);
P_BEAD = concat(PL_TOP, [[PL_BEAD, PL_BZ[0]], [PL_BEAD, PL_BZ[1]], [RING_IN - 0.3, PL_BZ[1] - (RING_IN - 0.3 - PL_BEAD)]]);
P_SHORT = [[TOPU, 0.01], [TOPU, -2.85], [2.6, -3.39], [2.6, -3.4]];  // plain, at the back: over a click label shelf
BOTTOM = bin_type == "universal" ? -2.95 : bin_type == "groove" ? -3.85 : PL_BZ[1] - (RING_IN - 0.3 - PL_BEAD);
module ring(p, rin = RING_IN) { difference() { profile_solid(p); translate([0, 0, -20]) linear_extrude(21) at(rin); } }

// where the bead goes: the straight walls, not the corners; plain bins also not over the joints (ribs, dividers) and
// not at the back (the click bin's label shelf: the ring is short there)
function joints() = [for (j = [1 : 1 : cells_x - 1]) -21 * cells_x + 42 * j];
module straight() {
  translate([-W / 2 + R + 1, -D / 2 - 1, -20]) cube([W - 2 * R - 2, D + 2, 20]);
  translate([-W / 2 - 1, -D / 2 + R + 1, -20]) cube([W + 2, D - 2 * R - 2, 20]);
}
module back() { translate([-W, D / 2 - 16, -20]) cube([2 * W, 17, 20]); }
function p_u(fit) = [[1.91 - fit, 0.01], [1.91 - fit, -2.55], [1.91 - fit + 0.4, -2.95]];   // 0.4 lead-in at the bottom
// fit, rin: the hood lids pass HOOD_FIT and HOOD_RIN (universal only); every flat or stacking lid uses FIT and RING_IN
module ring_all(fit = FIT, rin = RING_IN) {
  if (bin_type == "universal") {
    intersection() { ring([[TOPU, 0.01], [TOPU, -2.95]], rin); translate([-W, -D, -20]) cube([2 * W, 2 * D, 21]); }
    if (fit > -CLR) intersection() {
      ring(p_u(fit), rin);
      difference() { straight(); for (x = joints()) translate([x - 3, -D, -21]) cube([6, 2 * D, 22]); }
    }
  } else if (bin_type == "groove") {
    difference() { ring(P_G); difference() { translate([-W, -D, -20]) cube([2 * W, 2 * D, 20 - 2.94]); straight(); } }
    intersection() { ring([[TOPU, 0.01], [TOPU, -2.95], [TOPU + 0.01, -2.96]]); translate([-W, -D, -20]) cube([2 * W, 2 * D, 21]); }
  } else {
    difference() {
      union() {
        ring(P_PLAIN);
        intersection() {
          ring(P_BEAD);
          difference() { straight(); for (x = joints()) translate([x - 3, -D, -21]) cube([6, 2 * D, 22]); }
        }
      }
      back();
    }
    intersection() { ring(P_SHORT); back(); }
  }
}

// the plate (and the grid on top), its bottom on the lip's flat top; the pry notch in the middle of the front edge
GRID = 4.65;   // Gridfinity baseplate profile: 0.7 at 45, 1.8 vertical, 2.15 at 45 (from the top down)
module pocket() {   // one cell's pocket from the plate up, top at z = 0
  hull() {
    translate([0, 0, -0.01]) linear_extrude(0.02) offset(r = 4) square(42 - 8, center = true);
    translate([0, 0, -2.15]) linear_extrude(0.01) offset(r = 4 - 2.15) square(42 - 8, center = true);
  }
  hull() {
    translate([0, 0, -2.15]) linear_extrude(0.01) offset(r = 4 - 2.15) square(42 - 8, center = true);
    translate([0, 0, -3.95]) linear_extrude(0.01) offset(r = 4 - 2.15) square(42 - 8, center = true);
    translate([0, 0, -GRID - 0.01]) linear_extrude(0.01) offset(r = 4 - 2.85) square(42 - 8, center = true);
  }
}
H = PLATE + (style == "stacking" ? GRID : 0);
module top() {
  difference() {
    hull() {   // outer edges chamfered: 0.3 at the bottom, 0.5 at the top
      translate([0, 0, 0.3]) linear_extrude(H - 0.8) outline();
      linear_extrude(0.01) offset(delta = -0.3) outline();
      translate([0, 0, H - 0.01]) linear_extrude(0.01) offset(delta = -0.5) outline();
    }
    if (style == "stacking") for (i = [0 : cells_x - 1], j = [0 : cells_y - 1])
      translate([-21 * cells_x + 21 + 42 * i, -21 * cells_y + 21 + 42 * j, H]) pocket();
    // pry notch: PRY_H high at the edge, 45 deg back in, 16 wide, its ends rounded (0.6 of the flat plate stays over it)
    hull() for (s = [-1, 1]) translate([s * 7, -D / 2, 0]) {
      translate([0, 0, -0.01]) cylinder(r = 1.0 + PRY_H, h = 0.01);
      translate([0, 0, PRY_H]) cylinder(r = 1.0, h = 0.01);
    }
    // fingertip hole in the front right corner, over the bin's inside; edges chamfered 0.6 both sides
    if (grip == "hole") translate([W / 2 - HOLE_IN - HOLE / 2, -D / 2 + HOLE_IN + HOLE / 2, 0]) {
      translate([0, 0, -1]) cylinder(d = HOLE, h = H + 2);
      translate([0, 0, -0.01]) cylinder(d1 = HOLE + 1.2, d2 = HOLE, h = 0.61);
      translate([0, 0, H - 0.6]) cylinder(d1 = HOLE, d2 = HOLE + 1.2, h = 0.61);
    }
    if (frame) {
      translate([0, 0, -1]) linear_extrude(H + 2) offset(r = 2) offset(delta = -FRAME - 2) outline();
      for (i = [1 : 1 : mark]) translate([(i - (mark + 1) / 2) * 5, D / 2 - FRAME / 2 + 0.5, -1]) cylinder(d = 2, h = H + 2);
    }
  }
}

HOOD = hood_u > 0 ? 7 * hood_u : hood_h;              // inner clearance over the lip top
HOOD_STEP = RING_IN - HOOD_W;                            // 45 deg from the ring's inner face to the hood wall
HH = HOOD + (style == "stacking" ? PLATE + GRID : HOOD_ROOF);   // hood top over the lip top
module hood() {
  assert(HOOD >= HOOD_STEP + 0.4, str("hood_h must be at least ", HOOD_STEP + 0.4));
  difference() {
    hull() {   // outer edges chamfered as the lid: 0.3 at the bottom, 0.5 at the top
      translate([0, 0, 0.3]) linear_extrude(HH - 0.8) outline();
      linear_extrude(0.01) offset(delta = -0.3) outline();
      translate([0, 0, HH - 0.01]) linear_extrude(0.01) offset(delta = -0.5) outline();
    }
    translate([0, 0, -1]) linear_extrude(1.01) at(RING_IN);
    hull() {
      translate([0, 0, -0.01]) linear_extrude(0.01) at(RING_IN);
      translate([0, 0, HOOD_STEP]) linear_extrude(0.01) at(HOOD_W);
    }
    translate([0, 0, HOOD_STEP]) linear_extrude(HOOD - HOOD_STEP) at(HOOD_W);
    if (style == "stacking") for (i = [0 : cells_x - 1], j = [0 : cells_y - 1])
      translate([-21 * cells_x + 21 + 42 * i, -21 * cells_y + 21 + 42 * j, HH]) pocket();
    if (!finger) hull() for (s = [-1, 1]) translate([s * 7, -D / 2, 0]) {   // pry notch, as the lid's
      translate([0, 0, -0.01]) cylinder(r = 1.0 + PRY_H, h = 0.01);
      translate([0, 0, PRY_H]) cylinder(r = 1.0, h = 0.01);
    }
  }
}
FZ = min(FINGER_Z, HOOD - 1.2);                         // ledge height; on short hoods 1.2 under the ceiling
module finger_back() {   // inside the front wall, behind the recess: up to RING_IN, 45 deg on top, cut at the ceiling
  w = FINGER_W + 4; t = RING_IN - HOOD_W;   // (on a 7 mm hood the slope reaches the ceiling; it must not poke through the roof)
  translate([0, -D / 2 + HOOD_W - 0.01, 0]) rotate([90, 0, 90]) translate([0, 0, -w / 2]) linear_extrude(w)
    intersection() {
      polygon([[0, 0], [t + 0.01, 0], [t + 0.01, FZ + 1.2], [0, FZ + 1.2 + t + 0.01]]);
      square([t + 0.01, HOOD + 0.01]);
    }
}
module finger_cut() {    // open at the bottom, ends rounded seen from the front, ledge flat; never below the lip top
  r = min(3, FZ / 2);      // (on a hood under 7.2 the rounding shrinks, so the cut stays out of the ring and its seat)
  translate([0, -D / 2 - 1, 0]) rotate([-90, 0, 0]) linear_extrude(FINGER_D + 1)
    hull() for (s = [-1, 1]) {
      translate([s * (FINGER_W / 2 - r), -(FZ - r)]) circle(r = r);
      translate([s * (FINGER_W / 2 - r) - r, -0.01]) square([2 * r, 0.01]);
    }
}
module lid() { union() { top(); ring_all(); } }
module hood_lid() { difference() { union() { hood(); ring_all(HOOD_FIT, HOOD_RIN); if (finger) finger_back(); } if (finger) finger_cut(); } }
if (hood_h > 0 || hood_u > 0) {
  if (orient == "seated") hood_lid();
  if (orient == "print") {
    if (style == "flat") rotate([180, 0, 0]) translate([0, 0, -HH]) hood_lid();   // roof down
    else translate([0, 0, -BOTTOM]) hood_lid();   // on the ring, roof bridging
  }
} else {
  if (orient == "seated") lid();
  if (orient == "print") {
    if (style == "flat") rotate([180, 0, 0]) translate([0, 0, -H]) lid();   // top face down
    else translate([0, 0, -BOTTOM]) lid();   // on the ring, plate bridging
  }
}
