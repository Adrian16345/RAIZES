/* ============================================
   RAÍZES DO NORDESTE — App.js (Global Logic)
   ============================================ */

// ---- Helpers ----
function escapeHTML(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }

// ---- Cart State (localStorage) ----
// Cada linha do carrinho: { uid, id, name, price, img, qty, note, category?, seasonal? }
// A mesma comida com observações diferentes ocupa linhas diferentes.
const Cart = {
  KEY: 'raizes_cart',
  COUPON_KEY: 'raizes_coupon',
  SERVICE_FEE: 2.00,
  MAX_QTY: 20,      // limite por linha
  NOTE_MAX: 80,
  listeners: [],

  // Cupons de demonstração (em produção viriam da API)
  COUPONS: {
    TAPIOCA10: { label: '10% em tapiocas', type: 'pct', value: 10, cats: ['tapiocas'] },
    JUNINO15: { label: '15% nos itens juninos', type: 'pct', value: 15, seasonalOnly: true },
    RAIZES5: { label: 'R$ 5,00 em pedidos a partir de R$ 30,00', type: 'fixed', value: 5, min: 30 }
  },

  // Registra uma função chamada sempre que o carrinho mudar (e ao carregar a página)
  onChange(fn) { this.listeners.push(fn); },

  newUid() { return 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },

  cleanNote(note) { return String(note == null ? '' : note).replace(/\s+/g, ' ').trim().slice(0, this.NOTE_MAX); },

  getItems() {
    let raw;
    try { raw = JSON.parse(localStorage.getItem(this.KEY)); } catch { raw = null; }
    if (!Array.isArray(raw)) return [];
    let dirty = false;
    const items = raw
      .filter(i => i && typeof i === 'object' && Number.isFinite(+i.id) && Number.isFinite(+i.price) && +i.qty > 0)
      .map(i => {
        const n = { ...i, id: +i.id, price: +i.price, qty: Math.min(Math.floor(+i.qty), this.MAX_QTY), note: typeof i.note === 'string' ? i.note : '' };
        if (!n.uid) { n.uid = this.newUid(); dirty = true; }   // carrinhos salvos por versões anteriores
        return n;
      });
    if (dirty || items.length !== raw.length) {
      try { localStorage.setItem(this.KEY, JSON.stringify(items)); } catch { /* sem armazenamento */ }
    }
    return items;
  },

  saveItems(items) {
    try { localStorage.setItem(this.KEY, JSON.stringify(items)); } catch { /* sem armazenamento */ }
    this.updateBadge();
  },

  // product: { id, name, price, img, category?, seasonal? } — retorna true se adicionou algo
  addItem(product, qty = 1, note = '') {
    qty = Math.max(1, Math.floor(+qty) || 1);
    note = this.cleanNote(note);
    const items = this.getItems();
    const existing = items.find(i => i.id === product.id && i.note === note);
    let added;
    if (existing) {
      added = Math.min(qty, this.MAX_QTY - existing.qty);
      if (added > 0) existing.qty += added;
    } else {
      added = Math.min(qty, this.MAX_QTY);
      items.push({ ...product, note, qty: added, uid: this.newUid() });
    }
    if (added <= 0) {
      Toast.show(`Limite de ${this.MAX_QTY} unidades por item atingido.`, 'warning');
      return false;
    }
    this.saveItems(items);
    const label = added > 1 ? `${added}x ${product.name}` : product.name;
    if (added < qty) Toast.show(`${label} adicionado. Limite de ${this.MAX_QTY} unidades por item.`, 'warning');
    else Toast.show(`${label} adicionado ao carrinho!`, 'success');
    return true;
  },

  // --- operações por linha (uid) ---
  removeLine(uid) { this.saveItems(this.getItems().filter(i => i.uid !== uid)); },

  setQty(uid, qty) {
    qty = Math.floor(+qty);
    if (!(qty >= 1)) { this.removeLine(uid); return; }
    const items = this.getItems();
    const it = items.find(i => i.uid === uid);
    if (!it) return;
    if (qty > this.MAX_QTY) Toast.show(`Limite de ${this.MAX_QTY} unidades por item.`, 'warning');
    it.qty = Math.min(qty, this.MAX_QTY);
    this.saveItems(items);
  },

  setNote(uid, note) {
    note = this.cleanNote(note);
    const items = this.getItems();
    const it = items.find(i => i.uid === uid);
    if (!it || it.note === note) return;
    it.note = note;
    const twin = items.find(i => i !== it && i.id === it.id && i.note === note); // junta linhas idênticas
    if (twin) { twin.qty = Math.min(this.MAX_QTY, twin.qty + it.qty); items.splice(items.indexOf(it), 1); }
    this.saveItems(items);
  },

  // --- compatibilidade com o código antigo (por id do produto) ---
  removeItem(id) { this.saveItems(this.getItems().filter(i => i.id !== id)); },
  updateQty(id, qty) {
    const items = this.getItems();
    const item = items.find(i => i.id === id);
    if (item) { item.qty = Math.min(this.MAX_QTY, Math.max(1, qty)); this.saveItems(items); }
  },

  getTotal() {                       // subtotal (sem taxa e sem desconto)
    return round2(this.getItems().reduce((sum, i) => sum + i.price * i.qty, 0));
  },

  getCount() {
    return this.getItems().reduce((sum, i) => sum + i.qty, 0);
  },

  clear() {
    try { localStorage.removeItem(this.KEY); localStorage.removeItem(this.COUPON_KEY); } catch { /* */ }
    this.updateBadge();
  },

  // Revalida o carrinho com o catálogo: remove itens que saíram do cardápio ou ficaram
  // indisponíveis e atualiza nome/preço. Retorna { removed: [nomes], updated: [nomes] }.
  sync() {
    const result = { removed: [], updated: [] };
    if (typeof products === 'undefined') return result;     // página sem catalogo.js
    const before = this.getItems();
    const after = [];
    before.forEach(i => {
      const p = products.find(x => x.id === i.id);
      if (!p || p.available === false) { result.removed.push(i.name); return; }
      if (p.price !== i.price) result.updated.push(p.name);
      after.push({ ...i, name: p.name, price: p.price, img: p.img, category: p.category, seasonal: p.seasonal });
    });
    if (JSON.stringify(before) !== JSON.stringify(after)) this.saveItems(after);
    return result;
  },

  // --- cupom ---
  getCouponCode() { try { return localStorage.getItem(this.COUPON_KEY) || ''; } catch { return ''; } },

  evalCoupon(code, items) {
    const def = this.COUPONS[code];
    if (!def) return { ok: false, reason: 'Cupom inválido ou expirado.' };
    const info = i => (typeof products !== 'undefined' && products.find(p => p.id === i.id)) || i;
    const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
    if (def.min && subtotal < def.min) return { ok: false, reason: `Este cupom vale para pedidos a partir de ${formatCurrency(def.min)}.` };
    let base = subtotal;
    if (def.cats || def.seasonalOnly) {
      base = items.filter(i => { const p = info(i); return (!def.cats || def.cats.includes(p.category)) && (!def.seasonalOnly || p.seasonal); })
                  .reduce((s, i) => s + i.price * i.qty, 0);
      if (base <= 0) return { ok: false, reason: `Adicione itens elegíveis ao carrinho (${def.label}).` };
    }
    const amount = def.type === 'pct' ? base * def.value / 100 : Math.min(def.value, subtotal);
    return { ok: true, amount: round2(amount) };
  },

  applyCoupon(raw) {
    const code = String(raw || '').trim().toUpperCase();
    if (!code) return { ok: false, error: 'Digite um cupom.' };
    const r = this.evalCoupon(code, this.getItems());
    if (!r.ok) return { ok: false, error: r.reason };
    try { localStorage.setItem(this.COUPON_KEY, code); } catch { /* */ }
    this.updateBadge();
    return { ok: true, code, amount: r.amount };
  },

  removeCoupon() {
    try { localStorage.removeItem(this.COUPON_KEY); } catch { /* */ }
    this.updateBadge();
  },

  // Totais do pedido: subtotal, desconto do cupom (se válido para o carrinho atual), taxa e total
  getTotals() {
    const items = this.getItems();
    const count = items.reduce((s, i) => s + i.qty, 0);
    const subtotal = round2(items.reduce((s, i) => s + i.price * i.qty, 0));
    const code = this.getCouponCode();
    let coupon = null, discount = 0;
    if (code && this.COUPONS[code]) {
      const r = this.evalCoupon(code, items);
      coupon = { code, label: this.COUPONS[code].label, ok: r.ok, reason: r.reason || '', amount: r.ok ? r.amount : 0 };
      discount = coupon.amount;
    }
    const fee = items.length ? this.SERVICE_FEE : 0;
    const total = Math.max(0, round2(subtotal - discount + fee));
    return { items, count, subtotal, discount, fee, total, coupon };
  },

  updateBadge() {
    const badges = document.querySelectorAll('.cart-badge');
    const count = this.getCount();
    badges.forEach(b => {
      b.textContent = count;
      b.style.display = count > 0 ? 'flex' : 'none';
    });
    this.listeners.forEach(fn => { try { fn(); } catch (e) { console.error(e); } });
  }
};

