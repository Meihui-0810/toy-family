"use strict";

const storageKey = "renmi-together-local-v1";
const schemaVersion = 1;
const brandName = "幸福人咪家";
const newBabyTitle = "登记宝贝";
const photoDataPattern = /^data:image\/(?:jpeg|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/;
const categories = Object.freeze({
  none: { name: "未分类", emoji: "🐻" },
  plush: { name: "毛绒宝贝", emoji: "🧸" },
  figure: { name: "手办模型", emoji: "🤖" },
  doll: { name: "娃娃", emoji: "🎀" },
  other: { name: "其他", emoji: "🪁" },
});

const byId = (id) => document.getElementById(id);
const grid = byId("toy-grid");
const emptyState = byId("empty-state");
const search = byId("search-input");
const categoryFilter = byId("category-filter");
const clearSearch = byId("clear-search");
const form = byId("toy-form");
const nameField = byId("toy-name");
let originalFamily = "";
const categoryField = byId("toy-category");
const dateField = byId("toy-date");
const notesField = byId("toy-notes");
const photoField = byId("toy-photo");
const removePhoto = byId("remove-photo");
const photoPreview = byId("photo-preview");
const removeToy = byId("remove-toy");
const importField = byId("import-file");
const formError = byId("form-error");
const status = byId("status-message");
const recent = byId("home-recent");
const pages = {
  register: byId("page-home"),
  home: byId("page-babies"),
  baby: byId("page-baby"),
  family: byId("page-family"),
};
const navLinks = document.querySelectorAll("a[data-route]");

let toys = [];
let editingId = null;
let currentPhoto = "";
let photoRequest = 0;
let processingPhoto = false;
let statusTimer;

function element(tag, className, label) {
  const node = document.createElement(tag);
  node.className = className;
  if (label) node.textContent = label;
  return node;
}

function isCategory(value) {
  return typeof value === "string" && Object.hasOwn(categories, value);
}

function isDate(value) {
  if (value === "") return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isText(value, length) {
  return typeof value === "string" && value.length <= length;
}

function validPhoto(value) {
  return typeof value === "string" && (value === "" ||
    (value.length <= 1000000 && photoDataPattern.test(value)));
}

function decodeRecords(source) {
  const backup = JSON.parse(source);
  if (backup?.version !== schemaVersion || !Array.isArray(backup.toys)) {
    throw new Error("不支持的备份格式");
  }

  const seen = new Set();
  return backup.toys.map((record) => {
    const { id, name, family, category, date, notes, photo } = record ?? {};
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || seen.has(id) ||
        !isText(name, 48) || !name.trim() || !isText(family, 48) ||
        !isCategory(category) || typeof date !== "string" || !isDate(date) ||
        !isText(notes, 500) || !validPhoto(photo)) {
      throw new Error("备份含有不完整的档案");
    }
    seen.add(id);
    return { id, name: name.trim(), family: family.trim(), category, date, notes, photo };
  });
}

function showStatus(message, kind = "success") {
  clearTimeout(statusTimer);
  status.hidden = false;
  status.dataset.kind = kind;
  status.textContent = message;
  if (kind !== "error") {
    statusTimer = setTimeout(() => { status.hidden = true; }, 5000);
  }
}

function showFormError(message = "") {
  formError.textContent = message;
  formError.hidden = !message;
}

function readToys() {
  try {
    const value = localStorage.getItem(storageKey);
    return value === null ? [] : decodeRecords(value);
  } catch {
    throw new Error("无法读取浏览器里的档案，原有记录已保留。");
  }
}

function changeToys(change) {
  const before = readToys();
  const after = change(before);
  if (after !== before) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version: schemaVersion, toys: after }));
    } catch (error) {
      if (error.name === "QuotaExceededError") {
        throw new Error("浏览器存储空间已满。可以移除照片后再试。");
      }
      throw new Error("浏览器无法保存档案。请检查该网站的存储权限。");
    }
  }
  toys = after;
}

