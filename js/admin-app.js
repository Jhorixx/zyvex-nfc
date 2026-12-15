import {
  STORAGE_BUCKET,
  buildCardUrl,
  generateCardId,
  generateDefaultUsername,
  getActiveShardId,
  getDbShards,
  getSupabaseClient,
  isConfigured,
  mapCardToShard,
  saveDbShard,
  setActiveShardId
} from "./config.js";

const loginFormWrap = document.getElementById("adminLoginFormWrap");
const loginForm = document.getElementById("adminLoginForm");
const dashboard = document.getElementById("adminDashboard");
const logoutBtn = document.getElementById("logoutBtn");
const activeShardLabel = document.getElementById("activeShardLabel");
const configWarning = document.getElementById("configWarning");
const authMsg = document.getElementById("adminAuthMsg");
const mintStatusMsg = document.getElementById("mintStatusMsg");
const clearOutputBtn = document.getElementById("clearOutputBtn");

let cachedCards = [];
let activeOutputCardId = null;

function init() {
  if (!isConfigured()) {
    configWarning.classList.remove("hidden");
    return;
  }

  let client;
  try {
    client = getSupabaseClient(getActiveShardId());
  } catch (err) {
    authMsg.textContent = err.message;
    return;
  }

  client.auth.onAuthStateChange((_event, session) => {
    if (session) {
      loginFormWrap.classList.add("hidden");
      dashboard.classList.remove("hidden");
      logoutBtn.classList.remove("hidden");
      renderShards();
      loadCards();
    } else {
      loginFormWrap.classList.remove("hidden");
      dashboard.classList.add("hidden");
      logoutBtn.classList.add("hidden");
    }
  });
}

function clearPayloadOutput() {
  activeOutputCardId = null;
  document.getElementById("qrBox").innerHTML = "";
  document.getElementById("outCardId").textContent = "";
  document.getElementById("outCardUrl").textContent = "";
  document.getElementById("generatedResult").classList.add("hidden");
  clearOutputBtn.classList.add("hidden");
  document.getElementById("generatedEmptyState").classList.remove("hidden");
}

clearOutputBtn.addEventListener("click", clearPayloadOutput);

async function deleteCardCompletely(cardId) {
  const confirmed = window.confirm(
    `Permanently delete card "${cardId}"?\n\nThis removes the card from Supabase and deletes its uploaded photos. Any physical NFC tag or printed QR using this ID will stop working unless re-linked.`
  );
  if (!confirmed) return;

  const db = getSupabaseClient(getActiveShardId());

  // Clean up any uploaded files inside zyvex-assets/<cardId>/
  try {
    const folders = ["avatar", "qr", "gallery", "bg"];
    for (const folder of folders) {
      const { data: files } = await db.storage.from(STORAGE_BUCKET).list(`${cardId}/${folder}`);
      if (files && files.length) {
        const paths = files.map((f) => `${cardId}/${folder}/${f.name}`);
        await db.storage.from(STORAGE_BUCKET).remove(paths);
      }
    }
  } catch {
    // Continue deleting database row even if storage folder is empty
  }

  const { error } = await db.from("cards").delete().eq("id", cardId);
  if (error) {
    mintStatusMsg.textContent = `DELETE_ERROR: ${error.message}`;
    return;
  }

  if (activeOutputCardId === cardId) {
    clearPayloadOutput();
  }
  loadCards();
}

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  authMsg.textContent = "";

  const email = document.getElementById("adminEmail").value.trim();
  const password = document.getElementById("adminPassword").value;

  try {
    const client = getSupabaseClient(getActiveShardId());
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      authMsg.textContent = `AUTH_ERROR: ${error.message}`;
    }
  } catch (err) {
    authMsg.textContent = `SYSTEM_ERROR: ${err.message}`;
  }
});

logoutBtn.addEventListener("click", async () => {
  const client = getSupabaseClient(getActiveShardId());
  await client.auth.signOut();
});

document.getElementById("createCardBtn").addEventListener("click", async () => {
  mintStatusMsg.textContent = "";
  const rawInput = document.getElementById("customOrCrashId").value.trim().toLowerCase();
  const cardId = rawInput || generateCardId();
  const activeShard = getActiveShardId();
  const db = getSupabaseClient(activeShard);

  const row = {
    id: cardId,
    username: generateDefaultUsername(cardId),
    display_name: cardId.toUpperCase(),
    is_claimed: false,
    is_active: true,
    pin: null
  };

  const { error } = await db.from("cards").upsert(row, { onConflict: "id" });
  if (error) {
    mintStatusMsg.textContent = `DB_ERROR: ${error.message}`;
    return;
  }

  mapCardToShard(cardId, activeShard);
  showPayloadOutput(cardId);
  document.getElementById("customOrCrashId").value = "";
  loadCards();
});

