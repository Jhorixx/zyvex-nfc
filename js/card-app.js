import { buildCardUrl, generateDefaultUsername, getCardIdFromUrl, getSupabaseClient } from "./config.js";
import { getSpotifyEmbedUrl, openBackgroundCropper, uploadCardAsset } from "./media.js";

const cardId = getCardIdFromUrl();
const supabase = cardId ? getSupabaseClient(cardId) : null;

let currentCard = null;
let pendingCroppedBgBlob = null;

const statusBox = document.getElementById("statusBox");
const claimBox = document.getElementById("claimBox");
const cardPreview = document.getElementById("cardPreview");
const editorForm = document.getElementById("editorForm");
const unlockEditBtn = document.getElementById("unlockEditBtn");
const pinModal = document.getElementById("pinModal");

const SOCIAL_CHOICES = [
  { key: "facebook", label: "Facebook", icon: "fa-brands fa-facebook" },
  { key: "instagram", label: "Instagram", icon: "fa-brands fa-instagram" },
  { key: "tiktok", label: "TikTok", icon: "fa-brands fa-tiktok" },
  { key: "linkedin", label: "LinkedIn", icon: "fa-brands fa-linkedin" },
  { key: "youtube", label: "YouTube", icon: "fa-brands fa-youtube" },
  { key: "globe", label: "Website", icon: "fa-solid fa-globe" }
];

async function init() {
  if (!cardId) {
    statusBox.textContent = "Missing card ID (?id=zv-xxxxxx).";
    return;
  }

  const { data, error } = await supabase
    .from("cards")
    .select("*")
    .eq("id", cardId)
    .single();

  if (error || !data || !data.is_active) {
    statusBox.textContent = "This ZYVEX card is inactive or not registered.";
    return;
  }

  currentCard = {
    ...data,
    username: data.username || generateDefaultUsername(data.id),
    photos: Array.isArray(data.photos) ? data.photos : [],
    social_icons: Array.isArray(data.social_icons) ? data.social_icons : [],
    custom_links: Array.isArray(data.custom_links) ? data.custom_links : [],
    games: Array.isArray(data.games) ? data.games : [],
    section_order: Array.isArray(data.section_order) && data.section_order.length
      ? data.section_order
      : ["basic", "links", "vibes", "share"]
  };

  applyStyle(currentCard);
  statusBox.classList.add("hidden");

  if (!currentCard.is_claimed) {
    claimBox.classList.remove("hidden");
  } else {
    unlockEditBtn.classList.remove("hidden");
    renderPreview(currentCard);
    cardPreview.classList.remove("hidden");
  }
}

function applyStyle(card) {
  document.body.className = `theme-${card.theme_preset || "dark-minimal"} layout-${card.layout_preset || "centered"} px-4 py-6`;
  document.documentElement.style.setProperty("--accent", card.accent_color || "#6366f1");

  const bgImg = document.getElementById("bgImgPreview");
  if (card.bg_type === "image" && card.bg_value) {
    bgImg.src = card.bg_value;
    bgImg.classList.remove("hidden");
  } else {
    bgImg.classList.add("hidden");
    document.body.style.backgroundColor = card.bg_value || "";
  }
}

