const input = document.getElementById("site");
const status = document.getElementById("status");
chrome.storage.sync.get({ site: "https://bookmarks.yourdomain.com" }).then(({ site }) => (input.value = site));
document.getElementById("save").addEventListener("click", async () => {
  const site = input.value.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(site)) {
    status.textContent = "Enter an address starting with https://";
    return;
  }
  await chrome.storage.sync.set({ site });
  status.textContent = "Saved.";
});
