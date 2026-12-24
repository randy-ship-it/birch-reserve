/* The Birch, Rosedale: edition navigation, rotating cover, live summary, and Postgres-backed reader signup. */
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
