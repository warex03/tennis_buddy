"""Shared setup for the browser tests. Needs: pip install playwright, and Chrome or `playwright install chromium`.
mock-backend.js stands in for the server: one store shared by every page, with ?d=<device>, ?guest=1 (not the owner),
and localStorage switches DOWN=1 (no connection) and LAG=<ms> (slow network)."""
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); PORT = 8127; U = f'http://localhost:{PORT}/index.html'
os.makedirs(os.path.join(HERE, 'out'), exist_ok=True); os.chdir(os.path.join(HERE, 'out'))  # screenshots go here
F={"sets":1,"games":5,"tb":"last","tbTo":7,"win2":True,"deuce":2,"final":"full","mtbTo":10}
PL=[dict(id=i,first=f,last=l,nick=n) for i,f,l,n in [('ana','Ana','Reyes',''),('anadc','Ana','Dela Cruz',''),('cris','Maria Cristina','Lopez','Cris'),('carlo','Carlo','Tan',''),('diego','Diego','Lim','')]]
def M(n,a,b,**k): return dict(dict(n=n,round=1,a=a,b=b,status='ready',by=None,ev='',rev=0,first=None,swap=False,type=None,winner=None,sets=[],fmt=None,edited=False),**k)
S={'config/main':dict(byeWins=True,name='Sample round robin',fmt=F,players=PL),
 'matches/s1':M(1,'ana',None,status='done',type='bye',winner=0),'matches/s2':M(2,'anadc','diego',status='done',type='played',winner=0,ev='0',first=0,fmt=F,sets=[dict(g=[5,3],tb=None,mtb=False)]),
 'matches/s3':M(3,'cris','carlo',status='ongoing',by=dict(dev='x'),ev='000000001111000011110000010',first=0,rev=1,fmt=F),
 'matches/s4':M(4,'diego','ana'),'matches/s5':M(5,'ana','carlo'),'matches/s6':M(6,'anadc','cris'),'matches/s7':M(7,'ana','anadc',status='done',type='retired',winner=0,ev='1',first=0,fmt=F),
 'matches/s8':M(8,['ana','carlo'],['anadc','diego'])}
db=lambda x:json.loads(x.evaluate("localStorage.getItem('DB')"))

def serve(): p = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', os.path.join(HERE, '../../prototype')], stdout=-3, stderr=-3); time.sleep(1); return p
def launch(p):
    exe = next((x for x in (os.environ.get('CHROME'), '/usr/bin/google-chrome') if x and os.path.exists(x)), None)
    return p.chromium.launch(executable_path=exe) if exe else p.chromium.launch()
