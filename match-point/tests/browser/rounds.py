"""Server choice and undo, levels, pairing a round, line-up changes, history, offline round."""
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
    A.screenshot(path='4-1.png');R=lambda i,a='open':f'[data-act={a}][data-id="{i}"]'
    ms=lambda:{k[8:]:v for k,v in db(A).items() if k.startswith('matches/')}
    # finished page
    t(A,R('s2'));A.screenshot(path='4-2.png');print('result page:',repr(A.inner_text('#match')));t(A,'#match [data-back]')
    # undo back to server choice, doubles
    print('s8 blocked',A.locator('.m.wait').count());t(A,R('s3'));t(A,'#take',500);t(A,'#L');t(A,'#L',900);t(A,'#eb',500)
    t(A,R('s8'));print('undo off',A.is_disabled('#pundo'));t(A,'#pick .p0 .t >> nth=1');t(A,'#pundo');print(A.inner_text('#ask'));t(A,'#pick .p0 .t >> nth=1');t(A,'#pick .p1 .t >> nth=0',600)
    t(A,'#L');t(A,'#undo');t(A,'#undo',600);print('after undo:',A.inner_text('#ask'),ms()['s8']['status'],ms()['s8']['by']);A.screenshot(path='4-3.png');t(A,'#pundo');print(A.inner_text('#ask'));t(A,'#pback')
    t(A,R('s4'));t(A,'#pick .p1 .t',600);t(A,'#undo',600);print('singles undo:',A.inner_text('#ask'),ms()['s4']['status']);t(A,'#pick .p0 .t',600);print('restart first=',ms()['s4']['first']);t(A,'#undo',600);t(A,'#pback')
    # profile + level
    t(A,'#gear');A.evaluate("document.querySelector('#setup').scrollTop=620");A.wait_for_timeout(100);A.screenshot(path='4-4.png')
    for k,l in [('ana','advanced'),('anadc','beginner'),('cris','intermediate'),('carlo','newbie'),('diego','beginner')]:
        t(A,f'.prow[data-k="{k}"]');t(A,f'#lv-{l}',60)
        if k=='cris':A.screenshot(path='4-5.png')
        t(A,'[data-a=psave]')
    t(A,'#padd');A.fill('#pf-first','Ella');A.fill('#pf-last','Cruz');t(A,'#lv-advanced',60);t(A,'[data-a=psave]');print('levels',[(p['first'],p['last'],p.get('level')) for p in db(A)['config/main']['players']])
    # next round
    t(A,'#setup [data-back]');print('btn',A.inner_text('#next'));t(A,'#next',500);A.screenshot(path='4-6.png');print(A.inner_text('.plan').replace('\n',' '))
    t(A,'#aw-diego',400);print('without diego',A.inner_text('.plan').replace('\n',' '));t(A,'.nm >> nth=0');A.screenshot(path='4-7.png');t(A,'.nm >> nth=3');print('swapped',A.inner_text('.plan').replace('\n',' '))
    t(A,'[data-a=again]',400);print('another',A.inner_text('.plan').replace('\n',' '));t(A,'[data-a=mkround]',900);A.screenshot(path='4-8.png')
    r2=[(k,m['a'],m['b'],m['status']) for k,m in ms().items() if m['round']==2];print('round2',r2)
    # late arrival: diego joins the bye; then MIA swap inside the round
    bye=[k for k,a,b,s in r2 if b is None][0];t(A,R(bye,'edit'));t(A,'[data-a=line]');A.select_option('#ad-1','diego');A.wait_for_timeout(80);A.screenshot(path='4-9.png');t(A,'[data-a=lineup]',500);print('bye filled',ms()[bye]['a'],ms()[bye]['b'],ms()[bye]['status'])
    o=[k for k,a,b,s in r2 if b is not None][0];x=ms()[o]['a'];t(A,R(bye,'edit'));t(A,'[data-a=line]');A.select_option('#ad-1',x);A.wait_for_timeout(60);t(A,'[data-a=lineup]',500);print('swap',{k:(ms()[k]['a'],ms()[k]['b']) for k,*_ in r2})
    t(A,R(o,'edit'));t(A,'[data-a=line]');A.select_option('#ad-1','');A.wait_for_timeout(60);t(A,'[data-a=lineup]',500);print('to bye',ms()[o]['a'],ms()[o]['b'],ms()[o]['type'])
    # doubles round
    t(A,'#gear');t(A,'#s-kind-1');t(A,'#setup [data-back]');t(A,'#next',500);A.screenshot(path='4-10.png');t(A,'#aw-diego',400);t(A,'[data-a=mkround]',900);r3=[(k,m['a'],m['b']) for k,m in ms().items() if m['round']==3];print('round3',r3)
    d=[k for k,a,b in r3 if b][0];t(A,R(d,'edit'));t(A,'[data-a=line]');v=A.input_value('#ad-2');A.select_option('#ad-1',v);A.wait_for_timeout(60);t(A,'[data-a=lineup]',500);print('partner swapped',ms()[d]['a'],ms()[d]['b'])
    # wins -> profile, archive
    t(A,'#rank');A.screenshot(path='4-11.png');t(A,'[data-a=prof] >> nth=0');A.screenshot(path='4-12.png');t(A,'[data-a=close]')
    t(A,'#gear');t(A,'#fin');print(A.inner_text('#fin'));t(A,'#fin',1500);print('archived',[len(v['matches']) for k,v in db(A).items() if k.startswith('history/')],'left',len(ms()),A.inner_text('#tname'),A.inner_text('#next'))
    t(A,'#gear');t(A,'.prow[data-k=ana]');A.screenshot(path='4-13.png');t(A,'[data-a=close]')
    # offline carries history; sync it
    t(A,'#offs',400);t(A,'#setup [data-back]');A.evaluate("localStorage.setItem('DOWN','1')");t(A,'#next',500);t(A,'[data-a=mkround]',700);print('offline round',A.inner_text('#offn'));A.evaluate("localStorage.removeItem('DOWN')");t(A,'#sync1',1200);print(A.inner_text('#toast'),len(ms()),'hist',len(json.loads(A.evaluate("localStorage.getItem('Asc-offline')"))['docs']))
    A.set_viewport_size({'width':1024,'height':768});A.emulate_media(color_scheme='dark');t(A,'#next',500);A.screenshot(path='4-16.png')
    print('errs',errs)
finally: srv.kill()
