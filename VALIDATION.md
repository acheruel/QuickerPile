# Validation

These checks run on every pull request (`python -m pytest tests`). They verify the
equations and their numerical solution. They do not show that a soil model suits a site.

| Check | Reference | Tolerance |
|---|---|---|
| Long pile on linear springs, free head, H + M: head displacement | Closed form (beam on elastic foundation) | 0.01 % |
| Same pile: moment along the depth | Closed form | 0.4 % of the maximum |
| Long pile, fixed rotation: head displacement and moment | Closed form | 0.01 % and 0.2 % |
| Column clamped in stiff ground under N: amplification and buckling | Euler beam-column | 6 % (ground flexibility) |
| Matlock, stiff clay, API sand, weak rock: capacity and characteristic points | Published equations, computed separately | 10⁻⁶ |
| ISO clay: normalized curves for six OCR and plasticity pairs, four capacities | Tabulated values and hand calculation | 10⁻⁶ |
| All soil laws: 60 points each | Independent Python code | 10⁻⁷ |
| Ten examples: displacement along the whole pile | Independent Python solver (`tests/reference.py`) | 2 × 10⁻⁶ of the maximum |
| Ten examples: force and moment equilibrium | Statics | 10⁻⁶ |
| Ten examples: 60 and 120 elements, head displacement and maximum moment | Mesh refinement | 0.5 % |
| Uniform soil movement: rigid translation without bending | Statics | 10⁻³ kN·m |
| Exported p-y curves: linear interpolation between points | Engine curve | 0.1 % of pu |

The independent solver uses the same published soil equations, written separately in Python,
with a different integration of the beam stiffness and a dense LAPACK solution.

## Limits of these checks

- No comparison with field load tests is included.
- The static coefficient Bs of the Reese sand and the normalized curves of the ISO clay were
  transcribed from reproductions of the published figures and tables.
- The combination of ISO clay and the Georgiadis correction is checked numerically only.
