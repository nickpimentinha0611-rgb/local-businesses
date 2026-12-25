(function (global) {
  'use strict';

  var Analyzer = global.VitrineScout.Analyzer;

  var CATEGORIES = [
    {
      id: 'all',
      label: 'Todas as lojas e comércios',
      queryBody: function (lat, lon, r) {
        return [
          'nwr["shop"]["name"](around:' + r + ',' + lat + ',' + lon + ');',
          'nwr["amenity"~"restaurant|cafe|fast_food|bakery|bar|pub|ice_cream|pharmacy|dentist|clinic|doctors|veterinary|car_wash|car_repair"](around:' + r + ',' + lat + ',' + lon + ');',
          'nwr["leisure"~"fitness_centre|sports_centre"](around:' + r + ',' + lat + ',' + lon + ');',
          'nwr["craft"]["name"](around:' + r + ',' + lat + ',' + lon + ');'
        ].join('\n');
      }
    },
    {
      id: 'beleza',
      label: 'Barbearias, Salões & Estética',
      queryBody: function (lat, lon, r) {
        return 'nwr["shop"~"hairdresser|beauty|massage|tattoo|cosmetics"]["name"](around:' + r + ',' + lat + ',' + lon + ');';
      }
    },
    {
      id: 'alimentacao',
      label: 'Restaurantes, Lanchonetes & Padarias',
      queryBody: function (lat, lon, r) {
        return [
          'nwr["amenity"~"restaurant|cafe|fast_food|bar|pub|ice_cream"]["name"](around:' + r + ',' + lat + ',' + lon + ');',
          'nwr["shop"~"bakery|pastry|confectionery|coffee|butcher|deli"]["name"](around:' + r + ',' + lat + ',' + lon + ');'
        ].join('\n');
      }
    },
    {
      id: 'auto',
      label: 'Oficinas, Auto Center & Lava-jato',
      queryBody: function (lat, lon, r) {
        return [
          'nwr["shop"~"car_repair|tyres|car_parts|motorcycle_repair|motorcycle"]["name"](around:' + r + ',' + lat + ',' + lon + ');',
          'nwr["amenity"~"car_wash|car_repair"]["name"](around:' + r + ',' + lat + ',' + lon + ');'
        ].join('\n');
      }
    },
    {
      id: 'pet',
      label: 'Pet Shops & Veterinárias',
      queryBody: function (lat, lon, r) {
        return [
          'nwr["shop"~"pet|pet_grooming"]["name"](around:' + r + ',' + lat + ',' + lon + ');',
          'nwr["amenity"="veterinary"]["name"](around:' + r + ',' + lat + ',' + lon + ');'
        ].join('\n');
      }
    },
    {
      id: 'moda',
      label: 'Moda, Roupas & Calçados',
      queryBody: function (lat, lon, r) {
        return 'nwr["shop"~"clothes|shoes|boutique|fashion|jewelry|bag|optician"]["name"](around:' + r + ',' + lat + ',' + lon + ');';
      }
    },
    {
      id: 'saude',
      label: 'Clínicas, Dentistas & Farmácias',
      queryBody: function (lat, lon, r) {
        return [
          'nwr["amenity"~"clinic|dentist|doctors|pharmacy"]["name"](around:' + r + ',' + lat + ',' + lon + ');',
          'nwr["healthcare"]["name"](around:' + r + ',' + lat + ',' + lon + ');'
        ].join('\n');
      }
    },
    {
      id: 'fitness',
      label: 'Academias & Estúdios Fitness',
      queryBody: function (lat, lon, r) {
        return 'nwr["leisure"~"fitness_centre|sports_centre|dance"]["name"](around:' + r + ',' + lat + ',' + lon + ');';
      }
    },
    {
      id: 'servicos',
      label: 'Assistência Técnica & Serviços',
      queryBody: function (lat, lon, r) {
        return [
          'nwr["shop"~"mobile_phone|computer|electronics|repair|laundry|dry_cleaning|tailor|locksmith|copyshop|florist"]["name"](around:' + r + ',' + lat + ',' + lon + ');',
          'nwr["craft"]["name"](around:' + r + ',' + lat + ',' + lon + ');'
        ].join('\n');
      }
    },
    {
      id: 'mercado',
      label: 'Mercados, Empórios & Casa',
      queryBody: function (lat, lon, r) {
        return 'nwr["shop"~"convenience|supermarket|greengrocer|grocery|furniture|interior_decoration|hardware"]["name"](around:' + r + ',' + lat + ',' + lon + ');';
      }
    }
  ];

  var OSM_TAG_LABELS = {
    hairdresser: 'Salão / Barbearia',
    beauty: 'Estética & Beleza',
    massage: 'Massoterapia / Spa',
    bakery: 'Padaria',
    pastry: 'Confeitaria',
    confectionery: 'Doceria',
    restaurant: 'Restaurante',
    cafe: 'Cafeteria',
    fast_food: 'Lanchonete',
    bar: 'Bar',
    pub: 'Pub',
    ice_cream: 'Sorveteria',
    car_repair: 'Oficina Mecânica',
    tyres: 'Borracharia / Pneus',
    car_parts: 'Autopeças',
    car_wash: 'Lava-jato',
    pet: 'Pet Shop',
    pet_grooming: 'Banho & Tosa',
    veterinary: 'Clínica Veterinária',
    clothes: 'Loja de Roupas',
    shoes: 'Loja de Calçados',
    boutique: 'Boutique',
    jewelry: 'Joalheria / Semijoias',
    optician: 'Ótica',
    dentist: 'Consultório Odontológico',
    clinic: 'Clínica',
    doctors: 'Consultório Médico',
    pharmacy: 'Farmácia',
    fitness_centre: 'Academia',
    sports_centre: 'Centro Esportivo',
    florist: 'Floricultura',
    furniture: 'Loja de Móveis',
    interior_decoration: 'Decoração',
    convenience: 'Mercearia / Conveniência',
    supermarket: 'Supermercado',
    greengrocer: 'Hortifruti',
    butcher: 'Açougue',
    electronics: 'Eletrônicos',
    mobile_phone: 'Celulares & Assistência',
    computer: 'Informática',
    laundry: 'Lavanderia',
    tailor: 'Costura / Ateliê',
    locksmith: 'Chaveiro',
    copyshop: 'Gráfica / Papelaria',
    hardware: 'Materiais & Ferramentas',
    estate_agent: 'Imobiliária'
  };

  function haversineKm(lat1, lon1, lat2, lon2) {
    var R = 6371;
    var dLat = (lat2 - lat1) * Math.PI / 180;
    var dLon = (lon2 - lon1) * Math.PI / 180;
    var a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatOsmAddress(tags, fallbackCity) {
    var street = tags['addr:street'] || '';
    var num = tags['addr:housenumber'] || '';
    var suburb = tags['addr:suburb'] || tags['addr:neighbourhood'] || '';
    var city = tags['addr:city'] || fallbackCity || '';
    var line1 = [street, num].filter(Boolean).join(', ');
    var parts = [line1, suburb].filter(Boolean);
    if (!parts.length && city) return city;
    return parts.join(' — ');
  }

  function pickRawCategory(tags) {
    return (
      tags.shop ||
      tags.amenity ||
      tags.leisure ||
      tags.craft ||
      tags.healthcare ||
      tags.office ||
      'comercio'
    );
  }

  function normalizeOsmElement(el, center, fallbackCity) {
    var tags = el.tags || {};
    var name = (tags.name || '').trim();
    if (!name) return null;

    var lat = el.lat !== undefined ? el.lat : (el.center ? el.center.lat : null);
    var lon = el.lon !== undefined ? el.lon : (el.center ? el.center.lon : null);
    if (lat === null || lon === null) return null;

    var rawCategory = pickRawCategory(tags);
    var categoryLabel = OSM_TAG_LABELS[rawCategory] || (rawCategory.charAt(0).toUpperCase() + rawCategory.slice(1).replace(/_/g, ' '));
    var profileKey = Analyzer.inferProfileKey(categoryLabel + ' ' + rawCategory, name);
    var websiteInfo = Analyzer.classifyWebsite(tags.website || tags['contact:website'] || tags.url, tags);

    var rawInstagram = String(tags['contact:instagram'] || tags.instagram || '').trim();
    var instagram = Analyzer.normalizeUrl(rawInstagram);
    if (!instagram && rawInstagram && rawInstagram.indexOf(' ') === -1) {
      instagram = 'https://instagram.com/' + rawInstagram.replace(/^@/, '');
    }
    var facebook = Analyzer.normalizeUrl(tags['contact:facebook'] || tags.facebook || '');
    var socialUrl = '';
    if (websiteInfo.status === 'social') {
      socialUrl = websiteInfo.detectedUrl;
    } else if (instagram) {
      socialUrl = instagram;
    } else if (facebook) {
      socialUrl = facebook;
    }

    var phone = tags['contact:whatsapp'] || tags.phone || tags['contact:phone'] || tags.mobile || '';
    var city = tags['addr:city'] || fallbackCity || '';
    var address = formatOsmAddress(tags, city);
    var distanceKm = center ? haversineKm(center.lat, center.lon, lat, lon) : null;

    var store = {
      id: 'osm-' + el.type + '-' + el.id,
      source: 'OpenStreetMap',
      isDemo: false,
      name: name,
      rawCategory: rawCategory,
      categoryLabel: categoryLabel,
      profileKey: profileKey,
      status: websiteInfo.status,
      statusReason: websiteInfo.reason,
      websiteUrl: websiteInfo.status === 'own' ? websiteInfo.detectedUrl : '',
      socialUrl: socialUrl,
      instagramHandle: tags['contact:instagram'] || tags.instagram || '',
      phone: phone,
      email: tags.email || tags['contact:email'] || '',
      openingHours: tags.opening_hours || '',
      address: address,
      city: city,
      lat: lat,
      lon: lon,
      distanceKm: distanceKm,
      osmUrl: 'https://www.openstreetmap.org/' + el.type + '/' + el.id
    };

    store.analysis = Analyzer.analyzeStore(store);
    return store;
  }

  async function geocodeLocation(query) {
    var base = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&accept-language=pt-BR';
    var url = base + '&countrycodes=br&q=' + encodeURIComponent(query);
    var res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('Falha ao localizar endereço (' + res.status + ')');
    var data = await res.json();
    if (!data.length) {
      var res2 = await fetch(base + '&q=' + encodeURIComponent(query), { headers: { Accept: 'application/json' } });
      if (res2.ok) data = await res2.json();
    }
    if (!data.length) {
      throw new Error('Local não encontrado. Tente incluir cidade e estado, ex.: "Pinheiros, São Paulo".');
    }
    var item = data[0];
    var addr = item.address || {};
    var cityName = addr.city || addr.town || addr.village || addr.municipality || item.name || query;
    return {
      lat: parseFloat(item.lat),
      lon: parseFloat(item.lon),
      displayName: item.display_name,
      city: cityName
    };
  }

  async function runOverpassQuery(ql) {
    var endpoints = [
      'https://overpass-api.de/api/interpreter',
      'https://overpass.kumi.systems/api/interpreter'
    ];
    var lastError = null;
    for (var i = 0; i < endpoints.length; i++) {
      try {
        var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timeoutId = controller ? setTimeout(function () { controller.abort(); }, 22000) : null;
        var res = await fetch(endpoints[i], {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
          body: 'data=' + encodeURIComponent(ql),
          signal: controller ? controller.signal : undefined
        });
        if (timeoutId) clearTimeout(timeoutId);
        if (!res.ok) {
          lastError = new Error('Overpass retornou status ' + res.status);
          continue;
        }
        return await res.json();
      } catch (err) {
        lastError = err;
      }
    }
    throw lastError || new Error('Não foi possível consultar o OpenStreetMap no momento.');
  }

  async function searchOpenStreetMap(opts) {
    var query = (opts.query || '').trim();
    var categoryId = opts.categoryId || 'all';
    var radiusKm = Number(opts.radiusKm) || 2;
    if (!query) throw new Error('Digite uma cidade ou bairro para pesquisar.');

    var location = await geocodeLocation(query);
    var cat = CATEGORIES.find(function (c) { return c.id === categoryId; }) || CATEGORIES[0];
    var radiusMeters = Math.round(radiusKm * 1000);
    var ql = '[out:json][timeout:20];\n(\n' + cat.queryBody(location.lat, location.lon, radiusMeters) + '\n);\nout center 140;';

    var payload = await runOverpassQuery(ql);
    var elements = payload.elements || [];
    var seen = {};
    var stores = [];

    for (var i = 0; i < elements.length; i++) {
      var st = normalizeOsmElement(elements[i], location, location.city);
      if (!st) continue;
      var dedupKey = st.name.toLowerCase() + '|' + (st.address || '').toLowerCase();
      if (seen[dedupKey]) continue;
      seen[dedupKey] = true;
      stores.push(st);
    }

    return {
      location: location,
      stores: stores,
      rawCount: elements.length
    };
  }

  var RAW_DEMO_STORES = [
    {
      id: 'demo-1',
      name: 'Barbearia Navalha de Ouro',
      categoryLabel: 'Barbearia',
      profileKey: 'barbearia',
      websiteUrl: '',
      socialUrl: '',
      phone: '(11) 98412-3310',
      openingHours: 'Ter–Sáb 09:00–20:00',
      address: 'Rua Teodoro Sampaio, 1240 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5632,
      lon: -46.6851,
      distanceKm: 0.4
    },
    {
      id: 'demo-2',
      name: 'Padaria Pão Quente da Vila',
      categoryLabel: 'Padaria',
      profileKey: 'padaria',
      websiteUrl: '',
      socialUrl: 'https://instagram.com/paoquentedavila',
      phone: '(11) 3082-4419',
      openingHours: 'Seg–Dom 06:00–22:00',
      address: 'Rua Mourato Coelho, 412 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5594,
      lon: -46.6908,
      distanceKm: 0.7
    },
    {
      id: 'demo-3',
      name: 'Oficina Irmãos Silva Auto Center',
      categoryLabel: 'Oficina Mecânica',
      profileKey: 'oficina',
      websiteUrl: '',
      socialUrl: '',
      phone: '(11) 97123-8804',
      openingHours: 'Seg–Sex 08:00–18:00',
      address: 'Rua Cardeal Arcoverde, 1980 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5579,
      lon: -46.6819,
      distanceKm: 0.8
    },
    {
      id: 'demo-4',
      name: 'Studio Bela Essência',
      categoryLabel: 'Estética & Beleza',
      profileKey: 'salao',
      websiteUrl: 'https://linktr.ee/studiobelaessencia',
      socialUrl: 'https://linktr.ee/studiobelaessencia',
      phone: '(11) 99204-5511',
      openingHours: 'Ter–Sáb 09:30–19:30',
      address: 'Rua Fradique Coutinho, 550 — Vila Madalena',
      city: 'São Paulo',
      lat: -23.5561,
      lon: -46.6887,
      distanceKm: 0.9
    },
    {
      id: 'demo-5',
      name: 'Bicho Feliz Pet Shop & Tosa',
      categoryLabel: 'Pet Shop',
      profileKey: 'pet',
      websiteUrl: '',
      socialUrl: '',
      phone: '(11) 96550-7218',
      openingHours: 'Seg–Sáb 08:30–19:00',
      address: 'Rua Mateus Grou, 289 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5655,
      lon: -46.6915,
      distanceKm: 1.0
    },
    {
      id: 'demo-6',
      name: 'Cantina Sabor da Nonna',
      categoryLabel: 'Restaurante',
      profileKey: 'restaurante',
      websiteUrl: '',
      socialUrl: 'https://instagram.com/cantinasabordanonna',
      phone: '(11) 3061-9023',
      openingHours: 'Ter–Dom 11:30–23:00',
      address: 'Rua dos Pinheiros, 760 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5668,
      lon: -46.6844,
      distanceKm: 0.6
    },
    {
      id: 'demo-7',
      name: 'Boutique Lua Clara Moda',
      categoryLabel: 'Loja de Roupas',
      profileKey: 'moda',
      websiteUrl: '',
      socialUrl: 'https://instagram.com/luaclaramoda',
      phone: '(11) 98891-4022',
      openingHours: 'Seg–Sáb 10:00–19:00',
      address: 'Rua Arthur de Azevedo, 1120 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5612,
      lon: -46.6788,
      distanceKm: 0.5
    },
    {
      id: 'demo-8',
      name: 'Clínica Odonto Sorriso Pleno',
      categoryLabel: 'Consultório Odontológico',
      profileKey: 'clinica',
      websiteUrl: 'https://sorrisopleno.com.br',
      socialUrl: '',
      phone: '(11) 3034-1190',
      openingHours: 'Seg–Sex 08:00–19:00',
      address: 'Av. Pedroso de Morais, 631 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5624,
      lon: -46.6951,
      distanceKm: 1.1
    },
    {
      id: 'demo-9',
      name: 'Floricultura Jardim do Bairro',
      categoryLabel: 'Floricultura',
      profileKey: 'floricultura',
      websiteUrl: '',
      socialUrl: '',
      phone: '(11) 97812-3044',
      openingHours: 'Seg–Sáb 08:00–18:30',
      address: 'Rua Cônego Eugênio Leite, 882 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5597,
      lon: -46.6769,
      distanceKm: 0.8
    },
    {
      id: 'demo-10',
      name: 'Supermercado Central Express',
      categoryLabel: 'Supermercado',
      profileKey: 'supermercado',
      websiteUrl: '',
      socialUrl: '',
      phone: '(11) 3814-2200',
      openingHours: 'Seg–Dom 07:00–22:00',
      address: 'Av. Rebouças, 2410 — Pinheiros',
      city: 'São Paulo',
      lat: -23.5681,
      lon: -46.6798,
      distanceKm: 1.2
    }
  ];

  function getDemoStores() {
    return RAW_DEMO_STORES.map(function (item) {
      var cls = Analyzer.classifyWebsite(item.websiteUrl, item.socialUrl ? { instagram: item.socialUrl } : {});
      var store = {
        id: item.id,
        source: 'Demonstração',
        isDemo: true,
        name: item.name,
        rawCategory: item.profileKey,
        categoryLabel: item.categoryLabel,
        profileKey: item.profileKey,
        status: cls.status,
        statusReason: cls.reason,
        websiteUrl: cls.status === 'own' ? cls.detectedUrl : '',
        socialUrl: item.socialUrl || '',
        instagramHandle: '',
        phone: item.phone,
        email: '',
        openingHours: item.openingHours,
        address: item.address,
        city: item.city,
        lat: item.lat,
        lon: item.lon,
        distanceKm: item.distanceKm,
        osmUrl: ''
      };
      store.analysis = Analyzer.analyzeStore(store);
      return store;
    });
  }

  global.VitrineScout = global.VitrineScout || {};
  global.VitrineScout.Data = {
    CATEGORIES: CATEGORIES,
    searchOpenStreetMap: searchOpenStreetMap,
    getDemoStores: getDemoStores
  };
})(window);
