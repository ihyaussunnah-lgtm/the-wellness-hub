/* The Wellness Hub, hosting adapter.
   The site was first built as a Claude artifact, which gave it window.claude.use('db' | 'user' | 'sample').
   This file supplies the same three things outside Claude, so index.html runs unchanged:
     db     Firebase Firestore (only when fb-config.js has an apiKey)
     user   Firebase Auth with Google sign in, admins listed in fb-config.js
     sample the chat assistant, answered from the clinic's own question bank in the admin dashboard
   Inside a Claude artifact the real window.claude already exists and this file does nothing. */
(function () {
  if (window.claude && window.claude.use) return;

  var CFG = window.WH_FIREBASE || {};
  var ADMINS = (window.WH_ADMINS || []).map(function (e) { return String(e).toLowerCase(); });
  var HAS_FB = !!(CFG.apiKey && CFG.projectId);
  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var ready = null;

  function load(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = bad; document.head.appendChild(s);
    });
  }
  function boot() {
    if (!HAS_FB) return Promise.resolve(null);
    if (!ready) {
      ready = load(SDK + 'firebase-app-compat.js')
        .then(function () { return Promise.all([load(SDK + 'firebase-firestore-compat.js'), load(SDK + 'firebase-auth-compat.js')]); })
        .then(function () { if (!firebase.apps.length) firebase.initializeApp(CFG); return firebase; })
        .catch(function (e) { console.warn('Firebase did not load', e); return null; });
    }
    return ready;
  }

  /* ---------- signed in user ---------- */
  function authUser(fb) {
    return new Promise(function (ok) { var off = fb.auth().onAuthStateChanged(function (u) { off(); ok(u); }); });
  }
  function isAdmin(u) { return !!(u && u.email && ADMINS.indexOf(u.email.toLowerCase()) >= 0); }

  function staffBar(fb, u) {
    var bar = document.getElementById('wh-staff');
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'wh-staff';
      bar.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:60;background:#13123f;color:#fff;font:500 14px Outfit,sans-serif;padding:10px 12px 10px 16px;border-radius:14px;display:flex;gap:12px;align-items:center;box-shadow:0 10px 30px rgba(19,18,63,.3)';
      document.body.appendChild(bar);
    }
    var b = '<button type="button" style="font:600 14px Outfit,sans-serif;background:#dce96b;color:#13123f;border:0;border-radius:10px;padding:8px 12px;cursor:pointer">';
    bar.innerHTML = u ? '<span>Signed in as ' + u.email.replace(/</g, '') + '</span>' + b + 'Sign out</button>'
                      : '<span>Staff, sign in to save changes</span>' + b + 'Sign in with Google</button>';
    bar.querySelector('button').onclick = function () {
      var p = u ? fb.auth().signOut() : fb.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider());
      p.then(function () { location.reload(); }).catch(function (e) { alert('Sign in did not work: ' + (e && e.message || e)); });
    };
    var show = function () { bar.style.display = location.hash.indexOf('#admin') === 0 ? 'flex' : 'none'; };
    window.addEventListener('hashchange', show); show();
  }

  /* ---------- chat answers from the question bank ---------- */
  var STOP = 'a an the is are was be do does did i you we our your my me to of in on for at and or it its this that with can how what when where who which much many any have has please hi hello salaam assalamu alaykum there about get will would could should am im if just'.split(' ');
  function words(t) {
    return String(t || '').toLowerCase().replace(/[^a-z0-9£ ]+/g, ' ').split(/\s+/)
      .filter(function (w) { return w && STOP.indexOf(w) < 0; })
      .map(function (w) { return w.length > 4 ? w.replace(/(ing|es|s)$/, '') : w; });
  }
  function answer(input) {
    var m = String(input).match(/Visitor: ([^\n]*)\n(?![\s\S]*Visitor: )/);
    var q = m ? m[1] : '';
    var S = (window.THR && window.THR.S) || {};
    var kb = (S.kb || []).filter(function (k) { return k && k.on !== false && k.q && k.a; });
    var qw = words(q); if (!qw.length) return null;
    var df = {}; kb.forEach(function (k) { words(k.q + ' ' + k.a).filter(function (w, i, a) { return a.indexOf(w) === i; }).forEach(function (w) { df[w] = (df[w] || 0) + 1; }); });
    var best = null, top = 0;
    kb.forEach(function (k) {
      var kq = words(k.q), ka = words(k.a), sc = 0;
      qw.forEach(function (w) { var idf = Math.log(1 + kb.length / (1 + (df[w] || 0))); if (kq.indexOf(w) >= 0) sc += 2 * idf; else if (ka.indexOf(w) >= 0) sc += 0.6 * idf; });
      sc = sc / Math.sqrt(kq.length + 2);
      if (sc > top) { top = sc; best = k; }
    });
    var st = S.settings || {};
    if (/\b(open|opening|hours|close|closed|times?)\b/i.test(q) && window.THR && window.THR.openHours) {
      try { return 'Our opening hours are:\n' + window.THR.openHours().map(function (d) { return d[0] + ', ' + d[1]; }).join('\n') + '\nEvening appointments can be arranged by WhatsApp. [BOOK]'; } catch (e) {}
    }
    if (/\b(where|address|located|location|based|find you|parking|directions)\b/i.test(q) && st.address) {
      return 'We are at ' + st.address + '. Call or WhatsApp us on ' + (st.phone || '07857 051 222') + ' if you need directions. [WHATSAPP]';
    }
    /* price questions are answered from the live treatment list, like the clinic sheet the AI used */
    if (/how much|price|cost|charge|£|fee/i.test(q)) {
      var hits = (S.services || []).filter(function (v) { return v && v.active !== false && v.name; }).map(function (v) {
        var nw = words(v.name), sc = 0; qw.forEach(function (w) { if (nw.indexOf(w) >= 0) sc++; }); return { v: v, sc: sc };
      }).filter(function (h) { return h.sc > 0; }).sort(function (a, b) { return b.sc - a.sc || (b.v.price > 0) - (a.v.price > 0); }).slice(0, 3);
      if (hits.length) {
        var gbp = function (n) { n = +n; return '£' + (n % 1 ? n.toFixed(2) : n); };
        var lines = hits.map(function (h) {
          var v = h.v;
          if (v.request || !(+v.price) && !/free/i.test(v.name)) return v.name + ' is priced on request. Message us on WhatsApp and we will give you the price.';
          if (!(+v.price)) return v.name + ' is free and takes about ' + v.dur + ' minutes.';
          return v.name + ' is ' + gbp(v.price) + ' and takes about ' + v.dur + ' minutes.';
        });
        return lines.join('\n') + (hits.some(function (h) { return +h.v.price > 0; }) ? ' [BOOK]' : ' [WHATSAPP]');
      }
    }
    if (!best || top < 0.9) return null;
    var a = best.a, low = a.toLowerCase(), tags = '';
    if (/book/.test(low)) tags += ' [BOOK]';
    if (/shop|root x|product/.test(low)) tags += ' [SHOP]';
    if (/whatsapp|consult/.test(low) && !tags) tags += ' [WHATSAPP]';
    return a + tags;
  }

  /* Claude replies through the chat Worker (chat-worker folder). Empty means question bank only. */
  var CHAT_URL = window.WH_CHAT_URL || '';
  function parts(input) {
    input = String(input);
    var a = input.indexOf('<clinic_sheet>'), b = input.indexOf('</clinic_sheet>');
    var sheet = a >= 0 && b > a ? input.slice(a + 14, b).trim() : '';
    var c = input.indexOf('Conversation so far:\n'), d = input.lastIndexOf("\n\nWrite the assistant's reply");
    var conv = c >= 0 ? input.slice(c + 21, d > c ? d : undefined) : '';
    var S = (window.THR && window.THR.S) || {};
    var stock = { in: 'in stock', low: 'low stock', out: 'out of stock' };
    var prods = (S.products || []).filter(function (p) { return p && p.active !== false && p.name; }).map(function (p) {
      return p.name + (p.brand ? ' (' + p.brand + ')' : '') + ': £' + (+p.price).toFixed(2) + ', ' + (stock[p.stock] || 'in stock') + '. ' + (p.desc || '');
    });
    if (prods.length) sheet += '\nSHOP PRODUCTS (name, price, stock, what it is):\n' + prods.join('\n');
    return { sheet: sheet, conv: conv };
  }

  window.claude = {
    use: function (name) {
      if (name === 'sample') {
        return Promise.resolve(function (input, opt) {
          var local = function () {
            var t = answer(input);
            return { text: t || 'I do not have an answer for that one here. Message us on WhatsApp on 07857 051 222 and the team will help. [WHATSAPP]' };
          };
          if (!CHAT_URL) return Promise.resolve(local());
          return fetch(CHAT_URL, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(parts(input)), signal: opt && opt.signal
          }).then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) { return j && j.text ? { text: j.text } : local(); })
            .catch(function (e) { if (e && e.name === 'AbortError') throw e; return local(); });
        });
      }
      return boot().then(function (fb) {
        if (!fb) return null;
        if (name === 'db') return fb.firestore();
        if (name === 'user') {
          return authUser(fb).then(function (u) {
            staffBar(fb, u);
            return { canEdit: function () { return Promise.resolve(u ? isAdmin(u) : false); } };
          });
        }
        return null;
      });
    }
  };
})();
