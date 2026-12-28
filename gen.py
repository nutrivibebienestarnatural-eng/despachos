import json,re,unicodedata,collections
rows=json.load(open('rows.json',encoding='utf-8'))
def strip(s): return ''.join(c for c in unicodedata.normalize('NFD',s) if unicodedata.category(c)!='Mn')
items=[]
for name,n in rows:
    if n[5]<=0: continue
    full=strip(name)
    form='COMPRIMIDOS' if re.search(r'comprimidos|comp\)',full,re.I) else ''
    b=re.split(r'\s-\s|\(|,',full)[0]
    b=re.sub(r'\s*Labs Nutrition','',b,flags=re.I).strip()
    b=re.sub(r'\s+EX\s.*$','',b)
    items.append([b,form])
def nodose(b): return re.sub(r'\s+\d+(?:[.,]\d+)?\s*(?:mg|mcg)\b','',b,flags=re.I).strip()
cnt=collections.Counter((nodose(b).upper(),f) for b,f in items)
labels=[]
for b,f in items:
    k=(nodose(b).upper(),f)
    t=nodose(b) if cnt[k]==1 else b
    labels.append((t.upper(),f))
def wrap(t,w=13):
    out=[];cur=''
    for wd in t.split():
        if cur and len(cur)+1+len(wd)>w: out.append(cur);cur=wd
        else: cur=(cur+' '+wd).strip()
    out.append(cur);return out
cells=[]
for t,f in labels:
    ls=wrap(t)
    if f: ls.append(f)
    m=max(len(x) for x in ls)
    size=min(7.0,43/(0.74*m))
    size=min(size,34/(len(ls)*1.2))
    cells.append('<div class="label" style="font-size:%.2fmm">%s</div>'%(size,'<br>'.join(ls)))
sheets=[cells[i:i+6] for i in range(0,len(cells),6)]
html='''<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Etiquetas stock 10x15</title><style>
@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#ddd}
.sheet{width:100mm;height:150mm;background:#fff;margin:10px auto;display:grid;grid-template-columns:repeat(2,50mm);grid-template-rows:repeat(3,40mm);align-content:start;page-break-after:always;break-after:page}
.label{width:50mm;height:40mm;padding:2mm;display:flex;align-items:center;justify-content:center;text-align:center;border:1.2mm solid #000;font-family:Arial,Helvetica,sans-serif;font-weight:800;line-height:1.15;color:#000}
@media print{html,body{background:#fff}.sheet{margin:0}.sheet:last-child{page-break-after:auto;break-after:auto}}
</style></head><body>
'''+''.join('<div class="sheet">'+''.join(s)+'</div>' for s in sheets)+'</body></html>'
open('etiquetas-stock-10x15.html','w',encoding='utf-8').write(html)
print(len(labels),len(sheets))
print('\n'.join(f'{t} {f}'.strip() for t,f in labels))
