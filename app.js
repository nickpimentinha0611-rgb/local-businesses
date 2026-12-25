(function () {
  'use strict';

  var Analyzer = window.VitrineScout.Analyzer;
  var Data = window.VitrineScout.Data;

  var STORAGE_SAVED = 'vitrinescout_saved_v1';
  var STORAGE_OVERRIDES = 'vitrinescout_overrides_v1';

  var PIPELINE_STAGES = [
    { id: 'novo', label: 'Novo' },
    { id: 'verificado', label: 'Sem site confirmado' },
    { id: 'contatado', label: 'Mensagem enviada' },
    { id: 'negociando', label: 'Negociando' },
    { id: 'fechado', label: 'Fechado' },
    { id: 'descartado', label: 'Descartado' }
  ];

  var CHECKLIST_ITEMS = [
    { key: 'whatsappFlow', label: 'Atende ou fecha pedidos pelo WhatsApp' },
    { key: 'localAudience', label: 'Depende de clientes locais / bairro' },
    { key: 'hasPhotosReady', label: 'Já tem fotos prontas ou Instagram ativo' },
    { key: 'needsEcommerce', label: 'Precisa de e-commerce com pagamento online' },
    { key: 'needsInventory', label: 'Precisa de estoque em tempo real (ERP/PDV)' },
    { key: 'needsLogin', label: 'Precisa de área de login do cliente' },
    { key: 'isChain', label: 'É rede grande ou franquia' }
  ];

  var state = {
    activeTab: 'explorar',
    stores: [],
    filteredStores: [],
    loading: false,
    location: null,
    isDemoMode: true,
    filterStatus: 'all',
    filterOnlySimple: false,
    filterText: '',
    sortBy: 'opportunity',
    selectedId: null,
    activePitchTone: 'direto',
    funnelFilter: 'all',
    saved: loadJson(STORAGE_SAVED, {}),
    overrides: loadJson(STORAGE_OVERRIDES, {}),
    map: null,
    markersLayer: null,
    markersById: {}
  };

  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // Ignore storage quota errors
    }
  }

  function escapeHtml(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    var wrap = document.getElementById('toast-container');
    if (!wrap) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 2800);
  }

  function getStatusMeta(status) {
    if (status === 'none') {
      return { cls: 'badge-rose', label: 'Sem site', short: 'Sem site' };
    }
    if (status === 'social') {
      return { cls: 'badge-amber', label: 'Só rede social', short: 'Só social' };
    }
    return { cls: 'badge-sky', label: 'Com site', short: 'Com site' };
  }

  function getVerdictMeta(verdict) {
    if (verdict === 'simple') {
      return { cls: 'badge-emerald', scoreCls: 'score-simple', label: 'Site simples ideal' };
    }
    if (verdict === 'viable') {
      return { cls: 'badge-amber', scoreCls: 'score-viable', label: 'Institucional enxuto' };
    }
    return { cls: 'badge-slate', scoreCls: 'score-complex', label: 'Escopo complexo' };
  }

  function getStageLabel(stageId) {
    var found = PIPELINE_STAGES.find(function (s) { return s.id === stageId; });
    return found ? found.label : 'Novo';
  }

  function applyOverride(store) {
    var ov = state.overrides[store.id];
    var merged = Object.assign({}, store);
    if (ov && ov.status) {
      merged.status = ov.status;
      merged.manualVerified = true;
    }
    var customChecklist = ov && ov.checklist ? ov.checklist : undefined;
    merged.analysis = Analyzer.analyzeStore(merged, customChecklist);
    return merged;
  }

  function findStoreById(id) {
    var found = state.stores.find(function (s) { return s.id === id; });
    if (found) return found;
    if (state.saved[id]) return applyOverride(state.saved[id].store);
    return null;
  }

  function initSelects() {
    var catSelect = document.getElementById('search-category');
    catSelect.innerHTML = Data.CATEGORIES.map(function (c) {
      return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.label) + '</option>';
    }).join('');

    var profileSelect = document.getElementById('m-profile');
    var keys = Object.keys(Analyzer.CATEGORY_PROFILES);
    profileSelect.innerHTML = keys.map(function (key) {
      var p = Analyzer.CATEGORY_PROFILES[key];
      return '<option value="' + escapeHtml(key) + '"' + (key === 'barbearia' ? ' selected' : '') + '>' + escapeHtml(p.label) + '</option>';
    }).join('');
  }

  /* TABS */
  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach(function (panel) {
      panel.classList.toggle('active', panel.id === 'tab-' + tabId);
    });
    if (tabId === 'explorar' && state.map) {
      setTimeout(function () { state.map.invalidateSize(); }, 60);
    }
    if (tabId === 'analisar') {
      renderManualPreview();
    }
    if (tabId === 'funil') {
      renderFunnel();
    }
  }

  function setBanner(type, html) {
    var banner = document.getElementById('source-banner');
    if (!html) {
      banner.hidden = true;
      banner.innerHTML = '';
      return;
    }
    banner.hidden = false;
    banner.className = 'notice-banner ' + type;
    banner.innerHTML = html;
  }

  /* MAP */
  function initMap() {
    var container = document.getElementById('map-container');
    var fallback = document.getElementById('map-fallback');
    if (typeof window.L === 'undefined') {
      fallback.hidden = false;
      return;
    }
    fallback.hidden = true;
    state.map = window.L.map(container, {
      zoomControl: true,
      scrollWheelZoom: false
    }).setView([-23.5625, -46.685], 14);

    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(state.map);

    state.markersLayer = window.L.layerGroup().addTo(state.map);
  }

  function updateMapMarkers(shouldFitBounds) {
    if (!state.map || !state.markersLayer) return;
    state.markersLayer.clearLayers();
    state.markersById = {};
    var bounds = [];

    state.filteredStores.forEach(function (store) {
      if (!store.lat || !store.lon) return;
      var activeCls = state.selectedId === store.id ? ' active' : '';
      var icon = window.L.divIcon({
        className: 'custom-pin',
        html: '<div class="pin-dot ' + store.status + activeCls + '"></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9]
      });

      var statusMeta = getStatusMeta(store.status);
      var popupHtml =
        '<div style="font-family:Plus Jakarta Sans,sans-serif;min-width:170px">' +
          '<div style="font-weight:700;font-size:13px;margin-bottom:2px">' + escapeHtml(store.name) + '</div>' +
          '<div style="font-size:11.5px;color:#475569;margin-bottom:6px">' + escapeHtml(store.categoryLabel) + ' · ' + escapeHtml(statusMeta.short) + '</div>' +
          '<div style="font-size:11.5px;font-weight:700;color:#047857">Simplicidade: ' + store.analysis.score + '/100</div>' +
        '</div>';

      var marker = window.L.marker([store.lat, store.lon], { icon: icon })
        .bindPopup(popupHtml)
        .on('click', function () {
          openDrawer(store.id);
        });

      marker.addTo(state.markersLayer);
      state.markersById[store.id] = marker;
      bounds.push([store.lat, store.lon]);
    });

    if (shouldFitBounds !== false) {
      if (bounds.length) {
        state.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
      } else if (state.location) {
        state.map.setView([state.location.lat, state.location.lon], 14);
      }
    }
  }

  /* FILTER + RENDER */
  function computeFiltered() {
    var txt = state.filterText.trim().toLowerCase();
    var list = state.stores.filter(function (s) {
      if (state.filterStatus !== 'all' && s.status !== state.filterStatus) return false;
      if (state.filterOnlySimple && s.analysis.verdict !== 'simple') return false;
      if (txt) {
        var hay = (s.name + ' ' + s.categoryLabel + ' ' + (s.address || '') + ' ' + (s.analysis.profileLabel || '')).toLowerCase();
        if (hay.indexOf(txt) === -1) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (state.sortBy === 'simplicity') return b.analysis.score - a.analysis.score;
      if (state.sortBy === 'distance') {
        var da = a.distanceKm === null || a.distanceKm === undefined ? 999 : a.distanceKm;
        var db = b.distanceKm === null || b.distanceKm === undefined ? 999 : b.distanceKm;
        return da - db;
      }
      if (state.sortBy === 'name') return a.name.localeCompare(b.name, 'pt-BR');
      return b.analysis.opportunityScore - a.analysis.opportunityScore;
    });

    state.filteredStores = list;
  }

  function renderKpis() {
    var total = state.stores.length;
    var noneCount = state.stores.filter(function (s) { return s.status === 'none'; }).length;
    var socialCount = state.stores.filter(function (s) { return s.status === 'social'; }).length;
    var simpleOpp = state.stores.filter(function (s) {
      return (s.status === 'none' || s.status === 'social') && s.analysis.verdict === 'simple';
    }).length;

    document.getElementById('kpi-total').textContent = total;
    document.getElementById('kpi-none').textContent = noneCount;
    document.getElementById('kpi-social').textContent = socialCount;
    document.getElementById('kpi-simple').textContent = simpleOpp;
  }

  function updateFunnelBadge() {
    var count = Object.keys(state.saved).length;
    document.getElementById('funnel-badge').textContent = count;
  }

  function renderStoreCard(store) {
    var stMeta = getStatusMeta(store.status);
    var vMeta = getVerdictMeta(store.analysis.verdict);
    var isSaved = Boolean(state.saved[store.id]);
    var isSelected = state.selectedId === store.id;
    var distStr = store.distanceKm !== null && store.distanceKm !== undefined
      ? store.distanceKm.toFixed(1).replace('.', ',') + ' km'
      : '';

    var verifiedTag = store.manualVerified
      ? '<span class="badge badge-emerald">Verificado</span>'
      : '';
    var savedTag = isSaved
      ? '<span class="badge badge-slate">Salvo · ' + escapeHtml(getStageLabel(state.saved[store.id].stage)) + '</span>'
      : '';

    var googleUrl = Analyzer.buildGoogleSearchUrl(store);
    var mapsUrl = Analyzer.buildGoogleMapsUrl(store);

    return (
      '<article class="store-card' + (isSelected ? ' selected' : '') + '" data-store-id="' + escapeHtml(store.id) + '">' +
        '<div class="store-card-top">' +
          '<div class="store-main">' +
            '<div class="badge-row">' +
              '<span class="badge ' + stMeta.cls + '">' + escapeHtml(stMeta.label) + '</span>' +
              '<span class="badge ' + vMeta.cls + '">' + escapeHtml(vMeta.label) + '</span>' +
              verifiedTag + savedTag +
            '</div>' +
            '<h3 class="store-name">' + escapeHtml(store.name) + '</h3>' +
            '<div class="store-meta">' +
              '<span>' + escapeHtml(store.categoryLabel) + '</span>' +
              (store.address ? '<span>' + escapeHtml(store.address) + '</span>' : '') +
              (distStr ? '<span>' + escapeHtml(distStr) + '</span>' : '') +
              (store.phone ? '<span class="mono">' + escapeHtml(store.phone) + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="score-pill ' + vMeta.scoreCls + '" title="Índice de simplicidade para criar um site de divulgação">' +
            '<span class="score-num">' + store.analysis.score + '</span>' +
            '<span class="score-lbl">Simples</span>' +
          '</div>' +
        '</div>' +

        '<div class="store-verdict-line">' +
          '<span><strong>Sugestão:</strong> ' + escapeHtml(store.analysis.siteType) + '</span>' +
          '<span class="store-verdict-meta">' + escapeHtml(store.analysis.estimatedDays) + ' · ' + escapeHtml(store.analysis.priceRange) + '</span>' +
        '</div>' +

        '<div class="store-actions">' +
          '<div class="store-actions-left">' +
            '<button type="button" class="btn btn-primary btn-xs" data-action="open" data-id="' + escapeHtml(store.id) + '">Ver diagnóstico</button>' +
            '<a class="btn btn-outline btn-xs" href="' + escapeHtml(googleUrl) + '" target="_blank" rel="noopener" data-stop="1">Confirmar no Google</a>' +
            '<a class="btn btn-ghost btn-xs" href="' + escapeHtml(mapsUrl) + '" target="_blank" rel="noopener" data-stop="1">Maps</a>' +
          '</div>' +
          '<div class="store-actions-right">' +
            '<button type="button" class="btn btn-ghost btn-xs" data-action="toggle-save" data-id="' + escapeHtml(store.id) + '">' +
              (isSaved ? 'No funil ✓' : '+ Salvar') +
            '</button>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function renderResults(fitMap) {
    renderKpis();
    computeFiltered();

    var meta = document.getElementById('results-meta');
    var listEl = document.getElementById('store-list');

    if (state.loading) {
      meta.textContent = '';
      listEl.innerHTML =
        '<div class="state-card">' +
          '<div class="spinner"></div>' +
          '<h3>Buscando lojas reais na região...</h3>' +
          '<p>Consultando estabelecimentos no OpenStreetMap e analisando quais não têm site próprio.</p>' +
        '</div>';
      return;
    }

    if (!state.stores.length) {
      meta.textContent = '';
      listEl.innerHTML =
        '<div class="state-card">' +
          '<h3>Nenhuma loja encontrada nessa busca</h3>' +
          '<p>Tente aumentar o raio (ex.: 4 km ou 7 km), selecionar "Todas as lojas e comércios" ou pesquisar um bairro vizinho.</p>' +
          '<button type="button" class="btn btn-outline btn-sm" id="btn-empty-demo">Carregar exemplos prontos</button>' +
        '</div>';
      var emptyBtn = document.getElementById('btn-empty-demo');
      if (emptyBtn) emptyBtn.addEventListener('click', loadDemoData);
      updateMapMarkers(fitMap);
      return;
    }

    meta.innerHTML =
      '<span>Mostrando <strong>' + state.filteredStores.length + '</strong> de ' + state.stores.length + ' lojas</span>' +
      (state.isDemoMode ? '<span class="badge badge-slate">Modo demonstração</span>' : '<span class="badge badge-sky">Dados reais · OpenStreetMap</span>');

    if (!state.filteredStores.length) {
      listEl.innerHTML =
        '<div class="state-card">' +
          '<h3>Nenhum resultado para os filtros ativos</h3>' +
          '<p>Limpe o texto de busca ou troque o filtro de status para ver todas as lojas.</p>' +
        '</div>';
      updateMapMarkers(fitMap);
      return;
    }

    listEl.innerHTML = state.filteredStores.map(renderStoreCard).join('');
    updateMapMarkers(fitMap);
  }

  /* SEARCH */
  function loadDemoData() {
    state.isDemoMode = true;
    state.loading = false;
    state.location = { lat: -23.5625, lon: -46.685, city: 'São Paulo' };
    state.stores = Data.getDemoStores().map(applyOverride);
    setBanner(
      'info',
      '<span><strong>Modo demonstração ativo:</strong> exibindo 10 lojas de exemplo em Pinheiros, SP para você testar os filtros, o diagnóstico de site simples e o gerador de mensagem.</span>' +
      '<span>Clique em <strong>Buscar lojas</strong> para consultar comércios reais em qualquer cidade.</span>'
    );
    renderResults();
  }

  async function executeSearch(evt) {
    if (evt) evt.preventDefault();
    var query = document.getElementById('search-query').value.trim();
    var categoryId = document.getElementById('search-category').value;
    var radiusKm = document.getElementById('search-radius').value;
    if (!query) return;

    var btn = document.getElementById('btn-search');
    btn.disabled = true;
    state.loading = true;
    state.selectedId = null;
    closeDrawer();
    setBanner('', '');
    renderResults();

    try {
      var res = await Data.searchOpenStreetMap({ query: query, categoryId: categoryId, radiusKm: radiusKm });
      state.isDemoMode = false;
      state.location = res.location;
      state.stores = res.stores.map(applyOverride);
      state.loading = false;

      if (state.stores.length) {
        var opps = state.stores.filter(function (s) {
          return (s.status === 'none' || s.status === 'social') && s.analysis.verdict === 'simple';
        }).length;
        setBanner(
          'success',
          '<span><strong>Busca concluída em ' + escapeHtml(res.location.city) + ':</strong> ' +
          state.stores.length + ' comércios reais encontrados, sendo <strong>' + opps +
          '</strong> boas oportunidades de site simples sem site próprio cadastrado.</span>'
        );
      } else {
        setBanner(
          'warn',
          '<span>Não encontramos lojas cadastradas com esse filtro em ' + escapeHtml(res.location.city) + '. Tente aumentar o raio ou trocar o tipo de loja.</span>'
        );
      }
      renderResults();
    } catch (err) {
      state.loading = false;
      setBanner(
        'warn',
        '<span><strong>Não foi possível consultar o OpenStreetMap agora:</strong> ' + escapeHtml(err.message || 'verifique sua conexão') + '.</span>' +
        '<button type="button" class="btn btn-outline btn-xs" id="btn-fallback-demo">Carregar exemplos</button>'
      );
      var fb = document.getElementById('btn-fallback-demo');
      if (fb) fb.addEventListener('click', loadDemoData);
      renderResults();
    } finally {
      btn.disabled = false;
    }
  }

  /* SHARED DIAGNOSTIC BLOCK */
  function renderDiagnosticHtml(analysis) {
    var signalsHtml = analysis.signals.map(function (sig) {
      var icon = sig.status === 'good' ? '✓' : (sig.status === 'warn' ? '!' : '×');
      return (
        '<li>' +
          '<span class="sig-icon ' + sig.status + '">' + icon + '</span>' +
          '<div><strong>' + escapeHtml(sig.label) + '</strong><br><span class="muted">' + escapeHtml(sig.detail) + '</span></div>' +
        '</li>'
      );
    }).join('');

    var sectionsHtml = analysis.sections.map(function (sec) {
      return '<li>' + escapeHtml(sec) + '</li>';
    }).join('');

    var stackHtml = analysis.stack.map(function (st) {
      return '<span class="tag">' + escapeHtml(st) + '</span>';
    }).join('');

    return (
      '<div class="verdict-box ' + analysis.verdict + '">' +
        '<div class="verdict-top">' +
          '<h3>' + escapeHtml(analysis.verdictLabel) + '</h3>' +
          '<span class="verdict-score">' + analysis.score + '/100</span>' +
        '</div>' +
        '<div class="progress-track"><div class="progress-fill ' + analysis.verdict + '" style="width:' + analysis.score + '%"></div></div>' +
        '<p>' + escapeHtml(analysis.verdictSummary) + '</p>' +
      '</div>' +

      '<div class="spec-grid">' +
        '<div class="spec-item"><small>Formato sugerido</small><strong>' + escapeHtml(analysis.siteType) + '</strong></div>' +
        '<div class="spec-item"><small>Nicho identificado</small><strong>' + escapeHtml(analysis.profileLabel) + '</strong></div>' +
        '<div class="spec-item"><small>Prazo estimado</small><strong class="mono">' + escapeHtml(analysis.estimatedDays) + '</strong></div>' +
        '<div class="spec-item"><small>Faixa de preço</small><strong class="mono">' + escapeHtml(analysis.priceRange) + '</strong></div>' +
      '</div>' +

      '<div class="section-block">' +
        '<h4>Por que deu essa nota</h4>' +
        '<ul class="signal-list">' + signalsHtml + '</ul>' +
      '</div>' +

      '<div class="section-block">' +
        '<h4>Estrutura recomendada do site simples</h4>' +
        '<ul class="check-list-simple">' + sectionsHtml + '</ul>' +
      '</div>' +

      '<div class="section-block">' +
        '<h4>Ferramentas recomendadas</h4>' +
        '<div class="tag-row">' + stackHtml + '</div>' +
      '</div>'
    );
  }

  /* DRAWER */
  function openDrawer(id) {
    var store = findStoreById(id);
    if (!store) return;
    state.selectedId = id;
    renderResults(false);
    if (state.map && store.lat && store.lon) {
      state.map.panTo([store.lat, store.lon], { animate: true });
    }

    var backdrop = document.getElementById('drawer-backdrop');
    var drawer = document.getElementById('detail-drawer');
    backdrop.hidden = false;
    drawer.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(function () {
      drawer.classList.add('open');
    });
    renderDrawerContent(store);
  }

  function closeDrawer() {
    state.selectedId = null;
    var backdrop = document.getElementById('drawer-backdrop');
    var drawer = document.getElementById('detail-drawer');
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    setTimeout(function () {
      if (!drawer.classList.contains('open')) backdrop.hidden = true;
    }, 200);
    document.querySelectorAll('.store-card.selected').forEach(function (el) {
      el.classList.remove('selected');
    });
  }

  function renderDrawerContent(store) {
    var stMeta = getStatusMeta(store.status);
    var vMeta = getVerdictMeta(store.analysis.verdict);

    document.getElementById('drawer-badges').innerHTML =
      '<span class="badge ' + stMeta.cls + '">' + escapeHtml(stMeta.label) + '</span>' +
      '<span class="badge ' + vMeta.cls + '">' + escapeHtml(vMeta.label) + '</span>' +
      (store.manualVerified ? '<span class="badge badge-emerald">Confirmado manualmente</span>' : '');

    document.getElementById('drawer-name').textContent = store.name;
    document.getElementById('drawer-subtitle').textContent =
      [store.categoryLabel, store.city].filter(Boolean).join(' · ');

    var googleUrl = Analyzer.buildGoogleSearchUrl(store);
    var mapsUrl = Analyzer.buildGoogleMapsUrl(store);
    var pitches = Analyzer.generatePitches(store, store.analysis);
    var currentPitch = pitches[state.activePitchTone] || pitches.direto;
    var waUrl = Analyzer.buildWhatsAppUrl(store.phone, currentPitch);

    var savedEntry = state.saved[store.id];
    var currentStage = savedEntry ? savedEntry.stage : 'novo';
    var currentNotes = savedEntry ? (savedEntry.notes || '') : '';

    var checklistHtml = CHECKLIST_ITEMS.map(function (item) {
      var checked = store.analysis.checklist[item.key] ? ' checked' : '';
      return (
        '<label class="check-item">' +
          '<input type="checkbox" data-drawer-check="' + item.key + '"' + checked + ' />' +
          '<span>' + escapeHtml(item.label) + '</span>' +
        '</label>'
      );
    }).join('');

    var linkButtons =
      '<a class="btn btn-outline btn-xs" href="' + escapeHtml(googleUrl) + '" target="_blank" rel="noopener">Buscar no Google</a>' +
      '<a class="btn btn-outline btn-xs" href="' + escapeHtml(mapsUrl) + '" target="_blank" rel="noopener">Abrir no Maps</a>';
    if (store.websiteUrl) {
      linkButtons += '<a class="btn btn-outline btn-xs" href="' + escapeHtml(store.websiteUrl) + '" target="_blank" rel="noopener">Abrir site</a>';
    }
    if (store.socialUrl) {
      linkButtons += '<a class="btn btn-outline btn-xs" href="' + escapeHtml(store.socialUrl) + '" target="_blank" rel="noopener">Rede social</a>';
    }
    if (store.osmUrl) {
      linkButtons += '<a class="btn btn-ghost btn-xs" href="' + escapeHtml(store.osmUrl) + '" target="_blank" rel="noopener">Ver no OSM</a>';
    }

    var stageOptions = PIPELINE_STAGES.map(function (s) {
      return '<option value="' + s.id + '"' + (s.id === currentStage ? ' selected' : '') + '>' + escapeHtml(s.label) + '</option>';
    }).join('');

    var body = document.getElementById('drawer-body');
    body.innerHTML =
      '<div class="verify-bar">' +
        '<div class="verify-bar-label">1. Confirmar status real do site (após checar no Google)</div>' +
        '<div class="verify-actions">' +
          '<button type="button" class="status-toggle-btn' + (store.status === 'none' ? ' active-none' : '') + '" data-set-status="none">Sem site confirmado</button>' +
          '<button type="button" class="status-toggle-btn' + (store.status === 'social' ? ' active-social' : '') + '" data-set-status="social">Só rede social</button>' +
          '<button type="button" class="status-toggle-btn' + (store.status === 'own' ? ' active-own' : '') + '" data-set-status="own">Já tem site</button>' +
        '</div>' +
      '</div>' +

      '<div class="info-grid">' +
        '<div class="info-row"><small>Endereço</small><span>' + escapeHtml(store.address || 'Não informado') + '</span></div>' +
        '<div class="info-row"><small>Telefone / WhatsApp</small><span class="mono">' + escapeHtml(store.phone || 'Não informado') + '</span></div>' +
        '<div class="info-row"><small>Horário</small><span>' + escapeHtml(store.openingHours || 'Não informado') + '</span></div>' +
        '<div class="info-row"><small>Link detectado</small>' +
          (store.websiteUrl
            ? '<a href="' + escapeHtml(store.websiteUrl) + '" target="_blank" rel="noopener">' + escapeHtml(Analyzer.extractHostname(store.websiteUrl) || store.websiteUrl) + '</a>'
            : (store.socialUrl
              ? '<a href="' + escapeHtml(store.socialUrl) + '" target="_blank" rel="noopener">' + escapeHtml(Analyzer.extractHostname(store.socialUrl) || 'Abrir perfil') + '</a>'
              : '<span class="muted">Nenhum site cadastrado</span>')) +
        '</div>' +
      '</div>' +

      '<div class="link-strip">' + linkButtons + '</div>' +

      renderDiagnosticHtml(store.analysis) +

      '<div class="section-block">' +
        '<h4>Ajustar diagnóstico (checklist rápido)</h4>' +
        '<div class="checklist-box">' +
          '<div class="check-grid">' + checklistHtml + '</div>' +
        '</div>' +
      '</div>' +

      '<div class="section-block">' +
        '<h4>Mensagem pronta para abordagem</h4>' +
        '<div class="pitch-tabs">' +
          '<button type="button" class="pitch-tab' + (state.activePitchTone === 'direto' ? ' active' : '') + '" data-tone="direto">Direto</button>' +
          '<button type="button" class="pitch-tab' + (state.activePitchTone === 'consultivo' ? ' active' : '') + '" data-tone="consultivo">Consultivo</button>' +
          '<button type="button" class="pitch-tab' + (state.activePitchTone === 'curto' ? ' active' : '') + '" data-tone="curto">Curto</button>' +
        '</div>' +
        '<textarea class="pitch-box" id="drawer-pitch-text">' + escapeHtml(currentPitch) + '</textarea>' +
        '<div class="form-actions">' +
          '<button type="button" class="btn btn-dark btn-sm" id="btn-copy-pitch">Copiar mensagem</button>' +
          (waUrl
            ? '<a class="btn btn-primary btn-sm" id="btn-open-wa" href="' + escapeHtml(waUrl) + '" target="_blank" rel="noopener">Abrir no WhatsApp</a>'
            : '<span class="muted" style="font-size:12px;align-self:center">Sem telefone cadastrado — envie pelo Instagram ou copie acima.</span>') +
        '</div>' +
      '</div>' +

      '<div class="drawer-funnel-box">' +
        '<h4>Salvar e acompanhar no Meu Funil</h4>' +
        '<div class="drawer-funnel-row">' +
          '<select class="select-compact" id="drawer-stage">' + stageOptions + '</select>' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-drawer-save">' +
            (savedEntry ? 'Atualizar no funil' : 'Salvar no funil') +
          '</button>' +
          (savedEntry ? '<button type="button" class="btn btn-ghost btn-sm" id="btn-drawer-remove">Remover</button>' : '') +
        '</div>' +
        '<div class="field">' +
          '<textarea id="drawer-notes" rows="2" placeholder="Anotações (ex.: dono pediu prévia, ligar terça às 14h)...">' + escapeHtml(currentNotes) + '</textarea>' +
        '</div>' +
      '</div>';

    // Bind drawer controls
    body.querySelectorAll('[data-set-status]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var newStatus = btn.dataset.setStatus;
        state.overrides[store.id] = Object.assign({}, state.overrides[store.id], { status: newStatus });
        saveJson(STORAGE_OVERRIDES, state.overrides);
        refreshStoreEverywhere(store.id);
        renderDrawerContent(findStoreById(store.id));
        showToast('Status atualizado para: ' + getStatusMeta(newStatus).label);
      });
    });

    body.querySelectorAll('[data-drawer-check]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        var key = cb.dataset.drawerCheck;
        var prevOv = state.overrides[store.id] || {};
        var nextChecklist = Object.assign({}, store.analysis.checklist, prevOv.checklist || {});
        nextChecklist[key] = cb.checked;
        state.overrides[store.id] = Object.assign({}, prevOv, { checklist: nextChecklist });
        saveJson(STORAGE_OVERRIDES, state.overrides);
        refreshStoreEverywhere(store.id);
        renderDrawerContent(findStoreById(store.id));
      });
    });

    body.querySelectorAll('[data-tone]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activePitchTone = btn.dataset.tone;
        renderDrawerContent(findStoreById(store.id));
      });
    });

    var pitchArea = document.getElementById('drawer-pitch-text');
    var copyBtn = document.getElementById('btn-copy-pitch');
    var waLink = document.getElementById('btn-open-wa');

    if (pitchArea && waLink) {
      pitchArea.addEventListener('input', function () {
        var updatedWa = Analyzer.buildWhatsAppUrl(store.phone, pitchArea.value);
        if (updatedWa) waLink.href = updatedWa;
      });
    }

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        copyText(pitchArea.value);
      });
    }

    var saveBtn = document.getElementById('btn-drawer-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        var stage = document.getElementById('drawer-stage').value;
        var notes = document.getElementById('drawer-notes').value.trim();
        var latestStore = findStoreById(store.id);
        state.saved[store.id] = {
          id: store.id,
          store: latestStore,
          stage: stage,
          notes: notes,
          savedAt: new Date().toISOString()
        };
        saveJson(STORAGE_SAVED, state.saved);
        updateFunnelBadge();
        renderResults();
        renderDrawerContent(latestStore);
        showToast('Loja salva no funil!');
      });
    }

    var remBtn = document.getElementById('btn-drawer-remove');
    if (remBtn) {
      remBtn.addEventListener('click', function () {
        delete state.saved[store.id];
        saveJson(STORAGE_SAVED, state.saved);
        updateFunnelBadge();
        renderResults();
        renderDrawerContent(findStoreById(store.id));
        showToast('Removida do funil.');
      });
    }
  }

  function refreshStoreEverywhere(id) {
    state.stores = state.stores.map(function (s) {
      return s.id === id ? applyOverride(s) : s;
    });
    if (state.saved[id]) {
      state.saved[id].store = applyOverride(state.saved[id].store);
      saveJson(STORAGE_SAVED, state.saved);
    }
    renderResults(false);
    if (state.activeTab === 'funil') renderFunnel();
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast('Mensagem copiada!');
      }).catch(function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('Mensagem copiada!');
    } catch (e) {
      showToast('Selecione e copie o texto manualmente.');
    }
    ta.remove();
  }

  /* MANUAL ANALYZER TAB */
  function readManualForm() {
    var name = document.getElementById('m-name').value.trim() || 'Exemplo de Loja';
    var city = document.getElementById('m-city').value.trim();
    var profileKey = document.getElementById('m-profile').value || 'geral';
    var profile = Analyzer.CATEGORY_PROFILES[profileKey] || Analyzer.CATEGORY_PROFILES.geral;
    var phone = document.getElementById('m-phone').value.trim();
    var rawUrl = document.getElementById('m-url').value.trim();
    var address = document.getElementById('m-address').value.trim();
    var openingHours = document.getElementById('m-hours').value.trim();

    var cls = Analyzer.classifyWebsite(rawUrl, {});
    var checklist = {
      whatsappFlow: document.getElementById('mc-whatsapp').checked,
      localAudience: document.getElementById('mc-local').checked,
      hasPhotosReady: document.getElementById('mc-photos').checked,
      needsEcommerce: document.getElementById('mc-ecommerce').checked,
      needsInventory: document.getElementById('mc-inventory').checked,
      needsLogin: document.getElementById('mc-login').checked,
      isChain: document.getElementById('mc-chain').checked
    };

    var store = {
      id: 'manual-' + Date.now(),
      source: 'Manual',
      isDemo: false,
      name: name,
      rawCategory: profileKey,
      categoryLabel: profile.label,
      profileKey: profileKey,
      status: cls.status,
      statusReason: cls.reason,
      websiteUrl: cls.status === 'own' ? cls.detectedUrl : '',
      socialUrl: cls.status === 'social' ? cls.detectedUrl : '',
      phone: phone,
      openingHours: openingHours,
      address: address,
      city: city,
      lat: null,
      lon: null,
      distanceKm: null
    };
    store.analysis = Analyzer.analyzeStore(store, checklist);
    return { store: store, cls: cls, checklist: checklist };
  }

  function renderManualPreview() {
    var data = readManualForm();
    var stMeta = getStatusMeta(data.store.status);

    var hint = document.getElementById('m-url-hint');
    hint.textContent = data.cls.label + ' — ' + data.cls.reason;

    var preview = document.getElementById('manual-preview');
    preview.innerHTML =
      '<div class="badge-row" style="margin-bottom:10px">' +
        '<span class="badge ' + stMeta.cls + '">' + escapeHtml(data.cls.label) + '</span>' +
        '<span class="badge badge-slate">Prévia em tempo real</span>' +
      '</div>' +
      '<h3 style="font-size:18px;font-weight:800;margin-bottom:4px">' + escapeHtml(data.store.name) + '</h3>' +
      '<p class="muted" style="font-size:12.5px;margin-bottom:14px">' + escapeHtml(data.cls.reason) + '</p>' +
      renderDiagnosticHtml(data.store.analysis);
  }

  function submitManualForm(evt) {
    evt.preventDefault();
    var nameInput = document.getElementById('m-name');
    if (!nameInput.value.trim()) {
      nameInput.focus();
      return;
    }
    var data = readManualForm();
    var id = 'manual-' + Date.now();
    data.store.id = id;
    state.overrides[id] = { status: data.store.status, checklist: data.checklist };
    saveJson(STORAGE_OVERRIDES, state.overrides);
    state.saved[id] = {
      id: id,
      store: data.store,
      stage: data.store.status === 'none' ? 'verificado' : 'novo',
      notes: '',
      savedAt: new Date().toISOString()
    };
    saveJson(STORAGE_SAVED, state.saved);
    updateFunnelBadge();
    showToast('"' + data.store.name + '" salva no Meu Funil!');
    switchTab('funil');
  }

  function resetManualForm() {
    document.getElementById('manual-form').reset();
    document.getElementById('m-profile').value = 'barbearia';
    document.getElementById('mc-whatsapp').checked = true;
    document.getElementById('mc-local').checked = true;
    renderManualPreview();
  }

  /* FUNNEL TAB */
  function renderFunnel() {
    var entries = Object.keys(state.saved).map(function (k) { return state.saved[k]; });
    entries.sort(function (a, b) {
      return (b.savedAt || '').localeCompare(a.savedAt || '');
    });

    var strip = document.getElementById('pipeline-strip');
    var stripHtml =
      '<button type="button" class="pipe-btn' + (state.funnelFilter === 'all' ? ' active' : '') + '" data-pipe="all">' +
        '<span>Todas</span><strong>' + entries.length + '</strong>' +
      '</button>';

    PIPELINE_STAGES.forEach(function (st) {
      var cnt = entries.filter(function (e) { return e.stage === st.id; }).length;
      stripHtml +=
        '<button type="button" class="pipe-btn' + (state.funnelFilter === st.id ? ' active' : '') + '" data-pipe="' + st.id + '">' +
          '<span>' + escapeHtml(st.label) + '</span><strong>' + cnt + '</strong>' +
        '</button>';
    });
    strip.innerHTML = stripHtml;

    strip.querySelectorAll('[data-pipe]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.funnelFilter = btn.dataset.pipe;
        renderFunnel();
      });
    });

    var filtered = entries.filter(function (e) {
      return state.funnelFilter === 'all' || e.stage === state.funnelFilter;
    });

    var listEl = document.getElementById('funnel-list');
    if (!filtered.length) {
      listEl.innerHTML =
        '<div class="state-card">' +
          '<h3>Seu funil está vazio aqui</h3>' +
          '<p>Salve lojas na aba "Explorar lojas" ou adicione uma manualmente em "Analisar loja" para acompanhar suas abordagens.</p>' +
        '</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (entry) {
      var store = applyOverride(entry.store);
      var stMeta = getStatusMeta(store.status);
      var vMeta = getVerdictMeta(store.analysis.verdict);
      var pitches = Analyzer.generatePitches(store, store.analysis);
      var waUrl = Analyzer.buildWhatsAppUrl(store.phone, pitches.direto);

      var stageOptions = PIPELINE_STAGES.map(function (s) {
        return '<option value="' + s.id + '"' + (s.id === entry.stage ? ' selected' : '') + '>' + escapeHtml(s.label) + '</option>';
      }).join('');

      return (
        '<div class="funnel-card">' +
          '<div class="funnel-info">' +
            '<div class="badge-row">' +
              '<span class="badge ' + stMeta.cls + '">' + escapeHtml(stMeta.label) + '</span>' +
              '<span class="badge ' + vMeta.cls + '">' + escapeHtml(vMeta.label) + ' (' + store.analysis.score + ')</span>' +
            '</div>' +
            '<h3 class="store-name">' + escapeHtml(store.name) + '</h3>' +
            '<div class="store-meta">' +
              '<span>' + escapeHtml(store.categoryLabel) + '</span>' +
              (store.city ? '<span>' + escapeHtml(store.city) + '</span>' : '') +
              (store.phone ? '<span class="mono">' + escapeHtml(store.phone) + '</span>' : '') +
              '<span class="mono">' + escapeHtml(store.analysis.priceRange) + '</span>' +
            '</div>' +
            (entry.notes ? '<div class="funnel-note-preview">' + escapeHtml(entry.notes) + '</div>' : '') +
          '</div>' +

          '<div class="funnel-controls">' +
            '<select class="select-compact" data-funnel-stage="' + escapeHtml(entry.id) + '">' + stageOptions + '</select>' +
            '<button type="button" class="btn btn-outline btn-xs" data-funnel-open="' + escapeHtml(entry.id) + '">Detalhes</button>' +
            (waUrl ? '<a class="btn btn-primary btn-xs" href="' + escapeHtml(waUrl) + '" target="_blank" rel="noopener">WhatsApp</a>' : '') +
            '<button type="button" class="btn btn-ghost btn-xs" data-funnel-del="' + escapeHtml(entry.id) + '" title="Remover">Remover</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    listEl.querySelectorAll('[data-funnel-stage]').forEach(function (sel) {
      sel.addEventListener('change', function () {
        var id = sel.dataset.funnelStage;
        if (state.saved[id]) {
          state.saved[id].stage = sel.value;
          saveJson(STORAGE_SAVED, state.saved);
          renderFunnel();
          renderResults();
        }
      });
    });

    listEl.querySelectorAll('[data-funnel-open]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openDrawer(btn.dataset.funnelOpen);
      });
    });

    listEl.querySelectorAll('[data-funnel-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        delete state.saved[btn.dataset.funnelDel];
        saveJson(STORAGE_SAVED, state.saved);
        updateFunnelBadge();
        renderFunnel();
        renderResults();
        showToast('Removida do funil.');
      });
    });
  }

  /* CSV EXPORT */
  function csvEscape(value) {
    var s = String(value === null || value === undefined ? '' : value).replace(/\r?\n/g, ' ');
    if (/[";,]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function downloadCsv(filename, rows) {
    var header = [
      'Nome', 'Ramo', 'Status do Site', 'Score Simplicidade', 'Veredito',
      'Formato Sugerido', 'Prazo Estimado', 'Faixa de Preco', 'Telefone',
      'Endereco', 'Cidade', 'Site', 'Rede Social', 'Busca no Google', 'Etapa Funil', 'Anotacoes'
    ];
    var lines = [header.map(csvEscape).join(';')];
    rows.forEach(function (r) {
      lines.push(r.map(csvEscape).join(';'));
    });
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    showToast('Arquivo CSV exportado!');
  }

  function storeToCsvRow(store, stageLabel, notes) {
    return [
      store.name,
      store.categoryLabel,
      getStatusMeta(store.status).label,
      store.analysis.score,
      store.analysis.verdictShort,
      store.analysis.siteType,
      store.analysis.estimatedDays,
      store.analysis.priceRange,
      store.phone || '',
      store.address || '',
      store.city || '',
      store.websiteUrl || '',
      store.socialUrl || '',
      Analyzer.buildGoogleSearchUrl(store),
      stageLabel || '',
      notes || ''
    ];
  }

  /* EVENTS */
  function bindEvents() {
    document.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.dataset.tab);
      });
    });

    document.querySelectorAll('[data-nav]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        switchTab(el.dataset.nav);
      });
    });

    document.getElementById('btn-add-manual').addEventListener('click', function () {
      switchTab('analisar');
      document.getElementById('m-name').focus();
    });

    document.getElementById('search-form').addEventListener('submit', executeSearch);
    document.getElementById('btn-load-demo').addEventListener('click', loadDemoData);

    document.querySelectorAll('.chip-link').forEach(function (chip) {
      chip.addEventListener('click', function () {
        document.getElementById('search-query').value = chip.dataset.city;
        executeSearch();
      });
    });

    document.querySelectorAll('.filter-pills .pill').forEach(function (pill) {
      pill.addEventListener('click', function () {
        document.querySelectorAll('.filter-pills .pill').forEach(function (p) {
          p.classList.remove('active');
        });
        pill.classList.add('active');
        state.filterStatus = pill.dataset.filter;
        renderResults();
      });
    });

    document.getElementById('filter-only-simple').addEventListener('change', function (e) {
      state.filterOnlySimple = e.target.checked;
      renderResults();
    });

    document.getElementById('filter-text').addEventListener('input', function (e) {
      state.filterText = e.target.value;
      renderResults();
    });

    document.getElementById('sort-by').addEventListener('change', function (e) {
      state.sortBy = e.target.value;
      renderResults();
    });

    document.getElementById('store-list').addEventListener('click', function (e) {
      if (e.target.closest('[data-stop]')) return;

      var actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        var id = actionBtn.dataset.id;
        if (actionBtn.dataset.action === 'open') {
          openDrawer(id);
          return;
        }
        if (actionBtn.dataset.action === 'toggle-save') {
          if (state.saved[id]) {
            delete state.saved[id];
            showToast('Removida do funil.');
          } else {
            var st = findStoreById(id);
            if (st) {
              state.saved[id] = {
                id: id,
                store: st,
                stage: 'novo',
                notes: '',
                savedAt: new Date().toISOString()
              };
              showToast('Salva no Meu Funil!');
            }
          }
          saveJson(STORAGE_SAVED, state.saved);
          updateFunnelBadge();
          renderResults();
          return;
        }
      }

      var card = e.target.closest('.store-card');
      if (card) {
        openDrawer(card.dataset.storeId);
      }
    });

    document.getElementById('drawer-close').addEventListener('click', closeDrawer);
    document.getElementById('drawer-backdrop').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeDrawer();
    });

    // Manual analyzer live updates
    var manualForm = document.getElementById('manual-form');
    manualForm.addEventListener('input', renderManualPreview);
    manualForm.addEventListener('change', renderManualPreview);
    manualForm.addEventListener('submit', submitManualForm);
    document.getElementById('btn-reset-manual').addEventListener('click', resetManualForm);

    // Exports & clear
    document.getElementById('btn-export-results').addEventListener('click', function () {
      if (!state.filteredStores.length) {
        showToast('Nenhuma loja para exportar.');
        return;
      }
      var rows = state.filteredStores.map(function (st) {
        var sv = state.saved[st.id];
        return storeToCsvRow(st, sv ? getStageLabel(sv.stage) : '', sv ? sv.notes : '');
      });
      downloadCsv('vitrinescout-lojas.csv', rows);
    });

    document.getElementById('btn-export-funnel').addEventListener('click', function () {
      var entries = Object.keys(state.saved).map(function (k) { return state.saved[k]; });
      if (!entries.length) {
        showToast('Seu funil está vazio.');
        return;
      }
      var rows = entries.map(function (e) {
        return storeToCsvRow(applyOverride(e.store), getStageLabel(e.stage), e.notes);
      });
      downloadCsv('vitrinescout-funil.csv', rows);
    });

    document.getElementById('btn-clear-funnel').addEventListener('click', function () {
      if (!Object.keys(state.saved).length) return;
      if (window.confirm('Remover todas as lojas salvas no Meu Funil?')) {
        state.saved = {};
        saveJson(STORAGE_SAVED, state.saved);
        updateFunnelBadge();
        renderFunnel();
        renderResults();
        showToast('Funil limpo.');
      }
    });
  }

  function init() {
    initSelects();
    initMap();
    bindEvents();
    updateFunnelBadge();
    renderManualPreview();
    loadDemoData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
