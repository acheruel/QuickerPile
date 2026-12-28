"""Independent NumPy solver used to check the JavaScript engine.

Curvature is integrated numerically and the system is solved with a dense LAPACK
solver. Units: kN and m. The application does not use this file.
"""

import math
import numpy as np


def stress(x, c):
    total = 0.0
    for layer in c["layers"]:
        end = min(x, layer["bottom"])
        start = layer["top"]
        if end <= start:
            continue
        dry = max(0.0, min(end, c["water"]) - start)
        total += dry * layer["gammaDry"] + (end - start - dry) * (
            layer["gammaSat"] - 9.81
        )
    return total


def curve(y, x, c):
    if x < 0:
        return dict(p=0.0, tangent=0.0, pu=0.0, sigma=0.0)
    if "_equivalent" not in c and (
        c.get("layering") == "georgiadis"
        or any(l["type"] == "iso_clay" for l in c["layers"])
    ):
        c = prepare_soil(c)
    layer = c.get("_material") or next(
        (a for a in c["layers"] if a["top"] - 1e-10 <= x < a["bottom"] - 1e-10),
        c["layers"][-1],
    )
    equivalent = (
        c.get("_equivalent", [l["top"] for l in c["layers"]])[c["layers"].index(layer)]
        + x
        - layer["top"]
    )
    sig = stress(x, c)
    a = abs(y)
    sign = 1 if y > 0 else -1 if y < 0 else 0
    if layer["type"] in ["clay", "stiff_clay"]:
        su = np.interp(
            x, [layer["top"], layer["bottom"]], [layer["suTop"], layer["suBottom"]]
        )
        stiff = layer["type"] == "stiff_clay"
        if stiff and layer.get("suAvg", 0) > 0:
            average = layer["suAvg"]
        elif stiff and x > 0:
            total = 0.0
            for upper in c["layers"]:
                depth = min(x, upper["bottom"]) - upper["top"]
                if depth > 0:
                    total += upper["suTop"] * depth + 0.5 * (
                        upper["suBottom"] - upper["suTop"]
                    ) * depth**2 / (upper["bottom"] - upper["top"])
            average = total / x
        else:
            average = su
        power, limit, j = (0.25, 16, 0.5) if stiff else (1 / 3, 8, layer["J"])
        overburden = (
            sig * equivalent / x / average
            if c.get("layering") == "georgiadis" and x
            else sig / average
        )
        pu = min(
            (3 + overburden + j * equivalent / c["D"]) * su * c["D"], 9 * su * c["D"]
        )
        y50 = 2.5 * layer["eps50"] * c["D"]
        cutoff = c["regularization"] * y50
        if a <= cutoff:
            tangent = 0.5 * pu * c["regularization"] ** power / cutoff
            p = tangent * y
        elif a < limit * y50:
            p = sign * 0.5 * pu * (a / y50) ** power
            tangent = 0.5 * power * pu / y50 * (a / y50) ** (power - 1)
        else:
            p, tangent = sign * pu, 0.0
    elif layer["type"] in ("sand", "reese_sand"):
        phi = math.radians(layer["phi"])
        beta = math.pi / 4 + phi / 2
        tb, tm, th, ta = (
            math.tan(beta),
            math.tan(beta - phi),
            math.tan(phi / 2),
            math.tan(math.pi / 4 - phi / 2),
        )
        c1 = (
            0.4 * math.tan(phi) * math.sin(beta) / (tm * math.cos(phi / 2))
            + tb**2 * th / tm
            + 0.4 * tb * (math.tan(phi) * math.sin(beta) - th)
        )
        c2 = tb / tm - ta**2
        c3 = 0.4 * math.tan(phi) * tb**4 + ta**2 * (tb**8 - 1)
        shallow_sig = (
            sig * equivalent / x if layer["type"] == "reese_sand" and x else sig
        )
        ps = min(shallow_sig * (c1 * equivalent + c2 * c["D"]), c3 * sig * c["D"])
        initial = layer["k"] * equivalent
        if layer["type"] == "sand":
            pu = max(0.9, 3 - 0.8 * equivalent / c["D"]) * ps
            value = math.tanh(initial * y / pu) if pu else 0.0
            p, tangent = pu * value, initial * (1 - value**2) if pu else 0.0
        else:
            asc, bsc = (
                np.interp(equivalent / c["D"], table[:, 0], table[:, 1])
                for table in (SAND_A, SAND_B)
            )
            ym, yu = c["D"] / 60, 3 * c["D"] / 80
            pm = bsc * ps
            pu = asc * ps
            p = tangent = 0.0
            if pu and initial:
                slope = (pu - pm) / (yu - ym)
                power = slope * ym / pm
                if a < ym:
                    envelope = pm * (a / ym) ** power
                    gradient = power * envelope / a if a else math.inf
                elif a < yu:
                    envelope = pm + slope * (a - ym)
                    gradient = slope
                else:
                    envelope, gradient = pu, 0.0
                p, tangent = (
                    (initial * y, initial)
                    if initial * a <= envelope
                    else (sign * envelope, gradient)
                )
    elif layer["type"] == "iso_clay":
        su = float(
            np.interp(
                x, [layer["top"], layer["bottom"]], [layer["suTop"], layer["suBottom"]]
            )
        )
        su0 = layer.get("su0", 0) or c["layers"][0]["suTop"]
        alpha = layer.get("alphaAvg", 0) or c["_alpha"]
        npd = 9 + 3 * alpha
        rate = (
            max(0, (su - su0) / x)
            if x
            else max(
                0,
                (layer["suBottom"] - layer["suTop"]) / (layer["bottom"] - layer["top"]),
            )
        )
        lam = su0 / (rate * c["D"]) if rate else math.inf
        d = max(14.5, 16.8 - 2.3 * math.log10(lam))
        npo = min(
            npd,
            11 + alpha - 8.78 * max(0, 1 - (equivalent / (d * c["D"])) ** 0.6) ** 1.35,
        )
        npile = min(npd, npo + sig / su) if layer["gap"] == "yes" else min(npd, 2 * npo)
        correction = 1 + (layer["teRatio"] - 1) * (npd - npile) / (npd - (2.22 + alpha))
        pu = (
            (
                min(npd, correction * npo + sig / su)
                if layer["gap"] == "yes" and npile < npd
                else npile
            )
            * su
            * c["D"]
        )
        ocr = float(
            np.interp(
                x,
                [layer["top"], layer["bottom"]],
                [layer["ocrTop"], layer["ocrBottom"]],
            )
        )
        ys = (
            np.array(
                [
                    np.interp(ocr, [2, 4, 10], row)
                    for row in ISO_Y[0 if layer["plasticity"] > 30 else 1]
                ]
            )
            * c["D"]
        )
        index = int(np.clip(np.searchsorted(ys, a), 1, len(ys) - 1))
        p = sign * float(np.interp(a, ys, ISO_P)) * pu
        tangent = (
            pu * (ISO_P[index] - ISO_P[index - 1]) / (ys[index] - ys[index - 1])
            if a < ys[-1]
            else 0.0
        )
    elif layer["type"] == "linear":
        p, tangent, pu = layer["k"] * y, layer["k"], None
    elif layer["type"] == "weak_rock":
        index = c["layers"].index(layer)
        while index > 0 and c["layers"][index - 1]["type"] == "weak_rock":
            index -= 1
        xr = x - c["layers"][index]["top"]
        alpha = 1 - 2 * layer["RQD"] / 300
        pu = alpha * layer["qu"] * c["D"] * min(1 + 1.4 * xr / c["D"], 5.2)
        kir = layer["Erm"] * min(100 + 400 * xr / (3 * c["D"]), 500)
        yrm = layer["krm"] * c["D"]
        ya = (pu / (2 * yrm**0.25 * kir)) ** (4 / 3)
        if a <= ya:
            p, tangent = kir * y, kir
        elif a < 16 * yrm:
            p = sign * 0.5 * pu * (a / yrm) ** 0.25
            tangent = pu / (8 * yrm) * (a / yrm) ** (-0.75)
        else:
            p, tangent = sign * pu, 0.0
    else:
        curves = layer["curves"]
        depths = [v["z"] for v in curves]
        if x < depths[0] - 1e-10 or x > depths[-1] + 1e-10:
            raise ValueError("Depth out of range")
        j = int(np.clip(np.searchsorted(depths, x, side="left"), 1, len(curves) - 1))
        ratio = (x - depths[j - 1]) / (depths[j] - depths[j - 1])

        def local(row):
            points = np.array(row["points"])
            if a > points[-1, 0] + 1e-12:
                raise ValueError("Displacement out of range")
            q = int(
                np.clip(
                    np.searchsorted(points[:, 0], a, side="left"), 1, len(points) - 1
                )
            )
            slope = (points[q, 1] - points[q - 1, 1]) / (
                points[q, 0] - points[q - 1, 0]
            )
            return np.array(
                [sign * np.interp(a, points[:, 0], points[:, 1]), slope, points[-1, 1]]
            )

        if ratio <= 1e-12:
            p, tangent, pu = local(curves[j - 1])
        elif ratio >= 1 - 1e-12:
            p, tangent, pu = local(curves[j])
        else:
            p, tangent, pu = (1 - ratio) * local(curves[j - 1]) + ratio * local(
                curves[j]
            )
    m = layer["multiplier"]
    return dict(
        p=float(p * m),
        tangent=float(tangent * m),
        pu=float(pu * m) if pu is not None else None,
        sigma=sig,
        equivalentDepth=equivalent,
    )


