function setUsernameThaiWarning(hasThai) {
  const wrap = $("#memberNameWrap");
  const msg = $("#memberAuthMessage");
  let banner = document.getElementById("usernameThaiAlert");
  if (hasThai) {
    if (!banner && wrap) {
      banner = document.createElement("div");
      banner.id = "usernameThaiAlert";
      banner.className = "username-alert-banner";
      banner.setAttribute("role", "alert");
      banner.textContent = "ใช้ภาษาอังกฤษเท่านั้น";
      wrap.appendChild(banner);
    }
    if (msg) msg.textContent = "ใช้ภาษาอังกฤษเท่านั้น";
  } else {
    banner?.remove();
    if (msg && msg.textContent === "ใช้ภาษาอังกฤษเท่านั้น") msg.textContent = "";
  }
}
document.addEventListener("input", e => {
  if (e.target && e.target.id === "memberUsername") {
    setUsernameThaiWarning(/[\u0E00-\u0E7F]/.test(e.target.value || ""));
  }
});

const defaultProducts = [
  { id: 1, name: "ไอดีเริ่มต้น พร้อมเล่น", category: "starter", price: 199, emoji: "🎮", badge: "เริ่มต้น", stock: 2, image: "", level: "", bind: "", highlights: "", description: "เหมาะสำหรับผู้เล่นที่อยากเริ่มต้นใหม่ ตรวจสอบรายละเอียดก่อนสั่งซื้อ" },
  { id: 2, name: "ไอดีสายสะสม", category: "premium", price: 350, emoji: "🏆", badge: "ยอดนิยม", stock: 1, image: "", level: "", bind: "", highlights: "", description: "ไอดีสำหรับสายสะสม โปรดตรวจสอบรายการที่ได้รับก่อนซื้อ" },
  { id: 3, name: "ไอดีตัวละครหายาก", category: "rare", price: 590, emoji: "✨", badge: "หายาก", stock: 1, image: "", level: "", bind: "", highlights: "", description: "รายการตัวละครหายากสำหรับผู้ที่กำลังตามหา" },
  { id: 4, name: "ไอดีพร้อมลุย", category: "starter", price: 250, emoji: "⚔️", badge: "คุ้มค่า", stock: 3, image: "", level: "", bind: "", highlights: "", description: "ตัวเลือกสำหรับผู้เล่นที่อยากได้บัญชีพร้อมใช้งาน" },
  { id: 5, name: "ไอดีพรีเมียมจัดเต็ม", category: "premium", price: 890, emoji: "👑", badge: "พรีเมียม", stock: 1, image: "", level: "", bind: "", highlights: "", description: "บัญชีระดับพรีเมียม รายละเอียดสิ่งที่ได้รับแสดงในหน้ารายละเอียด" },
  { id: 6, name: "ไอดีคอลเลกชันพิเศษ", category: "rare", price: 1290, emoji: "💎", badge: "คอลเลกชัน", stock: 1, image: "", level: "", bind: "", highlights: "", description: "ไอดีคอลเลกชันพิเศษ กรุณายืนยันข้อมูลและสถานะสินค้า" }
];

const defaultSettings = {
  homeTitle: "ยินดีต้อนรับสู่ DoctorStore",
  homeSubtitle: "เลือกไอดีที่ใช่ พร้อมรายละเอียดครบถ้วนและบริการดูแลจากทีมงาน",
  homeAnnouncement: "🎮 DoctorStore — ร้านค้าไอดี LINE Rangers",
  homeTagTop: "✦ คัดไอดีคุณภาพ",
  homeTagBottom: "⚡ อัปเดตสินค้าใหม่",
  homeImage: "",
  homeBackground: "",
  homeHeroOverlayText: "",
  homeHeroTextColor: "#ffffff",
  bankName: "ธนาคารกสิกรไทย",
  bankLogo: "kasikorn-bank-logo.png",
  accountName: "ยังไม่ระบุชื่อบัญชี — ตั้งค่าได้ในหลังบ้าน",
  accountNumber: "",
  qrImage: "",
  payNote: "ตรวจสอบชื่อบัญชีและยอดโอนให้ตรงก่อนชำระ",
  walletPhone: "",
  walletName: "",
  tmQrName: "TrueMoney Wallet",
  tmQrImage: ""
};

let adminAuthenticated = false;
let adminTopupPage = 1, adminOrderPage = 1, adminLuckyDrawPage = 1;
const ADMIN_HISTORY_PAGE_SIZE = 30;
const ADMIN_PERSIST_KEYS = new Set(["products", "settings", "topups", "orders", "balance"]);
const $ = s => document.querySelector(s);
const money = n => "฿" + Number(n || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const load = (k, f) => {
  try {
    return JSON.parse(localStorage.getItem("ds_" + k) ?? localStorage.getItem("lb_" + k)) ?? f;
  } catch {
    return f;
  }
};
// ย้ายรูป Data URL ไปเก็บใน Supabase Storage ผ่าน Worker ก่อนบันทึกข้อมูลลง D1
async function uploadImageDataUrl(dataUrl) {
  const blob = await fetch(dataUrl).then(response => response.blob());
  if (!blob.type || !blob.type.startsWith("image/")) throw new Error("ไฟล์ที่เลือกไม่ใช่รูปภาพ");
  if (blob.size > 10 * 1024 * 1024) throw new Error("รูปภาพต้องมีขนาดไม่เกิน 10 MB");
  const form = new FormData();
  form.append("file", blob, "doctorstore-upload");
  const response = await fetch("/api/admin/images", {
    method: "POST", credentials: "same-origin", body: form
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "อัปโหลดรูปภาพไปยัง Supabase Storage ไม่สำเร็จ");
  return data.url;
}

async function moveDataImagesToSupabase(value) {
  if (typeof value === "string") {
    if (value.startsWith("data:image/")) return await uploadImageDataUrl(value);
    // Do not silently save dead R2 paths after the R2 binding is removed.
    if (value.startsWith("/media/") || /^https?:\/\/[^/]+\/media\//i.test(value)) {
      throw new Error("พบรูปภาพเดิมที่ยังอ้างอิง R2 (/media/). กรุณาตรวจสอบและย้ายรูปเดิมไป Supabase ก่อนบันทึกหรือ Deploy");
    }
    return value;
  }
  if (Array.isArray(value)) {
    const result = [];
    for (const item of value) result.push(await moveDataImagesToSupabase(item));
    return result;
  }
  if (value && typeof value === "object") {
    const result = {};
    for (const [key, item] of Object.entries(value)) result[key] = await moveDataImagesToSupabase(item);
    return result;
  }
  return value;
}

const save = async (k, v) => {
  try {
    let value = v;
    const isAdminData = ADMIN_PERSIST_KEYS.has(k);
    if (adminAuthenticated && isAdminData && (k === "products" || k === "settings")) {
      // Convert uploaded images first, but do not mutate the live state until D1 confirms the write.
      value = await moveDataImagesToSupabase(v);
    }
    if ((k === "products" || k === "settings") && !adminAuthenticated) {
      throw new Error("เซสชันผู้ดูแลหมดอายุ กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่");
    }
    if (adminAuthenticated && isAdminData) {
      const response = await fetch("/api/admin/data", {
        method: "PUT", credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: k, value })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false || data.success === false) throw new Error(data.error || data.message || "บันทึกฐานข้อมูลไม่สำเร็จ");
    }
    if (!new Set(["balance", "topups", "orders"]).has(k)) {
      try { localStorage.setItem("ds_" + k, JSON.stringify(value)); } catch { /* server is the source of truth */ }
    }
    if (k === "products") products = value;
    if (k === "settings") settings = { ...defaultSettings, ...value };
    return true;
  } catch (error) {
    console.error(`DoctorStore save(${k}) failed:`, error);
    toast("บันทึกไม่สำเร็จ: " + (error?.message || "เกิดข้อผิดพลาด"));
    return false;
  }
};
async function hydratePublicStore() {
  try {
    const r = await fetch("/api/store", { credentials: "same-origin", cache: "no-store" });
    if (!r.ok) return;
    const { data = {} } = await r.json();
    if (Array.isArray(data.products)) products = data.products;
    if (data.settings && typeof data.settings === "object") settings = { ...defaultSettings, ...data.settings };
    await hydrateLuckyBoxPublic();
  } catch (err) { console.warn("โหลดข้อมูลร้านจากเซิร์ฟเวอร์ไม่สำเร็จ", err); }
}
async function hydrateAdminStore() {
  const r = await fetch("/api/admin/data", { credentials: "same-origin", cache: "no-store" });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || "โหลดข้อมูลหลังบ้านไม่สำเร็จ");
  const d = data.data || {};
  if (Array.isArray(d.products)) products = d.products;
  if (d.settings && typeof d.settings === "object") settings = { ...defaultSettings, ...d.settings };
  if (Array.isArray(d.topups)) topups = d.topups;
  if (Array.isArray(d.orders)) orders = d.orders;
  if (Number.isFinite(Number(d.balance))) balance = Number(d.balance);
  return Object.keys(d);
}

function readFileAsDataURL(file, cb) {
  if (!file || !file.type.startsWith("image/")) return;
  const reader = new FileReader();
  reader.onload = () => cb(reader.result);
  reader.readAsDataURL(file);
}

let products = load("products", defaultProducts);
let luckyBoxPublic = null;
let luckyBoxAdminData = null;
let selectedLuckyBoxId = "";
let pendingLuckyDrawRequestId = null;
let settings = { ...defaultSettings, ...load("settings", defaultSettings) };
let cart = [];
let activeCategory = "all";
let toastTimer = null;
let balance = 0;
let topups = [];
let orders = [];
let editingProductId = null;
let pendingAdminImageData = "";
let adminCropImage = null;
let pendingQrImageData = "";
let pendingTmQrImageData = "";
let pendingHomeImageData = "";
let pendingHomeBackgroundData = "";
let pendingSlipData = "";
let footerClickCount = 0;
let footerClickTimer = null;
let memberUser = null;
window.__dsMemberUser = null;
let memberMode = "login";
let serverOrders = [];
let memberOrderPage = 1;
let memberOrderTotalPages = 1;
let memberOrderTotalCount = 0;
const MEMBER_ORDER_PAGE_SIZE = 30;
let memberOrderExpanded = true;

function toast(m) {
  const e = $("#toast");
  if (!e) return;
  e.textContent = m;
  e.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => e.classList.remove("show"), 2500);
}

