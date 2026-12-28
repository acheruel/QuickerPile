"""p-y laws against their published equations and the independent Python code."""

import copy
import math

import pytest

from engine import ask, one
import reference

DEFAULT = one("defaults")
CLAY, SAND = DEFAULT["layers"]


def profile(layer, **changes):
    c = copy.deepcopy(DEFAULT)
    c["layers"] = [dict(copy.deepcopy(layer), top=0, bottom=16, **changes)]
    return c


ISO = dict(type="iso_clay", ocrTop=10, ocrBottom=4, plasticity=20, gap="yes")
ISO.update(teRatio=0.9, alphaAvg=0, su0=0)
ROCK = dict(type="weak_rock", qu=1000, Erm=100000, RQD=50, krm=0.0001)
LAWS = {
    "matlock": profile(CLAY),
    "stiff clay": profile(
        CLAY, type="stiff_clay", suTop=80, suBottom=140, eps50=0.005, suAvg=0
    ),
    "iso clay": profile(CLAY, **ISO),
    "api sand": profile(SAND),
    "reese sand": profile(SAND, type="reese_sand"),
    "weak rock": profile(CLAY, **ROCK),
    "linear": profile(CLAY, type="linear", k=6000),
    "georgiadis": dict(copy.deepcopy(DEFAULT), layering="georgiadis"),
}


@pytest.mark.parametrize("name", LAWS)
def test_curve_matches_the_python_code(name):
    c = LAWS[name]
    points = [
        (sign * y, z)
        for z in (0, 0.4, 3, 7.5, 16)
        for y in (0, 1e-9, 5e-5, 1e-3, 0.02, 0.16)
        for sign in (1, -1)
    ]
    actual = ask(*(dict(call="curve", y=y, z=z, c=c) for y, z in points))
    for (y, z), law in zip(points, actual):
        expected = reference.curve(y, z, c)
        assert law["p"] == pytest.approx(expected["p"], rel=1e-7, abs=1e-7)
        assert law["sigma"] == pytest.approx(expected["sigma"], abs=1e-9)


@pytest.mark.parametrize("name", LAWS)
def test_tangent_is_the_slope_of_the_curve(name):
    y = 0.0002 if name == "weak rock" else 0.0107
    low, law, high = ask(
        *(dict(call="curve", y=y + d, z=3.1, c=LAWS[name]) for d in (-1e-8, 0, 1e-8))
    )
    slope = (high["p"] - low["p"]) / 2e-8
    assert law["tangent"] == pytest.approx(slope, rel=1e-5, abs=1e-3)


def test_matlock():
    c, y50 = LAWS["matlock"], 2.5 * 0.01 * 0.8
    half, full = ask(*(dict(call="curve", y=k * y50, z=3, c=c) for k in (1, 8)))
    su, sigma = 35 + 20 * 3 / 16, 2 * 18 + 1 * (20 - 9.81)
    pu = min((3 + sigma / su + 0.5 * 3 / 0.8) * su * 0.8, 9 * su * 0.8)
    assert half["pu"] == pytest.approx(pu)
    assert half["p"] == pytest.approx(0.5 * pu)
    assert full["p"] == pytest.approx(pu)


def test_stiff_clay():
    c, y50 = LAWS["stiff clay"], 2.5 * 0.005 * 0.8
    half, full, past = ask(
        *(dict(call="curve", y=k * y50, z=3, c=c) for k in (1, 16, 20))
    )
    su = 80 + 60 * 3 / 16
    sigma, average = 2 * 18 + 10.19, (80 + su) / 2
    pu = min((3 + sigma / average + 0.5 * 3 / 0.8) * su * 0.8, 9 * su * 0.8)
    assert half["pu"] == pytest.approx(pu)
    assert half["p"] == pytest.approx(0.5 * pu)
    assert full["p"] == pytest.approx(pu)
    assert past["tangent"] == 0


def test_api_sand():
    z, d, phi = 3.0, 0.8, math.radians(34)
    law = one("curve", y=0.004, z=z, c=LAWS["api sand"])
    sigma = 2 * 18 + 10.19
    beta, k0 = math.pi / 4 + phi / 2, 0.4
    tb, tm = math.tan(beta), math.tan(beta - phi)
    c1 = (
        k0 * math.tan(phi) * math.sin(beta) / (tm * math.cos(phi / 2))
        + tb**2 * math.tan(phi / 2) / tm
        + k0 * tb * (math.tan(phi) * math.sin(beta) - math.tan(phi / 2))
    )
    ka = math.tan(math.pi / 4 - phi / 2) ** 2
    c3 = ka * (tb**8 - 1) + k0 * math.tan(phi) * tb**4
    ps = min((c1 * z + (tb / tm - ka) * d) * sigma, c3 * d * sigma)
    pu = max(3 - 0.8 * z / d, 0.9) * ps
    assert law["pu"] == pytest.approx(pu)
    assert law["p"] == pytest.approx(pu * math.tanh(30000 * z * 0.004 / pu))