ISO_P = np.array([0, 0.05, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.975, 1])
ISO_Y = [
    np.array(
        [
            [
                0,
                0.0003,
                0.003,
                0.0053,
                0.009,
                0.014,
                0.022,
                0.032,
                0.05,
                0.082,
                0.15,
                0.25,
            ],
            [
                0,
                0.0004,
                0.004,
                0.008,
                0.015,
                0.024,
                0.036,
                0.055,
                0.084,
                0.14,
                0.23,
                0.3,
            ],
            [0, 0.0005, 0.005, 0.011, 0.021, 0.034, 0.052, 0.078, 0.12, 0.19, 0.3, 0.4],
        ]
    ).T,
    np.array(
        [
            [
                0,
                0.0001,
                0.001,
                0.0018,
                0.003,
                0.0048,
                0.0073,
                0.011,
                0.017,
                0.027,
                0.05,
                0.083,
            ],
            [
                0,
                0.0002,
                0.002,
                0.004,
                0.0075,
                0.012,
                0.018,
                0.027,
                0.042,
                0.07,
                0.11,
                0.15,
            ],
            [
                0,
                0.0003,
                0.0033,
                0.0073,
                0.014,
                0.023,
                0.035,
                0.052,
                0.08,
                0.13,
                0.2,
                0.27,
            ],
        ]
    ).T,
]
SAND_A = np.array(
    [
        [0, 2.88],
        [0.5, 2.497],
        [1, 2.113],
        [1.5, 1.73],
        [2, 1.47],
        [2.5, 1.24],
        [3, 1.05],
        [3.5, 0.95],
        [4, 0.9],
        [4.5, 0.88],
        [5, 0.88],
    ]
)
SAND_B = np.array(
    [
        [0, 2.2],
        [0.25, 2.06058],
        [0.5, 1.90901],
        [0.75, 1.75706],
        [1, 1.6062],
        [1.25, 1.45879],
        [1.5, 1.31352],
        [1.75, 1.19816],
        [2, 1.0946],
        [2.25, 0.99472],
        [2.5, 0.89609],
        [2.75, 0.7974],
        [3, 0.71742],
        [3.25, 0.65983],
        [3.5, 0.61231],
        [3.75, 0.56916],
        [4, 0.54395],
        [4.25, 0.52071],
        [4.5, 0.50443],
        [4.75, 0.5],
        [5, 0.5],
    ]
)