function categoryName(c) {
  return ({ starter: "เริ่มต้น", premium: "พร้อมเล่น", rare: "งานแรร์" })[c] || c;
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

async function hydrateLuckyBoxPublic() {
  try {
    const response = await fetch("/api/lucky-box", { credentials: "same-origin", cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    luckyBoxPublic = data.box ? { ...data.box, prizes: data.prizes || [], remainingPrizes: Number(data.remainingPrizes || 0) } : null;
  } catch (error) { console.warn("โหลด Lucky Box ไม่สำเร็จ", error); }
}

function luckyCartGraphic() {
  return '<span class="lucky-cart-icon" aria-hidden="true">🛒</span>';
}

function renderLuckyBoxCard() {
  if (!luckyBoxPublic) return "";
  const b = luckyBoxPublic;
  const cartIcon = luckyCartGraphic();
  return `<article class="product-card lucky-box-card">
    <button class="product-visual" data-lucky-detail="1"><span class="product-badge">LUCKY BOX</span><span class="product-stock">${b.isActive ? "● พร้อมเล่น" : "● ปิดกล่อง"} · ${b.remainingPrizes} รางวัลคงเหลือ</span><span class="product-placeholder lucky-cart-placeholder">${b.image_url ? `<img src="${escapeHtml(b.image_url)}" alt="${escapeHtml(b.name)}" onerror="this.remove();this.parentElement.classList.add('image-load-failed')">` : '<span class="lucky-image-empty">ยังไม่ได้กำหนดรูปกล่องสุ่ม</span>'}</span></button>
    <div class="product-info"><div class="product-meta"><span>DOCTORSTORE</span><span>กล่องสุ่ม</span></div><h3>${escapeHtml(b.name)}</h3><p>${escapeHtml(b.description || "กล่องสุ่มลุ้นรับรางวัลจาก DoctorStore")}</p><div class="product-bottom"><div class="price">${money(b.price)} <small>/ ครั้ง</small></div><button class="add-btn" data-lucky-detail="1" ${!b.isActive || b.remainingPrizes<=0 || b.roundsRemaining<=0 ? "disabled" : ""}>ดูสินค้า ${cartIcon}</button></div></div>
  </article>`;
}

function showLuckyBoxDetail() {
  if (!luckyBoxPublic) return toast("ยังไม่มี Lucky Box เปิดให้บริการ");
  const b = luckyBoxPublic;
  location.hash = "lucky-box";
  const page = $("#productPage"), content = $("#productPageContent");
  if (!page || !content) return;
  document.body.classList.add("product-page-active");
  $("#productPageCrumb").textContent = b.name;
  const availablePrizes = (b.prizes || []).filter(p => Number(p.remaining_quantity) > 0);
  const prizeRemaining = availablePrizes.reduce((sum, p) => sum + Number(p.remaining_quantity || 0), 0);
  const prizeTotal = (b.prizes || []).reduce((sum, p) => sum + Number(p.total_quantity || 0), 0);
  const prizes = `<div class="product-order-row lb-public-prize"><span>รางวัลคงเหลือทั้งหมด</span><b>${prizeRemaining} / ${prizeTotal}</b></div>`;
  const canDraw = !!b.isActive && b.remainingPrizes > 0 && b.roundsRemaining > 0;
  content.innerHTML = `<div class="product-page-visual"><div class="product-placeholder lucky-cart-placeholder">${b.image_url ? `<img src="${escapeHtml(b.image_url)}" alt="${escapeHtml(b.name)}" onerror="this.closest('.product-page-visual').classList.add('image-load-failed');this.remove()">` : '<div class="lucky-image-empty">ยังไม่ได้กำหนดรูปกล่องสุ่ม</div>'}</div></div><section class="product-page-info"><div class="eyebrow">DOCTORSTORE / กล่องสุ่ม</div><h1>${escapeHtml(b.name)}</h1><p class="product-description">${escapeHtml(b.description || "")}</p><div class="product-page-price">${money(b.price)} / ครั้ง</div><div class="product-order-summary"><h3>สถานะกล่องสุ่ม</h3><div class="product-order-row"><span>สถานะ</span><b>${b.isActive ? "พร้อมเล่น" : "ปิดกล่อง"}</b></div><div class="product-order-row"><span>รางวัลคงเหลือ</span><b>${b.remainingPrizes} ชิ้น</b></div><h3>รายการรางวัลคงเหลือ</h3>${prizes || "<p>ไม่มีรางวัลคงเหลือ</p>"}</div><div class="product-order-summary lucky-quantity-panel"><h3>เลือกจำนวนครั้งที่ต้องการสุ่ม</h3><div class="lucky-quantity-control"><button type="button" class="lucky-quantity-step" data-lucky-qty-step="-1" aria-label="ลดจำนวน">−</button><input id="luckyDrawQuantity" type="number" min="1" max="100" step="1" value="1" inputmode="numeric" aria-label="จำนวนครั้งที่สุ่ม"><button type="button" class="lucky-quantity-step" data-lucky-qty-step="1" aria-label="เพิ่มจำนวน">+</button></div><label class="lucky-quantity-total" for="luckyDrawQuantity">ยอดรวม <strong id="luckyDrawTotal">${money(b.price)}</strong></label><small class="muted">เลือกได้ 1–100 ครั้งต่อคำขอ ระบบจะคิดเครดิตตามจำนวนครั้งที่เลือก</small></div><button class="btn btn-primary product-buy-btn" data-lucky-draw="1" ${!canDraw ? "disabled" : ""}>สุ่มกล่องสุ่ม (${money(b.price)})</button></section>`;
  updateLuckyDrawTotal();
}

function showLuckyRewardNotices(draws = []) {
  const specialDraws = draws.filter(draw => ["compensation", "grand"].includes(String(draw?.prizeType || "").toLowerCase()));
  if (!specialDraws.length) return;
  let modal = $("#luckyRewardNoticeModal");
  if (!modal) {
    modal = document.createElement("section");
    modal.id = "luckyRewardNoticeModal";
    modal.className = "modal feature-modal lucky-reward-notice";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    document.body.appendChild(modal);
  }
  modal.innerHTML = `<div class="modal-head"><div><small>DOCTORSTORE / กล่องสุ่ม</small><h2>ผลรางวัลของคุณ</h2></div><button class="close-btn" type="button" data-lucky-reward-close aria-label="ปิด">×</button></div><div class="feature-body">${specialDraws.map(draw => {
    const isGrand = String(draw.prizeType).toLowerCase() === "grand";
    const code = String(draw.id || "");
    return `<article class="lucky-reward-result"><h3>${isGrand ? "ขอแสดงความยินดี! คุณได้รับ JACKPOT" : "คุณได้รับรางวัลชดเชย"}</h3><p>${isGrand ? "คุณได้รับรางวัลใหญ่จากการสุ่ม Lucky Box" : "คุณได้รับรางวัลชดเชยจากการสุ่ม Lucky Box"}</p><div class="lucky-reward-prize"><span>รางวัลที่ได้รับ</span><b>${escapeHtml(draw.prizeName || "-")}</b></div><div class="lucky-reward-prize"><span>รหัสสินค้า</span><b>${escapeHtml(code || "-")}</b></div><button class="btn btn-ghost" type="button" data-copy-order="${escapeHtml(code)}">คัดลอกรหัสสินค้า</button><p class="muted">กรุณาแคปหน้าจอและคัดลอกรหัสสินค้า เพื่อติดต่อร้านค้ารับการตรวจสอบและดำเนินการต่อครับ</p></article>`;
  }).join("")}</div>`;
  openLayer(modal);
}

function updateLuckyDrawTotal() {
  const input = $("#luckyDrawQuantity");
  if (!input || !luckyBoxPublic) return;
  const quantity = Math.min(100, Math.max(1, Math.floor(Number(input.value) || 1)));
  input.value = String(quantity);
  const total = $("#luckyDrawTotal");
  if (total) total.textContent = money(quantity * Number(luckyBoxPublic.price || 0));
}

async function drawLuckyBox(button) {
  if (!memberUser) { openMemberModal("login"); return; }
  if (!luckyBoxPublic) return toast("ไม่พบกล่องสุ่ม");
  const quantityInput = $("#luckyDrawQuantity");
  const quantity = Math.min(100, Math.max(1, Math.floor(Number(quantityInput?.value) || 1)));
  const totalCost = quantity * Number(luckyBoxPublic.price || 0);
  if (quantity > Number(luckyBoxPublic.roundsRemaining || 0)) return toast("จำนวนรอบที่เลือกเกินรอบที่กล่องเหลือ");
  if (Number(balance || 0) < totalCost) return toast("เครดิตไม่เพียงพอ กรุณาเติมเครดิตก่อนสุ่ม");
  button.disabled = true;
  const outcomes = [];
  try {
    for (let index = 0; index < quantity; index++) {
      button.textContent = `กำลังสุ่ม ${index + 1}/${quantity}…`;
      const requestId = crypto.randomUUID();
      const response = await fetch("/api/lucky-box/draw", {
        method: "POST", credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ boxId: luckyBoxPublic.id, requestId })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `สุ่มครั้งที่ ${index + 1} ไม่สำเร็จ`);
      outcomes.push(result.draw);
      if (result.balance !== undefined) balance = Number(result.balance);
      if (result.closed) break;
    }
    await hydrateLuckyBoxPublic();
    const ordersData = await memberApi("orders", { method: "GET", headers: {} }).catch(() => ({ orders: serverOrders }));
    serverOrders = Array.isArray(ordersData.orders) ? ordersData.orders : serverOrders; memberOrderTotalPages = Number(ordersData.pagination?.totalPages || memberOrderTotalPages); memberOrderTotalCount = Number(ordersData.pagination?.count ?? memberOrderTotalCount);
    renderProducts();
    showLuckyBoxDetail();
    renderProfile();
    if (location.hash.replace(/^#/, "") === "order-history") renderOrderHistory();
    showLuckyRewardNotices(outcomes);
  } catch (error) {
    if (outcomes.length) {
      await hydrateLuckyBoxPublic();
      const ordersData = await memberApi("orders", { method: "GET", headers: {} }).catch(() => ({ orders: serverOrders }));
      serverOrders = Array.isArray(ordersData.orders) ? ordersData.orders : serverOrders; memberOrderTotalPages = Number(ordersData.pagination?.totalPages || memberOrderTotalPages); memberOrderTotalCount = Number(ordersData.pagination?.count ?? memberOrderTotalCount);
      renderProducts();
      showLuckyBoxDetail();
      renderProfile();
      if (location.hash.replace(/^#/, "") === "order-history") renderOrderHistory();
      showLuckyRewardNotices(outcomes);
      toast(`สุ่มสำเร็จ ${outcomes.length} ครั้ง แต่รายการถัดไปไม่สำเร็จ`);
    } else {
      toast(error.message || "สุ่มไม่สำเร็จ");
    }
  } finally {
    const activeButton = document.querySelector('[data-lucky-draw="1"]');
    if (activeButton) {
      activeButton.disabled = !luckyBoxPublic?.isActive || luckyBoxPublic?.remainingPrizes <= 0 || luckyBoxPublic?.roundsRemaining <= 0;
      activeButton.textContent = `สุ่มกล่องสุ่ม (${money(luckyBoxPublic?.price || 0)})`;
    }
  }
}

function luckyBoxDefaultConfig() {
  return { name:"DoctorStore Lucky Box", description:"กล่องสุ่มลุ้นรับรางวัล", imageUrl:"", price:59, maxRounds:1000, isActive:false, prizes:[] };
}
function readLuckyBoxForm() {
  const prizes = [...document.querySelectorAll("#luckyBoxPrizeEditor .lb-prize-card")].map(card => ({
    id: card.dataset.prizeId || undefined,
    name: card.querySelector('[data-prize-field="name"]')?.value.trim() || "",
    description: card.querySelector('[data-prize-field="description"]')?.value.trim() || "",
    imageUrl: card.querySelector('[data-prize-field="imageUrl"]')?.value.trim() || "",
    type: card.querySelector('[data-prize-field="type"]')?.value || "normal",
    mode: card.querySelector('[data-prize-field="mode"]')?.value || "rate",
    quantity: Number(card.querySelector('[data-prize-field="quantity"]')?.value || 0),
    ratePercent: (card.querySelector('[data-prize-field="mode"]')?.value || "rate") === "guaranteed" ? 0 : Number(card.querySelector('[data-prize-field="ratePercent"]')?.value || 0),
    guaranteedRound: card.querySelector('[data-prize-field="guaranteedRound"]')?.value ? Number(card.querySelector('[data-prize-field="guaranteedRound"]').value) : null
  }));
  return {
    ...(selectedLuckyBoxId ? {id:selectedLuckyBoxId} : {}),
    name: $("#lbName")?.value.trim() || "",
    description: $("#lbDescription")?.value.trim() || "",
    imageUrl: $("#lbImageUrl")?.value.trim() || "",
    price: Number($("#lbPrice")?.value || 0),
    maxRounds: Number($("#lbMaxRounds")?.value || 0),
    isActive: !!$("#lbIsActive")?.checked,
    prizes
  };
}
function renderLuckyBoxEditor(config = luckyBoxDefaultConfig()) {
  const c = {...luckyBoxDefaultConfig(), ...(config || {})};
  $("#lbName").value = c.name || "";
  $("#lbDescription").value = c.description || "";
  $("#lbImageUrl").value = c.imageUrl || c.image_url || "";
  $("#lbPrice").value = Number(c.price ?? 59);
  $("#lbMaxRounds").value = Number(c.maxRounds ?? c.max_rounds ?? 1000);
  $("#lbIsActive").checked = !!(c.isActive ?? c.is_active);
  const list = $("#luckyBoxPrizeEditor");
  if (!list) return;
  const prizes = c.prizes || [];
  list.innerHTML = prizes.map((p, i) => {
    const type = p.type || p.prize_type || "normal";
    const mode = p.mode || p.draw_mode || "rate";
    return `<article class="lb-prize-card" data-prize-id="${escapeHtml(p.id || "")}">
      <div class="lb-prize-top"><b>รางวัลที่ ${i+1}</b><button type="button" class="btn btn-ghost lb-remove-prize" data-remove-prize="${i}">ลบรางวัล</button></div>
      <div class="lb-fields">
        <label>ชื่อรางวัล<input data-prize-field="name" value="${escapeHtml(p.name || "")}" placeholder="เช่น ตัวละครแรร์"></label>
        <label>จำนวนทั้งหมด<input data-prize-field="quantity" type="number" min="0" step="1" value="${Number(p.quantity ?? p.total_quantity ?? 1)}"></label>
        <label>ประเภท<select data-prize-field="type">
          <option value="normal" ${type==="normal"?"selected":""}>รางวัลทั่วไป</option>
          <option value="compensation" ${type==="compensation"?"selected":""}>รางวัลชดเชย</option>
          <option value="grand" ${type==="grand"?"selected":""}>รางวัลใหญ่</option>
        </select></label>
        <label>วิธีออก<select data-prize-field="mode">
          <option value="rate" ${mode==="rate"?"selected":""}>สุ่มตามเปอร์เซ็นต์</option>
          <option value="guaranteed" ${mode==="guaranteed"?"selected":""}>ออกตามรอบการันตี</option>
        </select></label>
        <label>โอกาสออก (%) — ใช้เฉพาะ Rate<input data-prize-field="ratePercent" type="number" min="0" max="100" step="0.01" value="${Number(p.ratePercent ?? p.rate_percent ?? 1)}"></label>
        <label>รอบการันตี<input data-prize-field="guaranteedRound" type="number" min="1" step="1" value="${p.guaranteedRound ?? p.guaranteed_round ?? ""}" placeholder="เฉพาะโหมดการันตี"></label>
        <label class="lb-wide">รายละเอียดรางวัล<textarea data-prize-field="description" rows="2" placeholder="รายละเอียดเพิ่มเติม">${escapeHtml(p.description || "")}</textarea></label>
        <label class="lb-wide">ลิงก์รูปรางวัล<input data-prize-field="imageUrl" type="url" value="${escapeHtml(p.imageUrl || p.image_url || "")}" placeholder="https://... (ไม่บังคับ)"></label><label class="lb-wide">อัปโหลดรูปรางวัล<input data-prize-image-upload type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"></label>
      </div>
    </article>`;
  }).join("") || `<div class="lb-empty">ยังไม่มีรางวัล กด “เพิ่มรางวัล” เพื่อเริ่มตั้งค่า</div>`;
  list.querySelectorAll(".lb-prize-card").forEach(card => {
    const mode = card.querySelector('[data-prize-field="mode"]')?.value;
    const rate = card.querySelector('[data-prize-field="ratePercent"]');
    const round = card.querySelector('[data-prize-field="guaranteedRound"]');
    if (rate) rate.disabled = mode === "guaranteed";
    if (round) round.disabled = mode !== "guaranteed";
  });
}

async function loadAdminLuckyBox() {
  const response = await fetch(`/api/admin/lucky-box?page=${adminLuckyDrawPage}&limit=30`, {credentials:"same-origin",cache:"no-store"});
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || "โหลด Lucky Box ไม่สำเร็จ");
  luckyBoxAdminData = data;
  const select = $("#luckyBoxSelect");
  if (select) { select.innerHTML = `<option value="">กล่องใหม่</option>` + (data.boxes||[]).map(b=>`<option value="${escapeHtml(b.id)}">${escapeHtml(b.name)}</option>`).join(""); if (selectedLuckyBoxId && (data.boxes||[]).some(b=>b.id===selectedLuckyBoxId)) select.value=selectedLuckyBoxId; else { selectedLuckyBoxId=(data.boxes||[])[0]?.id || ""; select.value=selectedLuckyBoxId; } }
  const box = (data.boxes || []).find(b=>b.id===selectedLuckyBoxId) || (data.boxes||[])[0];
  renderLuckyBoxEditor(box ? {id:box.id,name:box.name,description:box.description,imageUrl:box.image_url,price:Number(box.price),maxRounds:Number(box.max_rounds),isActive:!!box.is_active,prizes:(box.prizes||[]).map(p=>({id:p.id,name:p.name,description:p.description,imageUrl:p.image_url,type:p.prize_type,mode:p.draw_mode,quantity:Number(p.total_quantity),ratePercent:Number(p.rate_percent),guaranteedRound:p.guaranteed_round===null?null:Number(p.guaranteed_round)}))} : luckyBoxDefaultConfig());
  const stats = $("#luckyBoxAdminStats");
  if (stats) stats.innerHTML = (data.boxes||[]).map(b=>`<div class="admin-item"><div><b>${escapeHtml(b.name)}</b><small>รอบ ${b.rounds_played}/${b.max_rounds} · รางวัลเหลือ ${(b.prizes||[]).reduce((n,p)=>n+Number(p.remaining_quantity),0)} · ${b.is_active?"เปิด":"ปิด"}</small></div></div>`).join("") || "<p class=muted>ยังไม่มี Lucky Box</p>";
  const history = $("#luckyBoxDrawHistory");
  if (history) history.innerHTML = (data.draws||[]).map(d=>`<div class="admin-item"><div><b>รอบ ${d.round_number} · ${escapeHtml(d.prize_name)}</b><small>${escapeHtml(d.username)} (${escapeHtml(d.member_code)}) · ${escapeHtml(d.created_at)}</small></div></div>`).join("") || "<p class=muted>ยังไม่มีประวัติการสุ่ม</p>";
  renderAdminPagination("#luckyBoxDrawPagination", data.pagination, "lucky-draw");
}

function filteredProducts() {
  const q = ($("#searchInput")?.value || "").trim().toLowerCase();
  let a = products.filter(p =>
    (activeCategory === "all" || p.category === activeCategory) &&
    (`${p.name} ${p.description} ${p.highlights || ""} ${p.level || ""} ${categoryName(p.category)}`).toLowerCase().includes(q)
  );
  const sort = $("#sortSelect")?.value;
  if (sort === "low") a.sort((x, y) => x.price - y.price);
  if (sort === "high") a.sort((x, y) => y.price - x.price);
  return a;
}

function renderProducts() {
  const a = filteredProducts();
  const countEl = $("#productCount");
  // Lucky Box is pinned to the first (All) category only.
  // Other category tabs should show only their matching products.
  const showLuckyBox = activeCategory === "all" && !!luckyBoxPublic;
  if (countEl) countEl.textContent = a.length + (showLuckyBox ? 1 : 0);
  const grid = $("#productGrid");
  if (grid) {
    grid.innerHTML = (showLuckyBox ? renderLuckyBoxCard() : "") + a.map(p => `
      <article class="product-card">
        <button class="product-visual" data-detail="${p.id}">
          <span class="product-badge">${escapeHtml(p.badge || "สินค้า")}</span>
          <span class="product-stock">${p.stock > 0 ? `● พร้อมขาย (${p.stock})` : "● สินค้าหมด"}</span>
          ${p.image ? `<img class="${p.imageFit === "contain" ? "image-fit-contain" : "image-fit-cover"}" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}">` : escapeHtml(p.emoji || "🎮")}
        </button>
        <div class="product-info">
          <div class="product-meta"><span>LINE RANGERS</span><span>${categoryName(p.category)}</span></div>
          <h3>${escapeHtml(p.name)}</h3>
          <p>${escapeHtml((p.description || "").slice(0, 76))}${(p.description || "").length > 76 ? "…" : ""}</p>
          <div class="product-bottom">
            <div class="price">${money(p.price)} <small>/ ไอดี</small></div>
            <button class="add-btn" data-detail="${p.id}" ${p.stock <= 0 ? "disabled" : ""}>ดูสินค้า <span aria-hidden="true">🛒</span></button>
          </div>
        </div>
      </article>
    `).join("");
  }
  $("#emptyState")?.classList.toggle("hidden", a.length !== 0);
}

function renderCart() {
  const countEl = $("#cartCount");
  if (countEl) countEl.textContent = cart.length;
  const totalEl = $("#cartTotal");
  if (totalEl) totalEl.textContent = money(cart.reduce((s, p) => s + p.price, 0));
  const itemsEl = $("#cartItems");
  if (itemsEl) {
    itemsEl.innerHTML = cart.length
      ? cart.map(p => `
          <div class="cart-line">
            <div class="cart-line-icon">${p.image ? `<img src="${escapeHtml(p.image)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:12px;">` : escapeHtml(p.emoji || "🎮")}</div>
            <div class="cart-line-main"><b>${escapeHtml(p.name)}</b><small>${money(p.price)}</small></div>
            <button class="remove-item" data-remove="${p.id}">นำออก</button>
          </div>
        `).join("")
      : `<div class="cart-empty">🛒<b>ยังไม่มีสินค้าในตะกร้า</b><span>เลือกไอดีที่สนใจเพื่อเริ่มต้น</span></div>`;
  }
}

function openLayer(el) {
  if (!el) return;
  // บัญชีสมาชิกแบบ Popup ใช้เฉพาะตอนยังไม่ได้เข้าสู่ระบบเท่านั้น
  // สมาชิกที่เข้าสู่ระบบแล้วให้ใช้หน้าโปรไฟล์/บัญชีแทน
  if (el.id === "accountModal" && memberUser) return;
  $("#overlay")?.classList.add("show");
  el.classList.add("open");
}

function closeLayers() {
  $("#overlay")?.classList.remove("show");
  document.querySelectorAll(".modal.open,.drawer.open").forEach(x => x.classList.remove("open"));
}

function addToCart(id) {
  const p = products.find(x => x.id === id);
  if (!p || p.stock <= 0) return toast("สินค้าหมดแล้ว");
  if (cart.some(x => x.id === id)) return toast("สินค้านี้อยู่ในตะกร้าแล้ว");
  cart.push({ ...p });
  renderCart();
  toast("เพิ่มสินค้าในตะกร้าแล้ว");
}

function showDetail(id) {
  const p = products.find(x => Number(x.id) === Number(id));
  if (!p) return;
  location.hash = `product-${p.id}`;
  renderProductPage(p.id);
}

let purchaseProduct = null;
function renderProductPage(id) {
  const p = products.find(x => Number(x.id) === Number(id));
  const page = $("#productPage");
  const content = $("#productPageContent");
  if (!p || !page || !content) return;
  $("#productPageCrumb").textContent = p.name || "รายละเอียดสินค้า";
  const specs = [
    p.level ? `<div><span>เลเวล / แรงก์</span><b>${escapeHtml(p.level)}</b></div>` : "",
    p.bind ? `<div><span>สถานะการผูก</span><b>${escapeHtml(p.bind)}</b></div>` : "",
    p.highlights ? `<div><span>จุดเด่น</span><b>${escapeHtml(p.highlights)}</b></div>` : ""
  ].filter(Boolean).join("");
  content.innerHTML = `
    <div class="product-page-visual">${p.image ? `<img class="${p.imageFit === "contain" ? "image-fit-contain" : "image-fit-cover"}" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}">` : `<div class="product-placeholder">${escapeHtml(p.emoji || "🎮")}</div>`}</div>
    <section class="product-page-info">
      <div class="eyebrow">LINE RANGERS / ${escapeHtml(categoryName(p.category).toUpperCase())}</div>
      <h1>${escapeHtml(p.name)}</h1>
      <p class="product-description">${escapeHtml(p.description || "ไม่มีรายละเอียดเพิ่มเติม")}</p>
      ${specs ? `<div class="product-page-specs">${specs}</div>` : ""}
      <div class="product-page-price">${money(p.price)}</div>
      <div class="product-order-summary">
        <h3>สรุปรายการสั่งซื้อ</h3>
        <div class="product-order-row"><span>สินค้า</span><b>${escapeHtml(p.name)}</b></div>
        <div class="product-order-row"><span>จำนวน</span><b>1 ชิ้น</b></div>
        <div class="product-order-row"><span>สินค้าคงเหลือ</span><b>${Number(p.stock || 0)} ชิ้น</b></div>
        <div class="product-order-row"><span>ราคารวม</span><b>${money(p.price)}</b></div>
      </div>
      <button class="btn btn-primary product-buy-btn" id="openPurchaseConfirm" data-product-buy="${p.id}" ${p.stock <= 0 ? "disabled" : ""}>🛒 สั่งซื้อสินค้า</button>
    </section>`;
}
function openPurchaseConfirmation(id) {
  const p = products.find(x => Number(x.id) === Number(id));
  if (!p || p.stock <= 0) return toast("สินค้าหมดแล้ว");
  if (!memberUser) {
    openMemberModal("login");
    const msg = $("#memberAuthMessage");
    if (msg) msg.textContent = "เข้าสู่ระบบก่อนสั่งซื้อสินค้า";
    return;
  }
  purchaseProduct = p;
  const total = Number(p.price || 0);
  $("#purchaseSummary").innerHTML = `
    <div class="purchase-summary-row"><span>สินค้า</span><b>${escapeHtml(p.name)}</b></div>
    <div class="purchase-summary-row"><span>จำนวน</span><b>1 ชิ้น</b></div>
    <div class="purchase-summary-row total"><span>ยอดรวม</span><b>${money(total)}</b></div>`;
  const balanceEl = $("#purchaseBalance");
  const shortfall = Math.max(0, total - Number(balance || 0));
  balanceEl.classList.toggle("insufficient", shortfall > 0);
  balanceEl.textContent = shortfall > 0
    ? `เครดิตของคุณ ${money(balance)} · ขาดอีก ${money(shortfall)} กรุณาเติมเงิน`
    : `เครดิตคงเหลือ ${money(balance)} · เพียงพอสำหรับการสั่งซื้อ`;
  $("#purchaseMessage").textContent = "";
  $("#purchaseMessage").classList.remove("purchase-success-message");
  $("#purchaseConfirmBtn").disabled = false;
  $("#purchaseConfirmBtn").textContent = shortfall > 0 ? "เติมเครดิตเพื่อสั่งซื้อ" : "ยืนยันสั่งซื้อ";
  openLayer($("#purchaseModal"));
}

function renderBalance() {
  const balEl = $("#creditBalance");
  if (balEl) balEl.textContent = money(balance);
}

function renderStoreQr() {
  const img = $("#storeQrImg");
  const ph = $("#storeQrPlaceholder");
  const bankEl = $("#storeBankName");
  const accEl = $("#storeAccountInfo");
  const noteEl = $("#topupPayNote");

  if (bankEl) {
    const configuredBank = (settings.bankName || defaultSettings.bankName || "").trim();
    const displayBank = (!configuredBank || /พร้อมเพย์|บัญชีร้านค้า|^ธนาคาร$/i.test(configuredBank))
      ? "ธนาคารกสิกรไทย"
      : configuredBank;
    bankEl.textContent = displayBank;
    const bankLogo = $("#storeBankLogo");
    if (bankLogo) {
      const logoUrl = String(settings.bankLogo || defaultSettings.bankLogo || "").trim();
      bankLogo.src = logoUrl;
      bankLogo.alt = `โลโก้${displayBank}`;
      bankLogo.onerror = () => {
        bankLogo.onerror = null;
        bankLogo.src = defaultSettings.bankLogo;
      };
    }
  }
  if (accEl) accEl.textContent = settings.accountName || defaultSettings.accountName;
  const accountNumberEl = $("#storeAccountNumber");
  if (accountNumberEl) accountNumberEl.textContent = settings.accountNumber || "ยังไม่ได้ตั้งค่าเลขบัญชี";
  if (noteEl) noteEl.textContent = settings.payNote || defaultSettings.payNote;
  if ($("#storeWalletPhone")) $("#storeWalletPhone").textContent = settings.walletPhone || "ยังไม่ได้ตั้งค่าเบอร์รับเงิน";
  if ($("#storeWalletName")) $("#storeWalletName").textContent = settings.walletName || "ตั้งค่าได้ที่หลังบ้าน → ตั้งค่าร้าน / QR";
  if ($("#storeTmQrName")) $("#storeTmQrName").textContent = settings.tmQrName || "TrueMoney Wallet";
  if ($("#storeTmQrPhone")) $("#storeTmQrPhone").textContent = settings.walletPhone || "ยังไม่ได้ตั้งค่าเบอร์รับเงิน";
  const tmQrImg = $("#storeTmQrImg");
  const tmQrPlaceholder = $("#storeTmQrPlaceholder");
  if (settings.tmQrImage) {
    if (tmQrImg) { tmQrImg.src = settings.tmQrImage; tmQrImg.classList.remove("hidden"); }
    tmQrPlaceholder?.classList.add("hidden");
  } else {
    tmQrImg?.classList.add("hidden");
    tmQrPlaceholder?.classList.remove("hidden");
  }

  if (settings.qrImage) {
    if (img) {
      img.src = settings.qrImage;
      img.classList.remove("hidden");
    }
    ph?.classList.add("hidden");
  } else {
    img?.classList.add("hidden");
    ph?.classList.remove("hidden");
  }
}

function renderHomeSettings() {
  pendingHomeImageData = settings.homeImage || "";
  const title = $("#homeTitle");
  const subtitle = $("#homeSubtitle");
  const announcement = $("#homeAnnouncement");
  const tagTop = $("#homeTagTop");
  const tagBottom = $("#homeTagBottom");
  const heroTitle = document.querySelector(".hero h1");
  const heroDesc = document.querySelector(".hero-copy>p");
  const banner = $(".announcement");
  const art = $(".hero-art");
  pendingHomeBackgroundData = settings.homeBackground || "";
  if (title) title.value = settings.homeTitle || defaultSettings.homeTitle;
  if (subtitle) subtitle.value = settings.homeSubtitle || defaultSettings.homeSubtitle;
  if (announcement) announcement.value = settings.homeAnnouncement || defaultSettings.homeAnnouncement;
  if (tagTop) tagTop.value = settings.homeTagTop || defaultSettings.homeTagTop;
  if (tagBottom) tagBottom.value = settings.homeTagBottom || defaultSettings.homeTagBottom;
  if ($("#homeHeroOverlayText")) $("#homeHeroOverlayText").value = settings.homeHeroOverlayText || "";
  if ($("#homeHeroTextColor")) $("#homeHeroTextColor").value = settings.homeHeroTextColor || "#ffffff";
  const topTagEl = $(".tag-top"), bottomTagEl = $(".tag-bottom");
  if (topTagEl) topTagEl.textContent = settings.homeTagTop || defaultSettings.homeTagTop;
  if (bottomTagEl) bottomTagEl.textContent = settings.homeTagBottom || defaultSettings.homeTagBottom;
  if (heroTitle) heroTitle.innerHTML = `${escapeHtml(settings.homeTitle || defaultSettings.homeTitle).replace("DoctorStore", '<span>DoctorStore</span>')}`;
  if (heroDesc) heroDesc.textContent = settings.homeSubtitle || defaultSettings.homeSubtitle;
  if (banner) banner.textContent = settings.homeAnnouncement || defaultSettings.homeAnnouncement;
  const heroImage = settings.homeImage || settings.homeBackground || "";
  if (art) {
    art.classList.toggle("home-image-active", !!heroImage);
    art.style.backgroundImage = heroImage
      ? `linear-gradient(90deg,#00000022,#00000022),url("${String(heroImage).replace(/"/g, "%22")}")`
      : "none";
    art.style.backgroundColor = "#e8f1ff";
  }
  const overlay = $("#homeHeroOverlay");
  if (overlay) {
    overlay.textContent = settings.homeHeroOverlayText || "";
    overlay.style.color = settings.homeHeroTextColor || "#ffffff";
    overlay.classList.toggle("visible", !!settings.homeHeroOverlayText);
  }
  const cardImage = $("#homeCardImage");
  const mascotDefault = $(".mascot-default");
  if (cardImage) { cardImage.src = ""; cardImage.classList.remove("visible"); }
  if (mascotDefault) mascotDefault.classList.remove("hidden");
  const preview = $("#homeImagePreview"), wrap = $("#homeImagePreviewWrap");
  if (settings.homeImage) { if (preview) preview.src = settings.homeImage; wrap?.classList.remove("hidden"); }
  else wrap?.classList.add("hidden");
  const bgPreview = $("#homeBackgroundPreview"), bgWrap = $("#homeBackgroundPreviewWrap");
  if (settings.homeBackground) { if (bgPreview) bgPreview.src = settings.homeBackground; bgWrap?.classList.remove("hidden"); }
  else bgWrap?.classList.add("hidden");
}

function renderProfile() {
  const headerCredit = $("#headerCreditBalance");
  if (headerCredit) headerCredit.textContent = money(balance);
  renderBalance();
  renderStoreQr();

  const authNote = $("#profileAuthNote");
  if (authNote) authNote.textContent = memberUser ? memberUser.email : "เข้าสู่ระบบเพื่อดูข้อมูลบัญชีส่วนตัว";
  const accountTitle = $("#accountTitle");
  if (accountTitle) accountTitle.textContent = memberUser ? "บัญชีของฉัน" : "เข้าสู่ระบบสมาชิก";
  const avatarPreview = $("#accountAvatarPreview");
  const avatarPlaceholder = $("#accountAvatarPlaceholder");
  const avatar = memberUser?.avatarData || "";
  if (avatarPreview) {
    avatarPreview.src = avatar;
    avatarPreview.classList.toggle("hidden", !avatar);
  }
  avatarPlaceholder?.classList.toggle("hidden", !!avatar);

}

function renderMemberOrderList(target, { account = false } = {}) {
  const container = typeof target === "string" ? $(target) : target;
  if (!container) return;
  const totalPages = Math.max(1, memberOrderTotalPages);
  memberOrderPage = Math.min(memberOrderPage, totalPages);
  const pageOrders = serverOrders;
  const list = pageOrders.length ? pageOrders.map(order => {
    const itemNames = (order.items || []).map(item => item.name).filter(Boolean);
    if (account) return `<div class="account-history-row"><b>${order.kind === "lucky_box" ? "ผลการสุ่มกล่องสุ่ม" : `คำสั่งซื้อ #${escapeHtml(order.id || "-")}`}</b><small>${escapeHtml(order.date || "-")} · ${money(order.total || 0)}</small><button class="btn btn-ghost" type="button" data-copy-order="${escapeHtml(order.id || "")}">คัดลอกรหัสคำสั่งซื้อ</button></div>`;
    return `<article class="order-history-card"><div class="order-history-card-head"><b>${order.kind === "lucky_box" ? "ผลการสุ่มกล่องสุ่ม" : `คำสั่งซื้อ #${escapeHtml(order.id)}`}</b></div>${order.kind === "lucky_box" ? `<div class="order-history-meta"><span>ประเภทผลรางวัล</span><b>${order.prizeType === "grand" ? "JACKPOT" : order.prizeType === "compensation" ? "รางวัลชดเชย" : "รางวัลทั่วไป"}</b></div>` : ""}<button class="btn btn-ghost copy-order-code" type="button" data-copy-order="${escapeHtml(order.id)}">คัดลอกรหัสสินค้า / คำสั่งซื้อ</button><div class="order-history-meta"><span>วันที่สั่งซื้อ</span><b>${escapeHtml(order.date || "-")}</b></div><div class="order-history-meta"><span>รายการสินค้า</span><b>${escapeHtml(itemNames.length ? itemNames.join(", ") : "ไม่มีรายละเอียดสินค้า")}</b></div><div class="order-history-total"><span>ยอดรวม</span><strong>${money(order.total || 0)}</strong></div></article>`;
  }).join("") : '<div class="order-history-empty"><b>ยังไม่มีประวัติการสั่งซื้อ</b><p>เมื่อมีคำสั่งซื้อที่ผูกกับบัญชีนี้ รายการจะแสดงที่นี่</p></div>';
  const pager = totalPages > 1 ? `<div class="member-order-pagination"><button type="button" data-member-order-page="${Math.max(1, memberOrderPage - 1)}" ${memberOrderPage <= 1 ? "disabled" : ""}>‹</button><span>${memberOrderPage} / ${totalPages}</span><button type="button" data-member-order-page="${Math.min(totalPages, memberOrderPage + 1)}" ${memberOrderPage >= totalPages ? "disabled" : ""}>›</button></div>` : `<div class="member-order-pagination"><span>1 / 1</span></div>`;
  container.innerHTML = `<div class="member-order-toolbar"><b>รายการทั้งหมด ${memberOrderTotalCount || serverOrders.length} รายการ</b><button type="button" class="btn btn-ghost" data-member-order-toggle>${memberOrderExpanded ? "ซ่อนประวัติ" : "แสดงประวัติ"}</button></div><div class="member-order-content" ${memberOrderExpanded ? "" : "hidden"}>${list}${pager}</div>`;
}

function renderOrderHistory() {
  const container = $("#orderHistoryList");
  if (!container) return;
  if (!memberUser) {
    container.innerHTML = '<div class="order-history-empty"><b>ต้องเข้าสู่ระบบก่อน</b><p>ประวัติการสั่งซื้อเป็นข้อมูลส่วนบุคคล กรุณาเข้าสู่ระบบเพื่อดูรายการของคุณ</p><button class="btn btn-primary" id="historyLoginButton" type="button">เข้าสู่ระบบ</button></div>';
    $("#historyLoginButton")?.addEventListener("click", () => { openMemberModal(); });
    return;
  }
  renderMemberOrderList(container);
  if (memberOrderExpanded) container.insertAdjacentHTML("beforeend", '<div class="order-history-contact-note"><b>ได้รับรางวัลแล้วใช่ไหมครับ?</b><p>หากลูกค้าได้รับรางวัล ให้แคปหน้าจอและคัดลอกรหัสสินค้าติดต่อร้านมาได้เลยครับ</p></div>');
}

async function memberApi(path, options = {}) {
  const response = await fetch(`/api/${path}`, { ...options, credentials: "same-origin", headers: { "content-type": "application/json", ...(options.headers || {}) } });
  let data = {}; try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error || "ไม่สามารถเชื่อมต่อระบบสมาชิกได้");
  return data;
}

async function refreshServerWallet() {
  if (!memberUser) { balance = 0; topups = []; return; }
  const data = await memberApi("wallet", { method: "GET", headers: {} });
  balance = Number(data.balance || 0);
  topups = Array.isArray(data.topups) ? data.topups : [];
  renderProfile();
  renderAccountPage();
  return data;
}

function syncAuthVisibility() {
  const loggedIn = !!memberUser;
  document.body.classList.toggle("is-logged-in", loggedIn);
  document.body.classList.toggle("is-logged-out", !loggedIn);
}
function updateMemberPanel() {
  syncAuthVisibility();
  $("#memberSignedOut")?.classList.toggle("hidden", !!memberUser);
  $("#memberSignedIn")?.classList.toggle("hidden", !memberUser);
  $("#headerLoginOpen")?.classList.toggle("hidden", !!memberUser);
  $("#headerRegisterOpen")?.classList.toggle("hidden", !!memberUser);
  $("#mobileLoginOpen")?.classList.toggle("hidden", !!memberUser);
  $("#mobileRegisterOpen")?.classList.toggle("hidden", !!memberUser);
  $("#mobileLogoutBtn")?.classList.toggle("hidden", !memberUser);
  const displayName = memberUser ? (memberUser.username || memberUser.email?.split("@")[0] || "สมาชิก") : "";
  const memberCode = memberUser ? (memberUser.memberCode || "") : "";
  const nameEl = $("#memberDisplayName");
  if (nameEl) nameEl.textContent = displayName;
  const codeEl = $("#memberCodeBadge");
  if (codeEl) codeEl.textContent = memberCode ? (memberCode.startsWith("#") ? memberCode : `#${memberCode}`) : "";
  const emailEl = $("#memberDisplayEmail");
  if (emailEl) emailEl.textContent = memberUser?.email || "";
  const triggerName = $(".profile-chip-name");
  if (triggerName) triggerName.textContent = memberUser ? displayName : "โปรไฟล์";
  const ddName = $("#dropdownDisplayName");
  if (ddName) ddName.textContent = memberUser ? displayName : "โปรไฟล์ของฉัน";
  const ddCode = $("#dropdownMemberCode");
  if (ddCode) ddCode.textContent = memberUser ? (memberCode ? `#${memberCode}` : "บัญชีผู้ใช้งาน") : "บัญชีผู้ใช้งาน";
  const avatarData = memberUser?.avatarData || "";
  [$(".profile-chip-avatar"), $(".profile-dropdown-avatar")].forEach(el => {
    if (!el) return;
    if (avatarData) {
      el.innerHTML = `<img src="${avatarData}" alt="รูปโปรไฟล์">`;
      el.classList.add("has-profile-image");
    } else {
      el.textContent = "👤";
      el.classList.remove("has-profile-image");
    }
  });
  $("#dropdownLogoutBtn")?.classList.toggle("hidden", !memberUser);
  const emailLabel = $("#memberEmailLabel");
  if (emailLabel) emailLabel.textContent = memberMode === "register" ? "อีเมล" : "ชื่อผู้ใช้ หรือ อีเมล";
  const emailInput = $("#memberEmail");
  if (emailInput) emailInput.placeholder = memberMode === "register" ? "name@example.com" : "กรอกชื่อผู้ใช้ หรือ name@example.com";
  const note = $("#profileAuthNote");
  if (note) note.textContent = memberUser ? `${displayName} · #${memberCode}` : "เข้าสู่ระบบเพื่อดูข้อมูลบัญชีส่วนตัว";
  const heading = $("#memberSignedOut h3");
  if (heading) heading.textContent = memberMode === "register" ? "สมัครสมาชิกใหม่" : "เข้าสู่ระบบสมาชิก";
  const submit = $("#memberSubmit");
  if (submit) submit.textContent = memberMode === "register" ? "สมัครสมาชิก" : "เข้าสู่ระบบ";
  $("#memberNameWrap")?.classList.toggle("hidden", memberMode !== "register");
  $("#memberConfirmWrap")?.classList.toggle("hidden", memberMode !== "register");
  const toggle = $("#memberModeToggle");
  if (toggle) toggle.textContent = memberMode === "register" ? "มีบัญชีแล้ว? เข้าสู่ระบบ" : "ยังไม่มีบัญชี? สมัครสมาชิก";
}

function openMemberModal(mode) {
  if (mode === "login" || mode === "register") {
    memberMode = mode;
    const message = $("#memberAuthMessage");
    if (message) message.textContent = "";
  }
  toggleProfileDropdown(false);
  updateMemberPanel();
  openLayer($("#accountModal"));
}

async function refreshMember() {
  try {
    const data = await memberApi("auth/me", { method: "GET", headers: {} });
    memberUser = data.user || null;
    window.__dsMemberUser = memberUser;
    if (memberUser) {
      const avatarData = await memberApi("profile/avatar", { method: "GET", headers: {} }).catch(() => ({ avatar: "" }));
      memberUser.avatarData = avatarData.avatar || "";
      const w = await memberApi("wallet", { method: "GET", headers: {} });
      balance = Number(w.balance || 0);
      topups = Array.isArray(w.topups) ? w.topups : [];
      const orderData = await memberApi("orders", { method: "GET", headers: {} }).catch(() => null);
      if (orderData) {
        serverOrders = Array.isArray(orderData.orders) ? orderData.orders : serverOrders;
        memberOrderPage = Number(orderData.pagination?.page || 1);
        memberOrderTotalPages = Number(orderData.pagination?.totalPages || 1);
        memberOrderTotalCount = Number(orderData.pagination?.count ?? serverOrders.length);
      }
    } else {
      balance = 0;
      topups = [];
      serverOrders = [];
    }
  } catch { memberUser = null; }
  updateMemberPanel();
  if (["order-history", "topup"].includes(location.hash.replace(/^#/, ""))) {
    if (!memberUser) {
      history.replaceState(null, "", location.pathname + location.search + "#home");
      document.body.classList.remove("orders-page", "topup-page-active");
      openMemberModal();
      const msg = $("#memberAuthMessage"); if (msg) msg.textContent = "เข้าสู่ระบบก่อนเพื่อดูประวัติการสั่งซื้อ";
    } else if (location.hash.replace(/^#/, "") === "order-history") await loadMemberOrders();
  }
}

async function loadMemberOrders(page = 1) {
  if (!memberUser) return;
  const container = $("#orderHistoryList");
  if (container) container.innerHTML = '<p class="muted">กำลังโหลดประวัติการสั่งซื้อ…</p>';
  try {
    const data = await memberApi(`orders?page=${Math.max(1, Number(page) || 1)}&limit=${MEMBER_ORDER_PAGE_SIZE}`, { method: "GET", headers: {} });
    serverOrders = Array.isArray(data.orders) ? data.orders : [];
    memberOrderPage = Number(data.pagination?.page || page || 1);
    memberOrderTotalPages = Number(data.pagination?.totalPages || 1);
    memberOrderTotalCount = Number(data.pagination?.count ?? serverOrders.length);
  } catch (error) {
    if (container) container.innerHTML = `<div class="order-history-empty"><b>โหลดประวัติไม่สำเร็จ</b><p>${escapeHtml(error.message)}</p><button type="button" class="btn btn-ghost" id="retryMemberOrders">ลองอีกครั้ง</button></div>`;
    return;
  }
  renderOrderHistory();
}

$("#memberModeToggle")?.addEventListener("click", () => {
  memberMode = memberMode === "login" ? "register" : "login";
  const message = $("#memberAuthMessage"); if (message) message.textContent = "";
  updateMemberPanel();
});
$("#memberSubmit")?.addEventListener("click", async () => {
  const username = $("#memberUsername")?.value.trim() || "";
  const email = $("#memberEmail")?.value.trim() || "";
  const password = $("#memberPassword")?.value || "";
  const confirmPassword = $("#memberPasswordConfirm")?.value || "";
  const message = $("#memberAuthMessage");
  if (message) message.textContent = "กำลังดำเนินการ…";
  if (memberMode === "register" && !username) { if (message) message.textContent = "กรุณากรอกชื่อผู้ใช้"; return; }
  if (memberMode === "register" && password !== confirmPassword) { if (message) message.textContent = "รหัสผ่านทั้งสองช่องไม่ตรงกัน"; return; }
  try {
    const wasRegister = memberMode === "register";
    const payload = wasRegister ? { username, email, password } : { email, password };
    const data = await memberApi(`auth/${wasRegister ? "register" : "login"}`, { method: "POST", body: JSON.stringify(payload) });
    memberUser = data.user;
    window.__dsMemberUser = memberUser;
    const avatarData = await memberApi("profile/avatar", { method: "GET", headers: {} }).catch(() => ({ avatar: "" }));
    memberUser.avatarData = avatarData.avatar || "";
    const w = await memberApi("wallet", { method: "GET", headers: {} });
    balance = Number(w.balance || 0);
    topups = Array.isArray(w.topups) ? w.topups : [];
    const orderData = await memberApi("orders", { method: "GET", headers: {} }).catch(() => null);
    if (orderData) {
      serverOrders = Array.isArray(orderData.orders) ? orderData.orders : serverOrders;
      memberOrderPage = Number(orderData.pagination?.page || 1);
      memberOrderTotalPages = Number(orderData.pagination?.totalPages || 1);
      memberOrderTotalCount = Number(orderData.pagination?.count ?? serverOrders.length);
    }
    memberMode = "login";
    if (message) message.textContent = "";
    updateMemberPanel();
    renderProfile();
    closeLayers();
    $("#accountModal")?.classList.remove("open");
    $("#overlay")?.classList.remove("show");
    toast(wasRegister ? "สมัครสมาชิกสำเร็จ ยินดีต้อนรับ" : "เข้าสู่ระบบสำเร็จ ยินดีต้อนรับกลับมา");
  } catch (error) { if (message) message.textContent = error.message; }
});
async function logoutMember() {
  const controls = [$("#dropdownLogoutBtn"), $("#mobileLogoutBtn")].filter(Boolean);
  controls.forEach(button => { button.disabled = true; });
  try {
    await memberApi("auth/logout", { method: "POST", body: "{}" });
    memberUser = null;
    window.__dsMemberUser = null;
    balance = 0;
    topups = [];
    serverOrders = [];
    memberMode = "login";
    updateMemberPanel();
    renderOrderHistory();
    closeLayers();
    if (["order-history", "topup"].includes(location.hash.replace(/^#/, ""))) {
      history.replaceState(null, "", location.pathname + location.search + "#home");
      applyPageRoute();
    }
    toast("ออกจากระบบแล้ว");
    return true;
  } catch (error) {
    toast("ออกจากระบบไม่สำเร็จ: " + error.message);
    return false;
  } finally {
    controls.forEach(button => { button.disabled = false; });
  }
}

// รองรับปุ่มเดิมถ้ามี และปุ่มออกจากระบบในเมนูโปรไฟล์/เมนูมือถือ
$("#memberLogout")?.addEventListener("click", logoutMember);
$("#memberOrdersButton")?.addEventListener("click", () => {
  closeLayers(); location.hash = "account"; applyPageRoute(); document.querySelector('[data-account-tab="purchases"]')?.click();
});

function selectTopup(n) {
  const input = $("#topupAmount");
  if (input) input.value = n;
  document.querySelectorAll("[data-topup-package]").forEach(b =>
    b.classList.toggle("active", Number(b.dataset.topupPackage) === n)
  );
}

// ---------- หลังบ้าน (Admin) ----------
function setAdminImagePreview(src) {
  const wrap = $("#adminImagePreviewWrap");
  const img = $("#adminImagePreview");
  if (src) {
    if (img) img.src = src;
    wrap?.classList.remove("hidden");
  } else {
    if (img) img.src = "";
    wrap?.classList.add("hidden");
  }
}

function setSettingQrPreview(src) {
  const wrap = $("#settingQrPreviewWrap");
  const img = $("#settingQrPreview");
  if (src) {
    if (img) img.src = src;
    wrap?.classList.remove("hidden");
  } else {
    if (img) img.src = "";
    wrap?.classList.add("hidden");
  }
}

function clearAdminForm() {
  editingProductId = null;
  pendingAdminImageData = "";
  adminCropImage = null;
  if ($("#adminImageZoom")) $("#adminImageZoom").value = "1";
  if ($("#adminImagePositionX")) $("#adminImagePositionX").value = "50";
  if ($("#adminImagePositionY")) $("#adminImagePositionY").value = "50";
  if ($("#cropAdminImage")) $("#cropAdminImage").disabled = true;
  $("#adminProductForm")?.classList.add("hidden");
  $("#adminProductEditorHead")?.classList.add("hidden");
  if ($("#adminProductEditorTitle")) $("#adminProductEditorTitle").textContent = "เพิ่มสินค้า";
  ["#adminName", "#adminPrice", "#adminStock", "#adminBind", "#adminImageFile", "#adminDescription"].forEach(sel => {
    const el = $(sel);
    if (el) el.value = "";
  });
  if ($("#adminCategory")) $("#adminCategory").value = "starter";
  if ($("#adminImageFit")) $("#adminImageFit").value = "cover";
  setAdminImagePreview("");
  if ($("#saveProduct")) $("#saveProduct").textContent = "บันทึกสินค้า";
}

function updateBankLogoSettingPreview() {
  const input = $("#settingBankLogo");
  const img = $("#settingBankLogoPreview");
  const wrap = $("#settingBankLogoPreviewWrap");
  if (!img || !wrap) return;
  const value = String(input?.value || "").trim();
  const valid = /^https?:\/\//i.test(value);
  img.src = valid ? value : (settings.bankLogo && /^data:image\//i.test(settings.bankLogo) ? settings.bankLogo : defaultSettings.bankLogo);
  img.onerror = () => { img.onerror = null; img.src = defaultSettings.bankLogo; };
  wrap.classList.toggle("has-custom-logo", valid);
}

function loadSettingsToForm() {
  if ($("#settingBankName")) $("#settingBankName").value = settings.bankName || "";
  if ($("#settingBankLogo")) $("#settingBankLogo").value = /^https?:\/\//i.test(settings.bankLogo || "") ? settings.bankLogo : "";
  if ($("#settingBankLogoFile")) $("#settingBankLogoFile").value = "";
  updateBankLogoSettingPreview();
  if ($("#settingAccountName")) $("#settingAccountName").value = settings.accountName || "";
  if ($("#settingAccountNumber")) $("#settingAccountNumber").value = settings.accountNumber || "";
  if ($("#settingPayNote")) $("#settingPayNote").value = settings.payNote || "";
  if ($("#settingWalletPhone")) $("#settingWalletPhone").value = settings.walletPhone || "";
  if ($("#settingWalletName")) $("#settingWalletName").value = settings.walletName || "";
  if ($("#settingTmQrName")) $("#settingTmQrName").value = settings.tmQrName || "TrueMoney Wallet";
  if ($("#settingTmQrUrl")) $("#settingTmQrUrl").value = (settings.tmQrImage || "").startsWith("http") ? settings.tmQrImage : "";
  pendingTmQrImageData = settings.tmQrImage || "";
  if ($("#settingTmQrPreview") && pendingTmQrImageData) $("#settingTmQrPreview").src = pendingTmQrImageData;
  $("#settingTmQrPreviewWrap")?.classList.toggle("hidden", !pendingTmQrImageData);
  if ($("#settingQrUrl")) $("#settingQrUrl").value = (settings.qrImage || "").startsWith("http") ? settings.qrImage : "";
  pendingQrImageData = settings.qrImage || "";
  setSettingQrPreview(settings.qrImage || "");
}

function renderAdminProducts() {
  const list = $("#adminProductList");
  if (!list) return;
  const query = String($("#adminProductSearch")?.value || "").trim().toLowerCase();
  const filter = $("#adminProductFilter")?.value || "all";
  const visibleProducts = products.filter(p => (!query || String(p.name || "").toLowerCase().includes(query)) && (filter === "all" || (filter === "available" ? Number(p.stock) > 0 : Number(p.stock) <= 0)));
  const count = $("#adminProductCount"); if (count) count.textContent = `แสดง ${visibleProducts.length} จาก ${products.length} รายการ`;
  list.innerHTML = visibleProducts.length
    ? visibleProducts.map(p => `
        <article class="admin-item admin-product-card">
          <div class="admin-item-info admin-product-card-info">
            ${p.image
              ? `<img class="admin-thumb admin-product-card-thumb" src="${escapeHtml(p.image)}" alt="">`
              : `<div class="admin-thumb admin-product-card-thumb">${escapeHtml(p.emoji || "🎮")}</div>`}
            <div class="admin-product-card-copy">
              <b>${escapeHtml(p.name)}</b>
              <small>${categoryName(p.category)} · ${money(p.price)} · สต็อก: ${p.stock}</small>
              ${p.description ? `<p>${escapeHtml(String(p.description).slice(0, 115))}${String(p.description).length > 115 ? "…" : ""}</p>` : ""}
            </div>
          </div>
          <div class="admin-actions admin-product-card-actions">
            <button class="btn btn-ghost" type="button" data-admin-edit="${p.id}">แก้ไข</button>
            <button class="btn btn-ghost" type="button" data-admin-delete="${p.id}">ลบ</button>
          </div>
        </article>
      `).join("")
    : '<p class="muted">ยังไม่มีสินค้า</p>';
}

function renderAdminPagination(selector, pagination, kind) {
  const host = $(selector); if (!host || !pagination) return;
  const page = Number(pagination.page || 1), pages = Math.max(1, Number(pagination.totalPages || 1));
  host.innerHTML = `<span>แสดง ${Number(pagination.count || 0)} รายการ · หน้า ${page}/${pages}</span><div><button type="button" class="btn btn-ghost" data-admin-page="${kind}" data-page="${Math.max(1,page-1)}" ${page<=1?"disabled":""}>‹ ก่อนหน้า</button><button type="button" class="btn btn-ghost" data-admin-page="${kind}" data-page="${Math.min(pages,page+1)}" ${page>=pages?"disabled":""}>ถัดไป ›</button></div>`;
}

async function renderAdminTopups() {
  const list = $("#adminTopupList");
  if (!list) return;
  list.innerHTML = '<p class="muted">กำลังโหลดรายการเติมเงินจริง…</p>';
  try {
    const response = await fetch(`/api/admin/topups?page=${adminTopupPage}&limit=30`, { credentials: "same-origin", cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "โหลดรายการเติมเงินจริงไม่สำเร็จ");
    topups = Array.isArray(data.topups) ? data.topups : [];
    renderAdminPagination("#adminTopupPagination", data.pagination, "topups");
  } catch (error) {
    list.innerHTML = `<p class="muted">${escapeHtml(error.message || "โหลดรายการเติมเงินไม่สำเร็จ")}</p>`;
    return;
  }
  list.innerHTML = topups.length
    ? topups.slice().reverse().map(t => `
        <div class="admin-item">
          <div class="admin-item-info">
            ${t.slipData ? `<img class="slip-thumb" src="${escapeHtml(t.slipData)}" alt="สลิป">` : `<div class="admin-thumb">${({ angpao: "🧧", wallet: "📱", tmqr: "🟠", coupon: "🎟️" }[t.method] || "🏦")}</div>`}
            <div>
              <b>#${escapeHtml(t.id)} · ${({ angpao: "ซองอั่งเปา", wallet: "TrueMoney Wallet", tmqr: "TrueMoney QR", coupon: "คูปองเติมเงิน", other: "โอนธนาคาร / PromptPay" }[t.method] || "โอนเงิน/QR")} · ${t.amount ? money(t.amount) : "ยังไม่ระบุยอด"}</b>
              <small>สมาชิก: ${escapeHtml(t.member || "-")} · ${escapeHtml(t.date || "-")} · สถานะ: ${escapeHtml(t.status || "-")}</small>
              ${t.amountInSlip != null ? `<small>ยอดตามสลิป: ${money(t.amountInSlip)}</small>` : ""}
              ${t.reason ? `<small>หมายเหตุ: ${escapeHtml(t.reason)}</small>` : ""}
              ${t.transRef ? `<small>เลขอ้างอิง: ${escapeHtml(t.transRef)}</small>` : ""}
              ${t.method === "angpao"
                ? `<small>ลิงก์: <a class="angpao-link-text" href="${escapeHtml(t.link)}" target="_blank" rel="noreferrer">${escapeHtml(t.link)}</a></small>`
                : t.method === "coupon"
                  ? `<small>รหัสคูปอง: ${escapeHtml(t.couponCode || "-")}</small>`
                  : t.method === "wallet"
                    ? `<small>ผู้โอน: ${escapeHtml(t.sender || "-")} · อ้างอิง: ${escapeHtml(t.reference || "-")}</small>`
                    : `<small>สลิป: ${escapeHtml(t.fileName || "-")}</small>`}
            </div>
          </div>
          <div class="admin-actions">
            ${t.status === "รอตรวจสอบ" ? `
              <button class="btn btn-primary" type="button" data-topup-approve="${t.id}">อนุมัติ</button>
              <button class="btn btn-ghost" type="button" data-topup-reject="${t.id}">ปฏิเสธ</button>
            ` : `<small class="muted">${escapeHtml(t.status)}</small>`}
          </div>
        </div>
      `).join("")
    : '<p class="muted">ยังไม่มีคำขอเติมเครดิต</p>';
}

async function renderAdminOrders() {
  const list = $("#adminOrderList");
  if (!list) return;
  list.innerHTML = '<p class="muted">กำลังโหลดคำสั่งซื้อจากฐานข้อมูล…</p>';
  try {
    const response = await fetch(`/api/admin/orders?page=${adminOrderPage}&limit=30`, { credentials: "same-origin", cache: "no-store" });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "โหลดคำสั่งซื้อไม่สำเร็จ");
    orders = Array.isArray(data.orders) ? data.orders : [];
    renderAdminPagination("#adminOrderPagination", data.pagination, "orders");
  } catch (error) {
    list.innerHTML = `<p class="muted">${escapeHtml(error.message || "โหลดคำสั่งซื้อไม่สำเร็จ")}</p>`;
    return;
  }
  list.innerHTML = orders.length ? orders.map(o => `
    <div class="admin-item">
      <div class="admin-item-info"><div>
        <b>คำสั่งซื้อ #${escapeHtml(o.id)} · ${money(o.total)}</b>
        <small>สมาชิก: ${escapeHtml(o.member || "-")} ${o.memberCode ? `· ${escapeHtml(o.memberCode)}` : ""}</small>
        <small>${escapeHtml(o.date || "-")} · ${(o.items || []).map(x => escapeHtml(x.name)).join(", ")}</small>
        <small>สถานะปัจจุบัน: ${escapeHtml(o.status || "รอดำเนินการ")}</small>
      </div></div>
      <div class="admin-actions">
        <button class="btn btn-ghost" type="button" data-copy-order="${escapeHtml(o.id)}">คัดลอกรหัส</button>
        <select data-order-status="${escapeHtml(o.dbId || o.id)}">
          <option value="รอดำเนินการ" ${o.status === "รอดำเนินการ" ? "selected" : ""}>รอดำเนินการ</option>
          <option value="กำลังตรวจสอบ" ${o.status === "กำลังตรวจสอบ" ? "selected" : ""}>กำลังตรวจสอบ</option>
          <option value="สำเร็จ" ${o.status === "สำเร็จ" ? "selected" : ""}>สำเร็จ</option>
          <option value="ยกเลิก" ${o.status === "ยกเลิก" ? "selected" : ""}>ยกเลิก</option>
        </select>
      </div>
    </div>`).join("") : '<p class="muted">ยังไม่มีคำสั่งซื้อในฐานข้อมูล</p>';
}


document.addEventListener("click", e => {
  if (e.target.closest("#dsMobileMenuBtn")) {
    // พับ/กางรายการเมนูในแนวตั้ง โดยไม่ย่อความกว้างแถบด้านข้าง
    const shell = document.getElementById("adminModal");
    const button = document.getElementById("dsMobileMenuBtn");
    const collapsed = shell?.classList.toggle("admin-menu-vertical-collapsed") || false;
    button?.setAttribute("aria-expanded", String(!collapsed));
    button?.setAttribute("title", collapsed ? "กางเมนู" : "พับเมนู");
  }
  if (e.target.closest("#dsSidebarClose") || e.target.closest("#dsSidebarBackdrop")) {
    document.getElementById("dsSidebar")?.classList.remove("open");
    document.getElementById("dsSidebarBackdrop")?.classList.remove("open");
  }
  const jump = e.target.closest("[data-admin-jump]");
  if (jump) {
    const target = jump.dataset.adminJump;
    const tabBtn = document.querySelector(`#adminModal [data-admin-tab="${target}"]`);
    if (tabBtn) tabBtn.click();
  }
});

function updateAdminKpis(){
  const products = Array.isArray(state.products) ? state.products : [];
  const orders = Array.isArray(state.orders) ? state.orders : [];
  const topups = Array.isArray(state.topups) ? state.topups : [];
  const members = Array.isArray(state.adminMembers) ? state.adminMembers : [];
  const revenue = orders.reduce((s, o) => s + Number(o.total || o.amount || o.price || 0), 0);
  const approvedTopup = topups
    .filter(t => String(t.status || "").includes("อนุมัติ") || String(t.status || "").toLowerCase() === "approved")
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const pendingTopups = topups.filter(t => String(t.status || "").includes("รอ") || String(t.status || "").toLowerCase() === "pending").length;
  const stockSum = products.reduce((s, p) => s + Number(p.stock || p.qty || 0), 0);
  const inStockCount = products.filter(p => Number(p.stock || p.qty || 0) > 0).length;
  const memberCount = members.length || Number(String(document.getElementById("adminStatMembers")?.textContent || "0").replace(/[^0-9]/g, "")) || 0;
  const creditsText = document.getElementById("adminStatCredits")?.textContent;
  const creditsVal = members.reduce((s, m) => s + Number(m.balance || m.credit || 0), 0);

  const setText = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = String(v); };
  setText("adminKpiRevenue", money(revenue));
  setText("adminKpiApprovedTopup", money(approvedTopup));
  setText("adminKpiProducts", `${products.length} รายการ`);
  setText("adminKpiOrders", `${orders.length} ออเดอร์`);
  setText("adminKpiMembers", `${memberCount} บัญชี`);
  setText("adminKpiStock", `${stockSum} ชิ้น`);
  setText("adminKpiPendingTopups", pendingTopups);
  setText("adminKpiPendingOrders", orders.length);
  setText("adminKpiTopups", topups.length);
  setText("adminKpiInStockProducts", inStockCount);
  setText("adminKpiCredits", creditsVal > 0 ? money(creditsVal) : (creditsText || "฿0.00"));
  const dbEl = document.getElementById("adminDbStatus");
  if (dbEl) {
    setText("adminKpiDbShort", dbEl.textContent.includes("เชื่อมต่อ") ? "เชื่อมต่อแล้ว" : "D1 Ready");
  }
  const badge = document.getElementById("adminPendingTopupBadge");
  if (badge) {
    badge.textContent = String(pendingTopups);
    badge.style.display = pendingTopups > 0 ? "inline-flex" : "none";
  }
  const dt = new Date();
  setText("adminOverviewDate", `อัปเดตล่าสุด: ${dt.toLocaleDateString("th-TH")}`);
}

function renderAdminAll() {
  renderAdminProducts();
  renderAdminTopups();
  renderAdminOrders();
  loadSettingsToForm();
  renderHomeSettings();
  updateAdminKpis();
}

document.addEventListener("input", e => {
  if (e.target?.id === "luckyDrawQuantity") updateLuckyDrawTotal();
  if (e.target?.id === "adminProductSearch") renderAdminProducts();
});
document.addEventListener("change", e => {
  if (e.target?.id === "adminProductFilter") renderAdminProducts();
});

// ---------- Event Listeners ----------
document.addEventListener("click", async e => {
  const closeBtn = e.target.closest("[data-close]");
  if (closeBtn) closeLayers();

  const addBtn = e.target.closest("[data-add]");
  if (addBtn) {
    addToCart(Number(addBtn.dataset.add));
    if ($("#productModal")?.classList.contains("open")) closeLayers();
  }

  const luckyDetailBtn = e.target.closest("[data-lucky-detail]");
  if (luckyDetailBtn) showLuckyBoxDetail();
  const luckyDrawBtn = e.target.closest("[data-lucky-draw]");
  if (luckyDrawBtn) drawLuckyBox(luckyDrawBtn);
  const luckyQtyStep = e.target.closest("[data-lucky-qty-step]");
  if (luckyQtyStep) {
    const input = $("#luckyDrawQuantity");
    if (input) {
      input.value = String(Math.min(100, Math.max(1, (Number(input.value) || 1) + Number(luckyQtyStep.dataset.luckyQtyStep || 0))));
      updateLuckyDrawTotal();
    }
  }
  const detailBtn = e.target.closest("[data-detail]");
  if (detailBtn) showDetail(Number(detailBtn.dataset.detail));
  const buyBtn = e.target.closest("[data-product-buy]");
  if (buyBtn) openPurchaseConfirmation(Number(buyBtn.dataset.productBuy));

  const removeBtn = e.target.closest("[data-remove]");
  if (removeBtn) {
    cart = cart.filter(x => x.id !== Number(removeBtn.dataset.remove));
    renderCart();
  }

  const pkgBtn = e.target.closest("[data-topup-package]");
  if (pkgBtn) selectTopup(Number(pkgBtn.dataset.topupPackage));

  // Switch Topup method tabs (QR vs Angpao)
  const methodBtn = e.target.closest("[data-topup-method]");
  if (methodBtn) {
    const method = methodBtn.dataset.topupMethod;
    document.querySelectorAll("[data-topup-method]").forEach(b => b.classList.toggle("active", b === methodBtn));
    ["qr", "wallet", "tmqr", "coupon", "angpao"].forEach(key => {
      const pane = $("#topupMethod" + key.charAt(0).toUpperCase() + key.slice(1));
      pane?.classList.toggle("hidden", method !== key);
    });
    if ($("#topupMessage")) $("#topupMessage").textContent = "";
  }

  const adminPageBtn = e.target.closest("[data-admin-page]");
  if (adminPageBtn) {
    const page = Math.max(1, Number(adminPageBtn.dataset.page || 1));
    if (adminPageBtn.dataset.adminPage === "topups") { adminTopupPage = page; renderAdminTopups(); }
    if (adminPageBtn.dataset.adminPage === "orders") { adminOrderPage = page; renderAdminOrders(); }
    if (adminPageBtn.dataset.adminPage === "lucky-draw") { adminLuckyDrawPage = page; loadAdminLuckyBox().catch(err=>toast(err.message)); }
  }
  if (e.target.closest("#adminViewStore") || e.target.closest("#adminLoginBack")) location.hash = "home";
  if (e.target.closest("#adminLogoutBtn")) {
    try { await fetch("/api/admin/session", {method:"DELETE",credentials:"same-origin"}); } catch {}
    adminAuthenticated = false; location.hash = "home";
  }

  // Admin tabs
  const adminTab = e.target.closest("[data-admin-tab]");
  if (adminTab) {
    const rawTarget = adminTab.dataset.adminTab;
    const target = rawTarget === "topups" ? "settings" : rawTarget;
    document.querySelectorAll("[data-admin-tab]").forEach(b => b.classList.toggle("active", b === adminTab));
    $("#adminOverview")?.classList.toggle("hidden", target !== "overview");
    $("#adminProducts")?.classList.toggle("hidden", target !== "products");
    $("#adminOrders")?.classList.toggle("hidden", target !== "orders");
    $("#adminSettings")?.classList.toggle("hidden", target !== "settings");
    $("#adminHome")?.classList.toggle("hidden", target !== "home");
    $("#adminMembers")?.classList.toggle("hidden", target !== "members");
    $("#adminLuckyBox")?.classList.toggle("hidden", target !== "luckybox");
    document.getElementById("dsSidebar")?.classList.remove("open");
    document.getElementById("dsSidebarBackdrop")?.classList.remove("open");
    if (target === "overview") updateAdminKpis();
    if (target === "luckybox") loadAdminLuckyBox().catch(err=>toast(err.message));
    const titles = { products: "สินค้า / สต็อก", orders: "คำสั่งซื้อ", topups: "คำขอเติมเครดิต", members: "สมาชิก & เครดิต", luckybox: "กล่องสุ่ม", home: "ตกแต่งหน้าหลัก", settings: "ตั้งค่าร้าน / QR / โลโก้" };
    if ($("#adminCurrentPageTitle")) $("#adminCurrentPageTitle").textContent = titles[target] || "จัดการร้าน";
  }

  // Admin shell actions: reuse the existing save handlers for each editable section.
  const adminSaveActive = e.target.closest("#adminSaveActive");
  if (adminSaveActive) {
    const activeTab = document.querySelector("#adminModal [data-admin-tab].active")?.dataset.adminTab;
    const saveByTab = { products: "#saveProduct", settings: "#saveSettingsBtn", home: "#saveHomeSettings" };
    const saveButton = saveByTab[activeTab] ? $(saveByTab[activeTab]) : null;
    if (saveButton) saveButton.click();
    else toast(activeTab === "topups" || activeTab === "orders" || activeTab === "members" ? "ส่วนนี้บันทึกผ่านการดำเนินการของแต่ละรายการ" : "ไม่มีรายการที่ต้องบันทึกในหน้านี้");
  }
  const saveLuckyBox = e.target.closest("#saveLuckyBoxConfig");
  if (saveLuckyBox) {
    try {
      const config = readLuckyBoxForm();
      if (!config.name) throw new Error("กรุณากรอกชื่อกล่องสุ่ม");
      if (!Number.isFinite(config.price) || config.price < 0) throw new Error("กรุณาตรวจสอบราคากล่องสุ่ม");
      if (!Number.isInteger(config.maxRounds) || config.maxRounds < 1) throw new Error("จำนวนรอบสูงสุดต้องเป็นเลขตั้งแต่ 1 ขึ้นไป");
      const rateTotal = config.prizes.filter(p=>p.mode==="rate").reduce((n,p)=>n+p.ratePercent,0);
      if (rateTotal > 100.000001) throw new Error("ผลรวมโอกาสรางวัลแบบสุ่มต้องไม่เกิน 100%");
      const response = await fetch("/api/admin/lucky-box", {method:"PUT",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({box:config})});
      const result = await response.json().catch(()=>({}));
      if (!response.ok) throw new Error(result.error || "บันทึก Lucky Box ไม่สำเร็จ");
      selectedLuckyBoxId = result.id || selectedLuckyBoxId;
      await hydrateLuckyBoxPublic(); renderProducts(); await loadAdminLuckyBox(); toast(config.isActive ? "บันทึกแล้ว — เปิด Lucky Box บนหน้าร้าน" : "บันทึก Lucky Box แล้ว (ยังปิดการแสดงผล)");
    } catch (error) { toast(error.message || "บันทึก Lucky Box ไม่สำเร็จ"); }
  }
  const addLuckyPrize = e.target.closest("#addLuckyPrizeTemplate");
  if (addLuckyPrize) {
    const config = readLuckyBoxForm();
    config.prizes.push({name:"รางวัลใหม่",description:"",imageUrl:"",type:"normal",mode:"rate",quantity:1,ratePercent:1,guaranteedRound:null});
    renderLuckyBoxEditor(config);
  }
  const removeLuckyPrize = e.target.closest("[data-remove-prize]");
  if (removeLuckyPrize) {
    const config = readLuckyBoxForm();
    config.prizes.splice(Number(removeLuckyPrize.dataset.removePrize),1);
    renderLuckyBoxEditor(config);
  }
  const newLuckyBox = e.target.closest("#newLuckyBox");
  if (newLuckyBox) { selectedLuckyBoxId=""; if($("#luckyBoxSelect")) $("#luckyBoxSelect").value=""; renderLuckyBoxEditor(luckyBoxDefaultConfig()); }
  const deleteLuckyBox = e.target.closest("#deleteLuckyBox");
  if (deleteLuckyBox) {
    if (!selectedLuckyBoxId) return toast("กรุณาเลือกกล่องที่ต้องการลบ");
    if (!confirm("ยืนยันลบกล่องสุ่มนี้? กล่องที่มีประวัติสุ่มแล้วจะลบไม่ได้")) return;
    try { const response=await fetch(`/api/admin/lucky-box/${encodeURIComponent(selectedLuckyBoxId)}`,{method:"DELETE",credentials:"same-origin"}); const result=await response.json().catch(()=>({})); if(!response.ok) throw new Error(result.error||"ลบไม่สำเร็จ"); selectedLuckyBoxId=""; await loadAdminLuckyBox(); await hydrateLuckyBoxPublic(); renderProducts(); toast("ลบกล่องแล้ว"); } catch(error){toast(error.message);}
  }
  const adminThemeToggle = e.target.closest("#adminThemeToggle");
  if (adminThemeToggle) {
    document.body.classList.toggle("light-theme");
    adminThemeToggle.textContent = document.body.classList.contains("light-theme") ? "☾ ธีม" : "☼ ธีม";
  }

  // เปิด/ปิดฟอร์มสินค้าเมื่อผู้ใช้สั่งเท่านั้น
  if (e.target.closest("#newAdminProduct")) {
    clearAdminForm();
    $("#adminProductForm")?.classList.remove("hidden");
    $("#adminProductEditorHead")?.classList.remove("hidden");
    if ($("#adminProductEditorTitle")) $("#adminProductEditorTitle").textContent = "เพิ่มสินค้าใหม่";
    $("#saveProduct").textContent = "บันทึกสินค้า";
    $("#adminProductForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  if (e.target.closest("#closeProductEditor")) clearAdminForm();

  // Admin product actions
  const editBtn = e.target.closest("[data-admin-edit]");
  if (editBtn) {
    const p = products.find(x => x.id === Number(editBtn.dataset.adminEdit));
    if (p) {
      editingProductId = p.id;
      $("#adminProductForm")?.classList.remove("hidden");
      $("#adminProductEditorHead")?.classList.remove("hidden");
      if ($("#adminProductEditorTitle")) $("#adminProductEditorTitle").textContent = `แก้ไขสินค้า: ${p.name || ""}`;
      $("#adminName").value = p.name || "";
      $("#adminCategory").value = p.category || "starter";
      $("#adminPrice").value = p.price || "";
      $("#adminStock").value = p.stock ?? 0;
      $("#adminBind").value = p.bind || "";
      $("#adminDescription").value = p.description || "";
      pendingAdminImageData = p.image || "";
      adminCropImage = null;
      if ($("#cropAdminImage")) $("#cropAdminImage").disabled = true;
      if ($("#adminImageZoom")) $("#adminImageZoom").value = "1";
      if ($("#adminImagePositionX")) $("#adminImagePositionX").value = "50";
      if ($("#adminImagePositionY")) $("#adminImagePositionY").value = "50";
      setAdminImagePreview(p.image || "");
      $("#saveProduct").textContent = "บันทึกการแก้ไข";
      $("#adminProductForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  const delBtn = e.target.closest("[data-admin-delete]");
  if (delBtn) {
    const id = Number(delBtn.dataset.adminDelete);
    if (confirm("ยืนยันลบสินค้านี้?")) {
      products = products.filter(x => x.id !== id);
      await save("products", products);
      renderProducts();
      renderAdminProducts();
      toast("ลบสินค้าแล้ว");
    }
  }

  // Admin top-up actions are processed by Worker + D1, never by localStorage.
  const approveBtn = e.target.closest("[data-topup-approve]");
  if (approveBtn) {
    try {
      const id = approveBtn.dataset.topupApprove;
      await memberApi(`admin/topups/${encodeURIComponent(id)}/approve`, { method: "POST", body: "{}" });
      await hydrateAdminStore();
      renderAdminTopups();
      if (memberUser) await refreshServerWallet();
      toast("อนุมัติและเติมเครดิตให้สมาชิกแล้ว");
    } catch (error) { toast("อนุมัติไม่สำเร็จ: " + error.message); }
  }

  const rejectBtn = e.target.closest("[data-topup-reject]");
  if (rejectBtn) {
    try {
      const id = rejectBtn.dataset.topupReject;
      await memberApi(`admin/topups/${encodeURIComponent(id)}/reject`, { method: "POST", body: "{}" });
      await hydrateAdminStore();
      renderAdminTopups();
      toast("ปฏิเสธคำขอเติมเครดิตแล้ว");
    } catch (error) { toast("ปฏิเสธไม่สำเร็จ: " + error.message); }
  }
});

// Image upload & Photos-style draggable 16:10 crop editor.
let adminCropPanX = 0.5;
let adminCropPanY = 0.5;
const adminCropPointers = new Map();
let adminCropGesture = null;
function cropPointerDistance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function cropPointerCenter(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }

$("#adminImageFile")?.addEventListener("change", e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) return toast("กรุณาเลือกไฟล์รูปภาพ");
  readFileAsDataURL(file, dataUrl => {
    adminCropImage = new Image();
    adminCropImage.onload = () => {
      adminCropPanX = 0.5;
      adminCropPanY = 0.5;
      if ($("#adminImageZoom")) $("#adminImageZoom").value = "1";
      if ($("#cropAdminImage")) $("#cropAdminImage").disabled = false;
      setAdminImagePreview(dataUrl);
      requestAnimationFrame(updateAdminCropPreview);
    };
    adminCropImage.onerror = () => toast("เปิดรูปภาพนี้ไม่ได้ กรุณาเลือกรูปอื่น");
    adminCropImage.src = dataUrl;
  });
});

$("#clearAdminImage")?.addEventListener("click", () => {
  pendingAdminImageData = "";
  adminCropImage = null;
  adminCropPointers.clear(); adminCropGesture = null;
  if ($("#cropAdminImage")) $("#cropAdminImage").disabled = true;
  if ($("#adminImageFile")) $("#adminImageFile").value = "";
  setAdminImagePreview("");
});

function getAdminCropMetrics() {
  const stage = $("#adminImagePreviewWrap");
  if (!stage || !adminCropImage?.naturalWidth) return null;
  const rect = stage.getBoundingClientRect();
  const width = Math.max(1, rect.width), height = Math.max(1, rect.height);
  const baseScale = Math.max(width / adminCropImage.naturalWidth, height / adminCropImage.naturalHeight);
  const zoom = Math.max(1, Number($("#adminImageZoom")?.value || 1));
  const drawWidth = adminCropImage.naturalWidth * baseScale * zoom;
  const drawHeight = adminCropImage.naturalHeight * baseScale * zoom;
  const maxX = Math.max(0, drawWidth - width), maxY = Math.max(0, drawHeight - height);
  return { width, height, drawWidth, drawHeight, maxX, maxY,
    left: -maxX * adminCropPanX, top: -maxY * adminCropPanY };
}
function updateAdminCropPreview() {
  const img = $("#adminImagePreview"), stage = $("#adminImagePreviewWrap");
  if (!img || !stage || !adminCropImage?.naturalWidth) return;
  const m = getAdminCropMetrics();
  if (!m) return;
  img.style.width = `${m.drawWidth}px`;
  img.style.height = `${m.drawHeight}px`;
  img.style.maxWidth = "none";
  img.style.maxHeight = "none";
  img.style.objectFit = "fill";
  img.style.left = `${m.left}px`;
  img.style.top = `${m.top}px`;
  img.style.transform = "none";
  stage.classList.add("is-cropping");
}
$("#adminImageZoom")?.addEventListener("input", updateAdminCropPreview);
$("#resetAdminCrop")?.addEventListener("click", () => {
  adminCropPanX = 0.5; adminCropPanY = 0.5;
  if ($("#adminImageZoom")) $("#adminImageZoom").value = "1";
  updateAdminCropPreview();
});
const adminCropStage = $("#adminImagePreviewWrap");
adminCropStage?.addEventListener("pointerdown", e => {
  if (!adminCropImage?.naturalWidth) return;
  e.preventDefault();
  adminCropStage.setPointerCapture?.(e.pointerId);
  adminCropPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const pts = [...adminCropPointers.values()];
  if (pts.length >= 2) {
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    adminCropGesture = { mode: "pinch", distance: Math.max(1, cropPointerDistance(a, b)), zoom: Number($("#adminImageZoom")?.value || 1), center: cropPointerCenter(a, b) };
  } else {
    adminCropGesture = { mode: "drag", point: { x: e.clientX, y: e.clientY } };
  }
  adminCropStage.classList.add("is-dragging");
});
adminCropStage?.addEventListener("pointermove", e => {
  if (!adminCropPointers.has(e.pointerId) || !adminCropImage?.naturalWidth) return;
  e.preventDefault();
  adminCropPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const pts = [...adminCropPointers.values()];
  if (pts.length >= 2) {
    const a = pts[pts.length - 2], b = pts[pts.length - 1];
    const center = cropPointerCenter(a, b);
    if (adminCropGesture?.mode !== "pinch") {
      adminCropGesture = { mode: "pinch", distance: Math.max(1, cropPointerDistance(a, b)), zoom: Number($("#adminImageZoom")?.value || 1), center };
      return;
    }
    const nextZoom = Math.max(1, Math.min(4, adminCropGesture.zoom * cropPointerDistance(a, b) / adminCropGesture.distance));
    const zoomInput = $("#adminImageZoom");
    if (zoomInput) zoomInput.value = String(nextZoom);
    const m = getAdminCropMetrics();
    if (m) {
      const dx = center.x - adminCropGesture.center.x, dy = center.y - adminCropGesture.center.y;
      if (m.maxX) adminCropPanX = Math.max(0, Math.min(1, adminCropPanX - dx / m.maxX));
      if (m.maxY) adminCropPanY = Math.max(0, Math.min(1, adminCropPanY - dy / m.maxY));
    }
    updateAdminCropPreview();
    adminCropGesture = { ...adminCropGesture, center };
  } else {
    const previous = adminCropGesture?.point || { x: e.clientX, y: e.clientY };
    const m = getAdminCropMetrics();
    if (m) {
      const dx = e.clientX - previous.x, dy = e.clientY - previous.y;
      if (m.maxX) adminCropPanX = Math.max(0, Math.min(1, adminCropPanX - dx / m.maxX));
      if (m.maxY) adminCropPanY = Math.max(0, Math.min(1, adminCropPanY - dy / m.maxY));
    }
    adminCropGesture = { mode: "drag", point: { x: e.clientX, y: e.clientY } };
    updateAdminCropPreview();
  }
});
function stopAdminCropPointer(e) {
  if (e?.pointerId !== undefined) adminCropPointers.delete(e.pointerId);
  if (adminCropPointers.size === 1) {
    const [point] = adminCropPointers.values();
    adminCropGesture = { mode: "drag", point: { ...point } };
  } else if (!adminCropPointers.size) adminCropGesture = null;
  if (!adminCropPointers.size) adminCropStage?.classList.remove("is-dragging");
}
adminCropStage?.addEventListener("pointerup", stopAdminCropPointer);
adminCropStage?.addEventListener("pointercancel", stopAdminCropPointer);
adminCropStage?.addEventListener("lostpointercapture", stopAdminCropPointer);

$("#cropAdminImage")?.addEventListener("click", async () => {
  if (!adminCropImage?.naturalWidth) return toast("กรุณาเลือกรูปภาพจากเครื่องก่อน");
  const cropButton = $("#cropAdminImage");
  const saveButton = $("#saveProduct");
  const previousCropText = cropButton?.textContent || "ใช้ภาพที่ครอบตัด";
  if (cropButton) { cropButton.disabled = true; cropButton.textContent = "กำลังประมวลผลภาพ..."; }
  if (saveButton) saveButton.disabled = true;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1200; canvas.height = 750;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("เบราว์เซอร์ไม่รองรับการครอบตัดภาพ");
    const sourceImage = adminCropImage;
    const zoom = Math.max(1, Number($("#adminImageZoom")?.value || 1));
    const baseScale = Math.max(canvas.width / sourceImage.naturalWidth, canvas.height / sourceImage.naturalHeight);
    const dw = sourceImage.naturalWidth * baseScale * zoom;
    const dh = sourceImage.naturalHeight * baseScale * zoom;
    const maxX = Math.max(0, dw - canvas.width), maxY = Math.max(0, dh - canvas.height);
    ctx.drawImage(sourceImage, -maxX * adminCropPanX, -maxY * adminCropPanY, dw, dh);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error("สร้างภาพที่ครอบตัดไม่สำเร็จ");
    const croppedData = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("อ่านภาพที่ครอบตัดไม่สำเร็จ"));
      reader.readAsDataURL(blob);
    });
    // Commit the new crop only after the canvas and FileReader both finish successfully.
    pendingAdminImageData = croppedData;
    setAdminImagePreview(pendingAdminImageData);
    const img = $("#adminImagePreview");
    if (img) img.style.cssText = "width:100%;height:100%;max-width:100%;max-height:100%;object-fit:cover;left:0;top:0;transform:none";
    adminCropImage = null;
    if ($("#adminImageFile")) $("#adminImageFile").value = "";
    $("#adminImagePreviewWrap")?.classList.remove("is-cropping");
    toast("ครอบตัดภาพเรียบร้อย กดบันทึกสินค้าเพื่อยืนยัน");
  } catch (error) {
    console.error("DoctorStore crop image error:", error);
    toast(error?.message || "ครอบตัดภาพไม่สำเร็จ");
  } finally {
    if (cropButton) { cropButton.textContent = previousCropText; cropButton.disabled = !adminCropImage?.naturalWidth; }
    if (saveButton) saveButton.disabled = false;
  }
});

$("#settingQrFile")?.addEventListener("change", e => {
  const file = e.target.files?.[0];
  readFileAsDataURL(file, dataUrl => {
    pendingQrImageData = dataUrl;
    if ($("#settingQrUrl")) $("#settingQrUrl").value = "";
    setSettingQrPreview(dataUrl);
  });
});

$("#settingQrUrl")?.addEventListener("input", e => {
  const url = e.target.value.trim();
  if (url) {
    pendingQrImageData = url;
    if ($("#settingQrFile")) $("#settingQrFile").value = "";
    setSettingQrPreview(url);
  }
});

$("#clearSettingQr")?.addEventListener("click", () => {
  pendingQrImageData = "";
  if ($("#settingQrFile")) $("#settingQrFile").value = "";
  if ($("#settingQrUrl")) $("#settingQrUrl").value = "";
  setSettingQrPreview("");
});

$("#settingTmQrFile")?.addEventListener("change", e => {
  const file = e.target.files?.[0];
  if (!file || !file.type.startsWith("image/")) return;
  readFileAsDataURL(file, dataUrl => {
    pendingTmQrImageData = dataUrl;
    if ($("#settingTmQrUrl")) $("#settingTmQrUrl").value = "";
    if ($("#settingTmQrPreview")) $("#settingTmQrPreview").src = dataUrl;
    $("#settingTmQrPreviewWrap")?.classList.remove("hidden");
  });
});
$("#settingTmQrUrl")?.addEventListener("input", e => {
  const url = e.target.value.trim();
  if (url) {
    pendingTmQrImageData = url;
    if ($("#settingTmQrFile")) $("#settingTmQrFile").value = "";
    if ($("#settingTmQrPreview")) $("#settingTmQrPreview").src = url;
    $("#settingTmQrPreviewWrap")?.classList.remove("hidden");
  }
});
$("#clearSettingTmQr")?.addEventListener("click", () => {
  pendingTmQrImageData = "";
  if ($("#settingTmQrFile")) $("#settingTmQrFile").value = "";
  if ($("#settingTmQrUrl")) $("#settingTmQrUrl").value = "";
  $("#settingTmQrPreviewWrap")?.classList.add("hidden");
});

$("#settingBankLogo")?.addEventListener("input", () => {
  if ($("#settingBankLogoFile")) $("#settingBankLogoFile").value = "";
  updateBankLogoSettingPreview();
});

$("#settingBankLogoFile")?.addEventListener("change", e => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) { toast("กรุณาเลือกไฟล์รูปภาพเท่านั้น"); e.target.value = ""; return; }
  if (file.size > 2 * 1024 * 1024) { toast("ไฟล์โลโก้ต้องมีขนาดไม่เกิน 2 MB"); e.target.value = ""; return; }
  readFileAsDataURL(file, dataUrl => {
    settings = { ...settings, bankLogo: dataUrl };
    const preview = $("#settingBankLogoPreview");
    if (preview) preview.src = dataUrl;
    $("#settingBankLogoPreviewWrap")?.classList.add("has-custom-logo");
    if ($("#settingBankLogo")) $("#settingBankLogo").value = "";
  });
});

$("#saveSettingsBtn")?.addEventListener("click", async () => {
  const logoValue = String($("#settingBankLogo")?.value || "").trim();
  if (logoValue && !/^https?:\/\//i.test(logoValue)) {
    toast("กรุณาใส่ลิงก์โลโก้ที่ขึ้นต้นด้วย http:// หรือ https://");
    return;
  }
  settings = {
    ...settings,
    accountName: ($("#settingAccountName")?.value || "").trim(),
    bankName: ($("#settingBankName")?.value || "").trim() || defaultSettings.bankName,
    bankLogo: ($("#settingBankLogo")?.value || "").trim() || settings.bankLogo || defaultSettings.bankLogo,
    accountNumber: ($("#settingAccountNumber")?.value || "").trim()
  };
  const saved = await save("settings", settings);
  if (!saved) return;
  renderStoreQr();
  toast("บันทึกข้อมูลบัญชีรับเงินเรียบร้อยแล้ว");
});

$("#homeImageFile")?.addEventListener("change", e => {
  const file = e.target.files?.[0];
  readFileAsDataURL(file, dataUrl => {
    pendingHomeImageData = dataUrl;
    if ($("#homeImageUrl")) $("#homeImageUrl").value = "";
    $("#homeImagePreview").src = dataUrl;
    $("#homeImagePreviewWrap")?.classList.remove("hidden");
  });
});
$("#homeImageUrl")?.addEventListener("input", e => {
  const url = e.target.value.trim();
  pendingHomeImageData = url;
  if (url) {
    if ($("#homeImageFile")) $("#homeImageFile").value = "";
    $("#homeImagePreview").src = url;
    $("#homeImagePreviewWrap")?.classList.remove("hidden");
  }
});
$("#clearHomeImage")?.addEventListener("click", () => {
  pendingHomeImageData = "";
  if ($("#homeImageFile")) $("#homeImageFile").value = "";
  if ($("#homeImageUrl")) $("#homeImageUrl").value = "";
  $("#homeImagePreviewWrap")?.classList.add("hidden");
});
$("#homeBackgroundFile")?.addEventListener("change", e => {
  const file = e.target.files?.[0];
  readFileAsDataURL(file, dataUrl => {
    pendingHomeBackgroundData = dataUrl;
    if ($("#homeBackgroundUrl")) $("#homeBackgroundUrl").value = "";
    $("#homeBackgroundPreview").src = dataUrl;
    $("#homeBackgroundPreviewWrap")?.classList.remove("hidden");
  });
});
$("#homeBackgroundUrl")?.addEventListener("input", e => {
  const url = e.target.value.trim();
  pendingHomeBackgroundData = url;
  if (url) {
    if ($("#homeBackgroundFile")) $("#homeBackgroundFile").value = "";
    $("#homeBackgroundPreview").src = url;
    $("#homeBackgroundPreviewWrap")?.classList.remove("hidden");
  }
});
$("#clearHomeBackground")?.addEventListener("click", () => {
  pendingHomeBackgroundData = "";
  if ($("#homeBackgroundFile")) $("#homeBackgroundFile").value = "";
  if ($("#homeBackgroundUrl")) $("#homeBackgroundUrl").value = "";
  $("#homeBackgroundPreviewWrap")?.classList.add("hidden");
});
$("#saveHomeSettings")?.addEventListener("click", async () => {
  settings.homeTitle = ($("#homeTitle")?.value || "").trim() || defaultSettings.homeTitle;
  settings.homeSubtitle = ($("#homeSubtitle")?.value || "").trim() || defaultSettings.homeSubtitle;
  settings.homeAnnouncement = ($("#homeAnnouncement")?.value || "").trim() || defaultSettings.homeAnnouncement;
  settings.homeTagTop = ($("#homeTagTop")?.value || "").trim() || defaultSettings.homeTagTop;
  settings.homeTagBottom = ($("#homeTagBottom")?.value || "").trim() || defaultSettings.homeTagBottom;
  settings.homeImage = pendingHomeImageData || ($("#homeImageUrl")?.value || "").trim();
  settings.homeBackground = pendingHomeBackgroundData || ($("#homeBackgroundUrl")?.value || "").trim();
  settings.homeHeroOverlayText = ($("#homeHeroOverlayText")?.value || "").trim();
  settings.homeHeroTextColor = $("#homeHeroTextColor")?.value || "#ffffff";
  const saved = await save("settings", settings);
  if (!saved) return;
  renderHomeSettings();
  toast("บันทึกการตกแต่งหน้าหลักแล้ว");
});

$("#topupSlip")?.addEventListener("change", e => {
  const file = e.target.files?.[0];
  const wrap = $("#topupSlipPreviewWrap");
  const img = $("#topupSlipPreview");
  if (!file) {
    pendingSlipData = "";
    wrap?.classList.add("hidden");
    return;
  }
  readFileAsDataURL(file, dataUrl => {
    pendingSlipData = dataUrl;
    if (img) img.src = dataUrl;
    wrap?.classList.remove("hidden");
  });
});

document.addEventListener("change", async e => {
  const statusSelect = e.target.closest("[data-order-status]");
  if (!statusSelect) return;
  const previous = statusSelect.dataset.previous || "รอดำเนินการ";
  statusSelect.disabled = true;
  try {
    const response = await fetch(`/api/admin/orders/${encodeURIComponent(statusSelect.dataset.orderStatus)}/status`, {
      method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: statusSelect.value })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "อัปเดตสถานะไม่สำเร็จ");
    toast("อัปเดตสถานะคำสั่งซื้อแล้ว");
    await renderAdminOrders();
  } catch (error) {
    toast(error.message || "อัปเดตสถานะไม่สำเร็จ");
    statusSelect.value = previous;
  } finally { statusSelect.disabled = false; }
});

$("#categoryTabs")?.addEventListener("click", e => {
  const t = e.target.closest("[data-category]");
  if (!t) return;
  activeCategory = t.dataset.category;
  document.querySelectorAll(".tab[data-category]").forEach(x => x.classList.toggle("active", x === t));
  renderProducts();
});

$("#searchInput")?.addEventListener("input", renderProducts);
$("#sortSelect")?.addEventListener("change", renderProducts);
$("#cartOpen")?.addEventListener("click", () => openLayer($("#cartDrawer")));

function openMyAccount(e) {
  e?.preventDefault();
  renderProfile();
  openLayer($("#accountModal"));
}

function toggleProfileDropdown(force) {
  const menu = $("#profileDropdown");
  const trigger = $("#accountOpen");
  if (!menu || !trigger) return;
  const shouldOpen = typeof force === "boolean" ? force : !menu.classList.contains("open");
  menu.classList.toggle("open", shouldOpen);
  trigger.setAttribute("aria-expanded", String(shouldOpen));
  if (shouldOpen) renderProfile();
}

$("#headerLoginOpen")?.addEventListener("click", () => openMemberModal("login"));
$("#headerRegisterOpen")?.addEventListener("click", () => openMemberModal("register"));
$("#mobileLoginOpen")?.addEventListener("click", () => { $("#mobileNav")?.classList.remove("open"); openMemberModal("login"); });
$("#mobileRegisterOpen")?.addEventListener("click", () => { $("#mobileNav")?.classList.remove("open"); openMemberModal("register"); });
$("#accountOpen")?.addEventListener("click", () => toggleProfileDropdown());
$("#profileAccountOpen")?.addEventListener("click", () => {
  toggleProfileDropdown(false);
  if (!memberUser) { openMemberModal("login"); return; }
  location.hash = "account"; applyPageRoute();
});
$("#profileTopupOpen")?.addEventListener("click", () => {
  toggleProfileDropdown(false);
  openTopupFromNav();
});
$("#profileOrdersOpen")?.addEventListener("click", () => {
  toggleProfileDropdown(false);
  if (!memberUser) { openMemberModal(); const m = $("#memberAuthMessage"); if (m) m.textContent = "เข้าสู่ระบบก่อนเพื่อดูประวัติการสั่งซื้อ"; return; }
  closeLayers(); location.hash = "account"; applyPageRoute(); document.querySelector('[data-account-tab="orders"]')?.click();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
$("#profileTopupHistoryOpen")?.addEventListener("click", () => {
  toggleProfileDropdown(false);
  if (!memberUser) { openMemberModal("login"); const m = $("#memberAuthMessage"); if (m) m.textContent = "เข้าสู่ระบบก่อนเพื่อดูประวัติการเติมเครดิต"; return; }
  closeLayers();
  location.hash = "account";
  applyPageRoute();
  document.querySelector('[data-account-tab="topups"]')?.click();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
function openTopupFromNav() {
  toggleProfileDropdown(false);
  if (!memberUser) { openMemberModal("login"); const msg = $("#memberAuthMessage"); if (msg) msg.textContent = "เข้าสู่ระบบก่อนเติมเครดิต"; return; }
  closeLayers();
  location.hash = "topup";
  applyPageRoute();
  renderProfile();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
$("#navTopupOpen")?.addEventListener("click", e => { e.preventDefault(); openTopupFromNav(); });
$("#mobileTopupOpen")?.addEventListener("click", () => { $("#mobileNav")?.classList.remove("open"); openTopupFromNav(); });
$("#mobileProfileOpen")?.addEventListener("click", () => { $("#mobileNav")?.classList.remove("open"); if (!memberUser) { openMemberModal("login"); return; } location.hash = "account"; applyPageRoute(); });
$("#mobileOrdersOpen")?.addEventListener("click", () => {
  $("#mobileNav")?.classList.remove("open");
  if (!memberUser) { openMemberModal(); const m = $("#memberAuthMessage"); if (m) m.textContent = "เข้าสู่ระบบก่อนเพื่อดูประวัติการสั่งซื้อ"; return; }
  closeLayers(); location.hash = "account"; applyPageRoute(); document.querySelector('[data-account-tab="orders"]')?.click();
  window.scrollTo({ top: 0, behavior: "smooth" });
});
$("#mobileLogoutBtn")?.addEventListener("click", () => {
  $("#mobileNav")?.classList.remove("open");
  logoutMember();
});
document.querySelector('[data-how-topup]')?.addEventListener("click", () => {
  if (!memberUser) { openMemberModal("login"); return; }
  openTopupFromNav();
});
document.querySelector('[data-how-orders]')?.addEventListener("click", () => {
  if (!memberUser) { openMemberModal("login"); return; }
  location.hash = "account"; applyPageRoute();
  document.querySelector('[data-account-tab="orders"]')?.click();
});
document.addEventListener("click", e => {
  if (!e.target.closest(".profile-menu-wrap")) toggleProfileDropdown(false);
});

$("#accountTopup")?.addEventListener("click", () => {
  closeLayers();
  openTopupFromNav();
});

$("#accountOkay")?.addEventListener("click", closeLayers);
$("#overlay")?.addEventListener("click", closeLayers);

$("#checkoutBtn")?.addEventListener("click", () => {
  if (!cart.length) return toast("กรุณาเลือกสินค้าก่อน");
  const total = cart.reduce((s, p) => s + p.price, 0);
  if (balance < total) return toast("เครดิตไม่พอ กรุณาเติมเครดิตก่อน");
  if (!confirm(`ยืนยันสั่งซื้อ ${cart.length} รายการ รวม ${money(total)}?`)) return;

  for (const item of cart) {
    const p = products.find(x => x.id === item.id);
    if (!p || p.stock < 1) return toast("สต็อกเปลี่ยนแปลง กรุณาตรวจสอบใหม่");
  }

  balance -= total;
  cart.forEach(item => {
    const p = products.find(x => x.id === item.id);
    if (p) p.stock -= 1;
  });

  orders.push({
    id: Date.now(),
    date: new Date().toLocaleString("th-TH"),
    items: cart.map(x => ({ id: x.id, name: x.name })),
    total,
    status: "รอดำเนินการ"
  });

  cart = [];
  save("balance", balance);
  save("products", products);
  save("orders", orders);
  renderProfile();
  renderProducts();
  renderCart();
  closeLayers();
  toast("สร้างคำสั่งซื้อในโหมดทดลองแล้ว");
});


$("#purchaseConfirmBtn")?.addEventListener("click", async () => {
  if (!purchaseProduct) return;
  const total = Number(purchaseProduct.price || 0);
  if (Number(balance || 0) < total) {
    closeLayers();
    openTopupFromNav();
    return;
  }
  const button = $("#purchaseConfirmBtn");
  button.disabled = true;
  button.textContent = "กำลังดำเนินการ…";
  $("#purchaseMessage").textContent = "กำลังบันทึกคำสั่งซื้อ";
  try {
    const response = await fetch("/api/orders", {
      method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: [{ id: purchaseProduct.id, name: purchaseProduct.name }] })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "สั่งซื้อไม่สำเร็จ กรุณาลองใหม่");
    if (result.balance !== undefined) balance = Number(result.balance);
    else await refreshServerWallet();
    if (result.order) serverOrders.unshift(result.order);
    const successCode = result.order?.id ? ` รหัสคำสั่งซื้อ: ${result.order.id}` : "";
    $("#purchaseMessage").textContent = `ซื้อสินค้าสำเร็จ!${successCode}`;
    $("#purchaseMessage").classList.add("purchase-success-message");
    button.textContent = "ซื้อสำเร็จแล้ว";
    toast("ซื้อสินค้าสำเร็จ");
    renderProfile(); renderProducts(); renderOrderHistory(); renderAccountPage();
    purchaseProduct = null;
  } catch (error) {
    $("#purchaseMessage").textContent = error.message || "เกิดข้อผิดพลาดในการสั่งซื้อ";
    toast(error.message || "สั่งซื้อไม่สำเร็จ");
  } finally {
    if (button.textContent === "ซื้อสำเร็จแล้ว") {
      button.disabled = true;
    } else {
      button.disabled = false;
      button.textContent = "ยืนยันสั่งซื้อ";
    }
  }
});
document.addEventListener("click", async e => {
  if (e.target.closest("[data-lucky-reward-close]")) { closeLayers(); return; }
  const copyOrder = e.target.closest("[data-copy-order]");
  if (!copyOrder) return;
  const code = String(copyOrder.dataset.copyOrder || "").trim();
  if (!code) return toast("ไม่พบรหัสคำสั่งซื้อ");
  try {
    await navigator.clipboard.writeText(code);
  } catch {
    const field = document.createElement("textarea"); field.value = code;
    document.body.appendChild(field); field.select(); document.execCommand("copy"); field.remove();
  }
  toast("คัดลอกรหัสคำสั่งซื้อแล้ว");
});

$("#copyStoreAccount")?.addEventListener("click", async () => {
  const number = String(settings.accountNumber || "").trim();
  if (!number) return toast("ร้านค้ายังไม่ได้ตั้งค่าเลขบัญชี");
  try {
    await navigator.clipboard.writeText(number);
    toast("คัดลอกเลขบัญชีแล้ว");
  } catch {
    const field = document.createElement("textarea");
    field.value = number; document.body.appendChild(field); field.select();
    document.execCommand("copy"); field.remove(); toast("คัดลอกเลขบัญชีแล้ว");
  }
});

$("#submitTopup")?.addEventListener("click", async () => {
  const file = $("#topupSlip")?.files?.[0];
  const msg = $("#topupMessage");
  if (!memberUser) { if (msg) msg.textContent = "กรุณาเข้าสู่ระบบก่อนเติมเงิน"; return; }
  if (!file || !file.type.startsWith("image/")) {
    if (msg) msg.textContent = "กรุณาแนบหลักฐานการชำระเงิน";
    return;
  }
  if (file.size > 4 * 1024 * 1024) { if (msg) msg.textContent = "รูปสลิปต้องมีขนาดไม่เกิน 4 MB"; return; }
  const button = $("#submitTopup");
  if (button) { button.disabled = true; button.textContent = "กำลังตรวจสอบสลิป…"; }
  if (msg) msg.textContent = "กำลังตรวจสอบหลักฐานการชำระเงิน กรุณาอย่าปิดหน้านี้";
  try {
    const body = new FormData();
    body.set("image", file, file.name);
    const response = await fetch("/api/topups", { method: "POST", credentials: "same-origin", body });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "ส่งสลิปไม่สำเร็จ");
    await refreshServerWallet();
    pendingSlipData = "";
    if ($("#topupSlip")) $("#topupSlip").value = "";
    $("#topupSlipPreviewWrap")?.classList.add("hidden");
    document.querySelectorAll("[data-topup-package]").forEach(b => b.classList.remove("active"));
    if (result.credited) {
      if (msg) msg.textContent = `ตรวจสอบหลักฐานสำเร็จ พบยอดโอน ${money(result.amount)} บาท เพิ่มเครดิตเรียบร้อยแล้ว`;
      toast("ตรวจสอบการโอนสำเร็จ เพิ่มเครดิตเรียบร้อยแล้ว");
    } else {
      if (msg) msg.textContent = result.message || "รับหลักฐานแล้ว กำลังรอการตรวจสอบ ยังไม่มีการเพิ่มเครดิต";
      toast("รับหลักฐานแล้ว รายการกำลังรอตรวจสอบ ยังไม่มีการเพิ่มเครดิต");
    }
  } catch (error) {
    if (msg) msg.textContent = error.message;
    toast(error.message);
  } finally {
    if (button) { button.disabled = false; button.textContent = "ยืนยันการโอนเงิน"; }
  }
});

$("#submitWalletTopup")?.addEventListener("click", () => {
  const amount = Number($("#walletAmount")?.value || 0);
  const sender = ($("#walletSender")?.value || "").trim();
  const reference = ($("#walletReference")?.value || "").trim();
  const msg = $("#topupMessage");
  if (!Number.isInteger(amount) || amount < 1 || amount > 50000) {
    if (msg) msg.textContent = "กรุณากรอกจำนวนเงิน 1–50,000 บาท";
    return;
  }
  if (!sender) { if (msg) msg.textContent = "กรุณากรอกเบอร์ผู้โอน"; return; }
  topups.push({ id: Date.now(), method: "wallet", amount, sender, reference, status: "รอตรวจสอบ", date: new Date().toLocaleString("th-TH") });
  save("topups", topups);
  $("#walletAmount").value = ""; $("#walletSender").value = ""; $("#walletReference").value = "";
  if (msg) msg.textContent = "ส่งคำขอ TrueMoney Wallet แล้ว สถานะ: รอตรวจสอบ";
  renderProfile(); renderAdminTopups(); toast("ส่งคำขอเติมเครดิตแล้ว");
});

$("#submitTmQrTopup")?.addEventListener("click", () => {
  const amount = Number($("#tmQrAmount")?.value || 0);
  const file = $("#tmQrSlip")?.files?.[0];
  const msg = $("#topupMessage");
  if (!Number.isInteger(amount) || amount < 1 || amount > 50000) {
    if (msg) msg.textContent = "กรุณากรอกจำนวนเงิน 1–50,000 บาท";
    return;
  }
  if (!file || !file.type.startsWith("image/")) {
    if (msg) msg.textContent = "กรุณาแนบสลิป TrueMoney QR";
    return;
  }
  readFileAsDataURL(file, dataUrl => {
    topups.push({ id: Date.now(), method: "tmqr", amount, fileName: file.name, slipData: dataUrl, status: "รอตรวจสอบ", date: new Date().toLocaleString("th-TH") });
    save("topups", topups);
    $("#tmQrAmount").value = ""; $("#tmQrSlip").value = "";
    if (msg) msg.textContent = "ส่งสลิป TrueMoney QR แล้ว สถานะ: รอตรวจสอบ";
    renderProfile(); renderAdminTopups(); toast("ส่งสลิปเรียบร้อย");
  });
});

$("#submitCouponTopup")?.addEventListener("click", () => {
  const couponCode = ($("#topupCouponCode")?.value || "").trim();
  const amount = Number($("#couponAmount")?.value || 0);
  const msg = $("#topupMessage");
  if (!couponCode) { if (msg) msg.textContent = "กรุณากรอกรหัสคูปอง"; return; }
  if (!Number.isInteger(amount) || amount < 1 || amount > 50000) {
    if (msg) msg.textContent = "กรุณากรอกมูลค่าคูปอง 1–50,000 บาท";
    return;
  }
  topups.push({ id: Date.now(), method: "coupon", amount, couponCode, status: "รอตรวจสอบ", date: new Date().toLocaleString("th-TH") });
  save("topups", topups);
  $("#topupCouponCode").value = ""; $("#couponAmount").value = "";
  if (msg) msg.textContent = "ส่งคูปองแล้ว รอแอดมินตรวจสอบ";
  renderProfile(); renderAdminTopups(); toast("ส่งคูปองตรวจสอบแล้ว");
});

$("#submitAngpao")?.addEventListener("click", () => {
  const link = ($("#angpaoLink")?.value || "").trim();
  const amount = 0;
  const msg = $("#topupMessage");

  if (!link || !link.includes("truemoney.com")) {
    if (msg) msg.textContent = "กรุณาวางลิงก์ซองอั่งเปา TrueMoney ที่ถูกต้อง";
    return;
  }

  topups.push({
    id: Date.now(),
    method: "angpao",
    amount,
    link,
    status: "รอตรวจสอบ",
    date: new Date().toLocaleString("th-TH")
  });

  save("topups", topups);
  if ($("#angpaoLink")) $("#angpaoLink").value = "";
  if (msg) msg.textContent = "ส่งลิงก์ซองอั่งเปาแล้ว สถานะ: รอตรวจสอบ";
  renderProfile();
  renderAdminTopups();
  toast("ส่งลิงก์ซองอั่งเปาแล้ว");
});

// Admin access uses a dedicated URL route instead of a hidden footer gesture.
const ADMIN_ROUTE = "ADMINDOCTORSTORE.Ss1rx";

async function openAdminRoute() {
  const loginPage = $("#adminLoginModal"), dashboard = $("#adminModal");
  document.body.classList.add("admin-page-active");
  if (loginPage) loginPage.classList.add("hidden");
  if (dashboard) dashboard.classList.add("hidden");
  try {
    const response = await fetch("/api/admin/session", {credentials:"same-origin",cache:"no-store"});
    const session = await response.json().catch(()=>({}));
    adminAuthenticated = !!session.authenticated;
  } catch { adminAuthenticated = false; }
  if (adminAuthenticated) {
    await hydrateAdminStore();
    loginPage?.classList.add("hidden"); dashboard?.classList.remove("hidden");
    renderAdminAll(); refreshAdminDbStatus();
  } else {
    loginPage?.classList.remove("hidden");
    if ($("#adminPasscode")) $("#adminPasscode").value = "";
    if ($("#adminLoginMessage")) $("#adminLoginMessage").textContent = "";
  }
}

async function refreshAdminDbStatus() {
  const label = $("#adminDbStatus");
  if (!label) return;
  label.textContent = "สถานะฐานข้อมูล: กำลังตรวจสอบ...";
  label.dataset.state = "checking";
  try {
    const response = await fetch("/api/health", { credentials: "same-origin", cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result?.ok) throw new Error("D1 unavailable");
    label.textContent = "ฐานข้อมูล D1: เชื่อมต่อแล้ว";
    label.dataset.state = "online";
  } catch {
    label.textContent = "ฐานข้อมูล D1: ยังเชื่อมต่อไม่ได้";
    label.dataset.state = "offline";
  }
}

$("#adminLoginBtn")?.addEventListener("click", async () => {
  const pass = ($("#adminPasscode")?.value || "");
  const msg = $("#adminLoginMessage");
  if (msg) msg.textContent = "กำลังตรวจสอบบัญชีผู้ดูแล…";
  try {
    const r = await fetch("/api/admin/session", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: pass }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || "เข้าสู่ระบบไม่สำเร็จ");
    await hydrateAdminStore();
    adminAuthenticated = true;
    if (msg) msg.textContent = "";
    if ($("#adminPasscode")) $("#adminPasscode").value = "";
    closeLayers(); $("#adminLoginModal")?.classList.add("hidden"); $("#adminModal")?.classList.remove("hidden"); renderAdminAll(); refreshAdminDbStatus();
  } catch (err) { if (msg) msg.textContent = err.message; }
});

$("#saveProduct")?.addEventListener("click", async () => {
  const saveButton = $("#saveProduct");
  if (saveButton?.disabled) return;
  const wasEditing = editingProductId !== null;
  const targetId = editingProductId;
  const oldText = saveButton?.textContent || (wasEditing ? "บันทึกการแก้ไข" : "บันทึกสินค้า");
  if (saveButton) { saveButton.disabled = true; saveButton.textContent = "กำลังบันทึก..."; }
  try {
    const name = ($("#adminName")?.value || "").trim();
    const category = $("#adminCategory")?.value || "starter";
    const price = Number($("#adminPrice")?.value);
    const stock = Number($("#adminStock")?.value);
    const badge = categoryName(category);
    const bind = ($("#adminBind")?.value || "").trim();
    const description = ($("#adminDescription")?.value || "").trim();
    if (!name || !Number.isFinite(price) || price < 1 || !description || !Number.isInteger(stock) || stock < 0) {
      toast("กรุณากรอกชื่อสินค้า ราคา รายละเอียด และสต็อกให้ถูกต้อง");
      return;
    }

    // Keep the existing image when editing without selecting/cropping a replacement.
    const current = wasEditing ? products.find(x => x.id === targetId) : null;
    if (wasEditing && !current) throw new Error("ไม่พบสินค้าที่ต้องการแก้ไข กรุณาเปิดรายการใหม่อีกครั้ง");
    const nextProduct = {
      ...(current || {}),
      id: current?.id ?? Date.now(),
      name, category, price, stock, badge,
      emoji: current?.emoji || "🎮",
      level: current?.level || "",
      bind,
      highlights: current?.highlights || "",
      image: pendingAdminImageData || current?.image || "",
      imageFit: "cover",
      description
    };
    const nextProducts = wasEditing
      ? products.map(item => item.id === targetId ? nextProduct : item)
      : [...products, nextProduct];

    const saved = await save("products", nextProducts);
    if (!saved) return; // Leave the editor open and preserve the user's input on failure.
    renderProducts();
    renderAdminProducts();
    clearAdminForm();
    toast(wasEditing ? "บันทึกการแก้ไขสินค้าสำเร็จ" : "เพิ่มสินค้าสำเร็จ");
  } catch (error) {
    console.error("DoctorStore save product error:", error);
    toast("บันทึกสินค้าไม่สำเร็จ: " + (error?.message || "เกิดข้อผิดพลาด"));
  } finally {
    if (saveButton) {
      saveButton.disabled = false;
      saveButton.textContent = wasEditing ? "บันทึกการแก้ไข" : "บันทึกสินค้า";
    }
  }
});
$("#cancelEdit")?.addEventListener("click", clearAdminForm);

$("#mobileMenu")?.addEventListener("click", () => $("#mobileNav")?.classList.toggle("open"));
$("#mobileNav")?.addEventListener("click", e => {
  if (e.target.tagName === "A" || e.target.tagName === "BUTTON") $("#mobileNav")?.classList.remove("open");
});

$("#searchToggle")?.addEventListener("click", () => {
  document.querySelector("#products")?.scrollIntoView({ behavior: "smooth" });
  setTimeout(() => $("#searchInput")?.focus(), 350);
});

document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    toggleProfileDropdown(false);
    closeLayers();
  }
});


const themeToggle = $("#themeToggle");
function applyTheme(mode) {
  const light = mode === "light";
  document.body.classList.toggle("light-theme", light);
  if (themeToggle) {
    themeToggle.querySelector(".theme-icon").textContent = light ? "🌙" : "☀️";
    themeToggle.setAttribute("aria-label", light ? "เปลี่ยนเป็นโหมดกลางคืน" : "เปลี่ยนเป็นโหมดกลางวัน");
  }
}
let savedTheme = "dark";
try { savedTheme = localStorage.getItem("ds_theme") || "dark"; } catch {}
applyTheme(savedTheme);
themeToggle?.addEventListener("click", () => {
  const next = document.body.classList.contains("light-theme") ? "dark" : "light";
  try { localStorage.setItem("ds_theme", next); } catch {}
  applyTheme(next);
});

// เมนูหมวดหมู่บนแถบนำทาง
$("#categoryMenuToggle")?.addEventListener("click", () => {
  const menu = $("#categoryMenu");
  const opened = menu?.classList.toggle("open");
  $("#categoryMenuToggle")?.setAttribute("aria-expanded", String(!!opened));
});
$("#categoryMenu")?.addEventListener("click", e => {
  const item = e.target.closest("[data-nav-category]");
  if (!item) return;
  activeCategory = item.dataset.navCategory;
  document.querySelectorAll(".tab[data-category]").forEach(x => x.classList.toggle("active", x.dataset.category === activeCategory));
  renderProducts();
  $("#categoryMenu")?.classList.remove("open");
  $("#categoryMenuToggle")?.setAttribute("aria-expanded", "false");
  location.hash = "products";
});

// เมนูบริการลูกค้า: คง Live Chat / Ticket และช่องทางติดต่อร้านค้า
$("#servicesMenuToggle")?.addEventListener("click", () => {
  const menu = $("#servicesMenu");
  const opened = menu?.classList.toggle("open");
  $("#servicesMenuToggle")?.setAttribute("aria-expanded", String(!!opened));
});
document.addEventListener("click", e => {
  if (!e.target.closest(".services-menu-wrap")) {
    $("#servicesMenu")?.classList.remove("open");
    $("#servicesMenuToggle")?.setAttribute("aria-expanded", "false");
    $("#categoryMenu")?.classList.remove("open");
    $("#categoryMenuToggle")?.setAttribute("aria-expanded", "false");
  }
});
function openServiceModal(id) {
  closeLayers();
  openLayer($("#" + id));
  $("#servicesMenu")?.classList.remove("open");
}
$("#openLiveChat")?.addEventListener("click", () => openServiceModal("liveChatModal"));
$("#mobileLiveChat")?.addEventListener("click", () => openServiceModal("liveChatModal"));

// โหลดสินค้าและการตั้งค่าจากฐานข้อมูลก่อนวาดหน้าร้าน เพื่อให้ข้อมูลไม่หายเมื่อรีเฟรช
async function bootstrapStorefront() {
  await hydratePublicStore();
  renderProducts();
  renderCart();
  renderProfile();
  renderHomeSettings();
  // Restore a directly opened/refreshed Lucky Box detail URL after its data loads.
  if (location.hash.replace(/^#/, "") === "lucky-box") showLuckyBoxDetail();
}
bootstrapStorefront();

// Dedicated member account page with IDIN-style tabs.
function renderAccountPage() {
  if (!memberUser) return;
  const name = memberUser.username || memberUser.email?.split("@")[0] || "สมาชิก";
  const nameEl = $("#accountPageName"); if (nameEl) nameEl.textContent = name;
  const balEl = $("#accountPageBalance"); if (balEl) balEl.textContent = money(balance);
  const topupList = $("#accountTopupsList");
  if (topupList) topupList.innerHTML = topups.length ? topups.slice().reverse().map(t => `<div class="account-history-row"><b>${t.method === "angpao" ? "🧧 ซองอั่งเปา" : "🏦 QR / โอนเงิน"} · ${t.amount ? money(t.amount) : "รอตรวจสอบ"}</b><small>${escapeHtml(t.date || "-")} · ${escapeHtml(t.status || "-")}</small></div>`).join("") : '<p class="muted">ยังไม่มีประวัติการเติมเงิน</p>';
  const purchaseList = $("#accountPurchasesList");
  if (purchaseList) renderMemberOrderList(purchaseList, { account: true });
  const ordersList = $("#accountOrdersList");
  if (ordersList) renderMemberOrderList(ordersList, { account: true });
}


document.addEventListener("click", e => {
  const pageButton = e.target.closest("[data-member-order-page]");
  if (pageButton) loadMemberOrders(Math.max(1, Number(pageButton.dataset.memberOrderPage || 1))).then(() => { renderOrderHistory(); renderAccountPage(); });
  if (e.target.closest("[data-member-order-toggle]")) { memberOrderExpanded = !memberOrderExpanded; renderOrderHistory(); renderAccountPage(); }
  if (e.target.closest("#retryMemberOrders")) loadMemberOrders();
});

document.querySelectorAll("[data-account-tab]").forEach(btn => btn.addEventListener("click", () => {
  const tab = btn.dataset.accountTab;
  document.querySelectorAll("[data-account-tab]").forEach(x => x.classList.toggle("active", x === btn));
  ["password","purchases","topups","orders"].forEach(key => $("#accountTab" + key[0].toUpperCase() + key.slice(1))?.classList.toggle("hidden", key !== tab));
  if (tab !== "password") renderAccountPage();
}));
$("#accountPageTopup")?.addEventListener("click", e => { e.preventDefault(); openTopupFromNav(); });
$("#changePasswordForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  const msg = $("#changePasswordMessage");
  const current = $("#currentAccountPassword")?.value || "";
  const next = $("#newAccountPassword")?.value || "";
  const confirmNext = $("#confirmAccountPassword")?.value || "";
  if (next.length < 6) { msg.textContent = "รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร"; return; }
  if (next !== confirmNext) { msg.textContent = "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน"; return; }
  try {
    await memberApi("auth/password", {
      method: "POST",
      body: JSON.stringify({ currentPassword: current, newPassword: next })
    });
    msg.textContent = "เปลี่ยนรหัสผ่านเรียบร้อยแล้ว";
    e.target.reset();
  } catch (error) {
    msg.textContent = error.message || "ไม่สามารถเปลี่ยนรหัสผ่านได้ กรุณาลองใหม่";
  }
});

// Order history is a dedicated view; keep its personal data off all other pages.
$("#productBackBtn")?.addEventListener("click", () => { location.hash = "home"; window.scrollTo({ top: 0, behavior: "smooth" }); });
$("#productBackHome")?.addEventListener("click", () => { location.hash = "home"; });

function applyPageRoute() {
  const route = location.hash.replace(/^#/, "");
  if (route === ADMIN_ROUTE) { openAdminRoute(); return; }
  document.body.classList.remove("admin-page-active");
  $("#adminModal")?.classList.add("hidden"); $("#adminLoginModal")?.classList.add("hidden");
  const productRoute = route.match(/^product-(\d+)$/);
  const isProductPage = !!productRoute;
  const isLuckyBoxPage = route === "lucky-box";
  document.body.classList.toggle("product-page-active", isProductPage || isLuckyBoxPage);
  if (isProductPage) renderProductPage(Number(productRoute[1]));
  if (isLuckyBoxPage) showLuckyBoxDetail();
  const isOrdersPage = route === "order-history";
  const isAccountPage = route === "account";
  const isTopupPage = route === "topup";
  if ((isOrdersPage || isAccountPage || isTopupPage) && !memberUser) {
    // Do not reopen the account/login popup automatically on refresh or stale account hashes.
    // Authentication remains available through the explicit login/register controls and profile dropdown.
    document.body.classList.remove("orders-page", "account-page-active", "topup-page-active");
    history.replaceState(null, "", location.pathname + location.search + "#home");
    return;
  }
  document.body.classList.toggle("orders-page", isOrdersPage);
  document.body.classList.toggle("account-page-active", isAccountPage);
  document.body.classList.toggle("topup-page-active", isTopupPage);
  if (isOrdersPage) loadMemberOrders();
  if (isAccountPage) renderAccountPage();
  if (isTopupPage) { renderProfile(); refreshServerWallet().catch(() => {}); }
  if (isTopupPage) { renderProfile(); refreshServerWallet().catch(() => {}); }
}
window.addEventListener("hashchange", applyPageRoute);
applyPageRoute();

refreshMember();




$("#dropdownLogoutBtn")?.addEventListener("click", () => {
  toggleProfileDropdown(false);
  logoutMember();
});

(function () {
  let selectedMemberKey = "";
  let membersCache = [];
  let loading = false;

  function updateMemberStats(members) {
    const statMembers = $("#adminStatMembers");
    const statCredits = $("#adminStatCredits");
    const statSelected = $("#adminSelectedMemberLabel");
    if (statMembers) statMembers.textContent = String(members.length);
    if (statCredits) statCredits.textContent = `฿${members.reduce((sum, m) => sum + Number(m.balance || 0), 0).toFixed(2)}`;
    const selected = members.find(m => m.id === selectedMemberKey);
    if (statSelected) statSelected.textContent = selected ? (selected.username || selected.memberCode || selected.email) : "-";
    const selectedInfo = $("#adminMemberSelectedInfo");
    if (selectedInfo) selectedInfo.textContent = selected
      ? `เลือกแล้ว: ${selected.username || selected.email} · ${selected.memberCode || "-"} · คงเหลือ ฿${Number(selected.balance || 0).toFixed(2)}`
      : "ยังไม่ได้เลือกสมาชิก";
  }

  function renderAdminMembers() {
    const listEl = $("#adminMembersList");
    if (!listEl) return;
    const q = String($("#adminMemberSearch")?.value || "").trim().toLowerCase();
    const filtered = membersCache.filter(m =>
      !q || [m.username, m.email, m.memberCode].some(v => String(v || "").toLowerCase().includes(q))
    );
    updateMemberStats(membersCache);
    if (!filtered.length) {
      listEl.innerHTML = '<p class="muted">ไม่พบสมาชิกที่ตรงกับคำค้น</p>';
      return;
    }
    listEl.innerHTML = filtered.map(m => {
      const active = m.id === selectedMemberKey ? "active" : "";
      const date = m.createdAt ? new Date(m.createdAt).toLocaleDateString("th-TH") : "-";
      return `<button type="button" class="admin-item admin-member-row ${active}" data-member-key="${escapeHtml(m.id)}">
        <span class="admin-member-main">
          <b>${escapeHtml(m.username || m.email || "สมาชิก")}</b>
          <small>${escapeHtml(m.memberCode || "-")} · ${escapeHtml(m.email || "")}</small>
          <small>สมัครเมื่อ ${escapeHtml(date)}</small>
        </span>
        <strong>฿${Number(m.balance || 0).toFixed(2)}</strong>
      </button>`;
    }).join("");
    listEl.querySelectorAll("[data-member-key]").forEach(el => {
      el.addEventListener("click", () => {
        selectedMemberKey = el.getAttribute("data-member-key") || "";
        renderAdminMembers();
      });
    });
  }

  async function loadAdminMembers(showToast = false) {
    const listEl = $("#adminMembersList");
    if (!listEl || loading) return;
    loading = true;
    listEl.innerHTML = '<p class="muted">กำลังโหลดรายชื่อสมาชิกจาก D1…</p>';
    const refreshBtn = $("#adminRefreshMembers");
    if (refreshBtn) { refreshBtn.disabled = true; refreshBtn.textContent = "กำลังโหลด…"; }
    try {
      const data = await memberApi("admin/members", { method: "GET", headers: {} });
      membersCache = Array.isArray(data.members) ? data.members : [];
      if (!membersCache.some(m => m.id === selectedMemberKey)) selectedMemberKey = "";
      renderAdminMembers();
      if (showToast) toast(`โหลดรายชื่อสมาชิก ${membersCache.length} บัญชีแล้ว`);
    } catch (error) {
      listEl.innerHTML = `<div class="admin-member-error"><b>โหลดรายชื่อสมาชิกไม่สำเร็จ</b><p>${escapeHtml(error.message)}</p><small>ตรวจสอบว่าเข้าสู่ระบบแอดมินแล้ว และ Worker เชื่อมต่อ D1 ได้</small></div>`;
    } finally {
      loading = false;
      if (refreshBtn) { refreshBtn.disabled = false; refreshBtn.textContent = "↻ รีเฟรชรายชื่อ"; }
    }
  }

  document.addEventListener("click", e => {
    const tab = e.target.closest("[data-admin-tab]");
    if (tab && tab.getAttribute("data-admin-tab") === "members") setTimeout(() => loadAdminMembers(false), 20);
  });
  $("#adminMemberSearch")?.addEventListener("input", renderAdminMembers);
  $("#adminRefreshMembers")?.addEventListener("click", () => loadAdminMembers(true));
  $("#adminApplyCredit")?.addEventListener("click", async () => {
    const delta = Number($("#adminCreditAdjust")?.value || 0);
    if (!selectedMemberKey) return toast("กรุณาเลือกสมาชิกก่อน");
    if (!Number.isFinite(delta) || delta === 0) return toast("กรุณากรอกจำนวนเครดิตที่ต้องการเพิ่มหรือลด");
    const button = $("#adminApplyCredit");
    if (button) { button.disabled = true; button.textContent = "กำลังบันทึก…"; }
    try {
      await memberApi("admin/members/credit", {
        method: "POST", body: JSON.stringify({ userId: selectedMemberKey, delta })
      });
      if ($("#adminCreditAdjust")) $("#adminCreditAdjust").value = "";
      await loadAdminMembers(false);
      toast("บันทึกเครดิตลงฐานข้อมูลเรียบร้อย");
      if (memberUser?.id === selectedMemberKey) await refreshServerWallet().catch(() => {});
    } catch (error) {
      toast(error.message || "ปรับเครดิตไม่สำเร็จ");
    } finally {
      if (button) { button.disabled = false; button.textContent = "ปรับเครดิตสมาชิกที่เลือก"; }
    }
  });
})();

(function () {
  const input = $("#accountAvatarInput");
  const pick = $("#accountAvatarPick");
  const save = $("#accountAvatarSave");
  const preview = $("#accountAvatarPreview");
  const placeholder = $("#accountAvatarPlaceholder");
  const message = $("#accountAvatarMessage");
  let selectedFile = null;

  pick?.addEventListener("click", () => input?.click());
  input?.addEventListener("change", () => {
    selectedFile = input.files?.[0] || null;
    if (!selectedFile) return;
    if (!selectedFile.type.startsWith("image/")) {
      selectedFile = null;
      if (message) message.textContent = "กรุณาเลือกไฟล์รูปภาพเท่านั้น";
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    if (preview) { preview.src = url; preview.classList.remove("hidden"); }
    placeholder?.classList.add("hidden");
    if (save) save.disabled = false;
    if (message) message.textContent = `${selectedFile.name} · พร้อมบันทึก`;
  });

  save?.addEventListener("click", async () => {
    if (!selectedFile || !memberUser) return toast("กรุณาเข้าสู่ระบบและเลือกรูปภาพก่อน");
    save.disabled = true;
    save.textContent = "กำลังบันทึก…";
    try {
      const bitmap = await createImageBitmap(selectedFile);
      const scale = Math.min(1, 360 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close?.();
      const avatar = canvas.toDataURL("image/jpeg", 0.78);
      await memberApi("profile/avatar", { method: "PUT", body: JSON.stringify({ avatar }) });
      memberUser.avatarData = avatar;
      updateMemberPanel();
      renderProfile();
      selectedFile = null;
      if (input) input.value = "";
      if (message) message.textContent = "บันทึกรูปโปรไฟล์แล้ว";
      toast("บันทึกรูปโปรไฟล์เรียบร้อย");
    } catch (error) {
      if (message) message.textContent = error.message || "บันทึกรูปไม่สำเร็จ";
      toast(error.message || "บันทึกรูปไม่สำเร็จ");
    } finally {
      save.disabled = true;
      save.textContent = "บันทึกรูป";
    }
  });
})();

$("#luckyBoxCoverFile")?.addEventListener("change", e => {
  const file=e.target.files?.[0]; if(!file) return;
  readFileAsDataURL(file, async dataUrl => {
    try { const url=await uploadImageDataUrl(dataUrl); $("#lbImageUrl").value=url; toast("อัปโหลดรูปกล่องแล้ว กดบันทึก Lucky Box เพื่อบันทึก URL"); }
    catch(error){toast(error.message||"อัปโหลดรูปไม่สำเร็จ");}
  });
});

document.addEventListener("change", async e => {
  const modeSelect = e.target.closest('[data-prize-field="mode"]');
  if (modeSelect) {
    const card = modeSelect.closest(".lb-prize-card");
    const rateInput = card?.querySelector('[data-prize-field="ratePercent"]');
    const roundInput = card?.querySelector('[data-prize-field="guaranteedRound"]');
    if (rateInput) { rateInput.disabled = modeSelect.value === "guaranteed"; if (modeSelect.value === "guaranteed") rateInput.value = "0"; }
    if (roundInput) { roundInput.disabled = modeSelect.value !== "guaranteed"; if (modeSelect.value === "rate") roundInput.value = ""; }
    return;
  }
  const input = e.target.closest("[data-prize-image-upload]");
  if (!input) return;
  const file = input.files?.[0];
  if (!file) return;
  const card = input.closest(".lb-prize-card");
  const urlField = card?.querySelector('[data-prize-field="imageUrl"]');
  try {
    const dataUrl = await new Promise((resolve,reject) => { const reader=new FileReader(); reader.onload=()=>resolve(reader.result); reader.onerror=()=>reject(new Error("อ่านไฟล์รูปไม่สำเร็จ")); reader.readAsDataURL(file); });
    const url = await uploadImageDataUrl(dataUrl);
    if (urlField) urlField.value = url;
    toast("อัปโหลดรูปรางวัลแล้ว กดบันทึก Lucky Box เพื่อบันทึก URL");
  } catch (error) { toast(error.message || "อัปโหลดรูปรางวัลไม่สำเร็จ"); }
  finally { input.value = ""; }
});

$("#luckyBoxSelect")?.addEventListener("change", e => { selectedLuckyBoxId=e.target.value; loadAdminLuckyBox().catch(err=>toast(err.message)); });
