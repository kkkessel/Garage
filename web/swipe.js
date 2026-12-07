(function () {
  'use strict';

  let gesture;
  let opened;
  let blockedClick;

  function moveRow(row, offset) {
    row.style.setProperty('--swipe-x', offset + 'px');
  }

  function settle(row, reveal) {
    const action = row.querySelector('.swipe-delete');
    row.classList.remove('swipe-dragging');
    row.classList.toggle('swipe-open', reveal);
    moveRow(row, reveal ? -action.offsetWidth : 0);
    action.tabIndex = reveal ? 0 : -1;
    action.setAttribute('aria-hidden', String(!reveal));
    if (reveal) opened = row;
    else if (opened === row) opened = null;
  }

  function close() {
    if (gesture) {
      settle(gesture.row, false);
      gesture = null;
    }
    if (opened) settle(opened, false);
  }

  document.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || !event.target.closest) return;
    blockedClick = null;
    const front = event.target.closest('.swipe-front');
    const row = front?.parentElement;
    if (opened && opened !== row && !opened.contains(event.target)) settle(opened, false);
    if (!row) return;
    const width = row.querySelector('.swipe-delete').offsetWidth;
    gesture = {
      id: event.pointerId, row, front, width, x: event.clientX, y: event.clientY,
      from: opened === row ? -width : 0, offset: 0, dragging: false,
    };
  });

  document.addEventListener('pointermove', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 9) return;
      if (Math.abs(dy) >= Math.abs(dx) || (dx > 0 && gesture.from === 0)) {
        gesture = null;
        return;
      }
      gesture.dragging = true;
      gesture.row.classList.add('swipe-dragging');
      gesture.front.setPointerCapture(event.pointerId);
    }
    gesture.offset = Math.max(-gesture.width, Math.min(0, gesture.from + dx));
    moveRow(gesture.row, gesture.offset);
  });

  function end(event) {
    if (gesture?.id !== event.pointerId) return;
    if (event.type === 'lostpointercapture' && event.target !== gesture.front) return;
    const current = gesture;
    gesture = null;
    if (!current.dragging) return;
    const finished = event.type === 'pointerup';
    const reveal = finished ? current.offset <= -current.width * .42 : current.from < 0;
    settle(current.row, reveal);
    if (finished) blockedClick = { row: current.row, until: performance.now() + 400 };
  }

  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(type, end);

  document.addEventListener('click', event => {
    if (blockedClick && performance.now() < blockedClick.until && blockedClick.row.contains(event.target)) {
      blockedClick = null;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    const front = event.target.closest?.('.swipe-front');
    if (opened && front?.parentElement === opened) {
      settle(opened, false);
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && opened) {
      close();
      event.preventDefault();
    }
  });

  window.GarageSwipe = { close };
})();
