// ==UserScript==
// @name         YouTube - Hover Watch Later Button
// @namespace    https://ikeman2003.com/
// @version      1.0.0
// @description  Brings back the Watch Later button on thumbnail hover. Click to add, click again to remove.
// @author       ikeman2003
// @match        https://www.youtube.com/*
// @grant        none
// @run-at       document-idle
// @icon         https://www.google.com/s2/favicons?sz=64&domain=youtube.com
// @homepageURL  https://github.com/ikeman2003/UserscriptRepo/main/
// @updateURL    https://raw.githubusercontent.com/ikeman2003/UserscriptRepo/main/Userscripts/YouTube/youtube-hover-watch-later.user.js
// @downloadURL  https://raw.githubusercontent.com/ikeman2003/UserscriptRepo/main/Userscripts/YouTube/youtube-hover-watch-later.user.js
// ==/UserScript==

(() => {
  'use strict';

  // ---------- Settings ----------
  const CORNER = 'top-left';   // 'top-left' or 'top-right' (the right side is busy with mute/CC now)
  const OFFSET = 8;            // px from the thumbnail edge
  const SIZE = 32;             // button size in px
  const DEBUG = false;

  const log = (...a) => DEBUG && console.log('[HoverWL]', ...a);

  // Elements that count as "one video card"
  const CARD_SELECTOR = [
    'yt-lockup-view-model',
    'ytd-rich-item-renderer',
    'ytd-video-renderer',
    'ytd-compact-video-renderer',
    'ytd-grid-video-renderer',
    'ytd-playlist-video-renderer',
    'ytd-playlist-panel-video-renderer',
  ].join(',');

  // The thumbnail link inside a card
  const THUMB_SELECTOR = [
    'a.yt-lockup-view-model__content-image',
    'a.yt-lockup-view-model-wiz__content-image',
    'a#thumbnail',
    'a[href*="/watch?v="]:has(img)',
  ].join(',');

  // The inline hover-preview player that sits on top of the thumbnail
  const PREVIEW_SELECTOR = 'ytd-video-preview, #video-preview, #inline-preview-player';

  const added = new Set(); // video IDs added this session

  // ---------- Button (built with DOM APIs; YouTube blocks innerHTML via Trusted Types) ----------
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7Z',
    check: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2Z',
    busy:  'M12 4V1L8 5l4 4V6a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8Z',
    error: 'M11 15h2v2h-2v-2Zm0-8h2v6h-2V7Zm1-5a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z',
  };

  const btn = document.createElement('button');
  btn.id = 'hover-wl-btn';
  btn.type = 'button';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('fill', 'currentColor');
  svg.appendChild(path);
  btn.appendChild(svg);

  Object.assign(btn.style, {
    position: 'fixed',
    zIndex: '2147483000',
    width: SIZE + 'px',
    height: SIZE + 'px',
    display: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '0',
    border: 'none',
    borderRadius: '50%',
    background: 'rgba(0,0,0,0.7)',
    color: '#fff',
    cursor: 'pointer',
    transition: 'background 0.15s',
  });
  btn.addEventListener('mouseenter', () => (btn.style.background = 'rgba(0,0,0,0.9)'));
  btn.addEventListener('mouseleave', () => (btn.style.background = 'rgba(0,0,0,0.7)'));

  function setIcon(name, title) {
    path.setAttribute('d', ICONS[name]);
    btn.title = title;
    btn.setAttribute('aria-label', title);
  }

  function refreshIcon() {
    if (current.id && added.has(current.id)) setIcon('check', 'Remove from Watch later');
    else setIcon('clock', 'Save to Watch later');
  }

  (document.body || document.documentElement).appendChild(btn);

  // ---------- Hover tracking ----------
  const current = { card: null, thumb: null, id: null };
  let busy = false;

  function getVideoId(thumb) {
    const href = thumb?.getAttribute('href') || '';
    const m = href.match(/[?&]v=([\w-]{11})/) || href.match(/\/shorts\/([\w-]{11})/);
    return m ? m[1] : null;
  }

  function place() {
    if (!current.thumb) return;
    const r = current.thumb.getBoundingClientRect();
    if (!r.width || !r.height) return hide();
    btn.style.top = r.top + OFFSET + 'px';
    btn.style.left = (CORNER === 'top-right' ? r.right - SIZE - OFFSET : r.left + OFFSET) + 'px';
  }

  function show(card, thumb, id) {
    const changed = id !== current.id;
    Object.assign(current, { card, thumb, id });
    if (changed && !busy) refreshIcon();
    place();
    btn.style.display = 'flex';
  }

  function hide() {
    if (busy) return;
    btn.style.display = 'none';
    Object.assign(current, { card: null, thumb: null, id: null });
  }

  const inside = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

  let pending = false;
  let lastEvent = null;
  document.addEventListener('mousemove', (e) => {
    lastEvent = e;
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      handleMove(lastEvent);
    });
  }, { passive: true });

  function handleMove(e) {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (btn.contains(t)) return; // over our button, keep it

    // Over the inline preview player: keep showing for the card we were on
    if (current.thumb && t.closest(PREVIEW_SELECTOR)) {
      if (inside(current.thumb.getBoundingClientRect(), e.clientX, e.clientY)) return place();
    }

    const card = t.closest(CARD_SELECTOR);
    const thumb = card?.querySelector(THUMB_SELECTOR);
    const id = getVideoId(thumb);
    if (thumb && id && inside(thumb.getBoundingClientRect(), e.clientX, e.clientY)) {
      show(card, thumb, id);
    } else if (current.thumb && inside(current.thumb.getBoundingClientRect(), e.clientX, e.clientY)) {
      place();
    } else {
      hide();
    }
  }

  window.addEventListener('scroll', () => current.thumb && place(), { passive: true, capture: true });
  window.addEventListener('resize', () => current.thumb && place(), { passive: true });
  document.addEventListener('yt-navigate-start', hide);

  // ---------- Method 1: YouTube's own API (no menu flicker) ----------
  function getCookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[.$?*|{}()[\]\\/+^]/g, '\\$&') + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }

  async function sha1Hex(str) {
    const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function authHeader() {
    const origin = 'https://www.youtube.com';
    const ts = Math.floor(Date.now() / 1000);
    const parts = [];
    const sets = [
      ['SAPISIDHASH', getCookie('SAPISID') || getCookie('__Secure-3PAPISID')],
      ['SAPISID1PHASH', getCookie('__Secure-1PAPISID')],
      ['SAPISID3PHASH', getCookie('__Secure-3PAPISID')],
    ];
    for (const [label, val] of sets) {
      if (val) parts.push(`${label} ${ts}_${await sha1Hex(`${ts} ${val} ${origin}`)}`);
    }
    if (!parts.length) throw new Error('Not signed in (no SAPISID cookie)');
    return parts.join(' ');
  }

  async function apiEdit(videoId, add) {
    const cfg = window.ytcfg;
    const context = cfg?.get?.('INNERTUBE_CONTEXT');
    if (!context) throw new Error('ytcfg not available');
    const key = cfg.get('INNERTUBE_API_KEY');

    const res = await fetch(`/youtubei/v1/browse/edit_playlist?prettyPrint=false${key ? '&key=' + key : ''}`, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: await authHeader(),
        'X-Origin': 'https://www.youtube.com',
        'X-Goog-AuthUser': String(cfg.get('SESSION_INDEX') ?? 0),
        'X-Youtube-Client-Name': String(cfg.get('INNERTUBE_CONTEXT_CLIENT_NAME') ?? 1),
        'X-Youtube-Client-Version': String(cfg.get('INNERTUBE_CLIENT_VERSION') ?? context.client?.clientVersion ?? ''),
      },
      body: JSON.stringify({
        context,
        playlistId: 'WL',
        actions: [add
          ? { action: 'ACTION_ADD_VIDEO', addedVideoId: videoId }
          : { action: 'ACTION_REMOVE_VIDEO_BY_VIDEO_ID', removedVideoId: videoId }],
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.status !== 'STATUS_SUCCEEDED') {
      throw new Error(`API said ${res.status} ${data.status || data.error?.message || ''}`);
    }
  }

  // ---------- Method 2 (fallback): click through the three-dots menu ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function menuAdd(card) {
    const menuBtn = card.querySelector(
      'button[aria-label="More actions"], button[aria-label="Action menu"], ytd-menu-renderer yt-icon-button button, ytd-menu-renderer button'
    );
    if (!menuBtn) throw new Error('Three-dots button not found');
    menuBtn.click();

    for (let i = 0; i < 20; i++) {
      await sleep(75);
      const items = document.querySelectorAll(
        'tp-yt-iron-dropdown:not([aria-hidden="true"]) ytd-menu-service-item-renderer, ' +
        'tp-yt-iron-dropdown:not([aria-hidden="true"]) yt-list-item-view-model, ' +
        'yt-sheet-view-model yt-list-item-view-model'
      );
      const item = [...items].find((el) => /watch later/i.test(el.textContent));
      if (item) {
        (item.querySelector('button, tp-yt-paper-item, [role="menuitem"]') || item).click();
        return;
      }
    }
    document.body.click(); // close the menu if we couldn't find the item
    throw new Error('"Save to Watch later" not found in menu');
  }

  // ---------- Click ----------
  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy || !current.id) return;

    const { id, card } = current;
    const add = !added.has(id);
    busy = true;
    setIcon('busy', 'Working…');

    try {
      try {
        await apiEdit(id, add);
        log('API ok', id, add);
      } catch (apiErr) {
        log('API failed, trying menu:', apiErr);
        if (!add) throw apiErr; // the menu can only add, not remove
        await menuAdd(card);
      }
      add ? added.add(id) : added.delete(id);
      busy = false;
      if (current.id === id) refreshIcon();
    } catch (err) {
      console.warn('[HoverWL] Failed:', err);
      setIcon('error', 'Could not save: ' + err.message);
      setTimeout(() => {
        busy = false;
        if (current.id === id) refreshIcon();
      }, 1500);
    }
  }, true);

  // Stop the thumbnail link from opening the video when the button is clicked
  ['mousedown', 'mouseup', 'pointerdown', 'pointerup'].forEach((ev) =>
    btn.addEventListener(ev, (e) => e.stopPropagation(), true)
  );
})();
