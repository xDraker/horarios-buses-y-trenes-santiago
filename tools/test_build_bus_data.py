import csv
import gzip
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import build_bus_data


def write_csv(archive, name, headers, rows):
    import io
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(headers)
    writer.writerows(rows)
    archive.writestr(name, buffer.getvalue())


class BusScheduleRegressionTests(unittest.TestCase):
    def test_fixed_trips_and_exception_only_services_are_indexed(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            gtfs = root / "fixture.zip"
            output = root / "bus-data.json.gz"
            with zipfile.ZipFile(gtfs, "w") as archive:
                write_csv(archive, "routes.txt",
                          ["route_id", "agency_id", "route_short_name", "route_long_name", "route_color", "route_text_color"],
                          [["R1", "RM", "506", "Maipu - Penalolen", "000000", "FFFFFF"]])
                write_csv(archive, "trips.txt",
                          ["route_id", "service_id", "trip_id", "trip_headsign", "direction_id"],
                          [["R1", "SPECIAL", "T1", "Penalolen", "0"]])
                write_csv(archive, "stop_times.txt",
                          ["trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"],
                          [["T1", "06:00:00", "06:00:00", "S1", "1"],
                           ["T1", "06:12:00", "06:12:00", "S2", "2"]])
                write_csv(archive, "stops.txt",
                          ["stop_id", "stop_name", "stop_code", "stop_lat", "stop_lon"],
                          [["S1", "Terminal", "PA1", "-33.4", "-70.6"],
                           ["S2", "Centro", "PA2", "-33.5", "-70.7"]])
                write_csv(archive, "frequencies.txt",
                          ["trip_id", "start_time", "end_time", "headway_secs", "exact_times"], [])
                write_csv(archive, "calendar.txt",
                          ["service_id", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "start_date", "end_date"], [])
                write_csv(archive, "calendar_dates.txt",
                          ["service_id", "date", "exception_type"],
                          [["SPECIAL", "20261202", "1"]])
                write_csv(archive, "feed_info.txt",
                          ["feed_version", "feed_start_date", "feed_end_date"],
                          [["TEST", "20261201", "20261231"]])

            with patch.object(build_bus_data, "load_redts_rules", return_value=({}, {})):
                build_bus_data.main(str(gtfs), str(output))

            with gzip.open(output, "rt", encoding="utf-8") as source:
                data = json.load(source)

            self.assertIn("SPECIAL", data["v"])
            self.assertIn("SPECIAL", data["e"]["20261202"])
            stops = {row[0]: row for row in data["s"]}
            self.assertEqual(stops["S1"][5][0][3], 21600)
            self.assertEqual(stops["S1"][5][0][4], 21600)
            self.assertEqual(stops["S2"][5][0][3], 22320)
            self.assertEqual(stops["S2"][5][0][4], 22320)


if __name__ == "__main__":
    unittest.main()
