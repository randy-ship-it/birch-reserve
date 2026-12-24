/* The Birch, Rosedale: edition navigation, live summary, and Postgres-backed reader signup. */
(function(){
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

  // page notes (localStorage per page, local draft review helper)
  var rawLeaf = (location.pathname.replace(/\/+$/, '').split('/').pop() || '');
  var pageLeaf = /\.html$/i.test(rawLeaf) ? rawLeaf : 'index.html';
  var pageKey = 'birch-notes:' + pageLeaf;
  var btn = document.createElement('button');
  btn.className = 'pn-btn';
  btn.type = 'button';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'page-notes');
  btn.innerHTML = '<span>Page Notes</span><span class="cnt" hidden></span>';
  var panel = document.createElement('aside');
  panel.className = 'pn';
  panel.id = 'page-notes';
  panel.setAttribute('aria-label', 'Page Notes');
  var title = document.title.split('|')[0].trim();
  panel.innerHTML =
    '<header><div><div class="k ag">Local review</div><h2>Page Notes</h2></div><button class="x" type="button" aria-label="Close notes">&times;</button></header>' +
    '<div class="body">' +
    '<div class="c">Notes for <b>' + title + '</b>. Saved in this browser only, per page. Nothing is sent anywhere.</div>' +
    '<textarea id="pn-text" placeholder="Comments, changes, questions for this page"></textarea>' +
    '<div class="row"><button class="act pri" type="button" id="pn-copy">Copy all notes</button><button class="act" type="button" id="pn-clear">Clear this page</button></div>' +
    '<div class="saved" id="pn-saved"></div>' +
    '</div>';
  document.body.appendChild(btn);
  document.body.appendChild(panel);
  var ta = panel.querySelector('#pn-text');
  var saved = panel.querySelector('#pn-saved');
  var cnt = btn.querySelector('.cnt');

  function get(k){ try { return localStorage.getItem(k) || ''; } catch(e){ return ''; } }
  function set(k,v){ try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch(e){} }
  function refreshCount(){ var n = ta.value.trim() ? 1 : 0; cnt.hidden = !n; cnt.textContent = n ? String(n) : ''; }
  ta.value = get(pageKey);
  refreshCount();
  ta.addEventListener('input', function(){ set(pageKey, ta.value); saved.textContent = 'Saved locally'; refreshCount(); });

  function toggle(open){
    panel.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) setTimeout(function(){ ta.focus(); }, 280);
  }
  btn.addEventListener('click', function(){ toggle(!panel.classList.contains('open')); });
  panel.querySelector('.x').addEventListener('click', function(){ toggle(false); btn.focus(); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && panel.classList.contains('open')) toggle(false); });

  var pages = [
    ['index.html', 'Cover & Issue Guide'],
    ['one-rosedale.html', 'Neighbourhood (One Rosedale)'],
    ['the-split-after-nine.html', 'Love & Polls (The Split and After Nine)'],
    ['48-hours-north.html', 'Escapes (48 Hours North)'],
    ['move-and-recover.html', 'Fitness (Move and Recover)'],
    ['the-table.html', 'Food & Drink (The Table)'],
    ['the-exchange-data-nuts.html', 'Real Estate (The Exchange and Data Nuts)'],
    ['birch-reserve-home.html', 'Directory (Trusted Services and Partners)']
  ];
  panel.querySelector('#pn-copy').addEventListener('click', function(){
    var out = ['The Birch, Rosedale: edition review notes', ''];
    var any = false;
    pages.forEach(function(p){
      var v = get('birch-notes:' + p[0]).trim();
      if (v) { any = true; out.push('## ' + p[1] + ' (' + p[0] + ')'); out.push(v); out.push(''); }
    });
    if (!any) out.push('(No notes yet.)');
    var text = out.join('\n');
    function done(){ saved.textContent = 'All notes copied to the clipboard'; }
    function fallback(){
      var t = document.createElement('textarea');
      t.value = text;
      t.style.position = 'fixed';
      t.style.opacity = '0';
      document.body.appendChild(t);
      t.select();
      try { document.execCommand('copy'); done(); } catch(e){ saved.textContent = 'Copy failed. Select the text manually.'; }
      document.body.removeChild(t);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  });
  panel.querySelector('#pn-clear').addEventListener('click', function(){
    ta.value = '';
    set(pageKey, '');
    saved.textContent = 'Cleared';
    refreshCount();
  });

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

  refreshLiveNodes();
})();