function renderPreview(card) {
  document.getElementById("displayNamePreview").textContent = card.display_name || card.username;
  document.getElementById("usernamePreview").textContent = `@${card.username.replace(/^@/, "")}`;
  document.getElementById("bioPreview").textContent = card.bio || "";

  const metaBits = [card.role_occupation, card.location_text].filter(Boolean).join(" • ");
  document.getElementById("roleLocationPreview").textContent = metaBits;

  const avatarEl = document.getElementById("avatarPreview");
  if (card.avatar_url) {
    avatarEl.src = card.avatar_url;
  } else {
    avatarEl.removeAttribute("src");
  }

  const moneyBtn = document.getElementById("openMoneyBtn");
  if (card.money_qr_url) {
    document.getElementById("moneyBtnLabel").textContent = card.money_label || "Send via GCash / Bank";
    moneyBtn.classList.remove("hidden");
    moneyBtn.onclick = () => {
      document.getElementById("moneyModalTitle").textContent = card.money_label || "Payment QR";
      document.getElementById("moneyModalImg").src = card.money_qr_url;
      document.getElementById("moneyModal").classList.remove("hidden");
    };
  } else {
    moneyBtn.classList.add("hidden");
  }

  const photosGrid = document.getElementById("photosGrid");
  photosGrid.innerHTML = "";
  card.photos.slice(0, 4).forEach((url) => {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "Gallery photo";
    img.className = "w-full h-28 object-cover rounded-xl";
    photosGrid.appendChild(img);
  });

  const socialRow = document.getElementById("socialIconsRow");
  socialRow.innerHTML = "";
  card.social_icons.slice(0, 5).forEach((item) => {
    if (!item.url) return;
    const choice = SOCIAL_CHOICES.find((c) => c.key === item.icon) || SOCIAL_CHOICES[5];
    const a = document.createElement("a");
    a.href = item.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = "w-10 h-10 rounded-full zyvex-card flex items-center justify-center text-base";
    a.innerHTML = `<i class="${choice.icon}"></i>`;
    socialRow.appendChild(a);
  });

  const customList = document.getElementById("customLinksList");
  customList.innerHTML = "";
  card.custom_links.forEach((lnk) => {
    if (!lnk.url) return;
    const a = document.createElement("a");
    a.href = lnk.url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = "block w-full py-2.5 px-4 rounded-xl text-sm font-semibold zyvex-card";
    a.textContent = lnk.title || lnk.url;
    customList.appendChild(a);
  });

  const gamesList = document.getElementById("gamesList");
  gamesList.innerHTML = "";
  card.games.slice(0, 6).forEach((g) => {
    if (!g.game && !g.ign) return;
    const div = document.createElement("div");
    div.className = "p-2.5 rounded-xl zyvex-card text-xs";
    div.innerHTML = `<div class="font-bold">${escapeHtml(g.game || "Game")}</div><div class="font-mono opacity-75">${escapeHtml(g.ign || "")}</div>`;
    gamesList.appendChild(div);
  });

  const spotifyBox = document.getElementById("spotifyBox");
  const embedUrl = getSpotifyEmbedUrl(card.spotify_url);
  spotifyBox.innerHTML = embedUrl
    ? `<iframe src="${embedUrl}" width="100%" height="80" frameBorder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" class="rounded-xl"></iframe>`
    : "";

  const callBtn = document.getElementById("callAction");
  const smsBtn = document.getElementById("smsAction");
  const saveBtn = document.getElementById("saveContactBtn");

  if (card.enable_call && card.phone) {
    callBtn.href = `tel:${card.phone}`;
    callBtn.classList.remove("hidden");
  } else {
    callBtn.classList.add("hidden");
  }

  if (card.enable_sms && card.phone) {
    smsBtn.href = `sms:${card.phone}`;
    smsBtn.classList.remove("hidden");
  } else {
    smsBtn.classList.add("hidden");
  }

  if (card.enable_save_contact) {
    saveBtn.classList.remove("hidden");
    saveBtn.onclick = () => downloadVCard(card);
  } else {
    saveBtn.classList.add("hidden");
  }

  const stack = cardPreview.querySelector(".sections-stack");
  card.section_order.forEach((secKey) => {
    const el = stack.querySelector(`[data-sec="${secKey}"]`);
    if (el) stack.appendChild(el);
  });
}

function downloadVCard(card) {
  const vcf = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${card.display_name || card.username}`,
    `TITLE:${card.role_occupation || ""}`,
    `TEL;TYPE=CELL:${card.phone || ""}`,
    `EMAIL:${card.email || ""}`,
    `ADR:;;${card.location_text || ""};;;;`,
    `URL:${buildCardUrl(card.id)}`,
    "END:VCARD"
  ].join("\r\n");

  const blob = new Blob([vcf], { type: "text/vcard;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${card.username || card.id}.vcf`;
  a.click();
}

