import unittest
from reconstruct_efe import reconstruct

class ReconstructionTests(unittest.TestCase):
    def test_dedup_and_dwell(self):
        a,b,c="Estación Central","San Bernardo","BuinZoo"
        rows=[(a,b,"06:10","06:23"),(a,c,"06:10","06:34"),(b,c,"06:24","06:34")]
        services=[{"company":company,"origin":a,"destination":b,"journeys":[{"departure":t,"arrival":u}]} for company in ("1","9") for a,b,t,u in rows]
        data={"date":"2026-12-04","fetchedAt":"test","journeyCount":6,"services":services}
        result=reconstruct(data)
        self.assertEqual(result["tripCount"],1)
        self.assertEqual(result["duplicatePairRecords"],3)
        self.assertEqual(result["trips"][0]["stops"][1],{"station":b,"arrival":"06:23","departure":"06:24"})
        data["services"]=[s for s in services if s["origin"]!=b]
        with self.assertRaises(ValueError):
            reconstruct(data)
