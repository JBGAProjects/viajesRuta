// NYC Winter Atlas - SPA Logic
(function () {
  const STORAGE_KEY = "lisboa_winter_checked_v1";
  const REMOVED_KEY = "lisboa_winter_removed_v1";
  const ADDED_KEY = "lisboa_winter_added_v1";

  let checkedStops = new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"));
  let removedStops = new Set(JSON.parse(localStorage.getItem(REMOVED_KEY) || "[]"));
  let addedStopsByDay = JSON.parse(localStorage.getItem(ADDED_KEY) || "{}");
  let currentDayIndex = 0;
  let currentZone = "all";
  let currentCat = "all";
  let searchQuery = "";
  let showAllZonesMap = false;
  let compareList = []; // max 2 stop objects
  const wikiImageCache = new Map();

  // DOM Elements
  const daysListEl = document.getElementById("daysList");
  const searchInputEl = document.getElementById("searchInput");
  const zoneChipsEl = document.getElementById("zoneChips");
  const catFiltersEl = document.getElementById("catFilters");
  const timelineEl = document.getElementById("timelineContainer");
  const sunriseEl = document.getElementById("sunriseTime");
  const goldenEl = document.getElementById("goldenTime");
  const sunsetEl = document.getElementById("sunsetTime");
  const heroZoneEl = document.getElementById("heroZone");
  const heroDateEl = document.getElementById("heroDate");
  const heroTitleEl = document.getElementById("heroTitle");
  const heroDescEl = document.getElementById("heroDesc");
  const heroTransitEl = document.getElementById("heroTransit");
  const heroSunsetTipEl = document.getElementById("heroSunsetTip");
  const heroWinterTipEl = document.getElementById("heroWinterTip");
  const mapTitleEl = document.getElementById("mapTitle");
  const compareCountEl = document.getElementById("compareCount");
  const compareModalEl = document.getElementById("compareModal");
  const compareGridEl = document.getElementById("compareGrid");
  const galleryModalEl = document.getElementById("galleryModal");
  const galleryTitleEl = document.getElementById("galleryTitle");
  const gallerySubtitleEl = document.getElementById("gallerySubtitle");
  const galleryBadgesEl = document.getElementById("galleryBadges");
  const galleryMainWrapEl = document.getElementById("galleryMainWrap");
  const galleryCaptionEl = document.getElementById("galleryCaption");
  const galleryThumbsEl = document.getElementById("galleryThumbs");
  const galleryDescEl = document.getElementById("galleryDesc");
  const galleryTipEl = document.getElementById("galleryTip");
  const galleryTiktokLinkEl = document.getElementById("galleryTiktokLink");
  const removedCountEl = document.getElementById("removedCount");
  const bonusModalEl = document.getElementById("bonusModal");
  const bonusTitleEl = document.getElementById("bonusTitle");
  const bonusListEl = document.getElementById("bonusList");
  const removedSectionEl = document.getElementById("removedSection");
  const removedListEl = document.getElementById("removedList");
  const shareModalEl = document.getElementById("shareModal");
  const shareFeedbackEl = document.getElementById("shareFeedback");
  const workspaceEl = document.getElementById("workspace");
  const mobileTabsEl = document.getElementById("mobileTabs");

  const galleryCache = new Map();
  let currentGalleryPhotos = [];
  let currentGalleryIndex = 0;

  // Initialize Leaflet Map (Lisboa)
  const map = L.map("map", { zoomControl: true }).setView([38.7167, -9.139], 13);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  }).addTo(map);

  let routeLayerGroup = L.layerGroup().addTo(map);

  const CAT_LABELS = {
    monument: "🏛️ Monumento",
    food: "🥯 Comida",
    secret: "🗝️ Secreto",
    party: "🎉 Fiesta"
  };

  const CAT_ICONS = {
    monument: "🏛️",
    food: "🥯",
    secret: "🗝️",
    party: "🎉"
  };

  function getTikTokQuery(stop) {
    const cleanName = stop.name
      .replace(/\(.*?\)/g, "")
      .split("&")[0]
      .split("·")[0]
      .trim();
    return `${cleanName} Lisboa`;
  }

  function getTikTokUrl(stop) {
    return `https://www.tiktok.com/search?q=${encodeURIComponent(getTikTokQuery(stop))}`;
  }

  function openTikTokSmart(stop, event) {
    const ua = navigator.userAgent || "";
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const isAndroid = /Android/i.test(ua);
    if (!isIOS && !isAndroid) return; // Desktop opens normal web link in new tab

    if (event) event.preventDefault();
    const query = encodeURIComponent(getTikTokQuery(stop));
    const webUrl = getTikTokUrl(stop);

    if (isAndroid) {
      // Official Android Intent URL: opens TikTok app directly or falls back to browser
      window.location.href = `intent://search?keyword=${query}#Intent;scheme=snssdk1233;package=com.zhiliaoapp.musically;S.browser_fallback_url=${encodeURIComponent(webUrl)};end`;
      return;
    }

    // iOS (Safari / Chrome on iPhone): custom URL scheme + web fallback if app not installed
    let appOpened = false;
    const onVisibility = () => {
      if (document.hidden) appOpened = true;
    };
    document.addEventListener("visibilitychange", onVisibility, { once: true });

    window.location.href = `snssdk1233://search?keyword=${query}`;

    setTimeout(() => {
      document.removeEventListener("visibilitychange", onVisibility);
      if (!appOpened && !document.hidden) {
        window.location.href = webUrl;
      }
    }, 1500);
  }

  function isLikelyCurrentPhoto(url, text = "") {
    const combined = `${url} ${text}`.toLowerCase();
    if (
      combined.endsWith(".svg") ||
      combined.includes(".svg.png") ||
      combined.includes("logo") ||
      combined.includes("commons-logo") ||
      combined.includes("red_pog") ||
      combined.includes("locator") ||
      combined.includes("flag_of_") ||
      combined.includes("ambox") ||
      combined.includes("question_book") ||
      combined.includes("diagram") ||
      combined.includes("floorplan") ||
      combined.includes("postcard") ||
      combined.includes("engraving") ||
      combined.includes("etching") ||
      combined.includes("lithograph") ||
      combined.includes("vintage") ||
      combined.includes("historic_photo") ||
      /\b(18\d\d|19[0-7]\d)\b/.test(combined)
    ) {
      return false;
    }
    return true;
  }

  // Fetch current/modern photos for a stop (Wikimedia Commons recent photos + Wikipedia current images)
  async function fetchPlaceGallery(stop) {
    if (galleryCache.has(stop.id)) return galleryCache.get(stop.id);

    const photos = [];
    const seen = new Set();

    const addPhoto = (url, caption, year = 2015) => {
      if (!url || seen.has(url)) return;
      if (!isLikelyCurrentPhoto(url, caption)) return;
      seen.add(url);
      photos.push({ url, caption: caption || "", year });
    };

    const cleanTitle = stop.name.replace(/\(.*?\)/g, "").split("&")[0].trim();

    // 1. Wikimedia Commons Search (sorted by most recent DateTimeOriginal when available)
    try {
      const searchUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(cleanTitle + " Lisbon")}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960&format=json&origin=*`;
      const res = await fetch(searchUrl);
      if (res.ok) {
        const data = await res.json();
        const pages = data.query && data.query.pages ? Object.values(data.query.pages) : [];
        for (const p of pages) {
          const info = p.imageinfo && p.imageinfo[0];
          if (!info) continue;
          const dateStr = info.extmetadata && info.extmetadata.DateTimeOriginal ? info.extmetadata.DateTimeOriginal.value : "";
          const yearMatch = dateStr.match(/\b(20\d\d|19\d\d)\b/);
          const year = yearMatch ? parseInt(yearMatch[1], 10) : 2018;
          if (year < 2005) continue;
          const url = info.thumburl || info.url;
          const rawDesc =
            info.extmetadata && info.extmetadata.ImageDescription
              ? info.extmetadata.ImageDescription.value.replace(/<[^>]*>/g, "").trim()
              : p.title.replace(/^File:/, "");
          addPhoto(url, rawDesc.slice(0, 140), year);
        }
      }
    } catch {
      // Ignore search errors
    }

    // 2. Wikimedia Commons Geosearch within 250m (real current photos at exact location)
    if (stop.lat && stop.lng) {
      try {
        const geoUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${stop.lat}|${stop.lng}&ggsradius=250&ggslimit=12&ggsnamespace=6&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=960&format=json&origin=*`;
        const res = await fetch(geoUrl);
        if (res.ok) {
          const data = await res.json();
          const pages = data.query && data.query.pages ? Object.values(data.query.pages) : [];
          for (const p of pages) {
            const info = p.imageinfo && p.imageinfo[0];
            if (!info) continue;
            const dateStr = info.extmetadata && info.extmetadata.DateTimeOriginal ? info.extmetadata.DateTimeOriginal.value : "";
            const yearMatch = dateStr.match(/\b(20\d\d|19\d\d)\b/);
            const year = yearMatch ? parseInt(yearMatch[1], 10) : 2018;
            if (year < 2005) continue;
            const url = info.thumburl || info.url;
            const rawDesc =
              info.extmetadata && info.extmetadata.ImageDescription
                ? info.extmetadata.ImageDescription.value.replace(/<[^>]*>/g, "").trim()
                : p.title.replace(/^File:/, "");
            addPhoto(url, rawDesc.slice(0, 140), year);
          }
        }
      } catch {
        // Ignore network errors
      }
    }

    // 3. Wikipedia summary & media-list (filtered for current photos)
    const mainImg = await fetchWikiImage(stop.wiki);
    if (mainImg) addPhoto(mainImg, stop.name, 2020);

    if (stop.wiki && photos.length < 8) {
      try {
        const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/media-list/${stop.wiki}`);
        if (res.ok) {
          const data = await res.json();
          const items = Array.isArray(data.items) ? data.items : [];
          for (const item of items) {
            if (item.type !== "image") continue;
            const srcSet = item.srcset || [];
            const best = srcSet[srcSet.length - 1] || item.original;
            const src = best && best.src ? (best.src.startsWith("//") ? "https:" + best.src : best.src) : null;
            const cap = item.caption && item.caption.text ? item.caption.text.trim() : "";
            addPhoto(src, cap, 2016);
          }
        }
      } catch {
        // Ignore
      }
    }

    // Sort newest first and limit to 8 current photos
    photos.sort((a, b) => b.year - a.year);
    const finalPhotos = photos.slice(0, 8);
    galleryCache.set(stop.id, finalPhotos);
    return finalPhotos;
  }

  function renderGallerySlide() {
    if (!currentGalleryPhotos.length) {
      galleryMainWrapEl.innerHTML = `<div class="gallery-loading">No se encontraron fotos adicionales en Wikimedia para este punto.</div>`;
      galleryCaptionEl.textContent = "";
      galleryThumbsEl.innerHTML = "";
      return;
    }

    const current = currentGalleryPhotos[currentGalleryIndex];
    galleryMainWrapEl.innerHTML = `<img src="${current.url}" alt="${galleryTitleEl.textContent}" />`;
    galleryCaptionEl.textContent = current.caption
      ? `${currentGalleryIndex + 1}/${currentGalleryPhotos.length} · ${current.caption}`
      : `Foto ${currentGalleryIndex + 1} de ${currentGalleryPhotos.length}`;

    galleryThumbsEl.innerHTML = "";
    currentGalleryPhotos.forEach((photo, idx) => {
      const thumb = document.createElement("img");
      thumb.src = photo.url;
      thumb.className = `gallery-thumb ${idx === currentGalleryIndex ? "active" : ""}`;
      thumb.alt = `Miniatura ${idx + 1}`;
      thumb.addEventListener("click", () => {
        currentGalleryIndex = idx;
        renderGallerySlide();
      });
      galleryThumbsEl.appendChild(thumb);
    });
  }

  async function openGalleryModal(stop, day) {
    galleryModalEl.hidden = false;
    galleryTitleEl.textContent = stop.name;
    gallerySubtitleEl.textContent = `Día ${day.day} · ${day.zone} · ${stop.environment}`;
    galleryBadgesEl.innerHTML = `
      <span class="badge time">${stop.time}</span>
      <span class="badge ${stop.category}">${CAT_LABELS[stop.category]}</span>
      ${stop.isSunset ? `<span class="badge sunset-tag">🌅 Golden Hour / Anochecer</span>` : ""}
    `;
    galleryDescEl.textContent = stop.description;
    galleryTipEl.innerHTML = `💡 <strong>Qué hacer / Tip:</strong> ${stop.tip}`;
    galleryTiktokLinkEl.href = getTikTokUrl(stop);
    galleryTiktokLinkEl.onclick = (e) => openTikTokSmart(stop, e);

    galleryMainWrapEl.innerHTML = `<div class="gallery-loading">Cargando varias fotos del lugar...</div>`;
    galleryCaptionEl.textContent = "";
    galleryThumbsEl.innerHTML = "";

    currentGalleryPhotos = await fetchPlaceGallery(stop);
    currentGalleryIndex = 0;
    renderGallerySlide();
  }
  // Fetch Wikipedia thumbnail with CORS & caching + Commons fallback so preview images always appear
  async function fetchWikiImage(wikiTitle) {
    if (!wikiTitle) return null;
    if (wikiImageCache.has(wikiTitle)) return wikiImageCache.get(wikiTitle);

    try {
      const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${wikiTitle}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Wiki fetch failed");
      const data = await res.json();
      const imgUrl = (data.thumbnail && data.thumbnail.source) || (data.originalimage && data.originalimage.source) || null;
      if (imgUrl && isLikelyCurrentPhoto(imgUrl)) {
        wikiImageCache.set(wikiTitle, imgUrl);
        return imgUrl;
      }
    } catch {
      // Fall through to null
    }
    wikiImageCache.set(wikiTitle, null);
    return null;
  }

  const previewCache = new Map();
  async function fetchCardPreviewImage(stop) {
    if (previewCache.has(stop.id)) return previewCache.get(stop.id);

    // 1. Try Wikipedia summary image
    const wikiImg = await fetchWikiImage(stop.wiki);
    if (wikiImg) {
      previewCache.set(stop.id, wikiImg);
      return wikiImg;
    }

    // 2. Fallback to Wikimedia Commons Search by stop name + New York
    const cleanTitle = stop.name.replace(/\(.*?\)/g, "").split("&")[0].split(":")[0].trim();
    try {
      const searchUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(cleanTitle + " Lisbon")}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url&iiurlwidth=500&format=json&origin=*`;
      const res = await fetch(searchUrl);
      if (res.ok) {
        const data = await res.json();
        const pages = data.query && data.query.pages ? Object.values(data.query.pages) : [];
        for (const p of pages) {
          const info = p.imageinfo && p.imageinfo[0];
          const url = info && (info.thumburl || info.url);
          if (url && isLikelyCurrentPhoto(url, p.title)) {
            previewCache.set(stop.id, url);
            return url;
          }
        }
      }
    } catch {
      // Ignore
    }

    // 3. Fallback to Wikimedia Commons Geosearch within 300m
    if (stop.lat && stop.lng) {
      try {
        const geoUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${stop.lat}|${stop.lng}&ggsradius=300&ggslimit=6&ggsnamespace=6&prop=imageinfo&iiprop=url&iiurlwidth=500&format=json&origin=*`;
        const res = await fetch(geoUrl);
        if (res.ok) {
          const data = await res.json();
          const pages = data.query && data.query.pages ? Object.values(data.query.pages) : [];
          for (const p of pages) {
            const info = p.imageinfo && p.imageinfo[0];
            const url = info && (info.thumburl || info.url);
            if (url && isLikelyCurrentPhoto(url, p.title)) {
              previewCache.set(stop.id, url);
              return url;
            }
          }
        }
      } catch {
        // Ignore
      }
    }

    previewCache.set(stop.id, null);
    return null;
  }

  function getAllDayStops(day) {
    const extra = addedStopsByDay[day.day] || [];
    return [...day.stops, ...extra];
  }

  function getActiveStops(day) {
    return getAllDayStops(day).filter((s) => !removedStops.has(s.id));
  }

  function saveRemoved() {
    localStorage.setItem(REMOVED_KEY, JSON.stringify([...removedStops]));
  }

  function saveAdded() {
    localStorage.setItem(ADDED_KEY, JSON.stringify(addedStopsByDay));
  }

  function getFilteredDays() {
    return ITINERARY_DAYS.filter((d) => {
      const matchesZone = currentZone === "all" || d.zone === currentZone;
      if (!matchesZone) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const inDay =
        d.title.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.zone.toLowerCase().includes(q);
      const inStops = d.stops.some(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.tip.toLowerCase().includes(q)
      );
      return inDay || inStops;
    });
  }

  function renderSidebar() {
    const days = getFilteredDays();
    daysListEl.innerHTML = "";

    if (!days.length) {
      daysListEl.innerHTML = `<p style="padding:14px;color:var(--muted);font-size:0.82rem;">No hay días que coincidan con tu búsqueda.</p>`;
      return;
    }

    days.forEach((d) => {
      const idx = ITINERARY_DAYS.findIndex((item) => item.day === d.day);
      const activeStops = getActiveStops(d);
      const doneCount = activeStops.filter((s) => checkedStops.has(s.id)).length;
      const card = document.createElement("div");
      card.className = `day-card ${idx === currentDayIndex ? "active" : ""}`;
      const cardLabel = d.isExtraZone ? `Guía ${d.zone}: ${d.title}` : `Día ${d.day}: ${d.title}`;
      card.innerHTML = `
        <div class="day-card-top">
          <span class="day-card-zone">${d.zone}</span>
          <span>${d.dateLabel}</span>
        </div>
        <div class="day-card-title">${cardLabel}</div>
        <div class="day-card-sub">
          <span>🌅 Anochece ${d.sunset}</span>
          <span>${doneCount}/${activeStops.length} listos</span>
        </div>
      `;
      card.addEventListener("click", () => {
        currentDayIndex = idx;
        showAllZonesMap = false;
        renderAll();
        // On mobile, jump to the Ruta tab after picking a day
        if (window.innerWidth <= 860 && workspaceEl) {
          setMobileView("main");
        }
      });
      daysListEl.appendChild(card);
    });
  }

  function renderHero(day) {
    sunriseEl.textContent = day.sunrise;
    goldenEl.textContent = day.goldenHour;
    sunsetEl.textContent = day.sunset;

    heroZoneEl.textContent = day.isExtraZone ? `${day.zone} · Guía de zona` : `${day.zone} · Día ${day.day} de 5`;
    heroDateEl.textContent = `${day.dateLabel} · Anochece ${day.sunset}`;
    heroTitleEl.textContent = day.title;
    heroDescEl.textContent = day.description;
    heroTransitEl.textContent = day.transit;
    heroSunsetTipEl.textContent = day.sunsetTip;
    heroWinterTipEl.textContent = day.winterTip;

    const removedInDay = getAllDayStops(day).filter((s) => removedStops.has(s.id)).length;
    removedCountEl.textContent = removedInDay;
  }

  function renderTimeline(day) {
    timelineEl.innerHTML = "";
    const activeStops = getActiveStops(day);
    const stops = activeStops.filter((s) => currentCat === "all" || s.category === currentCat);

    if (!stops.length) {
      timelineEl.innerHTML = `<p style="color:var(--muted);padding:16px;">No quedan paradas visibles en este filtro. Usa <strong>✨ Añadir spots extra</strong> para sumar alternativas o restaurar las descartadas.</p>`;
      return;
    }

    stops.forEach((stop) => {
      const originalIndex = activeStops.findIndex((s) => s.id === stop.id) + 1;
      const isChecked = checkedStops.has(stop.id);
      const isCompared = compareList.some((c) => c.id === stop.id);

      const card = document.createElement("article");
      card.className = `stop-card ${stop.isSunset ? "sunset-highlight" : ""}`;
      card.innerHTML = `
        <div class="stop-img-wrap" id="img-wrap-${stop.id}">
          <div class="stop-img-fallback">
            <span>${CAT_ICONS[stop.category]}</span>
            <div>Cargando foto...</div>
          </div>
          <div class="stop-num">${originalIndex}</div>
        </div>
        <div class="stop-body">
          <div>
            <div class="stop-header">
              <div>
                <div class="stop-badges">
                  <span class="badge time">${stop.time}</span>
                  <span class="badge ${stop.category}">${CAT_LABELS[stop.category]}</span>
                  <span class="badge time">${stop.environment}</span>
                  ${stop.isSunset ? `<span class="badge sunset-tag">🌅 Golden Hour / Anochecer</span>` : ""}
                </div>
                <h3 class="stop-title">${stop.name}</h3>
              </div>
            </div>
            <p class="stop-desc">${stop.description}</p>
          </div>

          <div class="stop-tip">💡 <strong>Tip:</strong> ${stop.tip}</div>

          <div class="stop-actions">
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn-mini focus-map-btn">📍 Ver en mapa</button>
              <button class="btn-mini compare-btn ${isCompared ? "selected" : ""}">
                ${isCompared ? "✓ En contraste" : "⚖️ Contrastar"}
              </button>
              <a class="btn-tiktok" href="${getTikTokUrl(stop)}" target="_blank" rel="noopener noreferrer">🎵 TikTok</a>
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <label class="check-label">
                <input type="checkbox" ${isChecked ? "checked" : ""} />
                Visitado
              </label>
              <button class="btn-remove" title="Quitar esta parada del itinerario">🗑️ Quitar</button>
            </div>
          </div>
        </div>
      `;

      // Load real preview image asynchronously (Wikipedia + Commons fallback)
      fetchCardPreviewImage(stop).then((imgUrl) => {
        const wrap = document.getElementById(`img-wrap-${stop.id}`);
        if (!wrap) return;
        if (imgUrl) {
          wrap.innerHTML = `<img src="${imgUrl}" alt="${stop.name}" loading="lazy" /><div class="stop-num">${originalIndex}</div><div class="stop-img-hint">🔍 Ver galería</div>`;
        } else {
          wrap.innerHTML = `<div class="stop-img-fallback"><span>${CAT_ICONS[stop.category]}</span><div>${stop.zone || day.zone}</div></div><div class="stop-num">${originalIndex}</div><div class="stop-img-hint">🔍 Ver galería</div>`;
        }
      });

      card.querySelector(".stop-img-wrap").addEventListener("click", () => {
        openGalleryModal(stop, day);
      });

      card.querySelector(".btn-tiktok").addEventListener("click", (e) => {
        openTikTokSmart(stop, e);
      });

      card.querySelector(".focus-map-btn").addEventListener("click", () => {
        showAllZonesMap = false;
        if (window.innerWidth <= 860 && workspaceEl) {
          setMobileView("map");
          setTimeout(() => map.flyTo([stop.lat, stop.lng], 16, { duration: 0.7 }), 120);
        } else {
          renderMap(day);
          map.flyTo([stop.lat, stop.lng], 16, { duration: 0.7 });
        }
      });

      card.querySelector(".compare-btn").addEventListener("click", () => {
        toggleCompare({ ...stop, dayTitle: day.title, dayNum: day.day, sunset: day.sunset });
      });

      card.querySelector('input[type="checkbox"]').addEventListener("change", (e) => {
        if (e.target.checked) checkedStops.add(stop.id);
        else checkedStops.delete(stop.id);
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...checkedStops]));
        renderSidebar();
      });

      card.querySelector(".btn-remove").addEventListener("click", () => {
        removedStops.add(stop.id);
        compareList = compareList.filter((c) => c.id !== stop.id);
        compareCountEl.textContent = compareList.length;
        saveRemoved();
        renderAll();
      });

      timelineEl.appendChild(card);
    });
  }

  function renderMap(day) {
    routeLayerGroup.clearLayers();

    if (showAllZonesMap) {
      mapTitleEl.textContent = "Mapa Global · Las 9 Zonas (Sin saltos)";
      const allBounds = [];

      ITINERARY_DAYS.forEach((d) => {
        const active = getActiveStops(d);
        if (!active.length) return;
        const latlngs = active.map((s) => [s.lat, s.lng]);
        allBounds.push(...latlngs);
        const poly = L.polyline(latlngs, {
          color: d.color,
          weight: 4,
          opacity: 0.85
        }).addTo(routeLayerGroup);

        poly.bindPopup(`<strong>Día ${d.day} (${d.zone})</strong><br>${d.title}<br>🌅 Anochecer: ${d.sunset}`);

        const first = active[0];
        const marker = L.marker([first.lat, first.lng], {
          icon: L.divIcon({
            className: "",
            html: `<div class="custom-pin" style="background:${d.color}">D${d.day}</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14]
          })
        }).addTo(routeLayerGroup);

        marker.on("click", () => {
          currentDayIndex = d.day - 1;
          showAllZonesMap = false;
          renderAll();
        });
      });

      if (allBounds.length) map.fitBounds(allBounds, { padding: [30, 30] });
      return;
    }

    mapTitleEl.textContent = day.isExtraZone ? `Mapa de Ruta · ${day.zone}` : `Mapa de Ruta · Día ${day.day} (${day.zone})`;
    const activeStops = getActiveStops(day);
    const stops = activeStops.filter((s) => currentCat === "all" || s.category === currentCat);
    const latlngs = stops.map((s) => [s.lat, s.lng]);

    if (latlngs.length > 1) {
      L.polyline(latlngs, {
        color: "#38bdf8",
        weight: 4,
        opacity: 0.85,
        dashArray: "6, 6"
      }).addTo(routeLayerGroup);
    }

    stops.forEach((s) => {
      const idx = activeStops.findIndex((item) => item.id === s.id) + 1;
      const icon = L.divIcon({
        className: "",
        html: `<div class="custom-pin pin-${s.category}">${idx}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });

      const marker = L.marker([s.lat, s.lng], { icon }).addTo(routeLayerGroup);
      marker.bindPopup(
        `<div style="min-width:190px;color:#0f172a;">
          <strong>${idx}. ${s.name}</strong><br/>
          <small>${s.time} · ${CAT_LABELS[s.category]}</small><br/>
          <p style="margin:6px 0 0;font-size:12px;">${s.tip}</p>
        </div>`
      );
    });

    if (latlngs.length) {
      map.fitBounds(latlngs, { padding: [40, 40], maxZoom: 15 });
    }
  }

  function toggleCompare(stopObj) {
    const existingIdx = compareList.findIndex((c) => c.id === stopObj.id);
    if (existingIdx >= 0) {
      compareList.splice(existingIdx, 1);
    } else {
      if (compareList.length >= 2) compareList.shift();
      compareList.push(stopObj);
    }
    compareCountEl.textContent = compareList.length;
    renderTimeline(ITINERARY_DAYS[currentDayIndex]);
  }

  async function openCompareModal() {
    compareModalEl.hidden = false;
    if (!compareList.length) {
      compareGridEl.innerHTML = `<p style="color:var(--muted);font-size:0.9rem;">Selecciona hasta 2 paradas con el botón <strong>⚖️ Contrastar</strong> en cualquier día (por ejemplo, <em>Top of the Rock</em> vs <em>Edge</em>, o <em>The Met</em> vs <em>Guggenheim</em>) para compararlas lado a lado.</p>`;
      return;
    }

    compareGridEl.innerHTML = "";
    for (const item of compareList) {
      const imgUrl = await fetchWikiImage(item.wiki);
      const col = document.createElement("div");
      col.className = "compare-col";
      col.innerHTML = `
        ${imgUrl ? `<img src="${imgUrl}" alt="${item.name}" />` : `<div style="height:200px;display:grid;place-items:center;background:var(--surface-2);font-size:2.5rem;">${CAT_ICONS[item.category]}</div>`}
        <div class="compare-body">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="badge ${item.category}">${CAT_LABELS[item.category]}</span>
            <span class="badge time">Día ${item.dayNum} · ${item.time}</span>
          </div>
          <h4>${item.name}</h4>
          <p style="color:var(--muted);line-height:1.45;">${item.description}</p>
          <div><strong>Ambiente:</strong> ${item.environment}</div>
          <div><strong>Anochecer ese día:</strong> ${item.sunset}</div>
          <div class="stop-tip">💡 ${item.tip}</div>
        </div>
      `;
      compareGridEl.appendChild(col);
    }
  }

  function openBonusModal() {
    const day = ITINERARY_DAYS[currentDayIndex];
    bonusModalEl.hidden = false;
    bonusTitleEl.textContent = `Spots extra para ${day.zone} (Día ${day.day})`;

    const existingIds = new Set(getAllDayStops(day).map((s) => s.id));
    const zoneBonus = (typeof BONUS_SPOTS !== "undefined" && BONUS_SPOTS[day.zone]) || [];
    const availableBonus = zoneBonus.filter((b) => !existingIds.has(b.id) || removedStops.has(b.id));

    bonusListEl.innerHTML = "";
    if (!availableBonus.length) {
      bonusListEl.innerHTML = `<p style="color:var(--muted);font-size:0.84rem;">Ya añadiste todos los spots extra de esta zona.</p>`;
    } else {
      availableBonus.forEach((b) => {
        const row = document.createElement("div");
        row.className = "bonus-item";
        row.innerHTML = `
          <div class="bonus-item-info">
            <div class="stop-badges" style="margin-bottom:4px;">
              <span class="badge ${b.category}">${CAT_LABELS[b.category]}</span>
              <span class="badge time">${b.environment}</span>
            </div>
            <h4>${b.name}</h4>
            <p>${b.description}</p>
          </div>
          <button class="btn-compare" style="white-space:nowrap;">+ Añadir</button>
        `;
        row.querySelector("button").addEventListener("click", () => {
          removedStops.delete(b.id);
          saveRemoved();
          if (!existingIds.has(b.id)) {
            if (!addedStopsByDay[day.day]) addedStopsByDay[day.day] = [];
            addedStopsByDay[day.day].push({ ...b, id: `${b.id}-d${day.day}` });
            saveAdded();
          }
          renderAll();
          openBonusModal();
        });
        bonusListEl.appendChild(row);
      });
    }

    const removedInDay = getAllDayStops(day).filter((s) => removedStops.has(s.id));
    if (removedInDay.length) {
      removedSectionEl.hidden = false;
      removedListEl.innerHTML = "";
      removedInDay.forEach((r) => {
        const row = document.createElement("div");
        row.className = "bonus-item";
        row.innerHTML = `
          <div class="bonus-item-info">
            <h4>${r.name}</h4>
            <p>${r.time} · ${CAT_LABELS[r.category]}</p>
          </div>
          <button class="btn-mini">↩️ Restaurar</button>
        `;
        row.querySelector("button").addEventListener("click", () => {
          removedStops.delete(r.id);
          saveRemoved();
          renderAll();
          openBonusModal();
        });
        removedListEl.appendChild(row);
      });
    } else {
      removedSectionEl.hidden = true;
    }
  }

  function renderAll() {
    const day = ITINERARY_DAYS[currentDayIndex];
    renderSidebar();
    renderHero(day);
    renderTimeline(day);
    renderMap(day);
  }

  // Event Listeners
  searchInputEl.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderSidebar();
  });

  zoneChipsEl.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    zoneChipsEl.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    currentZone = btn.dataset.zone;
    renderSidebar();
  });

  catFiltersEl.addEventListener("click", (e) => {
    const btn = e.target.closest(".cat-btn");
    if (!btn) return;
    catFiltersEl.querySelectorAll(".cat-btn").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    currentCat = btn.dataset.cat;
    const day = ITINERARY_DAYS[currentDayIndex];
    renderTimeline(day);
    renderMap(day);
  });

  document.getElementById("fitBoundsBtn").addEventListener("click", () => {
    showAllZonesMap = false;
    renderMap(ITINERARY_DAYS[currentDayIndex]);
  });

  document.getElementById("toggleAllDaysBtn").addEventListener("click", () => {
    showAllZonesMap = !showAllZonesMap;
    renderMap(ITINERARY_DAYS[currentDayIndex]);
  });

  document.getElementById("viewAllRoutesBtn").addEventListener("click", () => {
    showAllZonesMap = true;
    renderMap(ITINERARY_DAYS[currentDayIndex]);
  });

  document.getElementById("openCompareBtn").addEventListener("click", openCompareModal);
  document.getElementById("closeCompareBtn").addEventListener("click", () => {
    compareModalEl.hidden = true;
  });
  compareModalEl.addEventListener("click", (e) => {
    if (e.target === compareModalEl) compareModalEl.hidden = true;
  });

  document.getElementById("openBonusBtn").addEventListener("click", openBonusModal);
  document.getElementById("closeBonusBtn").addEventListener("click", () => {
    bonusModalEl.hidden = true;
  });
  bonusModalEl.addEventListener("click", (e) => {
    if (e.target === bonusModalEl) bonusModalEl.hidden = true;
  });

  // Gallery Modal listeners
  document.getElementById("closeGalleryBtn").addEventListener("click", () => {
    galleryModalEl.hidden = true;
  });
  galleryModalEl.addEventListener("click", (e) => {
    if (e.target === galleryModalEl) galleryModalEl.hidden = true;
  });
  document.getElementById("galleryPrevBtn").addEventListener("click", () => {
    if (!currentGalleryPhotos.length) return;
    currentGalleryIndex = (currentGalleryIndex - 1 + currentGalleryPhotos.length) % currentGalleryPhotos.length;
    renderGallerySlide();
  });
  document.getElementById("galleryNextBtn").addEventListener("click", () => {
    if (!currentGalleryPhotos.length) return;
    currentGalleryIndex = (currentGalleryIndex + 1) % currentGalleryPhotos.length;
    renderGallerySlide();
  });
  document.addEventListener("keydown", (e) => {
    if (galleryModalEl.hidden) return;
    if (e.key === "Escape") galleryModalEl.hidden = true;
    if (e.key === "ArrowLeft" && currentGalleryPhotos.length) {
      currentGalleryIndex = (currentGalleryIndex - 1 + currentGalleryPhotos.length) % currentGalleryPhotos.length;
      renderGallerySlide();
    }
    if (e.key === "ArrowRight" && currentGalleryPhotos.length) {
      currentGalleryIndex = (currentGalleryIndex + 1) % currentGalleryPhotos.length;
      renderGallerySlide();
    }
  });

  // Load shared state from URL (?state=...) if present
  (function loadSharedStateFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get("state");
      if (!raw) return;
      const decoded = JSON.parse(decodeURIComponent(escape(atob(raw))));
      if (Array.isArray(decoded.removed)) {
        removedStops = new Set(decoded.removed);
        saveRemoved();
      }
      if (Array.isArray(decoded.checked)) {
        checkedStops = new Set(decoded.checked);
        localStorage.setItem(STORAGE_KEY, JSON.stringify([...checkedStops]));
      }
      if (decoded.added && typeof decoded.added === "object") {
        addedStopsByDay = decoded.added;
        saveAdded();
      }
    } catch {
      // Ignore malformed share state
    }
  })();

  function getExportPayload() {
    return {
      removed: [...removedStops],
      checked: [...checkedStops],
      added: addedStopsByDay
    };
  }

  // Share Modal listeners
  document.getElementById("openShareBtn").addEventListener("click", () => {
    shareFeedbackEl.textContent = "";
    shareModalEl.hidden = false;
  });
  document.getElementById("closeShareBtn").addEventListener("click", () => {
    shareModalEl.hidden = true;
  });
  shareModalEl.addEventListener("click", (e) => {
    if (e.target === shareModalEl) shareModalEl.hidden = true;
  });
  document.getElementById("copyShareLinkBtn").addEventListener("click", async () => {
    const json = JSON.stringify(getExportPayload());
    const encoded = btoa(unescape(encodeURIComponent(json)));
    const url = `${window.location.origin}${window.location.pathname}?state=${encoded}`;
    try {
      await navigator.clipboard.writeText(url);
      shareFeedbackEl.textContent = "✓ Enlace copiado al portapapeles con tus cambios actuales.";
    } catch {
      shareFeedbackEl.textContent = `Copia este enlace: ${url}`;
    }
  });
  document.getElementById("exportJsonBtn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(getExportPayload(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "lisboa-ruta-personalizada.json";
    a.click();
    URL.revokeObjectURL(a.href);
    shareFeedbackEl.textContent = "✓ Archivo lisboa-ruta-personalizada.json descargado.";
  });
  document.getElementById("importJsonInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (Array.isArray(parsed.removed)) {
          removedStops = new Set(parsed.removed);
          saveRemoved();
        }
        if (Array.isArray(parsed.checked)) {
          checkedStops = new Set(parsed.checked);
          localStorage.setItem(STORAGE_KEY, JSON.stringify([...checkedStops]));
        }
        if (parsed.added && typeof parsed.added === "object") {
          addedStopsByDay = parsed.added;
          saveAdded();
        }
        renderAll();
        shareFeedbackEl.textContent = "✓ Cambios importados correctamente.";
      } catch {
        shareFeedbackEl.textContent = "Error: el archivo JSON no es válido.";
      }
    };
    reader.readAsText(file);
  });

  function setMobileView(view) {
    if (!workspaceEl || !mobileTabsEl) return;
    workspaceEl.dataset.mobileView = view;
    mobileTabsEl.querySelectorAll(".mobile-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === view);
    });
    if (view === "map") {
      setTimeout(() => {
        map.invalidateSize();
        renderMap(ITINERARY_DAYS[currentDayIndex]);
      }, 60);
    }
  }

  if (mobileTabsEl) {
    mobileTabsEl.addEventListener("click", (e) => {
      const btn = e.target.closest(".mobile-tab");
      if (!btn) return;
      setMobileView(btn.dataset.view);
    });
  }

  // Initial render
  renderAll();
})();
