"""Create two bundled examples using the US EIA Monthly Energy Review table 7.2a."""
from pathlib import Path
from decimal import Decimal
import csv,io,sys
from urllib.request import urlopen
url='https://www.eia.gov/totalenergy/data/browser/csv.php?tbl=T07.02A'
raw=Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urlopen(url,timeout=40).read()
values={(r['MSN'],r['YYYYMM']):r['Value'] for r in csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))) if r['Unit']=='Million Kilowatthours'}
Path('data').mkdir(exist_ok=True)
for filename,a,b,c,d in [('grid','CLETPUS','NGETPUS','Coal','Natural gas'),('renewables','WYETPUS','HVETPUS','Wind','Hydropower')]:
 with open('data/'+filename+'.csv','w',newline='',encoding='utf-8') as f:
  w=csv.writer(f)
  w.writerow(['Year',c,d])
  for y in range(2000,2026):
   w.writerow([y,*[round(Decimal(values[k,str(y)+'13'])/1000,2) for k in (a,b)]])
