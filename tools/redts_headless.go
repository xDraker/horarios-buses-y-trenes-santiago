// Adapter compiled in the pinned xDraker/RED-TS-Updater-GO package main.
// The original engine owns Annex 4/8 conversion, Annex 1 consolidation,
// coverage, codes, capacity, FS exclusion and injection validation.
package main

import (
	"flag"
	"fmt"
	"os"
)

func main() {
	source := flag.String("source", "", "ZIP oficial local")
	output := flag.String("output", "", "ZIP de salida")
	inventory := flag.String("units", "", "Nómina independiente de unidades")
	flag.Parse()
	units, err := parsePOInventory(*inventory)
	if err == nil && (*source == "" || *output == "" || len(units) == 0) {
		err = fmt.Errorf("se requiere source, output y units")
	}
	if err == nil {
		err = integratedPO(*source, "", *output, 0, false, true, [2]bool{true, true}, func(s string) { fmt.Println(s) }, units)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
