/* ============================================
   RAÍZES DO NORDESTE — Cardápio Logic
   ============================================ */

// O catálogo (const products) agora vive em catalogo.js — carregue-o antes deste arquivo.


let currentCategory = 'all';

function setCategory(category) {
  currentCategory = category;
  document.querySelectorAll('.category-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.category === category);
  });
  filterProducts();
}

function filterProducts() {
  const search = document.getElementById('searchInput').value.toLowerCase();
  const seasonal = document.getElementById('seasonalFilter').checked;

  let filtered = products.filter(p => {
    const matchCategory = currentCategory === 'all' || p.category === currentCategory;
    const matchSearch = !search || p.name.toLowerCase().includes(search) || p.desc.toLowerCase().includes(search);
    const matchSeasonal = !seasonal || p.seasonal;
    return matchCategory && matchSearch && matchSeasonal;
  });

  renderProducts(filtered);
}

function renderProducts(list) {
  const grid = document.getElementById('productsGrid');
  const empty = document.getElementById('emptyState');

  if (list.length === 0) {
    grid.innerHTML = '';
    empty.style.display = 'block';
    return;
  }

  empty.style.display = 'none';
  grid.innerHTML = list.map(p => `
    <div class="product-card animate-in ${p.available === false ? 'is-unavailable' : ''}" style="position:relative; cursor:pointer;" onclick="openProductModal(${p.id})">
      ${p.seasonal ? '<span class="seasonal-tag">🎉 Junino</span>' : ''}
      <span class="in-cart-tag" data-in-cart="${p.id}" hidden></span>
      <img src="${p.img}" alt="${p.name}" class="product-img" loading="lazy">
      <div class="product-info">
        <div class="product-name">${p.name}</div>
        <div class="product-desc">${p.desc}</div>
        <div class="product-footer">
          <div class="product-price">${formatCurrency(p.price)}</div>
          <button class="btn btn-primary btn-sm" ${p.available === false ? 'disabled' : ''} onclick="event.stopPropagation(); quickAdd(${p.id})">
            ${p.available === false ? 'Indisponível' : '+ Adicionar'}
          </button>
        </div>
      </div>
    </div>
  `).join('');
  refreshCartUI();
}

// ---- Carrinho no cardápio ----
function productToCartItem(p) {
  return { id: p.id, name: p.name, price: p.price, img: p.img, category: p.category, seasonal: p.seasonal };
}

function quickAdd(id) {
  const p = products.find(x => x.id === id);
  if (!p || p.available === false) return;
  Cart.addItem(productToCartItem(p));
}

// Atualiza a barra "Ver carrinho" e o selo "no carrinho" de cada produto
function refreshCartUI() {
  const counts = {};
  Cart.getItems().forEach(i => { counts[i.id] = (counts[i.id] || 0) + i.qty; });
  document.querySelectorAll('[data-in-cart]').forEach(el => {
    const n = counts[el.dataset.inCart] || 0;
    el.hidden = n === 0;
    el.textContent = `🛒 ${n} no carrinho`;
  });
  let bar = document.getElementById('cartBar');
  if (!bar) {
    bar = document.createElement('a');
    bar.id = 'cartBar';
    bar.className = 'cart-bar';
    bar.href = 'carrinho.html';
    document.body.appendChild(bar);
  }
  const count = Cart.getCount();
  bar.hidden = count === 0;
  document.body.classList.toggle('has-cart-bar', count > 0);
  bar.innerHTML = `<span>🛒 Ver carrinho · ${count} ${count === 1 ? 'item' : 'itens'}</span><strong>${formatCurrency(Cart.getTotal())}</strong>`;
  positionCartBar();
}

