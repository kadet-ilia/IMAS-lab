import copy
import unittest
from queue_field_validation import compare
def fixture():
    blocks=[]
    for i in range(4):
        blocks.append({"id":f"B{i}","start":i,"end":i+1,"cohortComplete":True,"events":[{"id":f"E{i}","arrival":i+.1,"finish":i+.2,"deadline":i+.3,"outcome":"served","operator":"A","serviceStart":i+.1,"processingHours":.09,"truth":1,"action":1,"queries":[]}],"operators":[{"id":"A","activeHours":1,"downHours":.1}]})
    return {"schema":"imas-queue-field-1","source":"synthetic","splitTime":2,"blocks":blocks}
class FieldTests(unittest.TestCase):
    def test_temporal_holdout(self):
        d=fixture();r=compare(d);self.assertEqual(r["trainIds"],["B0","B1"]);self.assertEqual(r["holdoutIds"],["B2","B3"]);self.assertAlmostEqual(r["calibration"]["operators"]["A"]["rateEstimate"],1/.09);self.assertEqual(r["status"],"synthetic_contract_test_only");self.assertFalse(r["operationalApproval"])
    def test_missing_truth(self):
        d=fixture();d["blocks"][2]["events"][0]["truth"]=None;r=compare(d);self.assertIsNone(r["holdout"]["B2"]["timelyCorrect"]);self.assertEqual(r["holdout"]["B2"]["slaSuccess"],1)
    def test_invalid_cohort_and_duplicate(self):
        for mutate in (lambda d:d["blocks"][0].update(cohortComplete=False),lambda d:d["blocks"][1]["events"][0].update(id="E0"),lambda d:d["blocks"][1].update(end=2.1)):
            d=fixture();mutate(d)
            with self.assertRaises(ValueError):compare(d)
    def test_prediction_leakage_and_undefined(self):
        d=fixture();p={"schema":"imas-queue-field-predictions-1","splitTime":2,"trainIds":["B0","B1"],"modelDigest":"a"*64,"costVersion":None,"blocks":{"B2":{"slaSuccess":.95},"B3":{"slaSuccess":None}},"tolerances":{"slaSuccess":.1}}
        r=compare(d,p);self.assertEqual([x["status"] for x in r["comparison"]],["within_tolerance","undefined"]);self.assertFalse(r["operationalApproval"])
        p["trainIds"]=["B0","B2"]
        with self.assertRaises(ValueError):compare(d,p)
if __name__=="__main__":unittest.main()
