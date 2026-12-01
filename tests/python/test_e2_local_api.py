"""Final E2.33 acceptance for local Python API and portable checkpoints."""
import json
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/"gui"/"scripts"))
from e2_local_api import LocalStudy

C=dict(groups=[2,2],u=[[.1,.2],[.9,.8]],rho=[.2,.3],m=500,reps=1,seed=197,
       batchTarget="exact",factor="prior",from_=0.1,to=.4,factor2="drop",from2=0,to2=.4,levels=2,levels2=2)
C["from"]=C.pop("from_")
class LocalApi(unittest.TestCase):
    def test_roundtrip(self):
        with tempfile.TemporaryDirectory() as temp:
            d=Path(temp);conf=d/"config.json";conf.write_text(json.dumps(C))
            study=LocalStudy(d/"source");monitor=importlib.util.find_spec("psutil") is not None
            r=study.run(conf,workers=2,max_units=2,monitor=monitor)
            self.assertEqual(r["completed"],2)
            if monitor:self.assertGreater(r["sampledTreePeakRssBytes"],0)
            z=d/"backup.zip";study.pack(z);target=d/"restored"
            self.assertEqual(LocalStudy.restore(z,target)["completed"],2)
            v=LocalStudy(target);self.assertEqual(list(study.records()),list(v.records()))
            a=v.run(conf,workers=1);self.assertEqual(a["executed"],2);self.assertTrue(a["complete"])
            self.assertTrue(v.archive(d/"browser.json")["complete"])
            with self.assertRaises(FileExistsError):LocalStudy.restore(z,target)
    def test_archive_path_and_budget(self):
        with tempfile.TemporaryDirectory() as temp:
            d=Path(temp);z=d/"bad.zip"
            with zipfile.ZipFile(z,"w") as a:
                a.writestr("manifest.json","{}");a.writestr("../escaped.txt","bad")
            with self.assertRaises(ValueError):LocalStudy.restore(z,d/"bad")
            self.assertFalse((d/"escaped.txt").exists())
            with self.assertRaises(ValueError):LocalStudy.restore(z,d/"bad",max_bytes=1)
    def test_restore_hash(self):
        with tempfile.TemporaryDirectory() as temp:
            d=Path(temp);conf=d/"config.json";conf.write_text(json.dumps(C));s=LocalStudy(d/"source")
            s.run(conf,workers=1,max_units=1);z=d/"bad.zip";record=s.directory/"records"/"000001.json"
            q=json.loads(record.read_text());q["record"]["summary"][0]["loss"]+=1
            with zipfile.ZipFile(z,"w") as a:
                a.write(s.directory/"manifest.json","manifest.json");a.writestr("records/000001.json",json.dumps(q))
            with self.assertRaises(RuntimeError):LocalStudy.restore(z,d/"bad")
            self.assertFalse((d/"bad").exists())
if __name__=="__main__":unittest.main()
