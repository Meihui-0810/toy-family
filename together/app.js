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
const familyField = byId("toy-family");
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
  if (toy.family) content.append(element("p", "toy-card-family", `家庭 · ${toy.family}`));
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
  copy.append(element("span", "recent-name", toy.name), element("span", "recent-family", toy.family));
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
  byId("home-family-count").textContent = new Set(toys.map(({ family }) => family).filter(Boolean)).size;
  recent.replaceChildren(...toys.slice(0, 3).map(recentEntry));
  recent.hidden = toys.length === 0;
  byId("home-recent-empty").hidden = toys.length > 0;
}

function renderCollection() {
  const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const selectedCategory = categoryFilter.value;
  const filtered = toys.filter((toy) => {
    const category = categories[toy.category].name;
    const searchable = `${toy.name}\n${toy.family}\n${category}\n${toy.notes}`.toLocaleLowerCase();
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
  familyField.value = toy?.family ?? "";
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
  if (route === "baby") fillEditor(toy);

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

const cancelEdit = byId("cancel-edit");
if (cancelEdit.tagName !== "A") {
  cancelEdit.addEventListener("click", returnToCollection);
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

photoField.addEventListener("change", async () => {
  const file = photoField.files[0];
  if (!file) return;
  const request = ++photoRequest;
  processingPhoto = true;
  photoField.value = "";
  showFormError();
  try {
    const photo = await compressPhoto(file);
    if (request === photoRequest) {
      if (!validPhoto(photo)) throw new Error("照片太大。请换一张尺寸更小的照片。");
      setPhoto(photo);
      showFormError();
    }
  } catch (error) {
    if (request === photoRequest) showFormError(error.message);
  } finally {
    if (request === photoRequest) processingPhoto = false;
  }
});
removePhoto.addEventListener("click", () => {
  photoRequest += 1;
  processingPhoto = false;
  photoField.value = "";
  setPhoto("");
  showFormError();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameField.value.trim();
  const family = familyField.value.trim();
  if (!name) {
    showFormError("请填写宝贝名字。");
    nameField.focus();
    return;
  }
  if (!isText(name, 48) || !isText(family, 48) || !isText(notesField.value, 500)) {
    showFormError("宝贝名称和家庭名称最多 48 个字，备注最多 500 个字。");
    return;
  }
  if (!isCategory(categoryField.value) || !isDate(dateField.value)) {
    showFormError("请检查类别和到家日期。");
    return;
  }
  if (processingPhoto) {
    showFormError("照片还在处理，请稍等再保存。");
    return;
  }

  const record = {
    id: editingId ?? makeId(), name, family, category: categoryField.value,
    date: dateField.value, notes: notesField.value.trim(), photo: currentPhoto,
  };
  const isEditing = editingId !== null;
  const version = editVersion;
  runAction(async () => {
    if (member) {
      await api(isEditing ? "edit" : "add", {...record, version});
      await refreshAfterWrite();
    } else {
      changeToys(current => {
        if (!isEditing) return [record, ...current];
        if (!current.some(toy => toy.id === record.id)) throw new Error("这份宝贝档案已被移除。");
        return current.map(toy => toy.id === record.id ? record : toy);
      });
    }
    if (!isEditing) {
      search.value = "";
      categoryFilter.selectedIndex = 0;
    }
    render();
    if (!pages.baby.hidden) returnToCollection();
    if (!failed) showStatus(isEditing ? "宝贝档案已更新" : "已登记人咪家宝贝");
  }, showFormError);
});

removeToy.addEventListener("click", () => {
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

byId("quick").addEventListener("submit", event => {
  event.preventDefault();
  const input = byId("quick-name");
  const feedback = byId("quick-feedback");
  const name = input.value.trim();
  if (!name) {
    feedback.textContent = "请写下宝贝的名字";
    input.focus();
    return;
  }
  const toy = {id: makeId(), name, family: "", category: "none", date: "", notes: "", photo: ""};
  feedback.textContent = "正在登记…";
  runAction(async () => {
    if (member) {
      await api("add",toy);
      await refreshAfterWrite();
    } else {
      changeToys(current => [toy, ...current]);
    }
    input.value = "";
    render();
    feedback.textContent = "已登记「" + name + "」";
  }, message => { feedback.textContent = message; }).then(() => input.focus());
});
