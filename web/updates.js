(function () {
  'use strict';
  const base = 'https://github.com/kkkessel/Garage/releases/download/';
  function parts(value) {
    return typeof value === 'string' && /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/.test(value) ? value.split('.').map(Number) : null;
  }
  function evaluate(current, result) {
    if (!result || !result.status) return {text:'Не удалось проверить обновления. Попробуй ещё раз.'};
    if (result.status === 404) return {text:'Опубликованных выпусков пока нет.'};
    if (result.status === 403 || result.status === 429) return {text:'GitHub ограничил запросы. Попробуй позже.'};
    if (result.status !== 200) return {text:'Не удалось проверить обновления. Попробуй ещё раз.'};
    const r = result.release;
    const match = typeof r?.tag_name === 'string' && /^v(.+)$/.exec(r.tag_name);
    const a = parts(current), b = match && parts(match[1]);
    if (!a || !b || r.draft !== false || r.prerelease !== false) return {text:'Не удалось прочитать данные о выпуске.'};
    const delta = b.findIndex((n,i) => n !== a[i]);
    if (delta < 0 || b[delta] < a[delta]) return {text:'У тебя актуальная версия.'};
    const version = match[1], name = 'Garage-' + version + '.ipa';
    const available = !!(Array.isArray(r.assets) && r.assets.some(asset => asset && asset.name === name && asset.state === 'uploaded' && typeof asset.size === 'number' && asset.size > 0 && asset.browser_download_url === base+'v'+version+'/'+name));
    return {text:'Доступна версия ' + version + (available ? '.' : '. IPA для неё ещё не загружен.'), version:available ? version : null, notes: typeof r.body === 'string' ? r.body.slice(0,4000) : ''};
  }
  if (typeof module !== 'undefined') module.exports = {evaluate};
  if (typeof document === 'undefined') return;
  const by = id => document.getElementById(id);
  const channel = window.webkit?.messageHandlers?.garage;
  const check=by('check-update'), download=by('download-update'), status=by('update-status'), notes=by('update-notes');
  const current=by('garage-version').textContent.trim();
  let selected = null;
  check.addEventListener('click', async () => {
    if (check.disabled) return;
    selected=null; download.hidden=true; notes.hidden=true; notes.textContent='';
    if (!channel) {status.textContent='Проверка обновлений доступна в приложении на iPhone.'; return;}
    check.disabled=true; status.textContent='Проверяем GitHub…';
    try {
      const result=evaluate(current, await channel.postMessage({action:'checkUpdate'}));
      selected=result.version; download.hidden=!selected;
      status.textContent=result.text; notes.textContent=result.notes || ''; notes.hidden=!result.notes;
    } catch { status.textContent=evaluate(current,null).text; }
    finally { check.disabled=false; }
  });
  download.addEventListener('click', async () => {
    if (!selected || !channel || download.disabled) return;
    download.disabled=true; check.disabled=true;
    try {
      if (!await channel.postMessage({action:'downloadUpdate',data:selected})) throw Error();
    } catch { status.textContent='Не удалось открыть скачивание IPA.'; }
    finally { download.disabled=false; check.disabled=false; }
  });
})();
