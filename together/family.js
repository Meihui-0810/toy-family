function originalToys() {
  const stored = localStorage.getItem("toy-family-registry-v1");
  return stored ? decodeRecords(stored) : [];
}

function localRecords() {
  const records = new Map();
  for (const toy of [...readToys(), ...originalToys()]) {
    if (!records.has(toy.id)) records.set(toy.id,toy);
  }
  return [...records.values()];
}

const memberKey = "toy-family-member-v1";
const pendingKey = "toy-family-pending-v1";
const inviteKey = "toy-family-invite-v1";
let member = "";
let household = null;
let busy = false;
let refreshing = false;
let editVersion = "";
let initialRoute = true;
let localCount = 0;
let failed = false;

function familyError(message = "") {
  byId("family-error").textContent = message;
  byId("family-error").hidden = !message;
}

async function api(action, data = {}, key = member) {
  let response;
  try {
    response = await fetch("https://pdtedobvpipugfiydqdq.supabase.co/rest/v1/rpc/renmi_family_v1", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: "sb_publishable_xbGJOMNYW8SWpm5yr64sRw_VKvQFjW6" },
      body: JSON.stringify({member_key:key, payload:{ ...data, action }}), signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error("无法连接家庭，请检查网络。操作结果请在重新同步后确认。");
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.error) throw new Error(result?.error || "暂时无法连接家庭，请稍后重试。");
  return result;
}

function updatePanel() {
  const connected = !!member;
  const paired = household?.paired;
  const state = !connected ? "本机模式" : failed ? "连接中断，正在重试" :
    !household ? "正在同步" : paired ? "双人家庭 · 已同步" : "已同步 · 等待另一位加入";
  byId("footer-sync").textContent = state;
  byId("home-sync").textContent = connected ? state : "和另一个人一起记录";
  byId("home-action").textContent = connected ? "我的家庭" : "创建或加入家庭";
  byId("family-state").textContent = connected ? state : "当前只保存在本机。加入后可手动导入本机档案。";
  byId("members").hidden = !household;
  byId("members").textContent = paired ? "2 / 2 人" : "1 / 2 人";
  byId("unpaired").hidden = connected;
  byId("connected").hidden = !connected;
  byId("disconnect").hidden = !connected;
  byId("together").hidden = !paired;
  byId("invite-panel").hidden = !household?.owner || paired;
  byId("migrate").hidden = true;
  if (connected) {
    byId("migrate").hidden = !localCount;
    if (paired) localStorage.removeItem(inviteKey);
    const [expiry, saved] = (localStorage.getItem(inviteKey) || "").split(":");
    const code = Number(expiry) === household?.expiry ? saved : "";
    const active = household?.expiry > Date.now();
    byId("invite").textContent = active && code ? code.toUpperCase().match(/.{1,4}/g).join("-") : "";
    byId("copy-code").hidden = !active || !code;
    byId("renew").textContent = active ? "更换邀请码" : "生成邀请码";
  }
}

