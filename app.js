(function() {
    "use strict";
    var LEADS = Array.isArray(window.LEADS) ? window.LEADS : [];
    var STORAGE_KEY = "brest-leads-v1";
    var MARKS_API = "/functions/v1/app/api/marks";
    var AUTHOR_KEY = "brest-leads-manager";
    var DIRTY_KEY = "brest-leads-dirty";
    var RING_C = 194.78;
    var STATUS = {
        new: {
            label: "Не звонил",
            short: "Новые",
            cls: "st-new",
            color: "#aab3c4"
        },
        noanswer: {
            label: "Не дозвонился",
            short: "Недозвон",
            cls: "st-noanswer",
            color: "#f5b84a"
        },
        callback: {
            label: "Перезвонить",
            short: "Перезвон",
            cls: "st-callback",
            color: "#a78bfa"
        },
        talk: {
            label: "Разговор",
            short: "Разговор",
            cls: "st-talk",
            color: "#6ea8fe"
        },
        interested: {
            label: "Интерес",
            short: "Интерес",
            cls: "st-interested",
            color: "#64d2a8"
        },
        refused: {
            label: "Отказ",
            short: "Отказ",
            cls: "st-refused",
            color: "#ff7a7a"
        }
    };
    var STATUS_ORDER = [ "new", "noanswer", "callback", "talk", "interested", "refused" ];
    var CALL_LABEL = {
        noanswer: "Не ответил",
        talk: "Разговор",
        interested: "Интерес",
        callback: "Перезвон",
        refused: "Отказ"
    };
    var PRIO_ORDER = {
        A: 0,
        B: 1,
        C: 2
    };
    var PRIO_TITLE = {
        A: "A — решение принимает владелец, можно писать напрямую",
        B: "B — нужен выход на профильного руководителя",
        C: "C — тендер, юрлицо, длинный цикл"
    };
    var SECTION_SHORT = {
        "ИТ, ТЕХНОПАРК, ЦИФРОВЫЕ КОМПАНИИ": "ИТ и технопарк",
        "РЕКЛАМА, МАРКЕТИНГ, DIGITAL": "Реклама и digital",
        "ЛОГИСТИКА И ТРАНСПОРТ": "Логистика",
        "МЕДИЦИНА, ОТЕЛИ, ТУРИЗМ": "Медицина, отели",
        "ЧАСТНОЕ ПРОИЗВОДСТВО И ТОРГОВЛЯ": "Производство и торговля",
        "СРЕДНИЙ И КРУПНЫЙ ЧАСТНЫЙ БИЗНЕС": "Средний и крупный бизнес",
        "УСЛУГИ ДЛЯ БИЗНЕСА": "Услуги для бизнеса",
        "ГОСУДАРСТВЕННЫЕ И КРУПНЫЕ": "Государственные и крупные"
    };
    var CAT_ORDER = [ "Машиностроение", "Производство", "Логистика", "Архивы", "Учёт и 1С", "Продажи", "ИТ и digital" ];
    var CAT_COLOR = {
        "Машиностроение": "#7aa2ff",
        "Производство": "#64d2a8",
        "Логистика": "#f5b84a",
        "Архивы": "#c4a3ff",
        "Учёт и 1С": "#ff9a6a",
        "Продажи": "#ff7ad0",
        "ИТ и digital": "#6ea8fe"
    };
    function classifyLead(lead) {
        var o = String(lead.offer || "").toLowerCase();
        var sec = String(lead.section || "").toUpperCase();
        var nm = String(lead.name || "").toLowerCase();
        if (o.indexOf("rag") !== -1 || o.indexOf("llm") !== -1 || o.indexOf("интеграции в чужие") !== -1 || o.indexOf("видеоаналитика") !== -1 || o.indexOf("ассистенты для врачей") !== -1) return "ИТ и digital";
        if (sec.indexOf("ИТ, ТЕХПАРК") !== -1 || sec.indexOf("РЕКЛАМА") !== -1) return "ИТ и digital";
        if (sec.indexOf("ЛОГИСТИКА") !== -1) {
            if (o.indexOf("запчаст") !== -1 || o.indexOf("карточки товаров") !== -1 || o.indexOf("подбор оборудования") !== -1) return "Продажи";
            return "Логистика";
        }
        if (sec.indexOf("МЕДИЦИНА") !== -1) return "Продажи";
        if (sec.indexOf("УСЛУГИ ДЛЯ БИЗНЕСА") !== -1) {
            if (/бух|аудит|налог|финанс|консалт|сметн|оценк/.test(nm + " " + o)) return "Учёт и 1С";
            return "Архивы";
        }
        if (/чертеж|гост|нормоконтрол|спецификац|трудо[её]мк/.test(o)) return "Машиностроение";
        if (o.indexOf("сметы и кп") !== -1 || o.indexOf("сметы,") !== -1 || o.indexOf("кп, сметы") !== -1) return "Производство";
        if (/раскро|прогноз производства|прогноз урожая|удои|рецептур|контроль качества на линии|подбор линии|техдокументация/.test(o)) return "Производство";
        if (/квитанц|прогноз платеж|прогноз расхода|бухгалт|учёт|учет|1с/.test(o)) return "Учёт и 1С";
        return "Продажи";
    }
    var REGION_ORDER = [ "Брестская область", "Витебская область", "Гомельская область", "Гродненская область", "Минская область", "Могилёвская область", "г. Минск" ];
    var PAGE = 120;
    var progress = loadProgress();
    var dirty = loadDirty();
    var flushTimers = {};
    var syncRetryTimer = null;
    var syncState = "idle";
    var syncAt = 0;
    var sections = [];
    var regions = [];
    var citiesByRegion = {};
    LEADS.forEach(function(l) {
        l.cat = classifyLead(l);
        if (sections.indexOf(l.section) === -1) sections.push(l.section);
        if (regions.indexOf(l.region) === -1) regions.push(l.region);
        if (!citiesByRegion[l.region]) citiesByRegion[l.region] = [];
        if (citiesByRegion[l.region].indexOf(l.city) === -1) citiesByRegion[l.region].push(l.city);
    });
    regions.sort(function(a, b) {
        var ia = REGION_ORDER.indexOf(a);
        var ib = REGION_ORDER.indexOf(b);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    regions.forEach(function(r) {
        citiesByRegion[r].sort(function(a, b) {
            return a.localeCompare(b, "ru");
        });
    });
    var leadById = {};
    LEADS.forEach(function(l) {
        leadById[l.id] = l;
    });
    var ui = {
        q: "",
        prios: new Set([ "A", "B", "C" ]),
        statuses: new Set(STATUS_ORDER.slice()),
        sections: new Set(sections.slice()),
        cats: new Set(CAT_ORDER.slice()),
        regions: new Set(regions.slice()),
        city: "",
        topOnly: false,
        phoneOnly: false,
        sort: "prio",
        limit: PAGE,
        activeId: null,
        sidebarOpen: false,
        call: {
            open: false,
            queue: [],
            idx: 0,
            done: false,
            doneCount: 0
        }
    };
    var filtered = [];
    var drawerToken = 0;
    var callToken = 0;
    var $ = function(sel, root) {
        return (root || document).querySelector(sel);
    };
    var $$ = function(sel, root) {
        return Array.prototype.slice.call((root || document).querySelectorAll(sel));
    };
    var els = {
        search: $("#search"),
        list: $("#list"),
        empty: $("#empty"),
        resultCount: $("#resultCount"),
        resultHint: $("#resultHint"),
        sort: $("#sort"),
        statusList: $("#statusList"),
        prioList: $("#prioList"),
        sectionList: $("#sectionList"),
        catList: $("#catList"),
        regionList: $("#regionList"),
        cityFilter: $("#cityFilter"),
        cityChips: $("#cityChips"),
        topOnly: $("#topOnly"),
        phoneOnly: $("#phoneOnly"),
        ringFg: $("#ringFg"),
        ringValue: $("#ringValue"),
        processed: $("#processedCount"),
        statTalk: $("#statTalk"),
        statInterested: $("#statInterested"),
        statRefused: $("#statRefused"),
        statLeft: $("#statLeft"),
        callCount: $("#callCount"),
        callBtn: $("#callBtn"),
        totalAll: $("#totalAll"),
        sourceCount: $("#sourceCount"),
        sourceCities: $("#sourceCities"),
        showMore: $("#showMore"),
        showMoreCount: $("#showMoreCount"),
        drawerRoot: $("#drawerRoot"),
        callRoot: $("#callRoot"),
        scrim: $("#scrim"),
        sidebar: $("#sidebar"),
        managerName: $("#managerName"),
        syncBadge: $("#syncBadge"),
        toast: $("#toast")
    };
    function esc(value) {
        return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }
    function icon(name) {
        return '<svg class="icon"><use href="#i-' + name + '"/></svg>';
    }
    function prioBadge(p) {
        var rank = (p || "").split("/")[0];
        return '<span class="prio prio--' + esc(rank) + '" title="' + esc(PRIO_TITLE[rank] || "") + '">' + esc(rank) + "</span>";
    }
    function sectionLabel(section) {
        return SECTION_SHORT[section] || section;
    }
    function digits(value) {
        return String(value || "").replace(/\D/g, "");
    }
    function telHref(phone) {
        var d = digits(phone);
        return "tel:" + (String(phone || "").trim().indexOf("+") === 0 ? "+" : "") + d;
    }
    function siteHref(site) {
        var s = String(site || "").trim();
        if (!s) return "";
        return /^https?:\/\//i.test(s) ? s : "https://" + s;
    }
    function mailHref(lead) {
        var subject = "ИИ-пилот для " + lead.short;
        return "mailto:" + lead.email + "?subject=" + encodeURIComponent(subject);
    }
    function leadActivity(lead) {
        return String(lead.description || "").split(/ИИ:/)[0].trim().replace(/[.\s]+$/, "");
    }
    function leadSummary(lead) {
        var parts = [ leadActivity(lead) ];
        if (lead.offer) parts.push(lead.offer);
        return parts.filter(Boolean).join(" · ");
    }
    function nowLabel(ts) {
        if (!ts) return "";
        try {
            return new Date(ts).toLocaleString("ru-RU", {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit"
            });
        } catch (e) {
            return "";
        }
    }
    function callbackLabel(value) {
        if (!value) return "";
        var d = new Date(value);
        if (isNaN(d.getTime())) return value;
        return d.toLocaleString("ru-RU", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit"
        });
    }
    function toLocalInput(date) {
        var pad = function(n) {
            return String(n).padStart(2, "0");
        };
        return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
    }
    function loadProgress() {
        try {
            var raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) return {};
            var parsed = JSON.parse(raw);
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch (e) {
            return {};
        }
    }
    function saveProgress() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
        } catch (e) {}
    }
    function loadDirty() {
        try {
            var parsed = JSON.parse(localStorage.getItem(DIRTY_KEY) || "{}");
            return parsed && typeof parsed === "object" ? parsed : {};
        } catch (e) {
            return {};
        }
    }
    function saveDirty() {
        try {
            localStorage.setItem(DIRTY_KEY, JSON.stringify(dirty));
        } catch (e) {}
    }
    function getAuthor() {
        try {
            return localStorage.getItem(AUTHOR_KEY) || "";
        } catch (e) {
            return "";
        }
    }
    function setAuthor(value) {
        try {
            localStorage.setItem(AUTHOR_KEY, value);
        } catch (e) {}
    }
    function syncText(state, at) {
        if (state === "loading") return "Синхронизация…";
        if (state === "pending") return "Сохраняем…";
        if (state === "offline") return "Офлайн · ждёт связи";
        if (state === "saved" && at) {
            return "Сохранено " + new Date(at).toLocaleTimeString("ru-RU", {
                hour: "2-digit",
                minute: "2-digit"
            });
        }
        return "Облако · общий доступ";
    }
    function setSync(state, at) {
        syncState = state;
        if (at) syncAt = at;
        if (!els.syncBadge) return;
        els.syncBadge.className = "sync-badge is-" + state;
        els.syncBadge.textContent = syncText(state, syncAt);
    }
    function markDirty(id) {
        dirty[id] = Date.now();
        saveDirty();
        setSync("pending");
        clearTimeout(flushTimers[id]);
        flushTimers[id] = setTimeout(function() {
            flushMark(id);
        }, 700);
    }
    function scheduleSyncRetry() {
        if (syncRetryTimer) return;
        syncRetryTimer = setTimeout(function() {
            syncRetryTimer = null;
            var ids = Object.keys(dirty);
            if (!ids.length) return;
            if (navigator.onLine === false) {
                scheduleSyncRetry();
                return;
            }
            ids.forEach(function(id) {
                flushMark(Number(id));
            });
        }, 8e3);
    }
    function flushMark(id) {
        clearTimeout(flushTimers[id]);
        if (!dirty[id]) return;
        var st = getState(id);
        var stamp = st.updated;
        fetch(MARKS_API, {
            method: "POST",
            headers: {
                "content-type": "application/json"
            },
            body: JSON.stringify({
                leadId: id,
                status: st.status,
                note: st.note,
                callback: st.callback,
                author: getAuthor().trim()
            }),
            keepalive: true
        }).then(function(res) {
            if (!res.ok) throw new Error("mark_save_failed");
            return res.json();
        }).then(function() {
            if (progress[id] && progress[id].updated === stamp) {
                delete dirty[id];
                saveDirty();
            }
            if (Object.keys(dirty).length) {
                setSync("pending");
                scheduleSyncRetry();
            } else {
                setSync("saved", Date.now());
            }
        }).catch(function() {
            setSync("offline");
            scheduleSyncRetry();
        });
    }
    function hydrateMarks(quiet) {
        if (!quiet) setSync("loading");
        return fetch(MARKS_API, {
            headers: {
                accept: "application/json"
            },
            cache: "no-store"
        }).then(function(res) {
            if (!res.ok) throw new Error("marks_unavailable");
            return res.json();
        }).then(function(data) {
            var list = data && Array.isArray(data.marks) ? data.marks : [];
            var seen = {};
            var changed = false;
            list.forEach(function(m) {
                var id = Number(m.lead_id);
                if (!leadById[id]) return;
                seen[id] = true;
                if (dirty[id]) return;
                var serverUpdated = Date.parse(m.updated_at) || 0;
                var local = progress[id];
                var localUpdated = local && local.updated || 0;
                if (!local || serverUpdated > localUpdated) {
                    progress[id] = {
                        status: STATUS[m.status] ? m.status : "new",
                        note: typeof m.note === "string" ? m.note : "",
                        callback: typeof m.callback === "string" ? m.callback : "",
                        updated: serverUpdated
                    };
                    changed = true;
                } else if (localUpdated > serverUpdated) {
                    dirty[id] = Date.now();
                    saveDirty();
                }
            });
            Object.keys(progress).forEach(function(key) {
                var id = Number(key);
                if (!leadById[id]) return;
                if (!seen[id] && !dirty[id] && (progress[key].updated || 0) > 0) {
                    dirty[id] = Date.now();
                    saveDirty();
                }
            });
            if (changed) {
                saveProgress();
                renderAll();
                if (ui.activeId != null) refreshDrawer();
            }
            if (!quiet) setSync("online", Date.now());
            if (Object.keys(dirty).length) scheduleSyncRetry();
        }).catch(function() {
            setSync("offline");
            scheduleSyncRetry();
        });
    }
    function getLead(id) {
        return leadById[id] || null;
    }
    function getState(id) {
        var s = progress[id] || {};
        return {
            status: STATUS[s.status] ? s.status : "new",
            note: typeof s.note === "string" ? s.note : "",
            callback: typeof s.callback === "string" ? s.callback : "",
            updated: s.updated || 0
        };
    }
    function putState(id, patch) {
        progress[id] = Object.assign(getState(id), patch, {
            updated: Date.now()
        });
        saveProgress();
        markDirty(id);
    }
    function toast(message) {
        els.toast.textContent = message;
        els.toast.classList.add("is-on");
        clearTimeout(toast._t);
        toast._t = setTimeout(function() {
            els.toast.classList.remove("is-on");
        }, 2200);
    }
    function copyText(text) {
        return new Promise(function(resolve) {
            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(text).then(function() {
                    resolve(true);
                }, function() {
                    resolve(fallbackCopy(text));
                });
            } else {
                resolve(fallbackCopy(text));
            }
        });
    }
    function fallbackCopy(text) {
        try {
            var ta = document.createElement("textarea");
            ta.value = text;
            ta.setAttribute("readonly", "");
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            var ok = document.execCommand("copy");
            ta.remove();
            return ok;
        } catch (e) {
            return false;
        }
    }
    function flashButton(btn) {
        if (!btn) return;
        btn.classList.add("is-copied");
        if (!btn.classList.contains("icon-btn")) {
            setTimeout(function() {
                if (btn.isConnected) btn.classList.remove("is-copied");
            }, 1400);
            return;
        }
        if (!btn.dataset.original) btn.dataset.original = btn.innerHTML;
        btn.innerHTML = icon("check");
        setTimeout(function() {
            if (!btn.isConnected) return;
            btn.classList.remove("is-copied");
            btn.innerHTML = btn.dataset.original;
        }, 1400);
    }
    function copyValue(value, label, btn) {
        copyText(value).then(function(ok) {
            if (ok) {
                toast(label + " скопирован");
                flashButton(btn);
            } else {
                toast("Не удалось скопировать — выделите вручную");
            }
        });
    }
    function globalCounts() {
        var c = {
            status: {},
            prio: {
                A: 0,
                B: 0,
                C: 0
            },
            section: {},
            cat: {},
            region: {},
            city: {}
        };
        STATUS_ORDER.forEach(function(s) {
            c.status[s] = 0;
        });
        sections.forEach(function(s) {
            c.section[s] = 0;
        });
        CAT_ORDER.forEach(function(k) {
            c.cat[k] = 0;
        });
        regions.forEach(function(r) {
            c.region[r] = 0;
        });
        LEADS.forEach(function(l) {
            c.status[getState(l.id).status] += 1;
            var rank = (l.priority || "").split("/")[0];
            if (c.prio[rank] === undefined) c.prio[rank] = 0;
            c.prio[rank] += 1;
            c.section[l.section] = (c.section[l.section] || 0) + 1;
            c.cat[l.cat] = (c.cat[l.cat] || 0) + 1;
            c.region[l.region] = (c.region[l.region] || 0) + 1;
            c.city[l.city] = (c.city[l.city] || 0) + 1;
        });
        return c;
    }
    function callablePool(pool) {
        return pool.filter(function(l) {
            var st = getState(l.id).status;
            return !!l.phone && st !== "interested" && st !== "refused";
        });
    }
    function sortLeads(a, b, mode) {
        if (mode === "id") return a.id - b.id;
        if (mode === "name") return a.name.localeCompare(b.name, "ru");
        if (mode === "city") {
            var ra = REGION_ORDER.indexOf(a.region);
            var rb = REGION_ORDER.indexOf(b.region);
            if (ra !== rb) return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
            var ca = a.city.localeCompare(b.city, "ru");
            if (ca !== 0) return ca;
        }
        if (mode === "status") {
            var sa = STATUS_ORDER.indexOf(getState(a.id).status);
            var sb = STATUS_ORDER.indexOf(getState(b.id).status);
            if (sa !== sb) return sa - sb;
        }
        if (mode === "updated") {
            var ua = getState(a.id).updated;
            var ub = getState(b.id).updated;
            if (ua !== ub) return ub - ua;
        }
        if (a.top !== b.top) return a.top ? -1 : 1;
        var pa = PRIO_ORDER[(a.priority || "").split("/")[0]] || 9;
        var pb = PRIO_ORDER[(b.priority || "").split("/")[0]] || 9;
        if (pa !== pb) return pa - pb;
        return a.id - b.id;
    }
    function computeFiltered() {
        var q = ui.q.trim().toLowerCase();
        var qDigits = digits(q);
        var arr = LEADS.filter(function(l) {
            var st = getState(l.id);
            if (!ui.prios.has((l.priority || "").split("/")[0])) return false;
            if (!ui.statuses.has(st.status)) return false;
            if (!ui.sections.has(l.section)) return false;
            if (!ui.cats.has(l.cat)) return false;
            if (!ui.regions.has(l.region)) return false;
            if (ui.city && l.city !== ui.city) return false;
            if (ui.topOnly && !l.top) return false;
            if (ui.phoneOnly && !l.phone) return false;
            if (q) {
                var phoneMatch = qDigits.length >= 3 && digits(l.phone).indexOf(qDigits) !== -1;
                if (!phoneMatch) {
                    var hay = [ l.name, l.short, l.email, l.phone, l.site, l.section, l.cat, l.city, l.region, l.description, l.offer, STATUS[st.status].label ].join(" ").toLowerCase();
                    if (hay.indexOf(q) === -1) return false;
                }
            }
            return true;
        });
        return arr.sort(function(a, b) {
            return sortLeads(a, b, ui.sort);
        });
    }
    function renderStats() {
        var counts = globalCounts();
        var total = LEADS.length || 1;
        var processed = LEADS.length - counts.status.new;
        var pct = Math.round(processed / total * 100);
        els.ringFg.style.strokeDashoffset = String(RING_C * (1 - processed / total));
        els.ringValue.textContent = pct + "%";
        els.processed.textContent = String(processed);
        els.statTalk.textContent = String(counts.status.talk + counts.status.callback);
        els.statInterested.textContent = String(counts.status.interested);
        els.statRefused.textContent = String(counts.status.refused);
        els.statLeft.textContent = String(callablePool(filtered).length);
        els.callCount.textContent = String(callablePool(filtered).length);
        els.callBtn.title = callablePool(filtered).length ? "Режим обзвона по текущей выборке: " + callablePool(filtered).length + " лидов" : "Нет лидов для обзвона в текущей выборке";
        if (els.totalAll) els.totalAll.textContent = String(LEADS.length);
        if (els.sourceCount) els.sourceCount.textContent = String(LEADS.length);
        if (els.sourceCities) {
            var cityCount = 0;
            Object.keys(counts.city).forEach(function(k) {
                if (k) cityCount += 1;
            });
            els.sourceCities.textContent = String(cityCount);
        }
    }
    function renderFilters() {
        var counts = globalCounts();
        els.statusList.innerHTML = STATUS_ORDER.map(function(key) {
            var meta = STATUS[key];
            var on = ui.statuses.has(key);
            return '<button type="button" class="filter-row' + (on ? "" : " is-off") + '" data-status-filter="' + key + '" aria-pressed="' + on + '">' + '<span class="dot" style="color:' + meta.color + '"></span>' + '<span class="filter-row__label">' + esc(meta.short) + "</span>" + '<span class="filter-row__count">' + counts.status[key] + "</span>" + "</button>";
        }).join("");
        els.prioList.innerHTML = [ "A", "B", "C" ].map(function(p) {
            var on = ui.prios.has(p);
            return '<button type="button" class="chip' + (on ? " is-on" : " is-off") + '" data-prio="' + p + '" aria-pressed="' + on + '" title="' + esc(PRIO_TITLE[p]) + '">' + p + " <span>" + counts.prio[p] + "</span></button>";
        }).join("");
        els.catList.innerHTML = CAT_ORDER.map(function(k) {
            var on = ui.cats.has(k);
            return '<button type="button" class="filter-row' + (on ? "" : " is-off") + '" data-cat="' + esc(k) + '" aria-pressed="' + on + '" title="' + esc(k) + '">' + '<span class="dot" style="color:' + CAT_COLOR[k] + '"></span>' + '<span class="filter-row__label">' + esc(k) + "</span>" + '<span class="filter-row__count">' + counts.cat[k] + "</span>" + "</button>";
        }).join("");
        els.sectionList.innerHTML = sections.map(function(s) {
            var on = ui.sections.has(s);
            return '<button type="button" class="filter-row' + (on ? "" : " is-off") + '" data-section="' + esc(s) + '" aria-pressed="' + on + '" title="' + esc(s) + '">' + '<span class="dot" style="color:rgba(255,255,255,.28)"></span>' + '<span class="filter-row__label">' + esc(sectionLabel(s)) + "</span>" + '<span class="filter-row__count">' + counts.section[s] + "</span>" + "</button>";
        }).join("");
        els.regionList.innerHTML = regions.map(function(r) {
            var on = ui.regions.has(r);
            var current = on && ui.regions.size === 1;
            return '<button type="button" class="filter-row' + (on ? "" : " is-off") + (current ? " is-current" : "") + '" data-region="' + esc(r) + '" aria-pressed="' + on + '" title="' + esc(r) + '">' + '<span class="dot" style="color:' + (current ? "var(--accent)" : "rgba(255,255,255,.28)") + '"></span>' + '<span class="filter-row__label">' + esc(r) + "</span>" + '<span class="filter-row__count">' + counts.region[r] + "</span>" + "</button>";
        }).join("");
        renderCitySelect(counts);
    }
    function activeRegion() {
        return ui.regions.size === 1 ? Array.from(ui.regions)[0] : "";
    }
    function renderCitySelect(counts) {
        var total = LEADS.length;
        var only = activeRegion();
        var html = "";
        if (only) {
            html += '<option value="">Все города · ' + (counts.region[only] || 0) + "</option>";
            (citiesByRegion[only] || []).forEach(function(city) {
                html += '<option value="' + esc(city) + '"' + (city === ui.city ? " selected" : "") + ">" + esc(city) + " · " + (counts.city[city] || 0) + "</option>";
            });
        } else {
            html += '<option value="">Все города · ' + total + "</option>";
            regions.forEach(function(r) {
                html += '<optgroup label="' + esc(r) + " · " + (counts.region[r] || 0) + '">';
                (citiesByRegion[r] || []).forEach(function(city) {
                    html += '<option value="' + esc(city) + '"' + (city === ui.city ? " selected" : "") + ">" + esc(city) + " · " + (counts.city[city] || 0) + "</option>";
                });
                html += "</optgroup>";
            });
        }
        els.cityFilter.innerHTML = html;
        els.cityFilter.value = ui.city || "";
        if (only) {
            var chips = '<button type="button" class="city-chip' + (ui.city ? "" : " is-on") + '" data-city="">Все · ' + (counts.region[only] || 0) + "</button>";
            (citiesByRegion[only] || []).forEach(function(city) {
                chips += '<button type="button" class="city-chip' + (city === ui.city ? " is-on" : "") + '" data-city="' + esc(city) + '">' + esc(city) + " <span>" + (counts.city[city] || 0) + "</span></button>";
            });
            els.cityChips.innerHTML = chips;
        } else {
            els.cityChips.innerHTML = '<p class="city-chips__hint">Выберите область в списке выше — города появятся здесь.</p>';
        }
    }
    function rowHTML(l) {
        var st = getState(l.id);
        var meta = STATUS[st.status];
        var activity = leadActivity(l);
        var desc = leadSummary(l);
        var tel = telHref(l.phone);
        return '<article class="lead' + (l.top ? " is-top" : "") + (ui.activeId === l.id ? " is-active" : "") + '" data-id="' + l.id + '" role="button" tabindex="0" aria-label="' + esc(l.name) + ' — открыть карточку">' + '<div class="lead__badge">' + '<span class="lead__no">' + String(l.id).padStart(2, "0") + "</span>" + '<span class="lead__top" title="ТОП-15">' + icon("star") + "</span>" + "</div>" + '<div class="lead__main">' + '<div class="lead__title">' + '<span class="lead__name">' + esc(l.name) + "</span>" + prioBadge(l.priority) + '<span class="lead__cat" style="--cat:' + (CAT_COLOR[l.cat] || "#8b93a5") + '">' + esc(l.cat) + "</span>" + '<span class="lead__city" title="' + esc(l.region) + '">' + esc(l.city) + "</span>" + (st.note ? '<span class="lead__flag" title="Есть заметка">' + icon("note") + "</span>" : "") + "</div>" + '<p class="lead__desc">' + esc(desc || activity) + "</p>" + "</div>" + '<div class="lead__contacts">' + (l.phone ? '<a class="phone-link" href="' + esc(tel) + '">' + icon("phone") + esc(l.phone) + "</a>" : '<span class="phone-link phone-link--none">' + icon("phone") + "нет телефона</span>") + '<div class="contact-sub">' + '<button type="button" class="contact-sub__item" data-action="copy-email" title="Скопировать e-mail">' + icon("mail") + "<span>" + esc(l.email) + "</span></button>" + (l.site ? '<a class="contact-sub__item" href="' + esc(siteHref(l.site)) + '" target="_blank" rel="noopener" title="Открыть сайт">' + icon("globe") + "<span>" + esc(l.site) + "</span></a>" : "") + "</div>" + "</div>" + '<div class="lead__status"><span class="status-chip ' + meta.cls + '"' + (st.callback ? ' title="Перезвонить: ' + esc(callbackLabel(st.callback)) + '"' : "") + '><span class="dot"></span>' + esc(meta.label) + "</span></div>" + '<div class="lead__arrow">' + icon("chevron") + "</div>" + "</article>";
    }
    function renderList() {
        filtered = computeFiltered();
        var visible = filtered.slice(0, ui.limit);
        els.list.innerHTML = visible.map(rowHTML).join("");
        els.empty.hidden = filtered.length > 0;
        els.resultCount.textContent = String(filtered.length);
        els.resultHint.textContent = "из " + LEADS.length;
        var rest = filtered.length - visible.length;
        if (els.showMore) {
            els.showMore.hidden = rest <= 0;
            if (rest > 0 && els.showMoreCount) els.showMoreCount.textContent = String(Math.min(PAGE, rest));
        }
        var applyCount = $("#applyCount");
        if (applyCount) applyCount.textContent = filtered.length;
        renderStats();
    }
    function renderAll() {
        renderFilters();
        renderList();
    }
    function drawerSequence() {
        var seq = filtered.length ? filtered : LEADS.slice().sort(function(a, b) {
            return sortLeads(a, b, "prio");
        });
        return seq;
    }
    function renderDrawer() {
        var lead = getLead(ui.activeId);
        if (!lead) {
            els.drawerRoot.innerHTML = "";
            return;
        }
        var st = getState(lead.id);
        var meta = STATUS[st.status];
        var seq = drawerSequence();
        var pos = seq.findIndex(function(x) {
            return x.id === lead.id;
        });
        if (pos === -1) {
            seq = LEADS.slice().sort(function(a, b) {
                return sortLeads(a, b, "prio");
            });
            pos = seq.findIndex(function(x) {
                return x.id === lead.id;
            });
        }
        var prev = pos > 0 ? seq[pos - 1] : null;
        var next = pos !== -1 && pos < seq.length - 1 ? seq[pos + 1] : null;
        var activity = leadActivity(lead);
        var tel = telHref(lead.phone);
        var statuses = STATUS_ORDER.map(function(key) {
            var m = STATUS[key];
            return '<button type="button" class="status-option' + (key === st.status ? " is-active" : "") + '" data-set-status="' + key + '" data-status="' + key + '">' + '<span class="dot"></span>' + esc(m.label) + "</button>";
        }).join("");
        els.drawerRoot.innerHTML = '<aside class="drawer is-open" id="drawer" role="dialog" aria-modal="true" aria-labelledby="drawerTitle">' + '<div class="drawer__head">' + '<div class="drawer__head-left">' + '<span class="drawer__num">№ ' + lead.id + "</span>" + '<span class="drawer__section" title="' + esc(lead.section) + '">' + esc(sectionLabel(lead.section)) + "</span>" + (lead.top ? '<span class="lead__flag" title="ТОП-15">' + icon("star") + "</span>" : "") + "</div>" + '<button type="button" class="drawer__close" data-close-drawer aria-label="Закрыть">' + icon("close") + "</button>" + "</div>" + '<div class="drawer__body" id="drawerBody">' + '<div class="drawer__title-row">' + '<h2 class="drawer__title" id="drawerTitle">' + esc(lead.name) + "</h2>" + prioBadge(lead.priority) + "</div>" + '<div class="drawer__meta">' + '<span class="drawer__meta-item drawer__meta-item--geo">' + '<span class="drawer__geo-city">' + esc(lead.city) + "</span>" + '<span class="drawer__geo-sep">·</span>' + '<span class="drawer__geo-region">' + esc(lead.region) + "</span>" + "</span>" + '<span class="drawer__meta-item">' + esc(activity || "Частная компания") + "</span>" + '<span class="drawer__meta-item drawer__meta-item--cat"><span class="cat-dot" style="background:' + (CAT_COLOR[lead.cat] || "#8b93a5") + '"></span>' + esc(lead.cat) + "</span>" + "</div>" + '<div class="offer-box">' + '<div class="offer-box__label">Что предложить</div>' + '<div class="offer-box__text">' + esc(lead.offer || "—") + "</div>" + (lead.note ? '<div class="offer-box__note">' + esc(lead.note) + "</div>" : "") + "</div>" + '<div class="contact-panel">' + '<div class="phone-row">' + (lead.phone ? '<a class="phone-big" href="' + esc(tel) + '">' + icon("phone") + esc(lead.phone) + "</a>" + '<div class="contact-line__actions">' + '<button type="button" class="icon-btn" data-copy-phone title="Скопировать телефон">' + icon("copy") + "</button>" + "</div>" : '<span class="phone-big phone-big--none">' + icon("phone") + "Телефон не указан в базе</span>") + "</div>" + (lead.phone ? '<a class="btn btn--accent btn--wide" href="' + esc(tel) + '">' + icon("phone") + "Позвонить</a>" : '<a class="btn btn--accent btn--wide" href="' + esc(mailHref(lead)) + '">' + icon("mail") + "Написать письмо</a>") + '<div class="contact-line">' + '<div class="contact-line__main">' + '<span class="contact-line__label">E-mail</span>' + '<span class="contact-line__value" title="' + esc(lead.email) + '">' + esc(lead.email) + "</span>" + "</div>" + '<div class="contact-line__actions">' + '<button type="button" class="icon-btn" data-copy-email title="Скопировать e-mail">' + icon("copy") + "</button>" + '<a class="icon-btn" href="' + esc(mailHref(lead)) + '" title="Написать письмо">' + icon("mailopen") + "</a>" + "</div>" + "</div>" + (lead.site ? '<div class="contact-line">' + '<div class="contact-line__main">' + '<span class="contact-line__label">Сайт</span>' + '<a class="contact-line__value" href="' + esc(siteHref(lead.site)) + '" target="_blank" rel="noopener">' + esc(lead.site) + "</a>" + "</div>" + '<div class="contact-line__actions">' + '<a class="icon-btn" href="' + esc(siteHref(lead.site)) + '" target="_blank" rel="noopener" title="Открыть сайт">' + icon("globe") + "</a>" + "</div>" + "</div>" : "") + "</div>" + '<div class="drawer-block">' + '<div class="drawer-block__head"><span class="drawer-block__title">Статус</span></div>' + '<div class="status-grid">' + statuses + "</div>" + "</div>" + '<div class="drawer-block">' + '<div class="drawer-block__head"><span class="drawer-block__title">Перезвонить</span><span class="saved-hint" data-saved-callback>Сохранено</span></div>' + '<div class="callback-row">' + '<input class="input" type="datetime-local" data-callback value="' + esc(st.callback) + '" aria-label="Дата и время повторного звонка">' + '<button type="button" class="btn btn--ghost btn--sm" data-callback-quick="2">через 2 дня</button>' + '<button type="button" class="btn btn--ghost btn--sm" data-callback-quick="7">через неделю</button>' + '<button type="button" class="btn btn--ghost btn--sm" data-callback-clear>убрать</button>' + "</div>" + "</div>" + '<div class="drawer-block">' + '<div class="drawer-block__head"><span class="drawer-block__title">Заметка</span><span class="saved-hint" data-saved-note>Сохранено</span></div>' + '<textarea class="textarea" data-note maxlength="2000" placeholder="Кому дозвонились, что ответили, когда вернуться…">' + esc(st.note) + "</textarea>" + "</div>" + "</div>" + '<div class="drawer__foot">' + '<button type="button" class="nav-btn nav-btn--prev" data-nav="prev"' + (prev ? "" : " disabled") + ">" + icon("chevron") + " Предыдущий</button>" + '<span class="drawer__pos">' + (pos === -1 ? "—" : pos + 1) + " / " + seq.length + "</span>" + '<button type="button" class="nav-btn" data-nav="next"' + (next ? "" : " disabled") + ">Следующий " + icon("chevron") + "</button>" + "</div>" + "</aside>";
    }
    function refreshDrawer() {
        if (ui.activeId == null) return;
        var body = $("#drawerBody");
        var scroll = body ? body.scrollTop : 0;
        renderDrawer();
        var nb = $("#drawerBody");
        if (nb) nb.scrollTop = scroll;
    }
    function openDrawer(id) {
        var wasOpen = ui.activeId != null && !!els.drawerRoot.querySelector(".drawer");
        drawerToken += 1;
        ui.activeId = id;
        $$(".lead.is-active").forEach(function(r) {
            r.classList.remove("is-active");
        });
        var row = els.list.querySelector('[data-id="' + id + '"]');
        if (row) row.classList.add("is-active");
        renderDrawer();
        showScrim(true);
        lockBody(true);
        var drawer = $("#drawer");
        if (drawer && !wasOpen) {
            drawer.classList.remove("is-open");
            void drawer.offsetWidth;
            requestAnimationFrame(function() {
                drawer.classList.add("is-open");
            });
        }
        var close = els.drawerRoot.querySelector(".drawer__close");
        if (close) close.focus({
            preventScroll: true
        });
    }
    function closeDrawer() {
        if (ui.activeId == null) return;
        var drawer = $("#drawer");
        var token = ++drawerToken;
        ui.activeId = null;
        $$(".lead.is-active").forEach(function(r) {
            r.classList.remove("is-active");
        });
        showScrim(ui.sidebarOpen);
        lockBody(false);
        if (drawer) {
            drawer.classList.remove("is-open");
            setTimeout(function() {
                if (token === drawerToken) els.drawerRoot.innerHTML = "";
            }, 320);
        } else {
            els.drawerRoot.innerHTML = "";
        }
    }
    function showScrim(on) {
        els.scrim.classList.toggle("is-on", !!on);
    }
    function lockBody(on) {
        document.body.classList.toggle("is-locked", !!on || ui.call.open);
    }
    function moveDrawer(dir) {
        var seq = drawerSequence();
        var pos = seq.findIndex(function(x) {
            return x.id === ui.activeId;
        });
        if (pos === -1) return;
        var target = seq[pos + dir];
        if (!target) return;
        openDrawer(target.id);
        var row = els.list.querySelector('[data-id="' + target.id + '"]');
        if (row) row.scrollIntoView({
            block: "nearest"
        });
    }
    function showSavedHint(selector) {
        var hint = $(selector, els.drawerRoot);
        if (!hint) return;
        hint.classList.add("is-on");
        clearTimeout(hint._t);
        hint._t = setTimeout(function() {
            hint.classList.remove("is-on");
        }, 1600);
    }
    function setStatus(id, status) {
        putState(id, {
            status: status
        });
        renderAll();
        refreshDrawer();
    }
    function flushNote() {
        var ta = els.drawerRoot.querySelector("[data-note]");
        if (!ta || ui.activeId == null) return;
        if (getState(ui.activeId).note !== ta.value) {
            putState(ui.activeId, {
                note: ta.value
            });
            renderList();
        }
    }
    function buildCallQueue() {
        var pool = computeFiltered();
        return callablePool(pool).sort(function(a, b) {
            return sortLeads(a, b, "prio");
        });
    }
    function openCall() {
        flushNote();
        var queue = buildCallQueue();
        if (!queue.length) {
            toast("В текущей выборке нет лидов для обзвона");
            return;
        }
        callToken += 1;
        ui.call = {
            open: true,
            queue: queue,
            idx: 0,
            done: false,
            doneCount: 0
        };
        renderCall();
        animateCallOverlay();
        lockBody(true);
    }
    function animateCallOverlay() {
        var overlay = $("#callOverlay");
        if (!overlay) return;
        overlay.classList.remove("is-open");
        void overlay.offsetWidth;
        requestAnimationFrame(function() {
            if (overlay.isConnected) overlay.classList.add("is-open");
        });
    }
    function closeCall() {
        if (!ui.call.open) return;
        var overlay = $("#callOverlay");
        var token = ++callToken;
        ui.call.open = false;
        lockBody(ui.activeId != null);
        if (overlay) {
            overlay.classList.remove("is-open");
            setTimeout(function() {
                if (token === callToken) els.callRoot.innerHTML = "";
            }, 240);
        } else {
            els.callRoot.innerHTML = "";
        }
    }
    function callLead() {
        return ui.call.queue[ui.call.idx] || null;
    }
    function renderCall() {
        if (!ui.call.open) {
            els.callRoot.innerHTML = "";
            return;
        }
        if (ui.call.done) {
            renderCallDone();
            return;
        }
        var lead = callLead();
        if (!lead) {
            ui.call.done = true;
            renderCallDone();
            return;
        }
        var st = getState(lead.id);
        var tel = telHref(lead.phone);
        var pct = Math.round((ui.call.idx + 1) / ui.call.queue.length * 100);
        els.callRoot.innerHTML = '<div class="call-overlay is-open" id="callOverlay">' + '<div class="call-card" role="dialog" aria-modal="true" aria-label="Режим обзвона">' + '<div class="call-head">' + '<div class="call-progress">' + '<div class="call-progress__meta"><span>Режим обзвона · по текущей выборке</span><b>' + (ui.call.idx + 1) + " / " + ui.call.queue.length + "</b></div>" + '<div class="call-progress__track"><div class="call-progress__bar" style="width:' + pct + '%"></div></div>' + "</div>" + '<button type="button" class="call-close" data-call-close aria-label="Закрыть режим обзвона">' + icon("close") + "</button>" + "</div>" + '<div class="call-badges">' + prioBadge(lead.priority) + (lead.top ? '<span class="status-chip st-noanswer" title="Первый эшелон">' + icon("star") + " ТОП-15</span>" : "") + '<span class="call-section">' + esc(sectionLabel(lead.section)) + "</span>" + '<span class="call-section call-section--geo" title="' + esc(lead.region) + '">' + esc(lead.city) + "</span>" + '<span class="status-chip ' + STATUS[st.status].cls + '"><span class="dot"></span>' + esc(STATUS[st.status].label) + "</span>" + "</div>" + '<h2 class="call-name">' + esc(lead.name) + "</h2>" + '<p class="call-offer"><b>Что предложить:</b> ' + esc(lead.offer) + "</p>" + '<div class="call-phone-block">' + '<div class="call-phone">' + '<span class="call-phone__label">Телефон</span>' + (lead.phone ? '<a class="call-phone__value" href="' + esc(tel) + '">' + esc(lead.phone) + "</a>" : '<span class="call-phone__value call-phone__value--none">не указан</span>') + "</div>" + (lead.phone ? '<a class="btn btn--accent" href="' + esc(tel) + '">' + icon("phone") + "Позвонить</a>" : "") + "</div>" + '<div class="call-actions">' + (lead.phone ? '<button type="button" class="btn btn--ghost" data-call-copy-phone>' + icon("copy") + "Скопировать номер</button>" : "") + '<button type="button" class="btn btn--ghost" data-call-copy-email>' + icon("mail") + "Скопировать e-mail</button>" + '<a class="btn btn--ghost" href="' + esc(mailHref(lead)) + '">' + icon("mailopen") + "Написать</a>" + (lead.site ? '<a class="btn btn--ghost" href="' + esc(siteHref(lead.site)) + '" target="_blank" rel="noopener">' + icon("globe") + "Сайт</a>" : "") + "</div>" + (st.note ? '<div class="offer-box"><div class="offer-box__label">Ваша заметка</div><div class="offer-box__text">' + esc(st.note) + "</div></div>" : "") + '<details class="call-script">' + "<summary>Шпаргалка для звонка</summary>" + "<ol>" + "<li>Здравствуйте! Меня зовут <b>[ваше имя]</b>, я разработчик ИИ-решений из Бреста.</li>" + "<li>Делаю быстрые ИИ-пилоты: " + esc(lead.offer) + ".</li>" + "<li>Могу за 2–3 дня показать демо на ваших примерах, без оплаты.</li>" + "<li>Подскажите, с кем можно обсудить 15 минут?</li>" + "</ol>" + "</details>" + '<div class="call-foot">' + '<div class="call-foot__label">Итог звонка</div>' + '<div class="call-status-grid">' + callStatusBtn("noanswer", "1") + callStatusBtn("talk", "2") + callStatusBtn("interested", "3") + callStatusBtn("callback", "4") + callStatusBtn("refused", "5") + "</div>" + '<button type="button" class="call-status call-status--skip" data-call-skip>Пропустить без статуса ' + icon("chevron") + " <kbd>N</kbd></button>" + "</div>" + "</div>" + "</div>";
    }
    function callStatusBtn(key, keycap) {
        var m = STATUS[key];
        return '<button type="button" class="call-status" data-call-status="' + key + '">' + '<span class="call-status__top"><span class="dot" style="color:' + m.color + '"></span>' + esc(CALL_LABEL[key] || m.label) + "<kbd>" + keycap + "</kbd></span>" + "</button>";
    }
    function renderCallDone() {
        var counts = globalCounts();
        els.callRoot.innerHTML = '<div class="call-overlay is-open" id="callOverlay">' + '<div class="call-card" role="dialog" aria-modal="true" aria-label="Обзвон завершён">' + '<div class="call-done">' + '<div class="call-done__icon">' + icon("check") + "</div>" + "<h2>Очередь обзвона пройдена</h2>" + "<p>За эту сессию обработано лидов: " + ui.call.doneCount + ". Интерес: " + counts.status.interested + " · Отказы: " + counts.status.refused + ".</p>" + '<div class="call-done__actions">' + '<button type="button" class="btn btn--accent" data-call-restart>Новая очередь</button>' + '<button type="button" class="btn btn--ghost" data-call-close>Закрыть</button>' + "</div>" + "</div>" + '<div class="call-head" style="margin:18px 0 0">' + '<div class="call-progress"><div class="call-progress__track"><div class="call-progress__bar" style="width:100%"></div></div></div>' + "</div>" + "</div>" + "</div>";
    }
    function callAdvance() {
        if (ui.call.idx < ui.call.queue.length - 1) {
            ui.call.idx += 1;
            renderCall();
        } else {
            ui.call.done = true;
            renderCallDone();
        }
    }
    function callSetStatus(status) {
        var lead = callLead();
        if (!lead) return;
        setStatus(lead.id, status);
        ui.call.doneCount += 1;
        callAdvance();
    }
    function restartCall() {
        var queue = buildCallQueue();
        if (!queue.length) {
            toast("Все лиды в выборке уже обработаны");
            return;
        }
        callToken += 1;
        ui.call = {
            open: true,
            queue: queue,
            idx: 0,
            done: false,
            doneCount: 0
        };
        renderCall();
    }
    function csvCell(value) {
        return '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"';
    }
    function exportCSV() {
        flushNote();
        filtered = computeFiltered();
        var header = [ "№", "Компания", "Область", "Город", "Телефон", "E-mail", "Сайт", "Раздел", "Категория", "Приоритет", "ТОП-15", "Статус", "Перезвонить", "Заметка", "Обновлено" ];
        var lines = [ header.map(csvCell).join(";") ];
        filtered.forEach(function(l) {
            var st = getState(l.id);
            lines.push([ l.id, l.name, l.region, l.city, l.phone, l.email, l.site, sectionLabel(l.section), l.cat, l.priority, l.top ? "да" : "", STATUS[st.status].label, st.callback ? callbackLabel(st.callback) : "", st.note, st.updated ? nowLabel(st.updated) : "" ].map(csvCell).join(";"));
        });
        var blob = new Blob([ "\ufeff" + lines.join("\r\n") ], {
            type: "text/csv;charset=utf-8"
        });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        var d = new Date;
        var stamp = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
        a.href = url;
        a.download = "leady-belarus-" + stamp + ".csv";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function() {
            URL.revokeObjectURL(url);
        }, 1e3);
        toast("CSV: " + filtered.length + " строк (текущая выборка)");
    }
    function bind() {
        if (els.managerName) {
            els.managerName.value = getAuthor();
            els.managerName.addEventListener("input", function() {
                setAuthor(els.managerName.value.trim());
            });
        }
        els.search.addEventListener("input", function() {
            ui.q = els.search.value;
            ui.limit = PAGE;
            renderList();
            renderFilters();
        });
        els.sort.addEventListener("change", function() {
            ui.sort = els.sort.value;
            ui.limit = PAGE;
            renderAll();
            if (ui.activeId != null) refreshDrawer();
        });
        els.topOnly.addEventListener("change", function() {
            ui.topOnly = els.topOnly.checked;
            ui.limit = PAGE;
            renderList();
        });
        els.phoneOnly.addEventListener("change", function() {
            ui.phoneOnly = els.phoneOnly.checked;
            ui.limit = PAGE;
            renderList();
        });
        els.statusList.addEventListener("click", function(e) {
            var btn = e.target.closest("[data-status-filter]");
            if (!btn) return;
            var key = btn.dataset.statusFilter;
            if (ui.statuses.has(key)) ui.statuses.delete(key); else ui.statuses.add(key);
            ui.limit = PAGE;
            renderAll();
        });
        els.prioList.addEventListener("click", function(e) {
            var btn = e.target.closest("[data-prio]");
            if (!btn) return;
            var key = btn.dataset.prio;
            if (ui.prios.has(key)) ui.prios.delete(key); else ui.prios.add(key);
            ui.limit = PAGE;
            renderAll();
        });
        els.sectionList.addEventListener("click", function(e) {
            var btn = e.target.closest("[data-section]");
            if (!btn) return;
            var key = btn.dataset.section;
            if (ui.sections.has(key)) ui.sections.delete(key); else ui.sections.add(key);
            ui.limit = PAGE;
            renderAll();
        });
        els.catList.addEventListener("click", function(e) {
            var btn = e.target.closest("[data-cat]");
            if (!btn) return;
            var key = btn.dataset.cat;
            if (ui.cats.has(key)) ui.cats.delete(key); else ui.cats.add(key);
            ui.limit = PAGE;
            renderAll();
        });
        els.regionList.addEventListener("click", function(e) {
            var btn = e.target.closest("[data-region]");
            if (!btn) return;
            var key = btn.dataset.region;
            var allRegions = ui.regions.size === regions.length;
            if (allRegions) {
                ui.regions = new Set([ key ]);
            } else if (ui.regions.size === 1 && ui.regions.has(key)) {
                ui.regions = new Set(regions.slice());
                ui.city = "";
            } else {
                ui.regions = new Set([ key ]);
            }
            if (ui.city) {
                var cityRegion = regions.find(function(r) {
                    return (citiesByRegion[r] || []).indexOf(ui.city) !== -1;
                });
                if (cityRegion && !ui.regions.has(cityRegion)) ui.city = "";
            }
            ui.limit = PAGE;
            renderAll();
        });
        els.cityFilter.addEventListener("change", function() {
            ui.city = els.cityFilter.value;
            if (ui.city) {
                var cityRegion = regions.find(function(r) {
                    return (citiesByRegion[r] || []).indexOf(ui.city) !== -1;
                });
                if (cityRegion) ui.regions = new Set([ cityRegion ]);
            }
            ui.limit = PAGE;
            renderAll();
        });
        els.cityChips.addEventListener("click", function(e) {
            var chip = e.target.closest("[data-city]");
            if (!chip) return;
            ui.city = chip.dataset.city;
            if (ui.city) {
                var cityRegion = regions.find(function(r) {
                    return (citiesByRegion[r] || []).indexOf(ui.city) !== -1;
                });
                if (cityRegion) ui.regions = new Set([ cityRegion ]);
            }
            ui.limit = PAGE;
            renderAll();
        });
        $$("[data-all]").forEach(function(btn) {
            btn.addEventListener("click", function() {
                var group = btn.dataset.all;
                if (group === "statuses") ui.statuses = new Set(STATUS_ORDER.slice());
                if (group === "sections") ui.sections = new Set(sections.slice());
                if (group === "cats") ui.cats = new Set(CAT_ORDER.slice());
                if (group === "regions") {
                    ui.regions = new Set(regions.slice());
                    ui.city = "";
                }
                ui.limit = PAGE;
                renderAll();
            });
        });
        $$("[data-city-reset]").forEach(function(btn) {
            btn.addEventListener("click", function() {
                ui.city = "";
                ui.limit = PAGE;
                renderAll();
            });
        });
        if (els.showMore) {
            els.showMore.addEventListener("click", function() {
                ui.limit += PAGE;
                renderList();
            });
        }
        $("#resetFilters").addEventListener("click", resetFilters);
        $("#emptyReset").addEventListener("click", resetFilters);
        var resetBtn = $("#resetProgress");
        var resetTimer = null;
        resetBtn.addEventListener("click", function() {
            if (!resetBtn.classList.contains("is-armed")) {
                resetBtn.classList.add("is-armed");
                resetBtn.textContent = "Сбросить у всех?";
                clearTimeout(resetTimer);
                resetTimer = setTimeout(function() {
                    resetBtn.classList.remove("is-armed");
                    resetBtn.textContent = "Сбросить прогресс";
                }, 3500);
                return;
            }
            clearTimeout(resetTimer);
            resetBtn.classList.remove("is-armed");
            resetBtn.textContent = "Сбросить прогресс";
            setSync("loading");
            fetch(MARKS_API + "/reset", {
                method: "POST",
                headers: {
                    "content-type": "application/json"
                },
                body: JSON.stringify({
                    author: getAuthor().trim()
                })
            }).then(function(res) {
                if (!res.ok) throw new Error("reset_failed");
                progress = {};
                dirty = {};
                saveProgress();
                saveDirty();
                renderAll();
                if (ui.activeId != null) refreshDrawer();
                setSync("saved", Date.now());
                toast("Прогресс сброшен у всех менеджеров");
            }).catch(function() {
                setSync("offline");
                toast("Не удалось сбросить: облако недоступно");
            });
        });
        els.list.addEventListener("click", function(e) {
            var copyBtn = e.target.closest('[data-action="copy-email"]');
            var row = e.target.closest(".lead");
            if (!row) return;
            if (copyBtn) {
                e.preventDefault();
                e.stopPropagation();
                var lead = getLead(Number(row.dataset.id));
                if (lead) copyValue(lead.email, "E-mail", copyBtn);
                return;
            }
            if (e.target.closest("a")) return;
            openDrawer(Number(row.dataset.id));
        });
        els.list.addEventListener("keydown", function(e) {
            if (e.key !== "Enter" && e.key !== " ") return;
            var row = e.target.closest(".lead");
            if (!row || e.target !== row) return;
            e.preventDefault();
            openDrawer(Number(row.dataset.id));
        });
        els.drawerRoot.addEventListener("click", function(e) {
            if (e.target.closest("[data-close-drawer]")) {
                closeDrawer();
                return;
            }
            var statusBtn = e.target.closest("[data-set-status]");
            if (statusBtn) {
                flushNote();
                setStatus(ui.activeId, statusBtn.dataset.setStatus);
                toast("Статус: " + STATUS[statusBtn.dataset.setStatus].label);
                return;
            }
            var nav = e.target.closest("[data-nav]");
            if (nav && !nav.disabled) {
                flushNote();
                moveDrawer(nav.dataset.nav === "next" ? 1 : -1);
                return;
            }
            if (e.target.closest("[data-copy-email]")) {
                var lead = getLead(ui.activeId);
                if (lead) copyValue(lead.email, "E-mail", e.target.closest("[data-copy-email]"));
                return;
            }
            if (e.target.closest("[data-copy-phone]")) {
                var lead2 = getLead(ui.activeId);
                if (lead2 && lead2.phone) copyValue(lead2.phone, "Телефон", e.target.closest("[data-copy-phone]"));
                return;
            }
            var quick = e.target.closest("[data-callback-quick]");
            if (quick) {
                var d = new Date;
                d.setDate(d.getDate() + Number(quick.dataset.callbackQuick));
                d.setHours(10, 0, 0, 0);
                var cur = getState(ui.activeId);
                var nextStatus = cur.status === "interested" || cur.status === "refused" ? cur.status : "callback";
                putState(ui.activeId, {
                    callback: toLocalInput(d),
                    status: nextStatus
                });
                renderAll();
                refreshDrawer();
                showSavedHint("[data-saved-callback]");
                return;
            }
            if (e.target.closest("[data-callback-clear]")) {
                putState(ui.activeId, {
                    callback: ""
                });
                renderList();
                refreshDrawer();
                showSavedHint("[data-saved-callback]");
            }
        });
        els.drawerRoot.addEventListener("input", function(e) {
            var ta = e.target.closest("[data-note]");
            if (!ta || ui.activeId == null) return;
            putState(ui.activeId, {
                note: ta.value
            });
            showSavedHint("[data-saved-note]");
            clearTimeout(bind._noteT);
            bind._noteT = setTimeout(function() {
                renderList();
            }, 500);
        });
        els.drawerRoot.addEventListener("change", function(e) {
            var input = e.target.closest("[data-callback]");
            if (!input || ui.activeId == null) return;
            var cur = getState(ui.activeId);
            var patch = {
                callback: input.value
            };
            if (input.value && cur.status !== "interested" && cur.status !== "refused") patch.status = "callback";
            putState(ui.activeId, patch);
            renderAll();
            refreshDrawer();
            showSavedHint("[data-saved-callback]");
        });
        els.scrim.addEventListener("click", function() {
            if (ui.activeId != null) closeDrawer();
            if (ui.sidebarOpen) closeSidebar();
        });
        $("#mobileFilters").addEventListener("click", openSidebar);
        $("#mobileFiltersClose").addEventListener("click", closeSidebar);
        $("#applyFilters").addEventListener("click", closeSidebar);
        $("#exportBtn").addEventListener("click", exportCSV);
        els.callBtn.addEventListener("click", openCall);
        els.callRoot.addEventListener("click", function(e) {
            if (e.target.closest("[data-call-close]")) {
                closeCall();
                return;
            }
            if (e.target.closest("[data-call-skip]")) {
                callAdvance();
                return;
            }
            if (e.target.closest("[data-call-restart]")) {
                restartCall();
                return;
            }
            var stBtn = e.target.closest("[data-call-status]");
            if (stBtn) {
                callSetStatus(stBtn.dataset.callStatus);
                return;
            }
            var lead = callLead();
            if (e.target.closest("[data-call-copy-phone]") && lead) {
                copyValue(lead.phone, "Телефон", null);
                return;
            }
            if (e.target.closest("[data-call-copy-email]") && lead) {
                copyValue(lead.email, "E-mail", null);
            }
        });
        document.addEventListener("keydown", function(e) {
            var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
            if (e.key === "Escape") {
                if (ui.call.open) {
                    closeCall();
                    return;
                }
                if (ui.sidebarOpen) {
                    closeSidebar();
                    return;
                }
                if (ui.activeId != null) {
                    closeDrawer();
                    return;
                }
            }
            if (ui.call.open && !ui.call.done && !typing) {
                var map = {
                    1: "noanswer",
                    2: "talk",
                    3: "interested",
                    4: "callback",
                    5: "refused"
                };
                if (map[e.key]) {
                    e.preventDefault();
                    callSetStatus(map[e.key]);
                    return;
                }
                if (e.key === "n" || e.key === "N" || e.key === "ArrowRight") {
                    e.preventDefault();
                    callAdvance();
                    return;
                }
            }
            if (e.key === "/" && !typing) {
                e.preventDefault();
                els.search.focus();
                els.search.select();
            }
        });
        window.addEventListener("resize", function() {
            if (window.innerWidth > 980 && ui.sidebarOpen) closeSidebar();
        });
    }
    function resetFilters() {
        ui.q = "";
        els.search.value = "";
        ui.prios = new Set([ "A", "B", "C" ]);
        ui.statuses = new Set(STATUS_ORDER.slice());
        ui.sections = new Set(sections.slice());
        ui.cats = new Set(CAT_ORDER.slice());
        ui.regions = new Set(regions.slice());
        ui.city = "";
        ui.topOnly = false;
        ui.phoneOnly = false;
        ui.limit = PAGE;
        els.topOnly.checked = false;
        els.phoneOnly.checked = false;
        renderAll();
        toast("Фильтры сброшены");
    }
    function openSidebar() {
        ui.sidebarOpen = true;
        els.sidebar.classList.add("is-open");
        showScrim(true);
        lockBody(true);
    }
    function closeSidebar() {
        ui.sidebarOpen = false;
        els.sidebar.classList.remove("is-open");
        showScrim(ui.activeId != null);
        lockBody(ui.activeId != null);
    }
    els.sort.value = ui.sort;
    bind();
    renderAll();
    hydrateMarks();
    setInterval(function() {
        if (document.visibilityState !== "visible") return;
        hydrateMarks(true);
    }, 45e3);
    window.addEventListener("online", function() {
        hydrateMarks(true);
    });
    document.addEventListener("visibilitychange", function() {
        if (document.visibilityState === "visible") hydrateMarks(true);
    });
    window.addEventListener("pagehide", function() {
        var ids = Object.keys(dirty);
        if (!ids.length || !navigator.sendBeacon) return;
        ids.forEach(function(id) {
            var st = getState(Number(id));
            var blob = new Blob([ JSON.stringify({
                leadId: Number(id),
                status: st.status,
                note: st.note,
                callback: st.callback,
                author: getAuthor().trim()
            }) ], {
                type: "application/json"
            });
            navigator.sendBeacon(MARKS_API, blob);
        });
    });
    window.addEventListener("storage", function(e) {
        if (e.key === DIRTY_KEY) {
            dirty = loadDirty();
            return;
        }
        if (e.key !== STORAGE_KEY) return;
        progress = loadProgress();
        renderAll();
        if (ui.activeId != null) refreshDrawer();
    });
})();
