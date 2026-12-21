(function () {
  var btn = document.getElementById("menu-btn");
  var nav = document.getElementById("nav");
  if (btn && nav) {
    function setMenu(open) {
      nav.classList.toggle("open", open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.textContent = open ? "Close" : "Menu";
    }
    btn.addEventListener("click", function () {
      setMenu(!nav.classList.contains("open"));
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("open")) {
        setMenu(false);
        btn.focus();
      }
    });
  }
  // Show "scroll sideways" hints only when a table is wider than its box.
  var boxes = document.querySelectorAll(".tw");
  if (!boxes.length) return;
  function check() {
    for (var i = 0; i < boxes.length; i++) {
      var b = boxes[i], hint = b.nextElementSibling;
      if (hint && hint.classList.contains("tw-hint")) hint.hidden = b.scrollWidth <= b.clientWidth + 1;
    }
  }
  check();
  window.addEventListener("load", check);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(check);
  var t;
  window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(check, 150); });
})();
