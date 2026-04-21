(function () {
  var LS_KEY = "dashOnly_invoiceStudio_v1";

  function nowLabel() {
    var d = new Date();
    return (
      d.toLocaleString("en-US", {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }) + " hrs"
    );
  }

  function uid() {
    return Math.random().toString(16).slice(2) + Date.now().toString(16);
  }

  function clampNum(v) {
    var n = Number(v);
    if (!isFinite(n)) return 0;
    return n;
  }

  function money(n) {
    var x = clampNum(n);
    return x.toFixed(2);
  }

  function ymdToday() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var da = String(d.getDate()).padStart(2, "0");
    return String(y) + "-" + m + "-" + da;
  }

  function padNo(n, len) {
    var s = String(n);
    while (s.length < len) s = "0" + s;
    return s;
  }

  function safeText(s) {
    return String(s || "").replace(/[&<>"]/g, function (c) {
      if (c === "&") return "&amp;";
      if (c === "<") return "&lt;";
      if (c === ">") return "&gt;";
      if (c === '"') return "&quot;";
      return c;
    });
  }

  function loadDb() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      return null;
    }
  }

  function saveDb(db) {
    localStorage.setItem(LS_KEY, JSON.stringify(db));
  }

  function defaultDb() {
    return {
      meta: { createdAt: nowLabel(), updatedAt: nowLabel() },
      company: {
        name: "Your Company",
        phone: "",
        email: "",
        address: "",
        gstin: "",
        currency: "INR",
      },
      clients: [],
      items: [],
      invoices: [],
      settings: {
        invPrefix: "INV",
        nextNo: 1,
        defaultTax: 0,
        defaultTemplate: "classic",
      },
      ui: {
        tab: "dashboard",
        invSearch: "",
        invStatus: "all",
        clientSearch: "",
        itemSearch: "",
      },
      draft: null,
    };
  }

  var db = loadDb();
  if (!db) {
    db = defaultDb();
    saveDb(db);
  }

  var $ = function (id) {
    return document.getElementById(id);
  };
  var $$ = function (sel) {
    return document.querySelectorAll(sel);
  };

  function toast(type, title, msg) {
    var wrap = $("toasts");
    var t = document.createElement("div");
    t.className =
      "toast " + (type === "bad" ? "bad" : type === "ok" ? "ok" : "");
    t.innerHTML =
      '<div class="t">' +
      safeText(title) +
      '</div><div class="s">' +
      safeText(msg) +
      "</div>";
    wrap.appendChild(t);
    setTimeout(function () {
      t.style.opacity = "0";
      t.style.transform = "translateY(6px)";
    }, 2200);
    setTimeout(function () {
      if (t && t.parentNode) t.parentNode.removeChild(t);
    }, 2600);
  }

  var confirmState = { yes: null };
  function confirmAsk(title, text, yesLabel, onYes) {
    $("confirmTitle").textContent = title;
    $("confirmText").textContent = text;
    $("btnConfirmYes").textContent = yesLabel || "Yes";
    confirmState.yes = onYes || null;
    $("confirmOverlay").classList.remove("hidden");
    $("confirmOverlay").setAttribute("aria-hidden", "false");
  }
  function confirmClose() {
    $("confirmOverlay").classList.add("hidden");
    $("confirmOverlay").setAttribute("aria-hidden", "true");
    confirmState.yes = null;
  }

  $("btnConfirmNo").addEventListener("click", confirmClose);
  $("btnConfirmYes").addEventListener("click", function () {
    var fn = confirmState.yes;
    confirmClose();
    if (typeof fn === "function") fn();
  });

  function setTab(tab) {
    db.ui.tab = tab;
    saveDb(db);

    $$(".navBtn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-tab") === tab);
    });

    $$(".tab").forEach(function (p) {
      p.classList.add("hidden");
    });

    var el = $("tab-" + tab);
    if (el) el.classList.remove("hidden");

    if (tab === "dashboard") renderDashboard();
    if (tab === "invoices") renderInvoices();
    if (tab === "clients") renderClients();
    if (tab === "items") renderItems();
    if (tab === "settings") renderSettings();
    if (tab === "editor") renderEditor();
  }

  $$(".navBtn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setTab(btn.getAttribute("data-tab"));
    });
  });

  function ensureSeedMinimums() {
    if (!Array.isArray(db.clients)) db.clients = [];
    if (!Array.isArray(db.items)) db.items = [];
    if (!Array.isArray(db.invoices)) db.invoices = [];
  }

  function updateMeta() {
    db.meta.updatedAt = nowLabel();
    saveDb(db);
    $("dataMeta").textContent = "Data updated: " + db.meta.updatedAt;
  }

  function findClient(id) {
    return (
      db.clients.find(function (c) {
        return c.id === id;
      }) || null
    );
  }

  function findItem(id) {
    return (
      db.items.find(function (i) {
        return i.id === id;
      }) || null
    );
  }

  function findInvoice(id) {
    return (
      db.invoices.find(function (x) {
        return x.id === id;
      }) || null
    );
  }

  function newInvoiceNo() {
    var p =
      db.settings && db.settings.invPrefix
        ? String(db.settings.invPrefix).trim()
        : "INV";
    var n = clampNum(db.settings.nextNo);
    if (n <= 0) n = 1;
    return p + "-" + padNo(n, 4);
  }

  function bumpInvoiceNoIfUsed(no) {
    var p =
      db.settings && db.settings.invPrefix
        ? String(db.settings.invPrefix).trim()
        : "INV";
    if (String(no).indexOf(p + "-") !== 0) return;

    var part = String(no).slice((p + "-").length);
    var num = parseInt(part, 10);
    if (isFinite(num)) {
      var next = clampNum(db.settings.nextNo);
      if (num >= next) db.settings.nextNo = num + 1;
    }
  }

  function computeTotals(inv) {
    var subtotal = 0;
    var discount = 0;
    var tax = 0;

    (inv.lines || []).forEach(function (l) {
      var qty = clampNum(l.qty);
      var rate = clampNum(l.rate);
      var disc = clampNum(l.disc);
      var taxP = clampNum(l.taxP);

      var base = qty * rate;
      var discAmt = base * (disc / 100);
      var taxable = base - discAmt;
      var taxAmt = taxable * (taxP / 100);

      subtotal += base;
      discount += discAmt;
      tax += taxAmt;
    });

    var ship = clampNum(inv.shipping);
    var round = clampNum(inv.roundOff);
    var grand = subtotal - discount + tax + ship + round;

    return {
      subtotal: subtotal,
      discount: discount,
      tax: tax,
      shipping: ship,
      roundOff: round,
      grand: grand,
    };
  }

  function saveDraftFromUI() {
    var draft = getInvoiceFromUI(false);
    if (!draft) return;
    db.draft = draft;
    updateMeta();
    $("draftSaved").textContent = "Draft autosaved: " + nowLabel();
  }

  var autosaveTimer = 0;
  function queueAutosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(saveDraftFromUI, 400);
  }

  function setEditorDefaultDraft() {
    var base = {
      id: uid(),
      no: newInvoiceNo(),
      date: ymdToday(),
      clientId: "",
      status: "due",
      template:
        db.settings && db.settings.defaultTemplate
          ? db.settings.defaultTemplate
          : "classic",
      notes: "",
      terms: "Payment due within 7 days.",
      shipping: 0,
      roundOff: 0,
      lines: [],
      createdAt: nowLabel(),
      updatedAt: nowLabel(),
    };
    db.draft = base;
    updateMeta();
  }

  function getInvoiceFromUI(requireClient) {
    var inv = db.draft ? JSON.parse(JSON.stringify(db.draft)) : null;
    if (!inv) return null;

    inv.no = String($("invNo").value || "").trim();
    inv.date = String($("invDate").value || "").trim();
    inv.clientId = String($("invClient").value || "").trim();
    inv.status = String($("invPayStatus").value || "due");
    inv.notes = String($("invNotes").value || "");
    inv.terms = String($("invTerms").value || "");
    inv.template = String($("invTemplate").value || "classic");
    inv.shipping = clampNum($("invShipping").value);
    inv.roundOff = clampNum($("invRound").value);

    var rows = $("linesTable").querySelectorAll("tbody tr");
    var lines = [];
    rows.forEach(function (tr) {
      var itemName = tr.querySelector('[data-k="name"]').value;
      var qty = tr.querySelector('[data-k="qty"]').value;
      var rate = tr.querySelector('[data-k="rate"]').value;
      var disc = tr.querySelector('[data-k="disc"]').value;
      var taxP = tr.querySelector('[data-k="tax"]').value;

      var line = {
        id: tr.getAttribute("data-id") || uid(),
        name: String(itemName || "").trim(),
        qty: clampNum(qty),
        rate: clampNum(rate),
        disc: clampNum(disc),
        taxP: clampNum(taxP),
      };

      if (line.name || line.qty || line.rate || line.disc || line.taxP) {
        if (!line.name) line.name = "Item";
        if (line.qty <= 0) line.qty = 1;
        lines.push(line);
      }
    });

    inv.lines = lines;
    inv.updatedAt = nowLabel();

    if (!inv.no) return null;
    if (!inv.date) return null;
    if (requireClient && !inv.clientId) return null;

    return inv;
  }

  function renderEditor() {
    ensureSeedMinimums();

    if (!db.draft) setEditorDefaultDraft();

    var d = db.draft;

    $("editorTitle").textContent = "Invoice Editor";
    $("editorSub").textContent = "Draft autosaves. Preview and print anytime.";

    $("invNo").value = d.no || newInvoiceNo();
    $("invDate").value = d.date || ymdToday();

    var clientSel = $("invClient");
    clientSel.innerHTML =
      '<option value="">Select client</option>' +
      db.clients
        .map(function (c) {
          return (
            '<option value="' + c.id + '">' + safeText(c.name) + "</option>"
          );
        })
        .join("");

    clientSel.value = d.clientId || "";
    $("invPayStatus").value = d.status || "due";

    $("invNotes").value = d.notes || "";
    $("invTerms").value = d.terms || "";
    $("invTemplate").value = d.template || "classic";

    $("invShipping").value = money(d.shipping || 0);
    $("invRound").value = money(d.roundOff || 0);

    renderItemPick();
    renderLinesTable(d.lines || []);
    updateEditorTotals();

    $("draftSaved").textContent = db.draft.updatedAt
      ? "Draft updated: " + db.draft.updatedAt
      : "Draft ready";

    attachEditorListenersOnce();
  }

  var editorListenersAttached = false;
  function attachEditorListenersOnce() {
    if (editorListenersAttached) return;
    editorListenersAttached = true;

    [
      "invNo",
      "invDate",
      "invClient",
      "invPayStatus",
      "invNotes",
      "invTerms",
      "invTemplate",
      "invShipping",
      "invRound",
    ].forEach(function (id) {
      $(id).addEventListener("input", function () {
        updateEditorTotals();
        queueAutosave();
      });
      $(id).addEventListener("change", function () {
        updateEditorTotals();
        queueAutosave();
      });
    });

    $("btnAddLine").addEventListener("click", function () {
      addLineRow({
        name: "",
        qty: 1,
        rate: 0,
        disc: 0,
        taxP: clampNum(db.settings.defaultTax),
      });
      updateEditorTotals();
      queueAutosave();
    });

    $("itemPick").addEventListener("change", function () {
      var id = String($("itemPick").value || "");
      if (!id) return;
      var it = findItem(id);
      if (!it) return;
      addLineRow({
        name: it.name,
        qty: 1,
        rate: it.rate,
        disc: 0,
        taxP: it.taxP,
      });
      $("itemPick").value = "";
      updateEditorTotals();
      queueAutosave();
      toast("ok", "Added", "Item added to invoice lines.");
    });

    $("btnSaveInvoice").addEventListener("click", saveInvoiceFinal);
    $("btnDeleteDraft").addEventListener("click", function () {
      confirmAsk(
        "Delete draft",
        "This will remove current draft. Continue?",
        "Delete",
        function () {
          db.draft = null;
          updateMeta();
          toast("ok", "Draft deleted", "Draft cleared.");
          setTab("editor");
        },
      );
    });

    $("btnPreview").addEventListener("click", function () {
      openPreviewFromDraft();
    });

    $("btnClosePreview").addEventListener("click", closePreview);

    $("btnPrint").addEventListener("click", function () {
      window.print();
    });

    $("prevTemplate").addEventListener("change", function () {
      var tpl = String($("prevTemplate").value || "classic");
      if (db.draft) {
        db.draft.template = tpl;
        updateMeta();
        $("invTemplate").value = tpl;
      }
      renderPreview();
    });
  }

  function renderItemPick() {
    var sel = $("itemPick");
    sel.innerHTML =
      '<option value="">Select item</option>' +
      db.items
        .map(function (i) {
          var label = i.name + " - " + money(i.rate);
          return (
            '<option value="' + i.id + '">' + safeText(label) + "</option>"
          );
        })
        .join("");
    sel.value = "";
  }

  function renderLinesTable(lines) {
    var tb = $("linesTable").querySelector("tbody");
    tb.innerHTML = "";
    if (!lines || !lines.length) {
      addLineRow({
        name: "",
        qty: 1,
        rate: 0,
        disc: 0,
        taxP: clampNum(db.settings.defaultTax),
      });
      return;
    }
    lines.forEach(function (l) {
      addLineRow(l);
    });
  }

  function addLineRow(line) {
    var tb = $("linesTable").querySelector("tbody");
    var tr = document.createElement("tr");
    tr.setAttribute("data-id", line.id || uid());

    tr.innerHTML =
      '<td><input data-k="name" type="text" value="' +
      safeText(line.name || "") +
      '" placeholder="Item" /></td>' +
      '<td class="right"><input data-k="qty" type="number" step="0.01" value="' +
      money(line.qty || 1) +
      '" /></td>' +
      '<td class="right"><input data-k="rate" type="number" step="0.01" value="' +
      money(line.rate || 0) +
      '" /></td>' +
      '<td class="right"><input data-k="disc" type="number" step="0.01" value="' +
      money(line.disc || 0) +
      '" /></td>' +
      '<td class="right"><input data-k="tax" type="number" step="0.01" value="' +
      money(line.taxP || 0) +
      '" /></td>' +
      '<td class="right"><span data-k="amt">0.00</span></td>' +
      '<td class="right"><button class="delBtn" type="button" title="Remove">x</button></td>';

    tb.appendChild(tr);

    function recalcRow() {
      var name = tr.querySelector('[data-k="name"]').value;
      var qty = clampNum(tr.querySelector('[data-k="qty"]').value);
      var rate = clampNum(tr.querySelector('[data-k="rate"]').value);
      var disc = clampNum(tr.querySelector('[data-k="disc"]').value);
      var taxP = clampNum(tr.querySelector('[data-k="tax"]').value);

      if (!name.trim()) name = "Item";
      if (qty <= 0) qty = 1;

      var base = qty * rate;
      var discAmt = base * (disc / 100);
      var taxable = base - discAmt;
      var taxAmt = taxable * (taxP / 100);
      var amt = taxable + taxAmt;

      tr.querySelector('[data-k="amt"]').textContent = money(amt);
    }

    tr.querySelectorAll("input").forEach(function (inp) {
      inp.addEventListener("input", function () {
        recalcRow();
        updateEditorTotals();
        queueAutosave();
      });
    });

    tr.querySelector(".delBtn").addEventListener("click", function () {
      tr.parentNode.removeChild(tr);
      updateEditorTotals();
      queueAutosave();
    });

    recalcRow();
  }

  function updateEditorTotals() {
    var inv = getInvoiceFromUI(false);
    if (!inv) return;

    var totals = computeTotals(inv);

    $("sumSubtotal").textContent = money(totals.subtotal);
    $("sumDiscount").textContent = money(totals.discount);
    $("sumTax").textContent = money(totals.tax);
    $("sumShipping").textContent = money(totals.shipping);
    $("sumRound").textContent = money(totals.roundOff);
    $("sumGrand").textContent = money(totals.grand);
  }

  function saveInvoiceFinal() {
    var inv = getInvoiceFromUI(true);
    if (!inv) {
      toast(
        "bad",
        "Missing fields",
        "Invoice no, date, and client are required.",
      );
      return;
    }
    if (!inv.lines || !inv.lines.length) {
      toast("bad", "No items", "Add at least one line item.");
      return;
    }

    bumpInvoiceNoIfUsed(inv.no);

    var existing = findInvoice(inv.id);
    if (existing) {
      Object.assign(existing, inv);
    } else {
      db.invoices.unshift(inv);
      if (db.settings && db.settings.nextNo) {
        var next = clampNum(db.settings.nextNo);
        db.settings.nextNo = next + 1;
      }
    }

    db.draft = JSON.parse(JSON.stringify(inv));
    updateMeta();

    toast("ok", "Saved", "Invoice saved successfully.");
    setTab("invoices");
  }

  function openPreviewFromDraft() {
    var inv = getInvoiceFromUI(true);
    if (!inv) {
      toast(
        "bad",
        "Missing fields",
        "Invoice no, date, and client are required for preview.",
      );
      return;
    }
    if (!inv.lines || !inv.lines.length) {
      toast("bad", "No items", "Add at least one line item for preview.");
      return;
    }

    db.draft = inv;
    updateMeta();

    $("prevTemplate").value = inv.template || "classic";
    renderPreview();
    $("previewOverlay").classList.remove("hidden");
    $("previewOverlay").setAttribute("aria-hidden", "false");
  }

  function closePreview() {
    $("previewOverlay").classList.add("hidden");
    $("previewOverlay").setAttribute("aria-hidden", "true");
  }

  function renderPreview() {
    var inv = db.draft;
    if (!inv) return;

    var c = db.company || {};
    var client = findClient(inv.clientId) || {
      name: "Client",
      phone: "",
      email: "",
      address: "",
      gstin: "",
    };

    var totals = computeTotals(inv);
    var tpl = inv.template || "classic";
    var cls = "printTpl " + (tpl === "modern" ? "modern" : "classic");

    var linesHtml = (inv.lines || [])
      .map(function (l, idx) {
        var qty = clampNum(l.qty);
        var rate = clampNum(l.rate);
        var disc = clampNum(l.disc);
        var taxP = clampNum(l.taxP);

        var base = qty * rate;
        var discAmt = base * (disc / 100);
        var taxable = base - discAmt;
        var taxAmt = taxable * (taxP / 100);
        var amt = taxable + taxAmt;

        return (
          "<tr>" +
          "<td>" +
          safeText(String(idx + 1)) +
          "</td>" +
          "<td>" +
          safeText(l.name) +
          "</td>" +
          '<td class="right">' +
          safeText(money(qty)) +
          "</td>" +
          '<td class="right">' +
          safeText(money(rate)) +
          "</td>" +
          '<td class="right">' +
          safeText(money(disc)) +
          "%</td>" +
          '<td class="right">' +
          safeText(money(taxP)) +
          "%</td>" +
          '<td class="right">' +
          safeText(money(amt)) +
          "</td>" +
          "</tr>"
        );
      })
      .join("");

    var html =
      "" +
      '<div class="' +
      cls +
      '">' +
      '  <div class="pTop">' +
      '    <div class="pBrand">' +
      '      <div class="pLogo">HV</div>' +
      "      <div>" +
      '        <div class="pTitle">' +
      safeText(c.name || "HV ROYS SOLUTIONS") +
      "</div>" +
      '        <div class="pMeta">' +
      safeText((c.address || "").trim()) +
      "</div>" +
      '        <div class="pMeta">' +
      safeText((c.phone || "").trim()) +
      (c.email ? " - " + safeText(c.email) : "") +
      "</div>" +
      "      </div>" +
      "    </div>" +
      '    <div class="pBox">' +
      '      <div class="pLabel">Invoice</div>' +
      '      <div class="pVal">' +
      safeText(inv.no) +
      "</div>" +
      '      <div class="pMeta">Date: ' +
      safeText(inv.date) +
      "</div>" +
      '      <div class="pMeta">Status: ' +
      safeText(inv.status.toUpperCase()) +
      "</div>" +
      "    </div>" +
      "  </div>" +
      '  <div class="pGrid2">' +
      '    <div class="pBox">' +
      '      <div class="pLabel">Bill to</div>' +
      '      <div class="pVal">' +
      safeText(client.name || "Client") +
      "</div>" +
      '      <div class="pMeta">' +
      safeText((client.address || "").trim()) +
      "</div>" +
      '      <div class="pMeta">' +
      safeText((client.phone || "").trim()) +
      (client.email ? " - " + safeText(client.email) : "") +
      "</div>" +
      (client.gstin
        ? '<div class="pMeta">GSTIN: ' + safeText(client.gstin) + "</div>"
        : "") +
      "    </div>" +
      '    <div class="pBox">' +
      '      <div class="pLabel">From</div>' +
      '      <div class="pVal">' +
      safeText(c.name || "HV ROYS SOLUTIONS") +
      "</div>" +
      (c.gstin
        ? '<div class="pMeta">GSTIN: ' + safeText(c.gstin) + "</div>"
        : "") +
      '      <div class="pMeta">Currency: ' +
      safeText(c.currency || "INR") +
      "</div>" +
      "    </div>" +
      "  </div>" +
      '  <table class="pTable">' +
      "    <thead>" +
      "      <tr>" +
      '        <th style="width: 6%">#</th>' +
      "        <th>Item</th>" +
      '        <th class="right" style="width: 10%">Qty</th>' +
      '        <th class="right" style="width: 12%">Rate</th>' +
      '        <th class="right" style="width: 10%">Disc</th>' +
      '        <th class="right" style="width: 10%">Tax</th>' +
      '        <th class="right" style="width: 12%">Amount</th>' +
      "      </tr>" +
      "    </thead>" +
      "    <tbody>" +
      linesHtml +
      "</tbody>" +
      "  </table>" +
      '  <div class="pTotals">' +
      '    <div class="pTotalsBox">' +
      '      <div class="pTotRow"><span>Subtotal</span><span>' +
      safeText(money(totals.subtotal)) +
      "</span></div>" +
      '      <div class="pTotRow"><span>Discount</span><span>' +
      safeText(money(totals.discount)) +
      "</span></div>" +
      '      <div class="pTotRow"><span>Tax</span><span>' +
      safeText(money(totals.tax)) +
      "</span></div>" +
      '      <div class="pTotRow"><span>Shipping</span><span>' +
      safeText(money(totals.shipping)) +
      "</span></div>" +
      '      <div class="pTotRow"><span>Round off</span><span>' +
      safeText(money(totals.roundOff)) +
      "</span></div>" +
      '      <div class="pTotRow grand"><span>Total</span><span>' +
      safeText(money(totals.grand)) +
      "</span></div>" +
      "    </div>" +
      "  </div>" +
      '  <div class="pFoot">' +
      '    <div class="pBox">' +
      '      <div class="pLabel">Notes</div>' +
      '      <div class="pVal">' +
      safeText((inv.notes || "").trim() || "-") +
      "</div>" +
      "    </div>" +
      '    <div class="pBox">' +
      '      <div class="pLabel">Terms</div>' +
      '      <div class="pVal">' +
      safeText((inv.terms || "").trim() || "-") +
      "</div>" +
      "    </div>" +
      "  </div>" +
      '  <div class="pFoot">' +
      '    <div class="pSign">' +
      '      <div class="pLabel">Signature</div>' +
      '      <div class="pMeta">(Sathya)</div>' +
      "    </div>" +
      '    <div class="pSign">' +
      '      <div class="pLabel">Stamp</div>' +
      '      <div class="pMeta">(HV ROYS SOLUTIONS)</div>' +
      "    </div>" +
      "  </div>" +
      "</div>";

    $("printArea").innerHTML = html;
  }

  function renderDashboard() {
    ensureSeedMinimums();

    var now = new Date();
    var y = now.getFullYear();
    var m = now.getMonth();

    function sameMonth(ymd) {
      if (!ymd || String(ymd).length < 10) return false;
      var yy = parseInt(String(ymd).slice(0, 4), 10);
      var mm = parseInt(String(ymd).slice(5, 7), 10) - 1;
      return yy === y && mm === m;
    }

    var list = db.invoices.slice().sort(function (a, b) {
      return String(b.date || "").localeCompare(String(a.date || ""));
    });

    var monthInv = list.filter(function (x) {
      return sameMonth(x.date);
    });
    var monthCount = monthInv.length;

    var monthPaid = 0;
    var monthDue = 0;

    monthInv.forEach(function (x) {
      var t = computeTotals(x);
      if (x.status === "paid") monthPaid += t.grand;
      else monthDue += t.grand;
    });

    var clientsCount = db.clients.length;
    var itemsCount = db.items.length;

    $("dashCards").innerHTML =
      "" +
      '<div class="stat"><div class="k">Invoices (this month)</div><div class="v">' +
      safeText(monthCount) +
      '</div><div class="s">Created in current month</div></div>' +
      '<div class="stat"><div class="k">Paid (this month)</div><div class="v">' +
      safeText(money(monthPaid)) +
      '</div><div class="s">Total paid amount</div></div>' +
      '<div class="stat"><div class="k">Due (this month)</div><div class="v">' +
      safeText(money(monthDue)) +
      '</div><div class="s">Total outstanding</div></div>' +
      '<div class="stat"><div class="k">Clients and items</div><div class="v">' +
      safeText(clientsCount + " / " + itemsCount) +
      '</div><div class="s">Clients / items count</div></div>';

    renderRecentDash(list.slice(0, 6));
    renderHealth();
  }

  function renderRecentDash(items) {
    var tbody = $("dashRecentTable").querySelector("tbody");
    tbody.innerHTML = "";

    if (!items.length) {
      $("dashRecentEmpty").style.display = "block";
      return;
    }
    $("dashRecentEmpty").style.display = "none";

    items.forEach(function (inv) {
      var client = findClient(inv.clientId);
      var totals = computeTotals(inv);

      var tr = document.createElement("tr");
      tr.innerHTML =
        "<td>" +
        safeText(inv.no) +
        "</td>" +
        "<td>" +
        safeText(client ? client.name : "-") +
        "</td>" +
        "<td>" +
        safeText(inv.date || "-") +
        "</td>" +
        '<td class="right">' +
        safeText(money(totals.grand)) +
        "</td>" +
        "<td>" +
        safeText(inv.status === "paid" ? "Paid" : "Due") +
        "</td>" +
        '<td class="right"><button class="btn" data-act="print" data-id="' +
        inv.id +
        '" type="button">Print</button></td>';

      tbody.appendChild(tr);
    });

    tbody.querySelectorAll('[data-act="print"]').forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-id");
        var inv = findInvoice(id);
        if (!inv) return;
        db.draft = JSON.parse(JSON.stringify(inv));
        updateMeta();
        $("prevTemplate").value = db.draft.template || "classic";
        renderPreview();
        $("previewOverlay").classList.remove("hidden");
        $("previewOverlay").setAttribute("aria-hidden", "false");
      });
    });
  }

  function renderHealth() {
    var checks = [];

    if (!db.company || !String(db.company.name || "").trim())
      checks.push({
        ok: false,
        t: "Company profile",
        s: "Add company name in Settings.",
      });
    else
      checks.push({
        ok: true,
        t: "Company profile",
        s: "Company details look set.",
      });

    if (!db.clients.length)
      checks.push({
        ok: false,
        t: "Client book",
        s: "Add at least 1 client to speed up invoicing.",
      });
    else
      checks.push({
        ok: true,
        t: "Client book",
        s: db.clients.length + " clients available.",
      });

    if (!db.items.length)
      checks.push({
        ok: false,
        t: "Item catalog",
        s: "Add items to quick add invoice lines.",
      });
    else
      checks.push({
        ok: true,
        t: "Item catalog",
        s: db.items.length + " items available.",
      });

    if (!db.invoices.length)
      checks.push({ ok: false, t: "Invoices", s: "No invoices saved yet." });
    else
      checks.push({
        ok: true,
        t: "Invoices",
        s: db.invoices.length + " invoices saved.",
      });

    $("healthChecks").innerHTML = checks
      .map(function (c) {
        return (
          '<div class="check"><div class="' +
          (c.ok ? "ok" : "bad") +
          '">' +
          safeText(c.t) +
          '</div><div class="muted small" style="margin-top:6px">' +
          safeText(c.s) +
          "</div></div>"
        );
      })
      .join("");
  }

  function renderInvoices() {
    ensureSeedMinimums();

    $("invSearch").value = db.ui.invSearch || "";
    $("invStatus").value = db.ui.invStatus || "all";

    var q = String($("invSearch").value || "")
      .trim()
      .toLowerCase();
    var st = String($("invStatus").value || "all");

    var rows = db.invoices
      .slice()
      .sort(function (a, b) {
        return String(b.date || "").localeCompare(String(a.date || ""));
      })
      .filter(function (inv) {
        var client = findClient(inv.clientId);
        var name = client ? client.name : "";
        var okQ =
          !q ||
          String(inv.no || "")
            .toLowerCase()
            .includes(q) ||
          String(name || "")
            .toLowerCase()
            .includes(q);
        var okS = st === "all" || st === inv.status;
        return okQ && okS;
      });

    var tbody = $("invTable").querySelector("tbody");
    tbody.innerHTML = "";

    if (!rows.length) {
      $("invEmpty").style.display = "block";
    } else {
      $("invEmpty").style.display = "none";
    }

    rows.forEach(function (inv) {
      var client = findClient(inv.clientId);
      var totals = computeTotals(inv);

      var tr = document.createElement("tr");
      tr.innerHTML =
        "<td>" +
        safeText(inv.no) +
        "</td>" +
        "<td>" +
        safeText(client ? client.name : "-") +
        "</td>" +
        "<td>" +
        safeText(inv.date || "-") +
        "</td>" +
        '<td class="right">' +
        safeText(money(totals.grand)) +
        "</td>" +
        "<td>" +
        safeText(inv.status === "paid" ? "Paid" : "Due") +
        "</td>" +
        '<td class="right">' +
        '<button class="btn" data-act="edit" data-id="' +
        inv.id +
        '" type="button">Edit</button> ' +
        '<button class="btn" data-act="dup" data-id="' +
        inv.id +
        '" type="button">Duplicate</button> ' +
        '<button class="btn" data-act="pay" data-id="' +
        inv.id +
        '" type="button">' +
        (inv.status === "paid" ? "Mark due" : "Mark paid") +
        "</button> " +
        '<button class="btn" data-act="print" data-id="' +
        inv.id +
        '" type="button">Print</button> ' +
        '<button class="btn danger" data-act="del" data-id="' +
        inv.id +
        '" type="button">Delete</button>' +
        "</td>";

      tbody.appendChild(tr);
    });

    tbody.querySelectorAll("[data-act]").forEach(function (b) {
      b.addEventListener("click", function () {
        var act = b.getAttribute("data-act");
        var id = b.getAttribute("data-id");
        var inv = findInvoice(id);
        if (!inv) return;

        if (act === "edit") {
          db.draft = JSON.parse(JSON.stringify(inv));
          updateMeta();
          setTab("editor");
          return;
        }

        if (act === "dup") {
          var copy = JSON.parse(JSON.stringify(inv));
          copy.id = uid();
          copy.no = newInvoiceNo();
          copy.status = "due";
          copy.createdAt = nowLabel();
          copy.updatedAt = nowLabel();
          db.invoices.unshift(copy);
          bumpInvoiceNoIfUsed(copy.no);
          db.settings.nextNo = clampNum(db.settings.nextNo) + 1;
          updateMeta();
          toast("ok", "Duplicated", "Invoice duplicated with new number.");
          renderInvoices();
          return;
        }

        if (act === "pay") {
          inv.status = inv.status === "paid" ? "due" : "paid";
          inv.updatedAt = nowLabel();
          updateMeta();
          toast("ok", "Updated", "Invoice status updated.");
          renderInvoices();
          return;
        }

        if (act === "print") {
          db.draft = JSON.parse(JSON.stringify(inv));
          updateMeta();
          $("prevTemplate").value = db.draft.template || "classic";
          renderPreview();
          $("previewOverlay").classList.remove("hidden");
          $("previewOverlay").setAttribute("aria-hidden", "false");
          return;
        }

        if (act === "del") {
          confirmAsk(
            "Delete invoice",
            "This will remove the invoice permanently. Continue?",
            "Delete",
            function () {
              db.invoices = db.invoices.filter(function (x) {
                return x.id !== id;
              });
              updateMeta();
              toast("ok", "Deleted", "Invoice removed.");
              renderInvoices();
            },
          );
        }
      });
    });

    $("invSearch").oninput = function () {
      db.ui.invSearch = $("invSearch").value;
      saveDb(db);
      renderInvoices();
    };
    $("invStatus").onchange = function () {
      db.ui.invStatus = $("invStatus").value;
      saveDb(db);
      renderInvoices();
    };
  }

  $("btnInvClear").addEventListener("click", function () {
    $("invSearch").value = "";
    db.ui.invSearch = "";
    saveDb(db);
    renderInvoices();
  });

  function renderClients() {
    ensureSeedMinimums();

    $("clientSearch").value = db.ui.clientSearch || "";
    var q = String($("clientSearch").value || "")
      .trim()
      .toLowerCase();

    var list = db.clients
      .slice()
      .sort(function (a, b) {
        return String(a.name || "").localeCompare(String(b.name || ""));
      })
      .filter(function (c) {
        if (!q) return true;
        return (
          String(c.name || "")
            .toLowerCase()
            .includes(q) ||
          String(c.phone || "")
            .toLowerCase()
            .includes(q)
        );
      });

    var wrap = $("clientList");
    wrap.innerHTML = "";

    if (!list.length) $("clientEmpty").style.display = "block";
    else $("clientEmpty").style.display = "none";

    list.forEach(function (c) {
      var div = document.createElement("div");
      div.className = "listItem";
      div.setAttribute("data-id", c.id);
      div.innerHTML =
        '<div class="t">' +
        safeText(c.name) +
        '</div><div class="s">' +
        safeText((c.phone || "-") + " - " + (c.tag || "")) +
        "</div>";
      wrap.appendChild(div);
    });

    var selectedId = db.ui.clientSelectedId || "";
    wrap.querySelectorAll(".listItem").forEach(function (it) {
      it.classList.toggle("active", it.getAttribute("data-id") === selectedId);
      it.addEventListener("click", function () {
        db.ui.clientSelectedId = it.getAttribute("data-id");
        saveDb(db);
        fillClientForm(db.ui.clientSelectedId);
        renderClients();
      });
    });

    if (selectedId && findClient(selectedId)) fillClientForm(selectedId);
    else resetClientForm();
  }

  function resetClientForm() {
    db.ui.clientSelectedId = "";
    saveDb(db);
    $("clientFormTitle").textContent = "Add client";
    $("cName").value = "";
    $("cPhone").value = "";
    $("cEmail").value = "";
    $("cAddress").value = "";
    $("cGstin").value = "";
    $("cTag").value = "";
  }

  function fillClientForm(id) {
    var c = findClient(id);
    if (!c) return resetClientForm();
    $("clientFormTitle").textContent = "Edit client";
    $("cName").value = c.name || "";
    $("cPhone").value = c.phone || "";
    $("cEmail").value = c.email || "";
    $("cAddress").value = c.address || "";
    $("cGstin").value = c.gstin || "";
    $("cTag").value = c.tag || "";
  }

  $("clientSearch").addEventListener("input", function () {
    db.ui.clientSearch = $("clientSearch").value;
    saveDb(db);
    renderClients();
  });
  $("btnClientClear").addEventListener("click", function () {
    $("clientSearch").value = "";
    db.ui.clientSearch = "";
    saveDb(db);
    renderClients();
  });

  $("btnNewClient").addEventListener("click", function () {
    resetClientForm();
    toast("ok", "Client", "Add a new client and save.");
  });

  $("btnSaveClient").addEventListener("click", function () {
    var name = String($("cName").value || "").trim();
    if (!name) {
      toast("bad", "Missing name", "Client name is required.");
      return;
    }

    var id = db.ui.clientSelectedId || "";
    var obj = {
      id: id || uid(),
      name: name,
      phone: String($("cPhone").value || "").trim(),
      email: String($("cEmail").value || "").trim(),
      address: String($("cAddress").value || "").trim(),
      gstin: String($("cGstin").value || "").trim(),
      tag: String($("cTag").value || "").trim(),
      updatedAt: nowLabel(),
    };

    if (id) {
      var c = findClient(id);
      Object.assign(c, obj);
    } else {
      db.clients.push(obj);
      db.ui.clientSelectedId = obj.id;
    }

    updateMeta();
    toast("ok", "Saved", "Client saved.");
    renderClients();
    renderEditor();
  });

  $("btnDeleteClient").addEventListener("click", function () {
    var id = db.ui.clientSelectedId || "";
    if (!id) {
      toast("bad", "No selection", "Select a client to delete.");
      return;
    }
    confirmAsk(
      "Delete client",
      "This will remove the client from the client book. Continue?",
      "Delete",
      function () {
        db.clients = db.clients.filter(function (c) {
          return c.id !== id;
        });
        db.ui.clientSelectedId = "";
        updateMeta();
        toast("ok", "Deleted", "Client removed.");
        renderClients();
        renderEditor();
      },
    );
  });

  function renderItems() {
    ensureSeedMinimums();

    $("itemSearch").value = db.ui.itemSearch || "";
    var q = String($("itemSearch").value || "")
      .trim()
      .toLowerCase();

    var list = db.items
      .slice()
      .sort(function (a, b) {
        return String(a.name || "").localeCompare(String(b.name || ""));
      })
      .filter(function (i) {
        if (!q) return true;
        return String(i.name || "")
          .toLowerCase()
          .includes(q);
      });

    var wrap = $("itemList");
    wrap.innerHTML = "";

    if (!list.length) $("itemEmpty").style.display = "block";
    else $("itemEmpty").style.display = "none";

    list.forEach(function (i) {
      var div = document.createElement("div");
      div.className = "listItem";
      div.setAttribute("data-id", i.id);
      div.innerHTML =
        '<div class="t">' +
        safeText(i.name) +
        '</div><div class="s">' +
        safeText("Rate: " + money(i.rate) + " - Tax: " + money(i.taxP) + "%") +
        "</div>";
      wrap.appendChild(div);
    });

    var selectedId = db.ui.itemSelectedId || "";
    wrap.querySelectorAll(".listItem").forEach(function (it) {
      it.classList.toggle("active", it.getAttribute("data-id") === selectedId);
      it.addEventListener("click", function () {
        db.ui.itemSelectedId = it.getAttribute("data-id");
        saveDb(db);
        fillItemForm(db.ui.itemSelectedId);
        renderItems();
      });
    });

    if (selectedId && findItem(selectedId)) fillItemForm(selectedId);
    else resetItemForm();
  }

  function resetItemForm() {
    db.ui.itemSelectedId = "";
    saveDb(db);
    $("itemFormTitle").textContent = "Add item";
    $("iName").value = "";
    $("iRate").value = "";
    $("iTax").value = money(db.settings.defaultTax || 0);
    $("iUnit").value = "";
    $("iDesc").value = "";
  }

  function fillItemForm(id) {
    var i = findItem(id);
    if (!i) return resetItemForm();
    $("itemFormTitle").textContent = "Edit item";
    $("iName").value = i.name || "";
    $("iRate").value = money(i.rate || 0);
    $("iTax").value = money(i.taxP || 0);
    $("iUnit").value = i.unit || "";
    $("iDesc").value = i.desc || "";
  }

  $("itemSearch").addEventListener("input", function () {
    db.ui.itemSearch = $("itemSearch").value;
    saveDb(db);
    renderItems();
  });
  $("btnItemClear").addEventListener("click", function () {
    $("itemSearch").value = "";
    db.ui.itemSearch = "";
    saveDb(db);
    renderItems();
  });

  $("btnNewItem").addEventListener("click", function () {
    resetItemForm();
    toast("ok", "Item", "Add a new item and save.");
  });

  $("btnSaveItem").addEventListener("click", function () {
    var name = String($("iName").value || "").trim();
    if (!name) {
      toast("bad", "Missing name", "Item name is required.");
      return;
    }

    var id = db.ui.itemSelectedId || "";
    var obj = {
      id: id || uid(),
      name: name,
      rate: clampNum($("iRate").value),
      taxP: clampNum($("iTax").value),
      unit: String($("iUnit").value || "").trim(),
      desc: String($("iDesc").value || "").trim(),
      updatedAt: nowLabel(),
    };

    if (id) {
      var i = findItem(id);
      Object.assign(i, obj);
    } else {
      db.items.push(obj);
      db.ui.itemSelectedId = obj.id;
    }

    updateMeta();
    toast("ok", "Saved", "Item saved.");
    renderItems();
    renderEditor();
  });

  $("btnDeleteItem").addEventListener("click", function () {
    var id = db.ui.itemSelectedId || "";
    if (!id) {
      toast("bad", "No selection", "Select an item to delete.");
      return;
    }
    confirmAsk(
      "Delete item",
      "This will remove the item from the catalog. Continue?",
      "Delete",
      function () {
        db.items = db.items.filter(function (i) {
          return i.id !== id;
        });
        db.ui.itemSelectedId = "";
        updateMeta();
        toast("ok", "Deleted", "Item removed.");
        renderItems();
        renderEditor();
      },
    );
  });

  function renderSettings() {
    var c = db.company || {};
    $("sCompanyName").value = c.name || "";
    $("sCompanyPhone").value = c.phone || "";
    $("sCompanyEmail").value = c.email || "";
    $("sCompanyAddress").value = c.address || "";
    $("sCompanyGstin").value = c.gstin || "";
    $("sCurrency").value = c.currency || "INR";

    $("sInvPrefix").value =
      db.settings && db.settings.invPrefix ? db.settings.invPrefix : "INV";
    $("sNextNo").value = clampNum(db.settings.nextNo || 1);
    $("sDefaultTax").value = money(db.settings.defaultTax || 0);
    $("sDefaultTemplate").value = db.settings.defaultTemplate || "classic";

    $("dataMeta").textContent = "Data updated: " + (db.meta.updatedAt || "-");
  }

  $("btnSaveSettings").addEventListener("click", function () {
    db.company = {
      name: String($("sCompanyName").value || "").trim(),
      phone: String($("sCompanyPhone").value || "").trim(),
      email: String($("sCompanyEmail").value || "").trim(),
      address: String($("sCompanyAddress").value || "").trim(),
      gstin: String($("sCompanyGstin").value || "").trim(),
      currency: String($("sCurrency").value || "INR").trim(),
    };

    db.settings.invPrefix =
      String($("sInvPrefix").value || "INV").trim() || "INV";
    db.settings.nextNo = Math.max(
      1,
      parseInt(String($("sNextNo").value || "1"), 10) || 1,
    );
    db.settings.defaultTax = clampNum($("sDefaultTax").value);
    db.settings.defaultTemplate = String(
      $("sDefaultTemplate").value || "classic",
    );

    updateMeta();
    toast("ok", "Saved", "Settings saved.");
    renderEditor();
  });

  function createNewDraft() {
    setEditorDefaultDraft();
    renderEditor();
    setTab("editor");
    toast("ok", "Ready", "New invoice draft created.");
  }

  $("btnNewInvoiceTop").addEventListener("click", createNewDraft);
  $("btnNewInvoiceDash").addEventListener("click", createNewDraft);
  $("btnNewInvoiceInv").addEventListener("click", createNewDraft);
  $("btnNewInvoiceTop").addEventListener("click", createNewDraft);

  $("btnPrintLast").addEventListener("click", function () {
    if (!db.invoices.length) {
      toast("bad", "No invoices", "Create an invoice first.");
      return;
    }
    db.draft = JSON.parse(JSON.stringify(db.invoices[0]));
    updateMeta();
    $("prevTemplate").value = db.draft.template || "classic";
    renderPreview();
    $("previewOverlay").classList.remove("hidden");
    $("previewOverlay").setAttribute("aria-hidden", "false");
  });

  function exportJson() {
    var payload = JSON.stringify(
      { version: 1, exportedAt: nowLabel(), data: db },
      null,
      2,
    );
    var blob = new Blob([payload], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "invoice-studio-lite-export.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importJson(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(reader.result);
        var incoming = parsed && parsed.data ? parsed.data : null;
        if (!incoming) {
          toast("bad", "Invalid file", "No data found in import file.");
          return;
        }

        if (!incoming.company) incoming.company = db.company;
        if (!incoming.settings) incoming.settings = db.settings;
        if (!Array.isArray(incoming.clients)) incoming.clients = [];
        if (!Array.isArray(incoming.items)) incoming.items = [];
        if (!Array.isArray(incoming.invoices)) incoming.invoices = [];

        db = incoming;
        updateMeta();
        toast("ok", "Imported", "Data imported successfully.");
        setTab(db.ui && db.ui.tab ? db.ui.tab : "dashboard");
      } catch (e) {
        toast("bad", "Import failed", "Could not parse import file.");
      }
    };
    reader.readAsText(file);
  }

  $("btnExport").addEventListener("click", exportJson);
  $("fileImport").addEventListener("change", function (e) {
    var f = e.target.files && e.target.files[0];
    if (f) importJson(f);
    e.target.value = "";
  });

  $("btnSeedDemo").addEventListener("click", function () {
    confirmAsk(
      "Add demo data",
      "This will add sample clients, items, and invoices. Continue?",
      "Add",
      function () {
        seedDemo();
      },
    );
  });

  function seedDemo() {
    if (!db.clients.length) {
      db.clients.push({
        id: uid(),
        name: "Aarav Traders",
        phone: "9000000001",
        email: "",
        address: "Bangalore",
        gstin: "",
        tag: "Retail",
        updatedAt: nowLabel(),
      });
      db.clients.push({
        id: uid(),
        name: "Neha Enterprises",
        phone: "9000000002",
        email: "",
        address: "Bhopal",
        gstin: "",
        tag: "Wholesale",
        updatedAt: nowLabel(),
      });
    }
    if (!db.items.length) {
      db.items.push({
        id: uid(),
        name: "Website maintenance",
        rate: 2500,
        taxP: 18,
        unit: "month",
        desc: "Monthly website maintenance",
        updatedAt: nowLabel(),
      });
      db.items.push({
        id: uid(),
        name: "UI development",
        rate: 1200,
        taxP: 18,
        unit: "hour",
        desc: "Frontend UI work",
        updatedAt: nowLabel(),
      });
      db.items.push({
        id: uid(),
        name: "Consulting",
        rate: 1500,
        taxP: 0,
        unit: "hour",
        desc: "Consulting services",
        updatedAt: nowLabel(),
      });
    }

    var c1 = db.clients[0];
    var inv1 = {
      id: uid(),
      no: newInvoiceNo(),
      date: ymdToday(),
      clientId: c1.id,
      status: "due",
      template: db.settings.defaultTemplate || "classic",
      notes: "Thanks for your business.",
      terms: "Payment due within 7 days.",
      shipping: 0,
      roundOff: 0,
      lines: [
        {
          id: uid(),
          name: "UI development",
          qty: 5,
          rate: 1200,
          disc: 0,
          taxP: 18,
        },
        {
          id: uid(),
          name: "Consulting",
          qty: 2,
          rate: 1500,
          disc: 10,
          taxP: 0,
        },
      ],
      createdAt: nowLabel(),
      updatedAt: nowLabel(),
    };

    bumpInvoiceNoIfUsed(inv1.no);
    db.settings.nextNo = clampNum(db.settings.nextNo) + 1;

    db.invoices.unshift(inv1);
    db.draft = JSON.parse(JSON.stringify(inv1));
    updateMeta();
    toast("ok", "Demo ready", "Sample data added.");
    setTab("dashboard");
  }

  $("btnWipeAll").addEventListener("click", function () {
    confirmAsk(
      "Wipe all data",
      "This will remove all clients, items, invoices, and draft. Continue?",
      "Wipe",
      function () {
        db = defaultDb();
        saveDb(db);
        toast("ok", "Wiped", "All data cleared.");
        setTab("dashboard");
      },
    );
  });

  function hookTopButtons() {
    $("btnNewInvoiceTop").addEventListener("click", createNewDraft);
    $("btnNewInvoiceInv").addEventListener("click", createNewDraft);
    $("btnNewInvoiceDash").addEventListener("click", createNewDraft);
  }

  hookTopButtons();

  // Keyboard shortcuts
  window.addEventListener("keydown", function (e) {
    var k = String(e.key || "").toLowerCase();

    if (e.altKey && k === "n") {
      e.preventDefault();
      createNewDraft();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && k === "s") {
      e.preventDefault();
      if (db.ui.tab === "editor") {
        saveInvoiceFinal();
      } else {
        toast("ok", "Saved", "Nothing to save on this tab.");
      }
      return;
    }

    if ((e.ctrlKey || e.metaKey) && k === "p") {
      if (!$("previewOverlay").classList.contains("hidden")) {
        e.preventDefault();
        window.print();
        return;
      }
      if (db.ui.tab === "editor") {
        e.preventDefault();
        openPreviewFromDraft();
      }
    }
  });

  // Initial boot
  ensureSeedMinimums();
  if (!db.draft) setEditorDefaultDraft();

  setTab(db.ui && db.ui.tab ? db.ui.tab : "dashboard");
})();
