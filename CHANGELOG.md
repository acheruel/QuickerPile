# QuickerPile — version history

## What's new in 0.6

- Reinforced concrete piles: moment-curvature law, cracking and factored resistance Mr
  computed from the concrete, the bars and the N of each case. This is the new default pile.
- HP piles: 12 shapes, strong or weak axis, moment at the onset of yielding.
- Group p-multipliers from the row and the spacing (AASHTO LRFD, Table 10.7.2.4-1).
- Table and envelope of all the load cases. The report and the CSV of results cover all of
  them.
- Notices when a result needs attention: large displacement, moving toe, cracked concrete,
  soil at its resistance, moment above Mr.
- Unsaved work is offered again after the page is closed.
- Fixed: a pile that ends above the last soil layer was refused.
- Faster and more reliable solution for nonlinear sections.

## What's new in 0.5.1

- New logo.
- The online app is published with each version, always at
  https://acheruel.github.io/QuickerPile/.

## What's new in 0.5

First public release.

- Lateral analysis of a single pile on nonlinear p-y springs: soft and stiff clay, ISO clay,
  API and Reese sand, weak rock, linear springs and user curves, with the Georgiadis
  correction for layered profiles.
- Stiffness by segments, user moment-curvature law, axial load with second-order effects.
- Loads at the head, imposed displacement or rotation, distributed loads, soil movement.
- Results update as the input changes. Each case is also solved with twice as many elements
  and the difference is shown.
- English and French interface, ten examples, undo and redo, printable report, CSV exports.
