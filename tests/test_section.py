"""Sections: published HP properties, independent reinforced concrete section, group multipliers."""

import copy
import math

import numpy as np
import pytest

from engine import ask, one, solve

DEFAULT = one("defaults")
CONCRETE = dict(
    copy.deepcopy(DEFAULT),
    section="concrete",
    fc=35,
    fy=400,
    bars=12,
    bar="25M",
    cover=0.09,
    phiC=0.75,
    phiS=0.9,
)

# Published by the producers: A (cm²), Ix (cm⁴), Sx (cm³), Iy (cm⁴), Sy (cm³).
PUBLISHED = {
    "HP200x54": (68.4, 4953, 488, 1677, 162),
    "HP250x62": (80.0, 8741, 711, 2984, 233),
    "HP250x85": (108, 12237, 964, 4204, 323),
    "HP310x79": (100, 16358, 1093, 5286, 346),
    "HP310x94": (119, 19646, 1296, 6368, 415),
    "HP310x110": (141, 23683, 1537, 7742, 498),
    "HP310x125": (159, 27055, 1737, 8866, 567),
    "HP310x132": (167, 28700, 1830, 9370, 599),
    "HP360x108": (138, 30343, 1753, 10864, 587),
    "HP360x132": (168, 37627, 2147, 13569, 726),
    "HP360x152": (194, 43704, 2458, 15817, 842),
    "HP360x174": (222, 50780, 2819, 18439, 975),
}


@pytest.mark.parametrize("name", PUBLISHED)
def test_hp_properties_match_the_published_tables(name):
    strong, weak = ask(
        {"call": "hp", "name": name, "axis": "strong"},
        {"call": "hp", "name": name, "axis": "weak"},
    )
    values = (
        strong["A"] * 1e4,
        strong["I"] * 1e8,
        strong["S"] * 1e6,
        weak["I"] * 1e8,
        weak["S"] * 1e6,
    )
    assert values == pytest.approx(PUBLISHED[name], rel=0.01)


def stresses(strain, c, phi_c=1.0, phi_s=1.0):
    """Concrete and steel stresses (kPa), compression positive."""
    modulus = 1000 * (3000 * math.sqrt(c["fc"]) + 6900)
    peak = 850 * c["fc"]
    top = 2 * peak / modulus
    concrete = np.where(
        strain < top,
        peak * (1 - (1 - np.clip(strain, 0, top) / top) ** 2),
        peak * (1 - 0.15 * np.clip((strain - top) / (0.0038 - top), 0, 1)),
    )
    steel = np.clip(2e8 * strain, -phi_s * 1000 * c["fy"], phi_s * 1000 * c["fy"])
    return phi_c * concrete, steel


def cracked_moment(c, axial, curvature, phi_c=1.0, phi_s=1.0):
    """Moment for a curvature, each bar at its own place on a fine angular grid."""
    radius, area = c["D"] / 2, c["bars"] * 500e-6
    ring = radius - c["cover"] - 0.0126
    angle = (np.arange(4000) + 0.5) * math.pi / 4000
    y = radius * np.cos(angle)
    strips = 2 * (radius * np.sin(angle)) ** 2 * math.pi / 4000
    bars = ring * np.cos(2 * angle)

    def forces(centre):
        fc, _ = stresses(centre + curvature * y, c, phi_c, phi_s)
        hidden, fs = stresses(centre + curvature * bars, c, phi_c, phi_s)
        net = (fs - hidden) * area / len(bars)
        return (fc * strips).sum() + net.sum(), (fc * strips * y).sum() + (
            net * bars
        ).sum()

    low, high = -0.06, 0.02
    for _ in range(60):
        middle = (low + high) / 2
        low, high = (middle, high) if forces(middle)[0] < axial else (low, middle)
    return forces(low)[1], low + curvature * radius


def resistance(c, axial, phi_c, phi_s):
    best = 0
    for curvature in np.geomspace(1e-4, 0.1, 400):
        moment, top = cracked_moment(c, axial, curvature, phi_c, phi_s)
        if top > 0.0035:
            break
        best = max(best, moment)
    return best


@pytest.mark.parametrize("axial", [-1000, 0, 1500, 4000])
def test_concrete_resistance_matches_an_independent_section(axial):
    s = one("section", c=CONCRETE, N=axial)
    assert s["Mn"] == pytest.approx(resistance(CONCRETE, axial, 1, 1), rel=6e-3)
    assert s["Mr"] == pytest.approx(resistance(CONCRETE, axial, 0.75, 0.9), rel=6e-3)


def test_concrete_resistance_is_close_to_the_rectangular_block():
    # Block of CSA A23.3: α1 = 0.85 − 0.0015 f′c, β1 = 0.97 − 0.0025 f′c, bars one by one.
    c, radius = CONCRETE, 0.4
    a1, b1 = 0.85 - 0.0015 * 35, 0.97 - 0.0025 * 35
    ring = radius - 0.09 - 0.0126
    bars = ring * np.cos(2 * math.pi * (np.arange(12) + 0.5) / 12)

    def forces(depth):
        a = min(b1 * depth, 0.8)
        half = math.acos(1 - a / radius)
        area = radius**2 * (half - math.sin(half) * math.cos(half))
        lever = 2 / 3 * (radius * math.sin(half)) ** 3 / area
        strain = 0.0035 * (1 - (radius - bars) / depth)
        steel = 500e-6 * np.clip(2e8 * strain, -360e3, 360e3)
        concrete = 0.75 * a1 * 35e3 * area
        return concrete + steel.sum(), concrete * lever + (steel * bars).sum()

    for axial in (0, 1500, 3000):
        low, high = 0.01, 2.0
        for _ in range(60):
            middle = (low + high) / 2
            low, high = (middle, high) if forces(middle)[0] < axial else (low, middle)
        s = one("section", c=c, N=axial)
        assert s["Mr"] == pytest.approx(forces(low)[1], rel=0.04)


