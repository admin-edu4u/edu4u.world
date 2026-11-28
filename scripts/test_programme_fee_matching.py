import unittest

from programme_fee_matching import AMOUNTS, price, reconcile_fees


def programme(name="Bachelor of Science (Honours) in Nursing", campus=None, annual=None, source=None):
    row = {key: None for key in AMOUNTS.values()}
    return {
        **row, "Course ID": "T00001", "Uni": "Sample University", "Name": name, "Campus / location": campus,
        "Duration": "Not confirmed", "Duration (years)": None, "Fee year": None, "Fee basis": "",
        "Total fees (RM)": None, "Annual tuition (RM)": annual, "Other fees and conditions": None,
        "_links": {"Selected fee source": source},
    }


def schedule(number, name="BSc (Hons) in Nursing", campus=None, amount=45000, annual=None, mode=None, source=None):
    row = {key: None for key in AMOUNTS.values()}
    return {
        **row, "Uni": "Sample University", "Programme as listed": name, "Campus": campus, "Mode": mode,
        "Fee year": 2026, "Published programme total (RM)": amount, "Annual tuition (RM)": annual,
        "Fee basis": "Published fee", "Other charges / conditions": None, "Duration": None,
        "Source document": "Programme fees", "_links": {"Source": source}, "_row": number,
    }


class FeeMatchingTest(unittest.TestCase):
    def resolve(self, course, *schedules):
        return reconcile_fees([course], schedules, [])[0][course["Course ID"]]

    def test_match_published_title_with_award_abbreviation(self):
        result = self.resolve(programme(), schedule(10))
        self.assertEqual(price(result["primary"]), (45000, "total"))

    def test_wrong_campus_is_never_a_price(self):
        result = self.resolve(programme(campus="Subang Jaya"), schedule(10, campus="Penang"))
        self.assertEqual(price(result["primary"]), (None, None))
        self.assertEqual(result["options"], [])

    def test_unknown_campus_retains_named_options(self):
        result = self.resolve(programme(), schedule(10, campus="Subang"), schedule(11, campus="Penang", amount=54000))
        self.assertEqual(price(result["primary"]), (None, None))
        self.assertEqual({option["campus"] for option in result["options"]}, {"Subang", "Penang"})

    def test_unspecified_fee_mode_does_not_price_an_online_option(self):
        title = "BSc (Hons) in Nursing (Online Learning)"
        result = self.resolve(programme(name=title), schedule(10))
        self.assertEqual(price(result["primary"]), (None, None))

    def test_annual_tuition_stays_annual_without_duration(self):
        result = self.resolve(programme(), schedule(10, amount=None, annual=25000))
        self.assertEqual(price(result["primary"]), (25000, "annual"))

    def test_workbook_selection_wins_over_unrelated_year(self):
        row = programme(source="selected-source")
        row.update({"Total fees (RM)": 45000, "Fee year": 2026})
        recent = schedule(11, amount=54000, source="another-source")
        recent["Fee year"] = 2027
        result = self.resolve(row, schedule(10, source="selected-source"), recent)
        self.assertEqual(price(result["primary"]), (45000, "total"))
        self.assertEqual(result["primary"]["year"], 2026)


if __name__ == "__main__":
    unittest.main()