function makePhoto(photo) {
  const image = element("img", "toy-photo");
  image.alt = "";
  image.src = photo;
  return image;
}

function toyMedia(toy, className) {
  const cover = element("div", className);
  cover.dataset.category = toy.category;
  if (toy.photo) {
    const image = makePhoto(toy.photo);
    image.alt = toy.name + "的照片";
    if (className === "toy-media") image.loading = "lazy";
    cover.append(image);
  } else {
    const placeholder = element("span", "toy-placeholder", categories[toy.category].emoji);
    placeholder.setAttribute("aria-hidden", "true");
    cover.append(placeholder);
  }
  return cover;
}

function archiveHash(id) {
  // Earlier backups allow "new" as a record ID.
  return `#baby/${id === "new" ? "%6Eew" : id}`;
}

function toyCard(toy) {
  const card = element("article", "toy-card");
  const content = element("div", "toy-content");
  const meta = element("div", "toy-meta");
  const edit = element("a", "toy-edit", "编辑");
  edit.href = archiveHash(toy.id);
  edit.setAttribute("aria-label", `编辑${toy.name}的档案`);
  meta.append(element("span", "toy-category", toy.category === "none" ? "" : categories[toy.category].name), edit);
  content.append(element("h3", "toy-card-name", toy.name), meta);
  if (toy.notes) content.append(element("p", "toy-card-notes", toy.notes));
  if (toy.date) {
    const date = element("time", "toy-card-date", `到家日期 · ${toy.date.replaceAll("-", ".")}`);
    date.dateTime = toy.date;
    content.append(date);
  }
  const photoLink = element("a", "toy-link");
  photoLink.href = edit.href;
  photoLink.setAttribute("aria-label", "查看" + toy.name + "的档案");
  photoLink.append(toyMedia(toy, "toy-media"));
  card.append(photoLink, content);
  return card;
}

function recentEntry(toy) {
  const link = element("a", "recent-baby");
  link.href = archiveHash(toy.id);
  const copy = element("div", "recent-copy");
  copy.append(element("span", "recent-name", toy.name));
  link.append(toyMedia(toy, "recent-media"), copy);
  return link;
}

const heroImage = document.querySelector(".hero-picture img");
const defaultCover = { src: heroImage.src, alt: heroImage.alt };
let lastPhotos = new Map();
let featuredId = null;

function renderCover() {
  const photos = toys.filter(toy => toy.photo);
  const featured = photos.find(toy => lastPhotos.get(toy.id) !== toy.photo)
    ?? photos.find(toy => toy.id === featuredId) ?? photos[0];
  lastPhotos = new Map(photos.map(toy => [toy.id, toy.photo]));
  featuredId = featured?.id ?? null;
  const src = featured?.photo ?? defaultCover.src;
  if (heroImage.src !== src) heroImage.src = src;
  heroImage.alt = featured ? featured.name + "的照片" : defaultCover.alt;
  heroImage.classList.toggle("family-photo", Boolean(featured));
}

function renderHome() {
  renderCover();
  byId("home-baby-count").textContent = toys.length;
  byId("home-photo-count").textContent = toys.filter(toy => toy.photo).length;
  recent.replaceChildren(...toys.slice(0, 3).map(recentEntry));
  recent.hidden = toys.length === 0;
  byId("home-recent-empty").hidden = toys.length > 0;
}

