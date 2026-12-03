// The account page (backend phase D): sign in by emailed link (ADR-0007), the learners (ADR-0008), your data.
// It talks only to the site's own API on the same origin, and shows one view at a time: checking, standin (no server
// here), out (signed out) or in. Every word it shows is on the page, as data-words text or data- attributes.
//
// A sign-in link arrives as  account/#token=…  : the token is in the fragment, so no server ever logs it. It is taken
// out of the address bar at once, then POSTed (a mail scanner opening the link can't spend it).

(() => {
  const page = document.querySelector('.account');
  if (!page) return;
  const $ = (selector) => page.querySelector(selector);

  const show = (view) => {
    for (const node of page.querySelectorAll('[data-view]')) node.hidden = node.dataset.view !== view;
  };
  // A message from an element's data- attributes into a status line ('' clears it).
  const say = (status, key, source = status) => {
    status.dataset.state = key;
    status.textContent = key ? source.dataset[key] || '' : '';
  };
  const api = (path, { method = 'GET', body } = {}) => fetch(`/api/v1/${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // No API where this page is served: the static preview (serve.js), or online before phase G.
  const noServer = (res) => res.status === 404 || res.status === 405;

  // A field's reason, in the page's words (data-missing, data-invalid), under it.
  const mark = (field, reason) => {
    const error = document.getElementById(field.getAttribute('aria-describedby'));
    error.textContent = reason;
    error.hidden = !reason;
    field.setAttribute('aria-invalid', reason ? 'true' : 'false');
    return !reason;
  };
  const check = (field) => {
    const { valueMissing, typeMismatch } = field.validity;
    return mark(field, valueMissing ? field.dataset.missing : typeMismatch ? field.dataset.invalid : '');
  };

  // A button that removes something works on its second click, within five seconds.
  const second = (button, sureText, act) => {
    if (button.dataset.armed) return act();
    const was = button.textContent;
    button.dataset.armed = 'true';
    button.textContent = sureText;
    setTimeout(() => {
      delete button.dataset.armed;
      button.textContent = was;
    }, 5000);
  };

  // ---- Signed out: ask for a link -----------------------------------------------------------------------------------

  const signIn = $('.sign-in');
  const signInStatus = signIn.querySelector('.status');
  const email = signIn.elements.email;
  const signedOut = (key = '') => {
    show('out');
    say(signInStatus, key, signIn);
  };
  email.addEventListener('input', () => {
    if (email.getAttribute('aria-invalid') === 'true') check(email);
  });
  signIn.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!check(email)) return email.focus();
    const send = signIn.querySelector('[type="submit"]');
    say(signInStatus, 'sending', signIn);
    send.disabled = true;
    try {
      const res = await api('auth/link', { method: 'POST', body: { email: email.value } });
      if (res.status === 202) return say(signInStatus, 'sent', signIn);
      if (noServer(res)) return show('standin');
      if (res.status === 429) return say(signInStatus, 'busy', signIn);
      if (res.status === 422) {
        say(signInStatus, '');
        mark(email, email.dataset.invalid);
        return email.focus();
      }
      say(signInStatus, 'failed', signIn);
    } catch {
      say(signInStatus, 'failed', signIn);
    } finally {
      send.disabled = false;
    }
  });

  // ---- Signed in -----------------------------------------------------------------------------------------------------

  const list = $('.learners');
  const form = $('.learner-form');
  const formTitle = form.querySelector('.learner-form-title');
  const formStatus = form.querySelector('.status');
  const cancel = form.querySelector('.cancel');
  const name = form.elements.displayName;
  let learners = [];
  let editing = null; // the id of the learner being changed, or null when adding

  function drawLearners() {
    list.replaceChildren(...learners.map((learner) => {
      const item = document.createElement('li');
      const who = document.createElement('span');
      who.className = 'who';
      const strong = document.createElement('strong');
      strong.textContent = learner.displayName;
      const small = document.createElement('small');
      small.textContent = `${list.dataset[learner.script]} · ${list.dataset[learner.names]}`;
      who.append(strong, small);
      const change = document.createElement('button');
      change.type = 'button';
      change.className = 'quiet';
      change.textContent = list.dataset.change;
      change.addEventListener('click', () => startChange(learner));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'quiet danger';
      remove.textContent = list.dataset.remove;
      remove.addEventListener('click', () => second(remove, list.dataset.removeSure, async () => {
        const res = await api(`learners/${encodeURIComponent(learner.id)}`, { method: 'DELETE' });
        if (res.ok || res.status === 404) await load();
      }));
      item.append(who, change, remove);
      return item;
    }));
    page.querySelector('.none').hidden = learners.length > 0;
  }

  function startChange(learner) {
    editing = learner.id;
    formTitle.textContent = `${form.dataset.change} ${learner.displayName}`;
    name.value = learner.displayName;
    form.elements.script.value = learner.script;
    form.elements.names.value = learner.names;
    cancel.hidden = false;
    name.focus();
  }

  function stopChange() {
    editing = null;
    form.reset();
    mark(name, '');
    say(formStatus, '');
    formTitle.textContent = form.dataset.add;
    cancel.hidden = true;
  }

  cancel.addEventListener('click', stopChange);
  name.addEventListener('input', () => {
    if (name.getAttribute('aria-invalid') === 'true') check(name);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!check(name)) return name.focus();
    const body = { displayName: name.value, script: form.elements.script.value, names: form.elements.names.value };
    const res = await api(editing ? `learners/${encodeURIComponent(editing)}` : 'learners',
      { method: editing ? 'PATCH' : 'POST', body }).catch(() => null);
    if (res?.ok) {
      stopChange();
      return load();
    }
    if (res?.status === 401) return signedOut();
    say(formStatus, res?.status === 409 ? 'full' : 'failed');
  });

  $('.sign-out').addEventListener('click', async () => {
    await api('auth/logout', { method: 'POST' }).catch(() => null);
    signedOut('signedOut');
  });

  const deleteButton = $('.delete-account');
  deleteButton.addEventListener('click', () => second(deleteButton, deleteButton.dataset.sure, async () => {
    const res = await api('me', { method: 'DELETE' }).catch(() => null);
    if (res?.status === 204) return signedOut('deleted');
    say(deleteButton.nextElementSibling, 'failed');
  }));

  // ---- Which view -----------------------------------------------------------------------------------------------------

  async function load() {
    let res;
    try {
      res = await api('me');
    } catch {
      return show('standin');
    }
    if (res.status === 401) return signedOut(signInStatus.dataset.state || '');
    if (!res.ok) return show('standin');
    const me = await res.json();
    page.querySelector('.email').textContent = me.account.email;
    learners = me.learners;
    drawLearners();
    show('in');
  }

  // On opening the page, and again when a link is followed while it is already open (then only the #fragment changes,
  // and the page doesn't reload).
  async function arrive() {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
    if (token) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      const res = await api('auth/verify', { method: 'POST', body: { token } }).catch(() => null);
      if (res?.status === 400) say(signInStatus, 'badLink', signIn);
    }
    load();
  }
  window.addEventListener('hashchange', arrive);
  arrive();
})();
