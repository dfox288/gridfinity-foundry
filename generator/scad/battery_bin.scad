// Battery bin: cells stand upright in pockets cut into a solid Gridfinity bin, down into its feet where they fit. No
// marks, no hex walls: a solid block with pockets, the cells stick out above the rim to grab; a separate hood lid
// covers them. Made from a Gridfinity Extended basic cup with solid feet (efficient_floor off) and the pocket list of
// cell_layout.py (any cell) or of the fixed AA / AAA bins.
//
// The foot (measured on that cup): 35.68 wide at z 0, 45 deg out to 37.2 at z 0.8, vertical to 2.6, 45 deg out to 41.5
// at 4.75; the feet join into one body at z 5.0. A pocket inside one foot can go down to z 0.8 + floor; a pocket over the
// gap between two feet needs its floor over z 5.0.
//
// Cells: cell = "AA" (14.5 x 50.5), "AAA" (10.5 x 44.5), or "custom": round cell_d x cell_l, or a block when block =
// [width, depth] is set (cell_l its height; a pocket's fourth value turns it by 90 deg).
//
// lip = "normal": the cup has the standard Gridfinity stacking lip (lip top 7 * height + 3.74), no rebate; its hood lid
// is click_lid.scad with hood_h (the same seat as every normal lid), so part="lid" and "lid_seated" are only for
// lip = "rebate".
// lip = "rebate": no stacking lip; the bin's top outer edge has a rebate (REB_W in, REB_H down) the lid's skirt slips
// over (FIT per side). The lid is a hood: outer face flush with the bin, skirt REB_W - FIT thick on the rebate, wall
// LID_W above the rim, flat top LID_T; total height lid_top above the bin's bottom. Printed upside down (flat top on the
// bed), no supports.
//   openscad --backend Manifold -D 'bin="cup.stl"' -D cells_x=2 -D cells_y=2 -D height=3 -D 'cell="AA"' \
//     -D 'pockets=[[x,y],...]' -D floor_z=1 -o x.stl battery_bin.scad
part = "bin";        // "bin", "lid" (print orientation), "lid_seated" (on the bin), "cells" (the batteries, renders)
bin = "";            // the Gridfinity cup STL (solid feet; lip_style none for "rebate", normal for "normal")
lip = "normal";      // "normal" (stacking lip) or "rebate" (no lip, a step for the rebate hood lid)
cells_x = 2; cells_y = 2; height = 3;
cell = "AA";         // "AA", "AAA" or "custom"
cell_d = 0; cell_l = 0;   // custom: diameter (round) and length (round and block)
block = [0, 0];      // custom block cells: width, depth (pockets cell + clr on each side)
pockets = [[0, 0]];   // [x, y], [x, y, floor] (a floor of its own) or [x, y, floor, 90] (a block turned)
floor_z = 1.0;       // pocket floor above the bin's bottom (pockets without their own)
clr = 0.3;           // pocket over the cell: on the diameter, on each side of a block
ch = 0.6;            // pocket top chamfer
lid_top = 56;        // lid top above the bin's bottom (bin + lid height)
empty = [];          // part=cells: pocket indices left empty in the render
cut = "";            // "y<v>" style cut-away for renders: keep y >= cut_y only
cut_y = -999;

FIT = 0.10;          // lid skirt to the rebate, per side (friction lids)
REB_W = 1.2; REB_H = 3;
LID_W = 1.8; LID_T = 1.6; LID_GAP = 0.3;   // lid wall over the rim, top plate, the thick wall starts this far over the rim
R_OUT = 3.75;
BLOCK_R = 0.5;       // block pocket corner radius (clears a square cell corner with clr 0.3)
$fn = 72;

BLOCK = cell == "custom" && block[0] > 0;
CELL = cell == "AA" ? [14.5, 50.5] : cell == "AAA" ? [10.5, 44.5] : [BLOCK ? block[0] : cell_d, cell_l];
D = CELL[0]; L = CELL[1]; P = D + clr;
TOP = 7 * height;
OX = cells_x * 21 - 0.25; OY = cells_y * 21 - 0.25;   // outer half sizes

function pfloor(p) = len(p) > 2 ? p[2] : floor_z;
function pturn(p) = len(p) > 3 ? p[3] : 0;

module outline(d = 0) { offset(r = R_OUT - d) square([2 * (OX - R_OUT), 2 * (OY - R_OUT)], center = true); }

module rrect(a, b, r) { offset(r = r) square([a - 2 * r, b - 2 * r], center = true); }

module block_pocket(f) {   // pocket for a block cell, its floor at f
  a = block[0] + clr; b = block[1] + clr;
  translate([0, 0, f]) linear_extrude(TOP) rrect(a, b, BLOCK_R);
  hull() {
    translate([0, 0, TOP - ch]) linear_extrude(0.01) rrect(a, b, BLOCK_R);
    translate([0, 0, TOP + 0.01]) linear_extrude(0.01) rrect(a + 2 * ch + 0.02, b + 2 * ch + 0.02, BLOCK_R + ch);
  }
}

module bin_part() {
  difference() {
    union() {
      import(bin);
      // fill the cup up to its rim (overlaps the walls and the solid floor, inside the outer face)
      translate([0, 0, 4.9]) linear_extrude(TOP - 4.9) outline(0.4);
    }
    if (BLOCK) for (p = pockets) translate([p[0], p[1], 0]) rotate([0, 0, pturn(p)]) block_pocket(pfloor(p));
    else for (p = pockets) translate([p[0], p[1], 0]) {
      translate([0, 0, pfloor(p)]) cylinder(d = P, h = TOP);
      translate([0, 0, TOP - ch]) cylinder(d1 = P, d2 = P + 2 * ch + 0.02, h = ch + 0.01);
    }
    // the lid rebate round the top outer edge
    if (lip == "rebate") translate([0, 0, TOP - REB_H]) linear_extrude(REB_H + 1) difference() { offset(1) outline(); outline(REB_W); }
  }
}

module lid_seated() {   // z as on the bin
  z0 = TOP - REB_H;
  difference() {
    translate([0, 0, z0]) linear_extrude(lid_top - z0) outline();
    translate([0, 0, z0 - 1]) linear_extrude(REB_H + 1 + LID_GAP) outline(REB_W - FIT);   // skirt over the rebate
    translate([0, 0, TOP]) linear_extrude(lid_top - LID_T - TOP) outline(LID_W);           // the hood
  }
}

module cells() {
  for (k = [0 : len(pockets) - 1]) if (len([for (e = empty) if (e == k) 1]) == 0) {
    p = pockets[k];
    translate([p[0], p[1], pfloor(p)]) {
      if (BLOCK) rotate([0, 0, pturn(p)]) linear_extrude(L) rrect(block[0], block[1], 1.5);
      else if (cell == "custom") {
        cylinder(d = D, h = L - 0.8);
        cylinder(d = 0.38 * D, h = L);   // + terminal
      } else {
        cylinder(d = D, h = L - (cell == "AA" ? 1 : 0.8));
        cylinder(d = cell == "AA" ? 5.5 : 3.8, h = L);   // + terminal
      }
    }
  }
}

module keep() { if (cut_y > -999) intersection() { children(); translate([-200, cut_y, -1]) cube([400, 400, 200]); } else children(); }

keep() {
  if (part == "cells") cells();
  else if (part == "lid") translate([0, 0, lid_top]) rotate([180, 0, 0]) lid_seated();
  else if (part == "lid_seated") lid_seated();
  else bin_part();
}
