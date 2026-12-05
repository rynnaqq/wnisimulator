// Apply the saved appearance before React or stylesheets render the page.
(() => {
  let preference = 'light';
  try {
    const saved = localStorage.getItem('wni-theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') preference = saved;
  } catch { /* Default to light when storage is unavailable. */ }
  const dark = preference === 'dark' || preference === 'system' && matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111e19' : '#f7f7f2');
})();
