"""Smoke-test the screens and update interactions the user opens, from an IPA."""
import argparse, json, os, re, tempfile, zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
p=argparse.ArgumentParser()
p.add_argument("ipa",type=Path)
p.add_argument("--browser",choices=("chromium","webkit"),default="chromium")
a=p.parse_args()
base='https://github.com/kkkessel/Garage/releases/download/'
def result(version, *, asset=True, status=200, **values):
    name=f'Garage-{version}.ipa'
    return {'status':status,'release':{'tag_name':'v'+version,'draft':False,'prerelease':False,
        'body':'<img> Новый выпуск', 'assets':[{'name':name,'state':'uploaded','size':10,
           'browser_download_url':f'{base}v{version}/{name}'}] if asset else [],**values}}
with tempfile.TemporaryDirectory() as d,sync_playwright() as pw:
    with zipfile.ZipFile(a.ipa) as z:
        entry=Path(d)/'GarageWeb.html'
        entry.write_bytes(z.read('Payload/Garage.app/GarageWeb.html'))
    browser=getattr(pw,a.browser).launch(executable_path=os.getenv(a.browser.upper()+'_EXECUTABLE'))
    for width in (320,375):
        ctx=browser.new_context(viewport={'width':width,'height':667},has_touch=True,is_mobile=True)
        page=ctx.new_page()
        page.add_init_script("""window.__garageInitial=null;
          window.calls=[];window.webkit={messageHandlers:{garage:{postMessage(msg){
            window.calls.push(msg);
            if(msg.action==='checkUpdate') return new Promise(resolve=>{window.finish=resolve;});
            return Promise.resolve(true);
          }}}};""")
        errors=[]; requests=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('request',lambda r: requests.append(r.url) if r.url.startswith(('http:', 'https:')) else None)
        page.goto(entry.as_uri(),timeout=30000)
        expect(page.locator('#car-name')).to_have_text('Лада Приора')
        page.locator('[data-tab="settings"]').tap()
        expect(page.locator('#garage-version')).to_have_text('0.5.0')
        check=page.locator('#check-update'); download=page.locator('#download-update'); status=page.locator('#update-status')
        for data, phrase in ((result('0.5.0'),'актуальная версия'),(result('0.6.0',asset=False),'не загружен'),
            (result('9.9.9',prerelease=True),'Не удалось прочитать'),({'status':429},'ограничил'),
            ({'status':0},'Не удалось проверить'),(result('0.6.0',assets=[{'name':'Garage-0.6.0.ipa','state':'uploaded','size':10,'browser_download_url':'https://example.invalid/x.ipa'}]),'не загружен')):
            check.tap()
            expect(check).to_be_disabled()
            page.evaluate('(obj) => window.finish(obj)',data)
            expect(status).to_have_text(re.compile(phrase))
            expect(download).to_be_hidden()
        check.tap()
        page.evaluate('(obj) => window.finish(obj)',result('0.6.0'))
        expect(download).to_be_visible()
        expect(page.locator('#update-notes')).to_have_text('<img> Новый выпуск')
        assert page.locator('#update-notes img').count()==0
        download.tap()
        assert page.evaluate('window.calls.filter(x=>x.action==="downloadUpdate")')==[{'action':'downloadUpdate','data':'0.6.0'}]
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors,errors
        assert not requests,requests
        print(f'{a.browser} {width}px: обновления, безопасное описание и ручное скачивание проверены')
        ctx.close()
    browser.close()
