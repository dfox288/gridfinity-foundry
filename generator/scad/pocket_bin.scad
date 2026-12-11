// Pocket bin (Reza 2026-12-08, Q20913/Q20915): fitted pockets, one per thing, cut into a solid Gridfinity bin with the
// normal stacking lip, each with finger notches. The bin is the battery bins' cup (battery_bin.scad): a Gridfinity
// Extended basic cup with solid feet, filled up to 7 * height; the pockets go down from there. server/pocket_bin.py
// picks the pockets, their floor and the notches (from makerlab gridfinity-bins/scad/pocket_bin.scad, one traced
// outline there; here any number of pockets).
//   openscad --backend Manifold -D 'bin="cup.stl"' -D cells_x=2 -D cells_y=1 -D height=3 \
//     -D 'outlines=[[[x,y],...],...]' -D floor_z=12.5 -D 'notches=[[x,y,r],...]' -o x.stl pocket_bin.scad
part = "bin";            // "bin", or "things" (the pockets as slabs, for renders)
bin = "";                // the cup STL (solid feet, normal lip)
cells_x = 1; cells_y = 1; height = 3;
outlines = [[[-10, -5], [10, -5], [10, 5], [-10, 5]]];   // the pockets, mm, bin centred at 0
floor_z = 7;             // pocket floor above the bin's bottom
notches = [];            // finger notches [x, y, r]: upright round scoops down to the floor
edge = 2.9;              // pockets and notches stay this far in from the outer face (the lip reaches 2.63 in)
thing_h = 5;             // part = "things": their height
ch = 0.4;                // chamfer round the pockets' top edge

R_OUT = 3.75;
TOP = 7 * height;
OX = cells_x * 21 - 0.25; OY = cells_y * 21 - 0.25;
$fn = 72;

module outer(d = 0) { offset(r = R_OUT - d) square([2 * (OX - R_OUT), 2 * (OY - R_OUT)], center = true); }
module inner() { offset(delta = -edge) outer(); }

module pockets2d() { for (o = outlines) polygon(o); }

module cuts() {
  intersection() {
    translate([0, 0, floor_z]) linear_extrude(TOP + 10) inner();
    union() {
      translate([0, 0, floor_z]) linear_extrude(TOP + 10) pockets2d();
      // a small chamfer round the pockets' top edge (two steps)
      translate([0, 0, TOP - ch]) linear_extrude(ch + 10) offset(delta = ch / 2) pockets2d();
      translate([0, 0, TOP - ch / 2]) linear_extrude(ch + 10) offset(delta = ch) pockets2d();
      // turned half a facet: no corner of the notch lies on the pocket's straight side through its centre (a corner
      // there leaves edges shared by four faces after the union)
      for (n = notches) translate([n[0], n[1], floor_z]) rotate(180 / $fn) cylinder(r = n[2], h = TOP + 10);
    }
  }
}

if (part == "things") linear_extrude(thing_h) offset(delta = -0.26) pockets2d();
else difference() {
  union() {
    import(bin);
    translate([0, 0, 4.9]) linear_extrude(TOP - 4.9) outer(0.4);   // fill the cup up to its rim
  }
  cuts();
}