// Enquanto o aviso de cookies (LGPD) estiver na tela, a barra do carrinho fica acima dele
function positionCartBar() {
  const bar = document.getElementById('cartBar');
  if (!bar) return;
  const banner = document.querySelector('.cookie-banner.show');
  bar.style.bottom = (banner ? banner.offsetHeight + 16 : 16) + 'px';
}
window.addEventListener('resize', positionCartBar);
document.addEventListener('DOMContentLoaded', () => {
  const banner = document.querySelector('.cookie-banner');
  if (banner) new MutationObserver(positionCartBar).observe(banner, { attributes: true, attributeFilter: ['class'] });
});
Cart.onChange(refreshCartUI);

// Product Modal
let modalQty = 1;
let modalProductId = null;

function openProductModal(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  modalQty = 1;
  modalProductId = id;
  const unavailable = p.available === false;

  const overlay = document.createElement('div');
  overlay.className = 'product-modal-overlay active';
  overlay.id = 'productModal';
  overlay.onclick = (e) => { if (e.target === overlay) closeProductModal(); };
  overlay.innerHTML = `
    <div class="product-modal" role="dialog" aria-modal="true" aria-label="${escapeHTML(p.name)}">
      <img src="${p.img}" alt="${escapeHTML(p.name)}" class="product-modal-img">
      <div class="product-modal-body">
        <h3>${escapeHTML(p.name)}</h3>
        ${p.seasonal ? '<span class="badge badge-warning mb-md" style="display:inline-flex">🎉 Edição Junina</span>' : ''}
        <p class="desc">${escapeHTML(p.desc)}</p>
        <div class="price-row">
          <span class="modal-price" id="modalPrice">${formatCurrency(p.price)}</span>
          <div class="qty-control">
            <button onclick="changeModalQty(-1, ${p.price})" aria-label="Diminuir quantidade">−</button>
            <span class="qty-value" id="modalQty">1</span>
            <button onclick="changeModalQty(1, ${p.price})" aria-label="Aumentar quantidade">+</button>
          </div>
        </div>
        <div class="form-group" style="margin-bottom:var(--space-lg)">
          <label class="form-label" for="modalNote">Observação (opcional)</label>
          <textarea id="modalNote" class="form-input" rows="2" maxlength="${Cart.NOTE_MAX}" placeholder="Ex.: sem cebola, bem passado"></textarea>
          <p class="text-xs" style="color:var(--text-muted); margin-top:4px;">Não informe dados pessoais ou de saúde. A observação é vista pela cozinha.</p>
        </div>
        <div class="product-modal-actions">
          <button class="btn btn-primary btn-full" ${unavailable ? 'disabled' : ''} onclick="addFromModal()">
            ${unavailable ? 'Indisponível no momento' : 'Adicionar ao Carrinho'}
          </button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';
}

function closeProductModal() {
  const modal = document.getElementById('productModal');
  if (modal) {
    modal.classList.remove('active');
    setTimeout(() => modal.remove(), 300);
    document.body.style.overflow = '';
  }
}

function changeModalQty(delta, price) {
  modalQty = Math.min(Cart.MAX_QTY, Math.max(1, modalQty + delta));
  document.getElementById('modalQty').textContent = modalQty;
  document.getElementById('modalPrice').textContent = formatCurrency(price * modalQty);
}

function addFromModal() {
  const p = products.find(x => x.id === modalProductId);
  if (!p || p.available === false) return;
  const note = document.getElementById('modalNote').value;
  Cart.addItem(productToCartItem(p), modalQty, note);
  closeProductModal();
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeProductModal(); });

// Init
document.addEventListener('DOMContentLoaded', () => {
  const unit = localStorage.getItem('raizes_unit');
  document.getElementById('unitLabel').textContent = unit ? `📍 ${unit}` : '📍 Selecione uma unidade na página inicial';
  const sync = Cart.sync();   // tira do carrinho o que saiu do cardápio e atualiza preços
  if (sync.removed.length) Toast.show(`Removido do carrinho (indisponível): ${sync.removed.join(', ')}`, 'warning', 5000);
  renderProducts(products);
});