def test_moment_curvature_law():
    s = one("section", c=CONCRETE, N=0)
    curve = np.array(s["curve"])
    assert (np.diff(curve[:, 0]) > 0).all() and (np.diff(curve[:, 1]) >= 0).all()
    # Uncracked: transformed section, and cracking at 0.4 √f′c on the extreme fibre.
    modulus = 1e3 * (3000 * math.sqrt(35) + 6900)
    ring = 0.4 - 0.09 - 0.0126
    inertia = math.pi * 0.8**4 / 64 + (2e8 / modulus - 1) * 6000e-6 * ring**2 / 2
    assert s["EI"] == pytest.approx(modulus * inertia, rel=0.01)
    cracking = 400 * math.sqrt(35) * inertia / 0.4
    assert s["Mcr"] == pytest.approx(cracking, rel=0.02)
    # Twice the cracking moment: one quarter uncracked, three quarters cracked curvature.
    target = 2 * s["Mcr"]
    mean = np.interp(target, curve[:, 1], curve[:, 0])
    grid = np.geomspace(3e-4, 1e-2, 200)
    moments = [cracked_moment(CONCRETE, 0, k)[0] for k in grid]
    cracked = np.interp(target, moments, grid)
    assert mean == pytest.approx(0.75 * cracked + 0.25 * target / s["EI"], rel=0.01)


def test_concrete_pile_softens_and_stops_at_its_resistance():
    c = copy.deepcopy(CONCRETE)
    c["cases"] = [
        dict(name="", H=h, M=0, N=0, head="free") for h in (20, 200, 400, 600)
    ]
    solid = dict(c, section="custom", I=1.0)
    small, medium, large = (solve(c, i) for i in range(3))
    solid["I"] = small["EI"] / (c["E"] * 1e6)
    assert small["y0"] == pytest.approx(solve(solid, 0)["y0"], rel=1e-3)
    assert medium["y0"] > 1.5 * solve(solid, 1)["y0"]
    assert large["maxM"]["value"] < large["section"]["Mn"]
    assert one("solve", c=c, case=3)["code"] in ("equilibrium", "domain", "unstable")


def test_hp_width_and_yield():
    c = dict(copy.deepcopy(DEFAULT), section="hp", hp="HP310x110", axis="strong")
    c.update(E=200, Fy=350, phi=0.95, D=0.31)
    s = one("section", c=c, N=800)
    assert s["Mr"] == pytest.approx(1537e-6 * (332500 - 800 / 141e-4), rel=0.01)
    assert one("section", c=c, N=6000)["Mr"] == 0


@pytest.mark.parametrize(
    "group, expected",
    [
        (dict(spacing=2.4, row="1", rows=1), 0.8),
        (dict(spacing=2.4, row="2", rows=1), 0.4),
        (dict(spacing=2.4, row="3", rows=1), 0.3),
        (dict(spacing=4.0, row="2", rows=1), 0.85),
        (dict(spacing=8.0, row="3", rows=1), 0.7),
        (dict(spacing=3.2, row="1", rows=1), 0.9),
        (dict(spacing=2.4, row="average", rows=4), 0.45),
    ],
)
def test_group_multiplier(group, expected):
    assert one("group", group=group, D=0.8) == pytest.approx(expected)
    c = dict(copy.deepcopy(DEFAULT), group=group)
    same = copy.deepcopy(DEFAULT)
    for layer in same["layers"]:
        layer["multiplier"] = expected
    assert solve(c)["y0"] == pytest.approx(solve(same)["y0"], rel=1e-9)


@pytest.mark.parametrize(
    "change",
    [
        dict(fc=90),
        dict(bar="26M"),
        dict(bars=7.5),
        dict(bars=60, bar="35M"),
        dict(cover=0.29),
        dict(momentCurve=[[0, 0], [0.01, 100]], curveN=0),
        dict(group=dict(spacing=2.0, row="1", rows=1)),
        dict(group=dict(spacing=3.0, row="4", rows=1)),
        dict(section="hp", hp="HP999", axis="strong", Fy=350, phi=0.95),
    ],
)
def test_invalid_sections_are_refused(change):
    assert not one("validate", c=dict(copy.deepcopy(CONCRETE), **change))["ok"]
    assert one("validate", c=CONCRETE)["ok"]


def test_axial_load_beyond_the_section():
    c = copy.deepcopy(CONCRETE)
    c["cases"] = [dict(name="", H=10, M=0, N=30000, head="free")]
    assert "axial force" in one("solve", c=c)["error"]


def test_borehole_deeper_than_the_pile():
    c = copy.deepcopy(DEFAULT)
    c.update(L=5)
    shallow = copy.deepcopy(c)
    shallow["layers"] = [dict(c["layers"][0], bottom=5, suBottom=35 + 20 * 5 / 6)]
    c["cases"] = shallow["cases"] = [dict(name="", H=60, M=0, head="free")]
    assert solve(c)["y0"] == pytest.approx(solve(shallow)["y0"], rel=1e-9)
