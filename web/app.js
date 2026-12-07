(function () {
  'use strict';

  const D = window.GarageData;
  const byId = id => document.getElementById(id);
  const channel = window.webkit?.messageHandlers?.garage;
  const send = (action, data) => channel.postMessage({ action, data });
  const maxBytes = 8 * 1024 * 1024;
  const sheet = byId('sheet');
  const sheetContent = byId('sheet-content');
  const importFile = byId('import-file');
  const stage = byId('car-stage');
  const resetCar = byId('reset-car');
  const serviceList = byId('service-list');
  const expandedGroups = new Set();
  const tabs = Array.from(document.querySelectorAll('[data-tab]'));
  const glyph = name => '<i class="icon ' + name + '" aria-hidden="true"></i>';
  const escape = value => String(value).replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );

  let state = window.GarageInitialState ?? D.emptyState();
  let activeTab = 'home';
  let filter = '';
  let saving = false;
  let unreadable = window.GarageInitialState === null;
  let pendingImport = null;
  let toastTimer;
  let midnightTimer;
  let returnFocus = null;
  let viewer;
  const currentCar = () => D.activeCar(state);
  const categoryFor = id => D.category(id, currentCar());
  const sortedEntries = () => currentCar().entries.slice().sort(D.newestFirst);
  const vehicleMeta = car => [car.year && car.year + ' г.', car.engineMl && D.litres(car.engineMl)].filter(Boolean).join(' · ');

  function toast(message) {
    const element = byId('toast');
    element.textContent = message;
    element.classList.add('visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => element.classList.remove('visible'), 3200);
  }

  if (unreadable) toast('Данные не удалось загрузить. Можно восстановить их из копии.');

  function applyPreferences() {
    document.documentElement.dataset.theme = state.theme;
    if (channel) {
      send('appearance', state.theme).catch(() => {});
    }
  }

  function renderVehicle(car) {
    byId('car-name').textContent = car.name;
    const modeled = D.hasModel(car);
    byId('car-meta').textContent = [vehicleMeta(car), modeled && D.colors[car.color].name].filter(Boolean).join(' · ');
    stage.hidden = !modeled;
    resetCar.hidden = !modeled;
    byId('no-model').hidden = modeled;
    if (modeled && activeTab === 'home') {
      viewer ??= window.GarageCar?.start(stage, byId('car-canvas'), byId('car-fallback'));
      viewer?.setColor(car.color, D.colors[car.color].rgb);
      viewer?.setActive(true);
    } else {
      viewer?.setActive(false);
    }
  }

  function showError(message) {
    const field = byId('sheet-error');
    if (field) {
      field.textContent = message;
      field.scrollIntoView({ block: 'nearest' });
    } else {
      toast(message);
    }
  }

  async function commit(candidate, { restore = false, finish } = {}) {
    if (saving) return false;
    if (unreadable && !restore) {
      showError('Восстанови данные из резервной копии в настройках.');
      return false;
    }
    const errorField = byId('sheet-error');
    if (errorField) errorField.textContent = '';
    const previousTheme = state.theme;
    const previousCar = state.activeCarId;
    saving = true;
    sheet.setAttribute('aria-busy', 'true');
    const control = sheet.querySelector('.primary');
    if (control) control.disabled = true;
    try {
      const checked = D.validate(candidate);
      const payload = JSON.stringify(checked);
      if (new Blob([payload]).size > maxBytes) throw new Error('Достигнут предел размера данных.');
      if (channel) await send('save', payload);
      else window.localStorage.setItem(D.storageKey, payload);
      state = checked;
      unreadable = false;
    } catch (error) {
      showError(error?.name === 'QuotaExceededError' ?
        'На устройстве не хватило места. Запись не сохранена.' :
        'Не удалось сохранить данные. Попробуй ещё раз.');
      return false;
    } finally {
      saving = false;
      sheet.removeAttribute('aria-busy');
      if (control) control.disabled = false;
    }
    if (previousTheme !== state.theme) applyPreferences();
    if (previousCar !== state.activeCarId || restore) {
      filter = '';
      expandedGroups.clear();
      byId('service').scrollTop = 0;
      byId('history').scrollTop = 0;
    }
    render();
    finish?.();
    return true;
  }

  function updateCar(changes, options) {
    const cars = state.cars.map(car => car.id === state.activeCarId ? { ...car, ...changes } : car);
    return commit({ ...state, cars }, options);
  }

  function tile(icon, tone = 'blue') {
    return '<span class="tile ' + tone + '">' + glyph(icon) + '</span>';
  }

  function row({ icon, tone, name, subtitle = '', value = '', hasValue = false, action, id = '' }) {
    const note = subtitle ? '<span class="row-note">' + escape(subtitle) + '</span>' : '';
    return '<button class="row" type="button" data-action="' + action + '" data-id="' + escape(id) + '">'
      + tile(icon, tone) + '<span class="label">' + escape(name) + note + '</span>'
      + (value ? '<span class="trailing' + (hasValue ? ' value' : '') + '">' + escape(value) + '</span>' : '')
      + '<i class="icon chevron row-chevron" aria-hidden="true"></i></button>';
  }

  function swipeRow(content, action, id, label) {
    return '<div class="swipe-row"><button type="button" class="swipe-delete" data-action="' + action
      + '" data-id="' + escape(id) + '" aria-label="' + escape(label) + '" tabindex="-1" aria-hidden="true">'
      + glyph('trash') + 'Удалить</button><div class="swipe-front">' + content + '</div></div>';
  }

  function renderTotals() {
    const car = currentCar();
    const current = D.mileage(car);
    const odometer = byId('home-odometer');
    odometer.classList.toggle('empty', current === null);
    odometer.innerHTML = current === null ? 'Указать' : escape(D.km(current).split('\u00a0км')[0]) + ' <small>км</small>';
    const totals = D.totals(car.entries);
    for (const [id, value] of [['month-total', totals.monthly], ['year-total', totals.yearly]]) {
      const target = byId(id);
      const money = D.money(value);
      target.textContent = money;
      target.classList.toggle('medium', money.length > 10 && money.length <= 15);
      target.classList.toggle('long', money.length > 15);
    }
  }

  function latestService(sorted) {
    const latest = new Map();
    for (const record of sorted) {
      for (const id of D.category(record.category)?.tracks ?? [record.category]) {
        if (!latest.has(id)) latest.set(id, record);
      }
    }
    return latest;
  }

  function serviceRow(item, record) {
    const subtitle = record ? D.entryAttributes(record, item.id).map(field => field.value).join(' · ') : '';
    return row({ ...item, value: record ? D.km(record.mileage) : 'Нет записи',
      subtitle, hasValue: Boolean(record), action: 'service-detail' });
  }

  function renderService(sorted) {
    const latest = latestService(sorted);
    const car = currentCar();
    const removed = new Set(car.removedCategories);
    const notDone = car.overhaulNotDone;
    const renderItem = item => {
      const record = latest.get(item.id);
      const content = item.id === 'overhaul'
        ? row({ ...item, value: record ? 'Делался' : (notDone ? 'Не делался' : 'Нет данных'),
          subtitle: record ? D.longDate(record.date) + ' · ' + D.money(record.cents) : '',
          hasValue: Boolean(record) || notDone, action: 'service-detail' })
        : serviceRow(item, record);
      return swipeRow(content, 'delete-category', item.id, 'Удалить категорию «' + item.name + '»');
    };
    const customIds = car.customCategories.map(item => item.id);
    const groups = D.serviceGroups.map(group => {
      const ids = group.categories ?? customIds;
      const contents = ids.filter(id => !removed.has(id)).map(id => renderItem(categoryFor(id))).join('');
      const other = group.id === 'other';
      if (!other && !contents) return '';
      const add = other ? row({ icon: 'plus', tone: 'teal', name: 'Добавить категорию', action: 'add-category' }) : '';
      return '<details class="group service-group" data-service-group="' + group.id + '"'
        + (expandedGroups.has(group.id) ? ' open' : '') + '><summary>'
        + escape(group.name) + glyph('chevron') + '</summary><div class="service-group-rows">'
        + contents + add + '</div></details>';
    }).join('');
    serviceList.innerHTML = groups + (removed.size
      ? '<button type="button" class="text-button removed-categories" data-action="removed-categories">Удалённые категории</button>'
      : '');
  }

  function renderHistory(sorted) {
    const entries = filter ? sorted.filter(entry => D.tracks(entry.category, filter)) : sorted;
    const selected = categoryFor(filter);
    byId('history-filter').classList.toggle('selected', Boolean(filter));
    byId('history-filter').setAttribute('aria-label', selected ? 'Фильтр истории, ' + selected.name : 'Фильтр истории');
    const chip = filter ? '<button class="filter-chip" type="button" data-action="clear-filter">' +
      escape(selected.name) + glyph('close') + '</button>' : '';
    if (!entries.length) {
      const title = filter ? 'В этой категории пока пусто' : 'Пока нет записей';
      const text = filter ? 'Выбери другую категорию или добавь запись.' : 'Запиши первую заправку, покупку или обслуживание.';
      const categoryId = selected?.legacy || currentCar().removedCategories.includes(filter) ? '' : filter;
      byId('history-content').innerHTML = chip + '<section class="group empty-state">'
        + tile('history') + '<h2>' + title + '</h2><p>' + text + '</p>'
        + '<button class="text-button" type="button" data-action="new" data-id="' + categoryId + '">Добавить запись</button></section>';
      return;
    }
    const groups = new Map();
    for (const entry of entries) {
      const month = entry.date.slice(0, 7);
      if (!groups.has(month)) groups.set(month, []);
      groups.get(month).push(entry);
    }
    byId('history-content').innerHTML = chip + Array.from(groups, ([month, records]) =>
      '<section class="history-group"><h2 class="section-label">' + escape(D.monthLabel(month)) + '</h2><div class="group">'
      + records.map(entry => {
        const item = categoryFor(entry.category);
        return '<button class="row record-row" type="button" data-action="record" data-id="' + entry.id + '">'
          + tile(item.icon, item.tone) + '<span class="record-core"><span class="record-line">'
          + '<strong>' + escape(item.name) + '</strong><span class="record-price">' + escape(D.money(entry.cents)) + '</span></span>'
          + '<span class="record-meta">' + escape(D.shortDate(entry.date))
          + (entry.mileage === null ? '' : ' · ' + escape(D.km(entry.mileage))) + '</span>'
          + (entry.note ? '<span class="record-note">' + escape(entry.note) + '</span>' : '')
          + '</span></button>';
      }).join('') + '</div></section>'
    ).join('');
  }

  function renderSettings() {
    const car = currentCar();
    const current = D.mileage(car);
    byId('car-settings').innerHTML =
      row({ icon: 'car', name: 'Мои машины', value: car.name, action: 'choose-car' })
      + row({ icon: 'plus', tone: 'teal', name: 'Добавить машину', action: 'add-car' })
      + row({ icon: 'edit', name: 'Данные машины', action: 'edit-car' })
      + row({ icon: 'gauge', name: 'Пробег', value: current === null ? 'Указать' : D.km(current), action: 'odometer' })
      + (D.hasModel(car) ? row({ icon: 'paint', tone: 'purple', name: 'Цвет кузова', value: D.colors[car.color].name, action: 'color' }) : '');
    byId('theme-settings').innerHTML =
      row({ icon: 'theme', tone: 'purple', name: 'Тема', value: D.themes[state.theme], action: 'theme' });
    byId('backup-settings').innerHTML =
      row({ icon: 'export', tone: 'blue', name: 'Экспорт резервной копии', action: 'export' })
      + row({ icon: 'import', tone: 'teal', name: 'Восстановить из копии', action: 'import' });
  }

  function render() {
    window.GarageSwipe.close();
    const sorted = sortedEntries();
    renderVehicle(currentCar());
    renderTotals();
    renderService(sorted);
    renderHistory(sorted);
    renderSettings();
  }

  function showTab(tab) {
    window.GarageSwipe.close();
    if (tab === activeTab) {
      byId(tab).scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    for (const control of tabs) {
      const screen = byId(control.dataset.tab);
      const selected = control.dataset.tab === tab;
      screen.inert = !selected;
      screen.classList.toggle('active', selected);
      if (selected) control.setAttribute('aria-current', 'page');
      else control.removeAttribute('aria-current');
    }
    activeTab = tab;
    renderVehicle(currentCar());
    if (tab === 'home') renderTotals();
  }

  function openSheet(title, content) {
    window.GarageSwipe.close();
    if (!sheet.open) returnFocus = document.activeElement;
    sheetContent.innerHTML = '<header class="sheet-header"><h2 id="sheet-title">' + escape(title)
      + '</h2><button class="tool-button" type="button" data-action="close" aria-label="Закрыть" autofocus>'
      + glyph('close') + '</button></header>' + content;
    sheet.scrollTop = 0;
    if (!sheet.open) sheet.showModal();
    else sheet.querySelector('[autofocus]').focus({ preventScroll: true });
  }

  function closeSheet() {
    if (!saving && sheet.open) sheet.close();
  }

  const formError = '<p class="form-error" id="sheet-error" role="alert"></p>';
  const optionalLabel = '<span class="optional">необязательно</span>';
  const primary = text => '<button class="primary" type="submit">' + text + '</button>';
  const actionButton = (text, action, id = '', style = 'primary') =>
    '<button class="' + style + '" type="button" data-action="' + action + '" data-id="' + id + '">' + text + '</button>';
  const decimal = (value, units) => value == null ? '' : String(value / units).replace('.', ',');

  function attributeInputs(categoryId, values) {
    const fields = categoryFor(categoryId).fields ?? [];
    return fields.map(field => {
      const volumetric = field.type === 'litres';
      const value = values[field.key] ?? '';
      return '<label>' + field.label + '<input name="attribute.' + field.key + '" maxlength="' + (volumetric ? 7 : 100)
        + '"' + (volumetric ? ' inputmode="decimal"' : '') + ' placeholder="' + field.placeholder + '" value="' + escape(value) + '"></label>';
    }).join('');
  }

  function entryForm(categoryId = 'fuel', entry) {
    const car = currentCar();
    const current = D.mileage(car);
    const selected = entry?.category ?? categoryId;
    const optionalMileage = categoryFor(selected).optionalMileage;
    const date = entry?.date ?? D.today();
    const mileage = entry ? (entry.mileage ?? '') : (optionalMileage ? '' : (current ?? ''));
    const options = D.categoriesFor(car).filter(item => item.id === entry?.category
      || (!item.legacy && !car.removedCategories.includes(item.id))).map(item =>
      '<option value="' + item.id + '"' + (item.id === selected ? ' selected' : '')
      + '>' + escape(item.name + (item.legacy ? ' (старая категория)' : '')) + '</option>').join('');
    openSheet(entry ? 'Изменить запись' : 'Добавить запись',
      '<form id="record-form" data-id="' + (entry?.id ?? '') + '" novalidate><div class="fields">'
      + '<label>Категория<select name="category">' + options + '</select></label>'
      + '<div class="field-pair"><label>Дата<input type="date" name="date" value="' + date + '" min="1900-01-01" max="' + D.today() + '"></label>'
      + '<label><span id="mileage-label">Пробег, км</span><input name="mileage" inputmode="numeric" placeholder="125000" maxlength="12" value="' + mileage + '"></label></div>'
      + '<label>Сумма, ₽<input name="amount" inputmode="decimal" placeholder="0,00" maxlength="15" value="' + decimal(entry?.cents, 100) + '"></label>'
      + '<div class="fields" id="entry-attributes"></div>'
      + '<label><span>Описание ' + optionalLabel + '</span><textarea name="note" maxlength="500" rows="2" placeholder="Опиши работу или покупку">'
      + escape(entry?.note ?? '') + '</textarea></label></div>' + formError
      + '<div class="sheet-content-actions">' + primary('Сохранить') + '</div></form>');

    const form = byId('record-form');
    const attrs = byId('entry-attributes');
    const drafts = new Map();
    if (entry) {
      const values = {};
      for (const field of categoryFor(entry.category).fields ?? []) {
        const value = entry.attributes[field.key];
        values[field.key] = field.type === 'litres' ? decimal(value, 1000) : (value ?? '');
      }
      drafts.set(entry.category, values);
    }

    let activeCategory = selected;
    let editedMileage = Boolean(entry);
    function showAttributes() {
      const item = categoryFor(activeCategory);
      attrs.innerHTML = attributeInputs(activeCategory, drafts.get(activeCategory) ?? {});
      if (item.fields?.length === 2) attrs.classList.add('field-pair');
      else attrs.classList.remove('field-pair');
      byId('mileage-label').innerHTML = 'Пробег, км' + (item.optionalMileage ? ' ' + optionalLabel : '');
    }
    form.elements.mileage.addEventListener('input', () => { editedMileage = true; });
    form.elements.category.addEventListener('change', event => {
      drafts.set(activeCategory, Object.fromEntries(Array.from(attrs.querySelectorAll('input'), input =>
        [input.name.slice('attribute.'.length), input.value])));
      activeCategory = event.target.value;
      if (!editedMileage) form.elements.mileage.value = categoryFor(activeCategory).optionalMileage ? '' : (current ?? '');
      byId('sheet-error').textContent = '';
      showAttributes();
    });
    showAttributes();
  }

  function newId() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  }

  function saveEntry(form) {
    const fields = new FormData(form);
    const category = fields.get('category');
    const definition = categoryFor(category);
    const date = fields.get('date');
    const rawMileage = fields.get('mileage').trim();
    const mileage = D.parseKm(rawMileage);
    const cents = D.parseAmount(fields.get('amount'));
    const note = fields.get('note').trim();
    if (!definition) return showError('Выбери категорию.');
    if (!D.validDate(date) || date < '1900-01-01' || date > D.today()) return showError('Укажи сегодняшнюю или прошедшую дату.');
    if (mileage === null && (!definition.optionalMileage || rawMileage)) return showError('Введи пробег целым числом в километрах.');
    if (cents === null) return showError('Введи сумму в рублях. Допустимо 0 ₽ и до двух знаков после запятой.');

    const attributes = {};
    for (const { key, type } of definition.fields ?? []) {
      const text = fields.get('attribute.' + key).trim();
      if (!text) continue;
      const value = type === 'litres' ? D.parseLitres(text) : text;
      if (value === null) return showError('Введи объём в литрах, например 3,5.');
      attributes[key] = value;
    }
    const car = currentCar();
    const original = car.entries.find(entry => entry.id === form.dataset.id);
    const item = { id: original?.id ?? newId(), category, date, mileage, cents, note, created: original?.created ?? Date.now(), attributes };
    const entries = original ? car.entries.map(entry => entry.id === item.id ? item : entry) : [...car.entries, item];
    return updateCar({ entries }, { finish() {
      if (activeTab === 'history' && filter && !D.tracks(category, filter)) {
        filter = '';
        renderHistory(sortedEntries());
      }
      closeSheet();
      toast(original ? 'Запись обновлена' : 'Запись добавлена');
    } });
  }

  function odometerForm() {
    const current = D.mileage(currentCar());
    openSheet('Пробег', '<form id="odometer-form" novalidate>'
      + '<p class="sheet-copy">Укажи показание одометра. Записи с большим пробегом обновляют его автоматически.</p>'
      + '<div class="fields"><label>Пробег, км<input name="mileage" inputmode="numeric" maxlength="12" placeholder="Например, 125000" value="'
      + (current ?? '') + '"></label></div>' + formError
      + '<div class="sheet-content-actions">' + primary('Сохранить') + '</div></form>');
  }

  function saveOdometer(form) {
    const odometer = D.parseKm(new FormData(form).get('mileage'));
    if (odometer === null) return showError('Введи пробег целым числом в километрах.');
    const highest = D.highestMileage(currentCar().entries);
    if (highest !== null && odometer < highest) return showError('Сначала исправь запись с пробегом ' + D.km(highest) + '.');
    return updateCar({ odometer }, { finish() { closeSheet(); toast('Пробег обновлён'); } });
  }

  function attributeDetails(fields) {
    if (!fields.length) return '';
    return '<dl class="detail-attributes">' + fields.map(({ label, value }) =>
      '<div><dt>' + escape(label) + '</dt><dd>' + escape(value) + '</dd></div>'
    ).join('') + '</dl>';
  }

  function details(entry, serviceId) {
    const knownMileage = entry.mileage !== null;
    const body = '<dl class="detail-data' + (knownMileage ? '' : ' without-mileage') + '"><div><dt>Дата</dt><dd>'
      + escape(D.longDate(entry.date)) + '</dd></div>'
      + (knownMileage ? '<div><dt>Пробег</dt><dd>' + escape(D.km(entry.mileage)) + '</dd></div>' : '')
      + '<div><dt>Сумма</dt><dd>' + escape(D.money(entry.cents)) + '</dd></div></dl>'
      + attributeDetails(D.entryAttributes(entry, serviceId))
      + (entry.note ? '<p class="detail-note">' + escape(entry.note) + '</p>' : '');
    const edit = actionButton('Изменить запись', 'edit', entry.id, serviceId ? 'text-button' : 'primary');
    let actions = edit + actionButton('Удалить запись', 'delete', entry.id, 'text-button danger');
    const item = categoryFor(serviceId ?? entry.category);
    if (serviceId) {
      const addLabel = item.custom || serviceId === 'throttle' || serviceId === 'overhaul' ? 'Добавить работу' : 'Добавить замену';
      actions = actionButton(addLabel, 'new', serviceId) + edit;
      actions += categoryActions(item);
    }
    openSheet(item.name, body + '<div class="sheet-content-actions">' + actions + '</div>');
  }

  function serviceDetail(id) {
    const car = currentCar();
    const item = categoryFor(id);
    const latest = sortedEntries().find(entry => D.tracks(entry.category, id));
    if (latest) return details(latest, id);
    if (id === 'overhaul') {
      const status = car.overhaulNotDone ? 'Не делался' : 'Нет данных';
      const mark = car.overhaulNotDone ? 'Сбросить отметку' : 'Отметить «Не делался»';
      return openSheet(item.name, attributeDetails([{ label: 'Статус', value: status }]) + formError
        + '<div class="sheet-content-actions">' + actionButton('Записать капремонт', 'new', id)
        + actionButton(mark, 'overhaul-status', '', 'text-button') + categoryActions(item) + '</div>');
    }
    const label = item.custom ? 'Добавить работу' : (id === 'throttle' ? 'Добавить чистку' : 'Добавить замену');
    openSheet(item.name, '<p class="sheet-copy">Здесь появится пробег последней работы.</p>'
      + '<div class="sheet-content-actions">' + actionButton(label, 'new', id)
      + categoryActions(item) + '</div>');
  }

  function categoryActions(item) {
    const edit = item.custom ? actionButton('Переименовать категорию', 'edit-category', item.id, 'text-button') : '';
    return edit + actionButton('Удалить категорию', 'delete-category', item.id, 'text-button danger');
  }

  function showCustomCategories() {
    closeSheet();
    const group = serviceList.querySelector('[data-service-group="other"]');
    expandedGroups.add('other');
    group.open = true;
    group.scrollIntoView({ block: 'nearest' });
  }

  function categoryForm(item) {
    openSheet(item ? 'Переименовать категорию' : 'Новая категория',
      '<form id="category-form" data-id="' + (item?.id ?? '') + '" novalidate><div class="fields">'
      + '<label>Название категории<input name="name" maxlength="80" placeholder="Например, замена щёток" value="'
      + escape(item?.name ?? '') + '"></label></div>' + formError
      + '<div class="sheet-content-actions">' + primary('Сохранить')
      + actionButton('К категориям', 'custom-categories', '', 'text-button') + '</div></form>');
  }

  function saveCategory(form) {
    const name = new FormData(form).get('name').trim().replace(/\s+/g, ' ');
    if (!name) return showError('Введи название категории.');
    const car = currentCar();
    const id = form.dataset.id || 'custom-' + newId();
    const key = D.categoryKey(name);
    if (D.categoriesFor(car).some(item => item.id !== id && D.categoryKey(item.name) === key)) {
      return showError('Такая категория уже есть.');
    }
    const item = { id, name };
    const customCategories = form.dataset.id
      ? car.customCategories.map(category => category.id === id ? item : category)
      : [...car.customCategories, item];
    return updateCar({ customCategories }, { finish() { serviceDetail(id); } });
  }

  function confirmCategoryDelete(id) {
    const item = categoryFor(id);
    openSheet('Удалить категорию?', '<p class="sheet-copy">' + escape(item.name)
      + '. Записи останутся в истории.</p>' + formError
      + '<div class="sheet-content-actions">' + actionButton('Удалить', 'remove-category', id, 'text-button danger')
      + actionButton('Отмена', 'close', '', 'text-button') + '</div>');
  }

  function showRemovedCategories() {
    const items = currentCar().removedCategories.map(id => categoryFor(id));
    if (!items.length) return closeSheet();
    const rows = items.map(item => row({ ...item, value: 'Восстановить', action: 'restore-category' })).join('');
    openSheet('Удалённые категории', '<div class="group removed-category-list">' + rows + '</div>' + formError);
  }

  function confirmDelete(entry) {
    openSheet('Удалить запись?', '<p class="sheet-copy">' + escape(categoryFor(entry.category).name) + ' · '
      + escape(D.longDate(entry.date)) + ' · ' + escape(D.money(entry.cents)) + '</p>' + formError
      + '<div class="sheet-content-actions">' + actionButton('Удалить', 'remove', entry.id, 'text-button danger')
      + actionButton('Отмена', 'record', entry.id, 'text-button') + '</div>');
  }

  function picker(title, choices, selected, action) {
    openSheet(title, '<div class="picker-list">' + choices.map(([id, name, swatch, note]) =>
      '<button class="row picker-row" type="button" data-action="' + action + '" data-id="' + escape(id)
      + '" aria-pressed="' + (id === selected) + '">' +
      (swatch ? '<span class="swatch" aria-hidden="true" style="--body-color:' + swatch + '"></span>' : '')
      + '<span class="label">' + escape(name) + (note ? '<span class="row-note">' + escape(note) + '</span>' : '') + '</span>'
      + (id === selected ? glyph('check') : '') + '</button>'
    ).join('') + '</div>' + formError);
  }

  function chooseCar() {
    picker('Мои машины', state.cars.map(car => [car.id, car.name, null, vehicleMeta(car)]), state.activeCarId, 'set-car');
  }

  function finishCarSwitch() {
    closeSheet();
    showTab('home');
  }

  function carForm(car) {
    openSheet(car ? 'Данные машины' : 'Добавить машину', '<form id="car-form" data-id="' + (car?.id ?? '')
      + '" novalidate><div class="fields">'
      + '<label>Название<input name="name" maxlength="80" placeholder="Например, Лада Веста" value="' + escape(car?.name ?? '') + '"></label>'
      + '<div class="field-pair"><label>Год выпуска<input name="year" inputmode="numeric" maxlength="4" placeholder="2020" value="'
      + (car?.year ?? '') + '"></label>'
      + '<label>Объём двигателя, л<input name="engine" inputmode="decimal" maxlength="7" placeholder="1,6" value="'
      + decimal(car?.engineMl, 1000) + '"></label></div>'
      + (car ? '' : '<label><span>Пробег, км ' + optionalLabel
        + '</span><input name="mileage" inputmode="numeric" maxlength="12" placeholder="125000"></label>')
      + '</div>' + formError + '<div class="sheet-content-actions">' + primary('Сохранить') + '</div></form>');
  }

  function saveCar(form) {
    const fields = new FormData(form);
    const name = fields.get('name').trim();
    const inputYear = fields.get('year').trim();
    const inputEngine = fields.get('engine').trim();
    const inputMileage = fields.get('mileage')?.trim() ?? '';
    const year = inputYear ? Number(inputYear) : null;
    const engineMl = D.parseLitres(inputEngine);
    const odometer = D.parseKm(inputMileage);
    if (!name) return showError('Введи название машины.');
    if (inputYear && !/^[1-9]\d{3}$/.test(inputYear)) return showError('Укажи год четырьмя цифрами.');
    if (inputEngine && engineMl === null) return showError('Введи объём двигателя в литрах, например 1,6.');
    if (inputMileage && odometer === null) return showError('Введи пробег целым числом в километрах.');
    if (form.dataset.id) {
      return updateCar({ name, year, engineMl }, { finish() { closeSheet(); toast('Данные машины обновлены'); } });
    }
    const car = D.emptyCar({ id: newId(), name, year, engineMl, odometer });
    return commit({ ...state, activeCarId: car.id, cars: [...state.cars, car] }, { finish: finishCarSwitch });
  }

  function showPlans() {
    const car = currentCar();
    const list = car.plans.map(plan => {
      const price = plan.cents === null ? '—' : '≈ ' + D.money(plan.cents);
      const content = '<div class="plan-row"><label class="plan-task"><input type="checkbox" data-plan="' + plan.id
        + '"' + (plan.done ? ' checked' : '') + '><span>' + escape(plan.title) + '</span></label>'
        + '<button class="plan-price" type="button" data-action="edit-plan" data-id="' + plan.id
        + '" aria-label="Изменить пункт «' + escape(plan.title) + '»"><span>' + escape(price) + '</span>' + glyph('edit') + '</button></div>';
      return swipeRow(content, 'delete-plan', plan.id, 'Удалить пункт «' + plan.title + '»');
    }).join('');
    openSheet('Планы', '<p class="sheet-copy">' + escape(car.name) + '</p>'
      + (list ? '<div class="plan-list">' + list + '</div>' : '<p class="sheet-copy">Добавь работу, которую хочешь запланировать.</p>')
      + formError + '<div class="sheet-content-actions">' + actionButton('Добавить пункт', 'add-plan') + '</div>');
  }

  function planForm(plan) {
    openSheet(plan ? 'Изменить пункт' : 'Добавить пункт', '<form id="plan-form" data-id="' + (plan?.id ?? '')
      + '" novalidate><div class="fields">'
      + '<label>Что сделать<input name="title" maxlength="120" placeholder="Например, заменить шины" value="' + escape(plan?.title ?? '') + '"></label>'
      + '<label><span>Примерная цена, ₽ ' + optionalLabel + '</span><input name="amount" inputmode="decimal" maxlength="15" placeholder="0,00" value="'
      + decimal(plan?.cents, 100) + '"></label></div>' + formError
      + '<div class="sheet-content-actions">' + primary('Сохранить')
      + actionButton('К списку', 'plans', '', 'text-button')
      + (plan ? actionButton('Удалить пункт', 'delete-plan', plan.id, 'text-button danger') : '') + '</div></form>');
  }

  function savePlan(form) {
    const fields = new FormData(form);
    const title = fields.get('title').trim();
    const amount = fields.get('amount').trim();
    const cents = D.parseAmount(amount);
    if (!title) return showError('Напиши, что нужно сделать.');
    if (amount && cents === null) return showError('Введи примерную цену в рублях.');
    const plans = currentCar().plans;
    const previous = plans.find(plan => plan.id === form.dataset.id);
    const item = { id: previous?.id ?? newId(), title, cents, done: previous?.done ?? false };
    const updated = previous ? plans.map(plan => plan.id === item.id ? item : plan) : [...plans, item];
    return updateCar({ plans: updated }, { finish: showPlans });
  }

  async function togglePlan(box) {
    const plans = currentCar().plans;
    const selected = plans.find(plan => plan.id === box.dataset.plan);
    if (!selected) return;
    const done = box.checked;
    const checkboxes = sheet.querySelectorAll('input[data-plan]');
    for (const checkbox of checkboxes) checkbox.disabled = true;
    const saved = await updateCar({ plans: plans.map(plan => plan.id === selected.id ? { ...plan, done } : plan) });
    box.checked = saved ? done : selected.done;
    for (const checkbox of checkboxes) checkbox.disabled = false;
  }

  function confirmPlanDelete(plan) {
    openSheet('Удалить пункт?', '<p class="sheet-copy">' + escape(plan.title) + '</p>' + formError
      + '<div class="sheet-content-actions">' + actionButton('Удалить', 'remove-plan', plan.id, 'text-button danger')
      + actionButton('К списку', 'plans', '', 'text-button') + '</div>');
  }

  async function exportBackup() {
    if (unreadable) return toast('Данные не удалось прочитать. Открой ранее сохранённую копию.');
    const contents = JSON.stringify(state);
    const name = 'Garage-' + D.today() + '.json';
    if (channel) {
      try {
        await send('export', { contents, name });
      } catch {
        toast('Не удалось подготовить резервную копию.');
      }
      return;
    }
    const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.download = name;
    anchor.href = url;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  importFile.addEventListener('change', async () => {
    const file = importFile.files[0];
    importFile.value = '';
    if (!file) return;
    if (file.size > maxBytes) return toast('Копия слишком большая.');
    try {
      pendingImport = D.validate(JSON.parse(await file.text()));
      const { cars } = pendingImport;
      const entries = cars.reduce((count, car) => count + car.entries.length, 0);
      const plans = cars.reduce((count, car) => count + car.plans.length, 0);
      openSheet('Восстановить копию?', attributeDetails([
        { label: 'Машины', value: cars.length }, { label: 'Записи', value: entries }, { label: 'Пункты планов', value: plans },
      ]) + '<p class="sheet-copy">Восстановление заменит текущий гараж и настройки.</p>' + formError
        + '<div class="sheet-content-actions">' + actionButton('Восстановить', 'restore') + '</div>');
    } catch {
      pendingImport = null;
      toast('Не удалось прочитать резервную копию Garage.');
    }
  });

  const withRecord = action => id => {
    const entry = currentCar().entries.find(item => item.id === id);
    if (entry) return action(entry);
  };

  const withPlan = action => id => {
    const plan = currentCar().plans.find(item => item.id === id);
    if (plan) return action(plan);
  };

  function chooseFilter() {
    const car = currentCar();
    const activeCategories = new Set(car.entries.map(entry => entry.category));
    const removed = new Set(car.removedCategories);
    const categories = D.categoriesFor(car).filter(item => {
      if (!item.legacy && !removed.has(item.id)) return true;
      return [...activeCategories].some(id => D.tracks(id, item.id));
    });
    picker('Категории', [['', 'Все категории'], ...categories.map(item => [item.id, item.name])], filter, 'set-filter');
  }

  const handlers = {
    new: id => entryForm(id || 'fuel'),
    odometer: odometerForm,
    'service-detail': serviceDetail,
    'custom-categories': showCustomCategories,
    'add-category': () => categoryForm(),
    'edit-category': id => categoryForm(categoryFor(id)),
    'delete-category': confirmCategoryDelete,
    'remove-category': id => updateCar({ removedCategories: [...currentCar().removedCategories, id] },
      { finish() { closeSheet(); toast('Категория удалена'); } }),
    'removed-categories': showRemovedCategories,
    'restore-category': id => updateCar({ removedCategories: currentCar().removedCategories.filter(value => value !== id) },
      { finish: showRemovedCategories }),
    'overhaul-status': () => updateCar({ overhaulNotDone: !currentCar().overhaulNotDone }, { finish() { serviceDetail('overhaul'); } }),
    record: withRecord(entry => details(entry)),
    edit: withRecord(entry => entryForm(entry.category, entry)),
    delete: withRecord(confirmDelete),
    remove: withRecord(entry => updateCar({ entries: currentCar().entries.filter(item => item.id !== entry.id) },
      { finish() { closeSheet(); toast('Запись удалена'); } })),
    'choose-car': chooseCar,
    'add-car': () => carForm(),
    'edit-car': () => carForm(currentCar()),
    'set-car': id => {
      if (id === state.activeCarId) return finishCarSwitch();
      return commit({ ...state, activeCarId: id }, { finish: finishCarSwitch });
    },
    plans: showPlans,
    'add-plan': () => planForm(),
    'edit-plan': withPlan(planForm),
    'delete-plan': withPlan(confirmPlanDelete),
    'remove-plan': withPlan(plan => updateCar({ plans: currentCar().plans.filter(item => item.id !== plan.id) }, { finish: showPlans })),
    theme: () => picker('Тема', Object.entries(D.themes), state.theme, 'set-theme'),
    color: () => picker('Цвет кузова', Object.entries(D.colors).map(([id, color]) => [id, color.name, color.swatch]), currentCar().color, 'set-color'),
    'set-theme': id => commit({ ...state, theme: id }, { finish: closeSheet }),
    'set-color': id => updateCar({ color: id }, { finish: closeSheet }),
    filter: chooseFilter,
    'set-filter': id => {
      filter = id;
      renderHistory(sortedEntries());
      closeSheet();
    },
    'clear-filter': () => handlers['set-filter'](''),
    close: closeSheet,
    export: exportBackup,
    import: () => importFile.click(),
    restore: () => {
      if (!pendingImport) return;
      return commit(pendingImport, { restore: true, finish() {
        pendingImport = null;
        closeSheet();
        toast('Данные восстановлены');
      } });
    },
  };

  document.addEventListener('click', event => {
    const tab = event.target.closest('[data-tab]');
    if (tab) showTab(tab.dataset.tab);
    const button = event.target.closest('[data-action]');
    if (button && !saving) handlers[button.dataset.action]?.(button.dataset.id);
  });
  document.addEventListener('submit', event => {
    event.preventDefault();
    if (saving) return;
    if (event.target.id === 'record-form') saveEntry(event.target);
    if (event.target.id === 'odometer-form') saveOdometer(event.target);
    if (event.target.id === 'car-form') saveCar(event.target);
    if (event.target.id === 'plan-form') savePlan(event.target);
    if (event.target.id === 'category-form') saveCategory(event.target);
  });
  serviceList.addEventListener('toggle', event => {
    const group = event.target;
    const id = group.dataset.serviceGroup;
    if (!id || !group.isConnected) return;
    if (group.open) expandedGroups.add(id);
    else expandedGroups.delete(id);
  }, true);
  sheet.addEventListener('change', event => {
    if (event.target.matches('input[data-plan]')) togglePlan(event.target);
  });
  sheet.addEventListener('cancel', event => {
    if (saving) event.preventDefault();
  });
  sheet.addEventListener('click', event => {
    if (event.target === sheet) closeSheet();
  });
  sheet.addEventListener('close', () => {
    if (sheet.open) return;
    if (returnFocus?.isConnected && !returnFocus.closest('[inert], [aria-hidden="true"]')) returnFocus.focus({ preventScroll: true });
    else document.querySelector('[aria-current="page"]')?.focus({ preventScroll: true });
    returnFocus = null;
    pendingImport = null;
  });
  resetCar.addEventListener('click', () => viewer?.reset());

  function updateViewport() {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    root.style.setProperty('--visual-height', viewport.height + 'px');
    root.style.setProperty('--keyboard', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px');
  }
  window.visualViewport?.addEventListener('resize', updateViewport);
  window.visualViewport?.addEventListener('scroll', updateViewport);

  function refreshDate() {
    renderTotals();
    window.clearTimeout(midnightTimer);
    const next = new Date();
    next.setHours(24, 0, 1, 0);
    midnightTimer = window.setTimeout(refreshDate, Math.max(500, next.getTime() - Date.now()));
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshDate();
  });
  window.addEventListener('pageshow', refreshDate);

  applyPreferences();
  render();
  updateViewport();
  refreshDate();
})();
