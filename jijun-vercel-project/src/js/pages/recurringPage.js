import { formatCurrency, showToast, formatDateToString, escapeHTML, customConfirm } from '../utils.js';

export class RecurringPage {
    constructor(app) {
        this.app = app;
    }

    getFrequencyLabel(frequency, interval = 1) {
        const labels = {
            daily: '每日',
            weekly: '每週',
            monthly: '每月',
            yearly: '每年',
        };
        const label = labels[frequency] || '週期';
        return interval > 1 ? `每 ${interval} ${label.replace('每', '')}` : label;
    }

    getTypeLabel(type) {
        return type === 'income' ? '收入' : '支出';
    }

    async render() {

        this.app.appContainer.innerHTML = `
            <div class="page active p-4 pb-24 md:pb-8 max-w-3xl mx-auto">
                <!-- Header -->
                <div class="flex items-center justify-between mb-6">
                    <a href="#settings" class="text-wabi-text-secondary hover:text-wabi-primary">
                        <i class="fa-solid fa-chevron-left text-xl"></i>
                    </a>
                    <div class="text-center">
                        <h1 class="text-xl font-bold text-wabi-primary">每月固定支出</h1>
                        <p class="text-xs text-wabi-text-secondary mt-1">房租、訂閱、保費等固定項目會在到期日自動記帳</p>
                    </div>
                    <div class="w-6"></div> <!-- Placeholder for alignment -->
                </div>

                <!-- Recurring Transaction List -->
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                    <h3 class="text-lg font-bold text-wabi-primary">已設定項目</h3>
                    <button id="add-monthly-expense-btn" class="bg-wabi-primary text-wabi-surface rounded-lg px-4 py-2 font-bold text-sm flex items-center justify-center gap-2">
                        <i class="fa-solid fa-plus"></i>
                        新增每月固定支出
                    </button>
                </div>
                <button id="add-recurring-btn" class="w-full mb-4 text-sm text-wabi-primary border border-wabi-border rounded-lg py-2 hover:bg-wabi-surface transition-colors">
                    新增其他週期性收入/支出
                </button>
                <div id="recurring-list-container" class="space-y-2"></div>
            </div>
        `;
        this.setupRecurringPageListeners();
    }

