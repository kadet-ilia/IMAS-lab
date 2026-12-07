"""Synthetic fixtures only: schema, fixed rules, cohort separation and hashes."""
import hashlib
import pathlib
import tempfile
import unittest
from importlib.util import spec_from_file_location, module_from_spec

ROOT = pathlib.Path(__file__).resolve().parents[2]

MODULE_PATH = (
    ROOT
    / "research"
    / "automatic-decisions"
    / "reference"
    / "prepare_iot23.py"
)

_spec = spec_from_file_location("e2_prepare_iot23", MODULE_PATH)

if _spec is None or _spec.loader is None:
    raise ImportError(f"Cannot load module: {MODULE_PATH}")

m = module_from_spec(_spec)
_spec.loader.exec_module(m)

def fixture(cap,i):
    header="#separator \\x09\n#fields\tts\tuid\tconn_state\tduration\torig_pkts\tresp_pkts\tlabel\tdetailed-label\n"
    rows=[]
    for j in range(12):
        # two classes, unsorted timestamps; rule inputs identical for both labels
        rows.append(f"{100*(i+1)+12-j}\tu{j}\tS0\t-\t2\t0\t"+("Malicious   C&C" if j%2 else "Benign   -"))
    return (header+"\n".join(rows)+"\n").encode()
class Adapter(unittest.TestCase):
    def test_prepare(self):
        with tempfile.TemporaryDirectory() as tmp:
            d=pathlib.Path(tmp)
            for i,cap in enumerate(m.CAPTURES):(d/(cap+".log")).write_bytes(fixture(cap,i))
            h,rows,p=m.prepare(d)
            self.assertEqual(len(rows),48);self.assertEqual(p["trainN"],12);self.assertEqual(p["testN"],36)
            self.assertEqual(h["provenance"]["kind"],"semi_synthetic")
            self.assertEqual(rows[0]["agents"],[[1,0,1],[0,1,1]])
            self.assertTrue(all(r["agents"]==rows[0]["agents"] for r in rows))
            self.assertTrue(all(r["labelTime"]==12 for r in rows[:12]))
            self.assertTrue(all(r["labelTime"]==49 for r in rows[12:]))
            self.assertEqual(len({r["id"] for r in rows}),48)
            self.assertEqual(p["sources"][0]["sha256"],hashlib.sha256(fixture("8-1",0)).hexdigest())
    def test_fail_closed(self):
        raw=fixture("8-1",0)
        for malformed in [raw.replace(b"Malicious",b"Unknown"),raw.replace(b"u1\t",b"u0\t"),raw.replace(b"2\t0\t",b"invalid\t0\t"),raw.replace(b"\tS0\t",b"\t")]:
            with self.assertRaises(ValueError):m.parse(malformed,"8-1")
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(FileNotFoundError):m.prepare(pathlib.Path(tmp))
if __name__=="__main__":unittest.main()
