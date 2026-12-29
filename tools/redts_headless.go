// Adapter compiled in the pinned xDraker/RED-TS-Updater-GO package main.
// The original engine owns Annex 4/8 conversion, Annex 1 consolidation,
// coverage, codes, capacity, FS exclusion and injection validation.
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"regexp"
	"strconv"
)

// Special-day service clocks may extend past midnight. The ordinary pipeline
// keeps the original engine unchanged. Only the special build invokes the
// narrowly scoped patch and quarantines ambiguous TS identities.
var specialTimes bool

type specialIssue struct {
	Unit       string   `json:"unit"`
	TS         string   `json:"ts"`
	Codes      []string `json:"codes"`
	Departures int      `json:"departures"`
}

var specialIssues = []specialIssue{}
var extendedClock = regexp.MustCompile(`^([2-4][0-9]):([0-5][0-9])(?::([0-5][0-9]))?$`)

func specialExtendedClock(v string) (int, bool) {
	m := extendedClock.FindStringSubmatch(v)
	if m == nil {
		return 0, false
	}
	h, _ := strconv.Atoi(m[1])
	min, _ := strconv.Atoi(m[2])
	sec, _ := strconv.Atoi(m[3])
	if h < 24 || h >= 48 {
		return 0, false
	}
	return h*3600 + min*60 + sec, true
}
func validateSpecialUserCodes(rows, embedded []Departure, refs []string, log func(string)) ([]Departure, error) {
	err := validateUserCodes(rows, embedded, refs, nil, log)
	if err == nil || !specialTimes {
		return rows, err
	}
	var block *userCodeBlock
	if !errors.As(err, &block) {
		return nil, err
	}
	rejected := map[userCodeKey]bool{}
	for _, issue := range block.issues {
		rejected[issue.userCodeKey] = true
		specialIssues = append(specialIssues, specialIssue{issue.unit, issue.ts, issue.candidates, issue.departures})
		log(fmt.Sprintf("U%s TS %s en cuarentena: %v (%d salidas)", issue.unit, issue.ts, issue.candidates, issue.departures))
	}
	kept := make([]Departure, 0, len(rows))
	for _, d := range rows {
		if !rejected[userKey(d[0], d[1])] {
			kept = append(kept, d)
		}
	}
	if len(kept) == 0 {
		return nil, err
	}
	if err := validateUserCodes(kept, embedded, refs, nil, log); err != nil {
		return nil, err
	}
	return kept, nil
}

func main() {
	source := flag.String("source", "", "ZIP oficial local")
	output := flag.String("output", "", "ZIP de salida")
	inventory := flag.String("units", "", "Nómina independiente de unidades")
	product := flag.String("products", "both", "both, annex1, annex8")
	special := flag.Bool("special", false, "PO fechado: habilita horas extendidas y cuarentena de códigos ambiguos")
	issues := flag.String("issues", "", "Informe de servicios no verificables")
	flag.Parse()
	specialTimes = *special
	if specialTimes && *issues == "" {
		fmt.Fprintln(os.Stderr, "PO especial requiere informe de cuarentena")
		os.Exit(1)
	}
	units, err := parsePOInventory(*inventory)
	if err == nil && (*source == "" || *output == "" || len(units) == 0) {
		err = fmt.Errorf("se requiere source, output y units")
	}
	if err == nil {
		products := map[string][2]bool{"both": {true, true}, "annex1": {true, false}, "annex8": {false, true}}
		selected, ok := products[*product]
		if !ok {
			err = fmt.Errorf("producto no reconocido: %s", *product)
		} else {
			err = integratedPO(*source, "", *output, 0, false, true, selected, func(s string) { fmt.Println(s) }, units)
		}
	}
	if err == nil && specialTimes {
		var b []byte
		b, err = json.Marshal(specialIssues)
		if err == nil {
			err = os.WriteFile(*issues, b, 0644)
		}
	}
	if err != nil {
		var block *userCodeBlock
		if errors.As(err, &block) {
			for _, issue := range block.issues {
				fmt.Fprintf(os.Stderr, "U%s TS %s: %v (%d salidas)\n", issue.unit, issue.ts, issue.candidates, issue.departures)
			}
		}
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