// ---- Toast Notifications ----
const Toast = {
  container: null,

  init() {
    if (!document.querySelector('.toast-container')) {
      this.container = document.createElement('div');
      this.container.className = 'toast-container';
      document.body.appendChild(this.container);
    } else {
      this.container = document.querySelector('.toast-container');
    }
  },

  show(message, type = 'info', duration = 3000) {
    if (!this.container) this.init();
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
    toast.innerHTML = `<span>${icons[type] || ''}</span><span>${message}</span>`;
    this.container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(100%)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, duration);
  }
};

// ---- LGPD Cookie Banner ----
const LGPD = {
  KEY: 'raizes_lgpd_consent',

  init() {
    if (!localStorage.getItem(this.KEY)) {
      const banner = document.querySelector('.cookie-banner');
      if (banner) {
        setTimeout(() => banner.classList.add('show'), 1000);
      }
    }
  },

  accept() {
    localStorage.setItem(this.KEY, 'accepted');
    const banner = document.querySelector('.cookie-banner');
    if (banner) banner.classList.remove('show');
  },

  reject() {
    localStorage.setItem(this.KEY, 'rejected');
    const banner = document.querySelector('.cookie-banner');
    if (banner) banner.classList.remove('show');
  }
};

// ---- Auth State ----
const Auth = {
  KEY: 'raizes_user',

  getUser() {
    try {
      return JSON.parse(localStorage.getItem(this.KEY));
    } catch { return null; }
  },

  login(user) {
    localStorage.setItem(this.KEY, JSON.stringify(user));
    this.updateUI();
  },

  logout() {
    localStorage.removeItem(this.KEY);
    this.updateUI();
    window.location.href = 'index.html';
  },

  isLoggedIn() {
    return !!this.getUser();
  },

  updateUI() {
    const user = this.getUser();
    const loginBtns = document.querySelectorAll('.login-btn');
    const userMenus = document.querySelectorAll('.user-menu');

    loginBtns.forEach(btn => {
      btn.style.display = user ? 'none' : 'inline-flex';
    });

    userMenus.forEach(menu => {
      if (user) {
        menu.style.display = 'flex';
        const nameEl = menu.querySelector('.user-name');
        if (nameEl) nameEl.textContent = user.name;
      } else {
        menu.style.display = 'none';
      }
    });
  }
};