function showPayloadOutput(cardId) {
  activeOutputCardId = cardId;
  const url = buildCardUrl(cardId);

  document.getElementById("generatedEmptyState").classList.add("hidden");
  document.getElementById("generatedResult").classList.remove("hidden");
  clearOutputBtn.classList.remove("hidden");
  document.getElementById("outCardId").textContent = cardId;
  document.getElementById("outCardUrl").textContent = url;

  const qrBox = document.getElementById("qrBox");
  qrBox.innerHTML = "";
  if (typeof window.QRCode === "function") {
    new window.QRCode(qrBox, { text: url, width: 150, height: 150 });
  }

  document.getElementById("copyLinkBtn").onclick = async () => {
    await navigator.clipboard.writeText(url);
    const btn = document.getElementById("copyLinkBtn");
    btn.innerHTML = `<i class="fa-solid fa-check mr-1.5"></i>Copied`;
    setTimeout(() => {
      btn.innerHTML = `<i class="fa-regular fa-copy mr-1.5"></i>Copy Link`;
    }, 1500);
  };

  document.getElementById("downloadQrBtn").onclick = () => {
    const canvas = qrBox.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.download = `${cardId}-zyvex-qr.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
  };

  document.getElementById("deleteCurrentCardBtn").onclick = () => deleteCardCompletely(cardId);
}

document.getElementById("addShardBtn").addEventListener("click", () => {
  const id = document.getElementById("shardIdInput").value.trim();
  const url = document.getElementById("shardUrlInput").value.trim();
  const anonKey = document.getElementById("shardKeyInput").value.trim();
  if (!id || !url || !anonKey) return;

  saveDbShard({ id, url, anonKey });
  setActiveShardId(id);
  document.getElementById("shardIdInput").value = "";
  document.getElementById("shardUrlInput").value = "";
  document.getElementById("shardKeyInput").value = "";
  renderShards();
  loadCards();
});

function renderShards() {
  const activeId = getActiveShardId();
  activeShardLabel.textContent = activeId;
  const list = document.getElementById("shardList");
  list.innerHTML = "";

  getDbShards().forEach((s) => {
    const isActive = s.id === activeId;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `card-row-tech text-left font-mono-tech text-xs flex items-center justify-between ${isActive ? "border-cyan-400/50" : ""}`;
    btn.innerHTML = `
      <span class="truncate pr-2">${s.id} <span class="text-slate-500">(${s.url})</span></span>
      <span class="status-pill ${isActive ? "pill-cyan" : "pill-warn"}">${isActive ? "ACTIVE" : "SWITCH"}</span>
    `;
    btn.onclick = () => {
      setActiveShardId(s.id);
      renderShards();
      loadCards();
    };
    list.appendChild(btn);
  });
}

async function loadCards() {
  const db = getSupabaseClient(getActiveShardId());
  const container = document.getElementById("cardsTable");
  container.innerHTML = `<p class="font-mono-tech text-xs text-slate-500">SYNCING_REGISTRY...</p>`;

  const { data, error } = await db
    .from("cards")
    .select("id, username, display_name, is_claimed, is_active")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    container.innerHTML = `<p class="font-mono-tech text-xs text-rose-400">QUERY_ERROR: ${error.message}</p>`;
    return;
  }

  cachedCards = data || [];
  renderCardsList(cachedCards);
}

function renderCardsList(items) {
  const container = document.getElementById("cardsTable");
  const db = getSupabaseClient(getActiveShardId());
  container.innerHTML = "";

  if (!items.length) {
    container.innerHTML = `<p class="font-mono-tech text-xs text-slate-500 py-4 text-center">NO_CARDS_FOUND</p>`;
    return;
  }

  items.forEach((c) => {
    const url = buildCardUrl(c.id);
    const row = document.createElement("div");
    row.className = "card-row-tech flex flex-wrap items-center justify-between gap-3";
    row.innerHTML = `
      <div class="space-y-1">
        <div class="flex flex-wrap items-center gap-2 font-mono-tech text-xs">
          <span class="font-bold text-cyan-300">${c.id}</span>
          <span class="text-slate-400">@${c.username || "-"}</span>
          <span class="status-pill ${c.is_claimed ? "pill-ok" : "pill-warn"}">${c.is_claimed ? "Claimed" : "Unclaimed"}</span>
          <span class="status-pill ${c.is_active ? "pill-cyan" : "pill-danger"}">${c.is_active ? "Active" : "Disabled"}</span>
        </div>
        <a href="${url}" target="_blank" rel="noopener noreferrer" class="block font-mono-tech text-[11px] text-slate-400 hover:text-cyan-300 break-all">${url}</a>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button data-action="qr" class="btn-tech-ghost px-2.5 py-1.5 rounded-lg text-xs text-cyan-300">View QR</button>
        <button data-action="copy" class="btn-tech-ghost px-2.5 py-1.5 rounded-lg text-xs">Copy URL</button>
        <button data-action="toggle" class="btn-tech-ghost px-2.5 py-1.5 rounded-lg text-xs">${c.is_active ? "Disable" : "Enable"}</button>
        <button data-action="reset" class="btn-tech-ghost px-2.5 py-1.5 rounded-lg text-xs text-amber-300">Reset PIN</button>
        <button data-action="delete" class="btn-tech-ghost px-2.5 py-1.5 rounded-lg text-xs text-rose-400">Delete</button>
      </div>
    `;

    row.querySelector('[data-action="qr"]').onclick = () => showPayloadOutput(c.id);
    row.querySelector('[data-action="copy"]').onclick = () => navigator.clipboard.writeText(url);
    row.querySelector('[data-action="toggle"]').onclick = async () => {
      await db.from("cards").update({ is_active: !c.is_active }).eq("id", c.id);
      loadCards();
    };
    row.querySelector('[data-action="reset"]').onclick = async () => {
      await db.from("cards").update({ pin: null, is_claimed: false }).eq("id", c.id);
      loadCards();
    };
    row.querySelector('[data-action="delete"]').onclick = () => deleteCardCompletely(c.id);

    container.appendChild(row);
  });
}

document.getElementById("cardSearchInput").addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  if (!q) return renderCardsList(cachedCards);
  renderCardsList(
    cachedCards.filter(
      (c) => c.id.toLowerCase().includes(q) || (c.username || "").toLowerCase().includes(q)
    )
  );
});

document.getElementById("refreshCardsBtn").addEventListener("click", loadCards);

init();