def simpson(fn, a, b, n=100):
    values = np.array([fn(x) for x in np.linspace(a, b, n + 1)])
    return (
        (b - a)
        / (3 * n)
        * (values[0] + values[-1] + 4 * sum(values[1:-1:2]) + 2 * sum(values[2:-1:2]))
    )


def prepare_soil(c):
    if "_equivalent" in c:
        return c
    result = dict(c, _equivalent=[l["top"] for l in c["layers"]], _alpha=0.0)
    active = [
        l
        for l in c["layers"]
        if l["top"] < min(c["L"] - c["free"], 20 * c["D"]) and l["bottom"] > 0
    ]
    if any(l["type"] == "iso_clay" for l in c["layers"]) and all(
        l["type"] in ("clay", "stiff_clay", "iso_clay") for l in active
    ):
        limit = min(c["L"] - c["free"], 20 * c["D"])
        total = 0.0
        for l in active:
            end = min(limit, l["bottom"])
            if end <= l["top"]:
                continue

            def adhesion(x):
                sig = stress(x, c)
                if not sig:
                    return 0.0
                su = np.interp(x, [l["top"], l["bottom"]], [l["suTop"], l["suBottom"]])
                psi = su / sig
                return min(1, 0.5 * psi ** (-0.5 if psi <= 1 else -0.25))

            total += simpson(adhesion, l["top"], end, 200)
        result["_alpha"] = total / limit
    if c.get("layering") == "georgiadis":
        force = 0.0
        for i, l in enumerate(c["layers"]):
            if i:
                material = dict(
                    l,
                    top=0,
                    bottom=10000,
                    suBottom=l.get("suTop"),
                    ocrBottom=l.get("ocrTop"),
                )
                homogeneous = dict(result, layers=[material], _equivalent=[0.0])

                def capacity(h):
                    return simpson(lambda x: curve(0, x, homogeneous)["pu"], 0, h)

                high = max(l["top"], 1.0)
                while capacity(high) < force:
                    high *= 2
                    if high > 10000:
                        raise ValueError("Equivalent depth out of range")
                low = 0.0
                for _ in range(40):
                    middle = (low + high) / 2
                    if capacity(middle) < force:
                        low = middle
                    else:
                        high = middle
                result["_equivalent"][i] = (low + high) / 2
            end = min(l["bottom"], c["L"] - c["free"])
            if end > l["top"]:
                force += simpson(
                    lambda x: curve(0, x, dict(result, _material=l))["pu"],
                    l["top"],
                    end,
                )
    return result


