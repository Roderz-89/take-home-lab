// Only the guide's fixed preset ID selects an example. No query string or storage.
(function () {
  "use strict";
  const engine = window.TakeHomeLab;
  const common = {
    gross: 35000, bonus: 0, taxYear: "2026/27", region: "ruk", taxCode: "1257L",
    pensionType: "none", pensionPct: 0, studentLoan: "none", pgl: false
  };
  const examples = new Map([
    ["rise", [{ gross: 30000 }, {}]],
    ["bonus", [{}, { bonus: 5000 }]],
    ["pension", [{ pensionType: "sacrifice", pensionPct: 5 }, { pensionType: "netpay", pensionPct: 5 }]]
  ]);
  const trigger = document.querySelector("[data-preset]");
  if (!trigger || !engine || !examples.has(trigger.dataset.preset)) return;
  const key = trigger.dataset.preset;
  const panel = document.getElementById("comparison");
  const form = panel.querySelector("form");
  const summary = panel.querySelector(".compare-readout");
  const result = panel.querySelector("table");
  const edited = panel.querySelector(".edited-cases");
  const headings = [...result.querySelectorAll("thead th[scope=col]")].slice(1);
  const presetHeadings = headings.map(th => th.textContent);
  const editor = panel.querySelector("details");
  const printButton = document.getElementById("print-checklist");

  // The same field names describe each case in memory. Controls have no
  // HTML name, so even a native form submission cannot serialise them.
  const fields = [
    ["gross", "Annual salary (£)", "number"],
    ["bonus", "Annual bonus (£)", "number"],
    ["taxYear", "Tax year", Object.keys(engine.YEARS).map(y => [y, y])],
    ["region", "Tax region", [["ruk","England, Wales or Northern Ireland"],["scotland","Scotland"]]],
    ["taxCode", "Tax code", "text"],
    ["pensionType", "Pension method", [["none","None"],["sacrifice","Salary sacrifice"],["netpay","Net pay"]]],
    ["pensionPct", "Pension (% of gross)", "number"],
    ["studentLoan", "Undergraduate loan", [["none","None"],["plan1","Plan 1"],["plan2","Plan 2"],["plan4","Plan 4"],["plan5","Plan 5"]]],
    ["pgl", "Postgraduate loan", "checkbox"]
  ];
  const cases = ["A", "B"].map(letter => {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = "Case " + letter;
    group.append(legend);
    const controls = {};
    for (const [field, labelText, type] of fields) {
      const label = document.createElement("label");
      label.textContent = labelText;
      const select = Array.isArray(type);
      const el = document.createElement(select ? "select" : "input");
      el.id = "case-" + letter + "-" + field;
      label.htmlFor = el.id;
      if (select) {
        for (const [value, title] of type) el.add(new Option(title, value));
      } else {
        el.type = type;
        if (type === "number") {
          el.min = "0";
          el.step = field === "pensionPct" ? "0.5" : "0.01";
          el.required = true;
          el.inputMode = "decimal";
          if (field === "pensionPct") el.max = "40";
        }
        if (type === "text") { el.maxLength = 14; el.spellcheck = false; }
      }
      if (type === "checkbox") {
        label.className = "check";
        label.prepend(el);
        group.append(label);
      } else group.append(label, el);
      controls[field] = el;
    }
    const note = document.createElement("p");
    note.id = "note-" + letter;
    note.className = "hint";
    group.append(note);
    form.querySelector(".case-grid").append(group);
    for (const control of Object.values(controls)) control.setAttribute("aria-describedby", note.id);
    return { letter, controls, note };
  });

  function read({ letter, controls, note }) {
    const input = {};
    controls.pensionPct.disabled = controls.pensionType.value === "none";
    for (const [field, el] of Object.entries(controls)) {
      input[field] = el.type === "checkbox" ? el.checked : el.value;
      el.removeAttribute("aria-invalid");
    }
    const r = engine.calc(input);
    const errors = [];
    function flag(field, text) {
      controls[field].setAttribute("aria-invalid", "true");
      errors.push(text);
    }
    for (const field of ["gross", "bonus"]) {
      if (!controls[field].validity.valid)
        flag(field, "Enter " + (field === "gross" ? "salary" : "bonus") + " of £0 or more, to the nearest penny.");
    }
    if (r.pensionError) flag("pensionPct", r.pensionError);
    if (!input.taxCode.trim() || !engine.parseTaxCode(input.taxCode, input.region).ok)
      flag("taxCode", "Enter a supported tax code, for example 1257L.");
    note.classList.toggle("field-error", !!errors.length);
    note.setAttribute("role", errors.length ? "alert" : "status");
    note.textContent = errors.length ? "Case " + letter + " — " + errors.join(" ") : [
      r.codeRegion && r.region !== input.region ? "The code prefix determines the tax region." : "",
      r.codeEmergency ? "Emergency code. This estimate assumes steady pay." : "",
      r.plan5NotDue ? "Plan 5 repayments start in April 2026." : "",
      r.kCapped ? "K code tax limited to half the pay." : ""
    ].filter(Boolean).join(" ");
    return errors.length ? null : r;
  }

  function update() {
    const [a, b] = cases.map(read);
    result.hidden = !a || !b;
    if (result.hidden) {
      result.querySelectorAll("td").forEach(cell => { cell.textContent = ""; });
      summary.textContent = "Check the highlighted entries to compare both cases.";
      return false;
    }
    // The worked example stays fixed. Never attach its labels to edited figures.
    const labels = edited.hidden ? presetHeadings : ["Case A", "Case B"];
    headings.forEach((th, i) => { th.textContent = labels[i]; });
    const delta = b.takeHome - a.takeHome;
    const annual = key === "bonus";
    const shown = Math.round(Math.abs(delta) * 100 / (annual ? 1 : 12)) / 100;
    const sign = shown === 0 ? "" : delta > 0 ? "+" : "−";
    const amount = document.createElement("strong");
    amount.textContent = sign + engine.money(shown);
    const period = annual ? "over the year" : "per month on average";
    const context = annual ? "A single payslip can differ." :
      Math.abs(delta) < 0.005 ? "No annual change." :
        engine.money(Math.abs(delta)) + (delta > 0 ? " more" : " less") + " a year.";
    const first = edited.hidden ? labels[0].toLowerCase() : labels[0];
    summary.replaceChildren(labels[1] + " compared with " + first, amount, period + " · " + context);
    for (const row of result.querySelectorAll("tr[data-amount]")) {
      const k = row.dataset.amount;
      row.cells[1].textContent = engine.money(a[k]);
      row.cells[2].textContent = engine.money(b[k]);
    }
    return true;
  }
  function updateEdits() {
    edited.hidden = false;
    update();
  }
  function load() {
    edited.hidden = true;
    cases.forEach(({ controls }, i) => {
      const preset = { ...common, ...examples.get(key)[i] };
      for (const [field, el] of Object.entries(controls)) {
        if (el.type === "checkbox") el.checked = preset[field];
        else el.value = preset[field];
      }
    });
    update();
  }
  trigger.hidden = false;
  trigger.addEventListener("click", () => {
    panel.hidden = false;
    trigger.hidden = true;
    load();
    summary.focus();
    panel.scrollIntoView({ block: "start" });
  });
  form.addEventListener("input", updateEdits);
  form.addEventListener("change", updateEdits);
  form.addEventListener("submit", e => {
    e.preventDefault();
    if (!update()) {
      editor.open = true;
      form.querySelector('[aria-invalid="true"]').focus();
      return;
    }
    editor.open = false;
    summary.focus();
    panel.scrollIntoView({ block: "start" });
  });
  panel.querySelector(".reset-example").addEventListener("click", () => {
    load();
    editor.open = false;
    summary.focus();
    panel.scrollIntoView({ block: "start" });
  });
  printButton.hidden = false;
  printButton.addEventListener("click", () => {
    document.body.classList.add("print-checklist");
    window.print();
  });
  window.addEventListener("afterprint", () => document.body.classList.remove("print-checklist"));
})();
