export default {
    meta: {
        id: 'com.walkingfish.shopping_list',
        name: '存錢計畫',
        version: '2.0',
        description: '把想買的東西變成存錢目標，記住購買理由，把省下的消夜與娛樂錢存進願望裡。',
        author: 'The walking fish 步行魚',
        icon: 'fa-piggy-bank'
    },

    escapeHTML(str) {
        if (str === null || str === undefined) return '';
        return String(str).replace(/[&<>"']/g, function(match) {
            const escapeMap = {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            };
            return escapeMap[match];
        });
    },

    formatCurrency(amount) {
        const value = Number(amount) || 0;
        return new Intl.NumberFormat('zh-TW', {
            style: 'currency',
            currency: 'TWD',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(value).replace('NT$', '$');
    },

    today() {
        const now = new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    },

    init(context) {
        this.context = context;
        this.plans = this.loadPlans();
        context.ui.registerHomeWidget('com.walkingfish.shopping_list', (container) => this.renderWidget(container));
    },

    loadPlans() {
        const savedPlans = this.context.storage.getJSON('plans');
        if (Array.isArray(savedPlans)) {
            return savedPlans.map(plan => this.normalizePlan(plan));
        }

        const oldList = this.context.storage.getJSON('list') || [];
        if (Array.isArray(oldList) && oldList.length > 0) {
            const migrated = oldList
                .filter(item => item && item.name)
                .map(item => this.normalizePlan({
                    id: item.id || Date.now() + Math.random(),
                    name: item.name,
                    targetAmount: 0,
                    savedAmount: 0,
                    reason: '',
                    createdAt: item.createdAt || Date.now(),
                    completed: !!item.checked,
                    contributions: []
                }));
            this.context.storage.setJSON('plans', migrated);
            return migrated;
        }

        return [];
    },

    normalizePlan(plan) {
        return {
            id: plan.id || Date.now() + Math.random(),
            name: String(plan.name || '').trim(),
            targetAmount: Math.max(0, Number(plan.targetAmount) || 0),
            savedAmount: Math.max(0, Number(plan.savedAmount) || 0),
            reason: String(plan.reason || '').trim(),
            createdAt: plan.createdAt || Date.now(),
            completed: !!plan.completed,
            contributions: Array.isArray(plan.contributions) ? plan.contributions.map(entry => ({
                id: entry.id || Date.now() + Math.random(),
                amount: Math.max(0, Number(entry.amount) || 0),
                note: String(entry.note || '').trim(),
                date: entry.date || this.today()
            })) : []
        };
    },

    save() {
        this.context.storage.setJSON('plans', this.plans);
    },

    getActivePlans() {
        return this.plans.filter(plan => !plan.completed);
    },

    getProgress(plan) {
        if (!plan.targetAmount) return 0;
        return Math.min(100, Math.round((plan.savedAmount / plan.targetAmount) * 100));
    },

    getRemaining(plan) {
        return Math.max(0, plan.targetAmount - plan.savedAmount);
    },

    addPlan(name, targetAmount, reason) {
        const cleanName = String(name || '').trim();
        const amount = Number(targetAmount) || 0;
        const cleanReason = String(reason || '').trim();

        if (!cleanName || amount <= 0) {
            this.context.ui.showToast('請輸入想買的東西和價格', 'warning');
            return;
        }

        this.plans.unshift(this.normalizePlan({
            id: Date.now(),
            name: cleanName,
            targetAmount: amount,
            savedAmount: 0,
            reason: cleanReason,
            createdAt: Date.now(),
            completed: false,
            contributions: []
        }));
        this.save();
        this.renderWidget(this.container);
    },

    addContribution(id, amount, note) {
        const plan = this.plans.find(item => item.id === id);
        const value = Number(amount) || 0;
        if (!plan || value <= 0) {
            this.context.ui.showToast('請輸入要存入的金額', 'warning');
            return;
        }

        plan.savedAmount = Math.min(plan.targetAmount || plan.savedAmount + value, plan.savedAmount + value);
        plan.contributions.unshift({
            id: Date.now(),
            amount: value,
            note: String(note || '').trim(),
            date: this.today()
        });
        this.save();
        this.renderWidget(this.container);
        this.showPlanDetail(id);

        if (plan.targetAmount > 0 && plan.savedAmount >= plan.targetAmount) {
            this.context.ui.showToast(`「${plan.name}」存錢目標達成！`, 'success');
        } else {
            this.context.ui.showToast(`已替「${plan.name}」存入 ${this.formatCurrency(value)}`, 'success');
        }
    },

    async completePlan(id) {
        const plan = this.plans.find(item => item.id === id);
        if (!plan) return;

        const confirmed = await this.context.ui.showConfirm('完成存錢計畫', `要將「${plan.name}」標記完成，並開啟支出記錄嗎？`);
        if (!confirmed) return;

        plan.completed = true;
        this.save();
        this.renderWidget(this.container);
        document.getElementById('saving-plan-modal')?.remove();
        this.context.ui.openAddPage({
            type: 'expense',
            description: plan.name,
            amount: plan.targetAmount,
            category: 'shopping'
        });
    },

    deletePlan(id) {
        this.plans = this.plans.filter(item => item.id !== id);
        this.save();
        this.renderWidget(this.container);
        document.getElementById('saving-plan-modal')?.remove();
    },

    renderWidget(container) {
        this.container = container;
        const activePlans = this.getActivePlans();
        const totalTarget = activePlans.reduce((sum, plan) => sum + plan.targetAmount, 0);
        const totalSaved = activePlans.reduce((sum, plan) => sum + plan.savedAmount, 0);
        const overallProgress = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;

        container.innerHTML = `
            <div class="bg-white rounded-xl shadow-sm border border-wabi-border p-4">
                <div class="flex items-start justify-between gap-3 mb-3">
                    <div>
                        <h3 class="font-bold text-wabi-primary flex items-center gap-2">
                            <i class="fa-solid fa-piggy-bank"></i> 存錢計畫
                        </h3>
                        <p class="text-xs text-wabi-text-secondary mt-1">把省下的消夜、飲料、娛樂錢存進真正想買的東西。</p>
                    </div>
                    <span class="text-xs text-wabi-text-secondary bg-gray-100 px-2 py-1 rounded-full count-badge">${activePlans.length}</span>
                </div>

                ${activePlans.length > 0 ? `
                    <div class="bg-wabi-bg/60 rounded-lg p-3 mb-3">
                        <div class="flex items-center justify-between text-xs text-wabi-text-secondary mb-1">
                            <span>總進度</span>
                            <span>${this.formatCurrency(totalSaved)} / ${this.formatCurrency(totalTarget)}</span>
                        </div>
                        <div class="h-2 bg-gray-200 rounded-full overflow-hidden">
                            <div class="h-full bg-wabi-primary rounded-full" style="width: ${overallProgress}%"></div>
                        </div>
                    </div>
                ` : ''}

                <div class="grid grid-cols-1 sm:grid-cols-[1fr_8rem] gap-2 mb-2">
                    <input type="text" id="saving-name-input" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-wabi-primary transition-colors" placeholder="想買什麼？例如：降噪耳機">
                    <input type="number" id="saving-price-input" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-wabi-primary transition-colors" placeholder="價格">
                </div>
                <div class="flex gap-2 mb-3">
                    <input type="text" id="saving-reason-input" class="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:border-wabi-primary transition-colors" placeholder="為什麼想買？例如：通勤專心、少被噪音消耗">
                    <button id="saving-add-btn" class="bg-wabi-primary text-wabi-surface rounded-lg w-10 shrink-0 flex items-center justify-center hover:bg-opacity-90" title="新增存錢目標">
                        <i class="fa-solid fa-plus"></i>
                    </button>
                </div>

                <ul id="saving-plan-list" class="space-y-2 max-h-56 overflow-y-auto">
                    ${activePlans.length === 0 ? '<p class="text-xs text-center text-gray-400 py-3">還沒有存錢目標。先寫下一個真正想買的東西吧。</p>' : ''}
                </ul>
            </div>
        `;

        this.listEl = container.querySelector('#saving-plan-list');
        this.nameInputEl = container.querySelector('#saving-name-input');
        this.priceInputEl = container.querySelector('#saving-price-input');
        this.reasonInputEl = container.querySelector('#saving-reason-input');

        container.querySelector('#saving-add-btn').addEventListener('click', () => {
            this.addPlan(this.nameInputEl.value, this.priceInputEl.value, this.reasonInputEl.value);
        });

        [this.nameInputEl, this.priceInputEl, this.reasonInputEl].forEach(input => {
            input.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    this.addPlan(this.nameInputEl.value, this.priceInputEl.value, this.reasonInputEl.value);
                }
            });
        });

        this.renderList();
    },

    renderList() {
        if (!this.listEl) return;
        const activePlans = this.getActivePlans();

        this.listEl.innerHTML = activePlans.map(plan => {
            const progress = this.getProgress(plan);
            const remaining = this.getRemaining(plan);
            return `
                <li class="group p-3 hover:bg-gray-50 rounded-lg transition-colors border border-gray-100 cursor-pointer saving-plan-item" data-id="${plan.id}">
                    <div class="flex items-start justify-between gap-3">
                        <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-2">
                                <span class="font-medium text-sm text-gray-800 truncate">${this.escapeHTML(plan.name)}</span>
                                ${plan.reason ? '<i class="fa-solid fa-heart text-[10px] text-wabi-expense" title="有購買理由"></i>' : ''}
                            </div>
                            <div class="text-xs text-wabi-text-secondary mt-1">
                                已存 ${this.formatCurrency(plan.savedAmount)} · 還差 ${this.formatCurrency(remaining)}
                            </div>
                            <div class="h-2 bg-gray-200 rounded-full overflow-hidden mt-2">
                                <div class="h-full bg-wabi-accent rounded-full" style="width: ${progress}%"></div>
                            </div>
                        </div>
                        <div class="text-right shrink-0">
                            <div class="text-xs font-bold text-wabi-primary">${progress}%</div>
                            <button class="delete-saving-plan text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity px-2 mt-2" data-id="${plan.id}" title="刪除">
                                <i class="fa-solid fa-times"></i>
                            </button>
                        </div>
                    </div>
                </li>
            `;
        }).join('');

        this.listEl.querySelectorAll('.saving-plan-item').forEach(el => {
            el.addEventListener('click', () => {
                const id = parseInt(el.dataset.id, 10);
                this.showPlanDetail(id);
            });
        });

        this.listEl.querySelectorAll('.delete-saving-plan').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = parseInt(btn.dataset.id, 10);
                this.deletePlan(id);
            });
        });
    },

    showPlanDetail(id) {
        const plan = this.plans.find(item => item.id === id);
        if (!plan) return;

        document.getElementById('saving-plan-modal')?.remove();
        const progress = this.getProgress(plan);
        const remaining = this.getRemaining(plan);
        const modal = document.createElement('div');
        modal.id = 'saving-plan-modal';
        modal.className = 'fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-wabi-surface rounded-xl max-w-sm w-full shadow-xl overflow-hidden border border-wabi-border">
                <div class="p-5">
                    <div class="flex items-start justify-between gap-3 mb-4">
                        <div>
                            <p class="text-xs text-wabi-text-secondary">存錢目標</p>
                            <h3 class="text-xl font-bold text-wabi-primary">${this.escapeHTML(plan.name)}</h3>
                        </div>
                        <button id="saving-modal-close" class="text-wabi-text-secondary hover:text-wabi-primary p-1">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>

                    <div class="bg-wabi-bg rounded-lg p-3 mb-4">
                        <div class="flex items-center justify-between text-sm mb-2">
                            <span class="text-wabi-text-secondary">目前進度</span>
                            <span class="font-bold text-wabi-primary">${progress}%</span>
                        </div>
                        <div class="h-3 bg-gray-200 rounded-full overflow-hidden mb-2">
                            <div class="h-full bg-wabi-accent rounded-full" style="width: ${progress}%"></div>
                        </div>
                        <div class="flex items-center justify-between text-xs text-wabi-text-secondary">
                            <span>已存 ${this.formatCurrency(plan.savedAmount)}</span>
                            <span>目標 ${this.formatCurrency(plan.targetAmount)}</span>
                        </div>
                        <p class="text-xs text-wabi-text-secondary mt-2">還差 ${this.formatCurrency(remaining)}</p>
                    </div>

                    <div class="mb-4">
                        <p class="text-xs font-bold text-wabi-text-secondary mb-1">當初想買它的理由</p>
                        <div class="text-sm text-wabi-text-primary bg-white border border-wabi-border rounded-lg p-3 leading-relaxed">
                            ${plan.reason ? this.escapeHTML(plan.reason) : '還沒有寫理由。可以把它想成：下次想花消夜錢時，用這段話提醒自己。'}
                        </div>
                    </div>

                    <div class="space-y-2 mb-4">
                        <input type="number" id="saving-deposit-input" class="w-full text-sm border border-wabi-border rounded-lg px-3 py-2 outline-none focus:border-wabi-primary" placeholder="今天省下多少錢？">
                        <input type="text" id="saving-deposit-note" class="w-full text-sm border border-wabi-border rounded-lg px-3 py-2 outline-none focus:border-wabi-primary" placeholder="省下來源，例如：少吃消夜、少買飲料">
                    </div>

                    ${plan.contributions.length > 0 ? `
                        <div class="mb-4">
                            <p class="text-xs font-bold text-wabi-text-secondary mb-2">最近存入</p>
                            <div class="space-y-1 max-h-24 overflow-y-auto">
                                ${plan.contributions.slice(0, 5).map(entry => `
                                    <div class="flex items-center justify-between text-xs bg-wabi-bg rounded px-2 py-1">
                                        <span class="text-wabi-text-secondary truncate">${this.escapeHTML(entry.note || entry.date)}</span>
                                        <span class="font-medium text-wabi-income">${this.formatCurrency(entry.amount)}</span>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    ` : ''}
                </div>

                <div class="grid grid-cols-2 border-t border-wabi-border">
                    <button id="saving-deposit-btn" class="py-3 text-wabi-surface font-bold bg-wabi-primary hover:bg-opacity-90">
                        存進目標
                    </button>
                    <button id="saving-complete-btn" class="py-3 text-wabi-primary font-bold hover:bg-wabi-bg">
                        買到了
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        const close = () => modal.remove();
        modal.querySelector('#saving-modal-close').addEventListener('click', close);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        modal.querySelector('#saving-deposit-btn').addEventListener('click', () => {
            const amount = modal.querySelector('#saving-deposit-input').value;
            const note = modal.querySelector('#saving-deposit-note').value;
            close();
            this.addContribution(id, amount, note);
        });
        modal.querySelector('#saving-complete-btn').addEventListener('click', () => {
            this.completePlan(id);
        });
    }
};
