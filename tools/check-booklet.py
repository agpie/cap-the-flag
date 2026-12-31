"""Lists every sentence in the game that is missing from docs/, which the booklet is made from. Class names and file names show up too: ignore them."""
import re,glob
norm=lambda s: re.sub(r'\s+',' ',re.sub(r'[*]','',s.replace("'",'’').replace('“','"').replace('”','"').replace("\\’","’"))).strip().lower()
doc=norm(' '.join(open(f).read().replace('|',' ') for f in glob.glob('docs/*.md')))
def lits(t):
    i=0;n=len(t);out=[]
    def tmpl(i):
        cur='';parts=[]
        while t[i]!='`':
            if t[i]=='\\': cur+=t[i+1]; i+=2; continue
            if t.startswith('${',i):
                parts.append(cur);cur='';d=1;i+=2;st=i
                while d:
                    if t[i]=='`': i=tmpl2(i+1)+1; continue
                    if t[i] in '\'"':
                        q=t[i];s=i+1;i+=1
                        while t[i]!=q: i+=2 if t[i]=='\\' else 1
                        out.append((s,t[s:i]))
                    if t[i]=='{':d+=1
                    if t[i]=='}':d-=1
                    i+=1
                continue
            cur+=t[i];i+=1
        parts.append(cur)
        return i,parts
    def tmpl2(i):
        s=i;e,p=tmpl(i);out.extend((s,x) for x in p);return e
    while i<n:
        if t.startswith('//',i): i=t.find('\n',i) if '\n' in t[i:] else n; continue
        if t.startswith('/*',i): i=t.index('*/',i)+2; continue
        c=t[i]
        if c=='/' and re.search(r'[(,=:!&|?]\s*$',t[max(0,i-3):i]):
            m=re.match(r'/(?:\\.|\[(?:\\.|[^\]])*\]|[^/\\\n])+/',t[i:])
            if m: i+=m.end(); continue
        if c in '\'"':
            s=i+1;i+=1
            while i<n and t[i]!=c and t[i]!='\n': i+=2 if t[i]=='\\' else 1
            out.append((s,t[s:i]))
        elif c=='`': i=tmpl2(i+1)
        i+=1
    return out
for f in sorted(glob.glob('src/**/*.ts',recursive=True)):
    if any(x in f for x in ['places.ts','settings.ts','map-style','basemap','stops.ts','icons.ts','spawn','relays','sun.ts']): continue
    t=open(f).read()
    for s,x in lits(t):
        w=norm(x).strip(' .,:?!()')
        if len(re.findall(r"[a-z’]+",w))<2 or re.search(r'[<>{}=#;]|\d+px|svg|wss|https|\.\./',w): continue
        if w not in doc: print(f"{f}:{t.count(chr(10),0,s)+1}: {x[:110]}")