def test_weak_rock():
    c, yrm = LAWS["weak rock"], 0.0001 * 0.8
    top, deep, half, full = ask(
        *(
            dict(call="curve", y=y, z=z, c=c)
            for y, z in ((0, 0), (0, 2.4), (yrm, 0), (16 * yrm, 0))
        )
    )
    pur = (1 - 2 * 50 / 300) * 1000 * 0.8
    assert top["pu"] == pytest.approx(pur)
    assert top["tangent"] == pytest.approx(100 * 100000)
    assert deep["pu"] == pytest.approx(5.2 * pur)
    assert deep["tangent"] == pytest.approx(500 * 100000)
    assert half["p"] == pytest.approx(0.5 * pur)
    assert full["p"] == pytest.approx(pur)


# y/D at p/pu = 0.05, 0.2, 0.3, 0.5 and 1.
@pytest.mark.parametrize(
    "ocr, plasticity, ys",
    [
        (2, 40, [0.0003, 0.003, 0.0053, 0.014, 0.25]),
        (4, 40, [0.0004, 0.004, 0.008, 0.024, 0.3]),
        (10, 40, [0.0005, 0.005, 0.011, 0.034, 0.4]),
        (2, 30, [0.0001, 0.001, 0.0018, 0.0048, 0.083]),
        (4, 30, [0.0002, 0.002, 0.004, 0.012, 0.15]),
        (10, 30, [0.0003, 0.0033, 0.0073, 0.023, 0.27]),
    ],
)
def test_iso_normalized_curves(ocr, plasticity, ys):
    c = profile(CLAY, **{**ISO, "ocrTop": ocr, "ocrBottom": ocr})
    c["layers"][0]["plasticity"] = plasticity
    laws = ask(*(dict(call="curve", y=y * c["D"], z=15, c=c) for y in ys))
    ratios = [law["p"] / law["pu"] for law in laws]
    assert ratios == pytest.approx([0.05, 0.2, 0.3, 0.5, 1])


# D = 1 m, Su = 100 kPa, γ′ = 10 kN/m³, α = 0.5: computed by hand.
@pytest.mark.parametrize(
    "z, gap, ratio, pu",
    [
        (2, "yes", 0.9, 599.5131748804725),
        (2, "yes", 1, 632.3847946454924),
        (0.5, "no", 0.9, 850.8375329291113),
        (20, "yes", 0.9, 1050),
    ],
)
def test_iso_capacity(z, gap, ratio, pu):
    c = profile(CLAY, **{**ISO, "gap": gap, "teRatio": ratio, "alphaAvg": 0.5})
    c.update(L=30, D=1, water=0)
    c["layers"][0].update(bottom=30, gammaSat=19.81, suTop=100, suBottom=100)
    assert one("curve", y=1, z=z, c=c)["pu"] == pytest.approx(pu)


def test_rock_depth_runs_from_the_top_of_the_rock():
    split = copy.deepcopy(LAWS["weak rock"])
    whole = split["layers"][0]
    split["layers"] = [dict(whole, bottom=4), dict(whole, top=4)]
    a, b = ask(
        *(dict(call="curve", y=1e-4, z=5, c=c) for c in (LAWS["weak rock"], split))
    )
    assert a["p"] == pytest.approx(b["p"])


def test_user_curves_interpolate_and_never_extrapolate():
    rows = [
        {"z": 0, "points": [[0, 0], [0.1, 100]]},
        {"z": 16, "points": [[0, 0], [0.01, 20]]},
    ]
    c = profile(CLAY, type="user")
    c["layers"][0]["curves"] = rows
    top, middle, negative, past = ask(
        *(
            dict(call="curve", y=y, z=z, c=c)
            for y, z in ((0.05, 0), (0.005, 8), (-0.005, 8), (0.05, 8))
        )
    )
    assert top["p"] == pytest.approx(50)
    assert middle["p"] == pytest.approx(7.5)
    assert negative["p"] == pytest.approx(-7.5)
    assert past["code"] == "domain"


def test_energy_derivative_is_the_force():
    points = [[0, 0], [0.1, 10], [0.2, 10], [0.3, 20]]
    c = profile(CLAY, type="user", multiplier=0.3)
    c["layers"][0]["curves"] = [
        {"z": 0, "points": points},
        {"z": 16, "points": [[0, 0], [0.1, 40], [0.2, 60], [0.3, 60]]},
    ]
    a, b = ask(*(dict(call="tableEnergy", y=y, points=points) for y in (0.15, 0.25)))
    assert (a, b) == pytest.approx((1, 2.125))
    for y in (-0.25, -0.05, 0.15):
        low, high, law = ask(
            dict(call="energy", y=y - 1e-6, z=5, c=c),
            dict(call="energy", y=y + 1e-6, z=5, c=c),
            dict(call="curve", y=y, z=5, c=c),
        )
        assert (high - low) / 2e-6 == pytest.approx(law["p"], rel=1e-6)


@pytest.mark.parametrize("name", LAWS)
def test_exported_curve_stays_within_tolerance(name):
    sample = one("sample", z=3, c=LAWS[name])
    assert sample["maxError"] <= 1e-3
    ys = [y for y, _ in sample["points"]]
    assert ys == sorted(set(ys))