def shapes(t, h):
    return np.array(
        [
            1 - 3 * t * t + 2 * t**3,
            h * (t - 2 * t * t + t**3),
            3 * t * t - 2 * t**3,
            h * (-t * t + t**3),
        ]
    )


def beam(z, ei):
    """K = integral of EI B''^T B'' dz; the engine uses the closed form."""
    k = np.zeros((2 * len(z), 2 * len(z)))
    for e, h in enumerate(np.diff(z)):
        for xi in [-1 / math.sqrt(3), 1 / math.sqrt(3)]:
            t = (xi + 1) / 2
            curvature = np.array(
                [
                    (-6 + 12 * t) / h**2,
                    (-4 + 6 * t) / h,
                    (6 - 12 * t) / h**2,
                    (-2 + 6 * t) / h,
                ]
            )
            k[2 * e : 2 * e + 4, 2 * e : 2 * e + 4] += (
                ei * h / 2 * np.outer(curvature, curvature)
            )
    return k


def mesh(c, case_index=0):
    case = c["cases"][case_index]
    sites = sorted(
        set(
            [0.0, c["L"], c["free"]]
            + [c["free"] + c["water"]]
            + [c["free"] + s for l in c["layers"] for s in (l["top"], l["bottom"])]
            + [
                c["free"] + r["z"]
                for l in c["layers"]
                if l["type"] == "user"
                for r in l["curves"]
            ]
            + [x for q in case.get("distributed", []) for x in (q["top"], q["bottom"])]
            + [c["free"] + p[0] for p in case.get("soilMovement", [])]
        )
    )
    sites = sorted(
        set(
            sites
            + [
                v
                for section in c.get("sections", [])
                for v in (section["top"], section["bottom"])
            ]
        )
    )
    sites = [s for s in sites if 0 <= s <= c["L"]]
    physical = []
    for s in sites:
        if physical and s - physical[-1] <= 1e-12 * c["L"]:
            continue
        if physical and s - physical[-1] < 1e-7 * c["L"]:
            raise ValueError("Two interfaces are too close")
        physical.append(s)
    for i in range(1, c["n"]):
        s = i * c["L"] / c["n"]
        if all(abs(s - t) >= c["L"] / c["n"] / 4 for t in physical):
            physical.append(s)
    z = np.array(sorted(physical))
    dense_bytes = 4 * (2 * len(z)) ** 2 * 8
    if len(z) - 1 > 600 or dense_bytes > 64 * 1024 * 1024:
        raise ValueError("Mesh too large")
    return z


