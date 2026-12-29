"""Pile response: closed-form solutions, independent solver, equilibrium, input checks."""

import copy
import math

import numpy as np
import pytest

from engine import ask, one, solve
import reference

DEFAULT = one("defaults")
EXAMPLES = {item["id"]: item["project"] for item in one("examples")}


def winkler(length=30.0, k=6000.0, **case):
    c = copy.deepcopy(DEFAULT)
    c.update(L=length, n=80)
    c["layers"] = [dict(c["layers"][0], type="linear", k=k, top=0, bottom=length)]
    c["cases"] = [dict({"name": "Winkler", "H": 100, "M": 0, "head": "free"}, **case)]
    return c


def test_long_pile_on_linear_springs_free_head():
    r = solve(winkler(M=50))
    beta = (6000 / (4 * r["EI"])) ** 0.25
    exact = 100 / (2 * r["EI"] * beta**3) + 50 / (2 * r["EI"] * beta**2)
    assert r["y0"] == pytest.approx(exact, rel=1e-4)
    for node in r["nodes"]:
        s, c = math.sin(beta * node["z"]), math.cos(beta * node["z"])
        moment = math.exp(-beta * node["z"]) * (100 / beta * s + 50 * (s + c))
        assert node["M"] == pytest.approx(moment, abs=4e-3 * r["maxM"]["value"])


def test_long_pile_on_linear_springs_fixed_rotation():
    r = solve(winkler(head="fixed"))
    beta = (6000 / (4 * r["EI"])) ** 0.25
    assert r["theta0"] == 0
    assert r["y0"] == pytest.approx(100 / (4 * r["EI"] * beta**3), rel=1e-4)
    assert r["headReaction"] == pytest.approx(-100 / (2 * beta), rel=2e-3)


def test_buckling_load_amplifies_and_is_detected():
    # Column clamped in a very stiff ground: buckling load near π²EI/(4 L²), and a
    # tip deflection multiplied by 3 (tan u − u)/u³ = 1.98 at half of it.
    c = winkler(length=20, k=1e9, H=1)
    c.update(free=10)
    c["layers"][0]["bottom"] = 10
    ei = solve(c)["EI"]
    critical = math.pi**2 * ei / (4 * 10**2)
    small, half, above = copy.deepcopy(c), copy.deepcopy(c), copy.deepcopy(c)
    small["cases"][0]["N"], half["cases"][0]["N"] = 0, 0.5 * critical
    above["cases"][0]["N"] = 1.05 * critical
    assert solve(half)["y0"] / solve(small)["y0"] == pytest.approx(1.98, rel=0.06)
    assert one("solve", c=above)["code"] == "unstable"


def plain(c, index):
    """The same pile with its stiffness and p-multipliers written out for the Python solver."""
    axial = c["cases"][index].get("N", c.get("N", 0))
    section = one("section", c=c, N=axial)
    c = copy.deepcopy(c)
    if c["section"] in ("hp", "concrete"):
        c.update(section="custom", I=section["EI"] / (c["E"] * 1e6))
    if "curve" in section:
        c.update(momentCurve=section["curve"], curveN=axial)
    if "group" in c:
        factor = one("group", group=c.pop("group"), D=c["D"])
        for layer in c["layers"]:
            layer["multiplier"] *= factor
    return c


@pytest.mark.parametrize("name", EXAMPLES)
def test_examples_match_the_python_solver(name):
    c = dict(EXAMPLES[name], n=30, steps=5)
    for index in range(len(c["cases"])):
        r, expected = solve(c, index), reference.solve(plain(c, index), index)
        y = np.array([node["y"] for node in r["nodes"]])
        assert y == pytest.approx(expected["y"], abs=2e-6 * max(abs(y)))
        assert abs(r["forceError"]) < 1e-6 and abs(r["momentError"]) < 1e-6
        toe = r["nodes"][-1]
        assert abs(toe["M"]) < 1e-3 and abs(toe["V"]) < 1e-3


@pytest.mark.parametrize("name", EXAMPLES)
def test_examples_do_not_depend_on_the_mesh(name):
    coarse = solve(EXAMPLES[name])
    fine = solve(dict(EXAMPLES[name], n=120))
    assert coarse["y0"] == pytest.approx(fine["y0"], rel=5e-3)
    assert coarse["maxM"]["value"] == pytest.approx(fine["maxM"]["value"], rel=5e-3)


def test_interfaces_free_length_and_springs():
    c = EXAMPLES["tube"]
    r = solve(c)
    depths = [node["z"] for node in r["nodes"]]
    for z in (2, 5, 10):  # ground line, water table, top of rock
        assert min(abs(z - depth) for depth in depths) < 1e-9
    assert all(node["p"] == 0 for node in r["nodes"] if node["z"] < 2)
    assert sum(s["w"] for s in r["springs"]) == pytest.approx(12)
    assert all(s["F"] == pytest.approx(s["p"] * s["w"]) for s in r["springs"])