function renderCollection() {
  const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const selectedCategory = categoryFilter.value;
  const filtered = toys.filter((toy) => {
    const category = categories[toy.category].name;
    const searchable = `${toy.name}\n${category}\n${toy.notes}`.toLocaleLowerCase();
    return (!isCategory(selectedCategory) || toy.category === selectedCategory) &&
      terms.every((term) => searchable.includes(term));
  });

  grid.replaceChildren(...filtered.map(toyCard));
  grid.hidden = filtered.length === 0;
  emptyState.hidden = filtered.length > 0;
  clearSearch.hidden = search.value.length === 0;
  byId("count-label").textContent = filtered.length === toys.length ?
    `共 ${toys.length} 位宝贝` : `显示 ${filtered.length} / ${toys.length} 位宝贝`;

  if (filtered.length === 0) {
    const hasToys = toys.length > 0;
    byId("empty-title").textContent = hasToys ? "没有找到符合条件的宝贝" : "还没有人咪家宝贝";
    byId("empty-description").textContent = hasToys ?
      "试试其他关键词，或切换类别。" : "写下名字就能登记。";
    byId("empty-add").hidden = hasToys;
    byId("empty-picture").hidden = hasToys;
  }
}

function render() {
  renderHome();
  renderCollection();
}

function setPhoto(photo) {
  currentPhoto = photo;
  document.querySelector(".photo-placeholder").hidden = Boolean(photo);
  photoPreview.replaceChildren();
  photoPreview.hidden = !photo;
  removePhoto.hidden = !photo;
  if (photo) photoPreview.append(makePhoto(photo));
}

function fillEditor(toy) {
  form.reset();
  byId("extras").open = Boolean(toy);
  showFormError();
  editingId = toy?.id ?? null;
  editVersion = toy?.version ?? "";
  byId("dialog-title").textContent = toy ? "编辑宝贝档案" : newBabyTitle;
  nameField.value = toy?.name ?? "";
  originalFamily = toy?.family ?? "";
  categoryField.value = toy?.category ?? "none";
  dateField.value = toy?.date ?? "";
  notesField.value = toy?.notes ?? "";
  removeToy.hidden = toy === null;
  setPhoto(toy?.photo ?? "");
}

function replaceHash(hash) {
  window.history.replaceState(window.history.state, "", hash);
}

function pageHeading(page) {
  return page?.querySelector("[data-page-heading], h1");
}

