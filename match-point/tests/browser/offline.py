"""Doubles scoring, offline mode, reload, and a sync conflict."""
from common import *
srv=serve()
try:
  with sync_playwright() as p:
    b=launch(p);c=b.new_context(viewport={'width':375,'height':720},has_touch=True);c.add_init_script(path=os.path.join(HERE,'mock-backend.js'))
    errs=[]
    def pg(q,w=375,h=720):
        x=c.new_page();x.set_viewport_size({'width':w,'height':h});x.on('pageerror',lambda e:errs.append(str(e)));x.goto(U+'?'+q);x.wait_for_timeout(500);return x
    t=lambda x,s,ms=260:(x.bring_to_front(),x.tap(s,timeout=4000),x.wait_for_timeout(ms))
    A=pg('d=A');A.evaluate("s=>localStorage.setItem('DB',s)",json.dumps(S));A.reload();A.wait_for_timeout(500)
    A.screenshot(path='3-1.png');R=lambda i,a='open':f'[data-act={a}][data-id="{i}"]'
    print('order',[x.replace('\n',' ') for x in A.locator('.m').all_inner_texts()])
    t(A,R('s5'));print('busy:',A.inner_text('#toast'))
    t(A,R('s7'));A.screenshot(path='3-2.png');t(A,'#match [data-back]')
    t(A,R('s3'));A.screenshot(path='3-3.png');t(A,'#take',500);print('took',A.is_visible('#L'));t(A,'#L');A.screenshot(path='3-4.png');print(A.inner_text('#up'));t(A,'#L',900);t(A,'#eb',500)
    # doubles
    t(A,R('s8'));A.screenshot(path='3-5.png');t(A,'#pick .p0 .t >> nth=1');A.screenshot(path='3-6.png');t(A,'#pick .p1 .t >> nth=0',600);A.screenshot(path='3-7.png')
    srvn=lambda:A.evaluate("[...document.querySelectorAll('.name')].find(n=>n.querySelector('svg')).innerText")
    seq=[srvn()]
    for i in range(4):
        for k in range(4):t(A,'#L' if i%2 else '#R',195)
        seq.append(srvn())
    print('serve order',seq);A.set_viewport_size({'width':740,'height':350});A.wait_for_timeout(150);A.screenshot(path='3-7l.png');A.set_viewport_size({'width':375,'height':720})
    # connection drops mid-match, then go offline
    A.evaluate("localStorage.setItem('DOWN','1')")
    for s in 'LLL':t(A,'#'+s)
    t(A,'#menu');t(A,'[data-a=leave]',400);t(A,'#gear');A.screenshot(path='3-8.png');t(A,'#offs',500);print('offline',A.inner_text('#toast'));A.screenshot(path='3-8b.png');t(A,'#setup [data-back]');print(A.inner_text('#off').replace('\n',' | '))
    A.reload();A.wait_for_timeout(600);print('after reload',A.is_visible('#off'),A.is_visible('#scorer'))
    t(A,R('s8'));print('resume ev',A.inner_text('#bug').replace('\n',' '),A.locator('.pts').all_inner_texts());t(A,'#L',300);t(A,'#menu');t(A,'[data-a=leave]',400)
    # edit offline with +/- buttons
    t(A,R('s4','edit'));
    for i in range(5):t(A,'[data-a=n][data-w="0"][data-d="1"]',40)
    for i in range(2):t(A,'[data-a=n][data-w="1"][data-d="1"]',40)
    A.screenshot(path='3-9.png');t(A,'#rs',400)
    t(A,R('s6','edit'));t(A,'#o-walkover');t(A,'#w-1');t(A,'#rs',400)
    A.screenshot(path='3-10.png');t(A,'#sync1',900);print('sync down:',A.inner_text('#toast'),'|',A.inner_text('#offn'))
    # another device changed s4 on the server meanwhile
    B=pg('d=B&guest=1&up',820,1180);print('B edit/gear hidden',B.locator('.ed:visible').count(),B.is_hidden('#gear'))
    B.screenshot(path='3-11.png');B.goto(U+'?d=B&up');B.wait_for_timeout(500);t(B,R('s4','edit'));t(B,'#o-retired');t(B,'#w-1');t(B,'#rs',500)
    A.bring_to_front();A.evaluate("localStorage.removeItem('DOWN')");t(A,'#sync1',900);A.screenshot(path='3-12.png');print('clash',A.inner_text('#sh').replace('\n',' | '))
    t(A,'#c-0-here');t(A,'[data-a=clashgo]',900);print('sync:',A.inner_text('#toast'),'|',A.inner_text('#offn'))
    d=db(A);print({k:(d['matches/'+k]['status'],d['matches/'+k]['type'],d['matches/'+k]['sets'],d['matches/'+k]['ev'][-5:]) for k in('s4','s6','s8')})
    t(A,'#gear');t(A,'#offs',900);print('off:',A.inner_text('#toast'),A.evaluate("localStorage.getItem('Asc-offline')"))
    B.bring_to_front();B.wait_for_timeout(400);print('B kicked',B.is_visible('#home'))
    print('errs',errs)
finally: srv.kill()