document.getElementById("claimSubmitBtn").addEventListener("click", async () => {
  const p1 = document.getElementById("claimPin").value.trim();
  const p2 = document.getElementById("claimPinConfirm").value.trim();
  const msg = document.getElementById("claimMsg");

  if (!/^\d{4}$/.test(p1) || p1 !== p2) {
    msg.textContent = "Enter matching 4-digit numbers.";
    return;
  }

  const { data, error } = await supabase
    .from("cards")
    .update({ pin: p1, is_claimed: true })
    .eq("id", cardId)
    .eq("is_claimed", false)
    .select()
    .single();

  if (error || !data) {
    msg.textContent = "Unable to claim card. Please try again.";
    return;
  }

  currentCard = { ...currentCard, ...data, is_claimed: true, pin: p1 };
  claimBox.classList.add("hidden");
  unlockEditBtn.classList.remove("hidden");
  openEditor();
});

unlockEditBtn.addEventListener("click", () => {
  document.getElementById("unlockPinInput").value = "";
  document.getElementById("pinError").textContent = "";
  pinModal.classList.remove("hidden");
});

document.getElementById("pinCancelBtn").addEventListener("click", () => {
  pinModal.classList.add("hidden");
});

document.getElementById("pinVerifyBtn").addEventListener("click", () => {
  const entered = document.getElementById("unlockPinInput").value.trim();
  if (entered !== String(currentCard.pin)) {
    document.getElementById("pinError").textContent = "Incorrect 4-digit PIN.";
    return;
  }
  pinModal.classList.add("hidden");
  openEditor();
});

document.getElementById("closeMoneyModal").addEventListener("click", () => {
  document.getElementById("moneyModal").classList.add("hidden");
});

document.getElementById("exitEditorBtn").addEventListener("click", () => {
  editorForm.classList.add("hidden");
  renderPreview(currentCard);
  cardPreview.classList.remove("hidden");
});

document.querySelectorAll(".tab-trigger").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    document.querySelectorAll(".tab-trigger").forEach((b) => b.classList.remove("zyvex-btn-accent"));
    btn.classList.add("zyvex-btn-accent");
    document.querySelectorAll(".tab-panel").forEach((p) => {
      p.classList.toggle("hidden", p.dataset.panel !== target);
    });
  });
});

function openEditor() {
  cardPreview.classList.add("hidden");
  editorForm.classList.remove("hidden");
  pendingCroppedBgBlob = null;

  document.getElementById("fUsername").value = currentCard.username || "";
  document.getElementById("fDisplayName").value = currentCard.display_name || "";
  document.getElementById("fBio").value = currentCard.bio || "";
  document.getElementById("fRole").value = currentCard.role_occupation || "";
  document.getElementById("fLocation").value = currentCard.location_text || "";
  document.getElementById("fMoneyLabel").value = currentCard.money_label || "Send via GCash / Bank";

  document.getElementById("fSpotify").value = currentCard.spotify_url || "";
  document.getElementById("fPhone").value = currentCard.phone || "";
  document.getElementById("fEmail").value = currentCard.email || "";
  document.getElementById("fEnableCall").checked = Boolean(currentCard.enable_call);
  document.getElementById("fEnableSms").checked = Boolean(currentCard.enable_sms);
  document.getElementById("fEnableSave").checked = Boolean(currentCard.enable_save_contact);

  document.getElementById("fTheme").value = currentCard.theme_preset || "dark-minimal";
  document.getElementById("fLayout").value = currentCard.layout_preset || "centered";
  document.getElementById("fAccent").value = currentCard.accent_color || "#6366f1";
  document.getElementById("fBgType").value = currentCard.bg_type || "color";
  document.getElementById("fBgColor").value = currentCard.bg_type === "color" && currentCard.bg_value ? currentCard.bg_value : "#0d0f12";

  buildSocialInputs();
  buildCustomLinkInputs();
  buildGameInputs();
  buildOrderControls();
}