    async setupRecurringPageListeners() {
        const pageElement = this.app.appContainer.querySelector('.page.active');
        if (!pageElement) return;

        const recurringTxs = (await this.app.dataService.getRecurringTransactions())
            .sort((a, b) => String(a.nextDueDate || '').localeCompare(String(b.nextDueDate || '')));
        const container = pageElement.querySelector('#recurring-list-container');
        container.innerHTML = '';

        if (recurringTxs.length === 0) {
            container.innerHTML = `
                <div class="text-center text-wabi-text-secondary py-10 bg-wabi-surface rounded-lg border border-dashed border-wabi-border">
                    <i class="fa-solid fa-calendar-days text-3xl mb-3 opacity-40"></i>
                    <p class="font-medium">尚未建立每月固定支出</p>
                    <p class="text-xs mt-1">新增後，App 啟動時會自動補上到期的記帳紀錄</p>
                </div>
            `;
            // Still need to set up the add button listener
        } else {
            for (const tx of recurringTxs) {
                const isIncome = tx.type === 'income';
                const badgeClass = isIncome ? 'bg-wabi-income/10 text-wabi-income' : 'bg-wabi-expense/10 text-wabi-expense';
                const txEl = document.createElement('div');
                txEl.className = 'flex items-center justify-between gap-3 bg-wabi-surface p-4 rounded-lg border border-wabi-border';
                txEl.innerHTML = `
                    <div class="min-w-0">
                        <div class="flex items-center gap-2 mb-1">
                            <span class="text-[11px] px-2 py-0.5 rounded-full ${badgeClass}">${this.getTypeLabel(tx.type)}</span>
                            <span class="text-[11px] px-2 py-0.5 rounded-full bg-wabi-primary/10 text-wabi-primary">${this.getFrequencyLabel(tx.frequency, tx.interval)}</span>
                        </div>
                        <p class="font-medium text-wabi-text-primary truncate">${escapeHTML(tx.description)}</p>
                        <p class="text-sm text-wabi-text-secondary">${formatCurrency(tx.amount)} · 下次入帳 ${tx.nextDueDate || '未設定'}</p>
                    </div>
                    <div class="flex gap-2 shrink-0">
                        <button class="edit-recurring-btn size-9 rounded-full hover:bg-wabi-bg" data-id="${tx.id}" aria-label="編輯"><i class="fa-solid fa-pen text-wabi-text-secondary"></i></button>
                        <button class="delete-recurring-btn size-9 rounded-full hover:bg-wabi-bg" data-id="${tx.id}" aria-label="刪除"><i class="fa-solid fa-trash-can text-wabi-expense"></i></button>
                    </div>
                `;
                container.appendChild(txEl);
            }
        }

        const addMonthlyExpenseBtn = pageElement.querySelector('#add-monthly-expense-btn');
        if (addMonthlyExpenseBtn) {
            addMonthlyExpenseBtn.addEventListener('click', async () => {
                await this.showRecurringTransactionModal(null, { type: 'expense', frequency: 'monthly', interval: 1 });
            });
        }

        const addBtn = pageElement.querySelector('#add-recurring-btn');
        if (addBtn) {
            addBtn.addEventListener('click', async () => {
                await this.showRecurringTransactionModal(null, { type: 'expense', frequency: 'monthly', interval: 1 });
            });
        }

        pageElement.querySelectorAll('.edit-recurring-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const txId = parseInt(e.currentTarget.dataset.id, 10);
                const tx = recurringTxs.find(t => t.id === txId);
                await this.showRecurringTransactionModal(tx);
            });
        });

        pageElement.querySelectorAll('.delete-recurring-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const txId = parseInt(e.currentTarget.dataset.id, 10);
                if (await customConfirm('確定要刪除此週期性交易嗎？')) {
                    await this.app.dataService.deleteRecurringTransaction(txId);
                    showToast('已刪除週期性交易');
                    this.render();
                }
            });
        });
    }

    async showRecurringTransactionModal(txToEdit = null, preset = {}) {
        const isEdit = !!txToEdit;
        const defaults = {
            type: txToEdit?.type || preset.type || 'expense',
            frequency: txToEdit?.frequency || preset.frequency || 'monthly',
            interval: txToEdit?.interval || preset.interval || 1,
            dueDate: txToEdit?.nextDueDate || txToEdit?.startDate || formatDateToString(new Date()),
            startDate: txToEdit?.startDate || formatDateToString(new Date()),
        };
        const modal = document.createElement('div');
        modal.id = 'recurring-tx-modal';
        modal.className = 'fixed inset-0 bg-black bg-opacity-50 z-50 flex items-center justify-center p-4';

        // Ensure accounts are loaded
        const advancedModeSetting = await this.app.dataService.getSetting('advancedAccountModeEnabled');
        const advancedModeEnabled = !!advancedModeSetting?.value;
        const accounts = advancedModeEnabled ? await this.app.dataService.getAccounts() : [];

        // Prepare category and account options
        const expenseCategories = this.app.categoryManager.getAllCategories('expense').map(c => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join('');
        const incomeCategories = this.app.categoryManager.getAllCategories('income').map(c => `<option value="${c.id}">${escapeHTML(c.name)}</option>`).join('');
        const accountOptions = advancedModeEnabled ? accounts.map(acc => `<option value="${acc.id}">${escapeHTML(acc.name)}</option>`).join('') : '';

        modal.innerHTML = `
            <div class="bg-wabi-bg rounded-lg max-w-sm w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
                <h3 class="text-lg font-bold text-wabi-primary">${isEdit ? '編輯' : '新增'}${defaults.type === 'expense' && defaults.frequency === 'monthly' ? '每月固定支出' : '週期性交易'}</h3>

                <div>
                    <label class="text-sm">描述</label>
                    <input type="text" id="recurring-desc" value="${txToEdit ? escapeHTML(txToEdit.description) : ''}" class="w-full mt-1 p-2 rounded-lg border-wabi-border bg-wabi-surface">
                </div>

                <div>
                    <label class="text-sm">金額</label>
                    <input type="number" id="recurring-amount" value="${txToEdit?.amount || ''}" class="w-full mt-1 p-2 rounded-lg border-wabi-border bg-wabi-surface">
                </div>

                <div>
                    <label class="text-sm">類型</label>
                    <div class="flex h-10 w-full items-center justify-center rounded-lg bg-gray-200/50 p-1 mt-1">
                        <button data-type="expense" class="recurring-type-btn flex-1 h-full rounded-md text-sm font-medium">支出</button>
                        <button data-type="income" class="recurring-type-btn flex-1 h-full rounded-md text-sm font-medium">收入</button>
                    </div>
                </div>

                <div>
                    <label class="text-sm">分類</label>
                    <select id="recurring-category" class="w-full mt-1 p-2 rounded-lg border-wabi-border bg-wabi-surface"></select>
                </div>

                ${advancedModeEnabled ? `
                <div>
                    <label class="text-sm">帳戶</label>
                    <select id="recurring-account" class="w-full mt-1 p-2 rounded-lg border-wabi-border bg-wabi-surface">${accountOptions}</select>
                </div>
                ` : ''}

                <div class="grid grid-cols-2 gap-4">
                    <div>
                        <label class="text-sm">頻率</label>
                        <select id="recurring-frequency" class="w-full mt-1 p-2 rounded-lg border-wabi-border bg-wabi-surface">
                            <option value="daily" ${defaults.frequency === 'daily' ? 'selected' : ''}>每日</option>
                            <option value="weekly" ${defaults.frequency === 'weekly' ? 'selected' : ''}>每週</option>
                            <option value="monthly" ${defaults.frequency === 'monthly' ? 'selected' : ''}>每月</option>
                            <option value="yearly" ${defaults.frequency === 'yearly' ? 'selected' : ''}>每年</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-sm">間隔</label>
                        <input type="number" id="recurring-interval" value="${defaults.interval}" min="1" class="w-full mt-1 p-2 rounded-lg border-wabi-border bg-wabi-surface">
                    </div>
                </div>

                <div>
                    <label class="text-sm">${isEdit ? '下次入帳日期' : '首次入帳日期'}</label>
                    <input type="date" id="recurring-due-date" value="${defaults.dueDate}" class="w-full mt-1 p-2 rounded-lg border-wabi-border bg-wabi-surface">
                </div>

                <!-- Skip Rules -->
                <div id="skip-rules-container" class="space-y-2 pt-2 hidden">
                    <label class="text-sm font-medium text-wabi-text-primary">略過規則 (可選)</label>
                    <!-- Weekly Skip -->
                    <div id="skip-weekly-controls" class="hidden">
                        <div class="grid grid-cols-4 gap-2 text-center">
                            ${['日', '一', '二', '三', '四', '五', '六'].map((day, i) => `
                                <label class="p-2 rounded-lg border border-wabi-border has-[:checked]:bg-wabi-accent has-[:checked]:border-wabi-primary">
                                    <input type="checkbox" name="skipDayOfWeek" value="${i}" class="sr-only">
                                    <span>${day}</span>
                                </label>
                            `).join('')}
                        </div>
                    </div>
                    <!-- Monthly Skip -->
                    <div id="skip-monthly-controls" class="hidden">
                        <label class="text-sm font-medium text-wabi-text-primary" for="skip-day-of-month-input">略過每月幾號:</label>
                        <input type="text" id="skip-day-of-month-input" placeholder="例如: 15, 31 (用逗號分隔)" class="w-full p-2 rounded-lg border-wabi-border bg-wabi-surface">
                    </div>
                    <!-- Yearly Skip -->
                    <div id="skip-yearly-controls" class="hidden">
                        <label class="text-sm font-medium text-wabi-text-primary" for="skip-month-of-year-input">略過每年幾月:</label>
                         <input type="text" id="skip-month-of-year-input" placeholder="例如: 7, 8 (用逗號分隔)" class="w-full p-2 rounded-lg border-wabi-border bg-wabi-surface">
                    </div>
                </div>

                <div class="flex gap-2 mt-6">
                    <button id="save-recurring-btn" class="flex-1 py-3 bg-wabi-accent text-wabi-primary font-bold rounded-lg">儲存</button>
                    <button id="cancel-recurring-btn" class="flex-1 py-3 bg-wabi-surface border border-wabi-border text-wabi-text-primary rounded-lg">取消</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const typeExpenseBtn = modal.querySelector('.recurring-type-btn[data-type="expense"]');
        const typeIncomeBtn = modal.querySelector('.recurring-type-btn[data-type="income"]');
        const categorySelect = modal.querySelector('#recurring-category');
        const frequencySelect = modal.querySelector('#recurring-frequency');
        let currentType = defaults.type;

        const skipRulesContainer = modal.querySelector('#skip-rules-container');
        const skipWeeklyControls = modal.querySelector('#skip-weekly-controls');
        const skipMonthlyControls = modal.querySelector('#skip-monthly-controls');
        const skipYearlyControls = modal.querySelector('#skip-yearly-controls');

        const updateSkipControls = () => {
            skipRulesContainer.classList.remove('hidden');
            skipWeeklyControls.classList.toggle('hidden', frequencySelect.value !== 'weekly');
            skipMonthlyControls.classList.toggle('hidden', frequencySelect.value !== 'monthly');
            skipYearlyControls.classList.toggle('hidden', frequencySelect.value !== 'yearly');
        };

        const updateCategoryOptions = () => {
            if (currentType === 'expense') {
                categorySelect.innerHTML = expenseCategories;
                typeExpenseBtn.classList.add('bg-wabi-expense', 'text-wabi-surface');
                typeIncomeBtn.classList.remove('bg-wabi-income', 'text-wabi-surface');
            } else {
                categorySelect.innerHTML = incomeCategories;
                typeIncomeBtn.classList.add('bg-wabi-income', 'text-wabi-surface');
                typeExpenseBtn.classList.remove('bg-wabi-expense', 'text-wabi-surface');
            }
        };

        updateCategoryOptions();
        updateSkipControls();

        if (txToEdit) {
            categorySelect.value = txToEdit.category;
            if (advancedModeEnabled) modal.querySelector('#recurring-account').value = txToEdit.accountId;
            frequencySelect.value = defaults.frequency;
            updateSkipControls();

            // Populate skip rules
            if (txToEdit.skipRules && Array.isArray(txToEdit.skipRules)) {
                txToEdit.skipRules.forEach(rule => {
                    const { type, values } = rule;
                    if (type === 'dayOfWeek') {
                        values.forEach(day => {
                            const checkbox = modal.querySelector(`input[name="skipDayOfWeek"][value="${day}"]`);
                            if (checkbox) checkbox.checked = true;
                        });
                    } else if (type === 'dayOfMonth') {
                        modal.querySelector('#skip-day-of-month-input').value = values.join(', ');
                    } else if (type === 'monthOfYear') {
                        // Convert 0-indexed month back to 1-indexed for display
                        modal.querySelector('#skip-month-of-year-input').value = values.map(m => m + 1).join(', ');
                    }
                });
            }
        }

        typeExpenseBtn.addEventListener('click', () => { currentType = 'expense'; updateCategoryOptions(); });
        typeIncomeBtn.addEventListener('click', () => { currentType = 'income'; updateCategoryOptions(); });
        frequencySelect.addEventListener('change', updateSkipControls);

        const closeModal = () => modal.remove();
        modal.querySelector('#cancel-recurring-btn').addEventListener('click', closeModal);
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

        modal.querySelector('#save-recurring-btn').addEventListener('click', async (event) => {
            const saveBtn = event.currentTarget;
            saveBtn.disabled = true;
            saveBtn.textContent = '儲存中...';

            const dueDate = modal.querySelector('#recurring-due-date').value;
            const frequency = frequencySelect.value;
            const data = {
                description: modal.querySelector('#recurring-desc').value,
                amount: parseFloat(modal.querySelector('#recurring-amount').value),
                type: currentType,
                category: categorySelect.value,
                accountId: advancedModeEnabled ? parseInt(modal.querySelector('#recurring-account').value, 10) : null,
                frequency,
                interval: parseInt(modal.querySelector('#recurring-interval').value, 10),
                startDate: isEdit ? defaults.startDate : dueDate,
                nextDueDate: dueDate,
                skipRules: [],
            };

            const weeklyValues = frequency === 'weekly'
                ? [...modal.querySelectorAll('input[name="skipDayOfWeek"]:checked')].map(cb => parseInt(cb.value, 10))
                : [];
            if (weeklyValues.length > 0) {
                data.skipRules.push({ type: 'dayOfWeek', values: weeklyValues });
            }

            const monthlyInput = frequency === 'monthly' ? modal.querySelector('#skip-day-of-month-input').value : '';
            const monthlyValues = monthlyInput.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n) && n >= 1 && n <= 31);
            if (monthlyValues.length > 0) {
                data.skipRules.push({ type: 'dayOfMonth', values: monthlyValues });
            }

            const yearlyInput = frequency === 'yearly' ? modal.querySelector('#skip-month-of-year-input').value : '';
            const yearlyValues = yearlyInput.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n) && n >= 1 && n <= 12);
            if (yearlyValues.length > 0) {
                // Convert to 0-indexed month for storage
                data.skipRules.push({ type: 'monthOfYear', values: yearlyValues.map(m => m - 1) });
            }

            if (data.skipRules.length === 0) {
                data.skipRules = null;
            }

            if (!data.description || !data.amount || data.amount <= 0 || !data.nextDueDate || !data.interval || data.interval <= 0) {
                showToast('請填寫所有必要欄位', 'error');
                saveBtn.disabled = false;
                saveBtn.textContent = '儲存';
                return;
            }

            let generatedCount = 0;
            if (isEdit) {
                await this.app.dataService.updateRecurringTransaction(txToEdit.id, { ...txToEdit, ...data });
                generatedCount = await this.app.processRecurringTransactions();
                showToast(generatedCount > 0 ? `固定支出設定已更新，已補上 ${generatedCount} 筆到期紀錄` : '固定支出設定已更新');
            } else {
                await this.app.dataService.addRecurringTransaction(data);
                generatedCount = await this.app.processRecurringTransactions();
                showToast(generatedCount > 0 ? `固定支出設定已新增，已補上 ${generatedCount} 筆到期紀錄` : '固定支出設定已新增');
            }
            this.render();
            closeModal();
        });
    }
}
