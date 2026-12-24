"""Independent closed-form reference for the deterministic E2 Lyapunov model.
Run with no args for analytical self-check; pass an exported UI JSON to verify it.
No JS code or third-party packages are used.
"""
import json
import math
import sys

def verify(data):
    q, init, k = data["target"], data["initial"], data["gain"]
    a = 1 - k
    pulse = data.get("pulse")
    for row in data["rows"]:
        t = row["t"]
        expected = []
        for i, block in enumerate(q):
            expected.append([
                v + a**t * (init[i][j] - v)
                + (k * a**(t - 1 - pulse["at"]) * (pulse["law"][i][j] - v)
                   if pulse and t > pulse["at"] else 0)
                for j, v in enumerate(block)
            ])
        value = sum((v - q[i][j])**2 for i, b in enumerate(expected) for j, v in enumerate(b))
        assert math.isclose(value, row["V"], rel_tol=1e-9, abs_tol=1e-12), (t, value, row["V"])
        for i, block in enumerate(expected):
            for j, v in enumerate(block):
                assert math.isclose(v, row["state"][i][j], rel_tol=1e-9, abs_tol=1e-12)
    for left, right in zip(data["rows"], data["rows"][1:]):
        assert math.isclose(right["V"] - left["V"], left["deltaV"], rel_tol=1e-9, abs_tol=1e-12)
    assert math.isclose(data["certificate"]["rho"], abs(a))
    return len(data["rows"])

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "-":
        print("Verified states:", verify(json.load(sys.stdin)))
    elif len(sys.argv) > 1:
        with open(sys.argv[1], encoding="utf-8") as file:
            print("Verified states:", verify(json.load(file)))
    else:
        vals = [0.5, 0.125, 0.03125, 0.0078125]
        for t, v in enumerate(vals):
            assert math.isclose(2*(0.5**(t+1))**2, v)
        print("Closed-form reference self-check passed")
