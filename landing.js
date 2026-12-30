// BetterToddle: skip the Toddle marketing home page and go straight to the app.
// If you are already signed in you land in your account; otherwise you land on the
// normal sign-in page (your browser can fill the password). Nothing is stored here.
// Add #stay to the address to see the marketing page.
(() => {
  const h = location.hostname;
  if (h !== "toddleapp.com" && h !== "www.toddleapp.com") return;
  if (location.hash.includes("stay") || location.search.includes("stay")) return;
  if (location.pathname === "/" || location.pathname === "") location.replace("https://web.toddleapp.com/?utm_source=website&type=loginHome");
})();