async function syncFamily() {
  if (!member || refreshing) return;
  refreshing = true;
  try {
    const data = await api("list");
    const old = new Map(toys.map(toy => [toy.id, toy]));
    const changed = !household || toys.length !== data.toys.length ||
      data.toys.some((item, i) => toys[i]?.version !== item.version);
    if (changed) {
      const next = data.toys;
      for (const item of next) {
        const previous = old.get(item.id);
        item.photo = !item.photoId ? "" : previous?.photoId === item.photoId ? previous.photo :
          (await api("photo", {id:item.id,photoId:item.photoId})).photo;
        if (!validPhoto(item.photo)) throw new Error("照片格式有误，请重试。");
      }
      toys = next;
      render();
    }
    household = { owner:data.owner, paired:data.paired, expiry:data.expiry };
    if (failed) familyError();
    failed = false;
    if (initialRoute) {
      initialRoute = false;
      renderRoute();
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    refreshing = false;
    updatePanel();
  }
}

async function poll() {
  if (!member || busy || saving || refreshing || document.hidden) return;
  try { await syncFamily(); }
  catch (error) {
    if (!household) {
      if (initialRoute) {
        initialRoute = false;
        replaceHash("#family");
        renderRoute();
      }
      familyError(error.message);
    }
  }
}

async function runAction(task, report = message => showStatus(message, "error")) {
  if (busy) return;
  busy = true;
  const controls = [...document.querySelectorAll("main button,main input,main textarea,main select")];
  controls.forEach(control => control.disabled = true);
  familyError();
  try {
    while (refreshing) await new Promise(resolve => setTimeout(resolve, 50));
    await task();
  } catch (error) {
    report(error.message);
  } finally {
    controls.forEach(control => control.disabled = false);
    busy = false;
  }
}

async function refreshAfterWrite() {
  try { await syncFamily(); }
  catch { showStatus("已保存，暂时无法刷新。网络恢复后会自动同步。", "error"); }
}

function normalize(value) {
  return value.replace(/[\s-]/g, "").toLowerCase();
}

async function renew() {
  const data = await api("invite");
  localStorage.setItem(inviteKey, data.expiry + ":" + data.code);
  household.expiry = data.expiry;
  updatePanel();
}

async function connect(action) {
  if (member) return;
  let key;
  if (action === "restore") {
    key = normalize(byId("restore-key").value);
    if (!/^[a-f0-9]{48}$/.test(key)) throw new Error("请粘贴完整的个人恢复码。");
    await api("list", {}, key);
  } else {
    const code = action === "join" ? normalize(byId("code").value) : "";
    if (action === "join" && !/^[a-f0-9]{16}$/.test(code)) throw new Error("请输入 16 位家庭邀请码。");
    // Save the candidate key first so a lost join response can be retried.
    key = localStorage.getItem(pendingKey) || (makeId() + makeId().slice(0,16));
    localStorage.setItem(pendingKey,key);
    await api(action, {code}, key);
  }
  try { localCount = localRecords().length; } catch { localCount = 0; }
  localStorage.setItem(memberKey,key);
  localStorage.removeItem(pendingKey);
  localStorage.removeItem(inviteKey);
  member = key;
  toys = [];
  render();
  byId("code").value = byId("restore-key").value = "";
  byId("quick-feedback").textContent = "";
  await syncFamily();
  if (action === "create" && household.owner && !household.paired) await renew();
  if (localCount) {
    byId("migrate").closest("details").open = true;
    showStatus("本机档案已保留，可在「资料管理」中加入家庭。");
  }
}

async function copySecret(value, message) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    showStatus(message);
  } catch {
    window.prompt("请长按复制，妥善保管",value);
  }
}

byId("create").onclick = () => runAction(() => connect("create"),familyError);
for (const action of ["join","restore"]) {
  byId(action).onsubmit = event => {
    event.preventDefault();
    runAction(() => connect(action), familyError);
  };
}
byId("renew").onclick = () => runAction(renew,familyError);
byId("copy-url").onclick = () => copySecret(new URL("./",location.href).href + "#family","已复制加入家庭的网址，邀请码请单独发送");
byId("copy-code").onclick = () => copySecret(byId("invite").textContent, "邀请码已复制，请私下发给对方");
byId("copy-key").onclick = () => copySecret(member,"个人恢复码已复制，请保存在安全的地方");
byId("disconnect").onclick = () => {
  if (!window.confirm("已保存个人恢复码吗？断开后需要它才能重新连接。此操作不会删除共享档案，也不会释放成员名额。")) return;
  localStorage.removeItem(memberKey);
  localStorage.removeItem(inviteKey);
  location.reload();
};

async function addRecords(records) {
  let added = 0;
  if (member) {
    if (!confirm("将 " + records.length + " 份档案和照片加入共享家庭？双方都可查看和修改。已有编号会跳过。")) return;
    try {
      for (const record of [...records].reverse()) {
        if ((await api("add",record)).added) added++;
      }
    } catch (error) {
      throw new Error("已确认新增 " + added + " 份。可以再次导入，重复记录会跳过。" + error.message);
    } finally {
      await refreshAfterWrite();
    }
  } else {
    changeToys(current => {
      const ids = new Set(current.map(toy => toy.id));
      const incoming = records.filter(toy => !ids.has(toy.id));
      added = incoming.length;
      return added ? [...incoming,...current] : current;
    });
    localCount = toys.length;
    render();
  }
  if (!failed) showStatus(added ? "已导入 " + added + " 份宝贝档案" : "没有新的宝贝档案");
}

byId("migrate").onclick = () => runAction(() => addRecords(localRecords()));
window.addEventListener("storage", event => {
  if (event.key === memberKey || event.key === null) location.reload();
  else if (!member && event.key === storageKey) reloadToys();
});
window.addEventListener("hashchange", navigate);
window.addEventListener("online", poll);
document.addEventListener("visibilitychange", poll);
setInterval(poll, 8000);
try { localCount = localRecords().length; } catch { /* Local data stays intact. */ }
try { member = localStorage.getItem(memberKey) || ""; }
catch { familyError("请允许浏览器保存网站数据后再连接家庭。"); }
updatePanel();
if (member) {
  poll();
} else {
  initialRoute = false;
  reloadToys();
  renderRoute();
}