// ---- Mobile Nav Toggle ----
function toggleMobileNav() {
  const nav = document.querySelector('.navbar-nav');
  if (nav) nav.classList.toggle('open');
}

// ---- Scroll Animation ----
function initScrollAnimations() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('animate-in');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll('.scroll-animate').forEach(el => {
    observer.observe(el);
  });
}

// ---- Format Currency (BRL) ----
function formatCurrency(value) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// ---- Generate Navbar HTML ----
function getNavbarHTML(activePage = '') {
  const user = Auth.getUser();
  const cartCount = Cart.getCount();

  return `
  <nav class="navbar" id="navbar-main">
    <div class="container">
      <a href="index.html" class="navbar-brand">
        <div class="brand-icon">🌿</div>
        <span>Raízes do <span class="text-gradient">Nordeste</span></span>
      </a>
      <div class="navbar-nav" id="navbarNav">
        <a href="index.html" class="${activePage === 'home' ? 'active' : ''}">Início</a>
        <a href="cardapio.html" class="${activePage === 'cardapio' ? 'active' : ''}">Cardápio</a>
        <a href="acompanhamento.html" class="${activePage === 'acompanhamento' ? 'active' : ''}">Meu Pedido</a>
        <a href="fidelidade.html" class="${activePage === 'fidelidade' ? 'active' : ''}">Fidelidade</a>
      </div>
      <div class="navbar-actions">
        <a href="carrinho.html" class="cart-btn" title="Carrinho">
          🛒
          <span class="cart-badge" style="display: ${cartCount > 0 ? 'flex' : 'none'}">${cartCount}</span>
        </a>
        ${user ? `
          <div class="user-menu flex gap-sm">
            <a href="fidelidade.html" class="btn btn-sm btn-secondary" style="font-size:0.8rem;">
              👤 <span class="user-name">${user.name}</span>
            </a>
            <button onclick="Auth.logout()" class="btn btn-sm btn-secondary" title="Sair" style="font-size:0.8rem;">🚪</button>
          </div>
        ` : `
          <a href="login.html" class="btn btn-sm btn-primary login-btn">Entrar</a>
        `}
        <div class="mobile-toggle" onclick="toggleMobileNav()">
          <span></span><span></span><span></span>
        </div>
      </div>
    </div>
  </nav>`;
}

