// The bottom of the page: it rises into view the first time it scrolls in. Its enquiry form is run by enquiry.js, the
// same script as the contact page's.

(() => {
  const footer = document.querySelector('.footer');
  if (!footer) return;

  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    footer.classList.add('pending');
    const reveal = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        footer.classList.remove('pending');
        reveal.disconnect();
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    reveal.observe(footer);
  }

  // TRYOUT "Email form: Behind a button": the form opens when asked for.
  const showForm = footer.querySelector('.show-form');
  showForm.addEventListener('click', () => {
    footer.classList.add('form-open');
    showForm.setAttribute('aria-expanded', 'true');
    footer.querySelector('.enquiry input').focus();
  });
})();
