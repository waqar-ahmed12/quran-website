// The enquiry form, on the contact page and (as a tryout) at the bottom of the landing page. It checks the fields and
// sends them as JSON to the form's action, the site's own API: POST /api/v1/enquiries (docs/architecture/05-api.md).
//
// The browser's own checks (required, type="email") decide what's wrong with a field, and this shows the reason under
// it in the page's words (the field's data-missing and data-invalid) instead of the browser's bubbles. A field is
// checked when the visitor leaves it with something typed, again as they fix it, and all of them on sending, when the
// first one that's wrong gets the focus (ui-ux-pro-max: error-placement, inline-validation, focus-management). The
// server checks again, and a field it refuses gets the same words. Every message is a data- attribute on the page, so
// each one has its text field in the options panel.

(() => {
  for (const form of document.querySelectorAll('form.enquiry')) {
    // The fields with a reason to show under them: the hidden bot trap and the optional ones have none.
    const checked = [...form.querySelectorAll('[aria-describedby]')];
    const send = form.querySelector('[type="submit"]');
    const status = form.querySelector('.status');
    const zone = form.elements.namedItem('timezone');

    // The time zone fills itself in from this device, so lesson times can be suggested; it can be changed.
    const fillZone = () => {
      if (!zone || zone.value) return;
      try {
        zone.value = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch {
        // an old browser: the field stays empty, and it is optional
      }
    };
    fillZone();

    // Shows a reason under a field, or clears it, and returns whether the field is fine.
    const show = (field, reason) => {
      const error = document.getElementById(field.getAttribute('aria-describedby'));
      error.textContent = reason;
      error.hidden = !reason;
      field.setAttribute('aria-invalid', reason ? 'true' : 'false');
      return !reason;
    };
    const check = (field) => {
      const { valueMissing, typeMismatch } = field.validity;
      return show(field, valueMissing ? field.dataset.missing : typeMismatch ? field.dataset.invalid : '');
    };

    for (const field of checked) {
      field.addEventListener('blur', () => {
        if (field.value) check(field);
      });
      field.addEventListener('input', () => {
        if (field.getAttribute('aria-invalid') === 'true') check(field); // the reason goes as soon as it's fixed
      });
    }

    // Puts one of the form's messages (data-sending, -sent, -failed, -standin or -busy) under the button.
    const say = (state) => {
      status.dataset.state = state;
      status.textContent = form.dataset[state] || '';
    };

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const wrong = checked.filter((field) => !check(field));
      if (wrong.length) return wrong[0].focus();
      const action = form.getAttribute('action');
      if (!action) return say('standin');
      say('sending');
      send.disabled = true;
      try {
        const response = await fetch(action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(Object.fromEntries(new FormData(form))),
        });
        if (response.ok) {
          form.reset();
          fillZone();
          return say('sent');
        }
        // No API where this page is served: the static preview (serve.js), or online before phase G.
        if (response.status === 404 || response.status === 405) return say('standin');
        if (response.status === 429) return say('busy');
        if (response.status === 422) {
          const refused = ((await response.json()).errors || [])
            .map(({ field, problem }) => [form.elements.namedItem(field), problem])
            .filter(([field]) => field?.getAttribute?.('aria-describedby'));
          for (const [field, problem] of refused) {
            show(field, problem === 'missing' ? field.dataset.missing : field.dataset.invalid || field.dataset.missing);
          }
          if (refused.length) {
            say('');
            return refused[0][0].focus();
          }
        }
        say('failed');
      } catch {
        say('failed');
      } finally {
        send.disabled = false;
      }
    });
  }
})();
