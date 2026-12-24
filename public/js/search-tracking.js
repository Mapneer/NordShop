(() => {
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').trim();
  const showStatus = (form, message, isError = false) => {
    let status = document.getElementById('cs-search-airtable-status');
    if (!status) {
      status = document.createElement('p');
      status.id = 'cs-search-airtable-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      const panel = document.getElementById('cs-search-panel');
      if (panel) panel.insertBefore(status, panel.firstChild);
      else { status.dataset.flottant = '1'; document.body.appendChild(status); }
    }
    status.style.cssText = 'margin:0;padding:8px 12px;border-radius:12px;background:#fff;box-shadow:0 4px 18px rgba(0,0,0,.12);font-size:13px;line-height:1.35;display:block;color:' + (isError ? '#9d2424' : '#191c1f');
    if (status.dataset.flottant) status.style.cssText += ';position:fixed;left:16px;right:16px;bottom:84px;max-width:420px;margin:0 auto;border-radius:0;border:1px solid #111;text-align:center;z-index:9999';
    status.textContent = message;
    clearTimeout(status._t);
    status._t = setTimeout(() => { status.style.display = 'none'; }, 6000);
  };
  const focusProduct = (product, attempt = 0) => {
    if (!product || !product.name) return false;
    const key = normalize(product.name);
    const target = [...document.querySelectorAll('[data-product-name]')]
      .find(el => el.getAttribute('data-product-name') === key);
    if (!target && attempt === 0) {
      const allBtn = [...document.querySelectorAll('#boutique [aria-pressed]')].find(b => b.textContent.indexOf('Tous') === 0);
      if (allBtn && allBtn.getAttribute('aria-pressed') === 'false') allBtn.click();
    }
    if (!target && attempt < 8) {
      window.setTimeout(() => focusProduct(product, attempt + 1), 250);
      return false;
    }
    if (!target) return false;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    target.classList.add('cs-search-highlight');
    window.setTimeout(() => target.classList.remove('cs-search-highlight'), 2200);
    return true;
  };
  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const input = form.querySelector('input[type="search"]');
    if (!input) return;
    event.preventDefault();
    event.stopPropagation();
    const query = String(input.value || '').trim();
    if (query.length < 2) {
      showStatus(form, 'Saisissez au moins deux caractères pour lancer la recherche.', true);
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    if (button) { button.disabled = true; button.setAttribute('aria-busy', 'true'); }
    showStatus(form, 'Recherche en cours…');
    try {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ query, page: window.location.pathname || '/' })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.tracked !== true) throw new Error(result.error || 'La recherche n’a pas pu être enregistrée.');
      const count = Number(result.count || 0);
      if (count > 0) {
        const first = (result.products || [])[0];
        if (first) focusProduct(first);
        showStatus(form, `${count} produit(s) correspondant(s).`);
      } else {
        showStatus(form, 'Aucun produit correspondant pour le moment.');
      }
    } catch (error) {
      console.error('Suivi de recherche Airtable :', error);
      showStatus(form, 'La recherche est momentanément indisponible.', true);
    } finally {
      if (button) { button.disabled = false; button.removeAttribute('aria-busy'); }
    }
  }, true);
})();