// ---- Generate Footer HTML ----
function getFooterHTML() {
  return `
  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <div class="footer-brand">🌿 Raízes do Nordeste</div>
          <p class="footer-desc">Levando a autêntica culinária nordestina para o dia a dia urbano, com rapidez, qualidade e identidade cultural. Tradição e sabor em cada pedido.</p>
        </div>
        <div>
          <div class="footer-title">Navegação</div>
          <ul class="footer-links">
            <li><a href="index.html">Início</a></li>
            <li><a href="cardapio.html">Cardápio</a></li>
            <li><a href="carrinho.html">Carrinho</a></li>
            <li><a href="fidelidade.html">Fidelidade</a></li>
          </ul>
        </div>
        <div>
          <div class="footer-title">Institucional</div>
          <ul class="footer-links">
            <li><a href="#">Sobre Nós</a></li>
            <li><a href="#">Franquias</a></li>
            <li><a href="#">Trabalhe Conosco</a></li>
            <li><a href="#">Política de Privacidade</a></li>
          </ul>
        </div>
        <div>
          <div class="footer-title">Contato</div>
          <ul class="footer-links">
            <li>📞 (81) 3333-0000</li>
            <li>📧 contato@raizesdonordeste.com.br</li>
            <li>📍 Recife, PE - Brasil</li>
          </ul>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© 2026 Raízes do Nordeste. Todos os direitos reservados.</span>
        <span>Projeto Multidisciplinar — UNINTER</span>
      </div>
    </div>
  </footer>

  <!-- LGPD Cookie Banner -->
  <div class="cookie-banner" id="cookieBanner">
    <div class="cookie-content">
      <p>🍪 Utilizamos cookies e tecnologias semelhantes para melhorar sua experiência. Ao continuar navegando, você concorda com nossa <a href="#" style="color: var(--primary); text-decoration: underline;">Política de Privacidade</a> e com o tratamento dos seus dados conforme a <strong>LGPD</strong> (Lei Geral de Proteção de Dados).</p>
      <div class="cookie-actions">
        <button class="btn btn-primary btn-sm" onclick="LGPD.accept()">Aceitar</button>
        <button class="btn btn-secondary btn-sm" onclick="LGPD.reject()">Recusar</button>
      </div>
    </div>
  </div>`;
}

// ---- Init on DOM Load ----
document.addEventListener('DOMContentLoaded', () => {
  Toast.init();
  Cart.updateBadge();
  LGPD.init();
  Auth.updateUI();
  initScrollAnimations();
});