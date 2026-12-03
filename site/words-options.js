// TEMPORARY, preview only: a text field for every line Claude wrote on a page (the user's standing rule,
// WEBSITE-BUILD.md §7). Elements marked data-words edit their own text; data-words-attr lists attributes the page reads
// ("attribute|label;attribute|label"), as on the Qaida pages. "Copy the words" puts every line on the clipboard, to
// paste to Claude. Used by the contact and account pages; delete it and their <script> lines once the words are chosen.

(() => {
  const panel = document.createElement('details');
  panel.className = 'tryout';
  const summary = document.createElement('summary');
  summary.textContent = 'Options';
  panel.append(summary);

  const fields = [];
  const add = (label, initial, pick) => {
    const row = document.createElement('div');
    const name = document.createElement('span');
    name.textContent = label;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = initial;
    input.setAttribute('aria-label', label);
    input.addEventListener('input', () => pick(input.value));
    row.append(name, input);
    panel.append(row);
    fields.push([label, input]);
  };

  for (const node of document.querySelectorAll('[data-words], [data-words-attr]')) {
    if (node.dataset.words) add(node.dataset.words, node.textContent.trim(), (v) => (node.textContent = v));
    for (const pair of (node.dataset.wordsAttr || '').split(';').filter(Boolean)) {
      const [attribute, label] = pair.split('|');
      add(label, node.getAttribute(attribute), (v) => node.setAttribute(attribute, v));
    }
  }

  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy the words';
  copy.addEventListener('click', async () => {
    await navigator.clipboard.writeText(fields.map(([label, input]) => `${label}: ${input.value}`).join('\n'));
    copy.textContent = 'Copied';
  });
  const row = document.createElement('div');
  row.append(copy);
  panel.append(row);
  document.body.append(panel);
})();
