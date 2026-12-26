(() => {
  "use strict";

  const Core = globalThis.WorkPilotCore;
  const DEFAULT_CATEGORIES = ["Food", "Travel", "Rent", "Shopping", "Bills", "Health", "Entertainment", "Education", "Other"];
  const INCOME_SOURCES = ["Salary", "Freelance", "Other Income"];
  const PAYMENT_METHODS = ["Cash", "UPI", "Card", "Bank Transfer"];
  const FREQUENCIES = ["Monthly", "Weekly", "Bi-weekly", "Quarterly", "Yearly", "One-time"];

  function formatMoney(value) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Core.roundMoney(value));
  }

  function monthLabel(monthKey) {
    if (!Core.validMonthKey(monthKey)) return monthKey;
    const [year, month] = monthKey.split("-").map(Number);
    return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
  }

  function shortMonthLabel(monthKey) {
    if (!Core.validMonthKey(monthKey)) return monthKey;
    const [year, month] = monthKey.split("-").map(Number);
    return new Intl.DateTimeFormat(undefined, { month: "short", year: "2-digit" }).format(new Date(year, month - 1, 1));
  }

  function daysInMonth(monthKey) {
    const [year, month] = monthKey.split("-").map(Number);
    return new Date(year, month, 0).getDate();
  }

  function formatDateDisplay(key) {
    if (!Core.validDateKey(key)) return key || "";
    const [year, month, day] = key.split("-").map(Number);
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(year, month - 1, day));
  }

  function escape(ctx, value) { return ctx.escapeHTML(value); }

  function allCategories(data) {
    const custom = Array.isArray(data.categories) ? data.categories : [];
    const fromTx = data.transactions.map(item => item.category);
    const fromBudgets = data.budgets.map(item => item.category).filter(cat => cat && cat !== "Total budget");
    const fromRecurring = data.recurring.map(item => item.category);
    const merged = [...DEFAULT_CATEGORIES, ...custom, ...fromTx, ...fromBudgets, ...fromRecurring];
    const seen = new Set();
    return merged.filter(cat => {
      const clean = String(cat || "").trim();
      if (!clean) return false;
      const key = clean.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function monthRange(monthKey) {
    const last = daysInMonth(monthKey);
    return { start: `${monthKey}-01`, end: `${monthKey}-${String(last).padStart(2, "0")}` };
  }

  function addDaysToKey(key, delta) {
    if (!Core.validDateKey(key)) return key;
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    date.setDate(date.getDate() + delta);
    return Core.dateKey(date);
  }

  function renderDailySpendingChart(transactions, monthKey) {
    const totalDays = daysInMonth(monthKey);
    const daily = Array(totalDays).fill(0);
    transactions.forEach(item => {
      if (String(item.date || "").slice(0, 7) !== monthKey) return;
      const day = Number(String(item.date).slice(8, 10));
      if (day >= 1 && day <= totalDays) daily[day - 1] = Core.sumMoney([daily[day - 1], item.amount]);
    });
    const max = Math.max(...daily, 0);
    if (max <= 0) return '<div class="empty-state">No expenses recorded in this month yet.</div>';
    const w = 640; const h = 190; const padL = 12; const padR = 12; const padT = 18; const padB = 28;
    const innerW = w - padL - padR; const innerH = h - padT - padB;
    const slot = innerW / totalDays;
    const barW = Math.max(4, slot - 3);
    const bars = daily.map((val, idx) => {
      const barH = val > 0 ? Math.max(3, (val / max) * innerH) : 0;
      const x = padL + idx * slot + (slot - barW) / 2;
      const y = padT + innerH - barH;
      const dayNum = idx + 1;
      const showLabel = dayNum === 1 || dayNum === totalDays || dayNum % 5 === 0;
      return `<g><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="2" fill="var(--green)"><title>Day ${dayNum}: ${formatMoney(val)}</title></rect>${showLabel ? `<text x="${(x + barW / 2).toFixed(1)}" y="${h - 8}" text-anchor="middle" class="chart-axis-text">${dayNum}</text>` : ""}</g>`;
    }).join("");
    return `<div class="chart-wrap"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Daily spending chart for ${monthLabel(monthKey)}" class="finance-svg-chart"><line x1="${padL}" y1="${padT + innerH}" x2="${w - padR}" y2="${padT + innerH}" stroke="var(--line)" stroke-width="1"/>${bars}</svg><div class="chart-caption"><span>Peak day: <strong>${formatMoney(max)}</strong></span><span>Total: <strong>${formatMoney(Core.sumMoney(daily))}</strong></span></div></div>`;
  }

  function renderIncomeExpenseChart(months, transactions, income) {
    const series = months.map(m => {
      const t = Core.financeTotals(transactions, income, m);
      return { month: m, income: t.income, expenses: t.expenses };
    });
    const max = Math.max(...series.flatMap(s => [s.income, s.expenses]), 0);
    if (max <= 0) return '<div class="empty-state">Add income or expenses to compare monthly cash flow.</div>';
    const w = 640; const h = 210; const padL = 18; const padR = 18; const padT = 18; const padB = 34;
    const innerW = w - padL - padR; const innerH = h - padT - padB;
    const slot = innerW / Math.max(1, series.length);
    const barW = Math.min(28, Math.max(8, (slot - 16) / 2));
    const groups = series.map((s, idx) => {
      const cx = padL + idx * slot + slot / 2;
      const incH = s.income > 0 ? Math.max(3, (s.income / max) * innerH) : 0;
      const expH = s.expenses > 0 ? Math.max(3, (s.expenses / max) * innerH) : 0;
      return `<g><rect x="${(cx - barW - 2).toFixed(1)}" y="${(padT + innerH - incH).toFixed(1)}" width="${barW.toFixed(1)}" height="${incH.toFixed(1)}" rx="3" fill="var(--green)"><title>${shortMonthLabel(s.month)} Income: ${formatMoney(s.income)}</title></rect><rect x="${(cx + 2).toFixed(1)}" y="${(padT + innerH - expH).toFixed(1)}" width="${barW.toFixed(1)}" height="${expH.toFixed(1)}" rx="3" fill="var(--gold)"><title>${shortMonthLabel(s.month)} Expenses: ${formatMoney(s.expenses)}</title></rect><text x="${cx.toFixed(1)}" y="${h - 10}" text-anchor="middle" class="chart-axis-text">${shortMonthLabel(s.month)}</text></g>`;
    }).join("");
    return `<div class="chart-wrap"><div class="chart-legend"><span><i class="legend-dot income"></i>Income</span><span><i class="legend-dot expense"></i>Expenses</span></div><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Monthly income versus expenses chart" class="finance-svg-chart"><line x1="${padL}" y1="${padT + innerH}" x2="${w - padR}" y2="${padT + innerH}" stroke="var(--line)" stroke-width="1"/>${groups}</svg></div>`;
  }

  function renderCategoryBreakdown(ctx, categories, totalExpenses) {
    const entries = Object.entries(categories).sort((a, b) => b[1] - a[1]);
    if (!entries.length) return '<div class="empty-state">Add expenses to see a category breakdown.</div>';
    return `<div class="category-breakdown-list">${entries.map(([category, amount]) => {
      const pct = totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0;
      return `<div class="category-breakdown-item"><div class="category-line"><strong>${escape(ctx, category)}</strong><span>${formatMoney(amount)} · ${pct}%</span></div><div class="mini-bar"><span style="width:${Math.min(100, pct)}%"></span></div></div>`;
    }).join("")}</div>`;
  }

  function totalSavedAllGoals(data) {
    return Core.sumMoney(data.savings.map(goal => Core.savingsGoalSummary(goal, data.savingsContributions).saved));
  }

  function renderMonthNav(monthKey) {
    return `<div class="finance-month-nav" role="group" aria-label="Select finance month">
      <button type="button" class="small-button" data-action="finance-month-prev" aria-label="Previous month">‹ Prev</button>
      <input type="month" class="month-picker-input" data-finance-month-picker value="${monthKey}" aria-label="Select month">
      <button type="button" class="small-button" data-action="finance-month-next" aria-label="Next month">Next ›</button>
      ${monthKey !== Core.financeMonthKey(new Date()) ? '<button type="button" class="small-button" data-action="finance-month-today">This month</button>' : ""}
    </div>`;
  }

  function renderTabs(activeTab) {
    const tabs = [
      ["overview", "Overview"],
      ["expenses", "Expenses"],
      ["income", "Income"],
      ["budgets", "Budgets"],
      ["savings", "Savings"],
      ["recurring", "Bills"],
      ["reports", "Reports"]
    ];
    return `<div class="filter-row finance-tabs" role="tablist" aria-label="Money sections">${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${activeTab === id}" class="filter-button ${activeTab === id ? "active" : ""}" data-finance-tab="${id}">${label}</button>`).join("")}</div>`;
  }

  function renderExpenseRow(ctx, item) {
    return `<article class="finance-row">
      <div class="finance-row-main">
        <strong>${escape(ctx, item.description || item.category)}</strong>
        <span>${escape(ctx, item.category)} · ${escape(ctx, item.paymentMethod)} · ${formatDateDisplay(item.date)}</span>
      </div>
      <strong class="money-negative">−${formatMoney(item.amount)}</strong>
      <div class="finance-row-actions">
        <button class="small-button" type="button" data-action="view-expense" data-id="${escape(ctx, item.id)}">Details</button>
        <button class="small-button" type="button" data-action="edit-expense" data-id="${escape(ctx, item.id)}">Edit</button>
        <button class="small-button danger" type="button" data-action="delete-finance-item" data-id="${escape(ctx, item.id)}" data-kind="expense" aria-label="Delete expense">Delete</button>
      </div>
    </article>`;
  }

  function renderIncomeRow(ctx, item) {
    return `<article class="finance-row">
      <div class="finance-row-main">
        <strong>${escape(ctx, item.description || item.source)}</strong>
        <span>Income · ${escape(ctx, item.source)} · ${formatDateDisplay(item.date)}</span>
      </div>
      <strong class="money-positive">+${formatMoney(item.amount)}</strong>
      <div class="finance-row-actions">
        <button class="small-button" type="button" data-action="edit-income" data-id="${escape(ctx, item.id)}">Edit</button>
        <button class="small-button danger" type="button" data-action="delete-finance-item" data-id="${escape(ctx, item.id)}" data-kind="income" aria-label="Delete income">Delete</button>
      </div>
    </article>`;
  }

  function renderBudgetRow(ctx, budget, spent, showMonth = false) {
    const status = Core.budgetStatus(spent, budget.amount);
    const badge = status.exceeded
      ? `<span class="finance-badge danger">Over by ${formatMoney(Math.abs(status.rawRemaining))}</span>`
      : status.warning
        ? `<span class="finance-badge warning">${status.percent}% used</span>`
        : `<span class="finance-badge ok">${status.percent}% used</span>`;
    return `<div class="budget-row ${status.exceeded ? "exceeded" : status.warning ? "warning" : ""}">
      <div>
        <strong>${escape(ctx, budget.category)}${showMonth ? ` <span class="muted-copy">(${escape(ctx, monthLabel(budget.month))})</span>` : ""} ${badge}</strong>
        <span>${formatMoney(status.spent)} of ${formatMoney(status.limit)} · ${status.exceeded ? `Exceeded by ${formatMoney(Math.abs(status.rawRemaining))}` : `${formatMoney(status.remaining)} remaining`}</span>
      </div>
      <div class="finance-row-actions">
        <button class="small-button" type="button" data-action="edit-budget" data-id="${escape(ctx, budget.id)}">Edit</button>
        <button class="small-button danger" type="button" data-action="delete-budget" data-id="${escape(ctx, budget.id)}" aria-label="Delete budget">Delete</button>
      </div>
      <div class="budget-bar ${status.exceeded ? "exceeded" : status.warning ? "warning" : ""}"><span style="width:${Math.min(100, status.percent)}%"></span></div>
    </div>`;
  }

  function renderOverviewTab(ctx, data, month, ui) {
    const totals = Core.financeTotals(data.transactions, data.income, month);
    const today = ctx.todayKey();
    const todayExpenses = Core.sumMoney(data.transactions.filter(item => item.date === today).map(item => item.amount));
    const totalBudgetItem = data.budgets.find(item => item.month === month && item.category === "Total budget");
    const totalBudgetLimit = totalBudgetItem ? totalBudgetItem.amount : 0;
    const budgetStatValue = totalBudgetLimit > 0 ? formatMoney(totalBudgetLimit - totals.expenses) : formatMoney(totals.remaining);
    const budgetStatLabel = totalBudgetLimit > 0 ? (totals.expenses > totalBudgetLimit ? "Over monthly budget" : "Remaining budget") : "Net cash flow";
    const totalSavings = totalSavedAllGoals(data);
    const monthSavings = Core.sumMoney(data.savingsContributions.filter(item => String(item.date || "").slice(0, 7) === month).map(item => item.amount));
    const categories = Core.categoryTotals(data.transactions, month);

    const recentMonthTx = [
      ...data.transactions.filter(item => String(item.date || "").slice(0, 7) === month).map(item => ({ ...item, type: "expense" })),
      ...data.income.filter(item => String(item.date || "").slice(0, 7) === month).map(item => ({ ...item, type: "income" }))
    ].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 8);

    const upcoming = data.recurring.filter(item => item.status !== "Paid").sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const overdueCount = upcoming.filter(item => item.dueDate < today).length;
    const monthBudgets = data.budgets.filter(item => item.month === month);

    return `
      <div class="finance-stats-grid" aria-label="Money summary">
        ${ctx.statCard("₹", "Earned this month", formatMoney(totals.income), "gold")}
        ${ctx.statCard("−", "Spent this month", formatMoney(totals.expenses), "blue")}
        ${ctx.statCard("=", budgetStatLabel, budgetStatValue, totalBudgetLimit > 0 && totals.expenses > totalBudgetLimit ? "danger" : "")}
        ${ctx.statCard("S", "Total saved", formatMoney(totalSavings), "")}
        ${ctx.statCard("T", "Spent today", formatMoney(todayExpenses), "blue")}
      </div>
      ${upcoming.length ? `<section class="dashboard-status finance-alert-strip"><div class="status-lead"><span class="status-kicker">${overdueCount ? "OVERDUE & UPCOMING BILLS" : "UPCOMING BILLS"}</span><span>${upcoming.slice(0, 2).map(item => `<strong>${escape(ctx, item.title)}</strong> (${formatMoney(item.amount)}, due ${formatDateDisplay(item.dueDate)}${item.dueDate < today ? " · Overdue" : ""})`).join(" &nbsp;·&nbsp; ")}</span></div><button type="button" class="small-button" data-finance-tab="recurring">Manage bills</button></section>` : ""}
      <div class="dashboard-grid finance-grid">
        <section class="panel">
          <div class="panel-heading"><div><h2>Daily spending chart</h2><p>${monthLabel(month)} · Hover a bar to see that day's total.</p></div><button type="button" class="small-button" data-finance-tab="reports">View reports</button></div>
          ${renderDailySpendingChart(data.transactions, month)}
        </section>
        <aside class="panel">
          <div class="panel-heading"><div><h2>Where you spent</h2><p>${monthLabel(month)} by category</p></div><button type="button" class="small-button" data-action="manage-categories">Categories</button></div>
          ${renderCategoryBreakdown(ctx, categories, totals.expenses)}
        </aside>
      </div>
      <div class="dashboard-grid finance-grid">
        <section class="panel">
          <div class="panel-heading"><div><h2>Recent entries</h2><p>Income and spending saved for ${monthLabel(month)}.</p></div><button type="button" class="small-button" data-finance-tab="expenses">See all expenses</button></div>
          ${recentMonthTx.length ? recentMonthTx.map(item => item.type === "income" ? renderIncomeRow(ctx, item) : renderExpenseRow(ctx, item)).join("") : '<div class="empty-state">No entries for this month yet. Click "Add expense" or "Add income" at the top to start tracking.</div>'}
        </section>
        <aside class="panel">
          <div class="panel-heading"><div><h2>Budgets & savings</h2><p>${monthLabel(month)}${monthSavings > 0 ? ` · Saved ${formatMoney(monthSavings)} this month` : ""}</p></div><button type="button" class="small-button" data-finance-tab="budgets">Open Budgets</button></div>
          ${monthBudgets.length ? monthBudgets.slice(0, 4).map(b => renderBudgetRow(ctx, b, b.category === "Total budget" ? totals.expenses : (categories[b.category] || 0))).join("") : '<div class="empty-state">No spending caps set yet. Open Budgets to set a monthly limit.</div>'}
          <p class="muted-copy" style="margin-top:10px"><strong>Good to know:</strong> Net cash flow means money earned minus money spent. Savings goal deposits stay separate so they aren't counted twice.</p>
        </aside>
      </div>`;
  }

  function renderExpensesTab(ctx, data, month, ui) {
    const today = ctx.todayKey();
    const weekStart = Core.weekStartKey(today);
    const dailyTotal = Core.sumMoney(data.transactions.filter(item => item.date === today).map(item => item.amount));
    const weeklyTotal = Core.sumMoney(data.transactions.filter(item => item.date >= weekStart && item.date <= today).map(item => item.amount));
    const monthlyTotal = Core.sumMoney(data.transactions.filter(item => String(item.date || "").slice(0, 7) === month).map(item => item.amount));
    const cats = allCategories(data);
    const range = monthRange(month);
    const start = ui.expenseStart || range.start;
    const end = ui.expenseEnd || range.end;
    const query = String(ui.expenseSearch || "").trim();

    const filtered = data.transactions.filter(item => {
      if (start && item.date < start) return false;
      if (end && item.date > end) return false;
      if (ui.expenseCategory && ui.expenseCategory !== "all" && item.category !== ui.expenseCategory) return false;
      if (ui.expensePayment && ui.expensePayment !== "all" && item.paymentMethod !== ui.expensePayment) return false;
      return Core.matchesSearch(query, item.description, item.category, item.paymentMethod, item.date, item.amount);
    }).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

    const filteredSum = Core.sumMoney(filtered.map(item => item.amount));
    const activeExpFilters = [
      ui.expenseCategory && ui.expenseCategory !== "all",
      ui.expensePayment && ui.expensePayment !== "all",
      Boolean(ui.expenseStart),
      Boolean(ui.expenseEnd)
    ].filter(Boolean).length;

    return `
      <div class="stats-grid finance-triple-stats">
        ${ctx.statCard("D", "Spent today", formatMoney(dailyTotal), "blue")}
        ${ctx.statCard("W", "Spent this week", formatMoney(weeklyTotal), "gold")}
        ${ctx.statCard("M", `${monthLabel(month)} total`, formatMoney(monthlyTotal))}
      </div>
      <section class="panel">
        <div class="panel-heading"><div><h2>Quick add expense</h2><p>Record daily spending (food, travel, bills, shopping) in seconds.</p></div><button type="button" class="small-button" data-action="manage-categories">Manage categories</button></div>
        <form id="quick-expense-form" class="quick-finance-form">
          <label class="form-field">Amount (₹)<input name="amount" type="number" min="0.01" step="0.01" required placeholder="0.00"></label>
          <label class="form-field">Category<select name="category">${cats.map(cat => `<option value="${escape(ctx, cat)}">${escape(ctx, cat)}</option>`).join("")}</select></label>
          <label class="form-field">Date<input name="date" type="date" required value="${today}"></label>
          <label class="form-field">Paid by<select name="paymentMethod">${PAYMENT_METHODS.map(m => `<option value="${m}">${m}</option>`).join("")}</select></label>
          <label class="form-field quick-finance-note">What was it for? (optional)<input name="description" maxlength="240" placeholder="Lunch, bus ticket, groceries…"></label>
          <button type="submit" class="button quick-finance-submit">Add expense</button>
        </form>
      </section>
      <section class="panel">
        <div class="panel-heading"><div><h2>Expense history</h2><p>${filtered.length} entries shown · Total: <strong>${formatMoney(filteredSum)}</strong></p></div></div>
        <div class="inline-search-row">
          <label class="form-field inline-search-grow">Search expenses<input type="search" data-finance-ui="expenseSearch" value="${escape(ctx, ui.expenseSearch || "")}" placeholder="Search note, category, or payment method…"></label>
        </div>
        <details class="disclosure-panel" data-finance-disclosure="expenseFiltersOpen" ${ui.expenseFiltersOpen ? "open" : ""}>
          <summary>Filter by category, date, or payment method ${activeExpFilters ? `<span class="active-filter-badge">${activeExpFilters} active</span>` : ""}</summary>
          <div class="disclosure-body">
            <div class="finance-report-filters">
              <label class="form-field">Category<select data-finance-ui="expenseCategory"><option value="all">All categories</option>${cats.map(cat => `<option value="${escape(ctx, cat)}" ${ui.expenseCategory === cat ? "selected" : ""}>${escape(ctx, cat)}</option>`).join("")}</select></label>
              <label class="form-field">From date<input type="date" data-finance-ui="expenseStart" value="${escape(ctx, start)}"></label>
              <label class="form-field">To date<input type="date" data-finance-ui="expenseEnd" value="${escape(ctx, end)}"></label>
              <label class="form-field">Paid by<select data-finance-ui="expensePayment"><option value="all">All methods</option>${PAYMENT_METHODS.map(m => `<option value="${m}" ${ui.expensePayment === m ? "selected" : ""}>${m}</option>`).join("")}</select></label>
            </div>
            <button type="button" class="small-button" data-action="reset-expense-filters">Clear all filters</button>
          </div>
        </details>
        ${filtered.length ? filtered.map(item => renderExpenseRow(ctx, item)).join("") : `<div class="empty-state">${activeExpFilters || query ? "No expenses match your search or filters. Try clearing filters above." : "No expenses logged for this month yet. Use the quick form above to add your first one."}</div>`}
      </section>`;
  }

  function renderIncomeTab(ctx, data, month, ui) {
    const monthTotal = Core.sumMoney(data.income.filter(item => String(item.date || "").slice(0, 7) === month).map(item => item.amount));
    const range = monthRange(month);
    const start = ui.incomeStart || range.start;
    const end = ui.incomeEnd || range.end;
    const sources = [...INCOME_SOURCES, ...data.income.map(i => i.source).filter(s => s && !INCOME_SOURCES.includes(s))].filter((v, i, a) => a.indexOf(v) === i);
    const query = String(ui.incomeSearch || "").trim();

    const filtered = data.income.filter(item => {
      if (start && item.date < start) return false;
      if (end && item.date > end) return false;
      if (ui.incomeSource && ui.incomeSource !== "all" && item.source !== ui.incomeSource) return false;
      return Core.matchesSearch(query, item.description, item.source, item.date, item.amount);
    }).sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

    const filteredTotal = Core.sumMoney(filtered.map(item => item.amount));
    const activeIncFilters = [
      ui.incomeSource && ui.incomeSource !== "all",
      Boolean(ui.incomeStart),
      Boolean(ui.incomeEnd)
    ].filter(Boolean).length;
    return `
      <div class="stats-grid finance-triple-stats">
        ${ctx.statCard("₹", `${monthLabel(month)} income`, formatMoney(monthTotal), "gold")}
        ${ctx.statCard("F", "Shown below", formatMoney(filteredTotal))}
        ${ctx.statCard("#", "Entries", filtered.length, "blue")}
      </div>
      <section class="panel">
        <div class="panel-heading"><div><h2>Income history</h2><p>Record money you receive from salary, freelance work, or other sources.</p></div><button type="button" class="button" data-action="new-income">＋ Add income</button></div>
        <div class="inline-search-row">
          <label class="form-field inline-search-grow">Search income<input type="search" data-finance-ui="incomeSearch" value="${escape(ctx, ui.incomeSearch || "")}" placeholder="Search source or description…"></label>
        </div>
        <details class="disclosure-panel" data-finance-disclosure="incomeFiltersOpen" ${ui.incomeFiltersOpen ? "open" : ""}>
          <summary>Filter by source or date ${activeIncFilters ? `<span class="active-filter-badge">${activeIncFilters} active</span>` : ""}</summary>
          <div class="disclosure-body">
            <div class="finance-report-filters">
              <label class="form-field">Source<select data-finance-ui="incomeSource"><option value="all">All sources</option>${sources.map(src => `<option value="${escape(ctx, src)}" ${ui.incomeSource === src ? "selected" : ""}>${escape(ctx, src)}</option>`).join("")}</select></label>
              <label class="form-field">From date<input type="date" data-finance-ui="incomeStart" value="${escape(ctx, start)}"></label>
              <label class="form-field">To date<input type="date" data-finance-ui="incomeEnd" value="${escape(ctx, end)}"></label>
            </div>
          </div>
        </details>
        ${filtered.length ? filtered.map(item => renderIncomeRow(ctx, item)).join("") : `<div class="empty-state">${activeIncFilters || query ? "No income records match these filters." : "No income recorded for this month yet. Click Add income to record your earnings."}</div>`}
      </section>`;
  }

  function renderBudgetsTab(ctx, data, month) {
    const totals = Core.financeTotals(data.transactions, data.income, month);
    const categories = Core.categoryTotals(data.transactions, month);
    const monthBudgets = data.budgets.filter(item => item.month === month);
    const totalBudget = monthBudgets.find(item => item.category === "Total budget");
    const catBudgets = monthBudgets.filter(item => item.category !== "Total budget").sort((a, b) => a.category.localeCompare(b.category));
    const historyMonths = [...new Set(data.budgets.map(item => item.month))].sort((a, b) => b.localeCompare(a));

    const historyRows = historyMonths.flatMap(m => {
      const mTotals = Core.financeTotals(data.transactions, data.income, m);
      const mCats = Core.categoryTotals(data.transactions, m);
      return data.budgets.filter(b => b.month === m).map(b => {
        const spent = b.category === "Total budget" ? mTotals.expenses : (mCats[b.category] || 0);
        const st = Core.budgetStatus(spent, b.amount);
        return `<tr><td>${escape(ctx, monthLabel(m))}</td><td>${escape(ctx, b.category)}</td><td>${formatMoney(b.amount)}</td><td>${formatMoney(st.spent)}</td><td class="${st.exceeded ? "money-negative" : "money-positive"}">${st.exceeded ? `−${formatMoney(Math.abs(st.rawRemaining))}` : formatMoney(st.remaining)}</td><td><span class="finance-badge ${st.exceeded ? "danger" : st.warning ? "warning" : "ok"}">${st.percent}%</span></td></tr>`;
      });
    }).join("");

    return `
      <div class="note-card" style="margin-bottom:17px"><strong>How Budgets work:</strong> Set a monthly spending cap (overall or per category like Food). WorkPilot automatically warns you at <strong>80% used</strong> and highlights red if you go over.</div>
      <section class="panel">
        <div class="panel-heading"><div><h2>Total monthly budget · ${monthLabel(month)}</h2><p>Your overall spending cap for the month.</p></div><button type="button" class="button" data-action="new-budget">＋ Set budget</button></div>
        ${totalBudget ? renderBudgetRow(ctx, totalBudget, totals.expenses) : '<div class="empty-state">No total spending cap set yet for this month. Click Set budget to add one.</div>'}
      </section>
      <section class="panel">
        <div class="panel-heading"><div><h2>Category budgets · ${monthLabel(month)}</h2><p>Optional limits for individual categories like Food, Travel, or Shopping.</p></div><button type="button" class="small-button" data-action="manage-categories">Manage categories</button></div>
        ${catBudgets.length ? catBudgets.map(b => renderBudgetRow(ctx, b, categories[b.category] || 0)).join("") : '<div class="empty-state">No category limits set yet. Click Set budget above and choose a category.</div>'}
      </section>
      ${historyRows ? `<section class="panel"><details class="disclosure-panel"><summary>Past months' budget history (${historyMonths.length} ${historyMonths.length === 1 ? "month" : "months"})</summary><div class="disclosure-body"><div class="table-scroll"><table class="comparison-table"><thead><tr><th>Month</th><th>Budget</th><th>Limit</th><th>Spent</th><th>Remaining</th><th>Used</th></tr></thead><tbody>${historyRows}</tbody></table></div></div></details></section>` : ""}`;
  }

  function renderSavingsTab(ctx, data, month) {
    const totalSaved = totalSavedAllGoals(data);
    const totalTarget = Core.sumMoney(data.savings.map(g => g.target));
    const monthContrib = Core.sumMoney(data.savingsContributions.filter(c => String(c.date || "").slice(0, 7) === month).map(c => c.amount));

    const goalCards = data.savings.map(goal => {
      const summary = Core.savingsGoalSummary(goal, data.savingsContributions);
      const contribs = data.savingsContributions.filter(c => c.goalId === goal.id).sort((a, b) => b.date.localeCompare(a.date));
      const contribHTML = contribs.length ? `<details class="disclosure-panel" style="margin-top:12px"><summary>Contribution history (${contribs.length} ${contribs.length === 1 ? "entry" : "entries"})</summary><div class="disclosure-body">${contribs.map(c => `<div class="contrib-row"><span>${formatDateDisplay(c.date)}${c.note ? ` · ${escape(ctx, c.note)}` : ""}</span><div><strong>+${formatMoney(c.amount)}</strong> <button type="button" class="small-button danger" data-action="delete-contribution" data-id="${escape(ctx, c.id)}" aria-label="Delete contribution">Remove</button></div></div>`).join("")}</div></details>` : (goal.contributed > 0 ? `<p class="muted-copy" style="margin-top:8px">Includes ${formatMoney(goal.contributed)} saved before dated logging.</p>` : "");
      return `<article class="panel savings-goal-card">
        <div class="panel-heading">
          <div>
            <h2>${escape(ctx, goal.title)} ${summary.completed ? '<span class="finance-badge ok">Goal reached</span>' : ""}</h2>
            <p>${goal.deadline ? `Target date: ${formatDateDisplay(goal.deadline)}` : "No target date"}</p>
          </div>
          <div class="finance-row-actions">
            <button type="button" class="button" data-action="contribute-saving" data-id="${escape(ctx, goal.id)}">＋ Add money</button>
            <button type="button" class="small-button" data-action="edit-saving" data-id="${escape(ctx, goal.id)}">Edit</button>
            <button type="button" class="small-button danger" data-action="delete-saving" data-id="${escape(ctx, goal.id)}" aria-label="Delete goal">Delete</button>
          </div>
        </div>
        <div class="savings-metrics">
          <span>Saved: <strong>${formatMoney(summary.saved)}</strong></span>
          <span>Target: <strong>${formatMoney(summary.target)}</strong></span>
          <span>Remaining: <strong>${formatMoney(summary.remaining)}</strong></span>
          <span>Progress: <strong>${summary.percent}%</strong></span>
        </div>
        <div class="budget-bar"><span style="width:${summary.percent}%"></span></div>
        ${contribHTML}
      </article>`;
    }).join("");

    return `
      <div class="stats-grid finance-triple-stats">
        ${ctx.statCard("S", "Total saved", formatMoney(totalSaved))}
        ${ctx.statCard("T", "Combined target", formatMoney(totalTarget), "gold")}
        ${ctx.statCard("M", `Saved in ${monthLabel(month)}`, formatMoney(monthContrib), "blue")}
      </div>
      <div class="note-card" style="margin-bottom:17px"><strong>No double-counting:</strong> Savings contributions are tracked separately from income and expense totals so your monthly cash flow stays accurate.</div>
      <div class="panel-heading" style="margin-bottom:12px"><div><h2>Savings goals</h2><p>Set targets, add dated contributions and watch progress grow.</p></div><button type="button" class="button" data-action="new-saving">New goal</button></div>
      ${goalCards || '<div class="panel empty-state">No savings goals yet. Create your first savings goal.</div>'}`;
  }

  function renderRecurringTab(ctx, data) {
    const today = ctx.todayKey();
    const soonLimit = addDaysToKey(today, 30);
    const sorted = data.recurring.slice().sort((a, b) => {
      if ((a.status === "Paid") !== (b.status === "Paid")) return a.status === "Paid" ? 1 : -1;
      return a.dueDate.localeCompare(b.dueDate);
    });
    const overdue = sorted.filter(item => item.status !== "Paid" && item.dueDate < today);
    const upcoming = sorted.filter(item => item.status !== "Paid" && item.dueDate >= today && item.dueDate <= soonLimit);
    const monthlySum = Core.sumMoney(sorted.filter(item => item.status !== "Paid" || item.frequency !== "One-time").map(item => {
      if (item.frequency === "Weekly") return item.amount * 4.33;
      if (item.frequency === "Bi-weekly") return item.amount * 2.17;
      if (item.frequency === "Quarterly") return item.amount / 3;
      if (item.frequency === "Yearly") return item.amount / 12;
      if (item.frequency === "One-time") return 0;
      return item.amount;
    }));

    const rows = sorted.map(item => {
      const isOverdue = item.status !== "Paid" && item.dueDate < today;
      const isUpcoming = item.status !== "Paid" && item.dueDate >= today && item.dueDate <= soonLimit;
      const badge = item.status === "Paid"
        ? '<span class="finance-badge ok">Paid</span>'
        : isOverdue
          ? '<span class="finance-badge danger">Overdue</span>'
          : isUpcoming
            ? '<span class="finance-badge warning">Upcoming</span>'
            : '<span class="finance-badge">Scheduled</span>';
      return `<article class="finance-row ${isOverdue ? "recurring-overdue" : ""}">
        <div class="finance-row-main">
          <strong>${escape(ctx, item.title)} ${badge}</strong>
          <span>${escape(ctx, item.category)} · ${escape(ctx, item.frequency || "Monthly")} · Next due: ${formatDateDisplay(item.dueDate)}${item.description ? ` · ${escape(ctx, item.description)}` : ""}</span>
        </div>
        <strong>${formatMoney(item.amount)}</strong>
        <div class="finance-row-actions">
          ${item.status === "Paid" && item.frequency === "One-time" ? `<button type="button" class="small-button" data-action="reopen-recurring" data-id="${escape(ctx, item.id)}">Mark due</button>` : `<button type="button" class="button small-cta" data-action="pay-recurring" data-id="${escape(ctx, item.id)}">Mark paid</button>`}
          <button type="button" class="small-button" data-action="edit-recurring" data-id="${escape(ctx, item.id)}">Edit</button>
          <button type="button" class="small-button danger" data-action="delete-recurring" data-id="${escape(ctx, item.id)}" aria-label="Delete bill">Delete</button>
        </div>
      </article>`;
    }).join("");

    return `
      <div class="stats-grid finance-triple-stats">
        ${ctx.statCard("!", "Overdue bills", overdue.length, overdue.length ? "danger" : "")}
        ${ctx.statCard("U", "Due in 30 days", upcoming.length, "gold")}
        ${ctx.statCard("M", "Est. monthly total", formatMoney(monthlySum), "blue")}
      </div>
      <section class="panel">
        <div class="panel-heading"><div><h2>Recurring bills & subscriptions</h2><p>Track payments that repeat (rent, Wi-Fi, electricity, subscriptions). Marking a bill paid automatically moves its next due date forward and only adds an expense when you confirm.</p></div><button type="button" class="button" data-action="new-recurring">＋ Add bill</button></div>
        ${rows || '<div class="empty-state">No repeating bills added yet. Add rent, electricity, internet, or phone recharge to get reminders.</div>'}
      </section>`;
  }

  function filteredReportItems(data, ui) {
    const start = ui.reportStart;
    const end = ui.reportEnd;
    const cat = ui.reportCategory || "all";
    const type = ui.reportType || "all";
    const method = ui.reportPayment || "all";
    const expenses = data.transactions.filter(item => {
      if (start && item.date < start) return false;
      if (end && item.date > end) return false;
      if (cat !== "all" && item.category !== cat) return false;
      if (method !== "all" && item.paymentMethod !== method) return false;
      return true;
    }).map(item => ({ ...item, type: "expense", label: item.description || item.category }));

    const incomes = method !== "all" || (cat !== "all")
      ? []
      : data.income.filter(item => {
          if (start && item.date < start) return false;
          if (end && item.date > end) return false;
          return true;
        }).map(item => ({ ...item, type: "income", category: item.source, paymentMethod: "—", label: item.description || item.source }));

    return [...expenses, ...incomes].filter(item => type === "all" || item.type === type)
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
  }

  function renderReportsTab(ctx, data, month, ui) {
    const cats = allCategories(data);
    const items = filteredReportItems(data, ui);
    const expenseItems = items.filter(i => i.type === "expense");
    const incomeItems = items.filter(i => i.type === "income");
    const totalIncome = Core.sumMoney(incomeItems.map(i => i.amount));
    const totalExpenses = Core.sumMoney(expenseItems.map(i => i.amount));
    const net = Core.roundMoney(totalIncome - totalExpenses);
    const savingsInRange = Core.sumMoney(data.savingsContributions.filter(c => (!ui.reportStart || c.date >= ui.reportStart) && (!ui.reportEnd || c.date <= ui.reportEnd)).map(c => c.amount));

    const prevMonth = Core.shiftMonthKey(month, -1);
    const currTotals = Core.financeTotals(data.transactions, data.income, month);
    const prevTotals = Core.financeTotals(data.transactions, data.income, prevMonth);
    const diff = Core.roundMoney(currTotals.expenses - prevTotals.expenses);
    const diffPct = prevTotals.expenses > 0 ? Math.round((diff / prevTotals.expenses) * 100) : null;

    const categoryMap = expenseItems.reduce((acc, item) => {
      if (!acc[item.category]) acc[item.category] = [];
      acc[item.category].push(item.amount);
      return acc;
    }, {});
    const categoryTotalsRange = Object.fromEntries(Object.entries(categoryMap).map(([k, v]) => [k, Core.sumMoney(v)]));

    const last6Months = Array.from({ length: 6 }, (_, i) => Core.shiftMonthKey(month, i - 5));
    const reportView = ui.reportView || "overview";

    let groupedTable = "";
    if (reportView === "daily" || reportView === "weekly" || reportView === "monthly") {
      const buckets = {};
      items.forEach(item => {
        const key = reportView === "daily" ? item.date : reportView === "weekly" ? Core.weekStartKey(item.date) : String(item.date || "").slice(0, 7);
        if (!buckets[key]) buckets[key] = { income: [], expenses: [], count: 0 };
        buckets[key].count++;
        if (item.type === "income") buckets[key].income.push(item.amount); else buckets[key].expenses.push(item.amount);
      });
      const rows = Object.entries(buckets).sort((a, b) => b[0].localeCompare(a[0])).map(([key, bucket]) => {
        const inc = Core.sumMoney(bucket.income); const exp = Core.sumMoney(bucket.expenses);
        const label = reportView === "daily" ? formatDateDisplay(key) : reportView === "weekly" ? `Week of ${formatDateDisplay(key)}` : monthLabel(key);
        return `<tr><th scope="row">${escape(ctx, label)}</th><td>${bucket.count}</td><td class="money-positive">${formatMoney(inc)}</td><td class="money-negative">${formatMoney(exp)}</td><td>${formatMoney(inc - exp)}</td></tr>`;
      }).join("");
      groupedTable = rows ? `<div class="table-scroll"><table class="comparison-table"><thead><tr><th>Period</th><th>Entries</th><th>Income</th><th>Expenses</th><th>Net</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty-state">No entries match these filters.</div>';
    } else if (reportView === "comparison") {
      const currCats = Core.categoryTotals(data.transactions, month);
      const prevCats = Core.categoryTotals(data.transactions, prevMonth);
      const allCompCats = [...new Set([...Object.keys(currCats), ...Object.keys(prevCats)])].sort();
      const compRows = allCompCats.map(cat => {
        const c = currCats[cat] || 0; const p = prevCats[cat] || 0; const d = Core.roundMoney(c - p);
        return `<tr><th scope="row">${escape(ctx, cat)}</th><td>${formatMoney(p)}</td><td>${formatMoney(c)}</td><td class="${d > 0 ? "money-negative" : d < 0 ? "money-positive" : ""}">${d > 0 ? "+" : ""}${formatMoney(d)}</td></tr>`;
      }).join("");
      groupedTable = `<div class="report-total"><span>${monthLabel(prevMonth)}: <strong>${formatMoney(prevTotals.expenses)}</strong></span><span>${monthLabel(month)}: <strong>${formatMoney(currTotals.expenses)}</strong></span><span>Change: <strong class="${diff > 0 ? "money-negative" : diff < 0 ? "money-positive" : ""}">${diff > 0 ? "+" : ""}${formatMoney(diff)}${diffPct !== null ? ` (${diffPct > 0 ? "+" : ""}${diffPct}%)` : ""}</strong></span></div>${compRows ? `<div class="table-scroll"><table class="comparison-table"><thead><tr><th>Category</th><th>${monthLabel(prevMonth)}</th><th>${monthLabel(month)}</th><th>Difference</th></tr></thead><tbody>${compRows}</tbody></table></div>` : '<div class="empty-state">No spending recorded in either month.</div>'}`;
    } else {
      const txRows = items.map(item => `<tr><td>${escape(ctx, formatDateDisplay(item.date))}</td><th scope="row">${escape(ctx, item.label)}</th><td>${escape(ctx, item.category)}</td><td>${escape(ctx, item.paymentMethod)}</td><td>${item.type === "income" ? "Income" : "Expense"}</td><td class="${item.type === "income" ? "money-positive" : "money-negative"}">${item.type === "income" ? "+" : "−"}${formatMoney(item.amount)}</td></tr>`).join("");
      groupedTable = txRows ? `<div class="table-scroll"><table class="comparison-table"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Method</th><th>Type</th><th>Amount</th></tr></thead><tbody>${txRows}</tbody></table></div>` : '<div class="empty-state">No transactions match these filters.</div>';
    }

    const monthBudgets = data.budgets.filter(b => b.month === month);
    const currCatTotals = Core.categoryTotals(data.transactions, month);

    const activeRepFilters = [
      ui.reportCategory && ui.reportCategory !== "all",
      ui.reportType && ui.reportType !== "all",
      ui.reportPayment && ui.reportPayment !== "all",
      Boolean(ui.reportStart),
      Boolean(ui.reportEnd)
    ].filter(Boolean).length;

    return `
      <section class="panel">
        <div class="panel-heading"><div><h2>Money Reports</h2><p>See where your money goes, compare months, or download a spreadsheet (CSV).</p></div><button type="button" class="button secondary" data-action="export-finance-csv">Export CSV</button></div>
        <details class="disclosure-panel" data-finance-disclosure="reportFiltersOpen" ${ui.reportFiltersOpen ? "open" : ""}>
          <summary>Filter report by date, category, type, or payment method ${activeRepFilters ? `<span class="active-filter-badge">${activeRepFilters} active</span>` : ""}</summary>
          <div class="disclosure-body">
            <div class="finance-report-filters finance-filters-5">
              <label class="form-field">Start date<input type="date" data-finance-ui="reportStart" value="${escape(ctx, ui.reportStart || "")}"></label>
              <label class="form-field">End date<input type="date" data-finance-ui="reportEnd" value="${escape(ctx, ui.reportEnd || "")}"></label>
              <label class="form-field">Category<select data-finance-ui="reportCategory"><option value="all">All categories</option>${cats.map(cat => `<option value="${escape(ctx, cat)}" ${ui.reportCategory === cat ? "selected" : ""}>${escape(ctx, cat)}</option>`).join("")}</select></label>
              <label class="form-field">Type<select data-finance-ui="reportType"><option value="all" ${ui.reportType === "all" ? "selected" : ""}>Income & expenses</option><option value="expense" ${ui.reportType === "expense" ? "selected" : ""}>Expenses only</option><option value="income" ${ui.reportType === "income" ? "selected" : ""}>Income only</option></select></label>
              <label class="form-field">Paid by<select data-finance-ui="reportPayment"><option value="all">All methods</option>${PAYMENT_METHODS.map(m => `<option value="${m}" ${ui.reportPayment === m ? "selected" : ""}>${m}</option>`).join("")}</select></label>
            </div>
          </div>
        </details>
        <div class="report-total" style="margin-top:12px">
          <span>Earned: <strong class="money-positive">${formatMoney(totalIncome)}</strong></span>
          <span>Spent: <strong class="money-negative">${formatMoney(totalExpenses)}</strong></span>
          <span>Money left (Net): <strong>${formatMoney(net)}</strong></span>
          <span>Saved toward goals (separate): <strong>${formatMoney(savingsInRange)}</strong></span>
        </div>
      </section>
      <div class="dashboard-grid finance-grid">
        <section class="panel"><div class="panel-heading"><div><h2>Income vs expenses (6 months)</h2><p>Ending ${monthLabel(month)}</p></div></div>${renderIncomeExpenseChart(last6Months, data.transactions, data.income)}</section>
        <aside class="panel"><div class="panel-heading"><div><h2>Category-wise spending</h2><p>For selected date range</p></div></div>${renderCategoryBreakdown(ctx, categoryTotalsRange, totalExpenses)}</aside>
      </div>
      <section class="panel">
        <div class="panel-heading"><div><h2>Detailed report</h2><p>Switch between transaction list, daily, weekly, monthly and month-to-month comparison.</p></div></div>
        <div class="filter-row">${[["overview", "Transactions"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"], ["comparison", "Month-to-Month"]].map(([id, label]) => `<button type="button" class="filter-button ${reportView === id ? "active" : ""}" data-finance-report-view="${id}">${label}</button>`).join("")}</div>
        ${groupedTable}
      </section>
      ${monthBudgets.length ? `<section class="panel"><div class="panel-heading"><div><h2>Budget utilization · ${monthLabel(month)}</h2><p>Based on recorded expenses.</p></div></div>${monthBudgets.map(b => renderBudgetRow(ctx, b, b.category === "Total budget" ? currTotals.expenses : (currCatTotals[b.category] || 0))).join("")}</section>` : ""}`;
  }

  function renderPage(ctx) {
    const data = ctx.getFinanceData();
    const ui = ctx.getFinanceUI();
    const month = Core.validMonthKey(ui.month) ? ui.month : Core.financeMonthKey(new Date());
    const tab = ui.tab || "overview";

    let body = "";
    if (tab === "expenses") body = renderExpensesTab(ctx, data, month, ui);
    else if (tab === "income") body = renderIncomeTab(ctx, data, month, ui);
    else if (tab === "budgets") body = renderBudgetsTab(ctx, data, month);
    else if (tab === "savings") body = renderSavingsTab(ctx, data, month);
    else if (tab === "recurring") body = renderRecurringTab(ctx, data);
    else if (tab === "reports") body = renderReportsTab(ctx, data, month, ui);
    else body = renderOverviewTab(ctx, data, month, ui);

    return ctx.pageHeading(
      "MONEY",
      "Money",
      "My Finance — track income, spending, budgets, savings goals, and repeating bills privately on this device.",
      `<div class="page-actions"><button type="button" class="button secondary" data-action="new-income">＋ Add income</button><button type="button" class="button" data-action="new-expense">＋ Add expense</button></div>`
    ) + `<div class="finance-toolbar">${renderTabs(tab)}${renderMonthNav(month)}</div>${body}`;
  }

  function openModal(ctx, type, item = null) {
    const data = ctx.getFinanceData();
    const ui = ctx.getFinanceUI();
    const cats = allCategories(data);
    const month = Core.validMonthKey(ui.month) ? ui.month : Core.financeMonthKey(new Date());
    let title = "";
    let fields = "";

    if (type === "expense") {
      title = item ? "Edit expense" : "Add expense";
      fields = `<form data-type="finance-expense"><input type="hidden" name="id" value="${escape(ctx, item?.id || "")}">
        <div class="form-grid">
          <label class="form-field">Amount (₹)<input name="amount" type="number" min="0.01" step="0.01" required value="${item?.amount ?? ""}" placeholder="0.00"></label>
          <label class="form-field">Transaction date<input name="date" type="date" required value="${escape(ctx, item?.date || ctx.todayKey())}"></label>
          <label class="form-field">Category<select name="category">${cats.map(cat => `<option value="${escape(ctx, cat)}" ${(item?.category || "Food") === cat ? "selected" : ""}>${escape(ctx, cat)}</option>`).join("")}</select></label>
          <label class="form-field">Payment method<select name="paymentMethod">${PAYMENT_METHODS.map(m => `<option value="${m}" ${(item?.paymentMethod || "UPI") === m ? "selected" : ""}>${m}</option>`).join("")}</select></label>
          <label class="form-field full">Description / Note<textarea name="description" maxlength="240" placeholder="Optional note about this expense…">${escape(ctx, item?.description || "")}</textarea></label>
        </div>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Add expense"}</button></div>
      </form>`;
    } else if (type === "expense-detail" && item) {
      title = "Expense details";
      fields = `<div class="detail-list">
        <div><span>Amount</span><strong class="money-negative">−${formatMoney(item.amount)}</strong></div>
        <div><span>Category</span><strong>${escape(ctx, item.category)}</strong></div>
        <div><span>Date</span><strong>${formatDateDisplay(item.date)}</strong></div>
        <div><span>Payment method</span><strong>${escape(ctx, item.paymentMethod)}</strong></div>
        <div><span>Description</span><strong>${escape(ctx, item.description || "—")}</strong></div>
      </div>
      <div class="modal-actions"><button type="button" class="button secondary" data-action="edit-expense" data-id="${escape(ctx, item.id)}">Edit</button><button type="button" class="button danger" data-action="delete-finance-item" data-id="${escape(ctx, item.id)}" data-kind="expense">Delete</button><button type="button" class="button" data-action="close-modal">Close</button></div>`;
    } else if (type === "income") {
      title = item ? "Edit income" : "Add income";
      const normalizedSource = item?.source === "Other income" ? "Other Income" : (item?.source || "Salary");
      const srcList = [...INCOME_SOURCES, ...(INCOME_SOURCES.includes(normalizedSource) ? [] : [normalizedSource])];
      fields = `<form data-type="finance-income"><input type="hidden" name="id" value="${escape(ctx, item?.id || "")}">
        <div class="form-grid">
          <label class="form-field">Amount (₹)<input name="amount" type="number" min="0.01" step="0.01" required value="${item?.amount ?? ""}" placeholder="0.00"></label>
          <label class="form-field">Transaction date<input name="date" type="date" required value="${escape(ctx, item?.date || ctx.todayKey())}"></label>
          <label class="form-field full">Income source<select name="source">${srcList.map(src => `<option value="${escape(ctx, src)}" ${normalizedSource === src ? "selected" : ""}>${escape(ctx, src)}</option>`).join("")}</select></label>
          <label class="form-field full">Description<textarea name="description" maxlength="240" placeholder="Optional note…">${escape(ctx, item?.description || "")}</textarea></label>
        </div>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Add income"}</button></div>
      </form>`;
    } else if (type === "budget") {
      title = item ? "Edit budget" : "Set monthly budget";
      const selectedCat = item?.category || "Total budget";
      fields = `<form data-type="finance-budget"><input type="hidden" name="id" value="${escape(ctx, item?.id || "")}">
        <div class="form-grid">
          <label class="form-field">Month<input name="month" type="month" required value="${escape(ctx, item?.month || month)}"></label>
          <label class="form-field">Category<select name="category"><option value="Total budget" ${selectedCat === "Total budget" ? "selected" : ""}>Total budget</option>${cats.map(cat => `<option value="${escape(ctx, cat)}" ${selectedCat === cat ? "selected" : ""}>${escape(ctx, cat)}</option>`).join("")}</select></label>
          <label class="form-field full">Monthly budget amount (₹)<input name="amount" type="number" min="0.01" step="0.01" required value="${item?.amount ?? ""}" placeholder="0.00"></label>
        </div>
        <p class="muted-copy" style="margin-top:10px">If a budget already exists for the same month and category, saving will update it rather than create a duplicate.</p>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">Save budget</button></div>
      </form>`;
    } else if (type === "saving") {
      title = item ? "Edit savings goal" : "Create savings goal";
      fields = `<form data-type="finance-saving"><input type="hidden" name="id" value="${escape(ctx, item?.id || "")}">
        <div class="form-grid">
          <label class="form-field full">Goal name<input name="title" maxlength="80" required value="${escape(ctx, item?.title || "")}" placeholder="Emergency fund, vacation, laptop…"></label>
          <label class="form-field">Target amount (₹)<input name="target" type="number" min="0.01" step="0.01" required value="${item?.target ?? ""}"></label>
          <label class="form-field">Target date (optional)<input name="deadline" type="date" value="${escape(ctx, item?.deadline || "")}"></label>
        </div>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Create goal"}</button></div>
      </form>`;
    } else if (type === "saving-contribution" && item) {
      title = `Contribute to ${escape(ctx, item.title)}`;
      fields = `<form data-type="finance-contribution"><input type="hidden" name="goalId" value="${escape(ctx, item.id)}">
        <div class="form-grid">
          <label class="form-field">Contribution amount (₹)<input name="amount" type="number" min="0.01" step="0.01" required placeholder="0.00"></label>
          <label class="form-field">Contribution date<input name="date" type="date" required value="${ctx.todayKey()}"></label>
          <label class="form-field full">Note (optional)<input name="note" maxlength="160" placeholder="Monthly transfer, bonus…"></label>
        </div>
        <p class="muted-copy" style="margin-top:10px">Savings contributions are stored separately from income and expenses to prevent double-counting.</p>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">Add contribution</button></div>
      </form>`;
    } else if (type === "recurring") {
      title = item ? "Edit recurring payment" : "Add recurring payment";
      fields = `<form data-type="finance-recurring"><input type="hidden" name="id" value="${escape(ctx, item?.id || "")}">
        <div class="form-grid">
          <label class="form-field full">Payment title<input name="title" maxlength="80" required value="${escape(ctx, item?.title || "")}" placeholder="Rent, Electricity, Internet…"></label>
          <label class="form-field">Amount (₹)<input name="amount" type="number" min="0.01" step="0.01" required value="${item?.amount ?? ""}"></label>
          <label class="form-field">Category<select name="category">${cats.map(cat => `<option value="${escape(ctx, cat)}" ${(item?.category || "Bills") === cat ? "selected" : ""}>${escape(ctx, cat)}</option>`).join("")}</select></label>
          <label class="form-field">Frequency<select name="frequency">${FREQUENCIES.map(freq => `<option value="${freq}" ${(item?.frequency || "Monthly") === freq ? "selected" : ""}>${freq}</option>`).join("")}</select></label>
          <label class="form-field">Next due date<input name="dueDate" type="date" required value="${escape(ctx, item?.dueDate || ctx.todayKey())}"></label>
          <label class="form-field full">Description (optional)<textarea name="description" maxlength="240" placeholder="Account reference, notes…">${escape(ctx, item?.description || "")}</textarea></label>
        </div>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">${item ? "Save changes" : "Save payment"}</button></div>
      </form>`;
    } else if (type === "pay-recurring" && item) {
      title = `Mark "${escape(ctx, item.title)}" paid`;
      const nextDue = Core.nextRecurringDate(item.dueDate, item.frequency || "Monthly");
      const alreadyRecorded = Boolean(item.lastPaidDueDate && item.lastPaidDueDate === item.dueDate);
      fields = `<form data-type="finance-pay-recurring"><input type="hidden" name="id" value="${escape(ctx, item.id)}">
        <div class="detail-list">
          <div><span>Amount</span><strong>${formatMoney(item.amount)}</strong></div>
          <div><span>Current due date</span><strong>${formatDateDisplay(item.dueDate)}</strong></div>
          <div><span>Frequency</span><strong>${escape(ctx, item.frequency || "Monthly")}</strong></div>
          <div><span>Next due date</span><strong>${nextDue ? formatDateDisplay(nextDue) : "None (One-time)"}</strong></div>
        </div>
        <label class="form-field" style="margin-top:12px">Payment date<input name="paidDate" type="date" required value="${ctx.todayKey()}"></label>
        <label class="form-field" style="margin-top:10px">Payment method<select name="paymentMethod">${PAYMENT_METHODS.map(m => `<option value="${m}">${m}</option>`).join("")}</select></label>
        <label class="checkbox-field" style="margin-top:12px"><input type="checkbox" name="recordExpense" ${alreadyRecorded ? "" : "checked"}> Record as an actual expense transaction${alreadyRecorded ? " (warning: already recorded for this due date)" : ""}</label>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="close-modal">Cancel</button><button type="submit" class="button">Confirm payment</button></div>
      </form>`;
    } else if (type === "categories") {
      title = "Manage expense categories";
      const rows = cats.map(cat => {
        const isDefault = DEFAULT_CATEGORIES.includes(cat);
        const inUse = Core.isCategoryInUse(cat, data.transactions, data.budgets, data.recurring);
        const status = isDefault ? "Default" : inUse ? "In use" : "Custom";
        return `<div class="cat-manage-row">
          <div><strong>${escape(ctx, cat)}</strong> <span class="muted-copy">${status}</span></div>
          <div class="finance-row-actions">
            ${!isDefault ? `<button type="button" class="small-button" data-action="rename-category" data-category="${escape(ctx, cat)}">Rename</button>` : ""}
            ${!isDefault && !inUse ? `<button type="button" class="small-button danger" data-action="delete-category" data-category="${escape(ctx, cat)}">Delete</button>` : (!isDefault && inUse ? '<button type="button" class="small-button" disabled title="Used in existing transactions, budgets, or recurring payments">Protected</button>' : "")}
          </div>
        </div>`;
      }).join("");
      fields = `<form data-type="finance-add-category" class="cat-add-form"><input name="name" maxlength="40" required placeholder="New category name…"><button type="submit" class="button">Add</button></form>
        <div class="cat-manage-list">${rows}</div>
        <p class="muted-copy" style="margin-top:10px">Default categories and categories already used in transactions, budgets, or recurring payments are protected from deletion.</p>
        <div class="modal-actions"><button type="button" class="button" data-action="close-modal">Done</button></div>`;
    } else if (type === "rename-category" && item) {
      title = `Rename category "${escape(ctx, item.name)}"`;
      fields = `<form data-type="finance-rename-category"><input type="hidden" name="oldName" value="${escape(ctx, item.name)}">
        <label class="form-field">New category name<input name="newName" maxlength="40" required value="${escape(ctx, item.name)}"></label>
        <p class="muted-copy" style="margin-top:8px">Existing transactions, budgets and recurring payments using this category will be updated automatically.</p>
        <div class="modal-actions"><button type="button" class="button secondary" data-action="manage-categories">Cancel</button><button type="submit" class="button">Rename</button></div>
      </form>`;
    }

    ctx.showModal(title, fields, form => handleFormSubmit(ctx, form));
  }

  function handleFormSubmit(ctx, form) {
    const fd = new FormData(form);
    const type = form.dataset.type;
    const data = ctx.getFinanceData();

    const snapshot = {
      transactions: data.transactions.map(t => ({ ...t })),
      income: data.income.map(i => ({ ...i })),
      budgets: data.budgets.map(b => ({ ...b })),
      savings: data.savings.map(g => ({ ...g })),
      savingsContributions: data.savingsContributions.map(c => ({ ...c })),
      recurring: data.recurring.map(r => ({ ...r })),
      categories: data.categories.slice()
    };
    const rollback = () => Object.assign(data, snapshot);

    if (type === "finance-expense") {
      const amount = Core.roundMoney(fd.get("amount"));
      const date = String(fd.get("date") || "");
      const category = String(fd.get("category") || "Other").trim();
      if (!Number.isFinite(amount) || amount <= 0) { ctx.showToast("Enter a positive expense amount."); return; }
      if (!Core.validDateKey(date)) { ctx.showToast("Enter a valid transaction date."); return; }
      const id = String(fd.get("id") || "");
      const old = data.transactions.find(i => i.id === id);
      const entry = {
        id: old?.id || ctx.createId(),
        amount,
        category: category || "Other",
        date,
        paymentMethod: PAYMENT_METHODS.includes(fd.get("paymentMethod")) ? fd.get("paymentMethod") : "UPI",
        description: String(fd.get("description") || "").trim(),
        recurringId: old?.recurringId || null,
        recurringDueDate: old?.recurringDueDate || null,
        createdAt: old?.createdAt || Date.now()
      };
      data.transactions = old ? data.transactions.map(i => i.id === id ? entry : i) : [...data.transactions, entry];
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to save expense."); return; }
      ctx.closeModal(); ctx.showToast(old ? "Expense updated." : "Expense recorded."); ctx.renderPage();
    } else if (type === "finance-income") {
      const amount = Core.roundMoney(fd.get("amount"));
      const date = String(fd.get("date") || "");
      if (!Number.isFinite(amount) || amount <= 0) { ctx.showToast("Enter a positive income amount."); return; }
      if (!Core.validDateKey(date)) { ctx.showToast("Enter a valid transaction date."); return; }
      const id = String(fd.get("id") || "");
      const old = data.income.find(i => i.id === id);
      const entry = {
        id: old?.id || ctx.createId(),
        amount,
        source: String(fd.get("source") || "Other Income").trim(),
        date,
        description: String(fd.get("description") || "").trim(),
        createdAt: old?.createdAt || Date.now()
      };
      data.income = old ? data.income.map(i => i.id === id ? entry : i) : [...data.income, entry];
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to save income."); return; }
      ctx.closeModal(); ctx.showToast(old ? "Income updated." : "Income recorded."); ctx.renderPage();
    } else if (type === "finance-budget") {
      const amount = Core.roundMoney(fd.get("amount"));
      const month = String(fd.get("month") || "");
      const category = String(fd.get("category") || "Total budget").trim();
      if (!Number.isFinite(amount) || amount <= 0) { ctx.showToast("Enter a positive budget amount."); return; }
      if (!Core.validMonthKey(month)) { ctx.showToast("Choose a valid month."); return; }
      const id = String(fd.get("id") || "");
      const existingSame = data.budgets.find(b => b.month === month && b.category.toLowerCase() === category.toLowerCase() && b.id !== id);
      const targetId = id || existingSame?.id;
      const entry = { id: targetId || ctx.createId(), month, category, amount };
      data.budgets = targetId
        ? data.budgets.map(b => b.id === targetId ? entry : b).filter(b => b.id === targetId || !(b.month === month && b.category.toLowerCase() === category.toLowerCase()))
        : [...data.budgets, entry];
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to save budget."); return; }
      ctx.closeModal(); ctx.showToast(targetId ? "Budget updated." : "Budget saved."); ctx.renderPage();
    } else if (type === "finance-saving") {
      const title = String(fd.get("title") || "").trim();
      const target = Core.roundMoney(fd.get("target"));
      const deadline = String(fd.get("deadline") || "");
      if (!title) { ctx.showToast("Enter a savings goal name."); return; }
      if (!Number.isFinite(target) || target <= 0) { ctx.showToast("Enter a positive target amount."); return; }
      if (deadline && !Core.validDateKey(deadline)) { ctx.showToast("Enter a valid target date."); return; }
      const id = String(fd.get("id") || "");
      const old = data.savings.find(g => g.id === id);
      const entry = { id: old?.id || ctx.createId(), title, target, contributed: old?.contributed || 0, deadline };
      data.savings = old ? data.savings.map(g => g.id === id ? entry : g) : [...data.savings, entry];
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to save savings goal."); return; }
      ctx.closeModal(); ctx.showToast(old ? "Savings goal updated." : "Savings goal created."); ctx.renderPage();
    } else if (type === "finance-contribution") {
      const goalId = String(fd.get("goalId") || "");
      const goal = data.savings.find(g => g.id === goalId);
      const amount = Core.roundMoney(fd.get("amount"));
      const date = String(fd.get("date") || "");
      if (!goal || !Number.isFinite(amount) || amount <= 0) { ctx.showToast("Enter a positive contribution amount."); return; }
      if (!Core.validDateKey(date)) { ctx.showToast("Enter a valid contribution date."); return; }
      // If goal had legacy contributed amount without contribution log entries, convert it first so totals stay exact.
      const existingGoalContribs = data.savingsContributions.filter(c => c.goalId === goalId);
      if (!existingGoalContribs.length && goal.contributed > 0) {
        data.savingsContributions.push({ id: ctx.createId(), goalId, amount: Core.roundMoney(goal.contributed), date, note: "Previous saved balance", createdAt: Date.now() - 1 });
      }
      data.savingsContributions.push({ id: ctx.createId(), goalId, amount, date, note: String(fd.get("note") || "").trim(), createdAt: Date.now() });
      goal.contributed = Core.sumMoney(data.savingsContributions.filter(c => c.goalId === goalId).map(c => c.amount));
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to save contribution."); return; }
      ctx.closeModal(); ctx.showToast("Savings contribution recorded."); ctx.renderPage();
    } else if (type === "finance-recurring") {
      const title = String(fd.get("title") || "").trim();
      const amount = Core.roundMoney(fd.get("amount"));
      const dueDate = String(fd.get("dueDate") || "");
      if (!title) { ctx.showToast("Enter a payment title."); return; }
      if (!Number.isFinite(amount) || amount <= 0) { ctx.showToast("Enter a positive payment amount."); return; }
      if (!Core.validDateKey(dueDate)) { ctx.showToast("Enter a valid due date."); return; }
      const id = String(fd.get("id") || "");
      const old = data.recurring.find(r => r.id === id);
      const entry = {
        id: old?.id || ctx.createId(),
        title,
        amount,
        category: String(fd.get("category") || "Bills").trim(),
        frequency: FREQUENCIES.includes(fd.get("frequency")) ? fd.get("frequency") : "Monthly",
        dueDate,
        status: old?.status || "Due",
        description: String(fd.get("description") || "").trim(),
        lastPaidDueDate: old?.lastPaidDueDate || null
      };
      data.recurring = old ? data.recurring.map(r => r.id === id ? entry : r) : [...data.recurring, entry];
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to save recurring payment."); return; }
      ctx.closeModal(); ctx.showToast(old ? "Recurring payment updated." : "Recurring payment added."); ctx.renderPage();
    } else if (type === "finance-pay-recurring") {
      const id = String(fd.get("id") || "");
      const item = data.recurring.find(r => r.id === id);
      if (!item) return;
      const paidDate = String(fd.get("paidDate") || ctx.todayKey());
      if (!Core.validDateKey(paidDate)) { ctx.showToast("Enter a valid payment date."); return; }
      const recordExpense = fd.get("recordExpense") === "on";
      const dueBeforePay = item.dueDate;
      if (recordExpense) {
        const duplicate = data.transactions.some(t => t.recurringId === item.id && t.recurringDueDate === dueBeforePay);
        if (!duplicate) {
          data.transactions.push({
            id: ctx.createId(),
            amount: Core.roundMoney(item.amount),
            category: item.category || "Bills",
            date: paidDate,
            paymentMethod: PAYMENT_METHODS.includes(fd.get("paymentMethod")) ? fd.get("paymentMethod") : "Bank Transfer",
            description: `${item.title} (recurring payment)`,
            recurringId: item.id,
            recurringDueDate: dueBeforePay,
            createdAt: Date.now()
          });
        }
      }
      const nextDue = Core.nextRecurringDate(dueBeforePay, item.frequency || "Monthly");
      item.lastPaidDueDate = dueBeforePay;
      if (nextDue) {
        item.dueDate = nextDue;
        item.status = "Due";
      } else {
        item.status = "Paid";
      }
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to update recurring payment."); return; }
      ctx.closeModal();
      ctx.showToast(nextDue ? `Marked paid. Next due: ${formatDateDisplay(nextDue)}.` : "One-time payment marked paid.");
      ctx.renderPage();
    } else if (type === "finance-add-category") {
      const name = String(fd.get("name") || "").trim().replace(/\s+/g, " ");
      if (!name) { ctx.showToast("Enter a category name."); return; }
      if (allCategories(data).some(cat => cat.toLowerCase() === name.toLowerCase())) {
        ctx.showToast("That category already exists.");
        return;
      }
      data.categories.push(name);
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to save category."); return; }
      ctx.showToast(`Category "${name}" added.`);
      openModal(ctx, "categories");
      ctx.renderPage();
    } else if (type === "finance-rename-category") {
      const oldName = String(fd.get("oldName") || "");
      const newName = String(fd.get("newName") || "").trim().replace(/\s+/g, " ");
      if (!newName) { ctx.showToast("Enter a valid category name."); return; }
      if (oldName.toLowerCase() !== newName.toLowerCase() && allCategories(data).some(cat => cat.toLowerCase() === newName.toLowerCase())) {
        ctx.showToast("Another category already uses that name.");
        return;
      }
      data.categories = data.categories.map(cat => cat === oldName ? newName : cat);
      data.transactions.forEach(item => { if (item.category === oldName) item.category = newName; });
      data.budgets.forEach(item => { if (item.category === oldName) item.category = newName; });
      data.recurring.forEach(item => { if (item.category === oldName) item.category = newName; });
      if (!ctx.saveFinance()) { rollback(); ctx.showToast("Unable to rename category."); return; }
      ctx.showToast(`Renamed "${oldName}" to "${newName}".`);
      openModal(ctx, "categories");
      ctx.renderPage();
    }
  }

  function handleQuickExpenseSubmit(ctx, form) {
    const fd = new FormData(form);
    const data = ctx.getFinanceData();
    const amount = Core.roundMoney(fd.get("amount"));
    const date = String(fd.get("date") || "");
    if (!Number.isFinite(amount) || amount <= 0) { ctx.showToast("Enter a positive expense amount."); return; }
    if (!Core.validDateKey(date)) { ctx.showToast("Enter a valid date."); return; }
    data.transactions.push({
      id: ctx.createId(),
      amount,
      category: String(fd.get("category") || "Other").trim(),
      date,
      paymentMethod: PAYMENT_METHODS.includes(fd.get("paymentMethod")) ? fd.get("paymentMethod") : "UPI",
      description: String(fd.get("description") || "").trim(),
      recurringId: null,
      recurringDueDate: null,
      createdAt: Date.now()
    });
    if (!ctx.saveFinance()) { data.transactions.pop(); ctx.showToast("Unable to save expense."); return; }
    ctx.showToast("Expense added.");
    ctx.renderPage();
  }

  function exportCSV(ctx) {
    const data = ctx.getFinanceData();
    const ui = ctx.getFinanceUI();
    const items = filteredReportItems(data, ui);
    if (!items.length) { ctx.showToast("No transactions to export for the current filters."); return; }
    const header = ["Date", "Type", "Category / Source", "Payment Method", "Description", "Amount"];
    const lines = [
      header.map(Core.csvEscape).join(","),
      ...items.map(item => [
        item.date,
        item.type === "income" ? "Income" : "Expense",
        item.category,
        item.paymentMethod || "",
        item.description || "",
        Core.roundMoney(item.amount)
      ].map(Core.csvEscape).join(","))
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `workpilot-finance-${ctx.todayKey()}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    ctx.showToast(`Exported ${items.length} transactions to CSV.`);
  }

  function handleClick(ctx, target) {
    const disc = target.closest("[data-finance-disclosure] > summary");
    if (disc) {
      const details = disc.parentElement;
      const key = details.dataset.financeDisclosure;
      // State updates right after browser toggles <details>.open
      setTimeout(() => { ctx.getFinanceUI()[key] = details.open; }, 0);
      return false;
    }
    const tabBtn = target.closest("[data-finance-tab]");
    if (tabBtn) {
      ctx.getFinanceUI().tab = tabBtn.dataset.financeTab;
      ctx.renderPage();
      return true;
    }
    const repBtn = target.closest("[data-finance-report-view]");
    if (repBtn) {
      ctx.getFinanceUI().reportView = repBtn.dataset.financeReportView;
      ctx.renderPage();
      return true;
    }
    const actionBtn = target.closest("[data-action]");
    if (!actionBtn) return false;
    const action = actionBtn.dataset.action;
    const id = actionBtn.dataset.id;
    const data = ctx.getFinanceData();
    const ui = ctx.getFinanceUI();

    switch (action) {
      case "finance-month-prev": ui.month = Core.shiftMonthKey(ui.month, -1); ui.expenseStart = ""; ui.expenseEnd = ""; ui.incomeStart = ""; ui.incomeEnd = ""; ctx.renderPage(); return true;
      case "finance-month-next": ui.month = Core.shiftMonthKey(ui.month, 1); ui.expenseStart = ""; ui.expenseEnd = ""; ui.incomeStart = ""; ui.incomeEnd = ""; ctx.renderPage(); return true;
      case "finance-month-today": ui.month = Core.financeMonthKey(new Date()); ui.expenseStart = ""; ui.expenseEnd = ""; ui.incomeStart = ""; ui.incomeEnd = ""; ctx.renderPage(); return true;
      case "new-expense": openModal(ctx, "expense"); return true;
      case "view-expense": { const item = data.transactions.find(i => i.id === id); if (item) openModal(ctx, "expense-detail", item); return true; }
      case "edit-expense": { const item = data.transactions.find(i => i.id === id); if (item) openModal(ctx, "expense", item); return true; }
      case "new-income": openModal(ctx, "income"); return true;
      case "edit-income": { const item = data.income.find(i => i.id === id); if (item) openModal(ctx, "income", item); return true; }
      case "delete-finance-item": {
        const kind = actionBtn.dataset.kind;
        const list = kind === "income" ? data.income : data.transactions;
        const item = list.find(i => i.id === id);
        if (!item || !confirm(`Delete this ${kind === "income" ? "income" : "expense"} (${formatMoney(item.amount)})?`)) return true;
        if (kind === "income") data.income = list.filter(i => i.id !== id);
        else data.transactions = list.filter(i => i.id !== id);
        if (ctx.saveFinance()) { ctx.closeModal(); ctx.showToast("Entry deleted."); ctx.renderPage(); }
        return true;
      }
      case "reset-expense-filters":
        ui.expenseSearch = ""; ui.expenseCategory = "all"; ui.expensePayment = "all"; ui.expenseStart = ""; ui.expenseEnd = "";
        ctx.renderPage();
        return true;
      case "new-budget": openModal(ctx, "budget"); return true;
      case "edit-budget": { const item = data.budgets.find(i => i.id === id); if (item) openModal(ctx, "budget", item); return true; }
      case "delete-budget": {
        const item = data.budgets.find(i => i.id === id);
        if (!item || !confirm(`Delete budget "${item.category}" for ${monthLabel(item.month)}?`)) return true;
        data.budgets = data.budgets.filter(i => i.id !== id);
        if (ctx.saveFinance()) { ctx.showToast("Budget deleted."); ctx.renderPage(); }
        return true;
      }
      case "new-saving": openModal(ctx, "saving"); return true;
      case "edit-saving": { const item = data.savings.find(i => i.id === id); if (item) openModal(ctx, "saving", item); return true; }
      case "delete-saving": {
        const item = data.savings.find(i => i.id === id);
        if (!item || !confirm(`Delete savings goal "${item.title}" and its contribution history?`)) return true;
        data.savings = data.savings.filter(i => i.id !== id);
        data.savingsContributions = data.savingsContributions.filter(c => c.goalId !== id);
        if (ctx.saveFinance()) { ctx.showToast("Savings goal deleted."); ctx.renderPage(); }
        return true;
      }
      case "contribute-saving": { const item = data.savings.find(i => i.id === id); if (item) openModal(ctx, "saving-contribution", item); return true; }
      case "delete-contribution": {
        const contrib = data.savingsContributions.find(c => c.id === id);
        if (!contrib || !confirm(`Remove contribution of ${formatMoney(contrib.amount)}?`)) return true;
        data.savingsContributions = data.savingsContributions.filter(c => c.id !== id);
        const goal = data.savings.find(g => g.id === contrib.goalId);
        if (goal) goal.contributed = Core.sumMoney(data.savingsContributions.filter(c => c.goalId === goal.id).map(c => c.amount));
        if (ctx.saveFinance()) { ctx.showToast("Contribution removed."); ctx.renderPage(); }
        return true;
      }
      case "new-recurring": openModal(ctx, "recurring"); return true;
      case "edit-recurring": { const item = data.recurring.find(i => i.id === id); if (item) openModal(ctx, "recurring", item); return true; }
      case "pay-recurring": { const item = data.recurring.find(i => i.id === id); if (item) openModal(ctx, "pay-recurring", item); return true; }
      case "reopen-recurring": {
        const item = data.recurring.find(i => i.id === id);
        if (item) { item.status = "Due"; if (ctx.saveFinance()) { ctx.showToast("Marked as due."); ctx.renderPage(); } }
        return true;
      }
      case "delete-recurring": {
        const item = data.recurring.find(i => i.id === id);
        if (!item || !confirm(`Delete recurring payment "${item.title}"?`)) return true;
        data.recurring = data.recurring.filter(i => i.id !== id);
        if (ctx.saveFinance()) { ctx.showToast("Recurring payment deleted."); ctx.renderPage(); }
        return true;
      }
      case "manage-categories": openModal(ctx, "categories"); return true;
      case "rename-category": openModal(ctx, "rename-category", { name: actionBtn.dataset.category }); return true;
      case "delete-category": {
        const name = actionBtn.dataset.category;
        if (DEFAULT_CATEGORIES.includes(name) || Core.isCategoryInUse(name, data.transactions, data.budgets, data.recurring)) {
          ctx.showToast("This category is protected and cannot be deleted.");
          return true;
        }
        data.categories = data.categories.filter(cat => cat !== name);
        if (ctx.saveFinance()) { ctx.showToast(`Category "${name}" deleted.`); openModal(ctx, "categories"); ctx.renderPage(); }
        return true;
      }
      case "export-finance-csv": exportCSV(ctx); return true;
      default: return false;
    }
  }

  function handleChange(ctx, target) {
    if (target.matches("[data-finance-month-picker]")) {
      if (Core.validMonthKey(target.value)) {
        const ui = ctx.getFinanceUI();
        ui.month = target.value;
        ui.expenseStart = ""; ui.expenseEnd = ""; ui.incomeStart = ""; ui.incomeEnd = "";
        ctx.renderPage();
      }
      return true;
    }
    if (target.dataset.financeUi) {
      ctx.getFinanceUI()[target.dataset.financeUi] = target.value;
      ctx.renderPage();
      return true;
    }
    return false;
  }

  function handleInput(ctx, target) {
    if (target.dataset.financeUi && target.type === "search") {
      ctx.getFinanceUI()[target.dataset.financeUi] = target.value;
      ctx.renderPageDebounced();
      return true;
    }
    return false;
  }

  function handleSubmit(ctx, target) {
    if (target.id === "quick-expense-form") {
      handleQuickExpenseSubmit(ctx, target);
      return true;
    }
    return false;
  }

  globalThis.WorkPilotFinance = {
    DEFAULT_CATEGORIES,
    INCOME_SOURCES,
    PAYMENT_METHODS,
    FREQUENCIES,
    formatMoney,
    allCategories,
    totalSavedAllGoals,
    openExpenseModal: ctx => openModal(ctx, "expense"),
    renderPage,
    handleClick,
    handleChange,
    handleInput,
    handleSubmit
  };
})();