def table_energy(value, points):
    points = np.asarray(points)
    y = min(abs(value), points[-1, 0])
    j = max(1, min(len(points) - 1, int(np.searchsorted(points[:, 0], y))))
    h = y - points[j - 1, 0]
    a, p = points[j - 1]
    b, q = points[j]
    return float(
        np.trapezoid(points[:j, 1], points[:j, 0])
        + p * h
        + (q - p) * h * h / (2 * (b - a))
    )


def soil_energy(y, depth, c):
    layer = next(
        (l for l in c["layers"] if l["top"] - 1e-10 <= depth < l["bottom"] - 1e-10),
        c["layers"][-1],
    )
    if layer["type"] == "linear":
        return 0.5 * layer["k"] * y * y * layer["multiplier"]
    rows = layer["curves"]
    j = max(1, min(len(rows) - 1, int(np.searchsorted([r["z"] for r in rows], depth))))
    a, b = rows[j - 1 : j + 1]
    t = (depth - a["z"]) / (b["z"] - a["z"])
    return (
        (1 - t) * table_energy(y, a["points"]) + t * table_energy(y, b["points"])
    ) * layer["multiplier"]


def bending_law(kappa, section):
    law = section.get("momentCurve")
    if law is None:
        return dict(M=section["EI"] * kappa, tangent=section["EI"], EI=section["EI"])
    table = np.asarray(law)
    value = abs(kappa)
    if value > table[-1, 0] + 1e-12:
        raise ValueError("Curvature out of range")
    j = int(np.clip(np.searchsorted(table[:, 0], value), 1, len(table) - 1))
    slope = (table[j, 1] - table[j - 1, 1]) / (table[j, 0] - table[j - 1, 0])
    moment = float(np.sign(kappa) * np.interp(value, table[:, 0], table[:, 1]))
    return dict(
        M=moment, tangent=float(slope), EI=moment / kappa if kappa else float(slope)
    )


