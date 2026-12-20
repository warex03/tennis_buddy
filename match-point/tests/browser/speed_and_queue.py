"""Tap speed on a slow phone and network, races between devices, dropped connections, player card."""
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
    R=lambda i,a='open':f'[data-act={a}][data-id="{i}"]'
    ms=lambda x=None:{k[8:]:v for k,v in db(x or A).items() if k.startswith('matches/')}
    A.screenshot(path='5-1.png')
    # slow phone + slow network
    A.evaluate("localStorage.setItem('LAG','3000')");cd=c.new_cdp_session(A);cd.send('Emulation.setCPUThrottlingRate',{'rate':6})
    el=lambda x,js:x.evaluate("async([a])=>{const t=performance.now();document.querySelector(a).click();await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));return Math.round(performance.now()-t)}",[js])
    t(A,R('s4'));print('start match ms',el(A,'#pick .p1 .t'),'visible',A.is_visible('#L'))
    A.evaluate("""()=>{window.T=[];new PerformanceObserver(l=>{for(const e of l.getEntries())if(e.name==='pointerdown')T.push([Math.round(e.duration),+(e.processingEnd-e.processingStart).toFixed(1),+(e.processingStart-e.startTime).toFixed(1)])}).observe({type:'event',durationThreshold:16,buffered:true})}""")
    cost=A.evaluate("""async()=>{const r=[];for(let i=0;i<30;i++){const b=document.querySelector(i%8<4?'#L':'#R'),t=performance.now();b.dispatchEvent(new PointerEvent('pointerdown',{isPrimary:true,button:0,bubbles:true}));r.push(performance.now()-t);await new Promise(r=>setTimeout(r,190))}r.sort((a,b)=>a-b);return[r[15].toFixed(2),r[28].toFixed(2)]}""");print('30 points, handler ms median/95% at 6x slowdown',cost)
    for i in range(8):t(A,'#undo',60)
    for i in range(6):t(A,'#L',220)
    print('real taps [tap to screen, work, wait]',A.evaluate("T"))
    cd.send('Emulation.setCPUThrottlingRate',{'rate':1});ev=A.evaluate("JSON.parse(localStorage.getItem('Asc-live')).ev");A.evaluate("localStorage.removeItem('LAG')");A.wait_for_timeout(5000);print('server caught up',ms()['s4']['ev']==ev,len(ev),ms()['s4']['rev'])
    # undo everything fast, back to the server choice
    for i in range(len(ev)+1):A.evaluate("document.querySelector('#undo').click()")
    print('undo to serve',A.inner_text('#ask'));t(A,'#pback',900);print(ms()['s4']['status'])
    # race: A starts with a slow network, B is faster
    A.evaluate("localStorage.setItem('LAG','1200')");t(A,R('s4'));t(A,'#pick .p0 .t',100);print('A in',A.is_visible('#L'));A.evaluate("localStorage.removeItem('LAG')")
    B=pg('d=B&guest=1');B.evaluate("""()=>{const d=JSON.parse(localStorage.getItem('DB'));Object.assign(d['matches/s4'],{status:'ongoing',by:{dev:'zz'},rev:d['matches/s4'].rev+1});localStorage.setItem('DB',JSON.stringify(d))}""");A.bring_to_front();t(A,'#L',3500)
    print('A lost race:',A.is_visible('#home'),A.inner_text('#toast'),ms()['s4']['by'])
    # taps while down, reload, reconnect
    t(A,R('s4'));t(A,'#take',600);A.evaluate("localStorage.setItem('DOWN','1')")
    for s in 'LLR':t(A,'#'+s)
    A.wait_for_timeout(7500);print('chip',A.is_visible('#sync'));A.screenshot(path='5-2.png');A.reload();A.wait_for_timeout(500);print('reload keeps',A.locator('.pts').all_inner_texts(),A.is_visible('#scorer'))
    A.evaluate("localStorage.removeItem('DOWN')");A.wait_for_timeout(16000);print('delivered',ms()['s4']['ev'],A.evaluate("localStorage.getItem('Asc-queue')"));t(A,'#menu');t(A,'[data-a=leave]',400)
    # down: results + new tournament keep order; nothing lost
    A.evaluate("localStorage.setItem('DOWN','1')");t(A,R('s4','edit'));t(A,'#o-retired');t(A,'#w-0');t(A,'#rs',200);t(A,R('s3','edit'));t(A,'#o-walkover');t(A,'#w-0');t(A,'#rs',200)
    A.wait_for_timeout(7000);A.screenshot(path='5-3.png');print('pend',A.inner_text('#pend'))
    # ratings split + card
    t(A,'#next',400);b=A.locator('.nm').first;bb=b.bounding_box();A.mouse.move(bb['x']+10,bb['y']+10);A.wait_for_timeout(400);print('hover:',A.inner_text('#tip').replace('\n',' | '));A.screenshot(path='5-4.png');A.mouse.move(5,5);A.wait_for_timeout(100);print('gone',A.locator('#tip').count())
    cd=c.new_cdp_session(A);b=A.locator('#aw-anadc').bounding_box();pt=[{'x':b['x']+15,'y':b['y']+15}]
    cd.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':pt});A.wait_for_timeout(600);A.screenshot(path='5-5.png');cd.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});A.wait_for_timeout(200)
    print('hold:',A.inner_text('#tip').replace('\n',' | '),'| still playing',A.get_attribute('#aw-anadc','aria-pressed'));t(A,'#aw-anadc',300);print('tap toggles',A.get_attribute('#aw-anadc','aria-pressed'),A.locator('#tip').count());t(A,'#aw-anadc',300);t(A,'[data-a=close]')
    t(A,'#gear');t(A,'#fin');t(A,'#fin',600);print('instant new',A.inner_text('#tname'));A.evaluate("localStorage.removeItem('DOWN')");A.wait_for_timeout(16000);d=db(A);print('hist',[(k,len(v['matches'])) for k,v in d.items() if k.startswith('history')],'matches',len(ms()),d['config/main']['name'],A.evaluate("localStorage.getItem('Asc-queue')"))
    t(A,'#gear');t(A,'.prow[data-k="anadc"]');A.screenshot(path='5-6.png');t(A,'[data-a=close]')
    print('errs',errs)
finally: srv.kill()