def test_signs_and_zero_load():
    c = copy.deepcopy(DEFAULT)
    c["cases"] = [
        dict(name="+", H=100, M=20, head="free"),
        dict(name="-", H=-100, M=-20, head="free"),
        dict(name="0", H=0, M=0, head="free"),
    ]
    plus, minus, zero = (solve(c, i) for i in range(3))
    assert plus["y0"] == pytest.approx(-minus["y0"])
    assert all(node["y"] == 0 for node in zero["nodes"])


def test_uniform_soil_movement_moves_the_pile_without_bending():
    c = winkler(H=0, soilMovement=[[0, 0.02], [30, 0.02]])
    r = solve(c)
    assert [n["y"] for n in r["nodes"]] == pytest.approx([0.02] * len(r["nodes"]))
    assert abs(r["maxM"]["value"]) < 1e-3


def test_elastic_moment_curvature_law_equals_ei():
    c = winkler(M=50)
    expected = solve(c)
    ei = expected["EI"]
    c.update(momentCurve=[[0, 0], [0.01, 0.01 * ei]], curveN=0)
    assert solve(c)["y0"] == pytest.approx(expected["y0"], rel=1e-6)


def test_plateau_is_reached_by_smaller_steps():
    # Imposed head displacement with a cracked law and a full plateau, one load step.
    c = winkler(length=12, k=20000, head="clamped", H=0, yHead=0.05, thetaHead=0)
    c.update(n=8, steps=1, maxIterations=12)
    c.update(momentCurve=[[0, 0], [0.0005, 150], [0.004, 300], [0.5, 301]], curveN=0)
    r, fine = solve(c), solve(dict(c, steps=20))
    assert r["continuation"]["completedRatio"] == 1
    assert r["y0"] == pytest.approx(0.05)
    assert r["reactionH"] == pytest.approx(fine["reactionH"], rel=1e-5)
    expected = reference.solve(c)["y"]
    assert [n["y"] for n in r["nodes"]] == pytest.approx(expected, abs=1e-7)
    failed = one("solve", c=dict(c, maxIterations=1))
    assert failed["continuation"]["completedRatio"] < 1


def test_overload_gives_an_error_not_a_result():
    c = copy.deepcopy(DEFAULT)
    c["cases"][0]["H"] = 1e6
    assert one("solve", c=c)["code"] in ("equilibrium", "unstable")


def test_mesh_limit():
    c = winkler()
    rows = [{"z": 30 * j / 99, "points": [[0, 0], [1, 6000]]} for j in range(100)]
    layer = dict(c["layers"][0], type="user", curves=rows)
    c.update(n=400)
    c["layers"] = [
        dict(
            layer,
            top=i,
            bottom=i + 1,
            curves=[dict(row, z=i + row["z"] / 30) for row in rows],
        )
        for i in range(30)
    ]
    assert one("validate", c=c)["ok"]
    assert "limit 600" in one("solve", c=c)["error"]


def change(path, value):
    def edit(c):
        *keys, last = path
        for key in keys:
            c = c[key]
        c[last] = value

    return edit


@pytest.mark.parametrize(
    "edit",
    [
        change(["E"], -1),
        change(["n"], 401),
        change(["n"], 10.5),
        change(["L"], None),
        change(["unknown"], 1),
        change(["kind"], "cyclic"),
        change(["date"], "2026-02-30"),
        change(["name"], {"a": 1}),
        change(["layers", 1, "top"], 6.2),
        change(["layers", 1, "bottom"], 12),
        change(["layers", 0, "type"], "mud"),
        change(["layers", 0, "suTop"], 0),
        change(["cases"], []),
        change(["cases", 0, "N"], "a"),
        change(["cases", 0, "head"], "clamped"),
        change(["cases", 0, "soilMovement"], [[0, 0.01], [5, 0]]),
        change(["momentCurve"], [[0, 0], [0.01, 100], [0.02, 50]]),
    ],
)
def test_invalid_input_is_refused(edit):
    c = copy.deepcopy(DEFAULT)
    edit(c)
    answer = one("validate", c=c)
    assert not answer["ok"] and answer["errors"]


def test_spring_csv():
    rows = one("springCsv", c=EXAMPLES["default"]).lstrip("\ufeff").split("\r\n")
    assert rows[0].startswith("node,z_m,soil_depth_m")
    width = len(rows[0].split(","))
    assert all(len(row.split(",")) == width for row in rows)
    assert any(",mobilized," in row for row in rows)
