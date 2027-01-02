"""Adapt the pinned engine only for the special-day workflow.

Exact replacements intentionally fail if the pinned engine changes. Ordinary
PO retains its original strict clock and code validation on its own build.
"""
import sys
from pathlib import Path

root=Path(sys.argv[1])
def replace(name, old, new):
    p=root/name;s=p.read_text()
    if s.count(old)!=1:raise ValueError('Motor incompatible: '+name+' '+old[:60])
    p.write_text(s.replace(old,new))

replace('engine.go','v = strings.TrimSpace(v)\n\tif n, e := strconv.ParseFloat(v, 64);',
'''v = strings.TrimSpace(v)
    if specialTimes {
        if n, e := strconv.ParseFloat(v, 64); e == nil && n >= 1 && n < 2 {
            return int(math.Round(n*86400)), nil
        }
        if sec, ok := specialExtendedClock(v); ok { return sec, nil }
    }
    if n, e := strconv.ParseFloat(v, 64);''')
replace('anexo8.go','if d[5]<"05:30:00"{i+=2}', 'if d[5]<"05:30:00" || (specialTimes && d[5]>="24:00:00"){i+=2}')
replace('anexo8.go','fmtTime:="hh:mm:ss";ts,e:=','fmtTime:="hh:mm:ss";if specialTimes{fmtTime="[h]:mm:ss"};ts,e:=')
replace('anexo8.go','t,e:=time.Parse("15:04:05",d[5]);if e!=nil{return e};values[5]=excelize.Cell{StyleID:ts,Value:float64(t.Hour()*3600+t.Minute()*60+t.Second())/86400}', 't,e:=parseClock(d[5]);if e!=nil{return e};values[5]=excelize.Cell{StyleID:ts,Value:float64(t)/86400}')
replace('itinerary_stream.go','clock, err := time.Parse("15:04:05", d[5])','clock, err := parseClock(d[5])')
replace('itinerary_stream.go','float64(clock.Hour()*3600+clock.Minute()*60+clock.Second())','float64(clock)')
replace('itinerary_stream.go','\t"time"\n','')
# No time usage remains in anexo8.go if the pinned version contains these two calls only.
p=root/'anexo8.go';s=p.read_text()
if 'time.' not in s:p.write_text(s.replace(' "time"\n',''))
replace('po_extra.go','fmt:="hh:mm:ss";st.CustomNumFmt=&fmt','fmt:="hh:mm:ss";if specialTimes{fmt="[h]:mm:ss"};st.CustomNumFmt=&fmt')
replace('po_extra.go','t,err:=time.Parse("15:04:05",v);if err!=nil{return fmt.Errorf("hora inválida %q",r[j])};cell,_:=excelize.CoordinatesToCellName(j+1,i+3);if e=f.SetCellValue(s,cell,float64(t.Hour()*3600+t.Minute()*60+t.Second())/86400);','t,err:=parseClock(v);if err!=nil{return fmt.Errorf("hora inválida %q",r[j])};cell,_:=excelize.CoordinatesToCellName(j+1,i+3);if e=f.SetCellValue(s,cell,float64(t)/86400);')
replace('po_dtpm.go','if e:=validateUserCodes(all,embedded,[]string{reference},nil,log);e!=nil{return e}', 'all,e=validateSpecialUserCodes(all,embedded,[]string{reference},log);if e!=nil{return e}')
