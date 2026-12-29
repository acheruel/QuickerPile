# QuickerPile

Lateral analysis of a single vertical pile in layered soils with nonlinear p-y curves:
displacement, rotation, moment, shear and soil reaction along the depth. One HTML file
that runs offline in the browser, in English and French.

**Open the app: https://acheruel.github.io/QuickerPile/** · [Download the latest release](https://github.com/acheruel/QuickerPile/releases/latest)

![QuickerPile, reinforced concrete pile in clay and sand](docs/screenshots/diagrams.png)

*Version 0.6 · 2026-12-29 · Anthony Chéruel · [Version history](CHANGELOG.md)*

## Scope

- **Soils:** soft clay (Matlock), stiff clay without free water (Reese and Welch), ISO
  19901-4 clay, sand (API or Reese), weak rock (Reese), linear springs, user p-y curves,
  Georgiadis layering correction.
- **Pile:** reinforced concrete (cracking and resistance computed from the bars and N), HP
  shapes, steel tube, solid section, stiffness by segments, user moment-curvature law, free
  length, axial load with second-order effects.
- **Group:** AASHTO p-multipliers by row and spacing.
- **Loads:** head load and moment, imposed head displacement or rotation, distributed
  loads, static soil movement; up to 20 cases.
- **Output:** diagrams, table and envelope of all cases, notices, p-y curve at any depth,
  station table, printable report, CSV files of results and springs.

## Use

Open the app online, or download `QuickerPile-v<version>-<date>.html` to use it offline, in
a recent Chrome, Edge or Firefox. Nothing to install; projects stay on your computer.

> **Indicative preliminary values only; not a substitute for detailed design.**
> Static loading. No cyclic loading, pile cap, seismic analysis, axial capacity, shear or
> other code checks. The author cannot be held liable for the results.

Validation: [VALIDATION.md](VALIDATION.md) · Development: [README_DEVELOPER.md](README_DEVELOPER.md)

## Licence

© 2026 Anthony Chéruel, [GPL-3.0-or-later](LICENSE).
