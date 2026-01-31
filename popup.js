// popup.js
// 設定は「表示する種別」だけを扱う最終版

const DEFAULTS = {
  kindEnabled: {
    restriction: true,
    accident: true,
    construction: true,
    weather: true,
    ic_io: true,
    other: false
  }
};

const KIND_META = [
  ["restriction", "規制"],
  ["accident", "事故"],
  ["construction", "工事"],
  ["weather", "天候"],
  ["ic_io", "入口/出口"],
  ["other", "その他"]
];

// 種別チェックボックス描画
function render(kindEnabled) {
  const box = document.getElementById("kinds");
  box.innerHTML = "";

  for (const [key, label] of KIND_META) {
    const id = `chk_${key}`;
    const el = document.createElement("label");
    el.innerHTML = `
      <input type="checkbox" id="${id}" ${kindEnabled[key] ? "checked" : ""} />
      <span style="font-weight:700">${label}</span>
    `;
    box.appendChild(el);
  }
}

// 初期表示
(async () => {
  const saved = await chrome.storage.local.get(["jarticKindEnabled"]);
  const kindEnabled = {
    ...DEFAULTS.kindEnabled,
    ...(saved.jarticKindEnabled || {})
  };

  render(kindEnabled);
})();

// 保存
document.getElementById("save").addEventListener("click", async () => {
  const kindEnabled = {};

  for (const [k] of KIND_META) {
    kindEnabled[k] = !!document.getElementById(`chk_${k}`)?.checked;
  }

  // 種別設定のみ保存
  await chrome.storage.local.set({
    jarticKindEnabled: kindEnabled
  });

  // content.js に再描画を通知
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: "JARTIC_SETTINGS_UPDATED" });
  }

  window.close();
});
