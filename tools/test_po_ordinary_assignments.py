import unittest
import update_po as po


def route(sheet, unit, ts, start, end, code='B03', hour='05:00'):
    return {"id":sheet,"unit":unit,"ts":ts,"route":code,
            "validity":f"{start} al {end}",
            "groups":{day+"|"+period:[[hour,hour]] for day in ("Laboral","Sábado","Domingo y Festivos") for period in ("Diurno","Nocturno")}}


def fillers():
    return [route(f"U2_{i}","2",str(i),"11-14-26","11-12-27",str(i)) for i in range(100)]


def active(data, date):
    return [(r["unit"],r["ts"]) for r in po.select_ordinary_routes(data,date) if r["route"].upper()=="B03"]


class OrdinaryAssignmentTests(unittest.TestCase):
    def setUp(self):
        self.old=route("U8_B03","8","803","11-14-26","11-12-27")
        self.temporary=route("u15_b03","15","1503","12-26-26","01-08-27")
        self.new=route("U15_B03","15","1503","01-09-27","01-31-27")
        self.baseline={"routes":[self.old,*fillers()]}
        self.base=po.retain_history(self.baseline,self.baseline,False)

    def test_partial_dated_reassignment_is_not_permanent(self):
        result=po.retain_history(self.base,{"routes":[self.temporary]},True)
        self.assertNotIn("ordinary_assignments",result)
        self.assertEqual(active(result,"2026-12-25"),[("8","803")])
        self.assertEqual(active(result,"2026-12-26"),[("15","1503")])
        self.assertEqual(active(result,"2027-01-08"),[("15","1503")])
        self.assertEqual(active(result,"2027-01-09"),[("8","803")])
        self.assertEqual(len([r for r in result["history"] if r["route"]=="B03"]),2)

    def test_official_ordinary_confirms_and_later_can_restore(self):
        temporary=po.retain_history(self.base,{"routes":[self.temporary]},True)
        result=po.retain_history(temporary,{"routes":[self.new,*fillers()]},False,official_full=True,observed_on="2027-01-09")
        self.assertEqual(result["ordinary_assignments"]["U8_B03"][0]["from"],"2027-01-09")
        self.assertEqual(active(result,"2027-01-08"),[("15","1503")])
        self.assertEqual(active(result,"2027-01-09"),[("15","1503")])
        # A confirmed transfer does not extend an expired timetable or
        # automatically revive the former operator after expiry.
        self.assertEqual(active(result,"2027-02-01"),[])
        restored=po.retain_history(result,self.baseline,False,official_full=True,observed_on="2027-02-05")
        self.assertEqual(active(restored,"2027-02-04"),[])
        self.assertEqual(active(restored,"2027-02-05"),[("8","803")])
        self.assertEqual(restored["ordinary_assignments"]["U8_B03"][-1]["from"],"2027-02-05")
        self.assertEqual(po.retain_history(restored,self.baseline,False,official_full=True,observed_on="2027-02-06"),restored)

    def test_future_assignment_not_anticipated_and_can_be_retracted(self):
        future=po.retain_history(self.base,{"routes":[self.new,*fillers()]},False,official_full=True,observed_on="2027-01-01")
        self.assertEqual(active(future,"2027-01-08"),[("8","803")])
        self.assertEqual(active(future,"2027-01-09"),[("15","1503")])
        restored=po.retain_history(future,self.baseline,False,official_full=True,observed_on="2027-01-02")
        self.assertEqual(active(restored,"2027-01-09"),[("8","803")])

    def test_both_members_do_not_confirm_permanent_assignment(self):
        both=po.retain_history(self.base,{"routes":[self.old,self.new,*fillers()]},False,official_full=True,observed_on="2027-01-09")
        self.assertNotIn("ordinary_assignments",both)

    def test_case_normalized_keeps_distinct_injected_ts(self):
        self.assertEqual(po.physical_identity({"unit":" u8 ","ts":" 803y "}),"8|803Y")
        uppercase={**self.temporary,"id":"U15_B03"}
        data=po.retain_history(self.base,{"routes":[self.temporary]},True)
        data=po.retain_history(data,{"routes":[uppercase]},True)
        self.assertEqual(len([r for r in data["history"] if r["ts"]=="1503"]),1)
        variant={**self.old,"id":"U8_TS_803y","ts":"803y"}
        data=po.retain_history(data,{"routes":[variant]},True)
        self.assertEqual({ts for _,ts in active(data,"2026-12-27")},{"1503","803y"})

    def test_dynamic_verified_special_pair_becomes_ordinary_only_when_present(self):
        old=route("U9_F05","9","925","11-14-26","11-12-27","F05")
        new=route("U2_F05","2","295","01-09-27","01-31-27","F05")
        pair={"from":{"unit":"9","ts":"925","route":"F05"},"to":{"unit":"2","ts":"295","route":"F05"}}
        initial={"routes":[old,*fillers()]}
        base=po.retain_history(initial,initial,False)
        absent=po.retain_history(base,initial,False,official_full=True,observed_on="2027-01-01",special_pairs=[pair])
        self.assertNotIn("ordinary_lineages",absent)
        self.assertNotIn("ordinary_assignments",absent)
        confirmed=po.retain_history(base,{"routes":[new,*fillers()]},False,official_full=True,observed_on="2027-01-09",special_pairs=[pair])
        self.assertEqual(confirmed["ordinary_lineages"],{"9|925":"U9_F05","2|295":"U9_F05"})
        self.assertEqual(confirmed["ordinary_assignments"]["U9_F05"][0]["identity"],"2|295")
        self.assertEqual([r["ts"] for r in po.select_ordinary_routes(confirmed,"2027-01-08") if r["route"]=="F05"],["925"])
        self.assertEqual([r["ts"] for r in po.select_ordinary_routes(confirmed,"2027-01-09") if r["route"]=="F05"],["295"])
        self.assertEqual([r["ts"] for r in po.select_ordinary_routes(confirmed,"2027-02-01") if r["route"]=="F05"],[])
        returned=po.retain_history(confirmed,initial,False,official_full=True,observed_on="2027-02-06")
        self.assertEqual([r["ts"] for r in po.select_ordinary_routes(returned,"2027-02-06") if r["route"]=="F05"],["925"])
        self.assertEqual(returned["ordinary_assignments"]["U9_F05"][-1]["identity"],"9|925")

    def test_partial_cannot_confirm_assignment(self):
        with self.assertRaises(ValueError):
            po.retain_history(self.base,{"routes":[self.temporary]},True,official_full=True,observed_on="2026-12-26")


if __name__=="__main__":unittest.main()