function buildSocialInputs() {
  const wrap = document.getElementById("socialInputs");
  wrap.innerHTML = "";
  for (let i = 0; i < 5; i++) {
    const existing = currentCard.social_icons[i] || { icon: SOCIAL_CHOICES[i]?.key || "globe", url: "" };
    const row = document.createElement("div");
    row.className = "flex gap-2";
    const optionsHtml = SOCIAL_CHOICES.map(
      (c) => `<option value="${c.key}" ${existing.icon === c.key ? "selected" : ""}>${c.label}</option>`
    ).join("");
    row.innerHTML = `
      <select class="zyvex-input w-28 social-icon-select">${optionsHtml}</select>
      <input type="url" value="${escapeAttr(existing.url || "")}" placeholder="https://..." class="zyvex-input social-url-input" />
    `;
    wrap.appendChild(row);
  }
}

function buildCustomLinkInputs() {
  const wrap = document.getElementById("customLinksInputs");
  wrap.innerHTML = "";
  currentCard.custom_links.forEach((item) => addCustomLinkRow(item.title, item.url));
}

function addCustomLinkRow(title = "", url = "") {
  const wrap = document.getElementById("customLinksInputs");
  const row = document.createElement("div");
  row.className = "flex gap-2";
  row.innerHTML = `
    <input type="text" value="${escapeAttr(title)}" placeholder="Title" class="zyvex-input w-1/3 custom-title" />
    <input type="url" value="${escapeAttr(url)}" placeholder="https://..." class="zyvex-input custom-url" />
  `;
  wrap.appendChild(row);
}

document.getElementById("addCustomLinkBtn").addEventListener("click", () => addCustomLinkRow());

function buildGameInputs() {
  const wrap = document.getElementById("gamesInputs");
  wrap.innerHTML = "";
  currentCard.games.slice(0, 6).forEach((g) => addGameRow(g.game, g.ign));
}

function addGameRow(game = "", ign = "") {
  const wrap = document.getElementById("gamesInputs");
  if (wrap.children.length >= 6) return;
  const row = document.createElement("div");
  row.className = "flex gap-2";
  row.innerHTML = `
    <input type="text" value="${escapeAttr(game)}" placeholder="Game" class="zyvex-input w-1/2 game-name" />
    <input type="text" value="${escapeAttr(ign)}" placeholder="ID / IGN" class="zyvex-input w-1/2 game-ign" />
  `;
  wrap.appendChild(row);
}

document.getElementById("addGameBtn").addEventListener("click", () => addGameRow());

function buildOrderControls() {
  const wrap = document.getElementById("orderControls");
  wrap.innerHTML = "";
  currentCard.section_order.forEach((sec, idx) => {
    const div = document.createElement("div");
    div.className = "flex items-center justify-between px-3 py-1.5 rounded-lg bg-white/5 text-xs";
    div.innerHTML = `
      <span class="uppercase font-semibold">${sec}</span>
      <div class="flex gap-1">
        <button type="button" data-move="-1" data-idx="${idx}" class="px-2 py-0.5 rounded bg-white/10">↑</button>
        <button type="button" data-move="1" data-idx="${idx}" class="px-2 py-0.5 rounded bg-white/10">↓</button>
      </div>
    `;
    div.querySelectorAll("button").forEach((btn) => {
      btn.onclick = () => {
        const i = Number(btn.dataset.idx);
        const target = i + Number(btn.dataset.move);
        if (target < 0 || target >= currentCard.section_order.length) return;
        const arr = [...currentCard.section_order];
        [arr[i], arr[target]] = [arr[target], arr[i]];
        currentCard.section_order = arr;
        buildOrderControls();
      };
    });
    wrap.appendChild(div);
  });
}

document.getElementById("fBgFile").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const cropped = await openBackgroundCropper(file);
  if (cropped) {
    pendingCroppedBgBlob = cropped;
    document.getElementById("fBgType").value = "image";
  }
});

editorForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById("saveStatus");
  statusEl.textContent = "Saving...";

  try {
    let avatarUrl = currentCard.avatar_url;
    const avatarFile = document.getElementById("fAvatarFile").files?.[0];
    if (avatarFile) {
      avatarUrl = await uploadCardAsset(cardId, "avatar", avatarFile, 400, 0.75);
    }

    let moneyQrUrl = currentCard.money_qr_url;
    const moneyQrFile = document.getElementById("fMoneyQrFile").files?.[0];
    if (moneyQrFile) {
      moneyQrUrl = await uploadCardAsset(cardId, "qr", moneyQrFile, 500, 0.78);
    }

    let photos = currentCard.photos;
    const photoFiles = Array.from(document.getElementById("fPhotosFiles").files || []).slice(0, 4);
    if (photoFiles.length) {
      photos = await Promise.all(
        photoFiles.map((f) => uploadCardAsset(cardId, "gallery", f, 720, 0.72))
      );
    }

    const bgType = document.getElementById("fBgType").value;
    let bgValue = bgType === "image" ? currentCard.bg_value : document.getElementById("fBgColor").value;
    if (pendingCroppedBgBlob) {
      bgValue = await uploadCardAsset(cardId, "bg", pendingCroppedBgBlob, 800, 0.72);
    }

    const socialIcons = Array.from(document.querySelectorAll("#socialInputs > div")).map((row) => ({
      icon: row.querySelector(".social-icon-select").value,
      url: row.querySelector(".social-url-input").value.trim()
    })).filter((x) => x.url);

    const customLinks = Array.from(document.querySelectorAll("#customLinksInputs > div")).map((row) => ({
      title: row.querySelector(".custom-title").value.trim(),
      url: row.querySelector(".custom-url").value.trim()
    })).filter((x) => x.url);

    const games = Array.from(document.querySelectorAll("#gamesInputs > div")).map((row) => ({
      game: row.querySelector(".game-name").value.trim(),
      ign: row.querySelector(".game-ign").value.trim()
    })).filter((x) => x.game || x.ign).slice(0, 6);

    const rawHandle = document.getElementById("fUsername").value.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");

    const updates = {
      username: rawHandle || currentCard.username,
      display_name: document.getElementById("fDisplayName").value.trim(),
      bio: document.getElementById("fBio").value.trim(),
      role_occupation: document.getElementById("fRole").value.trim(),
      location_text: document.getElementById("fLocation").value.trim(),
      avatar_url: avatarUrl,
      money_label: document.getElementById("fMoneyLabel").value.trim() || "Send via GCash / Bank",
      money_qr_url: moneyQrUrl,
      photos,
      social_icons: socialIcons,
      custom_links: customLinks,
      games,
      spotify_url: document.getElementById("fSpotify").value.trim(),
      phone: document.getElementById("fPhone").value.trim(),
      email: document.getElementById("fEmail").value.trim(),
      enable_call: document.getElementById("fEnableCall").checked,
      enable_sms: document.getElementById("fEnableSms").checked,
      enable_save_contact: document.getElementById("fEnableSave").checked,
      theme_preset: document.getElementById("fTheme").value,
      layout_preset: document.getElementById("fLayout").value,
      accent_color: document.getElementById("fAccent").value,
      bg_type: bgType,
      bg_value: bgValue,
      section_order: currentCard.section_order
    };

    const { error } = await supabase
      .from("cards")
      .update(updates)
      .eq("id", cardId)
      .eq("pin", currentCard.pin);

    if (error) throw error;

    currentCard = { ...currentCard, ...updates };
    pendingCroppedBgBlob = null;
    applyStyle(currentCard);
    renderPreview(currentCard);
    editorForm.classList.add("hidden");
    cardPreview.classList.remove("hidden");
    statusEl.textContent = "";
  } catch (err) {
    statusEl.textContent = err.message || "Failed to save.";
  }
});

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

function escapeAttr(str) {
  return escapeHtml(str);
}

init();