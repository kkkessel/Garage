(function () {
  'use strict';

  const brand = { key: 'brand', label: 'Марка', placeholder: 'Производитель' };
  const filterFields = [brand, { key: 'article', label: 'Артикул', placeholder: 'Номер детали' }];
  const volume = { key: 'volumeMl', label: 'Объём, л', placeholder: '3,5', type: 'litres' };
  const categories = [
    { id: 'fuel', name: 'Топливо', icon: 'fuel', tone: 'warm' },
    { id: 'oil', name: 'Масло двигателя', icon: 'oil', tone: 'warm', service: true, fields: [brand, volume] },
    { id: 'filter-air', name: 'Воздушный фильтр', icon: 'air-filter', tone: 'teal', service: true, fields: filterFields },
    { id: 'filter-cabin', name: 'Салонный фильтр', icon: 'cabin-filter', tone: 'teal', service: true, fields: filterFields },
    { id: 'filter-fuel', name: 'Топливный фильтр', icon: 'fuel-filter', tone: 'warm', service: true, fields: filterFields },
    { id: 'timing', name: 'Ремень ГРМ', icon: 'timing', tone: 'blue', service: true, fields: [brand] },
    { id: 'brakes-front', name: 'Передние тормоза', icon: 'front-brake', tone: 'purple', service: true, fields: [brand] },
    { id: 'brakes-rear', name: 'Задние тормоза', icon: 'rear-brake', tone: 'purple', service: true, fields: [brand] },
    {
      id: 'brakes-both', name: 'Передние и задние тормоза', icon: 'brake', tone: 'purple',
      tracks: ['brakes-front', 'brakes-rear'],
      fields: [
        { ...brand, key: 'frontBrand', label: 'Марка передних', forService: 'brakes-front' },
        { ...brand, key: 'rearBrand', label: 'Марка задних', forService: 'brakes-rear' },
      ],
    },
    { id: 'tires', name: 'Шины', icon: 'tire', tone: 'blue', service: true,
      fields: [brand, { key: 'size', label: 'Размер', placeholder: '185/65 R14' }] },
    { id: 'coolant', name: 'Антифриз', icon: 'coolant', tone: 'teal', service: true, fields: [brand, volume] },
    { id: 'plugs', name: 'Свечи зажигания', icon: 'plug', tone: 'warm', service: true, fields: filterFields },
    { id: 'gearbox', name: 'Масло коробки', icon: 'gear', tone: 'purple', service: true, fields: [brand] },
    { id: 'battery', name: 'Аккумулятор', icon: 'battery', tone: 'blue', service: true, fields: [brand] },
    { id: 'throttle', name: 'Чистка дроссельной заслонки', icon: 'throttle', tone: 'teal', service: true,
      fields: [{ key: 'cleaner', label: 'Средство для чистки', placeholder: 'Название средства' }] },
    { id: 'overhaul', name: 'Капитальный ремонт двигателя', icon: 'engine', tone: 'blue', service: true, optionalMileage: true },
    { id: 'parts', name: 'Запчасти', icon: 'parts', tone: 'purple' },
    { id: 'repair', name: 'Ремонт', icon: 'wrench', tone: 'blue' },
    { id: 'wash', name: 'Мойка', icon: 'fluid', tone: 'teal' },
    { id: 'parking', name: 'Парковка и платные дороги', icon: 'parking', tone: 'blue' },
    { id: 'insurance', name: 'Страховка и налог', icon: 'shield', tone: 'purple' },
    { id: 'other', name: 'Прочее', icon: 'dots', tone: 'blue' },
    { id: 'filters', name: 'Фильтры', icon: 'filter', tone: 'teal', legacy: true },
    { id: 'brakes', name: 'Тормоза', icon: 'brake', tone: 'purple', legacy: true },
  ];

  const themes = { system: 'Как на iPhone', light: 'Светлая', dark: 'Тёмная' };
  const colors = {
    sochi: { name: 'Сочи 360', swatch: '#697571', rgb: [0.345, 0.396, 0.375] },
    graphite: { name: 'Графит', swatch: '#5b687d', rgb: [0.30, 0.35, 0.44] },
    silver: { name: 'Серебро', swatch: '#aeb8c9', rgb: [0.58, 0.63, 0.71] },
    pearl: { name: 'Белый', swatch: '#f0f0ee', rgb: [0.86, 0.86, 0.84] },
    burgundy: { name: 'Бордовый', swatch: '#852e45', rgb: [0.45, 0.11, 0.17] },
  };
  const serviceGroups = [
    { id: 'engine', name: 'Двигатель', categories: ['oil', 'timing', 'plugs', 'throttle', 'overhaul'] },
    { id: 'consumables', name: 'Расходные детали', categories: ['filter-air', 'filter-cabin', 'filter-fuel'] },
    { id: 'brakes-wheels', name: 'Тормоза и колёса', categories: ['brakes-front', 'brakes-rear', 'tires'] },
    { id: 'fluids', name: 'Трансмиссия и охлаждение', categories: ['gearbox', 'coolant'] },
    { id: 'electric', name: 'Электрика', categories: ['battery'] },
    { id: 'other', name: 'Прочее' },
  ];

  const prioraId = 'priora-2007';
  const emptyCar = ({ id, name, year = null, engineMl = null, odometer = null }) => ({
    id, name, year, engineMl, odometer, color: 'sochi', overhaulNotDone: false,
    entries: [], plans: [], customCategories: [], removedCategories: [],
  });
  const priora = () => emptyCar({ id: prioraId, name: 'Лада Приора', year: 2007, engineMl: 1600 });
  const emptyState = () => ({ version: 4, theme: 'system', activeCarId: prioraId, cars: [priora()] });
  const activeCar = state => state.cars.find(car => car.id === state.activeCarId);
  const hasModel = car => car.id === prioraId;
  const MAX_KM = 9_999_999;
  const MAX_AMOUNT = 99_999_999_999;
  const MAX_VOLUME = 999_999;
  const integer = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
  const withCents = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const volumeFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 });
  const dateLong = new Intl.DateTimeFormat('ru-RU', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const dateShort = new Intl.DateTimeFormat('ru-RU', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const monthLong = new Intl.DateTimeFormat('ru-RU', { year: 'numeric', month: 'long', timeZone: 'UTC' });
  const categoryMap = new Map(categories.map(item => [item.id, item]));
  const categoryKey = name => name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru-RU');
  const customDefinition = item => ({ ...item, icon: 'category-tag', tone: 'blue', service: true, custom: true });
  const categoriesFor = car => [...categories, ...car.customCategories.map(customDefinition)];
  function category(id, car) {
    const builtin = categoryMap.get(id);
    if (builtin) return builtin;
    const custom = car?.customCategories.find(item => item.id === id);
    return custom ? customDefinition(custom) : undefined;
  }
  const own = (map, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(map, key);
  const km = value => integer.format(value) + '\u00a0км';
  const litres = value => volumeFormat.format(value / 1000) + '\u00a0л';

  function money(cents) {
    return (cents % 100 ? withCents : integer).format(cents / 100) + '\u00a0₽';
  }

  function today(now = new Date()) {
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return [now.getFullYear(), month, day].join('-');
  }

  function utcDate(date) {
    return new Date(date + 'T12:00:00Z');
  }

  function validDate(date) {
    return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
      && !Number.isNaN(utcDate(date).getTime()) && utcDate(date).toISOString().slice(0, 10) === date;
  }

  function parseAmount(input) {
    const value = input.trim().replace(/[\u0020\u00a0\u202f]/g, '').replace(',', '.');
    if (!/^\d{1,9}(?:\.\d{1,2})?$/.test(value)) return null;
    const [rubles, cents = ''] = value.split('.');
    return Number(rubles) * 100 + Number(cents.padEnd(2, '0'));
  }

  function parseLitres(input) {
    const value = input.trim().replace(',', '.');
    if (!/^\d{1,3}(?:\.\d{1,3})?$/.test(value)) return null;
    const [litres, millilitres = ''] = value.split('.');
    return Number(litres) * 1000 + Number(millilitres.padEnd(3, '0')) || null;
  }

  function parseKm(input) {
    const value = input.trim().replace(/[\u0020\u00a0\u202f]/g, '');
    return /^\d{1,7}$/.test(value) ? Number(value) : null;
  }

  function highestMileage(entries) {
    return entries.reduce((highest, entry) =>
      entry.mileage === null ? highest : Math.max(highest ?? -1, entry.mileage), null);
  }

  function mileage(car) {
    const measured = highestMileage(car.entries);
    if (car.odometer === null) return measured;
    return Math.max(car.odometer, measured ?? 0);
  }

  function newestFirst(a, b) {
    return b.date.localeCompare(a.date) || (b.mileage ?? -1) - (a.mileage ?? -1)
      || b.created - a.created || b.id.localeCompare(a.id);
  }

  function totals(entries, date = today()) {
    const year = date.slice(0, 4);
    const month = date.slice(0, 7);
    let monthly = 0;
    let yearly = 0;
    for (const entry of entries) {
      if (entry.date > date || !entry.date.startsWith(year)) continue;
      yearly += entry.cents;
      if (entry.date.startsWith(month)) monthly += entry.cents;
    }
    return { monthly, yearly };
  }

  function tracks(categoryId, serviceId) {
    return categoryId === serviceId || Boolean(category(categoryId)?.tracks?.includes(serviceId));
  }

  function entryAttributes(entry, serviceId) {
    const fields = category(entry.category)?.fields ?? [];
    return fields.filter(field =>
      Object.prototype.hasOwnProperty.call(entry.attributes, field.key)
      && (!serviceId || !field.forService || field.forService === serviceId)
    ).map(field => ({
      label: field.label,
      value: field.type === 'litres' ? litres(entry.attributes[field.key]) : entry.attributes[field.key],
    }));
  }

  const boundedInt = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  const optionalInt = (value, min, max) => value === null || boundedInt(value, min, max);
  const shortText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  const validId = id => typeof id === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(id);
  const identifier = (record, ids) => {
    if (!record || !validId(record.id) || ids.has(record.id)) throw new Error('В копии есть повреждённые или повторяющиеся данные.');
    ids.add(record.id);
  };

  function cleanAttributes(raw, fields = []) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('В копии есть повреждённые параметры обслуживания.');
    const attributes = {};
    for (const { key, type } of fields) {
      if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
      const value = raw[key];
      const valid = type === 'litres' ? boundedInt(value, 1, MAX_VOLUME) : shortText(value, 100);
      if (!valid) throw new Error('В копии есть повреждённые параметры обслуживания.');
      attributes[key] = value;
    }
    return attributes;
  }

  function cleanEntry(entry, ids, customCategories) {
    identifier(entry, ids);
    const item = category(entry.category) ?? customCategories.get(entry.category);
    if (!item || !validDate(entry.date)
        || !(boundedInt(entry.mileage, 0, MAX_KM) || (item.optionalMileage && entry.mileage === null))
        || !boundedInt(entry.cents, 0, MAX_AMOUNT)
        || typeof entry.note !== 'string' || entry.note.length > 500
        || !boundedInt(entry.created, 0, Number.MAX_SAFE_INTEGER)) {
      throw new Error('В копии есть повреждённая запись.');
    }
    const { id, category: categoryId, date, mileage, cents, note, created } = entry;
    return { id, category: categoryId, date, mileage, cents, note, created, attributes: cleanAttributes(entry.attributes, item.fields) };
  }

  function cleanPlan(plan, ids) {
    identifier(plan, ids);
    if (!shortText(plan.title, 120) || !optionalInt(plan.cents, 0, MAX_AMOUNT) || typeof plan.done !== 'boolean') {
      throw new Error('В копии есть повреждённый пункт плана.');
    }
    const { id, title, cents, done } = plan;
    return { id, title, cents, done };
  }

  function cleanCategories(items) {
    const names = new Set(categories.map(item => categoryKey(item.name)));
    const ids = new Set();
    return items.map(item => {
      identifier(item, ids);
      if (!item.id.startsWith('custom-') || !shortText(item.name, 80)) {
        throw new Error('В копии есть повреждённая категория.');
      }
      const { id, name } = item;
      const key = categoryKey(name);
      if (names.has(key)) throw new Error('В копии есть повторяющаяся категория.');
      names.add(key);
      return { id, name: name.trim() };
    });
  }

  function cleanCar(car, ids) {
    identifier(car, ids);
    if (!shortText(car.name, 80) || !optionalInt(car.year, 1000, 9999)
        || !optionalInt(car.engineMl, 1, MAX_VOLUME) || !optionalInt(car.odometer, 0, MAX_KM)
        || !own(colors, car.color) || typeof car.overhaulNotDone !== 'boolean'
        || !Array.isArray(car.customCategories)
        || !Array.isArray(car.removedCategories)
        || !Array.isArray(car.entries) || car.entries.length > 10_000
        || !Array.isArray(car.plans) || car.plans.length > 10_000) {
      throw new Error('В копии есть повреждённые данные машины.');
    }
    const entryIds = new Set();
    const planIds = new Set();
    const customCategories = cleanCategories(car.customCategories);
    const customMap = new Map(customCategories.map(item => [item.id, item]));
    const removedCategories = [...new Set(car.removedCategories)];
    if (removedCategories.some(id => !categoryMap.get(id)?.service && !customMap.has(id))) {
      throw new Error('В копии есть неизвестная удалённая категория.');
    }
    const entries = car.entries.map(entry => cleanEntry(entry, entryIds, customMap));
    const plans = car.plans.map(plan => cleanPlan(plan, planIds));
    const { id, name, year, engineMl, odometer, color } = car;
    const overhaulNotDone = car.overhaulNotDone && !entries.some(entry => entry.category === 'overhaul');
    return { id, name, year, engineMl, odometer, color, overhaulNotDone, entries, plans, customCategories, removedCategories };
  }

  function migrate(raw) {
    if ((raw?.version === 2 || raw?.version === 3) && Array.isArray(raw.cars)) {
      const cars = raw.cars.map(car => car && ({
        ...car, color: car.id === prioraId ? 'sochi' : car.color,
        customCategories: raw.version === 2 ? [] : car.customCategories, removedCategories: [],
      }));
      return { ...raw, version: 4, cars };
    }
    if (raw?.version !== 1 || !Array.isArray(raw.entries) || raw.entries.length > 10_000) return raw;
    const car = {
      ...priora(), odometer: raw.odometer,
      entries: raw.entries.map(entry => entry && ({ ...entry, attributes: {} })),
    };
    return { version: 4, theme: raw.theme, activeCarId: prioraId, cars: [car] };
  }

  function validate(input) {
    const raw = migrate(input);
    if (!raw || raw.version !== 4 || !own(themes, raw.theme) || !Array.isArray(raw.cars) || !raw.cars.length) {
      throw new Error('Не удалось прочитать данные Garage.');
    }
    const ids = new Set();
    const cars = raw.cars.map(car => cleanCar(car, ids));
    if (!ids.has(raw.activeCarId)) throw new Error('Не удалось найти выбранную машину.');
    return { version: 4, theme: raw.theme, activeCarId: raw.activeCarId, cars };
  }

  const GarageData = {
    storageKey: 'garage.v1', categories, category, categoryKey, categoriesFor, serviceGroups,
    themes, colors, emptyState, emptyCar, activeCar, hasModel, validate,
    km, money, litres, today, validDate, parseAmount, parseLitres, parseKm, mileage, highestMileage,
    newestFirst, totals, tracks, entryAttributes,
    shortDate: value => dateShort.format(utcDate(value)),
    longDate: value => dateLong.format(utcDate(value)),
    monthLabel(value) {
      const label = monthLong.format(utcDate(value + '-01')).replace(/\s*г\.$/, '');
      return label.charAt(0).toUpperCase() + label.slice(1);
    },
  };

  if (typeof module !== 'undefined') module.exports = GarageData;
  else window.GarageData = GarageData;
})();
