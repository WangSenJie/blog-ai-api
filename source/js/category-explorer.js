'use strict';

(() => {
  const explorer = document.querySelector('.category-explorer');
  if (!explorer) return;

  const pickers = explorer.querySelectorAll('.category-explorer__picker');
  explorer.addEventListener('click', event => {
    const picker = event.target.closest('.category-explorer__picker');
    if (picker && !picker.classList.contains('is-active')) {
      explorer.classList.add('has-selection');
      for (const button of pickers) {
        const selected = button === picker;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-pressed', String(selected));
        document.getElementById(button.getAttribute('aria-controls')).hidden = !selected;
      }
      return;
    }

    const toggle = event.target.closest('.category-explorer__branch-toggle');
    if (!toggle) return;
    const branch = toggle.closest('.category-explorer__branch');
    const open = branch.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
    branch.querySelector(':scope > .category-explorer__branch-body').inert = !open;
  });
})();