function renderRoute() {
  const hash = window.location.hash;
  let route = "home";
  let toy = null;
  if (hash === "#register" || hash === "#family") {
    route = hash.slice(1);
  } else if (hash === "#baby/new") {
    route = "baby";
  } else if (hash.startsWith("#baby/")) {
    toy = toys.find(({ id }) => archiveHash(id) === hash) ?? null;
    if (toy) {
      route = "baby";
    } else {
      route = "home";
      replaceHash("#home");
      showStatus("这份宝贝档案找不到了。", "error");
    }
  } else if (hash && hash !== "#home") {
    replaceHash("#home");
  }

  photoRequest += 1;
  processingPhoto = false;
  editingId = null;
  session = null;
  composing = false;
  if (route === "baby") fillEditor(toy);
  if (route === "baby" || route === "register") startSession(toy,route==="register");

  for (const [name, page] of Object.entries(pages)) {
    const active = route === name;
    page.hidden = !active;
    page.toggleAttribute("data-active", active);
  }
  const navRoute = route === "baby" ? (toy ? "home" : "register") : route;
  for (const link of navLinks) {
    if (link.dataset.route === navRoute) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  }
  const titles = { register: "登记", family: "我的家庭", baby: toy?.name ?? newBabyTitle };
  document.title = route === "home" ? brandName : `${titles[route]} · ${brandName}`;
  pageHeading(pages[route])?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function returnToCollection() {
  replaceHash("#home");
  renderRoute();
  window.dispatchEvent(new Event("archive-navigation-complete"));
}

async function compressPhoto(file) {
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml") {
    throw new Error("请选择 JPG、PNG 或其他常见的照片格式。");
  }
  if (file.size > 20 * 1024 * 1024) throw new Error("照片大小需在 20 MB 以内。");

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const photo = canvas.toDataURL("image/webp", 0.76);
    if (photo.startsWith("data:image/webp;")) return photo;
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = "#fff9f4";
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.75);
  } catch {
    throw new Error("这张照片无法打开。请试试 JPG 或 PNG。");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function makeId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function reloadToys() {
  try {
    toys = readToys();
  } catch (error) {
    showStatus(error.message, "error");
  }
  render();
}

document.querySelector('a.skip-link[href="#main-content"]')?.addEventListener("click", (event) => {
  const heading = pageHeading(Object.values(pages).find((page) => !page.hidden));
  if (!heading) return;
  event.preventDefault();
  heading.focus();
});
search.addEventListener("input", renderCollection);
categoryFilter.addEventListener("change", renderCollection);
clearSearch.addEventListener("click", () => {
  search.value = "";
  renderCollection();
  search.focus();
});

photoField.addEventListener("change", () => {
  photoTask = selectPhoto();
});
async function selectPhoto() {
  const file = photoField.files[0];
  if (!file) return;
  const request = ++photoRequest;
  processingPhoto = true;
  reportSave("正在处理照片…");
  photoField.value = "";
  showFormError();
  try {
    const photo = await compressPhoto(file);
    if (request === photoRequest) {
      if (!validPhoto(photo)) throw new Error("照片太大。请换一张尺寸更小的照片。");
      setPhoto(photo);
      scheduleSave(0);
    }
  } catch (error) {
    if (request === photoRequest) reportSave(error.message,true);
  } finally {
    if (request === photoRequest) processingPhoto = false;
  }
}
removePhoto.addEventListener("click", () => {
  photoRequest += 1;
  processingPhoto = false;
  photoField.value = "";
  setPhoto("");
  scheduleSave(0);
});

const quick = byId("quick");
const quickName = byId("quick-name");
let session = null;
let saveTimer;
let saving = null;
let composing = false;
let pendingRoute = null;
let photoTask = null;

function reportSave(text, error = false) {
  const label = byId(session.quick ? "quick-feedback" : "save-state");
  label.textContent = text;
  label.classList.toggle("save-error", error);
  if (!session.quick) showFormError(error ? text : "");
  byId("discard-draft").hidden = !error || session.quick;
}

function startSession(toy, isQuick) {
  const key = "renmi-draft:" + (member ? member.slice(0,16) : "local") + ":" +
    (isQuick ? "quick" : toy?.id || "new");
  session = {key, quick:isQuick, id:toy?.id || makeId(), exists:!!toy,
    version:toy?.version || "", dirty:false, hash:location.hash, conflict:false};
  if (isQuick) {
    quickName.value = "";
    quick.querySelector("button").textContent = "登记";
    quick.querySelector(".detailed-link").href = "#baby/new";
  }
  reportSave(isQuick ? "" : "修改后自动保存");
  let draft;
  try { draft = JSON.parse(localStorage.getItem(key)); } catch { return; }
  if (!draft?.record) return;
  const r = draft.record;
  const current = toys.find(t => t.id === r.id);
  if (current && sameRecord(current,r)) {
    clearDraft();
    if (!toy && !isQuick) {
      replaceHash(archiveHash(current.id));
      fillEditor(current);
      startSession(current,false);
    }
    return;
  }
  if (isQuick) quickName.value = r.name;
  else {
    nameField.value = r.name;
    notesField.value = r.notes;
    categoryField.value = r.category;
    dateField.value = r.date;
    byId("extras").open = true;
    setPhoto(r.photo);
  }
  Object.assign(session,{id:r.id,version:draft.version,exists:draft.exists,dirty:true});
  reportSave("已恢复本机草稿");
  scheduleSave(500);
}

function snapshot() {
  if (session.quick) return {id:session.id,name:quickName.value.trim(),family:"",category:"none",date:"",notes:"",photo:""};
  return {id:session.id,name:nameField.value.trim(),family:originalFamily,
    category:categoryField.value,date:dateField.value,notes:notesField.value.trim(),photo:currentPhoto};
}

function sameRecord(toy,r) {
  return Object.keys(r).every(k => r[k] === toy[k]);
}

function clearDraft() {
  try { localStorage.removeItem(session.key); } catch {}
}

function cacheDraft() {
  try {
    localStorage.setItem(session.key,JSON.stringify({record:snapshot(),version:session.version,exists:session.exists}));
    return true;
  } catch { return false; }
}

function scheduleSave(delay=650) {
  if (!session) return;
  clearTimeout(saveTimer);
  session.dirty = true;
  const cached = cacheDraft();
  if (session.conflict) return;
  if (!snapshot().name) {
    reportSave(cached ? "草稿已留在本机，填写名字后自动保存" : "本机空间不足，请填写名字并保存",!cached);
    return;
  }
  reportSave(processingPhoto ? "正在处理照片…" : "等待保存…");
  if (!composing) saveTimer = setTimeout(flushSave,delay);
}

async function writeRecord(record) {
  const s = session;
  if (!member) {
    changeToys(current => {
      const existing = current.find(t => t.id === record.id);
      if (s.exists && !existing) throw new Error("档案已删除，未覆盖原记录。");
      return existing ? current.map(t => t.id === record.id ? record : t) : [record,...current];
    });
  } else {
    try {
      await api(s.exists ? "edit" : "add",{...record,version:s.version});
    } catch (error) {
      if (!error.message.includes("对方已")) throw error;
    }
    // Read back the new revision before another edit. Never adopt a partner's change.
    await syncFamily();
    const stored = toys.find(t=>t.id===record.id);
    if (!stored || !sameRecord(stored,record)) {
      s.conflict = true;
      throw new Error("对方已修改或删除档案，未覆盖对方的内容。请保留需要的内容后重新打开。");
    }
    s.version = stored.version;
  }
  if (!s.exists) {
    search.value = "";
    categoryFilter.selectedIndex = 0;
  }
  s.exists = true;
  if (s.quick) {
    quick.querySelector("button").textContent = "下一位";
    quick.querySelector(".detailed-link").href = archiveHash(s.id);
  }
  if (!s.quick) {
    editingId = s.id;
    editVersion = s.version;
    removeToy.hidden = false;
    byId("dialog-title").textContent = "编辑宝贝档案";
  }
  render();
}

async function saveChanges() {
  try {
    while (session.dirty) {
      if (processingPhoto || composing || session.conflict) return false;
      const record = snapshot();
      if (!record.name) return false;
      if (!isText(record.name,48) || !isText(record.notes,500) ||
          !isCategory(record.category) || !isDate(record.date)) throw new Error("请检查名字、日期和备注。");
      reportSave(member ? "正在同步到家庭…" : "正在保存…");
      await writeRecord(record);
      if (!sameRecord(snapshot(),record)) {
        cacheDraft();
        continue;
      }
      session.dirty = false;
      clearDraft();
      if (!session.quick && session.hash === "#baby/new") {
        session.hash = archiveHash(session.id);
        replaceHash(session.hash);
      }
      reportSave((member ? "已保存到共享家庭" : "已保存到本机") +
        (session.quick ? "，继续输入会修改这位宝贝的名字" : ""));
    }
    return true;
  } catch(error) {
    reportSave("未确认保存。" + error.message,true);
    return false;
  }
}

function flushSave() {
  clearTimeout(saveTimer);
  if (saving) return saving;
  if (!session || !session.dirty) return Promise.resolve(true);
  saving = (async()=>{
    if (photoTask) await photoTask;
    while (refreshing || busy) await new Promise(resolve=>setTimeout(resolve,50));
    return saveChanges();
  })().finally(()=>{saving=null;});
  return saving;
}

async function navigate() {
  const target = location.hash;
  if (!session || (!session.dirty && !saving && !processingPhoto)) {
    renderRoute();
    return;
  }
  pendingRoute = target;
  replaceHash(session.hash);
  if (photoTask) await photoTask;
  const ok = await flushSave();
  if (pendingRoute === null) return;
  const next = pendingRoute;
  pendingRoute = null;
  if (!ok && snapshot().name && !session.conflict && !session.quick) return;
  if (!ok && !cacheDraft()) {reportSave("无法保留草稿，请先完成保存。",true);return;}
  replaceHash(next === "#baby/new" && session.quick && session.exists ? archiveHash(session.id) : next || "#home");
  renderRoute();
  window.dispatchEvent(new Event("archive-navigation-complete"));
}

for (const el of [nameField,notesField,quickName]) {
  el.addEventListener("compositionstart",()=>{composing=true;});
  el.addEventListener("compositionend",()=>{composing=false;scheduleSave();});
  el.addEventListener("input",()=>scheduleSave(el===quickName?1000:650));
}
for (const el of [categoryField,dateField]) el.addEventListener("change",()=>scheduleSave(0));
document.addEventListener("visibilitychange",()=>{if(document.hidden) flushSave();});
window.addEventListener("pagehide",flushSave);
window.addEventListener("online",()=>{if(session?.dirty) flushSave();});

form.addEventListener("submit",async event=>{
  event.preventDefault();
  if (photoTask) await photoTask;
  if (!nameField.value.trim()) {showFormError("请填写宝贝名字。");return;}
  if (!session.exists && !session.dirty) scheduleSave();
  if (await flushSave()) returnToCollection();
});

quick.addEventListener("submit",async event=>{
  event.preventDefault();
  if (!quickName.value.trim()) return;
  const name = quickName.value.trim();
  if (!session.exists && !session.dirty) scheduleSave();
  if (await flushSave()) {
    startSession(null,true);
    reportSave("已登记「"+name+"」");
    quickName.focus();
  }
});

byId("discard-draft").onclick=()=>{
  if (saving || !confirm("放弃本机未保存的修改，重新读取档案？")) return;
  clearDraft();
  location.reload();
};


removeToy.addEventListener("click", async () => {
  if (processingPhoto || !(await flushSave())) return;
  const id = editingId;
  const version = editVersion;
  if (!id || !window.confirm("确定删除「" + nameField.value + "」的档案吗？" + (member ? "双方都将看不到这份档案。" : ""))) return;
  runAction(async () => {
    if (member) {
      await api("delete",{id,version});
      await refreshAfterWrite();
    } else {
      changeToys(current => current.filter(toy => toy.id !== id));
    }
    render();
    if (!pages.baby.hidden) returnToCollection();
    if (!failed) showStatus("宝贝档案已删除");
  },showFormError);
});

byId("export-data").addEventListener("click", () => {
  try {
    if (member && (!household || failed)) throw new Error("请等同步成功再导出。");
    const records = member ? toys.map(({version,photoId,...record}) => record) : readToys();
    const backup = JSON.stringify({ version: schemaVersion, toys: records }, null, 2);
    const url = URL.createObjectURL(new Blob([backup], { type: "application/json" }));
    const link = document.createElement("a");
    const now = new Date();
    const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    link.href = url;
    link.download = `${brandName}-备份-${date}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showStatus("备份已导出");
  } catch (error) {
    showStatus(error.message, "error");
  }
});

byId("import-data").addEventListener("click", () => importField.click());
importField.addEventListener("change", async () => {
  const file = importField.files[0];
  if (!file) return;
  importField.value = "";
  if (file.size > 128 * 1024 * 1024) {
    showStatus("备份文件超过 128 MB，无法导入。", "error");
    return;
  }

  let incoming;
  try {
    incoming = decodeRecords(await file.text());
  } catch {
    showStatus(`无法导入。请选择从${brandName}导出的 JSON 备份。`, "error");
    return;
  }

  runAction(() => addRecords(incoming));
});
