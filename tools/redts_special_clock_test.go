// Copied alongside redts_headless.go into the pinned engine after the
// special-time patch. No live provider and no ordinary publication.
package main

import (
	"github.com/xuri/excelize/v2"
	"testing"
)

func TestHorariosSpecialClock(t *testing.T) {
	specialTimes = true
	defer func() { specialTimes = false }()
	const midnight = "25:12:34"
	seconds, err := parseClock(midnight)
	if err != nil || seconds != 90754 {
		t.Fatalf("hora extendida: %d, %v", seconds, err)
	}
	row := Departure{"11", "1001", "T99", "Ida", "Laboral", midnight, "", "", "B"}
	f := excelize.NewFile()
	defer f.Close()
	if err = writeDepartureSheets(f, []Departure{row}, AnnexMeta{Unit: "11", Year: "2026-2027", From: "12-31-26", To: "01-01-27"}, true, false, "U11_", func(string) {}); err != nil {
		t.Fatal(err)
	}
	sheet, cell := "U11_T99", "F10" // Laboral, Nocturno, Ida
	raw, err := f.GetCellValue(sheet, cell, excelize.Options{RawCellValue: true})
	if err != nil {
		t.Fatal(err)
	}
	if recovered, e := parseClock(raw); e != nil || recovered != seconds {
		t.Fatalf("valor Excel %q: %d, %v", raw, recovered, e)
	}
	formatted, err := f.GetCellValue(sheet, cell)
	if err != nil || formatted != midnight {
		t.Fatalf("formato %q, %v", formatted, err)
	}
}
