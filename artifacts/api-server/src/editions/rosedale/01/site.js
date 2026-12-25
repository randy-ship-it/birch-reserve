/* The Birch, Rosedale: edition navigation, rotating cover, live summary, privacy-first analytics, and Postgres-backed reader signup. */
(function(){
  // privacy-first cookieless web analytics (zero cookies, zero PII, respects DNT/GPC)
  var EVENT_URL = '/editions/rosedale/01/event';
  function dntOn() {
    try {
      return navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.msDoNotTrack === '1';
    } catch (e) {
      return false;
    }
  }
  function initVercelAnalytics() {
    if (dntOn()) return;
    try {
      if (!window.va) {
        window.va = function(){ (window.vaq = window.vaq || []).push(arguments); };
      }
      var h = location.hostname || '';
      if (!h || h === 'localhost' || h === '127.0.0.1' || h === '::1') return;
      if (document.querySelector('script[src="/_vercel/insights/script.js"]')) return;
      var s = document.createElement('script');
      s.defer = true;
      s.src = '/_vercel/insights/script.js';
      s.onerror = function(){};
      document.head.appendChild(s);
    } catch (e) {}
  }
  function currentPageSlug() {
    try {
      var p = (location.pathname || '').replace(/\/+$/, '');
      var seg = p.split('/').pop() || 'index';
      if (seg === '01' || seg === 'rosedale' || seg === 'index.html') return 'index';
      return seg.replace(/\.html$/i, '').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 64) || 'index';
    } catch (e) {
      return 'index';
    }
  }
  var REF_SOURCE = (function(){
    try {
      var q = new URLSearchParams(location.search || '');
      var clean = function(v){ return String(v || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 48); };
      var us = clean(q.get('utm_source')), qr = clean(q.get('qr') || q.get('code')), rf = clean(q.get('ref'));
      if (us) return 'utm:' + us;
      if (qr) return 'qr:' + qr;
      if (rf) return 'ref:' + rf;
    } catch (e) {}
    return null;
  })();
  var IS_QA = (function(){
    try {
      var q = new URLSearchParams(location.search || '');
      return q.get('qa') === '1' || q.get('ref') === 'qa';
    } catch (e) {
      return false;
    }
  })();
  function trackEditionEvent(eventName, extra) {
    if (dntOn()) return;
    try {
      var body = { event_name: eventName, page_slug: currentPageSlug() };
      if (REF_SOURCE) body.ref_source = REF_SOURCE;
      if (IS_QA) body.is_test = true;
      if (extra) {
        Object.keys(extra).forEach(function(k){
          if (extra[k] !== undefined && extra[k] !== null) body[k] = extra[k];
        });
      }
      var json = JSON.stringify(body);
      if (typeof navigator.sendBeacon === 'function') {
        if (navigator.sendBeacon(EVENT_URL, new Blob([json], { type: 'application/json' }))) return;
      }
      if (typeof fetch === 'function') {
        fetch(EVENT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: json,
          keepalive: true,
          credentials: 'same-origin',
          referrerPolicy: 'no-referrer'
        }).catch(function(){});
      }
    } catch (e) {}
  }

  // mobile drawer
  var burger = document.querySelector('.burger');
  var drawer = document.querySelector('.drawer');
  if (burger && drawer) {
    burger.addEventListener('click', function(){
      var open = drawer.classList.toggle('open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.addEventListener('keydown', function(e){
      if (e.key === 'Escape') {
        drawer.classList.remove('open');
        burger.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // rotating cover: the progress hairline is the clock, so pausing it pauses the rotation
  var rot = document.querySelector('.rot');
  if (rot) {
    var slides = rot.querySelectorAll('.rs'), dots = rot.querySelectorAll('.rd'), pp = rot.querySelector('.rp'), at = 0, x0 = null, dragged = false;
    var load = function(i){ var m = slides[i].querySelector('img'); if (m.dataset.src) { m.src = m.dataset.src; m.removeAttribute('data-src'); } };
    var to = function(i){
      at = (i + slides.length) % slides.length; load(at);
      for (var k = 0; k < slides.length; k++) {
        slides[k].classList.toggle('on', k === at); dots[k].classList.toggle('on', k === at);
        if (k === at) dots[k].setAttribute('aria-current', 'true'); else dots[k].removeAttribute('aria-current');
      }
    };
    rot.classList.add('live');
    Array.prototype.forEach.call(dots, function(d, i){ d.addEventListener('click', function(){ to(i); }); d.addEventListener('animationend', function(){ to(at + 1); }); });
    pp.addEventListener('click', function(){ var off = rot.classList.toggle('off'); pp.setAttribute('aria-label', off ? 'Resume rotation' : 'Pause rotation'); });
    rot.addEventListener('dragstart', function(e){ e.preventDefault(); });
    rot.addEventListener('pointerdown', function(e){ x0 = e.clientX; dragged = false; rot.classList.add('hold'); });
    window.addEventListener('pointerup', function(e){
      if (x0 === null) return; var dx = e.clientX - x0; x0 = null; rot.classList.remove('hold');
      if (Math.abs(dx) > 40) { dragged = true; to(at + (dx < 0 ? 1 : -1)); }
    });
    window.addEventListener('pointercancel', function(){ x0 = null; rot.classList.remove('hold'); });
    rot.addEventListener('click', function(e){ if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; } }, true);
    if ('IntersectionObserver' in window) new IntersectionObserver(function(es){ rot.classList.toggle('away', !es[0].isIntersecting); }).observe(rot);
    var warm = function(){ for (var k = 1; k < slides.length; k++) load(k); };
    if (document.readyState === 'complete') warm(); else window.addEventListener('load', warm);
  }

  // Live edition summary (reads real Postgres aggregates; degrades quietly when 0 or unavailable)
  function refreshLiveNodes() {
    var nodes = document.querySelectorAll('[data-edition-live="true"]');
    if (!nodes.length || !window.fetch) return;
    var groups = {};
    nodes.forEach(function(node){
      var slug = node.getAttribute('data-pub-slug') || '';
      var issue = node.getAttribute('data-issue') || '';
      if (!slug || !issue) return;
      var key = slug + '/' + issue;
      if (!groups[key]) groups[key] = { slug: slug, issue: issue, nodes: [] };
      groups[key].nodes.push(node);
    });
    Object.keys(groups).forEach(function(key){
      var g = groups[key];
      var url = '/editions/' + encodeURIComponent(g.slug) + '/' + encodeURIComponent(g.issue) + '/live';
      fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
        .then(function(r){ return r.ok ? r.json() : null; })
        .then(function(data){
          if (!data || !data.ok || !data.subscribers || !data.subscribers.total) {
            g.nodes.forEach(function(node){ node.hidden = true; node.textContent = ''; });
            return;
          }
          var total = Number(data.subscribers.total) || 0;
          if (total <= 0) {
            g.nodes.forEach(function(node){ node.hidden = true; node.textContent = ''; });
            return;
          }
          var parts = [total + (total === 1 ? ' neighbour subscribed' : ' neighbours subscribed')];
          var fsas = Array.isArray(data.subscribers.byFsa) ? data.subscribers.byFsa.slice(0, 4) : [];
          if (fsas.length) {
            parts.push(fsas.map(function(row){ return row.fsa + ' (' + row.count + ')'; }).join(' · '));
          }
          var text = parts.join(' · ');
          g.nodes.forEach(function(node){ node.textContent = text; node.hidden = false; });
        })
        .catch(function(){
          g.nodes.forEach(function(node){ node.hidden = true; });
        });
    });
  }

  // Native share helper (always shares canonical short URLs, never long /editions/ paths)
  var SHORT_URLS = {
    edition: 'https://birchreserve.net/thebirch/rosedale',
    survey: 'https://birchreserve.net/thebirch/rosedale/survey'
  };

  function copyText(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function(){ onDone(true); }, function(){ fallbackCopy(text, onDone); });
    } else {
      fallbackCopy(text, onDone);
    }
  }

  function fallbackCopy(text, onDone) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    onDone(ok);
  }

  function triggerShare(opts, btn) {
    var kind = opts.kind === 'survey' ? 'survey' : 'edition';
    var url = SHORT_URLS[kind];
    var title = opts.title || (kind === 'survey' ? 'The Rosedale Survey | The Birch, Rosedale' : 'The Birch, Rosedale | Issue 01');
    var text = opts.text || (kind === 'survey' ? 'I just answered The Rosedale Survey. Your turn.' : 'Worth five minutes with coffee: The Birch, Rosedale.');
    var labelEl = btn ? (btn.querySelector('[data-share-label]') || btn) : null;
    var originalLabel = btn ? (btn.getAttribute('data-orig-label') || labelEl.textContent) : '';
    if (btn && !btn.getAttribute('data-orig-label')) btn.setAttribute('data-orig-label', originalLabel);

    function confirm(msg) {
      if (!btn || !labelEl) return;
      btn.classList.add('is-copied');
      labelEl.textContent = msg;
      clearTimeout(btn._shareTimer);
      btn._shareTimer = setTimeout(function(){
        btn.classList.remove('is-copied');
        labelEl.textContent = originalLabel;
      }, 2600);
    }

    if (navigator.share) {
      navigator.share({ title: title, text: text, url: url })
        .then(function(){ confirm('Shared'); })
        .catch(function(err){
          if (err && err.name === 'AbortError') return;
          copyText(url, function(ok){ confirm(ok ? 'Link copied' : url); });
        });
      return;
    }
    copyText(url, function(ok){ confirm(ok ? 'Link copied' : url); });
  }

  document.addEventListener('click', function(ev){
    var sp = ev.target && ev.target.closest ? ev.target.closest('a[data-sponsor-link]') : null;
    if (sp) {
      var sk = sp.getAttribute('data-sponsor-link') || '';
      if (sk) trackEditionEvent('sponsor_click', { target_key: sk });
    }
    var exp = ev.target && ev.target.closest ? ev.target.closest('a[data-expert-link]') : null;
    if (exp) {
      var ek = exp.getAttribute('data-expert-link') || '';
      if (ek) trackEditionEvent('expert_link_click', { target_key: ek });
    }
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-share-btn]') : null;
    if (!btn) return;
    ev.preventDefault();
    var kind = btn.getAttribute('data-share-kind') || 'edition';
    trackEditionEvent('share_click', { target_key: kind });
    triggerShare({
      kind: kind,
      title: btn.getAttribute('data-share-title') || '',
      text: btn.getAttribute('data-share-text') || ''
    }, btn);
  });

  function showNeighbourPrompt(form) {
    var existing = form.querySelector('.ed-neighbour-prompt');
    if (existing) { existing.hidden = false; return; }
    var isDark = form.classList.contains('ed-signup-dark');
    var box = document.createElement('div');
    box.className = 'ed-neighbour-prompt';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Send this to a neighbour');

    var copy = document.createElement('div');
    copy.className = 'ed-neighbour-copy';
    var strong = document.createElement('strong');
    strong.textContent = 'Send this to a neighbour';
    var sub = document.createElement('span');
    sub.textContent = 'Pass along the short link to Issue 01 or dare them to take the survey.';
    copy.appendChild(strong);
    copy.appendChild(sub);

    var acts = document.createElement('div');
    acts.className = 'ed-neighbour-actions';

    var b1 = document.createElement('button');
    b1.type = 'button';
    b1.className = 'share-btn' + (isDark ? ' dark' : '');
    b1.setAttribute('data-share-btn', 'true');
    b1.setAttribute('data-share-kind', 'edition');
    b1.setAttribute('data-share-text', 'Worth five minutes with coffee: The Birch, Rosedale Issue 01.');
    b1.textContent = 'Share Issue 01';

    var b2 = document.createElement('button');
    b2.type = 'button';
    b2.className = 'share-btn quiet' + (isDark ? ' dark' : '');
    b2.setAttribute('data-share-btn', 'true');
    b2.setAttribute('data-share-kind', 'survey');
    b2.setAttribute('data-share-text', 'I just answered The Rosedale Survey. Your turn.');
    b2.textContent = 'Share the Survey';

    acts.appendChild(b1);
    acts.appendChild(b2);
    box.appendChild(copy);
    box.appendChild(acts);
    form.appendChild(box);
  }

  // Reusable Postgres-backed reader signup forms
  var params = new URLSearchParams(location.search || '');
  var signupForms = document.querySelectorAll('form[data-edition-signup="true"]');
  signupForms.forEach(function(form){
    var map = {
      qr_code: params.get('qr') || params.get('code') || '',
      br_click: params.get('br_click') || '',
      utm_source: params.get('utm_source') || '',
      utm_medium: params.get('utm_medium') || '',
      utm_campaign: params.get('utm_campaign') || ''
    };
    Object.keys(map).forEach(function(name){
      var input = form.querySelector('input[name="' + name + '"]');
      if (input && map[name]) input.value = map[name];
    });

    if (!window.fetch) return;
    form.addEventListener('submit', function(ev){
      ev.preventDefault();
      var status = form.querySelector('.ed-signup-status');
      var submitBtn = form.querySelector('button[type="submit"]');
      var fd = new FormData(form);
      var firstName = String(fd.get('first_name') || '').trim();
      var email = String(fd.get('email') || '').trim();
      var postalCode = String(fd.get('postal_code') || '').trim();
      var consent = fd.get('consent') === 'true' || fd.get('consent') === 'on';

      function showStatus(msg, ok) {
        if (!status) return;
        status.className = 'ed-signup-status ' + (ok ? 'is-ok' : 'is-err');
        status.textContent = msg;
      }

      if (!firstName) { showStatus('Please enter your first name.', false); return; }
      if (!email || email.indexOf('@') < 1) { showStatus('Please enter a valid email address.', false); return; }
      if (!postalCode) { showStatus('Please enter your Canadian postal code (for example, M4W 1A8).', false); return; }
      if (!consent) { showStatus('Please tick the box to confirm you would like to receive updates by email.', false); return; }

      if (submitBtn) submitBtn.disabled = true;
      showStatus('Saving...', true);

      fetch(form.getAttribute('action') || '/editions/rosedale/01/signup', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          first_name: firstName,
          email: email,
          postal_code: postalCode,
          consent: true,
          company_url: String(fd.get('company_url') || ''),
          qr_code: String(fd.get('qr_code') || ''),
          br_click: String(fd.get('br_click') || ''),
          utm_source: String(fd.get('utm_source') || ''),
          utm_medium: String(fd.get('utm_medium') || ''),
          utm_campaign: String(fd.get('utm_campaign') || '')
        })
      })
        .then(function(r){
          return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok, data: d }; });
        })
        .then(function(res){
          if (submitBtn) submitBtn.disabled = false;
          if (res.ok && res.data && res.data.ok) {
            var fsa = res.data.fsa ? ' (' + res.data.fsa + ')' : '';
            showStatus('You are on the list' + fsa + '. Unsubscribe any time.', true);
            form.reset();
            showNeighbourPrompt(form);
            refreshLiveNodes();
          } else {
            showStatus((res.data && res.data.error) || 'Please check your details and try again.', false);
          }
        })
        .catch(function(){
          if (submitBtn) submitBtn.disabled = false;
          showStatus('Could not save right now. Please try again.', false);
        });
    });
  });

  // Blind Table interactive voting (A-E) synced across The Table and The Birch Index
  var BT_KEY = 'birch_blind_table_rosedale_01';
  var btButtons = document.querySelectorAll('[data-bt-vote]');
  if (btButtons.length) {
    var btStatusNodes = document.querySelectorAll('[data-bt-status]');
    var setBtPicked = function(choice, msg, isErr) {
      btButtons.forEach(function(b){
        var picked = b.getAttribute('data-bt-vote') === choice;
        b.classList.toggle('is-picked', picked);
        b.setAttribute('aria-pressed', picked ? 'true' : 'false');
      });
      btStatusNodes.forEach(function(node){
        node.className = 'bt-status' + (isErr ? ' is-err' : '');
        node.textContent = msg;
      });
    };
    try {
      var savedChoice = localStorage.getItem(BT_KEY);
      if (savedChoice && /^[A-E]$/.test(savedChoice)) {
        setBtPicked(savedChoice, 'Your pick: Loaf ' + savedChoice + '. Results publish in Issue 02.', false);
      }
    } catch (e) {}

    btButtons.forEach(function(btn){
      btn.addEventListener('click', function(){
        var choice = btn.getAttribute('data-bt-vote') || '';
        if (!/^[A-E]$/.test(choice)) return;
        setBtPicked(choice, 'Recording Loaf ' + choice + '...', false);
        try { localStorage.setItem(BT_KEY, choice); } catch (e) {}
        if (choice === 'E') {
          var loafDrawer = document.getElementById('counter-loaf-drawer');
          if (loafDrawer) loafDrawer.hidden = false;
        }
        if (!window.fetch) {
          setBtPicked(choice, 'Vote saved for Loaf ' + choice + '. Results publish in Issue 02.', false);
          return;
        }
        fetch('/editions/rosedale/01/interact', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ kind: 'blind_table_vote', choice: choice })
        })
          .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok, data: d }; }); })
          .then(function(res){
            if (res.ok && res.data && res.data.ok) {
              setBtPicked(choice, 'Vote recorded for Loaf ' + choice + '. Results publish in Issue 02.', false);
            } else {
              setBtPicked(choice, (res.data && res.data.error) || 'Could not record vote right now. Please try again.', true);
            }
          })
          .catch(function(){
            setBtPicked(choice, 'Could not reach the server right now. Your pick is kept on this device.', true);
          });
      });
    });
  }

  // Toggleable inline drawers (Ask After Nine, Counter Loaf nomination)
  document.querySelectorAll('[data-toggle-target]').forEach(function(btn){
    btn.addEventListener('click', function(){
      var id = btn.getAttribute('data-toggle-target');
      var target = id ? document.getElementById(id) : null;
      if (!target) return;
      var willShow = target.hidden;
      target.hidden = !willShow;
      btn.setAttribute('aria-expanded', willShow ? 'true' : 'false');
      if (willShow) {
        var firstInput = target.querySelector('textarea, input:not([type="hidden"]), select');
        if (firstInput) firstInput.focus();
      }
    });
  });

  // Pre-select nomination category from ?nominate=... or in-page category links
  var nomSelect = document.getElementById('door-nom-topic');
  var nomParam = params.get('nominate');
  if (nomSelect && nomParam) {
    for (var ni = 0; ni < nomSelect.options.length; ni++) {
      if (nomSelect.options[ni].value === nomParam) {
        nomSelect.value = nomParam;
        break;
      }
    }
  }
  document.querySelectorAll('[data-nominate-topic]').forEach(function(link){
    link.addEventListener('click', function(){
      if (!nomSelect) return;
      var t = link.getAttribute('data-nominate-topic');
      if (t) nomSelect.value = t;
    });
  });

  // Lightweight anonymous reader interaction forms (Ask After Nine, Nominations)
  document.querySelectorAll('form[data-edition-interact]').forEach(function(form){
    if (!window.fetch) return;
    form.addEventListener('submit', function(ev){
      ev.preventDefault();
      var kind = form.getAttribute('data-edition-interact') || '';
      var status = form.querySelector('.bt-status');
      var submitBtn = form.querySelector('button[type="submit"]');
      var fd = new FormData(form);
      var topic = String(fd.get('topic') || form.getAttribute('data-topic') || '').trim();
      var message = String(fd.get('message') || '').trim();
      var postalPrefix = String(fd.get('postal_prefix') || '').trim().toUpperCase();
      var website = String(fd.get('website') || '');

      function setMsg(text, err) {
        if (!status) return;
        status.className = 'bt-status' + (err ? ' is-err' : '');
        status.textContent = text;
      }

      if (kind === 'after_nine' && message.length < 6) {
        setMsg('Please write a brief question for After Nine.', true);
        return;
      }
      if (kind === 'nomination' && message.length < 2) {
        setMsg('Please enter a name or short note.', true);
        return;
      }

      if (submitBtn) submitBtn.disabled = true;
      setMsg('Sending...', false);

      fetch(form.getAttribute('action') || '/editions/rosedale/01/interact', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          kind: kind,
          topic: topic,
          message: message,
          postal_prefix: postalPrefix,
          website: website
        })
      })
        .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ return { ok: r.ok, data: d }; }); })
        .then(function(res){
          if (submitBtn) submitBtn.disabled = false;
          if (res.ok && res.data && res.data.ok) {
            if (kind === 'after_nine') {
              setMsg('Question received anonymously. Read with care by the editors.', false);
            } else {
              setMsg('Nomination received for Issue 02. Thank you.', false);
            }
            form.reset();
            if (nomSelect && topic && form.contains(nomSelect)) nomSelect.value = topic;
          } else {
            setMsg((res.data && res.data.error) || 'Please check your entry and try again.', true);
          }
        })
        .catch(function(){
          if (submitBtn) submitBtn.disabled = false;
          setMsg('Could not send right now. Please try again.', true);
        });
    });
  });

  // Contributor social-share and recruitment strip on Issue 01 article pages
  var ARTICLE_SLUGS = {
    'one-rosedale': true,
    '48-hours-north': true,
    'move-and-recover': true,
    'the-table': true,
    'the-split-after-nine': true,
    'the-exchange-data-nuts': true
  };

  function injectArticleShareStrip() {
    var slug = currentPageSlug();
    if (!ARTICLE_SLUGS[slug]) return;
    if (document.querySelector('[data-article-share-strip="true"]')) return;

    var canonicalEl = document.querySelector('link[rel="canonical"]');
    var canonicalUrl = (canonicalEl && canonicalEl.getAttribute('href')) || ('https://birchreserve.net/editions/rosedale/01/' + slug + '.html');
    var h1 = document.querySelector('h1');
    var headline = (h1 && h1.textContent ? h1.textContent : document.title || 'The Birch, Rosedale').replace(/\s+/g, ' ').trim();
    var shareText = headline + ' | The Birch, Rosedale';

    var section = document.createElement('section');
    section.className = 'wrap article-share-wrap';
    section.setAttribute('data-article-share-strip', 'true');
    section.setAttribute('aria-label', 'Share this feature');

    var strip = document.createElement('div');
    strip.className = 'article-share-strip';

    var left = document.createElement('div');
    left.className = 'article-share-left';

    var eyebrow = document.createElement('div');
    eyebrow.className = 'article-share-eyebrow';
    var dot = document.createElement('span');
    dot.className = 'dot em';
    dot.setAttribute('aria-hidden', 'true');
    eyebrow.appendChild(dot);
    eyebrow.appendChild(document.createTextNode('SHARE THIS FEATURE'));

    var actions = document.createElement('div');
    actions.className = 'article-share-actions';

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'article-share-btn';
    copyBtn.setAttribute('data-article-copy-link', 'true');
    copyBtn.textContent = 'Copy Link';
    copyBtn.addEventListener('click', function(){
      trackEditionEvent('share_click', { target_key: 'article_copy:' + slug });
      copyText(canonicalUrl, function(ok){
        copyBtn.classList.add('is-copied');
        copyBtn.textContent = ok ? 'Copied' : canonicalUrl;
        clearTimeout(copyBtn._copyTimer);
        copyBtn._copyTimer = setTimeout(function(){
          copyBtn.classList.remove('is-copied');
          copyBtn.textContent = 'Copy Link';
        }, 2400);
      });
    });

    var xLink = document.createElement('a');
    xLink.className = 'article-share-btn';
    xLink.setAttribute('data-article-share-network', 'x');
    xLink.href = 'https://x.com/intent/tweet?url=' + encodeURIComponent(canonicalUrl) + '&text=' + encodeURIComponent(shareText);
    xLink.target = '_blank';
    xLink.rel = 'noopener noreferrer';
    xLink.textContent = 'Share on X';
    xLink.addEventListener('click', function(){
      trackEditionEvent('share_click', { target_key: 'article_x:' + slug });
    });

    var liLink = document.createElement('a');
    liLink.className = 'article-share-btn';
    liLink.setAttribute('data-article-share-network', 'linkedin');
    liLink.href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(canonicalUrl);
    liLink.target = '_blank';
    liLink.rel = 'noopener noreferrer';
    liLink.textContent = 'Share on LinkedIn';
    liLink.addEventListener('click', function(){
      trackEditionEvent('share_click', { target_key: 'article_linkedin:' + slug });
    });

    actions.appendChild(copyBtn);
    actions.appendChild(xLink);
    actions.appendChild(liLink);
    left.appendChild(eyebrow);
    left.appendChild(actions);

    var right = document.createElement('div');
    right.className = 'article-share-right';

    var note = document.createElement('span');
    note.className = 'article-share-note';
    note.textContent = 'Local specialist or owner?';

    var cta = document.createElement('a');
    cta.className = 'article-share-cta';
    cta.setAttribute('data-article-contributor-cta', 'true');
    cta.href = '/thebirch/rosedale/request?track=specialist_contributor';
    cta.textContent = 'Write for The Birch';

    right.appendChild(note);
    right.appendChild(cta);
    strip.appendChild(left);
    strip.appendChild(right);
    section.appendChild(strip);

    var pager = document.querySelector('.pager');
    var anchor = (pager && pager.parentNode && pager.parentNode.classList && pager.parentNode.classList.contains('wrap'))
      ? pager.parentNode
      : document.querySelector('footer.site');
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(section, anchor);
    } else if (document.body) {
      document.body.appendChild(section);
    }
  }

  injectArticleShareStrip();
  initVercelAnalytics();
  trackEditionEvent('page_view');
  refreshLiveNodes();
})();
