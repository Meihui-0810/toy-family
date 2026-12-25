(() => {
  const button = document.getElementById("install");
  const standalone = matchMedia("(display-mode: standalone)");
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const mobile = ios || /Android/.test(navigator.userAgent) || matchMedia("(pointer: coarse)").matches;
  let promptEvent;
  function sync() {
    const active = standalone.matches || navigator.standalone === true;
    document.documentElement.classList.toggle("installed", active);
    button.hidden = active || !mobile;
  }
  sync();
  standalone.addEventListener?.("change", sync);
  window.addEventListener("beforeinstallprompt", event => {
    if (!mobile) return;
    event.preventDefault();
    promptEvent = event;
  });
  window.addEventListener("appinstalled", () => { button.hidden = true; });
  button.onclick = async () => {
    if (promptEvent) {
      const event = promptEvent;
      promptEvent = null;
      try { await event.prompt(); return; } catch { /* Show manual steps below. */ }
    }
    document.getElementById("steps").textContent = ios
      ? "用 Safari 打开本页，点「分享」→「添加到主屏幕」。如有「作为网页 App 打开」，请开启，再点「添加」。"
      : "用 Chrome 打开本页，点右上角 ⋮ →「添加到主屏幕」，再按提示选择「安装」或「创建快捷方式」。";
    document.getElementById("guide").showModal();
  };
})();