def solve(c, case_index=0):
    c = (
        prepare_soil(c)
        if c.get("layering") == "georgiadis"
        or any(l["type"] == "iso_clay" for l in c["layers"])
        else c
    )
    z = mesh(c, case_index)
    section = c["section"]
    inertia = (
        c["I"]
        if section == "custom"
        else math.pi
        / 64
        * (c["D"] ** 4 - ((c["D"] - 2 * c["t"]) ** 4 if section == "tube" else 0))
    )
    ei = c["E"] * 1e6 * inertia
    sections = [
        next(
            (s for s in c.get("sections", []) if s["top"] <= (a + b) / 2 < s["bottom"]),
            dict(EI=ei, momentCurve=c.get("momentCurve")),
        )
        for a, b in zip(z[:-1], z[1:])
    ]
    k = np.zeros((2 * len(z), 2 * len(z)))
    for e, h in enumerate(np.diff(z)):
        k[2 * e : 2 * e + 4, 2 * e : 2 * e + 4] += beam(
            np.array([0.0, h]), sections[e]["EI"]
        )
    nonlinear = any(s.get("momentCurve") for s in sections)
    sections = [
        dict(
            s,
            momentCurve=np.asarray(s["momentCurve"]) if s.get("momentCurve") else None,
        )
        for s in sections
    ]
    axial = c["cases"][case_index].get("N", c.get("N", 0))
    geometric = np.zeros_like(k)
    gx, gw = np.polynomial.legendre.leggauss(3)
    for e, h in enumerate(np.diff(z)):
        for xi, w in zip(gx, gw):
            t = (xi + 1) / 2
            rotation = np.array(
                [
                    (-6 * t + 6 * t * t) / h,
                    1 - 4 * t + 3 * t * t,
                    (6 * t - 6 * t * t) / h,
                    -2 * t + 3 * t * t,
                ]
            )
            geometric[2 * e : 2 * e + 4, 2 * e : 2 * e + 4] -= (
                axial * w * h / 2 * np.outer(rotation, rotation)
            )
    springs = []
    for e, h in enumerate(np.diff(z)):
        if z[e + 1] <= c["free"] + 1e-10:
            continue
        for half in (0, 1):
            for xi in (-1 / math.sqrt(3), 1 / math.sqrt(3)):
                t = half * 0.5 + 0.25 + 0.25 * xi
                springs.append((e, z[e] + t * h, h / 4, shapes(t, h)))
    case = c["cases"][case_index]
    prescribed = {}
    if case["head"] in ("displacement", "clamped"):
        prescribed[0] = case["yHead"]
    if case["head"] in ("fixed", "clamped"):
        prescribed[1] = case.get("thetaHead", 0.0)
    free = np.array([j for j in range(len(k)) if j not in prescribed])
    u = np.zeros(len(k))
    forces = np.zeros(len(k))
    forces[0], forces[1] = case["H"], -case["M"]
    gauss, weights = np.polynomial.legendre.leggauss(3)
    for e, h in enumerate(np.diff(z)):
        for xi, w in zip(gauss, weights):
            t = (xi + 1) / 2
            depth = z[e] + t * h
            q = next(
                (
                    q
                    for q in case.get("distributed", [])
                    if q["top"] <= depth <= q["bottom"]
                ),
                None,
            )
            if q:
                forces[2 * e : 2 * e + 4] += (
                    shapes(t, h)
                    * (
                        q["qTop"]
                        + (q["qBottom"] - q["qTop"])
                        * (depth - q["top"])
                        / (q["bottom"] - q["top"])
                    )
                    * w
                    * h
                    / 2
                )
    movement = case.get("soilMovement", [])

    def soil(depth):
        return (
            float(np.interp(depth, np.array(movement)[:, 0], np.array(movement)[:, 1]))
            if movement and depth >= 0
            else 0.0
        )

    qmag = sum(
        max(abs(q["qTop"]), abs(q["qBottom"])) * (q["bottom"] - q["top"])
        for q in case.get("distributed", [])
    )
    fs = max(1.0, abs(case["H"]), abs(case["M"]) / c["L"], qmag)
    ms = max(1.0, abs(case["M"]), abs(case["H"]) * c["L"], qmag * c["L"])
    scales = np.array([ms if j % 2 else fs for j in free])
    energy_mode = nonlinear and all(
        l["type"] in ("user", "linear")
        for l in c["layers"]
        if l["top"] < c["L"] - c["free"]
    )

    def state(v, ratio, tangent=False):
        base = geometric if nonlinear else k + geometric
        elastic = base @ v
        r = elastic - ratio * forces
        energy = (
            0.5 * float(v @ elastic) - ratio * float(v @ forces) if energy_mode else 0.0
        )
        a = base.copy() if tangent else None
        if nonlinear:
            for e, h in enumerate(np.diff(z)):

                def curvature(t):
                    return np.array(
                        [
                            (-6 + 12 * t) / h**2,
                            (-4 + 6 * t) / h,
                            (6 - 12 * t) / h**2,
                            (-2 + 6 * t) / h,
                        ]
                    )

                local = v[2 * e : 2 * e + 4]
                ka, kb = curvature(0) @ local, curvature(1) @ local
                law = sections[e].get("momentCurve")
                cuts = [0.0, 1.0]
                if law is not None and max(abs(ka), abs(kb)) > law[-1][0] + 1e-12:
                    raise ValueError("Curvature out of range")
                if law is not None and abs(kb - ka) > 1e-15:
                    cuts += sorted(
                        (sign * point[0] - ka) / (kb - ka)
                        for point in law
                        for sign in (-1, 1)
                        if 0 < (sign * point[0] - ka) / (kb - ka) < 1
                    )
                cuts = sorted(set(cuts))
                for lo, hi in zip(cuts[:-1], cuts[1:]):
                    for xi in (-1 / math.sqrt(3), 1 / math.sqrt(3)):
                        t = (lo + hi) / 2 + xi * (hi - lo) / 2
                        b = curvature(t)
                        kap = float(b @ local)
                        weight = h * (hi - lo) / 2
                        response = bending_law(kap, sections[e])
                        if energy_mode:
                            energy += weight * (
                                table_energy(kap, law)
                                if law is not None
                                else 0.5 * sections[e]["EI"] * kap**2
                            )
                        r[2 * e : 2 * e + 4] += weight * response["M"] * b
                        if tangent:
                            a[2 * e : 2 * e + 4, 2 * e : 2 * e + 4] += (
                                weight * response["tangent"] * np.outer(b, b)
                            )
        for e, depth, w, b in springs:
            relative = float(b @ v[2 * e : 2 * e + 4]) - ratio * soil(depth - c["free"])
            law = curve(relative, depth - c["free"], c)
            if energy_mode:
                energy += w * soil_energy(relative, depth - c["free"], c)
            r[2 * e : 2 * e + 4] += law["p"] * w * b
            if tangent:
                a[2 * e : 2 * e + 4, 2 * e : 2 * e + 4] += (
                    law["tangent"] * w * np.outer(b, b)
                )
        normalized = r[free] / scales
        return r, a, max(abs(normalized)), float(normalized @ normalized), energy

    last_change = float("inf")
    iterations = 0
    continuation = dict(
        strategy="bisect_on_failure" if nonlinear else "fixed",
        lineSearch=(
            "potential_energy"
            if energy_mode
            else "residual_merit"
            if nonlinear
            else "residual_norm"
        ),
        nominalSteps=c["steps"],
        attempts=0,
        acceptedSteps=0,
        rejectedSteps=0,
        minStepRatio=1.0,
        completedRatio=0.0,
    )

    def attempt_step(ratio):
        nonlocal u, last_change, iterations
        dy = ratio * prescribed[0] - u[0] if 0 in prescribed else 0.0
        dt = ratio * prescribed[1] - u[1] if 1 in prescribed else 0.0
        u[::2] += dy + dt * z
        u[1::2] += dt
        for i, value in prescribed.items():
            u[i] = ratio * value
        last_change = float("inf")
        checkpoint_merit = float("inf")
        for iteration in range(c["maxIterations"]):
            iterations += 1
            r, a, norm, merit, energy = state(u, ratio, True)
            if norm <= c["tolerance"] and (last_change <= c["tolerance"] or norm == 0):
                break
            if (
                nonlinear
                and not energy_mode
                and norm > c["tolerance"]
                and iteration % 10 == 0
            ):
                if iteration >= 20 and merit > 0.99 * checkpoint_merit:
                    raise ValueError("Line search stagnated")
                checkpoint_merit = merit
            du = np.zeros(len(k))
            active = a[np.ix_(free, free)]
            diagonal = np.sqrt(np.diag(active))
            du[free] = (
                np.linalg.solve(
                    active / np.outer(diagonal, diagonal), -r[free] / diagonal
                )
                / diagonal
            )
            scale = max(1e-6, max(abs(u[::2])))
            move = max(abs(du[j]) * (c["L"] if j % 2 else 1) for j in free) / scale
            if norm <= c["tolerance"] and move <= c["tolerance"]:
                last_change = move
                break
            alpha = 1.0
            while alpha >= (2**-32 if nonlinear else 1 / 65536):
                try:
                    trial = state(u + alpha * du, ratio)
                    test = trial[2]
                except ValueError:
                    alpha /= 2
                    continue
                descent = (
                    (trial[4] <= energy + 1e-4 * alpha * float(r @ du))
                    if energy_mode
                    else (trial[3] < merit if nonlinear else test < norm)
                )
                if descent or test <= c["tolerance"]:
                    u += alpha * du
                    last_change = alpha * move
                    break
                alpha /= 2
            else:
                raise ValueError("Line search failed")
        else:
            raise ValueError("No convergence")

    def advance(start, end, depth=0):
        nonlocal u
        previous = u.copy()
        continuation["attempts"] += 1
        try:
            attempt_step(end)
        except (ValueError, np.linalg.LinAlgError) as error:
            u = previous
            continuation["rejectedSteps"] += 1
            if (
                not nonlinear
                or depth >= 10
                or continuation["attempts"] >= c["steps"] + 256
            ):
                raise ValueError(
                    f"{error}; last converged ratio {continuation['completedRatio']:.8f}"
                ) from error
            middle = (start + end) / 2
            advance(start, middle, depth + 1)
            advance(middle, end, depth + 1)
            return
        continuation["acceptedSteps"] += 1
        continuation["completedRatio"] = end
        continuation["minStepRatio"] = min(continuation["minStepRatio"], end - start)

    for step in range(1, c["steps"] + 1):
        advance((step - 1) / c["steps"], step / c["steps"])
    r, tangent, norm, _, _ = state(u, 1, True)
    if axial or nonlinear:
        active = tangent[np.ix_(free, free)]
        sc = np.sqrt(np.diag(active))
        np.linalg.cholesky(active / np.outer(sc, sc))
    rows = []
    for e, depth, w, b in springs:
        y = float(b @ u[2 * e : 2 * e + 4])
        y_soil = soil(depth - c["free"])
        law = curve(y - y_soil, depth - c["free"], c)
        rows.append(
            dict(
                z=depth,
                y=y,
                ySoil=y_soil,
                yRelative=y - y_soil,
                w=w,
                F=law["p"] * w,
                **law,
            )
        )
    reaction = -r[1] if 1 in prescribed else 0.0
    reaction_h = r[0] if 0 in prescribed else 0.0
    return dict(
        z=z.tolist(),
        y=u[::2].tolist(),
        theta=u[1::2].tolist(),
        EI=ei,
        N=axial,
        y0=float(u[0]),
        theta0=float(u[1]),
        headReaction=float(reaction),
        reactionH=float(reaction_h),
        residual=float(norm),
        rows=rows,
        iterations=iterations,
        continuation=continuation,
    )
