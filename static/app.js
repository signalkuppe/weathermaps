/* Weathermaps: frontend. Everything that depends on area, models and fields
   comes from /api/meta and /api/runs: there are no fixed coordinates or thresholds here. */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // Home Screen app in portrait (iOS 26): the page starts below the clock but iOS still shortens it
  // by the height of the status bar (e.g. 812 px out of 874), leaving an empty strip at the bottom. Here the page takes
  // the full screen height (--app-h, see html/body in style.css). Not needed in landscape or in the browser.
  // iOS only: on Android the screen also includes the status bar and the navigation bar, which stay visible, and
  // a page taller than the window ended up with its bottom (the controls panel) under the navigation bar.
  // Registered before Leaflet and Mapbox: on resize the new size is ready when they recompute.
  const IOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  function fixAppHeight() {
    const app =
      IOS &&
      (window.matchMedia?.("(display-mode: standalone)").matches ||
        navigator.standalone === true);
    const full = Math.max(screen.width, screen.height);
    const portrait = innerHeight > innerWidth;
    const root = document.documentElement.style;
    if (app && portrait && innerHeight < full)
      root.setProperty("--app-h", `${full}px`);
    else root.removeProperty("--app-h");
  }
  fixAppHeight();
  window.addEventListener("resize", fixAppHeight);
  // iOS: Mapbox draws at window.devicePixelRatio and has no option to lower it (the "pixelRatio" option of the Map was
  // ignored). At 3× a fast pinch in and out fills the GPU memory: the screen flickers and Safari drops the WebGL
  // context, freezing the map. At 2× the difference is hardly visible and every framebuffer and tile texture takes
  // less than half the memory. Set before Leaflet and Mapbox create their canvases; the whole page uses 2×.
  if (IOS && (window.devicePixelRatio || 1) > 2) {
    try {
      Object.defineProperty(window, "devicePixelRatio", {
        configurable: true,
        get: () => 2,
      });
    } catch {
      /* not redefinable: stays at 3× */
    }
  }
  // the start screen (index.html), kept to show it again before reloading for a new version of the app
  const STARTUP_HTML =
    document.getElementById("startup-loader")?.outerHTML || "";

  const ui = {
    model: $("model"),
    varSel: $("var"),
    varRow: $("var-row"),
    run: $("run"),
    mode: $("mode"),
    modeRow: $("mode-row"),
    step: $("step"),
    prev: $("prev"),
    next: $("next"),
    play: $("play"),
    opacity: $("opacity"),
    crisp: $("crisp"),
    ranking: $("ranking"),
    valid: $("valid"),
    range: $("range"),
    status: $("status"),
    attrib: $("attrib"),
    base: $("base"),
    borders: $("borders"),
    bordersOpacity: $("borders-opacity"),
    iso: $("iso"),
    isoRow: $("iso-row"),
    snow: $("snow"),
    snowRow: $("snow-row"),
    isoText: $("iso-text"),
    legend: $("legend"),
    probe: $("probe"),
    panel: $("panel"),
    collapse: $("collapse"),
    fab: $("fab"), // phones: round menu button next to the bottom bar
    badge: $("badge"),
    badgeText: $("badge-text"),
    mPlay: $("m-play"),
    runAge: $("run-age"),
    runLate: $("run-late"),
    runLive: $("run-live"),
    runLiveText: $("run-live-text"),
    refresh: $("refresh"),
    runLiveNote: $("run-live-note"),
    pointsBox: $("points-box"),
    points: $("points"),
    loading: $("loading"),
    nodata: $("nodata"),
    nodataTitle: $("nodata-title"),
    nodataText: $("nodata-text"),
    placeQ: $("place-q"),
    placeResults: $("place-results"),
    placesEdit: $("places-edit"),
    folders: $("folders"),
    folderNew: $("folder-new"),
    modelInfo: $("model-info"),
    modelInfoBtn: $("model-info-btn"),
    privacyOpen: $("privacy-open"),
    privacyDialog: $("privacy-dialog"),
    privacyClose: $("privacy-close"),
  };

  ui.privacyOpen.addEventListener("click", () => {
    ui.privacyDialog.showModal();
    ui.privacyClose.focus();
  });
  ui.privacyClose.addEventListener("click", () => ui.privacyDialog.close());
  ui.privacyDialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    ui.privacyDialog.close();
  });

  // ---------- release notes: the "## <version>" section of CHANGELOG.md (changelog.md next to the page), shown
  // only on request from Info e crediti. Between two tags (local "v1.0.0-rc17+3") the base tag is used; a version
  // without a section shows the newest one.
  const changelogDialog = $("changelog-dialog");
  /** The few Markdown forms CHANGELOG.md uses: ### headings, "- " lists, paragraphs, **bold**, `code`, links. */
  function changelogHtml(md) {
    const esc = (t) =>
      t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const inline = (t) =>
      esc(t)
        .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
        .replace(/`(.+?)`/g, "<code>$1</code>")
        .replace(
          /\[([^\]]+)\]\((https?:[^)\s]+)\)/g,
          '<a href="$2" target="_blank" rel="noopener">$1</a>',
        );
    let html = "";
    let list = false;
    let para = [];
    const flush = () => {
      if (para.length) html += `<p>${inline(para.join(" "))}</p>`;
      para = [];
      if (list) html += "</ul>";
      list = false;
    };
    for (const line of md.split("\n")) {
      const t = line.trim();
      if (!t) flush();
      else if (t.startsWith("### ")) {
        flush();
        html += `<h3>${inline(t.slice(4))}</h3>`;
      } else if (t.startsWith("- ")) {
        if (para.length) flush();
        if (!list) html += "<ul>";
        list = true;
        html += `<li>${inline(t.slice(2))}</li>`;
      } else para.push(t);
    }
    flush();
    return html;
  }
  async function openChangelog() {
    const text = $("changelog-text");
    text.textContent = "Carico le novità…";
    if (!changelogDialog.open) changelogDialog.showModal();
    $("changelog-close").focus();
    try {
      const md = await fetch("changelog.md", { cache: "no-cache" }).then(
        (r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))),
      );
      // sections: "## v1.0.0-rc17" followed by its lines, newest first; comments dropped
      const sections = md
        .replace(/<!--[\s\S]*?-->/g, "")
        .split(/^## /m)
        .slice(1)
        .map((s) => {
          const nl = s.indexOf("\n");
          return { tag: s.slice(0, nl).trim().split(/\s/)[0], body: s.slice(nl + 1) };
        });
      const version = (meta?.version || "").split("+")[0];
      const section = sections.find((s) => s.tag === version) || sections[0];
      if (!section) throw new Error("vuoto");
      $("changelog-title").textContent = `Novità · ${section.tag}`;
      text.innerHTML = changelogHtml(section.body);
    } catch {
      text.textContent = "Le novità non sono disponibili in questo momento.";
    }
  }
  $("changelog-open").addEventListener("click", openChangelog);
  $("changelog-close").addEventListener("click", () => changelogDialog.close());
  changelogDialog.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    changelogDialog.close();
  });

  // run: always the model's latest complete run (no longer chosen by hand)
  const state = {
    model: "gfs",
    var: "t850",
    run: null,
    step: null, // time shown (with accumulations: inside the range)
    // accumulations: slider range (fixed until you move it, the whole run on opening) and accumulation kind
    // ("total" = since the start of the range, "hours" = the last `hours` hours). `mode` follows from it (see syncMode)
    rangeFrom: null,
    rangeTo: null,
    cum: "total",
    mode: null,
    opacity: 0.7,
    crisp: false,
    iso: true,
    snow: true, // snow hatching on the precipitation maps
    ranking: true, // ranking number in the place circles (map and list)
    hours: 3,
    base: "topo",
    // choices of the share dialog, remembered on the device
    shareTable: false, // table with the places' values in the shared image
    shareRatio: "full", // see SHARE_FORMATS
    sharePoints: true, // places in the image, on the model maps
    sharePointsExtra: false, // the same over radar and the other extra layers, where they only have the name
    borders: "regions",
    bordersOpacity: 1,
    extra: "none",
  }; // defaults: Outdoors, colours at 70%, borders down to regions at full contrast, smooth cells
  // "static": site published on GitHub Pages (pre-generated JSON files, no server)
  const STATIC = document.documentElement.dataset.mode === "static";
  let publishedAt = null; // static only: when the data were published
  let meta = null;
  let runs = null;
  let current = null; // /api/field response shown
  let currentContour = null; // field of the lines in combined entries (e.g. freezing level over precipitation)
  let currentArrows = null; // wind components in combined entries with arrows (e.g. 700 hPa wind over precipitation)
  let currentSnow = null; // snow over the same period, for the hatching on the precipitation maps
  let overlay = null;
  // sharing over the live map (see liveStart): declared here, it is read by the map's tooltip, menu and popup
  const live = {
    on: false,
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    pin: null,
    seq: 0,
    timer: null,
  };
  let menuLL = null; // point of the open map menu (right click, or tap on touch devices), see openMapMenu
  let playTimer = null;
  let playbackSelection = null;
  /** Downloaded fields and the ones derived from them (accumulations, wind speed, weighted lines), most recently used
   *  last. Kept within a budget of grid cells: an ICON-CH1 field has ~650k cells, ~8 MB in memory between the value
   *  list and its Float32Array, and without a limit browsing steps, variables and models for a while grew the page by
   *  hundreds of MB (on iPhone Safari then drops the WebGL context or reloads the page). Evicted fields come back from
   *  the browser's HTTP cache; their colour images stay (fieldImage is keyed by the cache key, see cacheKeys). */
  const FIELD_BUDGET = IOS ? 6e6 : 16e6; // cells
  const cacheKeys = new WeakMap(); // resolved field -> its cache key
  const cellsOf = (f) => {
    if (!f || typeof f !== "object") return 0;
    let n = (f.values?.length || 0) + (f.u?.length || 0) + (f.v?.length || 0);
    for (const x of Object.values(f.extra || {})) n += cellsOf(x);
    return n;
  };
  class FieldCache extends Map {
    sizes = new Map();
    get(k) {
      const v = super.get(k);
      if (v !== undefined) {
        super.delete(k);
        super.set(k, v);
      }
      return v;
    }
    set(k, v) {
      super.delete(k);
      super.set(k, v);
      this.sizes.delete(k);
      Promise.resolve(v)
        .then((f) => {
          if (super.get(k) !== v) return;
          if (f && typeof f === "object") cacheKeys.set(f, k);
          this.sizes.set(k, cellsOf(f));
          this.trim();
        })
        .catch(() => {});
      return this;
    }
    delete(k) {
      this.sizes.delete(k);
      return super.delete(k);
    }
    trim() {
      let total = 0;
      for (const n of this.sizes.values()) total += n;
      for (const k of this.keys()) {
        if (total <= FIELD_BUDGET || this.size <= 8) break; // the last few always stay (current step and neighbours)
        total -= this.sizes.get(k) || 0;
        this.delete(k);
      }
    }
  }
  const cache = new FieldCache();

  const intervalSliders = ["interval-step", "m-interval-step"].map((id) => {
    const element = $(id);
    let slider;
    slider = rangeSlider(element, {
      min: 0,
      max: 1,
      value: [0, 1],
      rangeSlideDisabled: false,
      onInput: (value, userInteraction) => {
        if (!userInteraction || !meta) return;
        playbackSelection = null;
        const values = intervalSteps();
        let [from, to] = value.map(Math.round);
        if (from >= to) {
          if (slider.currentValueIndex() === 0) from = Math.max(0, to - 1);
          else to = Math.min(values.length - 1, from + 1);
          slider.value([from, to]);
        }
        state.rangeFrom = values[from];
        state.rangeTo = values[to];
        state.step = state.rangeTo; // the end of the range is shown
        syncMode();
        ui.step.value = steps().indexOf(state.step);
        togglePlay(false);
        updateModeSelection();
        update();
        queueMicrotask(syncIntervalSliders);
      },
    });
    const inputs = element.querySelectorAll('input[type="range"]');
    for (const input of inputs) input.setAttribute("aria-hidden", "true");
    const thumbs = element.querySelectorAll('[role="slider"]');
    thumbs[0].setAttribute("aria-label", "Inizio dell'intervallo");
    thumbs[1].setAttribute("aria-label", "Fine dell'intervallo");
    const progress = document.createElement("div");
    progress.className = "interval-progress";
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", "Avanzamento animazione");
    progress.hidden = true;
    element.append(progress);
    slider.progress = progress;
    slider.element = element;
    return slider;
  });

  // ---------- map
  const map = L.map("map", {
    zoomControl: true,
    attributionControl: true,
    // fractional zoom: the minimum zoom can fit the covered area exactly
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 120,
    maxBoundsViscosity: 1.0, // prevents dragging outside the area
  });
  map.zoomControl.setPosition("topright");
  const bases = {
    osm: L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      crossOrigin: "anonymous",
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }),
    // Thunderforest Outdoors: the key comes from /api/meta (see init); until then the tile stays empty
    topo: L.tileLayer(
      "https://{s}.tile.thunderforest.com/outdoors/{z}/{x}/{y}{r}.png?apikey={apikey}",
      {
        crossOrigin: "anonymous",
        maxZoom: 22,
        apikey: "",
        attribution:
          'Mappa &copy; <a href="https://www.thunderforest.com">Thunderforest</a>, dati &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
    ),
  };
  const MAPBOX_STYLES = {
    osm: "mapbox://styles/mapbox/streets-v12",
    topo: "mapbox://styles/mapbox/outdoors-v12",
  };
  const MAPBOX_ATTR =
    '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  let glBase = null;
  /** Italian names where available (name_it), otherwise the local name: no "Genova / Genoa". */
  function italianLabels(m) {
    for (const layer of m.getStyle().layers) {
      const tf =
        layer.type === "symbol" && m.getLayoutProperty(layer.id, "text-field");
      if (!tf) continue;
      const s = JSON.stringify(tf);
      if (s.includes('"name'))
        m.setLayoutProperty(
          layer.id,
          "text-field",
          JSON.parse(s.replace(/"name_en"/g, '"name_it"')),
        );
    }
  }
  function hideTransportLabels(m) {
    for (const id of ["road-label"]) {
      if (!m.getLayer(id)) continue;
      const filter = m.getFilter(id);
      m.setFilter(id, [
        "all",
        ...(filter ? [filter] : []),
        [
          "!",
          [
            "match",
            ["get", "class"],
            ["motorway", "motorway_link"],
            true,
            false,
          ],
        ],
      ]);
    }
    for (const id of [
      "road-number-shield",
      "road-exit-shield",
      "airport-label",
    ])
      if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "none");
  }
  /** "Base": Mapbox Streets recoloured like a weather chart (palette similar to meteoblue): light beige background,
   *  pale green woods, light blue water, thin white roads. Under the data colours it must not compete with them. */
  const LAND = "hsl(47, 26%, 88%)",
    GREEN = "hsla(82, 46%, 72%, 0.55)",
    WATER = "hsl(205, 56%, 73%)";
  /** Outdoors: stronger relief, hillshading computed from the Mapbox terrain model (on top of the faint one
   *  already in the style). Below roads, data colours and borders. */
  function strongRelief(m) {
    if (m.__style !== MAPBOX_STYLES.topo || m.getLayer("wm-relief")) return;
    m.addSource("wm-dem", {
      type: "raster-dem",
      url: "mapbox://mapbox.mapbox-terrain-dem-v1",
      tileSize: 512,
      maxzoom: 14,
    });
    const before = m.getLayer("hillshade") ? "hillshade" : glBefore(m);
    m.addLayer(
      {
        id: "wm-relief",
        type: "hillshade",
        source: "wm-dem",
        paint: {
          "hillshade-exaggeration": 0.75,
          "hillshade-shadow-color": "hsl(30, 20%, 22%)",
          "hillshade-highlight-color": "hsla(45, 60%, 97%, 0.9)",
          "hillshade-accent-color": "hsl(30, 15%, 35%)",
          "hillshade-illumination-direction": 315,
        },
      },
      before,
    );
  }
  function meteoPalette(m) {
    if (m.__style !== MAPBOX_STYLES.osm) return;
    const set = (id, prop, v) => {
      if (m.getLayer(id)) m.setPaintProperty(id, prop, v);
    };
    set("land", "background-color", LAND);
    set("land-structure-polygon", "fill-color", LAND);
    set("land-structure-line", "line-color", LAND);
    set("landcover", "fill-color", [
      "match",
      ["get", "class"],
      "snow",
      "hsl(47, 22%, 96%)",
      GREEN,
    ]);
    set("national-park", "fill-color", "hsla(82, 46%, 72%, 0.25)");
    set("landuse", "fill-color", [
      "match",
      ["get", "class"],
      ["park", "wood", "grass", "scrub", "agriculture", "cemetery", "pitch"],
      GREEN,
      "hsl(39, 30%, 84%)",
    ]);
    for (const id of ["water", "water-shadow"]) set(id, "fill-color", WATER);
    for (const id of ["waterway", "waterway-shadow"])
      set(id, "line-color", WATER);
    if (m.getLayer("water-depth"))
      m.setLayoutProperty("water-depth", "visibility", "none");
    for (const l of m.getStyle().layers) {
      // roads: white, edge just darker than the background
      if (
        l.type !== "line" ||
        !/^(road|bridge|tunnel)-/.test(l.id) ||
        /rail|path|steps|pedestrian|construction|oneway/.test(l.id)
      )
        continue;
      m.setPaintProperty(
        l.id,
        "line-color",
        /case/.test(l.id) ? "hsl(39, 20%, 76%)" : "#ffffff",
      );
    }
  }
  /* Colours inside Mapbox: the data images (model, radar, satellite) become style layers, inserted
   * below borders and names (and above terrain, water and roads). This way Mapbox borders and cities stay readable
   * above the colours at any opacity, and match those of the basemap. A registry recreates them when the style changes. */
  const glImgs = new Map(); // id -> { url, bounds, opacity, crisp, visible }
  let glStyleReady = false;
  const glMap = () => (glBase && glStyleReady ? glBase : null);
  const glCoords = (b) => [
    [b.getWest(), b.getNorth()],
    [b.getEast(), b.getNorth()],
    [b.getEast(), b.getSouth()],
    [b.getWest(), b.getSouth()],
  ];
  /** First layer to keep above the colours: the borders (after roads and bridges, which stay below), or the place
   *  labels if borders are missing. */
  const glBefore = (m) => {
    const ls = m.getStyle().layers;
    return (
      ls.find((l) => /^(wm-)?admin-/.test(l.id)) ||
      ls.find((l) => /label/.test(l.id))
    )?.id;
  };
  function glApply(m, id, c) {
    const coordinates = glCoords(c.bounds);
    const src = m.getSource(id);
    if (!src) {
      m.addSource(id, { type: "image", url: c.url, coordinates });
      // already at the right opacity and without transitions: otherwise Mapbox starts from 1 and fades over 300 ms (radar
      // images being loaded showed for a moment, and the animation's cross-fade arrived late)
      m.addLayer(
        {
          id,
          type: "raster",
          source: id,
          paint: {
            "raster-fade-duration": 0,
            "raster-opacity": c.visible ? c.opacity : 0,
            "raster-opacity-transition": { duration: 0, delay: 0 },
          },
        },
        glBefore(m),
      );
    } else if (
      src.__url !== c.url ||
      JSON.stringify(src.__coords) !== JSON.stringify(coordinates)
    ) {
      // one image at a time: if Mapbox is still loading or decoding the previous one, the new one waits
      // (changing it midway, the old one can arrive after the new one and stay on the map: moving the slider quickly
      // the colours stopped on a wrong step)
      if (src._imageRequest) {
        if (!src.__wait) {
          src.__wait = true;
          const retry = () => {
            const s2 = m.getSource(id),
              c2 = glImgs.get(id);
            if (s2 !== src || !c2) {
              src.__wait = false;
              return;
            }
            if (src._imageRequest) {
              requestAnimationFrame(retry);
              return;
            }
            src.__wait = false;
            if (c2.url) glApply(m, id, c2);
          };
          requestAnimationFrame(retry);
        }
        m.setPaintProperty(id, "raster-opacity", c.visible ? c.opacity : 0);
        return;
      }
      src.updateImage({ url: c.url, coordinates });
    }
    Object.assign(m.getSource(id), { __url: c.url, __coords: coordinates });
    m.setPaintProperty(id, "raster-opacity", c.visible ? c.opacity : 0);
    m.setPaintProperty(id, "raster-resampling", c.crisp ? "nearest" : "linear");
  }
  // opacity sliders (Settings) only for the local maps: the 500 hPa chart always has full colours and lines
  // the other Settings do not apply to the 500 hPa chart either: soft bands, coastlines and isobars always on
  function crispNow() {
    return state.crisp && !synoptic();
  }
  function isoNow() {
    return state.iso || synoptic();
  }
  function colorsOpacity() {
    return synoptic() ? 1 : state.opacity;
  }
  function bordersOpacity() {
    return synoptic() ? 1 : state.bordersOpacity;
  }
  function glPut(id, o) {
    const c = Object.assign(
      glImgs.get(id) || { opacity: 1, crisp: false, visible: true },
      o,
    );
    glImgs.set(id, c);
    const m = glMap();
    if (m && c.url) glApply(m, id, c);
  }
  function glRemove(id) {
    glImgs.delete(id);
    const m = glMap();
    if (m?.getLayer(id)) m.removeLayer(id);
    if (m?.getSource(id)) m.removeSource(id);
  }
  /** "Confini" (borders, Settings) on the Mapbox borders, above the colours: None hides them, Countries / Regions /
   *  Provinces show them dark down to that level, with the chosen opacity. Provinces (admin_level 2) are in the
   *  Mapbox data but not in the style: a layer of ours adds them. */
  let glWater = null; // coastline GeoJSON, from borders.json
  let glWaterLoad = null;
  function glBorders() {
    glWaterLoad ??= fetch("borders.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))))
      .then((b) => {
        const lonlat = (line) => line.map(([la, lo]) => [lo, la]);
        glWater = {
          type: "Feature",
          properties: {},
          geometry: {
            type: "MultiLineString",
            coordinates: (b.coast || []).map(lonlat),
          },
        };
        glBorders();
      })
      .catch(() => {
        glWaterLoad = null;
      });
    const m = glMap();
    if (!m) return;
    const n = Object.keys(BORDER_NAMES).indexOf(state.borders),
      op = bordersOpacity();
    if (!m.getLayer("wm-admin-2") && m.getLayer("admin-1-boundary-bg")) {
      m.addLayer(
        {
          id: "wm-admin-2",
          type: "line",
          source: "composite",
          "source-layer": "admin",
          filter: [
            "all",
            ["==", ["get", "admin_level"], 2],
            ["!=", ["to-string", ["get", "maritime"]], "true"],
            ["match", ["get", "worldview"], ["all", "US"], true, false],
          ],
          layout: { "line-join": "round" },
          paint: {
            "line-color": "#1f2328",
            "line-width": [
              "interpolate",
              ["linear"],
              ["zoom"],
              5,
              0.9,
              10,
              1.6,
            ],
            "line-dasharray": [3, 2],
          },
        },
        "admin-1-boundary-bg",
      );
    }
    // coastlines (under the colours the sea is no longer visible): from borders.json, from OpenStreetMap like the basemap.
    // The Mapbox water outline would also include rivers, as scattered dashes.
    if (
      !m.getLayer("wm-coast") &&
      m.getLayer("admin-1-boundary-bg") &&
      glWater
    ) {
      m.addSource("wm-coast", { type: "geojson", data: glWater });
      m.addLayer(
        {
          id: "wm-coast",
          type: "line",
          source: "wm-coast",
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": "#1f2328",
            "line-width": ["interpolate", ["linear"], ["zoom"], 5, 1, 10, 1.8],
          },
        },
        "admin-1-boundary-bg",
      );
    }
    const levels = {
      "wm-coast": 1,
      "admin-0-boundary": 1,
      "admin-0-boundary-bg": 1,
      "admin-0-boundary-disputed": 1,
      "admin-1-boundary": 2,
      "admin-1-boundary-bg": 2,
      "wm-admin-2": 3,
    };
    for (const [id, lvl] of Object.entries(levels)) {
      if (!m.getLayer(id)) continue;
      m.setLayoutProperty(
        id,
        "visibility",
        n >= lvl && !synoptic() ? "visible" : "none",
      );
      if (id.endsWith("-bg")) {
        // light halo under the line: white as in Streets (Outdoors has it pinkish)
        m.setPaintProperty(id, "line-color", "#ffffff");
        continue;
      }
      m.setPaintProperty(id, "line-opacity", op);
      if (id.startsWith("wm-")) continue;
      // countries and regions as solid dark lines (in the Mapbox styles they are dashed and light: above the colours they vanished)
      m.setPaintProperty(id, "line-color", "#1f2328");
      if (id !== "admin-0-boundary-disputed")
        m.setPaintProperty(id, "line-dasharray", [10, 0]);
      m.setPaintProperty(id, "line-width", [
        "interpolate",
        ["linear"],
        ["zoom"],
        5,
        lvl === 1 ? 1.8 : 1.2,
        10,
        lvl === 1 ? 3 : 2,
      ]);
    }
  }
  function connectMapbox(m) {
    const pane = map.getPane("mapPane");
    let syncing = false,
      view = null;
    map.options.zoomSnap = 0;
    map.options.zoomAnimation = false;
    map.setMaxZoom(22);
    for (const handler of [
      "dragging",
      "touchZoom",
      "doubleClickZoom",
      "scrollWheelZoom",
      "boxZoom",
      "keyboard",
      "tapHold",
    ])
      map[handler]?.disable();
    // a finger already on the map: the next ones go to the map as well, even over a place or a sounding (otherwise the
    // pinch was split between the map and the marker, and the map only moved)
    const touchBox = m.getCanvasContainer();
    const touchEnd = (e) => {
      if (!e.touches.length) document.body.classList.remove("wm-native-touch");
    };
    touchBox.addEventListener(
      "touchstart",
      () => document.body.classList.add("wm-native-touch"),
      { passive: true },
    );
    touchBox.addEventListener("touchend", touchEnd, { passive: true });
    touchBox.addEventListener("touchcancel", touchEnd, { passive: true });
    m.touchZoomRotate.disableRotation();
    m.touchPitch.disable();
    m.keyboard.disableRotation();
    m.on("movestart", () => {
      if (syncing) return;
      closeMapMenuOnMove();
      view = {
        center: map.getCenter(),
        zoom: map.getZoom(),
        position: L.DomUtil.getPosition(pane).clone(),
      };
      document.body.classList.add("wm-native-moving");
    });
    m.on("move", () => {
      if (syncing || !view) return;
      const scale = 2 ** (m.getZoom() + 1 - view.zoom);
      const center = m.project([view.center.lng, view.center.lat]);
      const origin = map.getSize().divideBy(2).subtract(view.position);
      L.DomUtil.setTransform(
        pane,
        L.point(center.x, center.y).subtract(origin.multiplyBy(scale)),
        scale,
      );
    });
    m.on("moveend", () => {
      if (syncing || !view) return;
      syncing = true;
      L.DomUtil.setTransform(pane, view.position);
      view = null;
      // even if a redraw at the new view fails: otherwise the sync stayed off and places and taps stayed disabled
      try {
        const center = m.getCenter();
        map.setView([center.lat, center.lng], m.getZoom() + 1, {
          animate: false,
        });
      } finally {
        syncing = false;
        document.body.classList.remove("wm-native-moving");
      }
    });
    map.on("move", () => {
      if (syncing || view) return;
      const center = map.getCenter();
      syncing = true;
      try {
        m.jumpTo({ center: [center.lng, center.lat], zoom: map.getZoom() - 1 });
      } finally {
        syncing = false;
      }
    });
    map.on("resize zoomlevelschange", () => {
      if (syncing) return;
      syncing = true;
      m.setMinZoom(Math.max(0, map.getMinZoom() - 1));
      m.resize();
      const center = m.getCenter();
      map.setView([center.lat, center.lng], m.getZoom() + 1, {
        animate: false,
      });
      syncing = false;
    });
    for (const type of ["click", "mousemove", "mouseout", "contextmenu"]) {
      m.on(type, (event) => {
        if (view) return;
        const latlng = L.latLng(event.lngLat.lat, event.lngLat.lng);
        map.fire(type, {
          latlng,
          containerPoint: L.point(event.point.x, event.point.y),
          layerPoint: map.latLngToLayerPoint(latlng),
          originalEvent: event.originalEvent,
        });
      });
    }
  }
  /** Copy of the Mapbox drawing for the shared image: without preserveDrawingBuffer (slower) the WebGL canvas can
   *  only be read right after a draw, in the "render" event. */
  function glCapture() {
    return new Promise((resolve) => {
      const m = glBase;
      m.once("render", () => {
        const src = m.getCanvas(),
          copy = document.createElement("canvas");
        copy.width = src.width;
        copy.height = src.height;
        copy.getContext("2d").drawImage(src, 0, 0);
        resolve(copy);
      });
      m.triggerRepaint();
    });
  }
  let glShot = null; // latest glCapture copy, used by snapshotMap
  /** Synoptic chart: of the Mapbox basemap only the background and our layers (data colours) remain; coastlines and
   *  countries are our own low-resolution lines (styleSynBorders). Back on the normal map everything reappears. */
  function glSynopticBase() {
    const m = glMap();
    if (!m) return;
    if (synoptic()) {
      m.__synHidden ??= new Set();
      for (const l of m.getStyle().layers) {
        if (l.type === "background" || glImgs.has(l.id)) continue; // the background and the data images remain
        if (m.getLayoutProperty(l.id, "visibility") === "none") continue;
        m.__synHidden.add(l.id);
        m.setLayoutProperty(l.id, "visibility", "none");
      }
    } else if (m.__synHidden) {
      for (const id of m.__synHidden)
        if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "visible");
      m.__synHidden = null;
    }
    glBorders();
  }
  /** Satellite: under the clouds a plain map, green land and blue sea, with borders and the main names only (like the
   *  classic satellite pictures): the white and grey clouds stand out much better than on the light relief map.
   *  Back to the normal map when the satellite is turned off. */
  const SAT_LAND = "#4b5f2f";
  const SAT_SEA = "#2b5797";
  const SAT_KEEP = /admin|country-label|settlement-major-label|state-label/;
  const satOn = () => state.extra === "sat" || state.extra === "vis"; // either Meteosat channel
  function glSatBase() {
    const m = glMap();
    if (!m || !glStyleReady) return;
    const on = satOn();
    if (on && !m.__satHidden) {
      m.__satHidden = new Set();
      m.__satPaint = [];
      const paint = (id, prop, value) => {
        m.__satPaint.push([id, prop, m.getPaintProperty(id, prop)]);
        m.setPaintProperty(id, prop, value);
      };
      for (const l of m.getStyle().layers) {
        // our layers (data, extra images, borders) stay; not our relief: the background is flat, as in the classic pictures
        if (
          glImgs.has(l.id) ||
          (l.id.startsWith("wm-") && l.id !== "wm-relief")
        )
          continue;
        if (l.type === "background") paint(l.id, "background-color", SAT_LAND);
        else if (l.id === "water" && l.type === "fill")
          paint(l.id, "fill-color", SAT_SEA);
        else if (
          !SAT_KEEP.test(l.id) &&
          m.getLayoutProperty(l.id, "visibility") !== "none"
        ) {
          m.__satHidden.add(l.id);
          m.setLayoutProperty(l.id, "visibility", "none");
        }
      }
    } else if (!on && m.__satHidden) {
      for (const id of m.__satHidden)
        if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", "visible");
      for (const [id, prop, value] of m.__satPaint)
        if (m.getLayer(id)) m.setPaintProperty(id, prop, value);
      m.__satHidden = m.__satPaint = null;
    }
  }
  const glBounds = (a) => [
    [a.lon_min, a.lat_min],
    [a.lon_max, a.lat_max],
  ];
  function setupMapbox(token) {
    if (!token || !window.mapboxgl || !mapboxgl.supported()) return;
    const container = document.createElement("div");
    container.className = "wm-native-map";
    map.getContainer().before(container);
    const center = map.getCenter();
    const options = {
      container,
      accessToken: token,
      style: MAPBOX_STYLES[state.base] || MAPBOX_STYLES.topo,
      center: [center.lng, center.lat],
      zoom: map.getZoom() - 1,
      minZoom: Math.max(0, map.getMinZoom() - 1),
      maxZoom: 21,
      maxBounds: glBounds(areaNow()),
      projection: "mercator",
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      fadeDuration: 0, // no label fade: fewer frames to draw after each move
      language: "it",
    };
    // iOS: fast pinch in/out loads tiles (and the DEM of the relief) of many zoom levels at once; fewer tiles kept
    // (the 2× drawing is set at the top, see devicePixelRatio)
    if (IOS) options.maxTileCacheSize = 80;
    try {
      glBase = new mapboxgl.Map(options);
    } catch {
      container.remove();
      return;
    }
    // WebGL context lost (GPU memory pressure, mostly iOS: fast pinch in and out, the screen flickers first). Even when
    // Safari gives the context back, Mapbox (up to 3.37, fixed in 3.38) throws while drawing lines and labels after
    // a loss in Safari, and the map stays frozen; with the reload cancelled by "webglcontextrestored" the app
    // stayed blocked for good. So the page is always reloaded (the view is in the URL hash): right away if it is
    // on screen, otherwise as soon as it comes back. Not twice within a minute, so a loss at every start cannot
    // reload the page in a loop.
    let glLost = false;
    const GL_RELOAD_KEY = "weathermaps.glReload";
    const glReload = () => {
      if (!glLost || document.hidden) return;
      try {
        const last = Number(sessionStorage.getItem(GL_RELOAD_KEY)) || 0;
        if (Date.now() - last < 60e3) return;
        sessionStorage.setItem(GL_RELOAD_KEY, String(Date.now()));
      } catch {
        /* no sessionStorage: reload anyway */
      }
      location.reload();
    };
    glBase.on("webglcontextlost", () => {
      if (glLost) return;
      glLost = true;
      window.Sentry?.captureMessage("Mapbox: contesto WebGL perso", {
        level: "warning",
        tags: { standalone: String(navigator.standalone === true) },
      });
      setTimeout(glReload, 500); // a moment for Sentry to send the report
    });
    document.addEventListener("visibilitychange", glReload);
    // Mapbox does not throw on HTTP errors, it emits "error" and only logs to the console, so Sentry never sees
    // them. A rejected token (401: invalid or revoked; 403: URL restriction or missing scope) leaves the map
    // without basemap: reported once per page and status, token removed from the URL. Other errors (a tile lost
    // to a slow network) stay in the console only.
    const glReported = new Set();
    glBase.on("error", (e) => {
      console.error(e.error || e); // a listener replaces Mapbox's own console.error
      const status = e.error?.status;
      if ((status !== 401 && status !== 403) || glReported.has(status)) return;
      glReported.add(status);
      const url = String(e.error.url || "").replace(/access_token=[^&]*/, "access_token=…");
      window.Sentry?.captureMessage(`Mapbox ${status}: token rifiutato`, {
        level: "error",
        tags: { mapbox_status: status },
        extra: { url, message: e.error.message },
      });
    });
    map.getContainer().classList.add("wm-native");
    map.attributionControl.addAttribution(MAPBOX_ATTR);
    connectMapbox(glBase);
    map.zoomControl.remove();
    glBase.addControl(
      new mapboxgl.NavigationControl({ showCompass: false }),
      "top-right",
    );
    container
      .querySelector(".mapboxgl-ctrl-bottom-left")
      .classList.add("wm-mapbox-logo");
    const controls = container.querySelector(".mapboxgl-control-container");
    controls.classList.add("wm-mapbox-controls");
    map.getContainer().after(controls);
    glBase.__style = MAPBOX_STYLES[state.base] || MAPBOX_STYLES.topo;
    glBase.on("style.load", () => {
      const m = glBase;
      glStyleReady = true;
      italianLabels(m);
      hideTransportLabels(m);
      meteoPalette(m);
      strongRelief(m);
      m.__synHidden = null; // new style: no layer hidden by the synoptic chart
      m.__satHidden = m.__satPaint = null; // nor by the satellite
      glSynopticBase();
      glSatBase();
      for (const [id, c] of glImgs) if (c.url) glApply(m, id, c); // the new style does not have our layers
    });
    for (const layer of Object.values(bases)) map.removeLayer(layer);
  }
  // basemap: from the "Impostazioni" (settings) section of the panel (no Leaflet layer switcher)
  const BASE_NAMES = { osm: "Base", topo: "Outdoors" }; // "weather chart" effect: maximum opacity and borders
  // borders above the colours (Settings), by level: each choice includes the previous ones
  const BORDER_NAMES = {
    none: "Nessuno",
    countries: "Stati",
    regions: "Regioni",
    provinces: "Province",
  };
  function setBorders(name, save = true) {
    state.borders = BORDER_NAMES[name] ? name : "none";
    if (typeof styleBorders === "function") styleBorders();
    if (save) saveSettings();
    ui.borders.replaceChildren(
      ...Object.entries(BORDER_NAMES).map(([k, text]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        b.setAttribute("aria-pressed", String(k === state.borders));
        b.addEventListener("click", () => setBorders(k));
        return b;
      }),
    );
  }
  function setBase(name, save = true) {
    state.base = bases[name] ? name : "topo"; // also the old "Essenziale" saved in the browser
    if (glBase) {
      const m = glBase,
        style = MAPBOX_STYLES[state.base];
      if (m && m.__style !== style) {
        if (m.__style) {
          glStyleReady = false;
          m.setStyle(style, { diff: false });
        }
        m.__style = style;
      }
    } else
      for (const [k, layer] of Object.entries(bases)) {
        if (k === state.base) layer.addTo(map);
        else map.removeLayer(layer);
      }
    if (save) saveSettings(); // not at startup: a link with the opacity in the URL does not change the saved ones
    ui.base.replaceChildren(
      ...Object.entries(BASE_NAMES).map(([k, text]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        b.setAttribute("aria-pressed", String(k === state.base));
        b.addEventListener("click", () => setBase(k));
        return b;
      }),
    );
  }
  // map attribution always in the panel, in the "Info & crediti" section (where the model data sources are too,
  // in index.html); Leaflet keeps updating it by itself.
  ui.attrib.appendChild(map.attributionControl.getContainer());

  // badge and legend are a single box at the bottom, on phones and computers alike: the legend goes into the badge
  // mobile version: phones and tablets in portrait (same rule in the @media of style.css)
  const mobileMq = window.matchMedia(
    "(max-width: 600px), (orientation: portrait) and (pointer: coarse) and (max-width: 1100px)",
  );
  const hoverMq = window.matchMedia("(hover: hover)"); // devices with a mouse: there is the hover tooltip
  ui.badge.appendChild(ui.legend);

  // mobile: the legend inside the box is folded; the handle at the top centre shows it (tap or swipe up) and hides it
  // again (tap or swipe down)
  function setupLegendHandle() {
    const handle = $("legend-handle");
    const LEGEND_KEY = "weathermaps.legend-open";
    const setOpen = (open) => {
      ui.badge.classList.toggle("legend-open", open);
      handle.setAttribute("aria-expanded", String(open));
      const label = open ? "Nascondi la legenda" : "Mostra la legenda";
      handle.setAttribute("aria-label", label);
      handle.title = `${label} (L)`;
      // computers: the choice is kept for the next visit (on phones the legend always starts folded, more map)
      if (!mobileMq.matches)
        try {
          localStorage.setItem(LEGEND_KEY, open ? "1" : "0");
        } catch {}
    };
    let stored = null;
    try {
      stored = localStorage.getItem(LEGEND_KEY);
    } catch {}
    setOpen(!mobileMq.matches && stored === "1");
    // L key (computers): the same as a click on the handle, when there is a legend to show
    document.addEventListener("keydown", (e) => {
      if (e.key !== "l" && e.key !== "L") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest("input, select, textarea, [contenteditable]")) return;
      if (document.querySelector("dialog[open]")) return;
      if (!handle.offsetParent) return; // no handle: nothing to show (satellite, soundings, ensemble)
      e.preventDefault();
      setOpen(!ui.badge.classList.contains("legend-open"));
    });
    let swipe = null,
      swiped = false;
    handle.addEventListener("click", () => {
      if (swiped) {
        swiped = false; // the click that ends a swipe on the handle
        return;
      }
      setOpen(!ui.badge.classList.contains("legend-open"));
    });
    handle.addEventListener("pointerdown", (e) => {
      swipe = { id: e.pointerId, y: e.clientY };
      handle.setPointerCapture?.(e.pointerId); // the finger can leave the small handle while swiping
    });
    handle.addEventListener("pointerup", (e) => {
      if (!swipe || swipe.id !== e.pointerId) return;
      const dy = e.clientY - swipe.y;
      swipe = null;
      if (Math.abs(dy) < 16) return; // a tap: the click toggles
      setOpen(dy < 0);
      swiped = true;
      setTimeout(() => (swiped = false), 400); // no click after a swipe ending outside the handle
    });
    handle.addEventListener("pointercancel", () => {
      swipe = null;
    });
    // the Mapbox logo sits just above the box with the legend folded, and stays there when the legend opens (the box
    // grows over it for a moment); it follows only the other height changes (radar bar, panel)
    if (window.ResizeObserver)
      new ResizeObserver(() => {
        // computers: the panel stops above the bar (style.css, --bar-h)
        if (ui.badge.offsetHeight)
          document.documentElement.style.setProperty(
            "--bar-h",
            `${ui.badge.offsetHeight}px`,
          );
        const h = mobileMq.matches
          ? ui.badge.offsetHeight -
            (ui.badge.contains(ui.legend) ? ui.legend.offsetHeight : 0)
          : 0;
        if (h) {
          document.documentElement.style.setProperty(
            "--logo-bottom",
            `${h + 16}px`,
          );
        }

      }).observe(ui.badge);
  }
  setupLegendHandle();

  // ---------- util
  const fmtRun = (rid) => {
    const d = runDate(rid);
    const day = d.toLocaleDateString("it-IT", {
      timeZone: "UTC",
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
    });
    return `${day} ${rid.slice(8, 10)}Z`;
  };
  const cycle = (rid) => `${rid.slice(8, 10)}Z`;
  const fmtRunDay = (rid) =>
    runDate(rid).toLocaleDateString("it-IT", {
      timeZone: "UTC",
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  const fmtAge = (rid) => {
    const h = Math.max(
      0,
      Math.round((Date.now() - runDate(rid).getTime()) / 3600e3),
    );
    return h < 48 ? `${h}h fa` : `${Math.round(h / 24)} giorni fa`;
  };
  const shortLabel = (id) => {
    const m = meta.models.find((x) => x.id === id);
    return m?.short || (m?.label || id).split(" ")[0]; // the three ECMWF: "ECMWF (0.25)", "(0.1)", "(AIFS)"
  };
  const modelLabel = () =>
    meta.models.find((m) => m.id === state.model)?.label || state.model;
  const runDate = (rid) =>
    new Date(
      Date.UTC(
        +rid.slice(0, 4),
        +rid.slice(4, 6) - 1,
        +rid.slice(6, 8),
        +rid.slice(8, 10),
      ),
    );
  const fmtLocal = (d) =>
    d.toLocaleString("it-IT", {
      timeZone: "Europe/Rome",
      weekday: "short",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  const fmtUTC = (d) =>
    d.toLocaleString("it-IT", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
    });
  const fmtDay = (d, month = true) =>
    d.toLocaleDateString("it-IT", {
      timeZone: "Europe/Rome",
      weekday: "short",
      day: "2-digit",
      ...(month ? { month: "short" } : {}),
    });
  const fmtHour = (d) =>
    d.toLocaleTimeString("it-IT", {
      timeZone: "Europe/Rome",
      hour: "2-digit",
      minute: "2-digit",
    });
  /** Interval between two times, with the day written once if it is the same:
   *  "ven 13 nov, 06:00 → 18:00" or "gio 12, 18:00 → ven 13 nov, 06:00" (the month at the start only if it changes). */
  function fmtSpan(a, b, { month = true } = {}) {
    if (fmtDay(a) === fmtDay(b))
      return `${fmtDay(b, month)}, ${fmtHour(a)} → ${fmtHour(b)}`;
    const startMonth =
      month && fmtDay(a).split(" ").pop() !== fmtDay(b).split(" ").pop();
    return `${fmtDay(a, startMonth)}, ${fmtHour(a)} → ${fmtDay(b, month)}, ${fmtHour(b)}`;
  }
  const stepDate = (step) =>
    new Date(runDate(state.run).getTime() + step * 3600e3);
  // start of the accumulation shown, only for chosen intervals (not for the total since the run)
  // start of the accumulation (also the total since the start of the run): so start and end can always be read
  const intervalStartDate = (s = state.step) =>
    state.run && rangeMode() && intervalPrev(s) < s
      ? stepDate(intervalPrev(s))
      : null;
  // time shown, or the interval if one is chosen: for panel, popup and shared image
  const fmtShown = (s = state.step, opts) => {
    const start = intervalStartDate(s);
    return start ? fmtSpan(start, stepDate(s), opts) : fmtLocal(stepDate(s));
  };
  const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const variable = () => meta.variables.find((v) => v.id === state.var);
  const rangeMode = () =>
    variable()?.modes.includes("total") &&
    variable()?.modes.includes("interval") &&
    (state.mode === "total" || state.mode === "interval");
  // data field (colours, places, steps): for combined entries it is the colours' one (e.g. "tp")
  const dataVar = () => variable()?.field || variable()?.vector?.u || state.var;
  // synoptic chart (geopotential and pressure): own area, no places, charts, radar or satellite
  const synoptic = () => !!(meta && variable()?.area);
  const areaNow = () => variable()?.area || meta.bbox;
  // name for legend and texts: for combined entries the colour field's ("Precipitazione")
  const baseLabel = () => variable().base_label || variable().label;
  // accumulations: difference between the total at the two chosen ends. Old links with `ore` still set the presets.
  const INTERVALS = [3, 6, 12, 24];
  const intervalSteps = () => {
    const values = steps();
    return values[0] === 0 ? values : [0, ...values];
  };
  /** Step nearest to `s - hours`; beyond +144h steps are every 6 hours, so a 3h preset becomes 6h. */
  function presetPrev(s = state.step, hours = state.hours) {
    const target = s - hours;
    if (target <= 0) return 0;
    let best = 0;
    for (const x of steps()) if (x <= target && x > best) best = x; // AIFS: every 6 hours
    return best;
  }
  /** Start of the accumulation shown at hour `s`: the start of the range (Total) or the last chosen hours, never before
   *  the range. Everything else (data, legend, charts) reads from here. */
  function intervalPrev(s = state.step, hours = state.hours) {
    if (state.cum === "hours") return presetPrev(s, hours); // the last hours, anywhere in the run
    return state.rangeFrom ?? 0;
  }
  // accumulations: with Total the two-thumb slider picks the period; with fixed hours a single thumb that jumps
  // by `hours` hours along the whole run (the period is remembered for when you go back to Total)
  const presetMode = () => rangeMode() && state.cum === "hours";
  const dualMode = () => rangeMode() && state.cum !== "hours";
  /** Hours that one-thumb sliders, arrows and play move on: with fixed hours one every `hours` hours of the run. */
  function slideSteps() {
    if (!presetMode()) return steps();
    const avail = [...availableSteps()];
    return rangeFrames(0, avail.length ? Math.max(...avail) : steps().at(-1));
  }
  /** Data mode from the choice: "total" if the accumulation starts at the start of the run, otherwise "interval". */
  function syncMode() {
    if (!rangeMode()) return;
    state.mode = intervalPrev() === 0 ? "total" : "interval";
  }
  /** Hours between `from` and `to`: every step with Total (play inside the period); with fixed hours one every `hours`
   *  hours (each the last `hours` hours). */
  function rangeFrames(
    from = state.rangeFrom ?? 0,
    to = state.rangeTo ?? state.step,
  ) {
    const avail = availableSteps();
    const inside = steps().filter((x) => x > from && x <= to && avail.has(x));
    if (state.cum !== "hours") return inside;
    const frames = [];
    for (let target = from + state.hours; target <= to; target += state.hours) {
      const x = [...inside].reverse().find((y) => y <= target); // nearest step (beyond +144h every 6 hours)
      if (x != null && x !== frames.at(-1)) frames.push(x);
    }
    return frames.length ? frames : inside.slice(-1);
  }
  // actual duration of the accumulation at the step shown: always written, never just "interval"
  const intervalHours = (s = state.step) => s - intervalPrev(s);

  // the range slider measured while hidden (panel closed, play started from the bottom bar) has width 0: the progress
  // mark was placed as for a too narrow range (above the thumbs) and stayed there on opening. When the slider gets its
  // width back, positions are computed again
  const sliderWidths = new ResizeObserver(() => {
    if (playbackSelection && !intervalSliders.some((s) => s.progressAnimation))
      syncIntervalSliders();
  });
  queueMicrotask(() =>
    intervalSliders.forEach((s) => sliderWidths.observe(s.element)),
  );
  function stopProgressAnimation() {
    for (const slider of intervalSliders) {
      const animation = slider.progressAnimation;
      if (!animation) continue;
      if (playbackSelection) {
        const duration = animation.effect.getTiming().duration;
        playbackSelection.progress = Math.min(
          1,
          animation.currentTime / duration,
        );
      }
      if (slider.element.clientWidth > 0 && !slider.progress.hidden)
        animation.commitStyles();
      animation.cancel();
      slider.progressAnimation = null;
    }
  }

  function syncIntervalSliders() {
    if (!meta || state.step == null) return;
    if (
      playbackSelection &&
      (!rangeMode() ||
        playbackSelection.step !== state.step ||
        playbackSelection.from !== state.rangeFrom ||
        playbackSelection.model !== state.model ||
        playbackSelection.variable !== state.var ||
        playbackSelection.run !== state.run)
    ) {
      stopProgressAnimation();
      playbackSelection = null;
    }
    const values = intervalSteps();
    // the slider shows the (fixed) range, not the accumulation of the time shown
    const from = Math.max(
      0,
      values.indexOf(
        playbackSelection?.from ?? state.rangeFrom ?? intervalPrev(),
      ),
    );
    const to = Math.max(
      from + 1,
      values.indexOf(playbackSelection?.to ?? state.rangeTo ?? state.step),
    );
    const position = (step) => {
      const fraction = values.indexOf(step) / (values.length - 1);
      return `calc(${fraction * 100}% + var(--interval-thumb-size) * ${0.5 - fraction})`;
    };
    for (const slider of intervalSliders) {
      slider.max(values.length - 1);
      slider.value([from, to]);
      const thumbs = slider.element.querySelectorAll('[role="slider"]');
      slider.element.classList.toggle(
        "playback-complete",
        !!playbackSelection && state.step === playbackSelection.to,
      );
      slider.progress.hidden = !playbackSelection;
      if (playbackSelection) {
        const thumbSize = thumbs[0].offsetWidth;
        const span =
          ((to - from) / (values.length - 1)) *
          (slider.element.clientWidth - thumbSize);
        const crowded = span < thumbSize + 8;
        const start = crowded
          ? position(values[from])
          : `calc(${position(values[from])} + var(--interval-thumb-size) / 2 + 3px)`;
        const end = crowded
          ? position(values[to])
          : `calc(${position(values[to])} - var(--interval-thumb-size) / 2 - 3px)`;
        slider.progressBounds = [start, end];
        if (!slider.progressAnimation) {
          const progress = playbackSelection.progress ?? 0;
          slider.progress.style.left = `calc(${start} * ${1 - progress} + ${end} * ${progress})`;
        }
        slider.progress.style.top = crowded
          ? "calc(50% - var(--interval-thumb-size) / 2 - 12px)"
          : "50%";
        slider.progress.setAttribute("aria-valuemin", playbackSelection.from);
        slider.progress.setAttribute("aria-valuemax", playbackSelection.to);
        slider.progress.setAttribute("aria-valuenow", state.step);
        slider.progress.setAttribute("aria-valuetext", `+${state.step}h`);
      }
      for (const [thumb, step] of [
        [thumbs[0], values[from]],
        [thumbs[1], values[to]],
      ]) {
        const date = state.run
          ? `, ${fmtLocal(new Date(runDate(state.run).getTime() + step * 3600e3))}`
          : "";
        thumb.setAttribute("aria-valuetext", `+${step}h${date}`);
      }
    }
  }
  // "in 3h" / "totale" / "" (instantaneous fields), after the field name
  const modePhrase = () =>
    state.mode === "interval"
      ? `in ${intervalHours()}h`
      : state.mode === "total"
        ? "totale"
        : "";
  // combined entries: what the lines are ("· linee zero termico ogni 250 m"), in the legend and in the shared image
  const lcFirst = (t) => t.charAt(0).toLowerCase() + t.slice(1); // "Vento 700 hPa" → "vento 700 hPa"
  /** `html`: with the hatched sample before "neve" (legend); plain text for the shared image. */
  const isoNote = (html = false) => {
    // precipitation with the snow hatching: say what the stripes are
    const snow = snowHatchOn()
      ? html
        ? ` · <i class="lg-snow"></i>neve`
        : " · tratteggio neve"
      : "";
    if (variable().arrows)
      return ` · frecce ${lcFirst(variable().arrows.label)}${snow}`;
    const c = variable().contour_field && variable().contours;
    if (!c || !isoNow()) return snow;
    return weightedContour()
      ? ` · linee ${contourName().toLowerCase()}${snow}`
      : ` · linee ${c.label.toLowerCase()} ogni ${c.step} ${c.units}${snow}`;
  };
  // with accumulations the lines are not those of the final time but the period mean weighted by precipitation
  const weightedContour = () =>
    !!variable()?.contour_field && state.mode === "interval";
  // name of the line value for legend, popup and tooltip: with accumulations "Zero termico in 24h", like
  // "Precipitazione in 24h" (it is the period mean weighted by precipitation, see contourFieldAt)
  const contourName = () =>
    `${variable().contours.label}${weightedContour() ? ` in ${intervalHours()}h` : ""}`;
  // steps of the chosen model: the slider stops at the model's range (e.g. ICON-CH2 at +120h); a model may have
  // its own, fewer steps (AIFS every 6 hours)
  const steps = () => {
    const m = meta.models.find((x) => x.id === state.model);
    const max = m?.max_step ?? Infinity;
    // fields with their own steps (synoptic chart, to the end of the run: GFS +384h, ECMWF +360h): the server gives
    // them per model, already cut to its range
    const all =
      variable()?.steps?.[state.model] ||
      (m?.steps || meta.steps).filter((s) => s <= max);
    // the median exists only where enough models have the step (e.g. not at +141h, which few models have): the
    // slider skips the others instead of stopping on a "no data" notice
    if (state.model === "mean") {
      const have = availableSteps();
      if (have.size) return all.filter((s) => have.has(s));
    }
    return all;
  };
  function rangePlaybackSteps(allSteps, available, from, to) {
    return allSteps.filter(
      (step) => step > from && step <= to && available.has(step),
    );
  }
  const runInfo = () =>
    (runs[state.model] || []).find((r) => r.run === state.run);
  const availableSteps = () =>
    new Set(runInfo()?.variables[dataVar()]?.steps || []);

  /** Notice in the centre of the map (null = hidden). */
  let noData = null; // notice of the model maps ({ title, text }), kept while an extra layer is on top
  /** `time`: only this time has no data (the others do): the bar with slider and arrows stays, to choose another. */
  /** `models`: ids of the models that have the field, listed after `text` as buttons that switch to them. */
  function showNoData(title, text = "", time = false, models = null) {
    noData = title ? { title, text, time, models } : null;
    applyNoData();
  }
  /** The model maps' "no data" state: only without an extra layer (radar, satellite, soundings and ensemble have
   *  their own data: no grey map, no notice, their bar stays). setExtra calls it again when the layer changes. */
  function applyNoData() {
    const on = !!noData && state.extra === "none";
    // the notice appears (new choice, or back from an extra layer): panel and "Modelli e parametri" open, otherwise
    // only a silent grey map would remain (the notice is hidden with the section closed)
    if (on && ui.nodata.hidden) {
      if (panelCollapsed()) ui.collapse.click();
      openSection($("models-box"));
    }
    ui.nodata.hidden = !on;
    if (on) {
      ui.nodataTitle.textContent = noData.title;
      ui.nodataText.textContent = noData.text;
      if (noData.models?.length) {
        noData.models.forEach((id, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "nodata-model";
          b.textContent = shortLabel(id);
          b.title = `Passa a ${meta.models.find((m) => m.id === id)?.label || shortLabel(id)}`;
          b.addEventListener("click", () => {
            ui.model.value = id;
            ui.model.dispatchEvent(new Event("change"));
          });
          ui.nodataText.append(i ? ", " : " ", b);
        });
        ui.nodataText.append(".");
      }
      ui.probe.hidden = true;
    }
    map.getContainer().classList.toggle("map-nodata", on); // without data the map stays grey
    document.body.classList.toggle("no-data", on); // and only the main menu is on top (see style.css)
    document.body.classList.toggle("no-data-time", on && noData.time); // the time bar too
  }

  function setStatus(text, warn = false) {
    ui.status.textContent = text || "";
    ui.status.classList.toggle("warn", !!warn);
  }

  // ---------- settings (basemap, opacity, sharp cells, contours) saved in the browser; a link with parameters
  // in the URL wins over the saved ones (readHash comes after)
  const SETTINGS_KEY = "weathermaps.settings.v1";
  // version of the saved settings: with 2 (Mapbox basemaps) the colour and border defaults change, and whoever
  // had saved the old ones (borders off) restarts once from the new ones; the other choices stay
  const SETTINGS_VERSION = 2;
  function loadSettings() {
    try {
      const d = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
      if (!d || typeof d !== "object") return;
      const current = d.v >= SETTINGS_VERSION;
      if (typeof d.model === "string") state.model = d.model;
      if (typeof d.var === "string") state.var = d.var;
      if (Number.isFinite(d.step)) state.step = d.step;
      if (typeof d.mode === "string") state.mode = d.mode;
      if (INTERVALS.includes(d.hours)) state.hours = d.hours;
      if (typeof d.base === "string") state.base = d.base;
      if (current && Number.isFinite(d.opacity))
        state.opacity = Math.min(1, Math.max(0.1, d.opacity));
      if (typeof d.crisp === "boolean") state.crisp = d.crisp;
      if (typeof d.iso === "boolean") state.iso = d.iso;
      if (typeof d.snow === "boolean") state.snow = d.snow;
      if (typeof d.ranking === "boolean") state.ranking = d.ranking;
      if (current && BORDER_NAMES[d.borders]) state.borders = d.borders;
      if (["radar", "sat", "vis", "snd", "ens"].includes(d.extra))
        state.extra =
          d.extra === "sat" && d.satProduct === "vis" ? "vis" : d.extra; // visible was once a channel of "sat"
      else if (d.radar === true) state.extra = "radar"; // setting saved by the first version of the radar
      for (const k of ["shareTable", "sharePoints", "sharePointsExtra"])
        if (typeof d[k] === "boolean") state[k] = d[k];
      if (typeof d.shareRatio === "string") state.shareRatio = d.shareRatio;
      if (current && Number.isFinite(d.bordersOpacity))
        state.bordersOpacity = Math.min(1, Math.max(0.1, d.bordersOpacity));
    } catch {
      /* storage unavailable or corrupted data: default values */
    }
  }
  function saveSettings() {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          v: SETTINGS_VERSION,
          model: state.model,
          var: state.var,
          step: state.step,
          mode: state.mode,
          hours: state.hours,
          base: state.base,
          opacity: state.opacity,
          crisp: state.crisp,
          iso: state.iso,
          snow: state.snow,
          ranking: state.ranking,
          borders: state.borders,
          bordersOpacity: state.bordersOpacity,
          extra: state.extra,
          shareTable: state.shareTable,
          shareRatio: state.shareRatio,
          sharePoints: state.sharePoints,
          sharePointsExtra: state.sharePointsExtra,
        }),
      );
    } catch {
      /* storage unavailable */
    }
  }

  // ---------- state in the URL
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    for (const k of ["model", "var", "mode"]) if (p.get(k)) state[k] = p.get(k);
    // accumulations: range (from, to) and kind (ore = 3/6/12/24, without = Total). Old links (from + step, without to)
    // become a range with Total; "ore" alone (even older links) is the hours button over the whole run
    const ore = +p.get("ore");
    state.cum = INTERVALS.includes(ore) ? "hours" : "total";
    if (state.cum === "hours") state.hours = ore;
    if (p.has("to") && Number.isFinite(+p.get("to"))) {
      state.rangeFrom = Number.isFinite(+p.get("from")) ? +p.get("from") : 0;
      state.rangeTo = +p.get("to");
    } else if (
      p.has("from") &&
      Number.isFinite(+p.get("from")) &&
      p.get("step")
    ) {
      state.rangeFrom = +p.get("from");
      state.rangeTo = +p.get("step");
      state.cum = "total";
    }
    // the "corsa"/"run" parameters of old links are ignored: the latest complete run is always shown
    if (p.get("step")) state.step = +p.get("step");
    if (p.get("opacity"))
      state.opacity = Math.min(1, Math.max(0.1, +p.get("opacity")));
    if (p.get("crisp")) state.crisp = p.get("crisp") === "1";
    if (p.get("iso")) state.iso = p.get("iso") !== "0";
    if (p.get("neve")) state.snow = p.get("neve") !== "0";
  }
  // Safari allows at most 100 replaceState calls every 30 seconds, then throws: dragging the slider back and forth
  // the map update stopped there (it looked frozen). So the address is written shortly after the last
  // change (once for a series of moves) and a possible error stops nothing.
  function replaceHash(hash) {
    try {
      history.replaceState(history.state, "", hash);
    } catch {
      /* browser limit: the address is updated at the next change */
    }
  }
  let hashTimer = null;
  // when leaving the page (reload, close) the pending address is written right away
  window.addEventListener("pagehide", () => {
    if (hashTimer) writeHashNow();
  });
  function writeHash() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(writeHashNow, 300);
  }
  function writeHashNow() {
    hashTimer = null;
    const p = new URLSearchParams();
    const previous = new URLSearchParams(location.hash.slice(1));
    for (const key of [
      "chart",
      "place",
      "chartModel",
      "chartRun",
      "chartStep",
      "chartFrom",
      "chartEns",
      "chartEnsVar",
      "chartMulti",
      "chartFam",
      "chartMods",
      "chartSnd",
    ])
      if (previous.has(key)) p.set(key, previous.get(key));
    for (const k of ["model", "var", "step", "mode", "opacity"])
      if (state[k] != null) p.set(k, state[k]);
    if (rangeMode() && state.rangeTo != null) {
      p.set("from", state.rangeFrom ?? 0);
      p.set("to", state.rangeTo);
      if (state.cum === "hours") p.set("ore", state.hours);
    }
    if (state.crisp) p.set("crisp", "1");
    if (!state.iso) p.set("iso", "0");
    if (!state.snow) p.set("neve", "0");
    replaceHash("#" + p.toString());
  }

  // ---------- filling the controls
  // flags: flag-icons library (all 4:3, same width); for the median a Lucide "layers" icon (ISC)
  const LAYERS_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/></svg>';
  const modelIcon = (m) =>
    m.country
      ? `<span class="fi fi-${m.country}"></span>`
      : m.id === "mean"
        ? LAYERS_ICON
        : "";

  /** Model select: flag + name. The initial <button><selectedcontent> stays in place. */
  // the select drawn by the page (appearance: base-select): the options can have a second line; elsewhere they are
  // plain text, where it would end up glued to the name
  const RICH_SELECT = CSS.supports?.("appearance", "base-select") ?? false;
  function fillModelSelect(models, value, select = ui.model) {
    for (const o of [...select.querySelectorAll("option")]) o.remove();
    for (const m of models) {
      const o = document.createElement("option");
      o.value = m.id;
      const kind = m.country ? "flag" : "glyph";
      // second line (menus drawn by the page only, see renderModelSubs): latest run and the model at the edges
      o.innerHTML =
        `<span class="opt-icon ${kind}" aria-hidden="true">${modelIcon(m)}</span>` +
        `<span class="opt-text"><span class="opt-line"><span class="opt-label"></span></span>${RICH_SELECT ? '<span class="opt-sub"></span>' : ""}</span>`;
      o.querySelector(".opt-label").textContent = m.label;
      o.selected = m.id === value;
      select.append(o);
    }
    select.value = value;
  }

  function fillSelect(sel, items, value) {
    sel.replaceChildren(
      ...items.map(([v, label]) => new Option(label, v, false, v === value)),
    );
  }

  // all models, always: changing field does not change the model by itself; if it does not provide it the notice
  // in the centre of the map says so (see update)
  function setupModels() {
    const models = meta.models;
    if (!models.find((m) => m.id === state.model))
      state.model = (
        models.find((m) => variable().models.includes(m.id)) || models[0]
      ).id;
    fillModelSelect(models, state.model);
    renderModelSubs();
    renderModelInfo();
    menus.refresh();
  }

  // ---------- info icon about the chosen model
  function renderModelInfo() {
    const m = meta.models.find((x) => x.id === state.model);
    const text = m?.description || "";
    ui.modelInfo.textContent = text;
    ui.modelInfoBtn.title = text ? `${m.label}: ${text}` : "";
    ui.modelInfoBtn.hidden = !text;
    if (!text) setModelInfoOpen(false);
  }
  function setModelInfoOpen(open) {
    ui.modelInfo.hidden = !open;
    ui.modelInfoBtn.setAttribute("aria-expanded", String(open));
    if (open) placeModelInfo();
  }
  // the note floats over everything (position: fixed, see style.css): 8px under the model row, as wide as it
  function placeModelInfo() {
    const row = ui.modelInfo.closest(".row").getBoundingClientRect();
    Object.assign(ui.modelInfo.style, {
      top: `${row.bottom + 8}px`,
      left: `${row.left}px`,
      width: `${row.width}px`,
    });
  }
  // it would stay behind while the panel scrolls or the window changes: close it
  ui.panel.addEventListener("scroll", () => setModelInfoOpen(false), true);
  addEventListener("resize", () => !ui.modelInfo.hidden && setModelInfoOpen(false));
  ui.modelInfoBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setModelInfoOpen(ui.modelInfo.hidden);
  });
  document.addEventListener("click", (e) => {
    if (
      !ui.modelInfo.hidden &&
      !e.target.closest("#model-info, #model-info-btn")
    )
      setModelInfoOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") setModelInfoOpen(false);
  });

  function setupVars() {
    if (!meta.variables.find((v) => v.id === state.var))
      state.var = meta.variables[0].id;
    fillSelect(
      ui.varSel,
      meta.variables.map((v) => [v.id, v.menu_label || v.label]), // short name, fits on one line
      state.var,
    );
    ui.varRow.hidden = meta.variables.length < 2;
    menus.refresh();
  }

  // ---------- model and field menus
  // Computers: a panel that opens to the right of the side panel on click (not on hover: it opened while the pointer
  // just passed over the panel), closed by a click outside, Escape or a pick. Phones and tablets in
  // portrait (mobileMq): a bottom sheet. The two <select> stay in the page, hidden: they keep the value and fire
  // "change" as before, so the rest of the page does not know about the menus.
  const svgIcon = (paths, size = 24) =>
    `<svg viewBox="0 0 ${size} ${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  // Lucide (ISC): cloud-rain, thermometer, snowflake, wind, gauge, globe, grid-3x3, clock, x, chevron-right
  const MENU_ICONS = {
    rain: svgIcon('<path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M16 14v6"/><path d="M8 14v6"/><path d="M12 16v6"/>'),
    temp: svgIcon('<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>'),
    snow: svgIcon('<path d="M2 12h20"/><path d="M12 2v20"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/>'),
    wind: svgIcon('<path d="M12.8 19.6A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/><path d="M9.8 4.4A2 2 0 1 1 11 8H2"/>'),
    gauge: svgIcon('<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>'),
    globe: svgIcon('<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>'),
    grid: svgIcon('<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>'),
    clock: svgIcon('<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>'),
    close: svgIcon('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'),
    chevron: svgIcon('<path d="m9 18 6-6-6-6"/>'),
  };
  // sections of the field menu, in order. Here and not in meta.json: a page-only deploy reuses the published
  // meta.json. A field missing here ends up in "Altre", at the bottom
  const FIELD_SECTIONS = [
    ["Precipitazioni", "rain", ["tp", "tp_hzero", "tp_wind700", "tcc"]],
    ["Temperatura", "temp", ["t2m", "tw2m", "t850"]],
    ["Neve e quote", "snow", ["sf", "hzero", "hwzero", "snowlmt"]],
    ["Vento", "wind", ["wind10", "wind700", "wind850", "r850_wind850"]],
    ["Sinottica", "gauge", ["z500_msl", "wind500_z500"]],
  ];
  const RECENT_COUNT = 4; // "Appena aggiornati": the models whose data arrived last
  const FRESH_MIN = 60; // green dot: data arrived within the last hour
  const escapeHtml = (s) =>
    String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function fieldSections() {
    const vars = meta.variables;
    const known = new Set(FIELD_SECTIONS.flatMap((s) => s[2]));
    const out = FIELD_SECTIONS.map(([name, icon, ids]) => [
      name,
      icon,
      ids.map((id) => vars.find((v) => v.id === id)).filter(Boolean),
    ]);
    out.push(["Altre", null, vars.filter((v) => !known.has(v.id))]);
    return out.filter((s) => s[2].length);
  }
  const sectionOf = (id) => fieldSections().find((s) => s[2].some((v) => v.id === id));
  /** When the newest data of a model arrived (ms), from runs.json (`updated_at` of the run shown). */
  function arrivedAt(id) {
    const at = (runs?.[id] || []).find((r) => !r.incoming)?.updated_at;
    return at ? Date.parse(at) : NaN;
  }
  const minutesAgo = (ms) => Math.max(0, Math.round((Date.now() - ms) / 60000));
  const shortAge = (min) =>
    min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} g`;
  function modelSub(m, withBase = true) {
    const run = (runs?.[m.id] || []).find((r) => !r.incoming)?.run;
    const base = !m.base ? "" : ["globale", "mediana"].includes(m.base) ? m.base : `base ${m.base}`;
    // in the grouped list the section already says it: only the run
    return [run ? `${cycle(run)} ${fmtRunDay(run)}` : "nessuna corsa", withBase && base].filter(Boolean).join(" · ");
  }

  function modelRow(m, withAge) {
    const late = lateRuns(m.id);
    const at = arrivedAt(m.id);
    const min = minutesAgo(at);
    const age =
      withAge && !Number.isNaN(at)
        ? `<span class="mm-age">${min < FRESH_MIN ? '<span class="mm-fresh" aria-hidden="true"></span>' : ""}${shortAge(min)}</span>`
        : "";
    return (
      `<button type="button" class="mm-opt mm-model" role="option" data-id="${m.id}" aria-selected="${m.id === state.model}">` +
      `<span class="mm-icon">${modelIcon(m)}</span>` +
      `<span class="mm-name">${escapeHtml(m.label)}${late ? `<span class="mm-late" title="In ritardo: ${lateText(late)}"></span>` : ""}</span>` +
      age +
      `<span class="mm-sub">${escapeHtml(modelSub(m, withAge))}</span></button>`
    );
  }
  function recentModels() {
    return meta.models
      .filter((m) => m.id !== "mean" && !Number.isNaN(arrivedAt(m.id)))
      .sort((a, b) => arrivedAt(b.id) - arrivedAt(a.id))
      .slice(0, RECENT_COUNT);
  }
  // "Tutti i modelli" in sections: the global models (and the median), then the limited-area models grouped by the
  // model that drives them at the edges (`base` in meta.json). A LAM with no or an unknown base goes in "Altri LAM"
  const LAM_BASES = [
    ["IFS", "LAM su base ECMWF"],
    ["GFS", "LAM su base GFS"],
    ["ICON", "LAM su base ICON"],
    ["ARPEGE", "LAM su base ARPEGE"],
  ];
  const isGlobal = (m) => m.base === "globale" || m.id === "mean";
  function lamGroups() {
    const lams = meta.models.filter((m) => !isGlobal(m));
    const known = new Set(LAM_BASES.map((b) => b[0]));
    return [
      ...LAM_BASES.map(([base, title]) => [title, lams.filter((m) => m.base === base)]),
      ["Altri LAM", lams.filter((m) => !known.has(m.base))],
    ].filter((g) => g[1].length);
  }
  /** Splits the LAM groups, in order, into two columns as even as possible (a group is never cut). */
  function splitGroups(groups) {
    const w = (gs) => gs.reduce((t, g) => t + g[1].length + 0.6, 0); // a heading weighs about 0.6 rows
    let best = groups.length;
    let bestH = Infinity;
    for (let k = 1; k <= groups.length; k++) {
      const h = Math.max(w(groups.slice(0, k)), w(groups.slice(k)));
      if (h < bestH) [best, bestH] = [k, h];
    }
    return [groups.slice(0, best), groups.slice(best)];
  }
  const groupHtml = ([title, models]) =>
    `<div class="mm-subgroup" role="group" aria-label="${escapeHtml(title)}"><div class="mm-head mm-subhead">${MENU_ICONS.grid}${escapeHtml(title)}</div>` +
    `${models.map((m) => modelRow(m, false)).join("")}</div>`;
  const closeBtn = `<button type="button" class="mm-close" aria-label="Chiudi" title="Chiudi">${MENU_ICONS.close}</button>`;

  // ----- contents (computer panel and phone sheet)
  function modelPanel(el) {
    const globals = meta.models.filter(isGlobal);
    const half = Math.ceil(globals.length / 2);
    const lams = lamGroups();
    el.className = "mm-pop mm-pop-models";
    el.innerHTML =
      `<div class="mm-recent"><div class="mm-head mm-head-recent">${MENU_ICONS.clock}Appena aggiornati</div>` +
      `${recentModels().map((m) => modelRow(m, true)).join("")}</div>` +
      `<div class="mm-all"><div class="mm-head">${MENU_ICONS.globe}Globali${closeBtn}</div><div class="mm-cols">` +
      `<div class="mm-col">${globals.slice(0, half).map((m) => modelRow(m, false)).join("")}</div>` +
      `<div class="mm-col">${globals.slice(half).map((m) => modelRow(m, false)).join("")}</div></div>` +
      (lams.length
        ? `<div class="mm-cols mm-cols-lam">` +
          splitGroups(lams)
            .map((col) => `<div class="mm-col">${col.map(groupHtml).join("")}</div>`)
            .join("") +
          `</div>`
        : "") +
      `</div>`;
  }
  function fieldPanel(el) {
    el.className = "mm-pop mm-pop-fields";
    el.innerHTML =
      `${closeBtn}<div class="mm-rows">` +
      fieldSections()
        .map(
          ([name, icon, vars]) =>
            `<div class="mm-row" role="group" aria-label="${escapeHtml(name)}">` +
            `<div class="mm-sec">${icon ? MENU_ICONS[icon] : ""}<span>${escapeHtml(name)}</span></div>` +
            vars
              .map(
                (v) =>
                  `<button type="button" class="mm-opt mm-tile" role="option" data-id="${v.id}" aria-selected="${v.id === state.var}">` +
                  `<span class="mm-thumb"><img alt="" loading="lazy" src="previews/${v.id}.jpg" onerror="this.remove()"></span>` +
                  `<span class="mm-tname">${escapeHtml(v.menu_label || v.label)}</span></button>`,
              )
              .join("") +
            `</div>`,
        )
        .join("") +
      `</div>`;
  }
  function modelSheet(el) {
    el.className = "mm-sheet-body mm-sheet-models";
    el.innerHTML =
      `<section class="mm-group mm-group-recent"><div class="mm-sheet-sec"><span>Appena aggiornati</span>${MENU_ICONS.clock}</div>` +
      `<div class="mm-list">${recentModels().map((m) => modelRow(m, true)).join("")}</div></section>` +
      `<section class="mm-group"><div class="mm-sheet-sec"><span>Globali</span>${MENU_ICONS.globe}</div>` +
      `<div class="mm-list">${meta.models.filter(isGlobal).map((m) => modelRow(m, false)).join("")}</div></section>` +
      (lamGroups().length
        ? lamGroups()
            .map(
              ([title, models]) =>
                `<section class="mm-group"><div class="mm-sheet-sec"><span>${escapeHtml(title)}</span>${MENU_ICONS.grid}</div>` +
                `<div class="mm-list" role="group" aria-label="${escapeHtml(title)}">${models.map((m) => modelRow(m, false)).join("")}</div></section>`,
            )
            .join("")
        : "");
  }
  function fieldSheet(el) {
    el.className = "mm-sheet-body mm-sheet-fields";
    el.innerHTML = fieldSections()
      .map(
        ([name, icon, vars]) =>
          `<section class="mm-group"><div class="mm-sheet-sec"><span>${escapeHtml(name)}</span>${icon ? MENU_ICONS[icon] : ""}</div>` +
          `<div class="mm-list" role="group" aria-label="${escapeHtml(name)}">` +
          vars
            .map(
              (v) =>
                `<button type="button" class="mm-opt mm-field" role="option" data-id="${v.id}" aria-selected="${v.id === state.var}">` +
                `<span class="mm-sq"><img alt="" loading="lazy" src="previews/${v.id}.jpg" onerror="this.remove()"></span>` +
                `<span class="mm-name">${escapeHtml(v.menu_label || v.label)}</span></button>`,
            )
            .join("") +
          `</div></section>`,
      )
      .join("");
  }

  // ----- the phone sheet, shared by the two menus
  const sheet = document.createElement("dialog");
  sheet.className = "mm-sheet";
  sheet.innerHTML =
    '<div class="mm-sheet-head"><div class="mm-handle"></div><div class="mm-sheet-bar"><span class="mm-sheet-title"></span>' +
    closeBtn +
    '</div></div><div class="mm-sheet-body" tabindex="-1" autofocus></div>'; // autofocus: showModal focuses the list, not the X or the first entry (no focus ring on a phone)
  document.body.append(sheet);
  const sheetHead = sheet.querySelector(".mm-sheet-head");
  const sheetTitle = sheet.querySelector(".mm-sheet-title");
  const sheetBody = sheet.querySelector(".mm-sheet-body");
  sheet.setAttribute("aria-label", "Menu");
  let sheetMenu = null; // the menu that opened it
  let sheetByKeyboard = false; // opened with the keyboard: focus goes back to the button when it closes
  function openSheet(menu, byKeyboard = false) {
    sheetMenu = menu;
    sheetByKeyboard = byKeyboard;
    sheetTitle.textContent = menu.title;
    menu.renderSheet(sheetBody);
    sheet.showModal();
    sheetBody.scrollTop = 0; // after showModal: on a closed dialog the reset is ignored
    menu.trigger.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add("in")));
    // the field menu scrolls to the chosen entry if it is below the fold (not the models: "Appena aggiornati"
    // stays on top). Measured against the body: the sheet is still sliding in
    const sel = menu.revealSelected && sheetBody.querySelector('[aria-selected="true"]');
    if (sel) {
      const r = sel.getBoundingClientRect();
      const br = sheetBody.getBoundingClientRect();
      if (r.bottom > br.bottom) sheetBody.scrollTop += r.bottom - br.bottom + 48;
    }
  }
  function closeSheet() {
    if (!sheet.open) return;
    sheet.classList.remove("in");
    sheet.style.transform = "";
    const menu = sheetMenu;
    menu?.trigger.setAttribute("aria-expanded", "false");
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      sheet.close();
      // with a finger: no focus left on the button (showModal's return focus would draw the focus ring)
      if (sheetByKeyboard) menu?.trigger.focus({ preventScroll: true });
      else document.activeElement?.blur();
    };
    sheet.addEventListener("transitionend", finish, { once: true });
    setTimeout(finish, 350); // no transition (reduced motion)
  }
  sheet.addEventListener("cancel", (e) => {
    e.preventDefault(); // Esc and the back gesture: slide down instead of vanishing
    closeSheet();
  });
  sheet.addEventListener("click", (e) => {
    if (e.target === sheet || e.target.closest(".mm-close")) return closeSheet(); // backdrop or X
    const b = e.target.closest(".mm-opt");
    if (b && sheetMenu) {
      sheetMenu.pick(b.dataset.id);
      closeSheet();
    }
  });
  // drag the head down to close: past 90px or a quick flick
  let drag = null;
  sheetHead.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".mm-close")) return;
    drag = { y: e.clientY, t: performance.now(), dy: 0 };
    sheetHead.setPointerCapture(e.pointerId);
    sheet.classList.add("dragging");
  });
  sheetHead.addEventListener("pointermove", (e) => {
    if (!drag) return;
    drag.dy = Math.max(0, e.clientY - drag.y);
    sheet.style.transform = `translateY(${drag.dy}px)`;
  });
  const endDrag = () => {
    if (!drag) return;
    const speed = drag.dy / Math.max(1, performance.now() - drag.t); // px per ms
    sheet.classList.remove("dragging");
    if (drag.dy > 90 || (drag.dy > 20 && speed > 0.5)) closeSheet();
    else sheet.style.transform = "";
    drag = null;
  };
  sheetHead.addEventListener("pointerup", endDrag);
  sheetHead.addEventListener("pointercancel", endDrag);

  // ----- the computer panel: placement
  const EDGE = 12;
  const allMenus = [];
  function makeMenu({ select, title, renderPanel, renderSheet, triggerContent, revealSelected }) {
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "mm-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", title);
    select.after(trigger);
    select.hidden = true;
    const pop = document.createElement("div");
    pop.setAttribute("role", "listbox");
    pop.setAttribute("aria-label", title);
    pop.hidden = true;
    // arrow from the panel's left edge to the button (a sibling, not inside: the panel scrolls and would clip it)
    const arrow = document.createElement("div");
    arrow.className = "mm-arrow";
    arrow.hidden = true;
    document.body.append(pop, arrow);

    const isOpen = () => !pop.hidden;
    function place() {
      // to the right of the side panel, its first row level with the button; inside the window: up if it does not
      // fit below, scrolling inside if it is taller than the window
      const side = ui.panel.getBoundingClientRect();
      const t = trigger.getBoundingClientRect();
      pop.style.maxHeight = "";
      pop.style.left = `${side.right + EDGE}px`;
      pop.style.top = `${Math.max(EDGE, t.top - EDGE)}px`;
      const r = pop.getBoundingClientRect();
      if (r.bottom > innerHeight - EDGE)
        pop.style.top = `${Math.max(EDGE, innerHeight - EDGE - r.height)}px`;
      if (pop.getBoundingClientRect().height > innerHeight - 2 * EDGE)
        pop.style.maxHeight = `${innerHeight - 2 * EDGE}px`;
      // the arrow points at the middle of the button, kept clear of the panel's rounded corners
      const p = pop.getBoundingClientRect();
      const y = Math.min(Math.max(t.top + t.height / 2, p.top + 20), p.bottom - 20);
      arrow.style.left = `${p.left + 1}px`; // +1: over the panel border, which would cross the arrow base
      arrow.style.top = `${y}px`;
      // over the models' "Appena aggiornati" column the arrow takes that column's tint, so it looks part of it
      const recent = pop.querySelector(".mm-recent")?.getBoundingClientRect();
      arrow.classList.toggle("on-recent", !!recent && y >= recent.top && y <= recent.bottom);
    }
    function setOpen(open) {
      if (open === isOpen()) return;
      if (open) {
        for (const m of allMenus) if (m !== api) m.setOpen(false);
        renderPanel(pop);
        pop.hidden = false;
        arrow.hidden = false;
        place();
      } else pop.hidden = arrow.hidden = true;
      trigger.setAttribute("aria-expanded", String(open));
    }
    trigger.addEventListener("click", (e) => {
      if (mobileMq.matches) return openSheet(api, e.detail === 0); // detail 0: Enter/Space, not a tap
      setOpen(!isOpen());
    });
    document.addEventListener("pointerdown", (e) => {
      if (isOpen() && !pop.contains(e.target) && !trigger.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen()) {
        setOpen(false);
        trigger.focus();
      }
    });
    pop.addEventListener("click", (e) => {
      if (e.target.closest(".mm-close")) {
        setOpen(false);
        trigger.focus();
        return;
      }
      const b = e.target.closest(".mm-opt");
      if (b) {
        setOpen(false);
        api.pick(b.dataset.id);
      }
    });
    addEventListener("resize", () => isOpen() && setOpen(false));
    mobileMq.addEventListener("change", () => setOpen(false));

    const api = {
      title,
      trigger,
      revealSelected,
      renderSheet,
      setOpen,
      pick(id) {
        if (select.value === id) return;
        select.value = id;
        select.dispatchEvent(new Event("change"));
      },
      refresh() {
        trigger.innerHTML = `${triggerContent()}<span class="mm-chev">${MENU_ICONS.chevron}</span>`;
        if (isOpen()) renderPanel(pop); // new runs while it is open
      },
    };
    select.addEventListener("change", () => api.refresh());
    allMenus.push(api);
    return api;
  }
  const modelMenu = makeMenu({
    select: ui.model,
    title: "Modello",
    renderPanel: modelPanel,
    renderSheet: modelSheet,
    revealSelected: false,
    triggerContent: () => {
      const m = meta?.models.find((x) => x.id === state.model);
      return m
        ? `<span class="mm-icon">${modelIcon(m)}</span><span class="mm-label">${escapeHtml(m.label)}</span>`
        : "";
    },
  });
  const fieldMenu = makeMenu({
    select: ui.varSel,
    title: "Grandezza",
    renderPanel: fieldPanel,
    renderSheet: fieldSheet,
    revealSelected: true,
    triggerContent: () => {
      const v = meta?.variables.find((x) => x.id === state.var);
      if (!v) return "";
      const icon = sectionOf(v.id)?.[1];
      return `<span class="mm-icon">${icon ? MENU_ICONS[icon] : ""}</span><span class="mm-label">${escapeHtml(v.menu_label || v.label)}</span>`;
    },
  });
  const menus = {
    refresh() {
      if (!meta) return;
      modelMenu.refresh();
      fieldMenu.refresh();
    },
  };

  function setupModes() {
    const v = variable();
    if (!v.modes.includes(state.mode)) state.mode = v.modes[0];
    // accumulated fields: Totale · 3h · 6h · 12h · 24h; the double slider allows any other interval.
    const opts = v.modes.flatMap((m) =>
      m === "interval"
        ? INTERVALS.map((h) => [m, h, `${h}h`])
        : [[m, null, { total: "Totale", value: "Valore" }[m] || m]],
    );
    ui.mode.replaceChildren(
      ...opts.map(([m, h, text]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = text;
        b.dataset.mode = m;
        if (h) b.dataset.hours = h;
        if (h)
          b.title = `Le ${h} ore che finiscono all'ora mostrata (il play va avanti di ${h} ore)`;
        else if (m === "total")
          b.title = "Cumulata dall'inizio dell'intervallo";
        b.setAttribute("aria-pressed", String(modePressed(m, h)));
        b.addEventListener("click", () => {
          if (rangeMode()) {
            // the range stays the chosen one: only the accumulation kind changes; the end of the range is shown
            togglePlay(false);
            state.cum = h ? "hours" : "total";
            if (h) {
              // fixed hours: always restart from the first interval of the run (the Total period stays remembered)
              state.hours = h;
              state.step = slideSteps()[0] ?? state.step;
            } else state.step = state.rangeTo ?? state.step;
          } else state.mode = m;
          setupModes();
          setupSteps();
          update();
        });
        return b;
      }),
    );
    ui.modeRow.hidden = v.modes.length < 2;
    // two-thumb slider only with Total; with fixed hours the one-thumb one (see slideSteps)
    document.body.classList.toggle("range-mode", dualMode());
    updateModeSelection();
  }

  // lit button: with accumulations the chosen kind (Total or hours), otherwise the mode
  function modePressed(m, h) {
    if (!rangeMode()) return m === state.mode;
    return h
      ? state.cum === "hours" && h === state.hours
      : state.cum !== "hours";
  }
  function updateModeSelection() {
    for (const button of ui.mode.querySelectorAll("button")) {
      const hours = button.dataset.hours ? +button.dataset.hours : null;
      button.setAttribute(
        "aria-pressed",
        String(modePressed(button.dataset.mode, hours)),
      );
    }
  }

  /** Run to show: the latest complete one (runs still incoming are not shown). */
  function runList() {
    return (runs[state.model] || []).filter(
      (r) => !r.incoming && r.variables[dataVar()],
    );
  }
  /** Newest run still incoming, only for the notice. */
  const incomingRun = () =>
    (runs[state.model] || []).find((r) => r.incoming && r.variables[dataVar()]);

  // ---------- source late: runs that should be out by now (typical delay + margin) and are not
  const LATE_MARGIN_H = 3;
  /** Runs missing after the newest one we have (incoming ones count): 0 = on time, or nothing to judge. Computed
   *  with the device clock, so the notice works even if our own updates stop. */
  function lateRuns(id) {
    const m = meta.models.find((x) => x.id === id);
    const have = (runs[id] || []).map((r) => r.run).sort().at(-1);
    if (!m || id === "mean" || m.delay_hours == null || !m.cycles?.length || !have)
      return 0;
    const last = runDate(have).getTime();
    let t = Date.now() - (m.delay_hours + LATE_MARGIN_H) * 3600e3;
    t -= t % 3600e3;
    let n = 0;
    for (; t > last; t -= 3600e3)
      if (m.cycles.includes(new Date(t).getUTCHours())) n++;
    return n;
  }
  const lateText = (n) =>
    n === 1
      ? "la corsa successiva non è ancora stata pubblicata"
      : `le ${n} corse successive non sono ancora state pubblicate`;
  /** Yellow dot next to the late models in the model menu. */
  /** Model menu, second line of each option: the latest complete run and what drives the model at the edges
   *  ("00Z mer 25 nov · base IFS"; "globale" for the global models). Not in the closed field (style.css). */
  function renderModelSubs() {
    if (!meta || !runs) return;
    for (const o of ui.model.querySelectorAll("option")) {
      const sub = o.querySelector(".opt-sub");
      if (!sub) continue;
      const m = meta.models.find((x) => x.id === o.value);
      const run = (runs[o.value] || []).find((r) => !r.incoming)?.run;
      const base = !m?.base
        ? ""
        : ["globale", "mediana"].includes(m.base)
          ? m.base
          : `base ${m.base}`;
      sub.textContent = [run ? `${cycle(run)} ${fmtRunDay(run)}` : "nessuna corsa", base]
        .filter(Boolean)
        .join(" · ");
    }
  }
  function markLateModels() {
    renderModelSubs();
    for (const o of ui.model.querySelectorAll("option")) {
      const n = lateRuns(o.value);
      let dot = o.querySelector(".opt-late");
      if (!n) {
        dot?.remove();
        continue;
      }
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "opt-late";
        (o.querySelector(".opt-line") || o).append(dot); // right after the name, on its line
      }
      dot.title = `In ritardo: ${lateText(n)}`;
    }
    menus.refresh(); // ages and late dots of the menus (an open one is redrawn too)
  }

  /** Returns true if the run shown has changed. */
  function setupRuns() {
    const before = state.run;
    const r = runList()[0];
    state.run = r ? r.run : null;
    if (!r) {
      // field the model does not have: the notice already says so, no run to show here
      ui.run.textContent = variable()?.models.includes(state.model)
        ? "nessuna corsa disponibile"
        : "—";
      ui.run.title = "";
      ui.runAge.textContent = "";
    } else {
      ui.run.innerHTML = `<strong>${cycle(r.run)}</strong> ${fmtRunDay(r.run)}`;
      ui.run.title = `Corsa delle ${cycle(r.run)} del ${fmtRunDay(r.run)}: l'ultima completa`;
      const sel = r.variables[dataVar()];
      // short text: the "Corsa" row fits on one line even in the narrow panel; the long one in the tooltip
      const n = sel?.members ? Object.keys(sel.members).length : 0;
      ui.runAge.textContent =
        state.model === "mean" && n ? `${n} modelli` : fmtAge(r.run);
      ui.runAge.title =
        state.model === "mean" && n
          ? `Mediana di ${n} modelli`
          : `Emessa ${fmtAge(r.run)}`;
    }
    const late = r ? lateRuns(state.model) : 0;
    ui.runLate.hidden = !late;
    if (late)
      ui.runLate.textContent = `In ritardo: ${lateText(late)}. Mostriamo l'ultima disponibile.`;
    markLateModels();
    renderRunLive(incomingRun());
    return before !== state.run;
  }

  // ---------- incoming run: status + "Aggiorna" (refresh) button
  let refreshing = false;

  /** Notice of the incoming run: it is shown once complete, meanwhile its progress is visible. */
  function renderRunLive(incoming) {
    const info = incoming?.variables[dataVar()];
    ui.runLive.hidden = !info && !refreshing;
    if (info)
      ui.runLiveText.textContent = `${cycle(incoming.run)} in arrivo · ${info.steps.length}/${info.expected ?? steps().length} passi`;
    else if (state.run)
      ui.runLiveText.textContent = `Corsa ${cycle(state.run)} aggiornata`;
  }

  /** Run shown and downloaded steps (of the incoming run too), across all fields. */
  function latestSnapshot(model) {
    const list = runs[model] || [];
    const n = list.reduce(
      (a, r) =>
        a + Object.values(r.variables).reduce((b, v) => b + v.steps.length, 0),
      0,
    );
    return { run: list.find((r) => !r.incoming)?.run || null, n };
  }

  async function doRefresh() {
    if (refreshing) return;
    refreshing = true;
    const model = state.model;
    const before = latestSnapshot(model);
    ui.refresh.disabled = true;
    ui.refresh.textContent = "Controllo…";
    ui.runLiveNote.textContent = "";
    let note;
    if (STATIC) {
      try {
        await refreshRuns();
        if (state.model === model) {
          const changed = setupRuns();
          if (changed) setupSteps();
          if (changed || !current) update();
        }
        const after = latestSnapshot(model);
        const at = publishedAt
          ? new Date(publishedAt).toLocaleTimeString("it-IT", {
              timeZone: "Europe/Rome",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "?";
        if (after.run && after.run !== before.run)
          note = `Nuova corsa ${cycle(after.run)} disponibile`;
        else if (after.n > before.n) note = `${after.n - before.n} nuovi passi`;
        else
          note = `Nessun passo nuovo · dati pubblicati alle ${at}, aggiornati ogni ora`;
      } catch (e) {
        note = `Aggiornamento non riuscito: ${e.message}`;
      }
      refreshing = false;
      ui.refresh.disabled = false;
      ui.refresh.textContent = "↻ Aggiorna";
      ui.runLiveNote.textContent = note;
      if (state.model === model) renderRunLive(incomingRun());
      return;
    }
    try {
      const res = await fetch(
        `api/refresh?model=${encodeURIComponent(model)}`,
        { method: "POST" },
      );
      if (!res.ok) throw new Error(res.statusText);
      const started = await res.json();
      const t0 = Date.now();
      // follows the update on the server and shows the steps as they arrive
      for (;;) {
        await new Promise((r) => setTimeout(r, 2500));
        const st = await fetch(
          `api/refresh?model=${encodeURIComponent(model)}`,
          { cache: "no-store" },
        ).then((r) => r.json());
        await refreshRuns();
        if (state.model === model) {
          const changed = setupRuns();
          if (changed) setupSteps();
          if (changed || !current) update();
        }
        const now = latestSnapshot(model);
        const added = now.run === before.run ? now.n - before.n : now.n;
        if (st.running)
          ui.refresh.textContent =
            added > 0 ? `Scarico… +${added}` : "Controllo…";
        if (!st.running || Date.now() - t0 > 5 * 60e3) break;
      }
      const after = latestSnapshot(model);
      if (after.run && after.run !== before.run)
        note = `Nuova corsa ${cycle(after.run)} disponibile`;
      else if (after.n > before.n)
        note = `${after.n - before.n} nuovi passi scaricati`;
      else if (started.reason === "cooldown" && started.finished) {
        const ago = Math.round(Date.now() / 1000 - started.finished);
        note = `Nessun passo nuovo (ultimo controllo ${ago}s fa, riprova fra ${Math.max(1, started.cooldown_s - ago)}s)`;
      } else note = "Nessun passo nuovo per ora";
    } catch (e) {
      note = `Aggiornamento non riuscito: ${e.message}`;
    }
    refreshing = false;
    ui.refresh.disabled = false;
    ui.refresh.textContent = "↻ Aggiorna";
    ui.runLiveNote.textContent = note;
    if (state.model === model) renderRunLive(incomingRun());
  }
  ui.refresh.addEventListener("click", doRefresh);
  // published site: the data are rebuilt every hour, the button could not bring anything newer (only on the local server
  // does it start the download)
  if (STATIC) ui.refresh.hidden = true;

  function setupSteps() {
    const s = steps();
    ui.step.max = s.length - 1;
    if (!s.includes(state.step)) {
      const avail = [...availableSteps()];
      const near = avail
        .filter((x) => s.includes(x) && x <= state.step)
        .reduce((a, x) => Math.max(a, x), -1);
      // a model with fewer steps (AIFS every 6 hours): the nearest earlier step, not back to +24h
      state.step =
        near > 0 ? near : avail.includes(24) ? 24 : (avail[0] ?? s[0]);
    }
    if (rangeMode()) {
      // range: on opening (or if no longer valid, e.g. different range) the whole available run
      const interval = intervalSteps();
      const avail = [...availableSteps()];
      const last = avail.length ? Math.max(...avail) : s[s.length - 1];
      let fresh = false;
      if (!s.includes(state.rangeTo) || state.rangeTo > last) {
        state.rangeTo = last;
        fresh = true;
      }
      if (
        !interval.includes(state.rangeFrom) ||
        state.rangeFrom >= state.rangeTo
      )
        state.rangeFrom = 0;
      if (presetMode()) {
        // fixed hours: the time shown must be one of the thumb's stops
        const frames = slideSteps();
        if (!frames.includes(state.step))
          state.step =
            [...frames].reverse().find((x) => x <= state.step) ??
            frames[0] ??
            state.step;
      } else if (
        fresh ||
        !(state.step > state.rangeFrom && state.step <= state.rangeTo)
      )
        state.step = state.rangeTo;
      syncMode();
    }
    ui.step.max = slideSteps().length - 1;
    ui.step.value = slideSteps().indexOf(state.step);
    syncIntervalSliders();
    updateModeSelection();
  }

  function renderLegend() {
    ui.legend.hidden = state.extra === "vis"; // natural colours: nothing to explain
    if (state.extra === "vis") {
      ui.legend.innerHTML = "";
      return;
    }
    if (state.extra === "sat") {
      // satellite: colours of the clouds by height (infrared), from the lowest to the thunderstorm tops
      ui.legend.innerHTML =
        `<h2><span class="lg-label">Nubi da satellite </span>(infrarosso)</h2><ol class="lg-continuous">` +
        [
          ["basse", ""],
          ["medie", ""],
          ["alte", ""],
          ["temporali", ""], // no label at the right end: it went out of the box
        ]
          .map(
            ([tick, end], i) =>
              `<li><i style="background:linear-gradient(to right, ${SAT_SHADES[i]}, ${SAT_SHADES[i + 1]})"></i><span class="lg-tick">${tick}</span>` +
              (end ? `<span class="lg-tick lg-tick-end">${end}</span>` : "") +
              "</li>",
          )
          .join("") +
        "</ol>";
      return;
    }
    if (state.extra === "radar") {
      // radar on: its legend (the service's classes, mm/h) instead of the model's
      ui.legend.innerHTML =
        `<h2><span class="lg-label">Radar, intensità </span>(mm/h)</h2><ol>` +
        RADAR_CLASSES.map(([t, c], i) => {
          const next = RADAR_CLASSES[i + 1]?.[0];
          return `<li><i style="background:${c}"></i><span class="lg-text">${next == null ? `> ${t}` : `${t} … ${next}`}</span><span class="lg-tick">${i === 0 ? 0 : t}</span></li>`;
        }).join("") +
        "</ol>";
      return;
    }
    const v = variable();
    const { thresholds, colors } = v.scale;
    const modeLabel = modePhrase();
    const num = (x) => String(x).replace("-", "−");
    const openLow = v.scale.transparent_below == null; // the first class also includes the lowest values
    // with many thresholds (T850 every 2 °C) one out of two is written, so as not to crowd the bar; even fewer if the
    // labels are long (geopotential: 31 three-digit thresholds)
    let every = thresholds.length > 14 ? 2 : 1;
    const chars = (k) =>
      thresholds.reduce((a, t, i) => a + (i % k ? 0 : num(t).length + 1), 0);
    while (chars(every) > 50) every *= 2;
    if (v.scale.continuous) {
      // smooth bar: one segment per pair of colour stops, thresholds on the edges (the last on the right)
      const n = thresholds.length;
      const segs = thresholds.slice(0, -1).map((t, i) => {
        const tick = i % every ? "" : num(t);
        const end =
          i === n - 2
            ? `<span class="lg-tick lg-tick-end">${(n - 1) % every ? "" : num(thresholds[n - 1])}</span>`
            : "";
        return `<li><i style="background:linear-gradient(to right, ${colors[i]}, ${colors[i + 1]})"></i><span class="lg-tick">${tick}</span>${end}</li>`;
      });
      ui.legend.innerHTML = `<h2><span class="lg-label">${baseLabel()} ${modeLabel} </span>(${v.units})${isoNote(true)}</h2><ol class="lg-continuous">${segs.join("")}</ol>`;
      return;
    }
    const items = thresholds.map((t, i) => {
      const next = thresholds[i + 1];
      const text =
        next == null
          ? `> ${num(t)}`
          : i === 0 && openLow
            ? `< ${num(next)}`
            : `${num(t)} … ${num(next)}`;
      // tick: lower threshold of the class, shown only in the compact bar on mobile
      // the first precipitation class (from 0.1 mm) reads "from 0": the first number sits on the left edge of the bar
      const tick =
        (i === 0 && openLow) || i % every
          ? ""
          : i === 0 && t === 0.1
            ? "0"
            : num(t);
      return `<li><i style="background:${colors[i]}"></i><span class="lg-text">${text}</span><span class="lg-tick">${tick}</span></li>`;
    });
    ui.legend.innerHTML = `<h2><span class="lg-label">${baseLabel()} ${modeLabel} </span>(${v.units})${isoNote(true)}</h2><ol>${items.join("")}</ol>`;
  }

  // ---------- data
  const ctxNow = () => ({ model: state.model, var: dataVar(), run: state.run });

  function fieldUrl(step, mode, ctx, prev) {
    if (STATIC)
      return `data/field/${ctx.model}/${ctx.var}/${ctx.run}/${step}.bin`;
    const p = new URLSearchParams({ ...ctx, step, mode });
    if (mode === "interval") p.set("prev", prev);
    return `api/field?${p}`;
  }

  // field requests in progress: moving the slider quickly piles up dozens (the browser makes 6 at a time
  // per site) and the needed step stays queued behind those already passed: the old ones are cancelled
  const inflight = new Map(); // url -> { ctrl, gen }
  let fetchGen = 0;
  function dropStaleFetches() {
    fetchGen++;
    if (inflight.size <= 5) return; // only a few: let them finish (they are the nearby steps, they will be needed)
    for (const [url, x] of inflight)
      if (x.gen < fetchGen - 1) {
        x.ctrl.abort();
        cache.delete(url);
      }
  }

  async function getField(
    step,
    mode = state.mode,
    ctx = ctxNow(),
    prev = mode === "interval" ? intervalPrev(step) : null,
  ) {
    // static: there is only the total; the accumulation is the difference between two totals (as the server does)
    if (STATIC && mode === "interval")
      return getIntervalStatic(step, ctx, prev);
    // static: the detail fields (e.g. z850) are in the file of the field they belong to (t850)
    if (STATIC) {
      const owner = meta.variables.find((x) =>
        x.details?.some((d) => d.var === ctx.var),
      );
      if (owner) {
        return getField(step, "value", { ...ctx, var: owner.id }).then(
          (f) =>
            f.extra?.[ctx.var] ??
            Promise.reject(new Error(`${ctx.var} non disponibile`)),
        );
      }
    }
    const url = fieldUrl(step, mode, ctx, prev);
    if (!cache.has(url)) {
      const ctrl = new AbortController();
      const mine = { ctrl, gen: fetchGen };
      inflight.set(url, mine);
      const pr = fetch(url, { signal: ctrl.signal })
        .finally(() => {
          if (inflight.get(url) === mine) inflight.delete(url);
        })
        .then(async (r) => {
          if (!r.ok)
            throw Object.assign(
              new Error(
                (await r.json().catch(() => ({}))).detail || r.statusText,
              ),
              { status: r.status },
            );
          return STATIC ? unpackField(await gunzip(await r.arrayBuffer())) : r.json();
        });
      cache.set(url, pr);
      pr.catch(() => cache.delete(url));
    }
    return cache.get(url);
  }

  /** Static site: the data files are stored gzip-compressed (scripts/build_static.py), to stay well under the 1 GB of
   *  GitHub Pages. Recognised by the gzip header (1f 8b 08): older plain files (or a server that already removed the
   *  compression) pass through unchanged. DecompressionStream: Safari/iOS 16.4+, Chrome 80+, Firefox 113+. */
  async function gunzip(buf) {
    const b = new Uint8Array(buf);
    if (!(b[0] === 0x1f && b[1] === 0x8b && b[2] === 8)) return buf;
    if (typeof DecompressionStream === "undefined")
      throw new Error("browser troppo vecchio per leggere i dati: aggiorna il browser");
    return new Response(
      new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer();
  }

  /** Static site: field in compact format (see app/packed.py). JSON header with the value lists replaced
   *  by {"$q": [start, count, scale]}, then the values as 16-bit integers (-32768 = missing). Returns the same object
   *  as /api/field. */
  function unpackField(buf) {
    const n = new DataView(buf).getUint32(0, true);
    const header = JSON.parse(
      new TextDecoder().decode(new Uint8Array(buf, 4, n)),
    );
    const base = 4 + n + ((4 + n) % 2);
    const ints = new Int16Array(buf, base, (buf.byteLength - base) >> 1);
    const walk = (x) => {
      if (Array.isArray(x)) return x.map(walk);
      if (!x || typeof x !== "object") return x;
      const q = x.$q || x.$z;
      if (q) {
        const [start, len, scale] = q,
          out = new Array(len),
          f32 = new Float32Array(len);
        let src = ints,
          off = start;
        if (x.$z) {
          // differences between neighbouring cells, zig-zag, low and high bytes separate (compresses better on the wire)
          const lo = new Uint8Array(buf, base + 2 * start, len),
            hi = new Uint8Array(buf, base + 2 * start + len, len);
          src = new Int16Array(len);
          off = 0;
          let acc = 0;
          for (let k = 0; k < len; k++) {
            const zz = lo[k] | (hi[k] << 8);
            acc = ((acc + ((zz >>> 1) ^ -(zz & 1))) << 16) >> 16; // 16-bit sum, as in the writing
            src[k] = acc;
          }
        }
        for (let k = 0; k < len; k++) {
          const v = src[off + k];
          if (v === -32768) {
            out[k] = null;
            f32[k] = NaN;
          } else {
            out[k] = f32[k] = v / scale;
          }
        }
        F32.set(out, f32); // for drawing, without converting again
        return out;
      }
      return Object.fromEntries(
        Object.entries(x).map(([k, v]) => [k, walk(v)]),
      );
    };
    return walk(header);
  }

  function getIntervalStatic(step, ctx, prevStep) {
    const key = `interval|${ctx.model}|${ctx.var}|${ctx.run}|${step}|${prevStep}`;
    if (!cache.has(key)) {
      const pr = (async () => {
        const cur = await getField(step, "total", ctx);
        if (!prevStep) return { ...cur, mode: "interval", prev_step: 0 };
        const prev = await getField(prevStep, "total", ctx);
        const v = meta.variables.find((x) => x.id === ctx.var);
        const f = 10 ** v.decimals;
        let max = null;
        let min = null;
        const values = cur.values.map((x, k) => {
          const y = prev.values[k];
          if (x == null || y == null) return null;
          const d = Math.round(Math.max(0, x - y) * f) / f;
          if (max == null || d > max) max = d;
          if (min == null || d < min) min = d;
          return d;
        });
        return {
          ...cur,
          mode: "interval",
          prev_step: prevStep,
          values,
          max,
          min,
        };
      })();
      cache.set(key, pr);
      pr.catch(() => cache.delete(key));
    }
    return cache.get(key);
  }

  function prefetch() {
    const s = steps();
    const i = s.indexOf(state.step);
    const avail = availableSteps();
    const cv = variable().contour_field;
    for (const j of [i + 1, i - 1, i + 2]) {
      if (s[j] == null || !avail.has(s[j])) continue;
      const ctx = `${state.model}|${state.var}|${state.run}|${state.mode}|${intervalPrev()}`;
      mainField(s[j])
        .then((f) => {
          // the colour image too, if the map has not changed in the meantime
          if (
            ctx ===
            `${state.model}|${state.var}|${state.run}|${state.mode}|${intervalPrev()}`
          )
            fieldImage(f, true);
        })
        .catch(() => {});
      // the lines too (worker), so during the animation they are ready like the colours
      const cfg = variable().contours;
      const lines = (f) => {
        if (f && cfg && isoNow()) contourLinesOf(f, cfg, true);
      };
      if (cv) contourFieldAt(s[j]).then(lines).catch(() => {});
      else if (cfg) mainField(s[j]).then(lines).catch(() => {});
      if (variable().arrows) arrowsFieldAt(s[j]).catch(() => {});
      snowFieldAt(s[j]).catch(() => {});
    }
  }

  /** Combined entries with arrows: the two wind components at the same time (same files as the "Vento" entries). */
  function arrowsFieldAt(step) {
    const a = variable()?.arrows;
    if (!a) return Promise.resolve(null);
    const ctx = ctxNow();
    const key = `arr|${ctx.model}|${ctx.run}|${a.id}|${step}`;
    if (!cache.has(key)) {
      const parts = STATIC
        ? getField(step, "value", { ...ctx, var: a.id }).then((b) => [
            { ...b, values: b.u },
            { ...b, values: b.v },
          ])
        : Promise.all([
            getField(step, "value", { ...ctx, var: a.u }),
            getField(step, "value", { ...ctx, var: a.v }),
          ]);
      const pr = parts.then(([fu, fv]) => ({
        grid: fu.grid,
        u: fu.values,
        v: fv.values,
      }));
      cache.set(key, pr);
      pr.catch(() => cache.delete(key));
    }
    return cache.get(key);
  }

  // ---------- wind: the "Vento" entries request the two components (eastward `u`, northward `v`, in km/h) and derive
  // the speed (colours, places, ranking) and the direction (arrows)
  function mainField(step) {
    const vec = variable()?.vector;
    if (!vec) return getField(step);
    const ctx = ctxNow();
    const key = `vec|${ctx.model}|${ctx.run}|${vec.u}|${step}`;
    if (!cache.has(key)) {
      // static: the two components are in a single file per step (fewer files to publish)
      const parts = STATIC
        ? getField(step, "value", { ...ctx, var: vec.id || state.var }).then((b) => [
            { ...b, values: b.u },
            { ...b, values: b.v },
          ])
        : Promise.all([
            getField(step, "value", { ...ctx, var: vec.u }),
            getField(step, "value", { ...ctx, var: vec.v }),
          ]);
      const pr = parts.then(([fu, fv]) => {
        let max = null,
          min = null;
        const values = fu.values.map((u, k) => {
          const v = fv.values[k];
          if (u == null || v == null) return null;
          const s = Math.round(Math.hypot(u, v));
          if (max == null || s > max) max = s;
          if (min == null || s < min) min = s;
          return s;
        });
        return {
          ...fu,
          var: state.var,
          values,
          u: fu.values,
          v: fv.values,
          max,
          min,
        };
      });
      cache.set(key, pr);
      pr.catch(() => cache.delete(key));
    }
    return cache.get(key);
  }

  const DIRS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
  /** Where the wind blows from (meteorological convention): degrees from north clockwise and compass point. */
  function windDirAt(f, lat, lon) {
    const { lat0, lon0, dlat, dlon, nx, ny } = f.grid;
    const ix = Math.round((lon - lon0) / dlon),
      iy = Math.round((lat - lat0) / dlat);
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) return null;
    const u = f.u[iy * nx + ix],
      v = f.v[iy * nx + ix];
    if (u == null || v == null || Math.hypot(u, v) < 1) return null;
    const deg = Math.round(((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360);
    return { deg, name: DIRS[Math.round(deg / 45) % 8] };
  }

  // ---------- Extra layers: radar or satellite (one at a time), animated over the latest images. Public WMS services
  // requested by the browser (open CORS, also on the static site); each tile is cleaned up in a canvas (clean) so that
  // only the phenomenon remains above the map. With an extra layer on, the model layers disappear.
  /* radar: our own classes (lower bound in mm/h and colour), the classic scale of Italian radar maps. The service
   * colours the image with these thresholds on the real values: it receives them as a style (SLD) with the request. */
  const RADAR_CLASSES = [
    [0.2, "#9a8a9b"],
    [1, "#2400ff"],
    [2, "#47904a"],
    [4, "#80ff5a"],
    [6, "#ffff55"],
    [10, "#f2c84c"],
    [20, "#ec8a35"],
    [40, "#e5382b"],
    [60, "#9a25d6"],
  ];
  const RADAR_RGB = RADAR_CLASSES.map(([, c]) =>
    [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)),
  );
  /** Radar image -> intensity class of every other pixel (0 = no rain, k = RADAR_CLASSES[k - 1]): about 2 km, under
   *  1 MB per image. Only this stays in memory, not the pixels (13 full images would weigh ~140 MB on the phone). */
  function radarGrid(d, W, H, sw, ne) {
    const w = Math.ceil(W / 2),
      h = Math.ceil(H / 2),
      out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (2 * y * W + 2 * x) * 4;
        if (d[i + 3] < 250) continue;
        let best = 0,
          bestD = 3 * 40 * 40; // our own colours (SLD): anything far from all of them is not rain
        RADAR_RGB.forEach(([r, g, b], k) => {
          const dist = (d[i] - r) ** 2 + (d[i + 1] - g) ** 2 + (d[i + 2] - b) ** 2;
          if (dist < bestD) {
            bestD = dist;
            best = k + 1;
          }
        });
        out[y * w + x] = best;
      }
    return { data: out, w, h, sw, ne };
  }
  /** Class (1…n, 0 = dry, null = outside the image) of a grid at a point. */
  function radarClassAt(grid, lat, lon) {
    if (!grid) return null;
    const p = L.CRS.EPSG3857.project(L.latLng(lat, lon));
    const x = Math.floor(((p.x - grid.sw.x) / (grid.ne.x - grid.sw.x)) * grid.w),
      y = Math.floor(((grid.ne.y - p.y) / (grid.ne.y - grid.sw.y)) * grid.h);
    if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return null;
    return grid.data[y * grid.w + x];
  }
  const fmtMm = (x) => x.toLocaleString("it-IT");
  /** "4–6 mm/h", "> 60 mm/h" for class k (1…n). */
  function radarClassText(k) {
    const [t] = RADAR_CLASSES[k - 1],
      next = RADAR_CLASSES[k]?.[0];
    return next == null ? `> ${fmtMm(t)} mm/h` : `${fmtMm(t)}–${fmtMm(next)} mm/h`;
  }
  const radarSld = (layer) =>
    `<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld"><NamedLayer><Name>${layer}</Name>` +
    `<UserStyle><FeatureTypeStyle><Rule><RasterSymbolizer><ColorMap type="intervals">` +
    // "intervals": each colour applies up to the declared threshold; below the first, transparent
    `<ColorMapEntry color="#000000" quantity="${RADAR_CLASSES[0][0]}" opacity="0"/>` +
    RADAR_CLASSES.map(
      ([, c], i) =>
        `<ColorMapEntry color="${c}" quantity="${RADAR_CLASSES[i + 1]?.[0] ?? 1e6}"/>`,
    ).join("") +
    `</ColorMap></RasterSymbolizer></Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>`;
  // satellite clouds by height (infrared: colder = higher): low dark grey, middle light grey, high white, the coldest
  // tops (thunderstorms) cyan and blue, like the enhanced infrared pictures. [pixel value, colour]; same stops in the
  // legend and in the shared image
  // (most clouds are between 110 and 170: the grey steps are spread over that range)
  const SAT_STOPS = [
    [108, "#5f6770"],
    [138, "#a3aab2"],
    [165, "#ffffff"],
    [182, "#8fe0ff"],
    [205, "#3d7bff"],
  ];
  const SAT_SHADES = SAT_STOPS.map(([, c]) => c);
  const SAT_LUT = (() => {
    const rgb = SAT_STOPS.map(([v, h]) => [
      v,
      [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)),
    ]);
    const lut = [];
    for (let v = 0; v < 256; v++) {
      let k = 0;
      while (k < rgb.length - 2 && v > rgb[k + 1][0]) k++;
      const [va, a] = rgb[k],
        [vb, b] = rgb[k + 1];
      const t = Math.max(0, Math.min(1, (v - va) / (vb - va)));
      lut.push(a.map((x, i) => Math.round(x + (b[i] - x) * t)));
    }
    return lut;
  })();
  const wmsUrl = (base, params) =>
    `${base}?${new URLSearchParams({ service: "WMS", version: "1.3.0", styles: "", ...params })}`;
  const EXTRAS = {
    // national radar mosaic (Protezione Civile) published by ItaliaMeteo on MeteoHub: intensity in mm/h every 5 minutes
    radar: {
      name: "Radar",
      loading: "il radar",
      wms: "https://maps.mistralportal.it/wms",
      layer: "meteohub:radar-sri",
      stepMin: 5,
      frames: 13,
      opacity: 0.9,
      credit: "Radar: Protezione Civile, ItaliaMeteo (MeteoHub)",
      shareTitle: "Radar precipitazioni · Protezione Civile / ItaliaMeteo",
      shareSub: "Intensità (mm/h)",
      // colours from our classes (RADAR_CLASSES), not the service's; values are interpolated (bilinearly) before
      // being coloured: soft outlines instead of the data's 1 km squares
      sld: true,
      clean(d) {
        for (let i = 3; i < d.length; i += 4) if (d[i] < 250) d[i] = 0;
      }, // blurred edges: removed
      grid: radarGrid, // intensity class at the places (renderRadarPoints)
      /** Latest image: tried backwards in 5-minute steps with a 1-pixel image (for a time that does not exist
       *  yet the service answers with an XML error instead of a PNG). */
      async latest() {
        const slot = 5 * 60e3,
          t0 = Math.floor(Date.now() / slot) * slot;
        for (let k = 0; k < 12; k++) {
          const t = new Date(t0 - k * slot).toISOString();
          const r = await fetch(
            wmsUrl(this.wms, {
              request: "GetMap",
              layers: this.layer,
              crs: "EPSG:4326",
              bbox: "45,9,45.01,9.01",
              width: 1,
              height: 1,
              format: "image/png",
              time: t,
            }),
          );
          if (
            r.ok &&
            (r.headers.get("content-type") || "").startsWith("image/")
          )
            return t;
        }
        return null;
      },
    },
    // third-generation Meteosat (EUMETSAT): 10.5 µm infrared every 10 minutes, day and night. The lighter, the colder
    // the cloud (high or thick): brightness becomes transparency, white clouds and clear ground invisible
    sat: {
      name: "Infrarosso",
      loading: "il satellite",
      wms: "https://view.eumetsat.int/geoserver/wms",
      layer: "mtg_fd:ir105_hrfi",
      stepMin: 10,
      frames: 13,
      opacity: 0.95,
      credit: "Satellite: EUMETSAT (Meteosat)",
      shareTitle: "Nubi da satellite · EUMETSAT Meteosat",
      shareSub: "Infrarosso 10,5 µm",
      clean(d) {
        // infrared grey: clear land and sea ~50-100, clouds ~110-200 (lighter = colder = higher). Below
        // 100 transparent; above, increasingly opaque and white cloud (low ones grey, high ones white: readable even
        // on the light map)
        for (let i = 0; i < d.length; i += 4) {
          const v = d[i],
            a = Math.max(0, Math.min(1, (v - 100) / 30)), // opaque soon: the colour says the height
            c = SAT_LUT[v];
          d[i] = c[0];
          d[i + 1] = c[1];
          d[i + 2] = c[2];
          d[i + 3] = Math.round(255 * a);
        }
      },
      /** Latest image: from the capabilities of the single layer (8 kB), default attribute of the time dimension. */
      async latest() {
        const r = await fetch(
          `https://view.eumetsat.int/geoserver/${this.layer.replace(":", "/")}/ows?service=WMS&request=GetCapabilities&version=1.3.0`,
        );
        const m = r.ok
          ? (await r.text()).match(
              /<Dimension name="time"[^>]*default="([^"]+)"/,
            )
          : null;
        return m ? new Date(m[1]).toISOString() : null;
      },
    },
  };
  // the same Meteosat in natural colours (only where the Sun lights the ground): its own tile, no legend
  EXTRAS.vis = {
    ...EXTRAS.sat,
    name: "Visibile",
    layer: "mtg_fd:rgb_truecolour",
    shareTitle: "Satellite visibile · EUMETSAT Meteosat",
    shareSub: "Colori naturali",
    clean: null,
    // opaque colours (the area is inside the Earth's disc): JPEG, ~250 kB per image instead of ~4 MB as PNG
    format: "image/jpeg",
  };
  map.createPane("radar");
  map.getPane("radar").style.zIndex = 405; // above the model colours, below borders, arrows and contours
  map.getPane("radar").style.pointerEvents = "none";
  /** One image per time over the whole data area (13 requests instead of hundreds of tiles: the satellite
   *  server answers in ~2 s per request), cleaned up in a canvas and shown as an image above the map: moving
   *  or zooming the map reloads nothing. 1800 px over the area ≈ 1 km per pixel, finer than the data. */
  const EXTRA_W = 1800;
  function extraImage(cfg, time) {
    const b = meta.bbox,
      W = cfg.width || EXTRA_W;
    const sw = L.CRS.EPSG3857.project(L.latLng(b.lat_min, b.lon_min)),
      ne = L.CRS.EPSG3857.project(L.latLng(b.lat_max, b.lon_max));
    const h = Math.round((W * (ne.y - sw.y)) / (ne.x - sw.x));
    const url = wmsUrl(cfg.wms, {
      request: "GetMap",
      layers: cfg.layer,
      crs: "EPSG:3857",
      bbox: [sw.x, sw.y, ne.x, ne.y].join(","),
      width: W,
      height: h,
      format: cfg.format || "image/png",
      transparent: "true",
      time,
      ...(cfg.sld
        ? { sld_body: radarSld(cfg.layer), interpolations: "bilinear" }
        : {}),
    });
    // nothing to clean or read (visible satellite): the downloaded file as it is, without decoding it and encoding
    // it again as PNG on the page (seconds of main thread for 13 large images on phones)
    if (!cfg.clean && !cfg.grid)
      return fetch(url)
        .then((r) =>
          r.ok && (r.headers.get("content-type") || "").startsWith("image/")
            ? r.blob()
            : null,
        )
        .then((blob) => (blob ? { url: URL.createObjectURL(blob), grid: null } : null))
        .catch(() => null);
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous"; // to clean up the pixels and for the shared image
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = W;
        c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: true }); // pixels read back: canvas kept in memory, not on the GPU
        ctx.drawImage(img, 0, 0);
        const px = ctx.getImageData(0, 0, c.width, c.height);
        cfg.clean?.(px.data);
        ctx.putImageData(px, 0, 0);
        const grid = cfg.grid?.(px.data, W, h, sw, ne) || null;
        c.toBlob(
          (blob) =>
            resolve(blob ? { url: URL.createObjectURL(blob), grid } : null),
          "image/png",
        );
      };
      img.onerror = () => resolve(null); // missing image: that time stays empty
      img.src = url;
    });
  }
  // animation: the last `frames` images, one layer per image loaded right away; switching from one to the next changes
  // only the opacity, so the animation does not flicker while the tiles arrive
  const extraCfg = () => EXTRAS[state.extra];
  const fmtRadarTime = (t) =>
    new Date(t).toLocaleTimeString("it-IT", {
      timeZone: "Europe/Rome",
      hour: "2-digit",
      minute: "2-digit",
    });
  let radarFrames = []; // [{ time, layer, ready }] from the oldest to the most recent
  let radarIdx = -1,
    radarTimer = null,
    radarPlay = null;
  let radarAutoplay = false; // turned on with the layer: the animation starts by itself as soon as all images are loaded
  /** Loading state: while some image is missing, a box in the centre of the page ("Carico il radar 5 di 13 immagini") and
   *  hidden controls; when all are ready it goes away and, the first time, the animation starts right away. After
   *  a map move the new tiles arrive while the animation continues: no box. */
  let radarReadyOnce = false;
  function updateRadarLoading() {
    const ready = radarFrames.filter((f) => f.ready).length,
      all = !!radarFrames.length && ready === radarFrames.length;
    if (all) radarReadyOnce = true;
    const loading = !!extraCfg() && !radarReadyOnce;
    $("radar-loader").hidden = !loading;
    $("radar-slider").disabled = loading;
    $("radar-play").disabled = loading;
    const was = document.body.classList.contains("radar-loading");
    document.body.classList.toggle("radar-loading", loading);
    if (was && !loading) {
      // images ready: bar and legend enter with the animation (see .badge-enter in style.css)
      const enter = (el, cls) => {
        el.classList.remove(cls);
        void el.offsetWidth; // restarts even if it was just used
        el.classList.add(cls);
        const end = (e) => {
          if (e.target !== el) return;
          el.classList.remove(cls);
          el.removeEventListener("animationend", end);
        };
        el.addEventListener("animationend", end);
      };
      enter(ui.badge, "badge-enter");
      if (!ui.badge.contains(ui.legend)) enter(ui.legend, "legend-enter"); // on mobile the legend is inside the bar
    }
    $("radar-loader-name").textContent = extraCfg()?.loading || ""; // "Carico il radar"
    $("radar-loader-count").textContent = radarFrames.length
      ? `${ready} di ${radarFrames.length} immagini`
      : "in attesa…";
    if (!all) return;
    showRadarFrame(radarIdx); // image time instead of the count
    if (radarAutoplay) {
      radarAutoplay = false;
      startRadarPlay();
    }
  }
  /** Cross-fade between image `i` and the next (`t` from 0 to 1, cyclic): the next appears on top in the first half
   *  while the other stays full, then the other fades. So in the shared areas the rain does not dim halfway. */
  function paintRadar(i, t) {
    // until all images have arrived none is shown (no pieces while loading)
    const n = radarFrames.length,
      op = radarReadyOnce ? (extraCfg()?.opacity ?? 0) : 0,
      j = (i + 1) % n;
    radarFrames.forEach((f, k) => {
      const o =
        k === i
          ? op * Math.min(1, 2 * (1 - t))
          : k === j && t > 0
            ? op * Math.min(1, 2 * t)
            : 0;
      if (f.op === o) return;
      f.op = o;
      f.layer.setOpacity?.(o);
      f.layer.setZIndex?.(k === j ? 2 : 1);
    });
  }
  function showRadarFrame(i) {
    radarIdx = Math.max(0, Math.min(i, radarFrames.length - 1));
    paintRadar(radarIdx, 0);
    const f = radarFrames[radarIdx];
    $("radar-slider").value = radarIdx;
    $("radar-slider").style.setProperty(
      "--pct",
      `${(100 * radarIdx) / (+$("radar-slider").max || 1)}%`,
    );
    $("radar-badge-time").textContent = f ? fmtRadarTime(f.time) : "—";
    renderRadarPoints();
    if (document.body.classList.contains("landscape-view")) renderLandscapeNav();
  }
  function stopRadarPlay() {
    cancelAnimationFrame(radarPlay);
    radarPlay = null;
    if (radarFrames.length) showRadarFrame(radarIdx); // no cross-fade left halfway
    $("radar-play").innerHTML = M_PLAY;
    $("radar-play").setAttribute("aria-label", "Anima");
  }
  const RADAR_HOLD = 150,
    RADAR_HOLD_LAST = 1500,
    RADAR_FADE = 350; // ms: each image stays still then fades into the next
  function startRadarPlay() {
    if (radarFrames.length < 2) return;
    $("radar-play").innerHTML = M_PAUSE;
    $("radar-play").setAttribute("aria-label", "Ferma l'animazione");
    if (radarIdx >= radarFrames.length - 1) showRadarFrame(0); // from the last one, start again from the first
    let t0 = performance.now();
    const step = (now) => {
      const n = radarFrames.length,
        last = radarIdx >= n - 1;
      const hold = last ? RADAR_HOLD_LAST : RADAR_HOLD,
        el = now - t0; // longer pause on the last image
      if (el >= hold + RADAR_FADE) {
        showRadarFrame(last ? 0 : radarIdx + 1);
        t0 = now;
      } else if (el > hold) paintRadar(radarIdx, (el - hold) / RADAR_FADE);
      radarPlay = requestAnimationFrame(step);
    };
    radarPlay = requestAnimationFrame(step);
  }
  /** Aligns the layers to the latest available image: keeps those already loaded, adds the new ones, removes the old. */
  async function refreshRadar() {
    const cfg = extraCfg();
    if (!cfg) return;
    let latest = null;
    try {
      latest = await cfg.latest();
    } catch {
      /* no network: retried at the next round */
    }
    if (extraCfg() !== cfg) return; // the layer changed in the meantime
    if (!latest) {
      if (!radarFrames.length)
        $("radar-loader-count").textContent =
          "non disponibile, riprovo tra poco";
      return;
    }
    if (radarFrames.at(-1)?.time === latest) return;
    const times = Array.from({ length: cfg.frames }, (_, k) =>
      new Date(
        Date.parse(latest) - (cfg.frames - 1 - k) * cfg.stepMin * 60e3,
      ).toISOString(),
    );
    const keep = new Map(radarFrames.map((f) => [f.time, f]));
    for (const f of radarFrames)
      if (!times.includes(f.time)) {
        f.layer.remove();
        if (f.url) URL.revokeObjectURL(f.url);
      }
    const wasLast = radarIdx === -1 || radarIdx >= radarFrames.length - 1;
    const bounds = L.latLngBounds(
      [meta.bbox.lat_min, meta.bbox.lon_min],
      [meta.bbox.lat_max, meta.bbox.lon_max],
    );
    radarFrames = times.map(
      (time) => keep.get(time) || { time, ready: false, layer: L.layerGroup() },
    ); // placeholder
    // requests from the most recent (the most useful, and the animation stops there): the server handles few at a time
    for (const f of [...radarFrames].reverse()) {
      if (keep.has(f.time)) continue;
      extraImage(cfg, f.time).then((image) => {
        const url = image?.url || null;
        if (!radarFrames.includes(f)) {
          if (url) URL.revokeObjectURL(url);
          return;
        } // layer already changed
        f.url = url;
        f.grid = image?.grid || null;
        if (url && glBase)
          f.layer = glFrameLayer(`wm-x-${f.time}`, url, bounds); // inside Mapbox, below borders and names
        else if (url)
          f.layer = L.imageOverlay(url, bounds, {
            pane: "radar",
            opacity: 0,
            interactive: false,
          }).addTo(map);
        f.op = 0;
        f.ready = true;
        if (f === radarFrames[radarIdx]) renderRadarPoints();
        updateRadarLoading();
      });
    }
    $("radar-slider").max = radarFrames.length - 1;
    if (wasLast && !radarPlay) showRadarFrame(radarFrames.length - 1); // without animation stay on the latest image
    updateRadarLoading();
  }
  /** Radar/satellite image as a Mapbox layer, with the same methods used by the animation. */
  function glFrameLayer(id, url, bounds) {
    glPut(id, { url, bounds, opacity: 0 });
    return {
      setOpacity: (o) => glPut(id, { opacity: o }),
      setZIndex() {},
      remove: () => glRemove(id),
      getElement: () => null,
    };
  }
  const EXTRA_NAMES = {
    none: "Nessuno",
    radar: "Radar",
    sat: "Infrarosso",
    vis: "Visibile",
    snd: "Radiosondaggi",
    ens: "Ensemble",
  };
  const hasEnsemble = () => !!meta && meta.models.some((m) => meta.ensemble?.[m.id]);
  /** Name of the extra layer on screen for the pill at the top (null: the model's map) */
  const extraHeadName = () =>
    state.extra === "none"
      ? null
      : { sat: "Satellite infrarosso", vis: "Satellite visibile" }[state.extra] || EXTRA_NAMES[state.extra];
  /** Ensemble mode: the chosen model's spaghetti if it has one, otherwise the first model with an ensemble. */
  const ensembleModel = () =>
    meta.ensemble?.[state.model]
      ? state.model
      : meta.models.find((m) => meta.ensemble?.[m.id])?.id;
  function openEnsemble(p) {
    const model = ensembleModel();
    if (model) openChart(p, { ensemble: true, model });
  }
  function setExtra(name, save = true) {
    const previous = state.extra;
    clearInterval(radarTimer);
    stopRadarPlay();
    for (const f of radarFrames) {
      f.layer.remove();
      if (f.url) URL.revokeObjectURL(f.url);
    }
    radarFrames = [];
    radarIdx = -1;
    // radar, satellite, soundings and ensemble only on the normal map
    state.extra =
      (EXTRAS[name] || name === "snd" || (name === "ens" && hasEnsemble())) &&
      !synoptic()
        ? name
        : "none";
    if ((previous === "none") !== (state.extra === "none")) {
      glBase?.stop();
      map.stop();
      map.setZoom(map.getMinZoom(), { animate: false });
    }
    const cfg = extraCfg();
    // soundings: the model colours go away as with the radar, map and stations remain (see renderSoundings)
    const snd = state.extra === "snd";
    document.body.classList.toggle("snd-mode", snd);
    // ensemble: as with the soundings the model colours go away; places and any point of the map open the spaghetti
    const ens = state.extra === "ens";
    document.body.classList.toggle("ens-mode", ens);
    // without places the notice in the middle of the map says it already (see updateEnsEmpty)
    if (ens && previous !== "ens" && save && places.length)
      toast("Tocca una località o un punto della mappa per vedere l'ensemble");
    updateEnsEmpty();
    renderSoundings();
    glSatBase(); // satellite: green and blue map under the clouds
    // and in Settings only the note: basemap, borders and model colours are not the chosen ones here
    document.body.classList.toggle("sat-mode", satOn());
    // with an extra layer: the model's colours, contours and arrows disappear (it would be unreadable), legend and top
    // bar switch to the layer; the model stays selected and comes back when it is removed
    document.body.classList.toggle("radar-mode", !!cfg);
    // any extra layer (radar, satellite, soundings, ensemble): on mobile no model next to the name (style.css)
    document.body.classList.toggle("extra-mode", state.extra !== "none");
    // the pill at the top names the layer instead of the model (the model's text comes back with the next drawing)
    if (extraHeadName()) $("head-model").textContent = extraHeadName();
    else if (state.run) $("head-model").textContent = `${shortLabel(state.model)} ${cycle(state.run)}`;
    applyNoData(); // the model's "not available" (grey map, notice) only without an extra layer
    if (glImgs.has("wm-model")) glPut("wm-model", { visible: !cfg && !snd && !ens }); // the model colours disappear in Mapbox too
    $("extra-name").textContent = cfg?.name || "";
    if (cfg) togglePlay(false);
    if (meta && state.var) {
      renderLegend();
      renderPoints();
    } // at startup setupVars and setupPoints draw them
    ui.probe.hidden = true;
    radarAutoplay = !!cfg;
    radarReadyOnce = false;
    updateRadarLoading();
    if (cfg) {
      refreshRadar();
      radarTimer = setInterval(refreshRadar, cfg.stepMin * 60e3); // new image every 5 (radar) or 10 minutes (satellite)
    }
    // tiles with a small picture of the layer (static/icons/extra) and its name
    $("extra-seg").replaceChildren(
      ...Object.entries(EXTRA_NAMES)
        .filter(([k]) => k !== "ens" || hasEnsemble())
        .map(([k, text]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "extra-tile";
        const img = document.createElement("img");
        img.src = `icons/extra/${k}.jpg`;
        img.alt = "";
        img.width = 160;
        img.height = 120;
        img.loading = "lazy";
        const name = document.createElement("span");
        name.textContent = text;
        // on phones three tiles per row: a shorter name where the full one does not fit
        if (k === "snd") name.dataset.short = "Sondaggi";
        b.append(img, name);
        b.setAttribute("aria-pressed", String(k === state.extra));
        b.addEventListener("click", () => {
          // from the 500 hPa chart: radar, satellite and soundings are local, so back to the local map first
          if (k !== "none" && synoptic()) leaveSynoptic();
          setExtra(k);
          // on mobile the panel covers the map: turning on radar or satellite closes it, so the loading is visible
          if (
            k !== "none" &&
            mobileMq.matches &&
            !panelCollapsed()
          )
            ui.collapse.click();
        });
        return b;
      }),
    );
    if (save) saveSettings();
  }
  $("extra-close").addEventListener("click", () => setExtra("none"));
  $("radar-play").addEventListener("click", () =>
    radarPlay ? stopRadarPlay() : startRadarPlay(),
  );
  $("radar-slider").addEventListener("input", (e) => {
    const index = +e.target.value;
    stopRadarPlay();
    showRadarFrame(index);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshRadar();
  }); // when coming back to the page

  map.createPane("arrows");
  map.getPane("arrows").style.zIndex = 425;
  map.getPane("arrows").style.pointerEvents = "none";
  const arrowsRenderer = L.canvas({ pane: "arrows", padding: 0.1 });
  const arrowsLayer = L.layerGroup().addTo(map);
  const ARROW_STEP = 46; // px between arrows
  /** Direction arrows (where the wind goes) on a regular pixel grid, recomputed at every move:
   *  always the same density at every zoom. Length grows with speed. */
  function drawArrows() {
    arrowsLayer.clearLayers();
    const f = current?.u ? current : currentArrows; // "Vento" entry or combined with arrows
    if (!f?.u) return;
    const top = variable()?.arrow_max || 80; // km/h of the longest arrow (500 hPa: the jet, up to 200)
    const su = sampler({ grid: f.grid, values: f.u }, false),
      sv = sampler({ grid: f.grid, values: f.v }, false);
    const size = map.getSize();
    const segs = [];
    const toLL = (x, y) => map.containerPointToLatLng([x, y]);
    for (let y = ARROW_STEP / 2; y < size.y; y += ARROW_STEP) {
      for (let x = ARROW_STEP / 2; x < size.x; x += ARROW_STEP) {
        const ll = toLL(x, y);
        const u = su(ll.lat, ll.lng),
          v = sv(ll.lat, ll.lng);
        if (u == null || v == null) continue;
        const sp = Math.hypot(u, v);
        if (sp < 2) continue; // calm: no arrow
        const len = 9 + (Math.min(sp, top) / top) * 13; // 9–22 px
        const dx = u / sp,
          dy = -v / sp; // screen: y pointing down
        const x0 = x - (dx * len) / 2,
          y0 = y - (dy * len) / 2,
          x1 = x + (dx * len) / 2,
          y1 = y + (dy * len) / 2;
        const h = 5,
          wx = -dy,
          wy = dx; // tip: two strokes at about 30°
        segs.push([toLL(x0, y0), toLL(x1, y1)]);
        segs.push([
          toLL(x1 - dx * h + wx * h * 0.6, y1 - dy * h + wy * h * 0.6),
          toLL(x1, y1),
          toLL(x1 - dx * h - wx * h * 0.6, y1 - dy * h - wy * h * 0.6),
        ]);
      }
    }
    if (segs.length) {
      L.polyline(segs, {
        renderer: arrowsRenderer,
        interactive: false,
        color: "#1f2328",
        weight: 1.3,
        opacity: 0.8,
        lineCap: "round",
        lineJoin: "round",
        smoothFactor: 0,
      }).addTo(arrowsLayer);
    }
  }
  map.on("moveend", () => {
    if (current?.u || currentArrows) drawArrows();
  });

  // ---------- snow hatching: on the precipitation maps, white diagonal stripes where most of the precipitation of the
  // period falls as snow (snow water equivalent at least half of the total), like the hatching of many LAM charts.
  // Drawn in screen pixels at every move, like the arrows: the stripes keep the same spacing at every zoom.
  const SNOW_SHARE = 0.5; // snow (cm = mm of water at 10:1) / precipitation (mm)
  /** The entry shown can have the hatching: precipitation (also combined) of a model that has the snow. */
  function snowPossible() {
    const sf = meta?.variables.find((x) => x.id === "sf");
    return !!sf && dataVar() === "tp" && sf.models.includes(state.model);
  }
  /** ...and it is switched on in Impostazioni. */
  function snowHatchOn() {
    return state.snow && snowPossible();
  }
  /** Snow over the same period as the precipitation shown. */
  function snowFieldAt(step) {
    if (!snowHatchOn()) return Promise.resolve(null);
    return getField(step, state.mode, { ...ctxNow(), var: "sf" });
  }
  map.createPane("hatch");
  map.getPane("hatch").style.zIndex = 415; // above the colours, below contours and arrows
  map.getPane("hatch").style.pointerEvents = "none";
  const hatchCanvas = L.DomUtil.create("canvas", "wm-hatch", map.getPane("hatch"));
  let hatchShown = false;
  function clearHatch() {
    if (!hatchShown) return;
    hatchShown = false;
    hatchCanvas.width = hatchCanvas.height = 0;
  }
  function drawHatch() {
    ui.snowRow.hidden = !snowPossible(); // the switch only where there is something to switch
    hatchCanvas.style.visibility = "";
    const f = current,
      sf = currentSnow;
    if (!f || !sf || !snowHatchOn() || state.extra !== "none" || f.u)
      return clearHatch();
    const size = map.getSize();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(size.x * dpr),
      H = Math.round(size.y * dpr);
    if (!W || !H) return clearHatch();
    // where it snows: on blocks of B screen pixels (Mercator: latitude depends only on y, longitude only on x)
    const B = 2,
      cols = Math.ceil(size.x / B),
      rows = Math.ceil(size.y / B);
    const lngs = new Float64Array(cols),
      lats = new Float64Array(rows);
    for (let c = 0; c < cols; c++)
      lngs[c] = map.containerPointToLatLng([c * B + B / 2, 0]).lng;
    for (let r = 0; r < rows; r++)
      lats[r] = map.containerPointToLatLng([0, r * B + B / 2]).lat;
    const sp = sampler(f, false),
      ss = sampler(sf, false);
    const below = variable().scale.transparent_below ?? 0.1;
    const mask = new Uint8Array(cols * rows);
    let any = false;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const p = sp(lats[r], lngs[c]);
        if (p == null || p < below) continue; // no colour, no stripes
        const s = ss(lats[r], lngs[c]);
        if (s != null && s >= SNOW_SHARE * p) {
          mask[r * cols + c] = 1;
          any = true;
        }
      }
    if (!any) return clearHatch();
    hatchCanvas.width = W;
    hatchCanvas.height = H;
    hatchCanvas.style.width = `${size.x}px`;
    hatchCanvas.style.height = `${size.y}px`;
    L.DomUtil.setPosition(hatchCanvas, map.containerPointToLayerPoint([0, 0]));
    // stripes at 45° every 7 px, white 1.5 px with a faint dark edge (readable on the pale blues too)
    const period = Math.max(4, Math.round(7 * dpr)),
      white = Math.max(1, Math.round(1.5 * dpr)),
      edge = white + Math.max(1, Math.round(0.8 * dpr));
    const little = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
    const pack = (r, g, b, a) =>
      little
        ? ((a << 24) | (b << 16) | (g << 8) | r) >>> 0
        : ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    const WHITE = pack(255, 255, 255, 235),
      DARK = pack(20, 30, 50, 70);
    const img = new ImageData(W, H);
    const px = new Uint32Array(img.data.buffer);
    const bx = new Int32Array(W);
    for (let x = 0; x < W; x++) bx[x] = Math.min(cols - 1, ((x / dpr) / B) | 0);
    for (let y = 0; y < H; y++) {
      const row = Math.min(rows - 1, ((y / dpr) / B) | 0) * cols,
        o = y * W;
      for (let x = 0; x < W; x++) {
        if (!mask[row + bx[x]]) continue;
        const d = (x + H - y) % period; // lines from bottom-left to top-right
        if (d < white) px[o + x] = WHITE;
        else if (d < edge) px[o + x] = DARK;
      }
    }
    hatchCanvas.getContext("2d").putImageData(img, 0, 0);
    hatchCanvas.style.opacity = Math.max(0.35, colorsOpacity());
    hatchShown = true;
  }
  map.on("moveend", () => {
    if (hatchShown || currentSnow) drawHatch();
  });
  /** Snow at the point for tooltip and copied values ("3.5"), only on the precipitation maps and where it snows. */
  function snowText(ll) {
    if (!currentSnow || !snowHatchOn()) return "";
    const s = valueAt(currentSnow, ll.lat, ll.lng);
    return s != null && s >= 0.1 ? s.toFixed(1) : "";
  }
  map.on("zoomstart", () => {
    hatchCanvas.style.visibility = "hidden"; // stripes are redrawn at the new zoom
  });

  /** Field of the lines in combined entries at step `step`. With accumulations (e.g. precipitation in 24h) it is the
   *  period's mean freezing level weighted by precipitation: for each point, each sub-interval between two steps counts as
   *  much as the precipitation that fell in it, with the mean freezing level between its two ends. Where no rain falls in
   *  the period (less than 0.1 mm) the plain mean is used. With Total it is the value at the time shown. */
  function contourFieldAt(step) {
    const ctx = ctxNow();
    const cv = variable().contour_field;
    const lines = (x) => getField(x, "value", { ...ctx, var: cv });
    if (!weightedContour()) return lines(step);
    const prev = intervalPrev(step);
    const key = `weighted|${ctx.model}|${ctx.var}|${cv}|${ctx.run}|${prev}|${step}`;
    if (!cache.has(key)) {
      const pr = (async () => {
        const avail = availableSteps();
        const chain = [
          prev,
          ...meta.steps.filter((x) => x > prev && x <= step && avail.has(x)),
        ];
        if (chain.length < 2) return lines(step);
        const [tot, hz] = await Promise.all([
          Promise.all(
            chain.map((x) => (x === 0 ? null : getField(x, "total", ctx))),
          ),
          Promise.all(
            chain.map((x) => (x === 0 ? null : lines(x).catch(() => null))),
          ),
        ]);
        const end = hz[hz.length - 1];
        const n = end?.values.length;
        // different grids between precipitation and lines (should not happen): only the final time
        if (
          !end ||
          tot.some((t) => t && t.values.length !== n) ||
          hz.some((h) => h && h.values.length !== n)
        )
          return end;
        const values = new Array(n);
        for (let k = 0; k < n; k++) {
          let num = 0,
            den = 0,
            sum = 0,
            cnt = 0;
          for (let i = 1; i < chain.length; i++) {
            const a = hz[i - 1]?.values[k],
              b = hz[i]?.values[k];
            const z = a != null && b != null ? (a + b) / 2 : (b ?? a); // at step 0 there is no freezing level
            if (z == null) continue;
            const t1 = tot[i].values[k],
              t0 = tot[i - 1] ? tot[i - 1].values[k] : 0;
            const p = t1 != null && t0 != null ? Math.max(0, t1 - t0) : 0;
            num += z * p;
            den += p;
            sum += z;
            cnt++;
          }
          values[k] = cnt === 0 ? null : den >= 0.1 ? num / den : sum / cnt;
        }
        return { ...end, values, prev_step: prev, weighted: true };
      })();
      cache.set(key, pr);
      pr.catch(() => cache.delete(key));
    }
    return cache.get(key);
  }

  // ---------- rendering
  function mercY(lat) {
    const r = (lat * Math.PI) / 180;
    return Math.log(Math.tan(Math.PI / 4 + r / 2));
  }
  function invMercY(y) {
    return ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
  }

  function colorizer(scale) {
    const rgb = scale.colors.map(hexToRgb);
    const th = scale.thresholds;
    const below = scale.transparent_below;
    if (scale.continuous) {
      // smooth: linear interpolation between the two nearby colour stops, constant beyond the ends
      const n = th.length - 1;
      return (v) => {
        if (v == null || Number.isNaN(v)) return null;
        if (v <= th[0]) return rgb[0];
        if (v >= th[n]) return rgb[n];
        let k = 0;
        while (k + 1 < n && v >= th[k + 1]) k++;
        const t = (v - th[k]) / (th[k + 1] - th[k]);
        const a = rgb[k],
          b = rgb[k + 1];
        return [
          a[0] + (b[0] - a[0]) * t,
          a[1] + (b[1] - a[1]) * t,
          a[2] + (b[2] - a[2]) * t,
        ];
      };
    }
    return (v) => {
      if (v == null || Number.isNaN(v)) return null;
      if (below != null && v < below) return null;
      let k = 0;
      while (k + 1 < th.length && v >= th[k + 1]) k++;
      if (v < th[0]) k = 0;
      return rgb[k];
    };
  }

  function sampler(f, crisp) {
    const { lat0, lon0, dlat, dlon, nx, ny } = f.grid;
    const vals = f.values;
    const at = (iy, ix) => vals[iy * nx + ix];
    if (crisp) {
      return (lat, lon) => {
        const ix = Math.round((lon - lon0) / dlon);
        const iy = Math.round((lat - lat0) / dlat);
        if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) return null;
        return at(iy, ix);
      };
    }
    return (lat, lon) => {
      let fx = (lon - lon0) / dlon;
      let fy = (lat - lat0) / dlat;
      if (fx < -0.5 || fy < -0.5 || fx > nx - 0.5 || fy > ny - 0.5) return null;
      fx = Math.min(Math.max(fx, 0), nx - 1);
      fy = Math.min(Math.max(fy, 0), ny - 1);
      const x0 = Math.floor(fx),
        y0 = Math.floor(fy);
      const x1 = Math.min(x0 + 1, nx - 1),
        y1 = Math.min(y0 + 1, ny - 1);
      const tx = fx - x0,
        ty = fy - y0;
      const a = at(y0, x0),
        b = at(y0, x1),
        c = at(y1, x0),
        d = at(y1, x1);
      if (a == null || b == null || c == null || d == null)
        return at(Math.round(fy), Math.round(fx));
      return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    };
  }

  // ---------- colour image: computed in a worker (static/render.js), so the millions of pixels of the 1-2 km
  // models do not block slider, pinch and animations; the images of steps already seen (and of nearby ones, prepared
  // in advance) stay in memory, so going back to a step or animating recomputes nothing.
  const F32 = new WeakMap(); // list of values (with null) -> Float32Array (NaN = missing), for the worker
  function f32Of(values) {
    let a = F32.get(values);
    if (!a) {
      a = new Float32Array(values.length);
      for (let i = 0; i < a.length; i++) {
        const v = values[i];
        a[i] = v == null ? NaN : v;
      }
      F32.set(values, a);
    }
    return a;
  }
  const renderSrc = document.querySelector('script[src^="render.js"]')?.src;
  let renderWorker = null;
  try {
    if (renderSrc && window.Worker && window.OffscreenCanvas)
      renderWorker = new Worker(renderSrc);
  } catch {
    /* no worker: computed in the page */
  }
  const renderJobs = new Map(); // id -> { job, resolve, low }
  let renderBusy = null,
    renderSeq = 0;
  function pumpRender() {
    if (renderBusy != null || !renderJobs.size) return;
    // first the image to show (the last requested), then those prepared in advance
    let pick = null,
      pickLow = true;
    for (const [id, j] of renderJobs) {
      if (
        pick == null ||
        (pickLow && !j.low) ||
        (j.low === pickLow && id > pick)
      ) {
        pick = id;
        pickLow = j.low;
      }
    }
    renderBusy = pick;
    renderWorker.postMessage(renderJobs.get(pick).job);
  }
  if (renderWorker) {
    renderWorker.onmessage = (e) => {
      const j = renderJobs.get(e.data.id);
      renderJobs.delete(e.data.id);
      renderBusy = null;
      j?.resolve(e.data.blob ? URL.createObjectURL(e.data.blob) : null);
      pumpRender();
    };
    renderWorker.onerror = () => {
      // worker unusable: the queued jobs move to the page
      const jobs = [...renderJobs.values()];
      renderJobs.clear();
      renderBusy = null;
      renderWorker = null;
      for (const j of jobs) renderInPage(j.job).then(j.resolve);
    };
  }
  function renderInPage(job) {
    const { W, H, pixels } = wmRenderPixels(job);
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    canvas
      .getContext("2d")
      .putImageData(
        new ImageData(new Uint8ClampedArray(pixels.buffer), W, H),
        0,
        0,
      );
    return new Promise((resolve) =>
      canvas.toBlob(
        (blob) => resolve(blob ? URL.createObjectURL(blob) : null),
        "image/png",
      ),
    );
  }
  const IMG_KEEP = 40; // images kept (the most recent): ~10 MB at most with the finest models
  const imgCache = new Map(); // key -> Promise<url>
  const fieldImageIds = new WeakMap();
  let fieldIds = 0;
  /** Colour image of a field for the current field and settings; `low` = prepared in advance. */
  function fieldImage(f, low = false) {
    const v = variable(),
      { nx, ny, lat0, lon0, dlat, dlon } = f.grid;
    // same field downloaded again after leaving the cache (FieldCache): same key, the image is not recomputed
    if (!fieldImageIds.has(f))
      fieldImageIds.set(f, cacheKeys.get(f) ?? `#${++fieldIds}`);
    const key = `${fieldImageIds.get(f)}|${state.var}|${crispNow() ? 1 : 0}`;
    const hit = imgCache.get(key);
    if (hit) {
      imgCache.delete(key);
      imgCache.set(key, hit); // recently used: to the end
      if (!low && hit.id != null && renderJobs.has(hit.id)) {
        // needed right now
        for (const j of renderJobs.values()) j.low = true;
        renderJobs.get(hit.id).low = false;
        pumpRender();
      }
      return hit;
    }
    // fields with their lines (T850, freezing level): colours from the same smoothed field as the lines, so each
    // line falls exactly on a colour change; "sharp cells" shows the raw data instead
    const own = v.contours && !v.contour_field && !crispNow();
    const job = {
      id: ++renderSeq,
      values: f32Of(f.values),
      nx,
      ny,
      lat0,
      lon0,
      dlat,
      dlon,
      scale: v.scale,
      crisp: crispNow(),
      // 2 pixels per cell (at least 1100 wide); the finest grids (ICON-CH1, 1 km) already have enough.
      // Synoptic chart: the 0.25° cells are large on screen, with the narrow 4 dam bands more pixels are needed
      // (otherwise the band edges come out stepped); 7 keeps the width below the 4096-pixel texture limit
      // of phones
      upscale: synoptic()
        ? Math.max(2, Math.min(7, Math.floor(4096 / nx)))
        : Math.max(nx >= 800 && !crispNow() ? 1 : 2, Math.ceil(1100 / nx)),
      // synoptic chart: GFS at 0.25° has small irregularities between neighbouring cells that, with 4 dam bands, make
      // chequered edges; two averaging passes give the soft bands of the classic charts (the tooltip stays raw)
      smooth: synoptic() ? 2 : own ? Math.min(4, Math.round(0.1 / dlon)) : 0,
    };
    const pr = renderWorker
      ? new Promise((resolve) => {
          if (!low) for (const j of renderJobs.values()) j.low = true; // steps already passed no longer have priority
          renderJobs.set(job.id, { job, resolve, low });
          pumpRender();
        })
      : renderInPage(job);
    pr.id = job.id;
    imgCache.set(key, pr);
    pr.then((url) => {
      if (!url && imgCache.get(key) === pr) imgCache.delete(key);
    });
    while (imgCache.size > IMG_KEEP) {
      // drop the oldest (never the one shown: it has just been used)
      const [k, old] = imgCache.entries().next().value;
      imgCache.delete(k);
      if (renderJobs.has(old.id) && renderBusy !== old.id) {
        renderJobs.get(old.id).resolve(null);
        renderJobs.delete(old.id);
      }
      old.then((url) => {
        if (url) setTimeout(() => URL.revokeObjectURL(url), 5000);
      });
    }
    return pr;
  }

  let drawSeq = 0;
  let linesDrawn = Promise.resolve(); // lines of the field shown, computed in the worker: the shared image waits for them
  function draw(f) {
    const { lat0, lon0, dlat, dlon, nx, ny } = f.grid;
    // cell edges
    const south = lat0 - dlat / 2,
      north = lat0 + (ny - 1) * dlat + dlat / 2;
    const west = lon0 - dlon / 2,
      east = lon0 + (nx - 1) * dlon + dlon / 2;
    const bounds = L.latLngBounds([south, west], [north, east]);
    const my = ++drawSeq,
      crisp = crispNow();
    const painted = fieldImage(f).then((url) => {
      if (my !== drawSeq || !url) return; // meanwhile we moved to another field
      if (glBase) {
        glPut("wm-model", {
          url,
          bounds,
          opacity: colorsOpacity(),
          crisp,
          visible: state.extra === "none",
        });
      } else if (!overlay) {
        overlay = L.imageOverlay(url, bounds, {
          opacity: colorsOpacity(),
          className: "wm-overlay",
          interactive: false,
        }).addTo(map);
      } else {
        overlay.setUrl(url);
        overlay.setBounds(bounds);
      }
      overlay?.getElement()?.classList.toggle("crisp", crisp);
    });
    linesDrawn = drawContours(variable().contour_field ? currentContour : f);
    drawArrows();
    drawHatch();
    return painted;
  }

  function clearOverlay() {
    drawSeq++; // an image still being computed must no longer appear
    if (overlay) {
      map.removeLayer(overlay);
      overlay = null;
    }
    glRemove("wm-model");
    currentContour = null;
    currentArrows = null;
    currentSnow = null;
    drawContours(null);
    arrowsLayer.clearLayers();
    clearHatch();
  }

  // ---------- contour lines (isotherms at 850 hPa): computed here from the field, drawn above the colours
  map.createPane("contours");
  map.getPane("contours").style.zIndex = 420;
  map.getPane("contours").style.pointerEvents = "none";
  map.createPane("contourLabels");
  map.getPane("contourLabels").style.zIndex = 430;
  map.getPane("contourLabels").style.pointerEvents = "none";
  const isoRenderer = L.canvas({ pane: "contours", padding: 0.5 });

  // ---------- geographic outlines (coastlines, lakes, country and province borders, Natural Earth) above the colours:
  // only with maximum opacity, when the basemap is no longer visible (before, they would be double lines).
  // The file is downloaded the first time they are needed.
  map.createPane("borders");
  map.getPane("borders").style.zIndex = 410;
  map.getPane("borders").style.pointerEvents = "none";
  const bordersRenderer = L.canvas({ pane: "borders", padding: 0.5 });
  const bordersLayer = L.layerGroup();
  const BORDER_STYLE = {
    coast: { weight: 1.5, opacity: 0.85 },
    countries: { weight: 2, opacity: 0.9 },
    regions: { weight: 1.4, opacity: 0.8 },
    provinces: { weight: 1.1, opacity: 0.75, dashArray: "4 3" }, // dashed: tells them apart from regions
  };
  // which lines, from the "Confini" choice: Countries = coastlines and country borders (with maximum opacity the map
  // becomes a classic weather chart), Regions and Provinces add the internal borders
  const BORDER_LEVELS = [
    [],
    ["coast", "countries"],
    ["regions"],
    ["provinces"],
  ];
  function visibleBorders() {
    const n = Object.keys(BORDER_NAMES).indexOf(state.borders);
    return new Set(BORDER_LEVELS.slice(0, n + 1).flat());
  }
  const bordersOn = () => visibleBorders().size > 0;
  const borderLines = {}; // key -> polyline, created when borders.json is first loaded
  let bordersLoad = null;
  function styleBorders() {
    styleSynBorders();
    if (synoptic()) {
      bordersLayer.remove();
      glBorders();
      return;
    }
    if (glBase) {
      bordersLayer.remove();
      glBorders();
      return;
    } // with Mapbox the borders are its own
    const keys = visibleBorders();
    if (!keys.size) {
      bordersLayer.remove();
      return;
    }
    bordersLayer.addTo(map);
    const apply = () => {
      // state read at the time: if it changed in the meantime, the latest wins
      const k = visibleBorders();
      for (const [key, line] of Object.entries(borderLines)) {
        if (k.has(key)) bordersLayer.addLayer(line);
        else bordersLayer.removeLayer(line);
      }
    };
    bordersLoad ??= fetch("borders.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))))
      .then((b) => {
        for (const [key, st] of Object.entries(BORDER_STYLE)) {
          if (b[key]?.length)
            borderLines[key] = L.polyline(b[key], {
              renderer: bordersRenderer,
              interactive: false,
              smoothFactor: 1,
              color: "#1f2328",
              ...st,
            });
        }
      })
      .catch(() => {
        bordersLoad = null;
      }); // the map works without outlines anyway: it will be retried
    bordersLoad?.then(apply);
  }
  // coastlines and countries of the synoptic chart (Natural Earth 1:50m, scripts/make_borders.py --synoptic): above the
  // colours, with Mapbox too (of its basemap only the background remains there). "Confini: Nessuno" turns them off.
  map.createPane("synBorders");
  map.getPane("synBorders").style.zIndex = 410;
  map.getPane("synBorders").style.pointerEvents = "none";
  const synRenderer = L.canvas({ pane: "synBorders", padding: 0.5 });
  const synLayer = L.layerGroup();
  let synLoad = null;
  function styleSynBorders() {
    if (!synoptic()) {
      synLayer.remove();
      return;
    }
    synLayer.addTo(map);
    synLoad ??= fetch("borders-synoptic.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))))
      .then((b) => {
        const st = {
          renderer: synRenderer,
          interactive: false,
          color: "#1f2328",
        };
        synLayer.addLayer(
          L.polyline(b.coast, { ...st, weight: 1.2, opacity: 0.85 }),
        );
        synLayer.addLayer(
          L.polyline(b.countries, { ...st, weight: 0.9, opacity: 0.7 }),
        );
      })
      .catch(() => {
        synLoad = null;
      });
  }
  const isoLines = L.layerGroup().addTo(map);
  // line thickness: a little thinner on phones (small screen, the lines covered the colours), a little thicker in
  // the shared image on computers (there the image is about as big as the screen and they looked thin). Not on
  // phones: the frame is enlarged ~3× into the image, so the lines already grow with it, and the boost (1.3 instead
  // of 0.75) made them visibly fatten as the share view opened. Not on the synoptic charts either: their white
  // isobars and isohypses are already bold and dense. Re-applied after every drawing of the lines, so a change of
  // field picks the right thickness.
  let isoSharing = false;
  function isoWeights() {
    const k = mobileMq.matches ? 0.75 : isoSharing && !synoptic() ? 1.3 : 1;
    isoLines.eachLayer((l) => {
      if (l._wmWeight) l.setStyle({ weight: l._wmWeight * k });
    });
  }
  mobileMq.addEventListener("change", isoWeights);
  const isoLabels = L.layerGroup().addTo(map);
  let isoData = []; // [{ level, bold, pts: [[lat, lon], ...] }]

  // ---------- line computation (marching squares, wmContours in static/render.js) in a worker of its own: with the
  // 1-2 km grids it takes a few hundred ms per step, which on the page would stop slider, pinch and animation. One job
  // at a time, the one to show first; the lines of the nearby steps are prepared in advance (prefetch).
  let contourWorker = null;
  try {
    if (renderSrc && window.Worker) contourWorker = new Worker(renderSrc);
  } catch {
    /* no worker: computed in the page */
  }
  const contourJobs = new Map(); // id -> { job, resolve, low }
  let contourBusy = null,
    contourSeq = 0;
  function pumpContours() {
    if (contourBusy != null || !contourJobs.size) return;
    let pick = null;
    for (const [id, j] of contourJobs)
      if (pick == null || (contourJobs.get(pick).low && !j.low) || (j.low === contourJobs.get(pick).low && id > pick))
        pick = id;
    contourBusy = pick;
    contourWorker.postMessage(contourJobs.get(pick).job);
  }
  if (contourWorker) {
    contourWorker.onmessage = (e) => {
      const j = contourJobs.get(e.data.id);
      contourJobs.delete(e.data.id);
      contourBusy = null;
      j?.resolve(e.data.lines || null);
      pumpContours();
    };
    contourWorker.onerror = () => {
      // worker unusable: the queued jobs move to the page
      const jobs = [...contourJobs.values()];
      contourJobs.clear();
      contourBusy = null;
      contourWorker = null;
      for (const j of jobs) j.resolve(wmContours(j.job));
    };
  }
  const contourData = new WeakMap(); // field -> Map(config -> Promise<lines>), freed with the field (FieldCache)
  /** Lines of a field for a contour config: [{ level, bold, pts: [[lat, lon], ...], bounds }], null if dropped. */
  function contourLinesOf(f, cfg, low = false) {
    let byCfg = contourData.get(f);
    if (!byCfg) contourData.set(f, (byCfg = new Map()));
    const hit = byCfg.get(cfg);
    if (hit) {
      if (!low && contourJobs.has(hit.id)) {
        // needed right now: before those prepared in advance
        for (const j of contourJobs.values()) j.low = true;
        contourJobs.get(hit.id).low = false;
        pumpContours();
      }
      return hit;
    }
    const { nx, ny, lat0, lon0, dlat, dlon } = f.grid;
    const job = {
      kind: "contours",
      id: ++contourSeq,
      values: f32Of(f.values),
      nx,
      ny,
      lat0,
      lon0,
      dlat,
      dlon,
      step: cfg.step,
      // fine grids (ICON 2 km): more 3×3 mean passes, so the isotherms do not become many little rings; synoptic
      // chart: soft isobars like in the classic charts (at 0.25° otherwise no pass)
      passes: synoptic() ? 3 : Math.min(4, Math.round(0.1 / dlon)),
    };
    const pr = (
      contourWorker
        ? new Promise((resolve) => {
            if (!low) for (const j of contourJobs.values()) j.low = true; // steps already passed no longer have priority
            contourJobs.set(job.id, { job, resolve, low });
            // scrubbing quickly: the old jobs prepared in advance are dropped instead of piling up
            for (const [id, j] of contourJobs)
              if (contourJobs.size > 4 && j.low && id !== contourBusy) {
                contourJobs.delete(id);
                j.resolve(null);
              }
            pumpContours();
          })
        : Promise.resolve().then(() => wmContours(job))
    ).then((lines) => {
      if (!lines) {
        if (byCfg.get(cfg) === pr) byCfg.delete(cfg); // asked again later: computed again
        return null;
      }
      const bold = new Set(cfg.bold || []);
      return lines.map(({ level, pts: flat }) => {
        const pts = new Array(flat.length / 2);
        for (let k = 0; k < pts.length; k++) pts[k] = [flat[2 * k], flat[2 * k + 1]];
        return { level, pts, bold: bold.has(level), bounds: L.latLngBounds(pts) };
      });
    });
    pr.id = job.id;
    byCfg.set(cfg, pr);
    return pr;
  }

  const contourCache = new Map(); // field -> Map(config -> { data, layers }): the polylines of the last fields shown
  let drawnContourField = null,
    drawnContourConfig = null;
  /** Lines of the field shown (null: none). The previous lines stay on the map until the new ones are ready (during
   *  the animation they move from one step to the next without blinking off). Resolves when they are drawn. */
  function drawContours(f) {
    const cfg = variable()?.contours;
    ui.isoRow.hidden = !cfg;
    if (cfg)
      ui.isoText.textContent = `${cfg.label} (ogni ${cfg.step} ${cfg.units || variable().units})`;
    if (
      f &&
      cfg &&
      isoNow() &&
      f === drawnContourField &&
      cfg === drawnContourConfig
    )
      return Promise.resolve();
    drawnContourField = isoNow() ? f : null;
    drawnContourConfig = cfg;
    if (!f || !cfg || !isoNow()) {
      showContours(null);
      return Promise.resolve();
    }
    const drawing = contourCache.get(f)?.get(cfg);
    if (drawing) {
      showContours(drawing);
      return Promise.resolve();
    }
    return contourLinesOf(f, cfg).then((data) => {
      if (drawnContourField !== f || drawnContourConfig !== cfg || !data) return; // meanwhile another field
      showContours(contourDrawing(f, cfg, data));
    });
  }
  /** Polylines of the lines of a field (two: thin and bold), kept for the last fields. */
  function contourDrawing(f, cfg, data) {
    let cached = contourCache.get(f);
    if (!cached) cached = new Map();
    contourCache.delete(f);
    contourCache.set(f, cached);
    if (contourCache.size > 3)
      contourCache.delete(contourCache.keys().next().value);
    const layers = [];
    for (const isBold of [false, true]) {
      const paths = data
        .filter((line) => line.bold === isBold)
        .map((line) => line.pts);
      if (!paths.length) continue;
      layers.push(
        L.polyline(paths, {
          renderer: isoRenderer,
          interactive: false,
          smoothFactor: 0.5,
          // synoptic chart: white, thicker isobars above the solid colours, like on Meteociel
          ...(synoptic()
            ? { color: "#ffffff", opacity: 0.95 }
            : { color: "#1f2328", opacity: isBold ? 0.85 : 0.55 }),
        }),
      );
      // base thickness; the one drawn depends on screen and sharing (isoWeights)
      layers.at(-1)._wmWeight = synoptic()
        ? isBold
          ? 4
          : 3
        : isBold
          ? 2
          : 0.9;
    }
    const drawing = { data, layers };
    cached.set(cfg, drawing);
    return drawing;
  }
  function showContours(drawing) {
    isoLines.clearLayers();
    isoLabels.clearLayers();
    isoData = drawing?.data || [];
    if (!drawing) return;
    for (const layer of drawing.layers) layer.addTo(isoLines);
    isoWeights();
    placeContourLabels();
  }

  /** Labels along the lines, at a fixed distance in pixels (recomputed on zoom), without overlapping. */
  function placeContourLabels() {
    isoLabels.clearLayers();
    if (!isoData.length) return;
    const bounds = map.getBounds().pad(0.05);
    const zoom = map.getZoom();
    const FIRST = 90,
      EVERY = 320,
      CELL = 46;
    const taken = new Set();
    const free = (p) => {
      const cx = Math.floor(p.x / CELL),
        cy = Math.floor(p.y / CELL);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          if (taken.has(`${cx + dx},${cy + dy}`)) return false;
      taken.add(`${cx},${cy}`);
      return true;
    };
    const signed = !!variable()?.contours?.signed;
    const fmt = (l) => (signed && l > 0 ? `+${l}` : `${l}`).replace("-", "−");
    // highlighted lines first, then the longest
    const order = [...isoData].sort(
      (a, b) => b.bold - a.bold || b.pts.length - a.pts.length,
    );
    for (const c of order) {
      if (!bounds.intersects(c.bounds)) continue;
      if (c.labelZoom !== zoom) {
        c.labelPoints = [];
        let dist = 0,
          next = FIRST,
          prev = null;
        for (const ll of c.pts) {
          const point = map.project(ll, zoom).round();
          if (prev) dist += point.distanceTo(prev);
          prev = point;
          if (dist < next) continue;
          next = dist + EVERY;
          c.labelPoints.push(ll);
        }
        c.labelZoom = zoom;
      }
      for (const ll of c.labelPoints) {
        if (!bounds.contains(ll)) continue;
        const p = map.latLngToLayerPoint(ll);
        if (!free(p)) continue;
        L.marker(ll, {
          pane: "contourLabels",
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: `iso-lbl${c.bold ? " iso-bold" : ""}`,
            html: `<span>${fmt(c.level)}</span>`,
            iconSize: null,
          }),
        }).addTo(isoLabels);
      }
    }
  }
  map.on("moveend", placeContourLabels);

  function renderTimeControls() {
    const single = !!state.run && slideSteps().length === 1;
    $("step").closest(".stepper").hidden = single;
    for (const id of [
      "m-first",
      "m-prev",
      "m-next",
      "m-play",
      "m-step",
      "m-interval-step",
    ])
      $(id).hidden = single;
    $("single-time-info").hidden = !single;
    $("single-time-text").textContent = single
      ? `${rangeMode() ? `Un solo intervallo di ${intervalHours()} ore` : "Un solo istante"} disponibile per questa corsa: ${fmtShown(state.step)}.`
      : "";
  }

  function renderTime() {
    renderTimeControls();
    const s = state.step;
    const run = runDate(state.run || "1970010100");
    const valid = new Date(run.getTime() + s * 3600e3);
    // panel and desktop bar: with an interval only the dates, without the month to fit on one row; otherwise
    // time and step ("ven 13 nov, 18:00 · +18h")
    const span = state.run && intervalStartDate(s);
    // without a run (field the model does not have) no dates: fmtShown needs the run
    const panelTime = !state.run
      ? ""
      : span
        ? fmtShown(s, { month: false })
        : `${fmtShown(s)} · +${s}h`;
    ui.valid.classList.toggle("valid-span", !!span);
    ui.valid.textContent = panelTime;
    if (!state.run) {
      ui.range.textContent = "";
      // in the bar too (on mobile the panel is usually closed): field not provided or data not arrived yet
      const what = variable().models.includes(state.model)
        ? "nessun dato"
        : "non disponibile";
      // same structure as the normal bar: on mobile "non disponibile" instead of the time, the model on the right
      ui.badgeText.innerHTML =
        `<b class="badge-d">${modelLabel()}</b><span class="badge-run badge-d">${what === "nessun dato" ? "nessun dato" : "grandezza non disponibile"}</span>` +
        `<span class="badge-m badge-m-time"><b>${what}</b></span>` +
        `<span class="badge-m badge-m-model">${shortLabel(state.model)}</span>`;
      $("head-model").textContent = extraHeadName() || shortLabel(state.model);
      return;
    }
    const runText = `<strong>${state.run.slice(8, 10)}z</strong> ${state.run.slice(6, 8)}/${state.run.slice(4, 6)}`;
    syncIntervalSliders();
    // the accumulation of the image shown (during play too: with the chosen hours the last hours, not the whole range)
    const rangeStart = intervalPrev(s);
    const rangeEnd = s;
    const rangeLabel =
      rangeStart === 0
        ? `+${rangeEnd} ore`
        : `Da +${rangeStart}h a +${rangeEnd}h · ${rangeEnd - rangeStart}h`;
    // with an interval the start time too; on mobile without the month to fit on one row
    const mobileTime = fmtShown(s, { month: false });
    // with the start already written in the dates the duration is enough, so the row stays single
    const mobileRangeLabel = intervalStartDate(s)
      ? `${rangeEnd - rangeStart}h`
      : rangeStart === 0
        ? rangeLabel
        : `+${rangeStart}&ndash;${rangeEnd}h · ${rangeEnd - rangeStart}h`;
    // instantaneous fields (temperature, freezing level, wind...): the forecast hour, as in the panel ("+51h")
    const mobileRange = `<span class="badge-m-range">${rangeMode() ? mobileRangeLabel : `+${s}h`}</span>`;
    // desktop: model, run and time; mobile (badge-m): first the time, then short model and run
    ui.badgeText.innerHTML =
      `<b class="badge-d">${modelLabel()}</b><span class="badge-run badge-d">${runText}</span>` +
      `<span class="badge-valid badge-d">${panelTime}</span>` +
      `<span class="badge-m badge-m-time"><b>${mobileTime}</b>${mobileRange}</span>` +
      `<span class="badge-m badge-m-model">${shortLabel(state.model)} ${cycle(state.run)}</span>`;
    // mobile: model and run next to the name in the panel head (in the bar they no longer fit next to the dates)
    $("head-model").textContent = extraHeadName() || `${shortLabel(state.model)} ${cycle(state.run)}`;
    const mStep = $("m-step"); // bar slider on mobile, aligned with the panel's
    mStep.max = slideSteps().length - 1;
    mStep.value = slideSteps().indexOf(s);
    for (const r of [mStep, ui.step])
      r.style.setProperty("--pct", `${(100 * +r.value) / (+r.max || 1)}%`); // covered part
    // accumulations (interval or total): dates in the row above, steps and duration in the bottom bar and in the legend;
    // the UTC time remains only for instantaneous fields
    ui.range.textContent =
      state.mode === "interval" || state.mode === "total"
        ? ""
        : `${fmtUTC(valid)} UTC`;
    if (typeof renderLandscapeNav === "function") renderLandscapeNav(); // mini bar of the phone in landscape
  }

  let seq = 0;
  async function update() {
    // every update invalidates the pending ones, also those that stop below (field not available, no run, no step):
    // otherwise a slower earlier request would draw its colours under the "not available" notice
    const my = ++seq;
    writeHash();
    saveSettings();
    renderLegend();
    renderTime();
    ui.snowRow.hidden = !snowPossible();
    if (!variable().models.includes(state.model)) {
      setLoading(false);
      clearOverlay();
      current = null;
      renderPoints();
      setStatus("");
      const ids = meta.models
        .filter((m) => variable().models.includes(m.id))
        .map((m) => m.id);
      showNoData("Grandezza non disponibile", "Disponibile con:", false, ids);
      return;
    }
    if (!state.run) {
      setLoading(false);
      clearOverlay();
      current = null;
      renderPoints();
      setStatus("");
      showNoData(
        `${modelLabel()}: nessun dato per ${baseLabel()}`,
        "I dati di questa combinazione non sono ancora disponibili: arriveranno con uno dei prossimi aggiornamenti. Intanto puoi scegliere un altro modello.",
      );
      return;
    }
    if (!availableSteps().has(state.step)) {
      setLoading(false);
      clearOverlay();
      current = null;
      renderPoints();
      setStatus("");
      showNoData(
        `Nessun dato per ${fmtLocal(new Date(runDate(state.run).getTime() + state.step * 3600e3))}`,
        `${modelLabel()} non ha dati di ${baseLabel()} per quest'ora: scegline un'altra con lo slider o le frecce.`,
        true,
      );
      return;
    }
    showNoData(null);
    setLoading(true); // spinner in the time row: no text appearing and disappearing that shifts the panel
    dropStaleFetches();
    try {
      // combined entries: also the field of the lines, at the same time (if missing, only the colours)
      const cv = variable().contour_field;
      const load = () =>
        Promise.all([
          mainField(state.step),
          cv ? contourFieldAt(state.step).catch(() => null) : null,
          arrowsFieldAt(state.step).catch(() => null), // arrows of the combined entries (if missing, only the colours)
          snowFieldAt(state.step).catch(() => null), // snow hatching on precipitation (if missing, no stripes)
        ]);
      let got;
      for (let attempt = 0; ; attempt++) {
        try {
          got = await load();
          break;
        } catch (e) {
          // a request cancelled by dropStaleFetches right when it became useful again: redo it
          if (e.name !== "AbortError" || attempt >= 3 || my !== seq) throw e;
        }
      }
      const [f, cf, af, sn] = got;
      if (my !== seq) return;
      current = f;
      currentContour = cf;
      currentArrows = af;
      currentSnow = sn;
      await draw(f);
      if (my !== seq) return;
      renderPoints();
      setStatus(""); // the median's models are already in the run row ("8 modelli")
      prefetch();
      if (hoverMq.matches && extras().length) loadExtras(); // for the tooltip (on touch only when opening a popup)
    } catch (e) {
      if (my !== seq) return;
      clearOverlay();
      current = null;
      renderPoints();
      setStatus(`Errore: ${e.message}`, true);
    } finally {
      if (my === seq) setLoading(false);
    }
  }

  // loading spinner: appears only if the wait exceeds 150 ms (with cached data it does not flash)
  let loadingTimer = null;
  // map loading: spinner in the panel and animated line on the time bar (on mobile the panel is
  // usually closed), only if the wait exceeds 150 ms (images already in memory make nothing flash)
  function setLoading(on) {
    clearTimeout(loadingTimer);
    if (on)
      loadingTimer = setTimeout(() => {
        ui.loading.hidden = false;
        document.body.classList.add("field-loading");
      }, 150);
    else {
      ui.loading.hidden = true;
      document.body.classList.remove("field-loading");
    }
  }

  // ---------- favourite places: chosen by the user via search, saved in the browser (localStorage).
  // Each one has a numbered marker + value on the map and a row in the panel list.
  // Folders, like a file system with one level: at the top of the list the folders, then the places outside them;
  // a folder is entered (only its places, on the map too) and left with "‹". A place belongs to one folder (or to
  // none) from when it is added, with no moving (delete and add again); additions go into the open folder.
  // `allPlaces` is everything saved, `places` what is shown (markers, rows and ranking).
  const PLACES_KEY = "weathermaps.places.v1";
  // folders in their own key: an older page (still open in another tab, or the app not reloaded) saves only the
  // places, and keeps the "folder" of each one (it rewrites the objects as they are), so nothing is lost
  const FOLDERS_KEY = "weathermaps.folders.v1";
  const pointMarkers = [];
  const pointRows = [];
  let { places: allPlaces, folders, open: openFolder } = loadPlaces();
  let places = [];
  let editing = false;
  let naming = null; // id of the folder just created: its row shows the name field
  let confirmDelete = null; // id of the folder whose ✕ was pressed once: the second press deletes it

  // ---------- places to another device: copy and paste of a link with places and folders (no server). The data are
  // after "#import=" (never sent to a server), compressed and in base64url. On the other device the link is opened in
  // the browser or pasted in the search field (the Home Screen app has no address bar and its own storage); before
  // adding, a confirmation. Places already there (same folder, within ~500 m) are not duplicated, folders with the
  // same name are joined.
  const IMPORT_RE = /[#&]import=([A-Za-z0-9_-]+)/;
  const pendingImport = location.hash.match(IMPORT_RE)?.[1] || null; // link opened in the browser
  let exportLink = null; // prepared at each change: the copy must happen inside the tap (Safari)
  const b64u = (bytes) => {
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const unb64u = (text) =>
    Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    );
  const throughStream = async (bytes, stream) =>
    new Uint8Array(
      await new Response(
        new Blob([bytes]).stream().pipeThrough(stream),
      ).arrayBuffer(),
    );
  async function exportCode() {
    const index = new Map(folders.map((f, i) => [f.id, i]));
    const data = {
      v: 1,
      f: folders.map((f) => f.name),
      p: allPlaces.map((p) => [
        p.name,
        p.lat,
        p.lon,
        index.has(p.folder) ? index.get(p.folder) : -1,
      ]),
    };
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    // "z": deflate (all recent browsers), "j": plain JSON
    if (typeof CompressionStream === "function")
      return (
        "z" +
        b64u(await throughStream(bytes, new CompressionStream("deflate-raw")))
      );
    return "j" + b64u(bytes);
  }
  function refreshExportLink() {
    exportLink = null;
    if (!allPlaces.length) return;
    exportCode()
      .then((code) => {
        exportLink = `${location.origin}${location.pathname}#import=${code}`;
      })
      .catch(() => {});
  }
  /** Places of a link: [{name, lat, lon, folder (name or null)}]. Throws if the link is damaged. */
  async function decodeImport(code) {
    let bytes = unb64u(code.slice(1));
    if (code[0] === "z")
      bytes = await throughStream(
        bytes,
        new DecompressionStream("deflate-raw"),
      );
    else if (code[0] !== "j") throw new Error("formato");
    const d = JSON.parse(new TextDecoder().decode(bytes));
    if (d?.v !== 1 || !Array.isArray(d.p)) throw new Error("formato");
    const names = Array.isArray(d.f)
      ? d.f.map((n) =>
          typeof n === "string" && n.trim() ? n.slice(0, 60) : null,
        )
      : [];
    const places = d.p
      .filter(
        (a) =>
          Array.isArray(a) &&
          typeof a[0] === "string" &&
          Number.isFinite(a[1]) &&
          Number.isFinite(a[2]),
      )
      .map(([name, lat, lon, i]) => ({
        name: name.slice(0, 80),
        lat: +lat.toFixed(4),
        lon: +lon.toFixed(4),
        folder: Number.isInteger(i) && names[i] ? names[i] : null,
      }));
    return { places, folders: names.filter(Boolean) }; // folders also when empty
  }
  async function importPlaces(code) {
    let incoming, linkFolders;
    try {
      ({ places: incoming, folders: linkFolders } = await decodeImport(code));
    } catch {
      importDialog({
        kind: "warn",
        title: "Link non valido",
        text: "Il link delle località non è valido o è incompleto: copialo di nuovo dall'altro dispositivo.",
      });
      return;
    }
    const key = (name) => name.trim().toLocaleLowerCase("it");
    const byName = new Map(folders.map((f) => [key(f.name), f]));
    const folderKey = (p) => {
      const f = p.folder && folders.find((x) => x.id === p.folder);
      return f ? key(f.name) : null;
    };
    const existing = allPlaces.map((p) => ({ ...p, fk: folderKey(p) }));
    const add = [];
    for (const p of incoming) {
      const fk = p.folder ? key(p.folder) : null;
      const dup = [...existing, ...add].some(
        (q) =>
          q.fk === fk &&
          Math.abs(q.lat - p.lat) < 0.005 &&
          Math.abs(q.lon - p.lon) < 0.005,
      );
      if (!dup) add.push({ ...p, fk });
    }
    // folders of the link not there yet, also the empty ones (in the order of the link)
    const newFolders = [
      ...new Map(
        linkFolders.filter((n) => !byName.has(key(n))).map((n) => [key(n), n]),
      ).values(),
    ];
    if (!add.length && !newFolders.length) {
      importDialog({
        kind: "info",
        title: "Niente da aggiungere",
        text: "Le località del link ci sono già tutte su questo dispositivo.",
      });
      return;
    }
    const skipped = incoming.length - add.length;
    const nf = newFolders.length;
    const folderText = nf
      ? ` e ${nf} ${nf === 1 ? "cartella" : "cartelle"}`
      : "";
    const ok = await importDialog({
      title: "Importa località",
      text:
        (add.length
          ? `Aggiungo ${add.length} località${folderText}`
          : `Aggiungo ${nf} ${nf === 1 ? "cartella" : "cartelle"}`) +
        (skipped === 1
          ? " (1 c'è già e non viene duplicata)"
          : skipped
            ? ` (${skipped} ci sono già e non vengono duplicate)`
            : "") +
        ". Le località che hai restano come sono.",
      confirm: "Aggiungi",
    });
    if (!ok) return;
    const stamp = Date.now();
    newFolders.forEach((name, i) => {
      const f = { id: (stamp + i).toString(36) + "f", name };
      folders.push(f);
      byName.set(key(name), f);
    });
    add.forEach((p, i) => {
      const f = p.fk ? byName.get(p.fk) : null;
      allPlaces.push({
        id: (stamp + i).toString(36),
        name: p.name,
        lat: p.lat,
        lon: p.lon,
        ...(f ? { folder: f.id } : {}),
      });
    });
    openFolder = null; // at the top level: the new folders and places are seen
    editing = false;
    savePlaces();
    setupPoints();
    importDialog({
      kind: "ok",
      title: "Fatto",
      text: add.length
        ? `${add.length === 1 ? "Aggiunta" : "Aggiunte"} ${add.length} località${folderText}.`
        : `${nf === 1 ? "Aggiunta 1 cartella" : `Aggiunte ${nf} cartelle`}.`,
    });
  }
  /** The import window: confirmation (two buttons, resolves true/false) or outcome with an animated icon
   *  ("ok" tick, "info", "warn"; one button). The outcome replaces the confirmation in the same window. */
  function importDialog({ kind = null, title, text, confirm = null }) {
    const dialog = $("import-dialog");
    $("import-title").textContent = title;
    $("import-text").textContent = text;
    const icon = $("import-icon");
    icon.className = `import-icon ${kind || ""}`;
    icon.hidden = !kind;
    icon.innerHTML = kind ? IMPORT_ICONS[kind] : "";
    $("import-cancel").hidden = !confirm;
    $("import-ok").textContent = confirm || "Ok";
    return new Promise((resolve) => {
      const done = (v) => () => {
        clearTimeout(dialog._t);
        dialog.close();
        resolve(v);
      };
      // confirmation: the window stays open, the outcome takes its place (same window, no flash)
      $("import-ok").onclick = confirm ? () => resolve(true) : done(true);
      $("import-cancel").onclick = done(false);
      dialog.oncancel = () => {
        clearTimeout(dialog._t);
        resolve(false); // Esc
      };
      if (!dialog.open) dialog.showModal();
      $("import-ok").focus();
      clearTimeout(dialog._t);
      if (kind === "ok") dialog._t = setTimeout(done(true), 2500); // success: it closes by itself
    });
  }
  // circle drawn, then the sign inside (style.css, .import-icon)
  const IMPORT_ICONS = {
    ok: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="ii-ring" cx="20" cy="20" r="17"/><path class="ii-mark" d="M12.5 20.5l5 5 10-10.5"/></svg>',
    info: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="ii-ring" cx="20" cy="20" r="17"/><path class="ii-mark" d="M20 18.5v9M20 12.5v.01"/></svg>',
    warn: '<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="ii-ring" cx="20" cy="20" r="17"/><path class="ii-mark" d="M20 11.5v10M20 27.5v.01"/></svg>',
  };
  /** Copy to the clipboard; without the API (old browsers, http) with a hidden selected field. */
  function copyText(text) {
    if (navigator.clipboard?.writeText)
      return navigator.clipboard.writeText(text).then(
        () => true,
        () => false,
      );
    const t = document.createElement("textarea");
    t.value = text;
    t.setAttribute("readonly", "");
    t.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.append(t);
    t.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      /* not allowed */
    }
    t.remove();
    return Promise.resolve(ok);
  }

  /** Value of the nearest grid point (like the tooltip), null if outside the grid or missing. */
  function valueAt(f, lat, lon) {
    const { lat0, lon0, dlat, dlon, nx, ny } = f.grid;
    const ix = Math.round((lon - lon0) / dlon);
    const iy = Math.round((lat - lat0) / dlat);
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) return null;
    return f.values[iy * nx + ix];
  }

  function loadPlaces() {
    try {
      const d = JSON.parse(localStorage.getItem(PLACES_KEY) || "null");
      if (Array.isArray(d?.places)) {
        // folders: added later (the places saved before have none and stay outside). In the places key in the
        // first version of the folders: read from there if their own key is not there yet
        let fd = null;
        try {
          fd = JSON.parse(localStorage.getItem(FOLDERS_KEY) || "null");
        } catch {
          /* corrupted: as if missing */
        }
        if (!Array.isArray(fd?.folders)) fd = d;
        const folders = (Array.isArray(fd.folders) ? fd.folders : []).filter(
          (f) => f && typeof f.id === "string" && typeof f.name === "string",
        );
        const ids = new Set(folders.map((f) => f.id));
        const places = d.places
          .filter(
            (p) =>
              p &&
              typeof p.name === "string" &&
              Number.isFinite(p.lat) &&
              Number.isFinite(p.lon),
          )
          .map((p) =>
            p.folder && !ids.has(p.folder) ? { ...p, folder: undefined } : p,
          );
        return { places, folders, open: ids.has(fd.open) ? fd.open : null };
      }
    } catch {
      /* storage unavailable or corrupted data: start empty */
    }
    return { places: [], folders: [], open: null };
  }
  function savePlaces() {
    try {
      // still v1: the places stay readable by an older page (it ignores folders and shows them all)
      localStorage.setItem(
        PLACES_KEY,
        JSON.stringify({ v: 1, places: allPlaces }),
      );
      localStorage.setItem(
        FOLDERS_KEY,
        JSON.stringify({ v: 1, folders, open: openFolder }),
      );
    } catch {
      /* private browsing or full storage: changes last while you stay on the page */
    }
    refreshExportLink();
  }

  function inBox(lat, lon) {
    const b = meta.bbox;
    return (
      lat >= b.lat_min &&
      lat <= b.lat_max &&
      lon >= b.lon_min &&
      lon <= b.lon_max
    );
  }

  /** Ensemble layer with no places (in the open folder): instead of an empty map, a notice that any point of the map
   *  opens its spaghetti and a button to add places (the "Località preferite" section). */
  function updateEnsEmpty() {
    const box = $("ens-empty");
    const on = state.extra === "ens" && !places.length && !synoptic();
    box.hidden = !on;
    if (on)
      $("ens-empty-text").textContent =
        `${hoverMq.matches ? "Clicca" : "Tocca"} un punto della mappa per vederne l'ensemble, ` +
        "oppure aggiungi le località che segui per averle sempre sulla mappa.";
  }
  $("ens-empty-add").addEventListener("click", () => {
    if (panelCollapsed()) ui.collapse.click();
    openSection($("points-box"));
    setTimeout(() => $("place-q").focus({ preventScroll: true }), 300);
  });

  /** Rebuilds markers and list from `places` (after each addition, edit or deletion). */
  function setupPoints() {
    closePlacePop(); // indexes may change (deletion)
    places = allPlaces.filter((p) => (p.folder || null) === openFolder);
    renderFolders();
    for (const m of pointMarkers) m.remove();
    pointMarkers.length = 0;
    pointRows.length = 0;
    ui.points.replaceChildren();
    places.forEach((p, idx) => {
      const icon = L.divIcon({
        className: "pt pt-right",
        html: `<span class="pt-num"></span><span class="pt-val"></span>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const m = L.marker([p.lat, p.lon], {
        icon,
        keyboard: false,
        riseOnHover: true,
      })
        .on("click", (e) => {
          L.DomEvent.stopPropagation(e);
          openPlacePop(idx);
        })
        .addTo(map);
      pointMarkers.push(m);

      const li = document.createElement("li");
      li.innerHTML = `<span class="pt-num"></span><span class="pt-name"></span><span class="pt-v"></span>`;
      if (editing) {
        // edit: renamable name instead of the text, delete button instead of the value
        const input = document.createElement("input");
        input.className = "pt-name pt-rename";
        input.value = p.name;
        input.maxLength = 60;
        input.setAttribute("aria-label", `Nome di ${p.name}`);
        input.addEventListener("change", () => {
          const name = input.value.trim();
          if (name) {
            p.name = name;
            savePlaces();
          } else input.value = p.name;
        });
        li.querySelector(".pt-name").replaceWith(input);
        const del = document.createElement("button");
        del.type = "button";
        del.className = "pt-del";
        del.textContent = "✕";
        del.title = `Elimina ${p.name}`;
        del.setAttribute("aria-label", `Elimina ${p.name}`);
        del.addEventListener("click", () => {
          allPlaces.splice(allPlaces.indexOf(p), 1);
          savePlaces();
          if (!openFolder && !allPlaces.some((q) => !q.folder)) editing = false;
          setupPoints();
        });
        li.querySelector(".pt-v").replaceWith(del);
        li.classList.add("editing");
      } else {
        li.querySelector(".pt-name").textContent = p.name;
        li.title = `Centra la mappa su ${p.name}`;
        li.addEventListener("click", () => {
          map.panTo([p.lat, p.lon]);
          openPlacePop(idx);
        });
      }
      ui.points.append(li);
      pointRows.push(li);
    });
    ui.placesEdit.hidden = !places.length && !openFolder && !folders.length; // folders, even empty: rename, delete
    // icon only (pencil, check when editing): more room for the search field
    ui.placesEdit.innerHTML = editing ? CHECK_ICON : PENCIL_ICON;
    ui.placesEdit.title = editing ? "Fine" : "Modifica";
    ui.placesEdit.setAttribute(
      "aria-label",
      editing ? "Fine modifica" : "Modifica località e cartelle",
    );
    ui.placesEdit.setAttribute("aria-pressed", String(editing));
    // copy for another device: at the bottom of the list, at the top level, if there is at least one place
    $("places-export").hidden = !allPlaces.length || !!openFolder || editing;
    $("places-export-tip").hidden = true;
    if (meta && variable()) renderPoints();
    updateEnsEmpty(); // Ensemble: the notice goes away with the first place (and comes back without any)
  }

  $("places-export-btn").addEventListener("click", async () => {
    const help = $("places-export-help");
    const link = exportLink;
    const copied = link ? await copyText(link) : false;
    $("places-export-tip").hidden = false;
    if (copied) {
      help.innerHTML =
        "<b>Link copiato.</b> Sull'altro dispositivo apri Weathermaps e incolla il link nel campo " +
        "<b>Cerca una località</b>, oppure aprilo nel browser. Prima di aggiungere le località ti chiedo conferma.";
      return;
    }
    // copy not allowed: the link in a field to copy by hand
    help.innerHTML =
      "Copia questo link e incollalo sull'altro dispositivo nel campo <b>Cerca una località</b>:";
    const input = document.createElement("input");
    input.readOnly = true;
    input.value = link || "";
    help.append(input);
    input.focus();
    input.select();
  });

  $("places-export-close").addEventListener("click", () => {
    $("places-export-tip").hidden = true;
  });

  ui.placesEdit.addEventListener("click", () => {
    editing = !editing;
    confirmDelete = null;
    setupPoints();
  });

  const PENCIL_ICON =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
  const CHECK_ICON =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  // folder with an arrow up (the new-folder icon's outline, index.html): back to the places outside folders
  const FOLDER_UP_ICON =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/><path d="M12 17v-6M9 14l3-3 3 3"/></svg>';
  const FOLDER_ICON =
    // viewBox cropped around the drawing (x 2-22): the folder is about as wide as the 18px circle of the places
    '<svg width="18" height="18" viewBox="2 2.5 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>';

  /** Above the list: the folders (outside them) or the open folder's header with "‹" (inside). */
  function renderFolders() {
    const box = ui.folders;
    box.replaceChildren();
    ui.folderNew.hidden = !!openFolder; // one level: folders only outside folders
    const row = (cls) => {
      const r = document.createElement("div");
      r.className = cls;
      box.append(r);
      return r;
    };
    if (openFolder) {
      const f = folders.find((x) => x.id === openFolder);
      // the open folder, then its places: same columns (icon/number, name); on the right of the folder the button
      // that goes back to the places outside folders (folder with an arrow up)
      const r = row("folder-row folder-head");
      r.innerHTML = FOLDER_ICON;
      if (editing) r.append(nameInput(f), folderDelButton(f));
      else {
        const n = document.createElement("span");
        n.className = "folder-name";
        n.textContent = f.name;
        const up = document.createElement("button");
        up.type = "button";
        up.className = "folder-back";
        up.title = "Torna alle località";
        up.setAttribute("aria-label", "Torna alle località");
        up.innerHTML = FOLDER_UP_ICON;
        up.addEventListener("click", () => {
          openFolder = null;
          editing = false;
          savePlaces();
          setupPoints();
        });
        r.append(n, up);
      }
      if (!places.length) {
        // inside the folder like its places: text in the names' column
        const h = row("folder-row folders-hint");
        h.innerHTML = "<span></span><span></span>";
        h.lastChild.textContent = "La cartella è vuota";
      }
      return;
    }
    // nothing saved yet: a line instead of the empty space under the search
    if (!folders.length && !places.length) {
      const h = row("folder-row folders-hint folders-empty");
      h.textContent = "Nessuna località preferita";
    }
    for (const f of folders) {
      const n = allPlaces.filter((p) => p.folder === f.id).length;
      const r = row("folder-row");
      r.innerHTML = FOLDER_ICON;
      if (editing || naming === f.id) {
        r.append(nameInput(f));
        if (editing) r.append(folderDelButton(f));
        continue;
      }
      r.insertAdjacentHTML(
        "beforeend",
        `<span class="folder-name"></span><span class="folder-n">${n}</span><span class="folder-go" aria-hidden="true">›</span>`,
      );
      r.querySelector(".folder-name").textContent = f.name;
      r.title = `Apri ${f.name}`;
      r.setAttribute("role", "button");
      r.tabIndex = 0;
      const enter = () => {
        openFolder = f.id;
        savePlaces();
        setupPoints();
      };
      r.addEventListener("click", enter);
      r.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          enter();
        }
      });
    }
  }

  /** ✕ of a folder (in the list or in its header when open): the second press deletes it with its places. */
  function folderDelButton(f) {
    const n = allPlaces.filter((p) => p.folder === f.id).length;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "folder-del" + (confirmDelete === f.id ? " confirm" : "");
    del.textContent =
      confirmDelete === f.id
        ? n
          ? `Elimina con ${n === 1 ? "1 località" : `${n} località`}`
          : "Elimina"
        : "✕";
    del.setAttribute("aria-label", `Elimina la cartella ${f.name}`);
    del.addEventListener("click", () => {
      if (confirmDelete !== f.id) {
        confirmDelete = f.id;
        renderFolders();
        return;
      }
      allPlaces = allPlaces.filter((p) => p.folder !== f.id);
      folders = folders.filter((x) => x.id !== f.id);
      if (openFolder === f.id) openFolder = null; // deleted from inside: back outside folders
      confirmDelete = null;
      if (!folders.length && !allPlaces.length) editing = false;
      savePlaces();
      setupPoints();
    });
    return del;
  }

  /** Field with the folder's name: saved on change; the new folder's field closes with Enter or on leaving it. */
  function nameInput(f) {
    const input = document.createElement("input");
    input.className = "pt-name pt-rename";
    input.value = f.name;
    input.maxLength = 40;
    input.setAttribute("aria-label", `Nome della cartella ${f.name}`);
    const commit = () => {
      const name = input.value.trim();
      if (name) f.name = name;
      else input.value = f.name;
      savePlaces();
    };
    input.addEventListener("change", commit);
    if (naming === f.id) {
      const done = () => {
        if (naming !== f.id) return;
        commit();
        naming = null;
        setupPoints();
      };
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === "Escape") done();
      });
      input.addEventListener("blur", done);
    }
    return input;
  }

  ui.folderNew.addEventListener("click", () => {
    // new empty folder at the top of the list, with its name to write
    const id = Date.now().toString(36);
    folders.unshift({ id, name: "Nuova cartella" });
    naming = id;
    savePlaces();
    setupPoints();
    // focus right away, inside the tap: iOS opens the keyboard only then (not in a later frame)
    const input = ui.folders.querySelector(".pt-rename");
    input?.focus();
    input?.select();
  });

  /** false if there is already a place there (from search). custom: point chosen on the map, always added. */
  function addPlace(name, lat, lon, custom = false, folder = openFolder) {
    // into another folder than the open one: that folder opens, so the new marker is seen
    if (folder !== openFolder) {
      openFolder = folder;
      editing = false;
      setupPoints();
    }
    // the same place can be in more than one folder (and outside), not twice in the same one
    if (
      !custom &&
      places.some(
        (p) => Math.abs(p.lat - lat) < 0.005 && Math.abs(p.lon - lon) < 0.005,
      )
    ) {
      toast(`${name} è già fra le località.`);
      return false;
    }
    allPlaces.push({
      id: Date.now().toString(36),
      name,
      lat: +lat.toFixed(4),
      lon: +lon.toFixed(4),
      ...(folder ? { folder } : {}), // into the chosen folder (the open one by default)
    });
    savePlaces();
    setupPoints();
    return true;
  }

  // search: Open-Meteo (GeoNames) and, as a fallback, Photon (OpenStreetMap), limited to the map area and to inhabited
  // places (cities, villages, hamlets), peaks and passes: without a filter "Sondrio" would also return streets, stations and the province.
  let searchTimer = null;
  let searchCtl = null;
  // the result list lives outside the panel (which scrolls and would clip it): in body, fixed position below the
  // search field (above if there is no room below), at most as tall as the free space in the window
  document.body.append(ui.placeResults);
  function placeResults() {
    if (ui.placeResults.hidden) return;
    const r = ui.placeQ.getBoundingClientRect();
    const M = 8,
      GAP = 4;
    const below = window.innerHeight - r.bottom - GAP - M;
    const above = r.top - GAP - M;
    const down = below >= 160 || below >= above;
    const el = ui.placeResults;
    el.style.left = `${Math.max(M, r.left)}px`;
    el.style.width = `${Math.min(r.width, window.innerWidth - 2 * M)}px`;
    el.style.maxHeight = `${Math.max(80, Math.min(down ? below : above, 236))}px`; // about 5 results, then it scrolls
    el.style.top = down ? `${r.bottom + GAP}px` : "";
    el.style.bottom = down ? "" : `${window.innerHeight - r.top + GAP}px`;
  }
  window.addEventListener("resize", placeResults);
  ui.placeQ.closest(".panel-body")?.addEventListener("scroll", placeResults);
  window.visualViewport?.addEventListener("resize", placeResults); // phone keyboard

  function hideResults() {
    clearTimeout(searchTimer);
    searchCtl?.abort();
    ui.placeQ.parentElement.classList.remove("searching");
    ui.placeResults.hidden = true;
    ui.placeResults.replaceChildren();
  }
  const PLACE_KINDS = { "natural:peak": "cima", "mountain_pass:yes": "passo" };
  function placeContext(pr) {
    const kind = pr.kind || PLACE_KINDS[`${pr.osm_key}:${pr.osm_value}`];
    return [
      kind,
      pr.city !== pr.name ? pr.city : null,
      pr.county,
      pr.state,
      pr.country !== "Italia" ? pr.country : null,
    ]
      .filter(Boolean)
      .filter((x, i, a) => a.indexOf(x) === i)
      .join(", ");
  }
  const setSearching = (on) =>
    ui.placeQ.parentElement.classList.toggle("searching", on);
  async function searchPlaces(q) {
    searchCtl?.abort();
    const ctl = (searchCtl = new AbortController());
    const timeout = setTimeout(
      () => ctl.abort(new Error("Search timed out")),
      10000,
    );
    const b = meta.bbox;
    const url =
      `https://photon.komoot.io/api/?${new URLSearchParams({ q, limit: "8" })}` +
      `&bbox=${b.lon_min},${b.lat_min},${b.lon_max},${b.lat_max}` +
      "&osm_tag=place&osm_tag=natural:peak&osm_tag=mountain_pass";
    // first Open-Meteo (GeoNames: cities, villages, peaks and passes; answers in under a second), then Photon if it
    // finds nothing or does not answer (OpenStreetMap, more complete but often very slow: even 40-50 seconds)
    const openMeteo = async () => {
      const params = new URLSearchParams({
        name: q,
        count: "100",
        language: "it",
        format: "json",
      });
      const r = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?${params}`,
        {
          signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(3500)]),
        },
      );
      if (!r.ok) throw new Error(r.statusText);
      const data = await r.json();
      return (data.results || []).map((location) => ({
        properties: {
          name: location.name,
          kind: { PK: "cima", PASS: "passo" }[location.feature_code],
          county: location.admin2,
          state: location.admin1,
          country: location.country,
        },
        geometry: { coordinates: [location.longitude, location.latitude] },
      }));
    };
    const photon = async () => {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error(r.statusText);
      return (await r.json()).features || [];
    };
    try {
      let features = [];
      try {
        features = (await openMeteo()).filter((f) =>
          inBox(f.geometry.coordinates[1], f.geometry.coordinates[0]),
        );
      } catch (error) {
        if (ctl.signal.aborted) throw error;
      }
      if (!features.length) features = await photon();
      if (ctl.signal.aborted || ctl !== searchCtl) return;
      const items = features
        .map((f) => ({
          pr: f.properties || {},
          lon: f.geometry.coordinates[0],
          lat: f.geometry.coordinates[1],
        }))
        .filter((x) => x.pr.name && inBox(x.lat, x.lon))
        .slice(0, 8);
      if (!items.length) {
        ui.placeResults.innerHTML = `<li class="place-none">Nessun risultato nell'area della mappa</li>`;
      } else {
        ui.placeResults.replaceChildren(
          ...items.map(({ pr, lat, lon }) => {
            const li = document.createElement("li");
            li.setAttribute("role", "option");
            li.tabIndex = 0;
            li.innerHTML = `<span class="place-name"></span><span class="place-ctx"></span>`;
            li.querySelector(".place-name").textContent = pr.name;
            li.querySelector(".place-ctx").textContent = placeContext(pr);
            const pick = () => {
              addPlace(pr.name, lat, lon);
              ui.placeQ.value = "";
              hideResults();
            };
            li.addEventListener("click", pick);
            li.addEventListener("keydown", (e) => {
              if (e.key === "Enter") pick();
            });
            return li;
          }),
        );
      }
      ui.placeResults.hidden = false;
      placeResults();
      setSearching(false);
    } catch (e) {
      if (e.name === "AbortError" || ctl !== searchCtl) return;
      setSearching(false);
      ui.placeResults.innerHTML = `<li class="place-none">Ricerca non riuscita, riprova più tardi</li>`;
      ui.placeResults.hidden = false;
      placeResults();
    } finally {
      clearTimeout(timeout);
    }
  }
  ui.placeQ.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchCtl?.abort();
    // a link of places pasted here (copied on another device): import instead of searching
    const link = ui.placeQ.value.match(IMPORT_RE);
    if (link) {
      ui.placeQ.value = "";
      setSearching(false);
      hideResults();
      ui.placeQ.blur();
      importPlaces(link[1]);
      return;
    }
    const q = ui.placeQ.value.trim();
    if (q.length < 2) {
      searchCtl?.abort();
      setSearching(false);
      hideResults();
      return;
    }
    // a waiting state right away: spinner in the field and "Cerco…" in the list (Open-Meteo answers in a few tenths)
    setSearching(true);
    ui.placeResults.innerHTML = '<li class="place-none place-wait">Cerco…</li>';
    ui.placeResults.hidden = false;
    placeResults();
    searchTimer = setTimeout(() => searchPlaces(q), 300);
  });
  ui.placeQ.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ui.placeQ.value = "";
      hideResults();
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      ui.placeResults.querySelector("li[role=option]")?.focus();
    }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".places-search, .place-results")) hideResults();
  });

  /** Radar on: in the white label of each place the intensity of the image shown (class, "4–6 mm/h") instead of the
   *  name, and the dot in the class colour; where it is not raining the name stays. Follows the slider and the animation. */
  function renderRadarPoints() {
    if (state.extra !== "radar" || pointMarkers.length !== places.length) return;
    const grid = radarFrames[radarIdx]?.grid;
    let changed = false;
    places.forEach((p, i) => {
      const el = pointMarkers[i].getElement();
      if (!el) return;
      const k = radarClassAt(grid, p.lat, p.lon);
      const text = k ? radarClassText(k) : p.name;
      const val = el.querySelector(".pt-val");
      if (val.textContent === text) return;
      changed = true;
      val.textContent = text; // only the label changes: the place's dot stays white
    });
    if (changed) placePointLabels(); // longer or shorter labels: sides chosen again
  }

  function renderPoints() {
    const pts = places;
    if (pointMarkers.length !== pts.length) return; // at startup before setupPoints: it draws them
    if (state.extra !== "none" || synoptic()) {
      // radar or satellite: places only help with orientation, no model values (on the 500 hPa chart
      // they are hidden, see body.synoptic-mode .pt in style.css)
      pts.forEach((p, i) => {
        const el = pointMarkers[i].getElement();
        if (el) {
          el.querySelector(".pt-val").textContent = p.name; // on the map the name instead of the value
          const n = el.querySelector(".pt-num");
          n.textContent = "";
          n.style.background = "";
          el.classList.remove("pt-dark");
        }
        const pv = pointRows[i].querySelector(".pt-v");
        if (pv) pv.textContent = "";
        const n = pointRows[i].querySelector(".pt-num");
        n.textContent = state.ranking ? String(i + 1) : "";
        n.style.background = "";
        n.classList.remove("pt-dark");
        pointMarkers[i].setZIndexOffset(0);
      });
      ui.points.append(...pointRows); // in the order they were added, without ranking
      pointOrder = pts.map((_, i) => i);
      closePlacePop();
      placePointLabels();
      renderRadarPoints();
      return;
    }
    const dec = variable().decimals;
    const color = colorizer(variable().scale);
    const values = [];
    pts.forEach((p, i) => {
      const v = current ? valueAt(current, p.lat, p.lon) : null;
      const text = v == null ? "" : v.toFixed(dec); // without a value no dashes: the label is hidden
      const c = v == null ? null : color(v);
      const el = pointMarkers[i].getElement();
      if (el) {
        // on the map with the symbol attached (2575m, 8.2°C): compact but unambiguous
        el.querySelector(".pt-val").textContent =
          v == null ? text : `${text}${current.units}`;
        el.querySelector(".pt-num").style.background = c
          ? `rgb(${c.join(",")})`
          : "";
        el.classList.toggle(
          "pt-dark",
          !!c && c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114 < 140,
        );
      }
      const pv = pointRows[i].querySelector(".pt-v"); // when editing, the delete button is in its place
      if (pv) pv.textContent = v == null ? "" : `${text} ${current.units}`;
      const n = pointRows[i].querySelector(".pt-num");
      n.style.background = c ? `rgb(${c.join(",")})` : "";
      n.classList.toggle(
        "pt-dark",
        !!c && c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114 < 140,
      );
      values[i] = v;
    });
    // ranking: from the highest value; ties get the same position (1, 2, 2, 4), the "—" at the end without a number.
    // The rounded values as shown are compared, so two "2.4" have the same position.
    const shown = values.map((v) =>
      v == null ? null : Number(v.toFixed(dec)),
    );
    // direction from the field: "desc" = highest first (precipitation), "asc" = lowest first (temperature)
    const sign = variable().rank === "asc" ? -1 : 1;
    const key = (i) => (shown[i] == null ? -Infinity : sign * shown[i]);
    const order = pts.map((_, i) => i).sort((a, b) => key(b) - key(a) || a - b);
    // all with the same value (e.g. 0.0 mm everywhere): no ranking, every place would be "1"
    const known = shown.filter((v) => v != null);
    const flat = known.length > 1 && known.every((v) => v === known[0]);
    let rank = 0;
    order.forEach((i, pos) => {
      if (shown[i] == null || flat) rank = null;
      else if (pos === 0 || shown[i] !== shown[order[pos - 1]]) rank = pos + 1;
      // switched off in Settings: empty circles, the list stays sorted by value
      const label = rank == null || !state.ranking ? "" : String(rank);
      pointRows[i].querySelector(".pt-num").textContent = label;
      const el = pointMarkers[i].getElement();
      if (el) el.querySelector(".pt-num").textContent = label;
      // the top-ranked above the others if the markers touch
      pointMarkers[i].setZIndexOffset((order.length - pos) * 10);
    });
    ui.points.append(...order.map((i) => pointRows[i]));
    pointOrder = order;
    placePointLabels();
    renderPlacePop();
  }

  // ---------- place popup (click on the circle or on the list row): name, values, ranking, time.
  // Only one at a time; above the circle, below if there is no room above, always inside the window.
  const pop = document.createElement("div");
  pop.className = "pt-pop";
  pop.hidden = true;
  pop.setAttribute("role", "dialog");
  document.body.append(pop);
  let popIdx = null;
  const detailFields = new Map(); // detail fields already downloaded (null = not available)
  const POP_MARGIN = 8; // minimum distance from the window edges
  const POP_GAP = 16; // distance from the circle centre to the arrow tip

  // clicking a place always opens the same popup with the values (on the 500 hPa chart too); from there the time chart
  // and the model comparison (in the Ensemble layer a place opens the spaghetti instead)
  // phone in landscape: places and point menu are tapped as in portrait (to open the charts; if they
  // look bad you rotate the phone); no value tooltip on tap
  const landscapeView = () =>
    document.body.classList.contains("landscape-view");
  function openPlacePop(idx) {
    if (live.on) return;
    if (synoptic()) return; // on the 500 hPa chart places are not shown
    if (state.extra === "ens") {
      openEnsemble(places[idx]); // ensemble mode: straight to the spaghetti
      return;
    }
    if (state.extra !== "none") return; // with radar or satellite the model values popup is not needed
    popIdx = idx;
    ui.probe.hidden = true;
    renderPlacePop();
  }
  function closePlacePop() {
    popIdx = null;
    pop.hidden = true;
    markPoppedPoint();
  }
  // the place's white label is hidden while the popup is open (same value, it would be a duplicate)
  function markPoppedPoint() {
    pointMarkers.forEach((m, i) =>
      m.getElement()?.classList.toggle("pt-popped", i === popIdx),
    );
  }

  // short name for the second tooltip line
  const SHORT = { z850: "quota 850" };
  /** Extra fields of the field shown (`details`, e.g. the height of 850 hPa on the T850 map): in the
   *  place popup and in the second tooltip line; downloaded with the time shown and kept in detailFields. */
  const extras = () => variable()?.details || [];
  const extraKey = (d) => `${state.model}|${state.run}|${d.var}|${state.step}`;
  function loadExtras() {
    for (const d of extras()) {
      const key = extraKey(d);
      if (detailFields.has(key)) continue;
      detailFields.set(key, undefined); // arriving
      const step = state.step;
      getField(step, "value", { ...ctxNow(), var: d.var })
        .catch(() => null)
        .then((f) => {
          detailFields.set(key, f);
          if (popIdx != null && state.step === step) renderPlacePop();
        });
    }
  }
  /** Formatted value of an extra field at the point: undefined = still arriving, null = not available. */
  function extraValue(d, lat, lon) {
    const f = detailFields.get(extraKey(d));
    if (f === undefined) return undefined;
    const x = f ? valueAt(f, lat, lon) : null;
    if (x == null) return null;
    const dec = meta.variables.find((y) => y.id === d.var)?.decimals ?? 0;
    return `${x.toFixed(dec)} ${f.units}`;
  }

  function renderPlacePop() {
    const p = places[popIdx];
    if (popIdx == null || !p || !meta || !variable()) {
      closePlacePop();
      return;
    }
    const v = variable();
    const esc = (t) =>
      String(t).replace(
        /[&<>"]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
      );
    const val = current ? valueAt(current, p.lat, p.lon) : null;
    const modeLabel = modePhrase() ? ` ${modePhrase()}` : "";
    const rows = [
      [
        `${baseLabel()}${modeLabel}`,
        val == null ? "—" : `${val.toFixed(v.decimals)} ${current.units}`,
      ],
    ];
    if (v.contour_field && currentContour) {
      const z = valueAt(currentContour, p.lat, p.lon);
      rows.push([
        contourName(),
        z == null ? "—" : `${Math.round(z)} ${currentContour.units}`,
      ]);
    }
    if (current?.u) {
      const d = windDirAt(current, p.lat, p.lon);
      rows.push(["Direzione", d == null ? "—" : `da ${d.name} (${d.deg}°)`]);
    }
    // extra fields (on the T850 map the height of the 850 hPa surface)
    loadExtras();
    for (const d of extras()) {
      const x = extraValue(d, p.lat, p.lon);
      rows.push([d.label, x === undefined ? "…" : (x ?? "—")]);
    }
    const foot = state.run && state.step != null ? fmtShown() : "";
    pop.innerHTML =
      `<div class="pt-pop-head"><strong>${esc(p.name)}</strong>` +
      `<button type="button" class="pt-pop-close" aria-label="Chiudi"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></div>` +
      rows
        .filter(([, x]) => x !== "—")
        .map(
          ([k, x]) =>
            `<div class="pt-pop-row"><span>${esc(k)}</span><b>${esc(x)}</b></div>`,
        )
        .join("") + // without a value the row is not there
      (foot ? `<div class="pt-pop-foot">${esc(foot)}</div>` : "") +
      // side-by-side buttons: time chart and model comparison (the spaghetti have their own Extra layer)
      (meta.series
        ? '<div class="pt-pop-btns">' +
          (state.run
            ? '<button type="button" class="pt-pop-chart" title="Meteogramma">Meteogramma</button>'
            : "") +
          (meta.series
            ? '<button type="button" class="pt-pop-chart pt-pop-multi" title="Precipitazione e temperatura a 850 hPa di tutti i modelli">Multimodel</button>'
            : "") +
          "</div>"
        : "") +
      `<i class="pt-pop-arrow"></i>`;
    pop.querySelector(".pt-pop-close").addEventListener("click", closePlacePop);
    pop
      .querySelector(".pt-pop-multi")
      ?.addEventListener("click", () =>
        openChart(p, { multi: "tp", ...savedMulti() }),
      );
    pop
      .querySelector(".pt-pop-chart:not(.pt-pop-multi)")
      ?.addEventListener("click", () => openChart(p));
    pop.hidden = false;
    markPoppedPoint();
    placePlacePop();
  }

  /** Position: centred on the point, above (or below), shifted sideways as much as needed to stay in the window. */
  function placePlacePop() {
    if (popIdx == null || pop.hidden) return;
    const p = places[popIdx];
    if (!p) {
      closePlacePop();
      return;
    }
    const mr = map.getContainer().getBoundingClientRect();
    const c = map.latLngToContainerPoint([p.lat, p.lon]);
    const x = mr.left + c.x,
      y = mr.top + c.y;
    const W = window.innerWidth,
      H = window.innerHeight;
    // point outside the window: no popup hanging in mid-air
    if (x < 0 || x > W || y < 0 || y > H) {
      pop.style.visibility = "hidden";
      return;
    }
    pop.style.visibility = "";
    const w = pop.offsetWidth,
      h = pop.offsetHeight;
    const below =
      y - POP_GAP - h < POP_MARGIN && y + POP_GAP + h <= H - POP_MARGIN;
    let top = below ? y + POP_GAP : y - POP_GAP - h;
    top = Math.min(Math.max(top, POP_MARGIN), H - POP_MARGIN - h);
    const left = Math.min(
      Math.max(x - w / 2, POP_MARGIN),
      Math.max(POP_MARGIN, W - POP_MARGIN - w),
    );
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    pop.classList.toggle("below", below);
    // the arrow stays on the point even when the popup is shifted sideways
    pop.querySelector(".pt-pop-arrow").style.left =
      `${Math.min(Math.max(x - left, 12), w - 12)}px`;
  }
  map.on("move zoom", placePlacePop);
  map.on("click", closePlacePop);
  window.addEventListener("resize", placePlacePop);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closePlacePop();
  });

  // ---------- position of the place labels: on the right if there is room, otherwise left, above or below;
  // if no side is free the value is hidden (the number stays; the value is in the list and the tooltip).
  // Chosen in ranking order: the first ones have precedence.
  let pointOrder = [];
  const PT_SIDES = ["right", "left", "above", "below"];
  const PT_R = 12; // circle radius (with the border)
  const PT_GAP = 18; // label distance from the centre (as in the CSS: 29px from the edge of the 22px marker)
  function placePointLabels() {
    const overlaps = (a, b) =>
      a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
    const items = pointMarkers.map((m) => {
      const el = m.getElement();
      if (!el) return null;
      el.classList.remove("pt-noval"); // to be measured the label must be visible
      const c = map.latLngToContainerPoint(m.getLatLng());
      const val = el.querySelector(".pt-val");
      return { el, c, w: val.offsetWidth, h: val.offsetHeight };
    });
    // obstacles: all circles, then one by one the labels already placed
    const taken = items.filter(Boolean).map(({ c }) => ({
      x1: c.x - PT_R,
      x2: c.x + PT_R,
      y1: c.y - PT_R,
      y2: c.y + PT_R,
    }));
    const order =
      pointOrder.length === items.length ? pointOrder : items.map((_, i) => i);
    for (const i of order) {
      const it = items[i];
      if (!it) continue;
      const { c, w, h } = it;
      const box = {
        right: {
          x1: c.x + PT_GAP,
          x2: c.x + PT_GAP + w,
          y1: c.y - h / 2,
          y2: c.y + h / 2,
        },
        left: {
          x1: c.x - PT_GAP - w,
          x2: c.x - PT_GAP,
          y1: c.y - h / 2,
          y2: c.y + h / 2,
        },
        above: {
          x1: c.x - w / 2,
          x2: c.x + w / 2,
          y1: c.y - PT_GAP - h,
          y2: c.y - PT_GAP,
        },
        below: {
          x1: c.x - w / 2,
          x2: c.x + w / 2,
          y1: c.y + PT_GAP,
          y2: c.y + PT_GAP + h,
        },
      };
      const side = PT_SIDES.find(
        (k) => !taken.some((t) => overlaps(box[k], t)),
      );
      for (const k of PT_SIDES)
        it.el.classList.toggle(`pt-${k}`, k === (side || "right"));
      it.el.classList.toggle("pt-noval", !side);
      if (side) taken.push(box[side]);
    }
  }
  map.on("zoomend", placePointLabels);

  // ---------- sharing: image of the map being viewed
  const shareUi = {
    btn: $("share"),
    toast: $("share-toast"),
    dialog: $("share-dialog"),
    canvas: $("share-canvas"),
    send: $("share-send"),
    download: $("share-download"),
    close: $("share-close"),
    zoomIn: $("share-zoom-in"),
    zoomOut: $("share-zoom-out"),
    ratio: $("share-ratio"),
    points: $("share-points"),
    pointsRow: $("share-points-row"),
    table: $("share-table"),
    tableRow: $("share-table-row"),
  };
  // places in the image: decided in the share dialog (the choice stays for the next openings)
  const sharePointsKey = () => (state.extra === "none" ? "sharePoints" : "sharePointsExtra");
  shareUi.points.addEventListener("change", () => {
    state[sharePointsKey()] = shareUi.points.checked;
    saveSettings();
    scheduleRender();
  });
  // table with the places' values: off until chosen, then remembered on the device
  shareUi.table.addEventListener("change", () => {
    state.shareTable = shareUi.table.checked;
    saveSettings();
    scheduleRender();
  });
  let shareFile = null;

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  const FONT = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";

  /** Splits a text into lines that fit in `maxWidth` (with the font already set on ctx). */
  function wrapLines(ctx, text, maxWidth) {
    const words = text.split(" ");
    const lines = [];
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (line && ctx.measureText(test).width > maxWidth) {
        lines.push(line);
        line = w;
      } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }

  // Shared image: the visible map is captured and in the modal the crop is chosen, a frame
  // with fixed proportions over the whole area (veiled outside). Header, points, legend and credits are
  // drawn over the crop at a fixed size and are already visible inside the frame.
  const RATIOS = {
    "4:3": [1600, 1200],
    "1:1": [1200, 1200],
    "16:9": [1600, 900],
    // Instagram story: full screen on the phone. The map shows in the middle, header and legend sit in opaque bands
    // above and below it (drawStoryDecor), clear of the parts Instagram covers with its own buttons
    story: [1080, 1920],
  };
  // "Full": the proportions of all the space available for the frame (the whole map on screen, minus the dialog's
  // bars), updated at every layout. Short side 1200 px like 1:1, so header and legend fit; long side at most 2400
  // (very wide or tall windows: the short side shrinks instead, the proportions stay those of the space).
  let fullAspect = 4 / 3;
  const SHARE_FORMATS = ["full", ...Object.keys(RATIOS)];
  const FORMAT_NAMES = { full: "Full", story: "Storia" };
  // Lucide "instagram" (ISC)
  const STORY_ICON =
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/></svg>';
  function dims(r) {
    if (r !== "full") return RATIOS[r];
    const a = Math.min(4, Math.max(0.25, fullAspect));
    const long = Math.min(2400, 1200 * Math.max(a, 1 / a));
    return a >= 1
      ? [Math.round(long), Math.round(long / a)]
      : [Math.round(long * a), Math.round(long)];
  }
  const PT_SCALE = 1.5; // size of markers and values in the image relative to the screen
  // over the live map the image is the frame enlarged (on a phone ~3×, 360 → 1200 px): places and the shared point
  // follow it, but at most twice their screen size (bigger they covered the map)
  const LIVE_PT_MAX = 2;
  const FRAME_PAD = 16; // margin around the fixed frame in the modal
  const outCanvas = document.createElement("canvas"); // final image

  /** Visible map in a canvas (at 2–3× to allow zooming) and points in screen coordinates. */
  function snapshotMap() {
    const cr = map.getContainer().getBoundingClientRect();
    const W = cr.width;
    const H = cr.height;
    const scale = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    const drawImg = (img, alpha = 1) => {
      if (!img.complete || !img.naturalWidth) return;
      const r = img.getBoundingClientRect();
      if (
        r.right < cr.left ||
        r.left > cr.right ||
        r.bottom < cr.top ||
        r.top > cr.bottom
      )
        return;
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, r.left - cr.left, r.top - cr.top, r.width, r.height);
      ctx.globalAlpha = 1;
    };
    const drawTiles = (pane) => {
      const levels = [...pane.querySelectorAll(".leaflet-tile-container")].sort(
        (a, b) => (+a.style.zIndex || 0) - (+b.style.zIndex || 0),
      );
      for (const lvl of levels)
        for (const img of lvl.querySelectorAll("img.leaflet-tile-loaded"))
          drawImg(img);
    };
    drawTiles(map.getPane("tilePane"));
    if (glBase && glShot) {
      // Mapbox basemap with colours, borders and names: the copy made by glCapture
      const r = glBase.getCanvas().getBoundingClientRect();
      ctx.drawImage(
        glShot,
        r.left - cr.left,
        r.top - cr.top,
        r.width,
        r.height,
      );
    }
    if (overlay?.getElement() && state.extra === "none") {
      ctx.imageSmoothingEnabled = !crispNow();
      drawImg(overlay.getElement(), colorsOpacity());
      ctx.imageSmoothingEnabled = true;
    }
    if (extraCfg()) {
      // radar or satellite above the map, as in the page
      ctx.globalAlpha = extraCfg().opacity;
      const shown = radarFrames[radarIdx]?.layer.getElement?.();
      if (shown) drawImg(shown, extraCfg().opacity);
      ctx.globalAlpha = 1;
    }
    // isotherms: the lines canvas and the labels (text with a white halo, as on screen)
    const bordersCanvas = map.getPane("borders").querySelector("canvas");
    if (bordersCanvas && bordersOn() && !glBase) {
      // with Mapbox the borders are already in its canvas
      const r = bordersCanvas.getBoundingClientRect();
      ctx.globalAlpha = bordersOpacity(); // as in the page
      ctx.drawImage(
        bordersCanvas,
        r.left - cr.left,
        r.top - cr.top,
        r.width,
        r.height,
      );
      ctx.globalAlpha = 1;
    }
    // synoptic chart: coastlines and countries are our own lines with Mapbox too (see styleSynBorders)
    const synCanvas = map.getPane("synBorders").querySelector("canvas");
    if (synCanvas && synoptic()) {
      const r = synCanvas.getBoundingClientRect();
      ctx.globalAlpha = bordersOpacity();
      ctx.drawImage(
        synCanvas,
        r.left - cr.left,
        r.top - cr.top,
        r.width,
        r.height,
      );
      ctx.globalAlpha = 1;
    }
    if (hatchShown && state.extra === "none") {
      // snow hatching, like the page (in screen pixels)
      const r = hatchCanvas.getBoundingClientRect();
      ctx.globalAlpha = +hatchCanvas.style.opacity || 1;
      ctx.drawImage(hatchCanvas, r.left - cr.left, r.top - cr.top, r.width, r.height);
      ctx.globalAlpha = 1;
    }
    const arrowsCanvas = map.getPane("arrows").querySelector("canvas");
    if (
      arrowsCanvas &&
      (current?.u || currentArrows) &&
      state.extra === "none"
    ) {
      const r = arrowsCanvas.getBoundingClientRect();
      ctx.drawImage(
        arrowsCanvas,
        r.left - cr.left,
        r.top - cr.top,
        r.width,
        r.height,
      );
    }
    const isoCanvas = map.getPane("contours").querySelector("canvas");
    if (isoCanvas && isoData.length && state.extra === "none") {
      const r = isoCanvas.getBoundingClientRect();
      ctx.drawImage(
        isoCanvas,
        r.left - cr.left,
        r.top - cr.top,
        r.width,
        r.height,
      );
    }
    for (const el of map
      .getPane("contourLabels")
      .querySelectorAll(".iso-lbl span")) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const x = r.left - cr.left + r.width / 2,
        y = r.top - cr.top + r.height / 2;
      ctx.lineWidth = 3;
      // black shadow under the white labels of the synoptic chart, light halo under the dark ones
      ctx.strokeStyle = synoptic()
        ? "rgba(0,0,0,0.9)"
        : "rgba(255,255,255,0.9)";
      ctx.lineJoin = "round";
      ctx.strokeText(el.textContent, x, y);
      ctx.fillStyle = cs.color;
      ctx.fillText(el.textContent, x, y);
    }
    // points: circle centre and position of the value relative to the centre (as on screen)
    const points = [];
    for (const m of synoptic() ? [] : pointMarkers) {
      const el = m.getElement();
      if (!el) continue;
      const num = el.querySelector(".pt-num");
      const val = el.querySelector(".pt-val");
      const nr = num.getBoundingClientRect();
      const vr = val.getBoundingClientRect();
      const hidden =
        el.classList.contains("pt-noval") || el.classList.contains("pt-popped");
      const x = nr.left - cr.left + nr.width / 2;
      const y = nr.top - cr.top + nr.height / 2;
      const cs = getComputedStyle(num);
      points.push({
        side: PT_SIDES.find((k) => el.classList.contains(`pt-${k}`)) || "right",
        x,
        y,
        num: num.textContent,
        val: hidden ? "" : val.textContent,
        bg: cs.backgroundColor || "#fff",
        fg: cs.color,
        dx: vr.left - cr.left - x,
        dy: vr.top - cr.top - y,
        w: vr.width,
        h: vr.height,
      });
    }
    return { canvas, W, H, scale, points };
  }

  /** Image texts and file name, computed once on opening. */
  function shareTexts() {
    const v = variable();
    const s = state.step;
    const valid = new Date(runDate(state.run).getTime() + s * 3600e3);
    const modeText =
      state.mode === "interval"
        ? ` in ${intervalHours(s)}h (+${s - intervalHours(s)}h → +${s}h)`
        : state.mode === "total"
          ? " totale"
          : "";
    const runText =
      state.model === "mean"
        ? `${cycle(state.run)} ${fmtRunDay(state.run)}`
        : `corsa ${cycle(state.run)} ${fmtRunDay(state.run)}`;
    const baseAttr = glBase
      ? "Mappa © Mapbox, dati © OpenStreetMap contributors"
      : map.hasLayer(bases.topo)
        ? "Mappa © Thunderforest, dati © OpenStreetMap contributors"
        : "Mappa © OpenStreetMap contributors";
    if (extraCfg()) {
      // radar or satellite: the image is of the extra layer (time of the image shown), with its legend
      const cfg = extraCfg(),
        f = radarFrames[radarIdx];
      const t = f ? new Date(f.time) : new Date();
      const v =
        state.extra === "radar"
          ? {
              units: "mm/h",
              scale: {
                thresholds: RADAR_CLASSES.map(([x]) => x),
                colors: RADAR_CLASSES.map(([, c]) => c),
                transparent_below: RADAR_CLASSES[0][0],
              },
            }
          : state.extra === "vis"
            ? {
                units: "Colori naturali · zone illuminate dal Sole",
                scale: { thresholds: [], colors: [] },
              }
            : {
                units: "Nubi",
                scale: {
                  continuous: true,
                  thresholds: ["basse", "medie", "alte", "temporali", ""],
                  colors: SAT_SHADES,
                },
              };
      return {
        v,
        title: cfg.shareTitle,
        sub: `${cfg.shareSub} · ${fmtLocal(t)}`,
        attr: `${baseAttr} · ${cfg.credit} · ${location.host}${location.pathname}`,
        name: `weathermaps-${state.extra}-${t.toISOString().slice(0, 16).replace(/[-:T]/g, "")}.jpg`,
      };
    }
    return {
      v,
      title: `${modelLabel()} · ${runText}`,
      sub: `${baseLabel()}${modeText} (${v.units})${isoNote()} · +${s}h · ${fmtShown(s)}`,
      // OpenStreetMap attribution is mandatory on images too
      attr: `${baseAttr} · Dati: NOAA, ECMWF, ItaliaMeteo, CIMA, LaMMA, DWD, Météo-France, MeteoSvizzera · ${location.host}${location.pathname}`,
      name: `weathermaps-${state.model}-${state.var}-${state.run}-${String(s).padStart(3, "0")}.jpg`,
    };
  }

  // crop in coordinates of the captured map (screen px); the height follows the proportions
  // touched = the user has already moved or resized the frame (the GPS position no longer moves it)
  const crop = {
    snap: null,
    texts: null,
    ratio: "4:3",
    x: 0,
    y: 0,
    w: 0,
    touched: false,
  };
  const ratioOf = () => dims(crop.ratio)[0] / dims(crop.ratio)[1];
  const cropH = () => crop.w / ratioOf();
  const maxCropW = () => Math.min(crop.snap.W, crop.snap.H * ratioOf());
  const clampW = (w) => Math.min(maxCropW(), w);

  function clampCrop() {
    crop.w = clampW(crop.w);
    crop.x = Math.min(Math.max(crop.x, 0), crop.snap.W - crop.w);
    crop.y = Math.min(Math.max(crop.y, 0), crop.snap.H - cropH());
  }

  function setRatio(r) {
    const cx = crop.x + crop.w / 2;
    const cy = crop.y + cropH() / 2;
    crop.ratio = r;
    [outCanvas.width, outCanvas.height] = dims(r);
    // buttons first: the frame is computed from the space left above them
    shareUi.ratio.replaceChildren(
      ...SHARE_FORMATS.map((k) => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = FORMAT_NAMES[k] || k;
        if (k === "full") b.title = "Tutto lo spazio disponibile";
        if (k === "story") {
          b.classList.add("share-story");
          b.insertAdjacentHTML("afterbegin", STORY_ICON);
          b.title = "Storia Instagram: verticale a tutto schermo (1080×1920)";
          b.setAttribute("aria-label", "Storia Instagram");
        }
        b.setAttribute("aria-pressed", String(k === crop.ratio));
        b.addEventListener("click", () => {
          state.shareRatio = k; // kept for the next openings
          saveSettings();
          setRatio(k);
        });
        return b;
      }),
    );
    if (live.on)
      liveLayout(); // the frame follows the proportions; the crop is taken from it at capture time
    else {
      if (shareUi.dialog.open) layoutView();
      crop.w = clampW(crop.w);
      crop.x = cx - crop.w / 2;
      crop.y = cy - cropH() / 2;
      clampCrop();
    }
    scheduleRender();
  }

  /** Final image: map crop + points + header + legend and credits. */
  function renderOut() {
    const [OW, OH] = dims(crop.ratio);
    const ctx = outCanvas.getContext("2d");
    const { snap, texts } = crop;
    const s = OW / crop.w; // image px per map px
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(
      snap.canvas,
      crop.x * snap.scale,
      crop.y * snap.scale,
      crop.w * snap.scale,
      cropH() * snap.scale,
      0,
      0,
      OW,
      OH,
    );

    // points: over the live map as large as on screen, in proportion (what the frame shows is what the image has);
    // in the fixed 500 hPa framing at a fixed size
    const k = live.on ? Math.min(s, LIVE_PT_MAX) : PT_SCALE;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // with radar and satellite places have the name instead of the value (as on the map)
    // sharing a point from the map menu shows only that one, never the places
    for (const p of shareUi.points.checked && !snap.pin ? snap.points : []) {
      const px = (p.x - crop.x) * s;
      const py = (p.y - crop.y) * s;
      if (px < -40 || px > OW + 40 || py < -40 || py > OH + 40) continue;
      const vx = px + p.dx * k;
      const vy = py + p.dy * k;
      if (p.val) {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        roundRect(ctx, vx, vy + 1.5, p.w * k, p.h * k, 5);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        roundRect(ctx, vx, vy, p.w * k, p.h * k, 5);
        ctx.fill();
        // small triangle pointing at the circle (as on screen)
        const t = 5 * k,
          w = p.w * k,
          h = p.h * k;
        const tri = {
          right: [
            [vx, vy + h / 2 - t],
            [vx - t, vy + h / 2],
            [vx, vy + h / 2 + t],
          ],
          left: [
            [vx + w, vy + h / 2 - t],
            [vx + w + t, vy + h / 2],
            [vx + w, vy + h / 2 + t],
          ],
          above: [
            [vx + w / 2 - t, vy + h],
            [vx + w / 2, vy + h + t],
            [vx + w / 2 + t, vy + h],
          ],
          below: [
            [vx + w / 2 - t, vy],
            [vx + w / 2, vy - t],
            [vx + w / 2 + t, vy],
          ],
        }[p.side];
        ctx.beginPath();
        ctx.moveTo(...tri[0]);
        ctx.lineTo(...tri[1]);
        ctx.lineTo(...tri[2]);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#1d2330";
        ctx.font = `600 ${11 * k}px ${FONT}`;
        ctx.fillText(p.val, vx + (p.w * k) / 2, vy + (p.h * k) / 2 + 1);
      }
      ctx.beginPath();
      ctx.arc(px, py, 11 * k, 0, Math.PI * 2);
      ctx.fillStyle = p.bg;
      ctx.fill();
      ctx.lineWidth = 2 * k;
      ctx.strokeStyle = "#1d2330";
      ctx.stroke();
      ctx.fillStyle = p.fg;
      ctx.font = `700 ${12 * k}px ${FONT}`;
      ctx.fillText(p.num, px, py + 1);
    }

    // point chosen from the map menu: marker and, above it, the value (outside the frame it is not drawn)
    if (snap.pin) {
      const k = live.on ? Math.min(s, LIVE_PT_MAX) : PT_SCALE,
        px = (snap.pin.x - crop.x) * s,
        py = (snap.pin.y - crop.y) * s;
      if (px >= 0 && px <= OW && py >= 0 && py <= OH) {
        if (crop.pinText) {
          // as large as the header subtitle (22px): the image is 1600px wide and is viewed scaled down
          ctx.font = `650 ${15 * k}px ${FONT}`;
          const bw = ctx.measureText(crop.pinText).width + 22 * k,
            bh = 30 * k,
            t = 7 * k;
          const bx = Math.min(Math.max(px - bw / 2, 6), OW - bw - 6);
          const below = py - 14 * k - t - bh < 6; // too high: the label goes below
          const by = below ? py + 14 * k + t : py - 14 * k - t - bh;
          ctx.fillStyle = "rgba(0,0,0,0.25)";
          roundRect(ctx, bx, by + 3, bw, bh, 7 * k);
          ctx.fill();
          ctx.fillStyle = "#1d2330";
          roundRect(ctx, bx, by, bw, bh, 7 * k);
          ctx.fill();
          ctx.beginPath();
          const ty = below ? by : by + bh;
          ctx.moveTo(px - t, ty);
          ctx.lineTo(px, below ? ty - t : ty + t);
          ctx.lineTo(px + t, ty);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(crop.pinText, bx + bw / 2, by + bh / 2 + 1);
        }
        // as on the map: white centre, dark ring and white halo (visible on any colour)
        ctx.beginPath();
        ctx.arc(px, py, 11 * k, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 9 * k, 0, Math.PI * 2);
        ctx.fillStyle = "#1d2330";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 4.5 * k, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
      }
    }

    drawDecor(ctx, OW, OH, texts);
  }

  /** Rows of the places table: the places shown in the list (open folder or top level) that have a value, in ranking
   *  order, with the circle they have on the map. None with an extra layer, on the synoptic chart or for one point. */
  function tableRows() {
    if (state.extra !== "none" || synoptic() || crop.pinLL || !current) return [];
    const color = colorizer(variable().scale);
    const rows = [];
    for (const i of pointOrder) {
      const p = places[i];
      const v = p ? valueAt(current, p.lat, p.lon) : null;
      if (v == null) continue;
      const c = color(v);
      rows.push({
        num: pointMarkers[i]?.getElement()?.querySelector(".pt-num").textContent || "",
        name: p.name,
        val: `${v.toFixed(variable().decimals)} ${current.units}`,
        bg: c ? `rgb(${c.join(",")})` : "#fff",
        fg: c && c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114 < 140 ? "#fff" : "#1d2330",
      });
    }
    return rows;
  }

  /** Text with tabular figures (every digit as wide as the widest), which the canvas has no setting for: returns its
   *  width and, with `right`, draws it ending there. */
  function tabular(ctx, text, right, y) {
    const cell = Math.max(...[..."0123456789"].map((d) => ctx.measureText(d).width));
    const parts = text.match(/\d|\D+/g) || []; // digits one by one, the rest (sign, point, unit) as it is
    const widths = parts.map((c) => (/\d/.test(c) ? cell : ctx.measureText(c).width));
    const total = widths.reduce((a, b) => a + b, 0);
    if (right != null) {
      ctx.textAlign = "center";
      let x = right - total;
      parts.forEach((c, i) => {
        ctx.fillText(c, x + widths[i] / 2, y);
        x += widths[i];
      });
    }
    return total;
  }

  /** Table with name and value of the places, bottom right over the map, between `top` and `bottom` (image px).
   *  Many places: a second column if it fits, then "e altre N". `z`: text scale. */
  function drawTable(ctx, OW, top, bottom, margin, z) {
    if (!shareUi.table.checked) return;
    const all = tableRows();
    if (!all.length) return;
    const RH = 22 * z,
      PAD = 7 * z,
      R = 8 * z,
      GAP = 12 * z, // between name and value
      COL = 18 * z, // between the columns
      DOT = 2 * R + 6 * z; // circle and space before the name
    const nameFont = `500 ${16 * z}px ${FONT}`,
      valFont = `700 ${16 * z}px ${FONT}`;
    // at most 60% of the map's height, so the map stays readable
    const perCol = Math.max(1, Math.floor(((bottom - top) * 0.6 - 2 * PAD) / RH));
    ctx.font = nameFont;
    const cut = (t) => {
      const max = 195 * z;
      if (ctx.measureText(t).width <= max) return t;
      const ch = [...t];
      while (ch.length && ctx.measureText(`${ch.join("")}…`).width > max) ch.pop();
      return `${ch.join("").trimEnd()}…`;
    };
    const names = all.map((r) => cut(r.name));
    const nameW = Math.max(...names.map((t) => ctx.measureText(t).width));
    ctx.font = valFont;
    const valW = Math.max(...all.map((r) => tabular(ctx, r.val)));
    const colW = DOT + nameW + GAP + valW;
    const cols =
      all.length > perCol && 2 * colW + COL + 2 * PAD <= OW * 0.75 ? 2 : 1;
    const room = perCol * cols;
    const n = all.length > room ? room - 1 : all.length; // the last cell says how many are missing
    const lines = Math.ceil(Math.min(all.length, room) / cols);
    const w = cols * colW + (cols - 1) * COL + 2 * PAD,
      h = lines * RH + 2 * PAD;
    const x0 = OW - margin - w,
      y0 = bottom - margin - h;
    ctx.fillStyle = "#ffffff"; // opaque: the map's circles and values must not show through the rows
    roundRect(ctx, x0, y0, w, h, 8 * z);
    ctx.fill();
    ctx.textBaseline = "middle";
    for (let i = 0; i < Math.min(all.length, room); i++) {
      const x = x0 + PAD + Math.floor(i / lines) * (colW + COL),
        y = y0 + PAD + (i % lines) * RH + RH / 2;
      const nx = x + DOT;
      ctx.textAlign = "left";
      if (i >= n) {
        ctx.font = nameFont;
        ctx.fillStyle = "#5d6677";
        ctx.fillText(`e altre ${all.length - n}`, nx, y + 1);
        break;
      }
      const r = all[i];
      ctx.beginPath();
      ctx.arc(x + R, y, R, 0, Math.PI * 2);
      ctx.fillStyle = r.bg;
      ctx.fill();
      ctx.lineWidth = 1.2 * z;
      ctx.strokeStyle = "#1d2330";
      ctx.stroke();
      ctx.font = nameFont;
      ctx.fillStyle = "#1d2330";
      ctx.fillText(names[i], nx, y + 1);
      ctx.font = valFont;
      tabular(ctx, r.val, x + colW, y + 1);
      ctx.font = `700 ${10 * z}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.fillStyle = r.fg;
      ctx.fillText(r.num, x + R, y + 1);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  /** Header (model, run, field, time), legend and credits over the image: in the final image and, over the live map,
   *  in the share frame's preview. */
  function drawDecor(ctx, OW, OH, texts) {
    if (crop.ratio === "story") return drawStoryDecor(ctx, OW, OH, texts);
    // header top left: flag, model and run, field and time
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    // model flag (already loaded, see loadFlag); with radar or satellite the image is not the model's: none
    const flag = state.extra === "none" ? crop.flag : null;
    const fh = 26,
      fw = flag
        ? Math.round(fh * (flag.naturalWidth / flag.naturalHeight || 4 / 3))
        : 0;
    const fx = flag ? fw + 12 : 0; // space taken by the flag before the title
    ctx.font = `700 30px ${FONT}`;
    const tw = ctx.measureText(texts.title).width + fx;
    ctx.font = `500 22px ${FONT}`;
    const sw = ctx.measureText(texts.sub).width;
    const hw = Math.min(OW - 48, Math.max(tw, sw) + 40);
    ctx.fillStyle = "rgba(255,255,255,0.93)";
    roundRect(ctx, 24, 24, hw, 94, 14);
    ctx.fill();
    if (flag) {
      ctx.drawImage(flag, 44, 42, fw, fh);
      if (flag.dataset.border) {
        // flags: thin grey border as in the select (white does not get lost in the background)
        ctx.strokeStyle = "rgba(29,35,48,0.25)";
        ctx.lineWidth = 1;
        ctx.strokeRect(44.5, 42.5, fw - 1, fh - 1);
      }
    }
    ctx.fillStyle = "#1d2330";
    ctx.font = `700 30px ${FONT}`;
    ctx.fillText(texts.title, 44 + fx, 66, hw - 40 - fx);
    ctx.fillStyle = "#3d4656";
    ctx.font = `500 22px ${FONT}`;
    ctx.fillText(texts.sub, 44, 100, hw - 40);

    // bottom band: legend and credits
    const BAND = 86;
    ctx.fillStyle = "rgba(255,255,255,0.93)";
    ctx.fillRect(0, OH - BAND, OW, BAND);
    const { thresholds, colors } = texts.v.scale;
    ctx.fillStyle = "#3d4656";
    ctx.font = `600 16px ${FONT}`;
    ctx.fillText(texts.v.units, 24, OH - BAND + 30);
    const lx = 24 + ctx.measureText(texts.v.units).width + 14;
    const cont = !!texts.v.scale.continuous;
    const nseg = cont ? thresholds.length - 1 : thresholds.length;
    // the bar stops before "Realizzato da signalkuppe.com" (on the right on the same row)
    ctx.font = `700 15px ${FONT}`;
    let creditW = ctx.measureText("signalkuppe.com").width;
    ctx.font = `400 15px ${FONT}`;
    creditW += ctx.measureText("Realizzato da ").width;
    const cw = Math.min(64, (OW - lx - 24 - creditW - 32) / nseg);
    const ly = OH - BAND + 16;
    const every = thresholds.length > 14 ? 2 : 1; // as in the page legend
    ctx.font = `500 15px ${FONT}`;
    thresholds.forEach((t, i) => {
      if (i < nseg) {
        if (cont) {
          const g = ctx.createLinearGradient(
            lx + i * cw,
            0,
            lx + (i + 1) * cw,
            0,
          );
          g.addColorStop(0, colors[i]);
          g.addColorStop(1, colors[i + 1]);
          ctx.fillStyle = g;
        } else ctx.fillStyle = colors[i];
        ctx.fillRect(lx + i * cw, ly, cw + (cont ? 0.5 : 0), 16);
      }
      ctx.fillStyle = "#3d4656";
      ctx.textAlign =
        i === 0
          ? "left"
          : i === thresholds.length - 1 && cont
            ? "right"
            : "center";
      const skip =
        (i === 0 && !cont && texts.v.scale.transparent_below == null) ||
        i % every;
      // precipitation and radar start from 0, as in the page legend
      const zero = i === 0 && (t === 0.1 || texts.v.units === "mm/h");
      if (!skip)
        ctx.fillText(
          zero ? "0" : String(t).replace("-", "−"),
          lx + i * cw,
          ly + 36,
        );
    });
    // author bottom right, on the legend row (the bar reaches ~900 px at most)
    ctx.textAlign = "right";
    ctx.font = `700 15px ${FONT}`;
    ctx.fillStyle = "#1d2330";
    const site = "signalkuppe.com";
    ctx.fillText(site, OW - 24, ly + 13);
    const siteW = ctx.measureText(site).width;
    ctx.font = `400 15px ${FONT}`;
    ctx.fillStyle = "#5d6677";
    ctx.fillText("Realizzato da ", OW - 24 - siteW, ly + 13);
    ctx.textAlign = "left";
    ctx.font = `400 13px ${FONT}`;
    ctx.fillStyle = "#5d6677";
    ctx.fillText(texts.attr, 24, OH - 12, OW - 48);
    drawTable(ctx, OW, 118, OH - BAND, 24, 1); // under the header (24 + 94)
  }

  // Instagram story bands: Instagram covers ~250 px at the top (progress bar, profile) and ~250 px at the bottom
  // (reply bar) with its own buttons, so the texts sit on the map side of each band and the outer part stays empty
  const STORY_TOP = 360,
    STORY_BOTTOM = 400;
  /** Story layout: opaque band above the map with flag, title and time, band below with legend and credits. The map
   *  shows in between (1080×1160), centred in the frame. */
  function drawStoryDecor(ctx, OW, OH, texts) {
    const M = 56; // side margins
    const INK = "#1d2330",
      MUTED = "#3d4656",
      SOFT = "#5d6677";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, OW, STORY_TOP);
    ctx.fillRect(0, OH - STORY_BOTTOM, OW, STORY_BOTTOM);
    // thin line where the map starts and ends
    ctx.fillStyle = "rgba(29,35,48,0.12)";
    ctx.fillRect(0, STORY_TOP - 2, OW, 2);
    ctx.fillRect(0, OH - STORY_BOTTOM, OW, 2);

    // top band, from the map upwards: subtitle (up to 2 lines), then flag and title
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.font = `500 30px ${FONT}`;
    const sub = wrapLines(ctx, texts.sub, OW - 2 * M).slice(0, 2);
    let y = STORY_TOP - 36 - (sub.length - 1) * 40;
    ctx.fillStyle = MUTED;
    sub.forEach((l, i) => ctx.fillText(l, M, y + i * 40, OW - 2 * M));
    y -= 54;
    const flag = state.extra === "none" ? crop.flag : null;
    const fh = 34,
      fw = flag
        ? Math.round(fh * (flag.naturalWidth / flag.naturalHeight || 4 / 3))
        : 0;
    const fx = flag ? fw + 16 : 0;
    if (flag) {
      ctx.drawImage(flag, M, y - 30, fw, fh);
      if (flag.dataset.border) {
        ctx.strokeStyle = "rgba(29,35,48,0.25)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(M + 0.75, y - 29.25, fw - 1.5, fh - 1.5);
      }
    }
    ctx.fillStyle = INK;
    ctx.font = `700 42px ${FONT}`;
    ctx.fillText(texts.title, M + fx, y, OW - 2 * M - fx);

    // bottom band, from the map downwards: unit, colour bar with values, author, credits
    const { thresholds, colors } = texts.v.scale;
    const cont = !!texts.v.scale.continuous;
    const nseg = cont ? thresholds.length - 1 : thresholds.length;
    const top = OH - STORY_BOTTOM;
    ctx.fillStyle = MUTED;
    ctx.font = `600 24px ${FONT}`;
    ctx.fillText(texts.v.units, M, top + 50);
    const bw = OW - 2 * M,
      cw = bw / nseg,
      ly = top + 70;
    // values at least ~54 px apart, as in the page legend
    const every = Math.max(1, Math.ceil(54 / cw), thresholds.length > 14 ? 2 : 1);
    ctx.font = `500 22px ${FONT}`;
    thresholds.forEach((t, i) => {
      if (i < nseg) {
        if (cont) {
          const g = ctx.createLinearGradient(M + i * cw, 0, M + (i + 1) * cw, 0);
          g.addColorStop(0, colors[i]);
          g.addColorStop(1, colors[i + 1]);
          ctx.fillStyle = g;
        } else ctx.fillStyle = colors[i];
        ctx.fillRect(M + i * cw, ly, cw + 0.5, 24);
      }
      ctx.fillStyle = MUTED;
      ctx.textAlign =
        i === 0 ? "left" : i === thresholds.length - 1 && cont ? "right" : "center";
      const skip =
        (i === 0 && !cont && texts.v.scale.transparent_below == null) ||
        i % every;
      const zero = i === 0 && (t === 0.1 || texts.v.units === "mm/h");
      if (!skip)
        ctx.fillText(zero ? "0" : String(t).replace("-", "−"), M + i * cw, ly + 52);
    });
    ctx.textAlign = "left";
    ctx.font = `400 22px ${FONT}`;
    ctx.fillStyle = SOFT;
    const by = "Realizzato da ";
    ctx.fillText(by, M, ly + 98);
    const byW = ctx.measureText(by).width;
    ctx.font = `700 22px ${FONT}`;
    ctx.fillStyle = INK;
    ctx.fillText("signalkuppe.com", M + byW, ly + 98);
    ctx.font = `400 17px ${FONT}`;
    ctx.fillStyle = SOFT;
    wrapLines(ctx, texts.attr, OW - 2 * M)
      .slice(0, 2)
      .forEach((l, i) => ctx.fillText(l, M, ly + 130 + i * 24));
    drawTable(ctx, OW, STORY_TOP, OH - STORY_BOTTOM, 28, 1.15);
  }

  // view in the modal: fixed frame in the centre (the largest that fits in the space), below it the captured map
  // that moves and zooms; outside the frame the map stays visible but veiled.
  const view = { dpr: 1, cw: 0, ch: 0, fx: 0, fy: 0, fw: 0, fh: 0 };
  function layoutView() {
    const r = shareUi.canvas.getBoundingClientRect();
    if (crop.ratio === "full" && r.width > 2 * FRAME_PAD && r.height > 2 * FRAME_PAD) {
      fullAspect = (r.width - 2 * FRAME_PAD) / (r.height - 2 * FRAME_PAD);
      [outCanvas.width, outCanvas.height] = dims("full");
    }
    view.dpr = window.devicePixelRatio || 1;
    view.cw = r.width;
    view.ch = r.height;
    shareUi.canvas.width = Math.round(r.width * view.dpr);
    shareUi.canvas.height = Math.round(r.height * view.dpr);
    const ratio = ratioOf();
    view.fw = Math.max(
      1,
      Math.min(r.width - 2 * FRAME_PAD, (r.height - 2 * FRAME_PAD) * ratio),
    );
    view.fh = view.fw / ratio;
    view.fx = (r.width - view.fw) / 2;
    view.fy = (r.height - view.fh) / 2;
  }
  const viewScale = () => view.fw / crop.w; // view px per map px
  function renderView() {
    // capture not ready yet (a render asked while the dialog opens, before the first capture)
    if (!crop.snap) return;
    renderOut();
    const ctx = shareUi.canvas.getContext("2d");
    const { snap } = crop;
    const fs = viewScale();
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.cw, view.ch);
    ctx.imageSmoothingQuality = "high";
    // whole map at the same scale as the frame, so the context is visible outside
    ctx.drawImage(
      snap.canvas,
      view.fx - crop.x * fs,
      view.fy - crop.y * fs,
      snap.W * fs,
      snap.H * fs,
    );
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.rect(0, 0, view.cw, view.ch);
    ctx.rect(view.fx, view.fy, view.fw, view.fh);
    ctx.fill("evenodd");
    ctx.drawImage(outCanvas, view.fx, view.fy, view.fw, view.fh);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#ffffff";
    ctx.strokeRect(view.fx, view.fy, view.fw, view.fh);
  }

  let renderPending = false;
  let fileTimer = null;
  function scheduleRender() {
    if (live.on) {
      liveDecor();
      liveInvalidate();
      return;
    }
    if (!renderPending) {
      renderPending = true;
      requestAnimationFrame(() => {
        renderPending = false;
        renderView();
      });
    }
    // the file is regenerated once the gesture is over, so "Condividi" already has the image ready
    shareFile = null;
    clearTimeout(fileTimer);
    fileTimer = setTimeout(makeShareFile, 250);
  }
  function makeShareFile() {
    return new Promise((res) => {
      requestAnimationFrame(() => {
        if (!crop.snap) return res(null); // nothing captured yet
        renderOut();
        outCanvas.toBlob(
          (blob) => {
            if (!blob) return res(null); // canvas not encodable (e.g. out of memory)
            shareFile = new File([blob], crop.texts.name, {
              type: "image/jpeg",
            });
            res(shareFile);
          },
          "image/jpeg",
          0.9,
        );
      });
    });
  }
  /** The image to share or download. A preparation overtaken by a newer one (the map moved, or the
   *  timer started its own) gives nothing: try again a few times, then report it instead of passing null on. */
  async function readyShareFile() {
    for (let i = 0; i < 4; i++) {
      if (shareFile) return shareFile;
      clearTimeout(fileTimer);
      const file = live.on ? await livePrepare() : await makeShareFile();
      if (file) return file;
    }
    throw new Error("immagine non ancora pronta, riprova");
  }

  // model flag for the image header: the same flag-icons SVG used in the page (read from the
  // CSS), for the median the "layers" icon; loaded once per model
  const flagCache = new Map();
  function loadFlag(modelId, ink = "#1d2330") {
    // ink: colour of the median icon
    const key = `${modelId}|${ink}`;
    if (!flagCache.has(key)) {
      const m = meta.models.find((x) => x.id === modelId);
      let url = null,
        border = false;
      if (m?.country) {
        const probe = document.createElement("span");
        probe.className = `fi fi-${m.country}`;
        probe.style.cssText = "position:absolute;visibility:hidden";
        document.body.append(probe);
        url =
          getComputedStyle(probe).backgroundImage.match(
            /url\(["']?([^"')]+)["']?\)/,
          )?.[1] || null;
        probe.remove();
        border = true;
      } else if (modelId === "mean") {
        url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(LAYERS_ICON.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" ').replace(/currentColor/g, ink))}`;
      }
      flagCache.set(
        key,
        !url
          ? Promise.resolve(null)
          : new Promise((resolve) => {
              const img = new Image();
              img.crossOrigin = "anonymous"; // without it the canvas would become "tainted" and could not be exported
              if (border) img.dataset.border = "1";
              img.onload = () => resolve(img);
              img.onerror = () => resolve(null);
              img.src = url;
            }),
      );
    }
    return flagCache.get(key);
  }

  // map view when sharing opens: if from the dialog you zoom out beyond the map you were
  // viewing, the map widens underneath (zoom out) and on closing it goes back to where it was
  let shareRestore = null;
  /** Waits until Mapbox (or the tiles) has drawn the new view, at most 2 s, plus a couple of frames for
   *  Leaflet's lines and places. */
  function mapReady() {
    const base = new Promise((resolve) => {
      const done = () => {
        clearTimeout(t);
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      };
      const t = setTimeout(done, 2000);
      if (glBase) {
        const m = glBase;
        if (m.loaded() && m.areTilesLoaded()) done();
        else m.once("idle", done);
        return;
      }
      const layer = bases[state.base];
      if (!layer.isLoading?.()) done();
      else layer.once("load", done);
    });
    // the contour lines too (worker), at most 3 s
    return Promise.all([
      base,
      Promise.race([linesDrawn, new Promise((r) => setTimeout(r, 3000))]),
    ]).then(
      // the lines' canvas is redrawn in the next frame
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
  }
  async function takeSnap() {
    // thicker lines only in the capture: the canvas is redrawn in the next frame (while sharing over the live map they
    // are already thicker on screen, see liveStart)
    const own = !live.on;
    if (own) {
      isoSharing = true;
      isoWeights();
      await new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      );
    }
    glShot = glBase ? await glCapture() : null;
    crop.snap = snapshotMap();
    glShot = null;
    if (own) {
      isoSharing = false;
      isoWeights();
    }
    // point chosen from the map menu: position in the capture
    crop.snap.pin = crop.pinLL ? map.latLngToContainerPoint(crop.pinLL) : null;
  }
  // ---------- sharing over the live map: the dialog leaves the map visible and usable (drag, pinch, wheel, as always),
  // a frame with the image proportions shows what goes into the image, with header and legend drawn over it. The map
  // is captured when it stops (the "Condividi" tap needs the file ready: iOS allows the share sheet only right after a
  // tap) and the image is always as sharp as the map on screen. The 500 hPa chart too.
  const shareFrame = $("share-frame"),
    shareDecor = $("share-decor");
  /** Frame: the largest of the chosen proportions between the dialog's top bar and its controls. */
  function liveLayout() {
    const d = shareUi.dialog.getBoundingClientRect();
    const head = shareUi.dialog
      .querySelector(".share-head")
      .getBoundingClientRect();
    const tools = shareUi.dialog
      .querySelector(".share-tools")
      .getBoundingClientRect();
    const pad = crop.ratio === "full" ? 0 : 14; // "Full": edge to edge, no margins around the frame
    const top = head.bottom + pad,
      availW = d.width - 2 * pad,
      availH = Math.max(40, tools.top - pad - top);
    if (crop.ratio === "full") {
      fullAspect = availW / availH;
      [outCanvas.width, outCanvas.height] = dims("full");
    }
    const ratio = ratioOf();
    live.w = Math.min(availW, availH * ratio);
    live.h = live.w / ratio;
    live.x = d.left + (d.width - live.w) / 2;
    live.y = top + (availH - live.h) / 2;
    Object.assign(shareFrame.style, {
      left: `${live.x - d.left}px`,
      top: `${live.y - d.top}px`,
      width: `${live.w}px`,
      height: `${live.h}px`,
    });
    const dpr = window.devicePixelRatio || 1;
    shareDecor.width = Math.round(live.w * dpr);
    shareDecor.height = Math.round(live.h * dpr);
    liveDecor();
    applyLimits(); // minimum zoom and bounds for the frame, not the screen
  }
  /** Header and legend of the image over the frame (same drawing as the final image, scaled to the frame). */
  function liveDecor() {
    if (!live.on || !crop.texts) return;
    const [OW, OH] = dims(crop.ratio);
    const ctx = shareDecor.getContext("2d");
    const k = shareDecor.width / OW;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, shareDecor.width, shareDecor.height);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawDecor(ctx, OW, OH, crop.texts);
    // places hidden on the map too when they are not in the image (switch off, or a single point shared)
    document.body.classList.toggle(
      "share-nopoints",
      !shareUi.points.checked || !!crop.pinLL,
    );
  }
  /** The map moved: the prepared image is no longer valid; a new one is prepared when it stops. */
  function liveInvalidate() {
    shareFile = null;
    live.seq++;
    clearTimeout(live.timer);
    live.timer = setTimeout(() => livePrepare().catch(() => {}), 450);
  }
  /** Image of the frame: the map captured as it is now, cut to the frame. */
  async function livePrepare() {
    const my = ++live.seq;
    clearTimeout(live.timer);
    await mapReady();
    if (my !== live.seq || !live.on) return shareFile;
    await takeSnap();
    const mr = map.getContainer().getBoundingClientRect();
    crop.x = live.x - mr.left;
    crop.y = live.y - mr.top;
    crop.w = live.w;
    renderOut();
    const blob = await new Promise((res) =>
      outCanvas.toBlob(res, "image/jpeg", 0.9),
    );
    if (my !== live.seq || !live.on || !blob) return shareFile;
    shareFile = new File([blob], crop.texts.name, { type: "image/jpeg" });
    return shareFile;
  }
  const liveMoved = () => {
    if (live.on) liveInvalidate();
  };
  map.on("movestart move zoom", liveMoved);
  window.addEventListener("resize", () => {
    if (live.on) {
      liveLayout();
      liveInvalidate();
    }
  });
  async function liveStart() {
    live.on = true;
    togglePlay(false);
    if (typeof stopRadarPlay === "function") stopRadarPlay();
    closeMapMenu();
    closePlacePop();
    ui.probe.hidden = true;
    shareRestore = { center: map.getCenter(), zoom: map.getZoom() };
    // minimum zoom and bounds follow the frame (see applyLimits, from liveLayout): it never shows map without data
    // lines a bit thicker, as in the image (see isoWeights)
    isoSharing = true;
    isoWeights();
    crop.texts = shareTexts();
    // proportions: the last chosen, otherwise "Full" (all the space available, on phones and desktop)
    crop.ratio = SHARE_FORMATS.includes(state.shareRatio) ? state.shareRatio : "full";
    [outCanvas.width, outCanvas.height] = dims(crop.ratio);
    shareUi.pointsRow.hidden =
      !pointMarkers.length || !!crop.pinLL || synoptic();
    shareUi.points.checked = state[sharePointsKey()];
    shareUi.tableRow.hidden = !tableRows().length;
    shareUi.table.checked = state.shareTable;
    document.body.classList.add("share-live");
    shareUi.dialog.classList.add("share-live");
    if (!shareUi.dialog.open) shareUi.dialog.show(); // not modal: the map below stays usable
    document.activeElement?.blur?.(); // no focus ring on the close button when it opens
    setRatio(crop.ratio); // frame, buttons and preview
    if (crop.pinLL) {
      // point from the map menu: its marker, in the middle of the frame
      // with its value above, as in the image (the same label renderOut draws)
      const label = document.createElement("b");
      label.textContent = crop.pinText;
      live.pin = L.marker(crop.pinLL, {
        icon: L.divIcon({
          className: "share-pin",
          html: `<span></span>${crop.pinText ? label.outerHTML : ""}`,
          iconSize: [22, 22],
        }),
        interactive: false,
        keyboard: false,
      }).addTo(map);
      const mr = map.getContainer().getBoundingClientRect();
      const p = map.latLngToContainerPoint(crop.pinLL);
      map.panBy(
        [
          p.x - (live.x - mr.left + live.w / 2),
          p.y - (live.y - mr.top + live.h / 2),
        ],
        { animate: false },
      );
    }
    liveInvalidate();
  }
  function liveEnd() {
    if (!live.on) return;
    live.on = false;
    live.seq++;
    clearTimeout(live.timer);
    live.pin?.remove();
    live.pin = null;
    applyLimits(); // minimum zoom and bounds of the screen again
    document.body.classList.remove("share-live", "share-nopoints");
    shareUi.dialog.classList.remove("share-live");
    isoSharing = false;
    isoWeights();
  }
  // the dialog is not modal while sharing over the map: Esc closes it here
  document.addEventListener("keydown", (e) => {
    if (live.on && e.key === "Escape") closeShare();
  });

  /** pin: { latlng, text } from the map menu: marker and value label in the image */
  async function openShare(pin = null) {
    crop.pinLL = pin?.latlng || null;
    crop.pinText = pin?.text || "";
    crop.flag = null;
    const model = state.model;
    loadFlag(model).then((img) => {
      if (state.model === model) {
        crop.flag = img;
        scheduleRender();
      }
    });
    // start from the map as you are viewing it (same area and zoom): no device location
    shareRestore = null;
    const wasOpen = shareUi.dialog.open;
    const started = liveStart();
    if (!wasOpen) animateShare(true);
    return started;
  }

  // on closing (X, Esc, after sharing) the map goes back to where it was, if you zoomed out in the dialog
  shareUi.dialog.addEventListener("close", () => {
    if (live.on) liveEnd(); // first: minimum zoom and bounds back, then the view
    if (shareRestore)
      map.setView(
        shareRestore.center,
        Math.max(shareRestore.zoom, map.getMinZoom()),
        { animate: false },
      );
    shareRestore = null;
    liveEnd();
  });

  // device location: no longer used (it used to centre the shared image); remove the one saved by
  // earlier versions
  try {
    localStorage.removeItem("weathermaps.pos.v1");
  } catch {
    /* storage unavailable */
  }
  new ResizeObserver(() => {
    if (shareUi.dialog.open && crop.snap) {
      layoutView();
      scheduleRender();
    }
  }).observe(shareUi.canvas);

  /** Opening and closing animation of the share view: the head comes down from the top, tools and buttons up from
   *  the bottom and the veil around the frame fades in (the reverse when closing). */
  const shareParts = () =>
    [
      [shareUi.dialog.querySelector(".share-head"), "translateY(-100%)"],
      [shareUi.dialog.querySelector(".share-tools"), "translateY(60px)"],
      [shareUi.dialog.querySelector(".share-actions"), "translateY(100%)"],
      [$("share-frame"), "none"],
    ].filter(([el]) => el);
  function animateShare(opening) {
    if (reduceMotion.matches) return Promise.resolve();
    const timing = {
      duration: opening ? 280 : 200,
      easing: opening ? "cubic-bezier(0.2, 0.8, 0.2, 1)" : "cubic-bezier(0.4, 0, 1, 1)",
    };
    return Promise.all(
      shareParts().map(([el, from]) => {
        const frames = [
          { transform: from, opacity: 0 },
          { transform: "none", opacity: 1 },
        ];
        return el.animate(opening ? frames : frames.reverse(), timing).finished.catch(() => {});
      }),
    );
  }
  let shareClosing = false;
  async function closeShare() {
    if (!shareUi.dialog.open || shareClosing) return;
    shareClosing = true;
    await animateShare(false);
    shareClosing = false;
    if (shareUi.dialog.open) shareUi.dialog.close();
  }
  $("share-close-b").addEventListener("click", closeShare);

  // +/− (desktop): zoom of the map under the frame
  shareUi.zoomIn.addEventListener("click", () =>
    map.setZoom(map.getZoom() + 0.5),
  );
  shareUi.zoomOut.addEventListener("click", () =>
    map.setZoom(Math.max(map.getMinZoom(), map.getZoom() - 0.5)),
  );

  function toast(text, warn = false) {
    shareUi.toast.textContent = text;
    shareUi.toast.classList.toggle("warn", warn); // notice: warning colours
    shareUi.toast.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => {
      shareUi.toast.hidden = true;
    }, 4500);
  }

  async function downloadShareFile() {
    const file = await readyShareFile();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /** Native sharing of the file only (phone: menu with WhatsApp and other apps); otherwise it downloads it. */
  async function sendShare() {
    const file = await readyShareFile();
    // only the image, without text or link: model, run and time are already written on it
    const data = { files: [file] };
    if (navigator.canShare?.(data)) {
      try {
        await navigator.share(data);
        return true;
      } catch (e) {
        if (e.name === "AbortError") return true; // cancelled by the user
        if (e.name !== "NotAllowedError") throw e;
        return false; // gesture expired: retry from the preview button
      }
    }
    // browser without file sharing (mostly desktop): the image is downloaded
    await downloadShareFile();
    toast("Immagine scaricata: allegala dove vuoi condividerla.");
    return true;
  }

  shareUi.btn.addEventListener("click", async () => {
    const pin = shareUi.btn.pin; // point from the map menu (see openMapMenu), for this click only
    shareUi.btn.pin = null;
    if (!current) {
      toast("Niente da condividere: scegli un istante con dati.");
      return;
    }
    shareUi.btn.disabled = true;
    setLoading(true);
    try {
      // modal with crop: the click on "Condividi" is a new gesture, valid for native sharing
      await openShare(pin);
    } catch (e) {
      toast(`Impossibile creare l'immagine: ${e.message}`);
    } finally {
      setLoading(false);
      shareUi.btn.disabled = false;
    }
  });
  shareUi.send.addEventListener("click", async () => {
    try {
      if (await sendShare()) closeShare();
      // the image was prepared after the tap and iOS no longer allows the share sheet: it is ready now
      else toast("Immagine pronta: tocca di nuovo Condividi.");
    } catch (e) {
      toast(`Condivisione non riuscita: ${e.message}`);
    }
  });
  shareUi.download.addEventListener("click", async () => {
    try {
      await downloadShareFile();
    } catch (e) {
      toast(`Download non riuscito: ${e.message}`);
    }
  });
  shareUi.close.addEventListener("click", closeShare);

  // ---------- meteogram of a place: the chosen model's fields over time. Always the same
  // five (precipitation, T850, freezing level, 2 m temperature, 10 m wind), those the model does not have are skipped.
  // One panel per field (never two scales on the same chart), same time axis; precipitation as bars per interval,
  // the others as lines; local time on the axis, the time shown on the map dashed, values read on hover.
  const chartUi = {
    dialog: $("chart-dialog"),
    body: $("chart-body"),
    title: $("chart-title"),
    details: $("chart-details"),
    warn: $("chart-warn"),
    multi: $("chart-multi"),
    pick: $("chart-pick"), // model comparison: the button and its menu
    family: $("chart-family"),
    models: $("chart-models"),
    groups: $("chart-groups"),
    checks: $("chart-checks"),
    count: $("chart-count"),
    sounding: $("chart-sounding"),
    ensField: $("chart-ens-field"), // ensemble: temperature or freezing level over the precipitation
    model: $("chart-model"),
    close: $("chart-close"),
  };
  let chartData = null;
  let chartContext = null;
  let chartPin = null; // time (step) of the point card open with a click or a tap: it goes into the shared image
  let clearChartPin = () => {}; // set by drawChart: removes the pinned time (line, box and tooltip)
  // Esc with the point card open closes only that; without, it closes the chart as usual
  chartUi.dialog.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && chartPin != null) {
      e.preventDefault();
      clearChartPin();
    }
  });
  // same margin on all sides (like --cm in style.css): on the left it matches the space of the axis numbers,
  // so the dialog title and the chart titles start at the same distance from the edge that the charts have on the right
  const CHART_AXIS = 40; // space for the axis numbers inside the SVG, left of the chart
  const CLIM_RED = "#ef4444"; // climatology in the spaghetti
  const SNOW_BAR = "#a78bfa"; // snow part of the precipitation bars in the meteograms
  const CLOUD_COLOR = "#74869a"; // cloud cover: blue-grey, readable on both themes
  const T2M_COLOR = "#f03e3e"; // 2 m temperature: red, apart from the orange of the 850 hPa one
  const OFFICIAL = "#22c55e"; // green of the official (operational) run in the spaghetti
  const CHART_MAX_PH = 280; // maximum height of a panel on screen: beyond that the curves stretch without saying more
  const CHART_R = 30; // inside the SVG, on the right: the precipitation accumulation scale and the last time on the axis
  chartUi.close.addEventListener("click", () => chartUi.dialog.close());
  // more chart below the bottom edge (phones: taller panels, the dialog scrolls): a fade at the bottom says so,
  // and goes away once the end is reached
  const chartFade = () => {
    const b = chartUi.body;
    // a few px left (desktop) are not worth fading the days on the axis
    b.classList.toggle(
      "more-below",
      b.scrollHeight - b.clientHeight - b.scrollTop > 24,
    );
  };
  chartUi.body.addEventListener("scroll", chartFade, { passive: true });
  new ResizeObserver(chartFade).observe(chartUi.body);
  new MutationObserver(chartFade).observe(chartUi.body, { childList: true });

  /** Series at the point: from the server (api/series) or, on the static site, from the tiles that contain it (app/series.py):
   *  precipitation and snow from the nearest model cell, the same one the map tooltip reads (valueAt), the
   *  rest from a regular grid. */
  async function getSeries(model, run, lat, lon) {
    if (!STATIC) {
      const r = await fetch(
        `api/series?${new URLSearchParams({ model, run, lat, lon })}`,
      );
      if (!r.ok) throw new Error(r.statusText);
      return r.json();
    }
    const grids = (runs[model] || []).find((e) => e.run === run)?.series; // grids of the run, from runs.json
    if (!grids) throw new Error("serie non disponibile per questa corsa");
    const out = { lat, lon, vars: {} };
    await Promise.all(
      Object.entries(grids).map(async ([name, g]) => {
        const iy = Math.round((lat - g.lat0) / g.dlat),
          ix = Math.round((lon - g.lon0) / g.dlon);
        if (iy < 0 || ix < 0 || iy >= g.ny || ix >= g.nx) return; // outside the model domain
        const ty = Math.floor(iy / g.block),
          tx = Math.floor(ix / g.block);
        const r = await fetch(
          `data/series/${model}/${run}/${name}/${ty}_${tx}.bin`,
        );
        if (r.status === 404) return; // tile entirely outside the domain: it does not exist
        if (!r.ok) throw new Error("serie non disponibile per questo punto");
        const t = unpackField(await gunzip(await r.arrayBuffer()));
        const cell = (iy - ty * g.block) * t.nx + (ix - tx * g.block);
        for (const [k, v] of Object.entries(t.vars)) {
          const n = v.steps.length;
          out.vars[k] = {
            steps: v.steps,
            values: v.values
              .slice(cell * n, (cell + 1) * n)
              .map((x) => (x == null ? null : x / v.scale)),
          };
        }
        if (name === "native")
          [out.lat, out.lon] = [g.lat0 + iy * g.dlat, g.lon0 + ix * g.dlon];
      }),
    );
    return out;
  }

  /** T850 climatology (scripts/make_climate.py): for each chart time the 1991-2020 mean of that day
   *  of the year and that hour (00/06/12/18 UTC) at the point (interpolated between the 2.5° nodes). Null if the file is missing: the chart is drawn anyway. */
  let climFile = null;
  async function climT850(lat, lon, t0, steps) {
    climFile ??= fetch("clim-t850.json")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    const c = await climFile;
    if (!c?.hours) return null; // file missing or in a different format: chart without climatology
    const fy = Math.min(Math.max((lat - c.lat0) / c.dlat, 0), c.ny - 1),
      fx = Math.min(Math.max((lon - c.lon0) / c.dlon, 0), c.nx - 1);
    const y0 = Math.min(Math.floor(fy), c.ny - 2),
      x0 = Math.min(Math.floor(fx), c.nx - 2),
      wy = fy - y0,
      wx = fx - x0;
    const at = (day, slot) => {
      const g = c.t850[day][slot];
      return (
        g[y0][x0] * (1 - wy) * (1 - wx) +
        g[y0][x0 + 1] * (1 - wy) * wx +
        g[y0 + 1][x0] * wy * (1 - wx) +
        g[y0 + 1][x0 + 1] * wy * wx
      );
    };
    // day of the year (0..364) and synoptic hour (0..3 = 00/06/12/18 UTC) of a time
    const slotOf = (ms) => {
      const d = new Date(ms);
      const jan1 = Date.UTC(d.getUTCFullYear(), 0, 1);
      let day = Math.floor((ms - jan1) / 864e5);
      const leap =
        new Date(Date.UTC(d.getUTCFullYear(), 1, 29)).getUTCMonth() === 1;
      if (leap && day >= 59) day -= 1; // 29 February counts as the 28th (the climatology has 365 days)
      return [Math.min(day, 364), Math.floor(d.getUTCHours() / 6)];
    };
    // between two synoptic hours it is interpolated (the spaghetti steps are already every 6 hours, so it is usually exact)
    return steps.map((s) => {
      const ms = t0 + s * 3600e3,
        base = Math.floor(ms / 216e5) * 216e5,
        w = (ms - base) / 216e5;
      const a = at(...slotOf(base));
      return w ? a * (1 - w) + at(...slotOf(base + 216e5)) * w : a;
    });
  }

  /** Ensemble spaghetti of a model at the nearest point: from the server or, on the static site, from the point's file. */
  async function getEnsemble(model, lat, lon) {
    if (!STATIC) {
      const r = await fetch(
        `api/ensemble?${new URLSearchParams({ model, lat, lon })}`,
      );
      if (!r.ok) throw new Error(r.statusText);
      return r.json();
    }
    try {
      return await ensembleFromFiles(model, lat, lon);
    } catch (e) {
      // the page may be older than the site: a newer run was published meanwhile and the files of the run it knows
      // are gone. Read meta.json again and retry with the run now published
      const fresh = await fetch(`data/meta.json?t=${Date.now()}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      const now = fresh?.ensemble?.[model];
      if (!now || now.run === meta.ensemble?.[model]?.run) throw e;
      meta.ensemble = fresh.ensemble;
      return ensembleFromFiles(model, lat, lon);
    }
  }
  async function ensembleFromFiles(model, lat, lon) {
    const { run, grid, op_grid: opGrid } = meta.ensemble[model];
    const pointFile = (g) => {
      const iy = Math.min(
        Math.max(Math.round((lat - g.lat0) / g.dlat), 0),
        g.ny - 1,
      );
      const ix = Math.min(
        Math.max(Math.round((lon - g.lon0) / g.dlon), 0),
        g.nx - 1,
      );
      return `${iy}_${ix}.json`;
    };
    const base = `data/ensemble/${model}/${run}`;
    // compressed JSON (see gunzip)
    const readJson = async (r) =>
      JSON.parse(new TextDecoder().decode(await gunzip(await r.arrayBuffer())));
    const official = opGrid
      ? fetch(`${base}/op/${pointFile(opGrid)}`)
          .then((r) => (r.ok ? readJson(r) : null))
          .catch(() => null)
      : null;
    const r = await fetch(`${base}/${pointFile(grid)}`);
    if (!r.ok) throw new Error("ensemble non disponibile per questo punto");
    const data = await readJson(r);
    if (opGrid) data.op = await official;
    return data;
  }

  function writeChartHash(push = false) {
    if (!chartContext) return;
    const params = new URLSearchParams(location.hash.slice(1));
    params.set("chart", `${chartContext.place.lat},${chartContext.place.lon}`);
    params.set("place", chartContext.place.name);
    params.set("chartModel", chartContext.model);
    params.set("chartStep", chartContext.until);
    if (chartContext.from > 0) params.set("chartFrom", chartContext.from);
    else params.delete("chartFrom");
    if (chartContext.run) params.set("chartRun", chartContext.run);
    else params.delete("chartRun");
    if (chartContext.ensemble) params.set("chartEns", "1");
    else params.delete("chartEns");
    if (chartContext.ensemble && chartContext.ensField === "hzero")
      params.set("chartEnsVar", "hzero");
    else params.delete("chartEnsVar");
    if (chartContext.multi) params.set("chartMulti", chartContext.multi);
    else params.delete("chartMulti");
    const picking = chartContext.multi || medianPick();
    if (picking && chartContext.family)
      params.set("chartFam", chartContext.family);
    else params.delete("chartFam");
    if (picking && chartContext.models)
      params.set("chartMods", chartContext.models.join(","));
    else params.delete("chartMods");
    if (chartContext.sounding)
      params.set(
        "chartSnd",
        `${chartContext.sounding.station}:${chartContext.sounding.time || ""}`,
      );
    else params.delete("chartSnd");
    if (push)
      history.pushState(
        { ...history.state, weatherChart: true },
        "",
        "#" + params.toString(),
      );
    else replaceHash("#" + params.toString());
  }

  function restoreChartFromHash() {
    if (!meta) return;
    const params = new URLSearchParams(location.hash.slice(1));
    if (params.get("chartSnd")) {
      // sounding: station and launch
      const [station, time] = params.get("chartSnd").split(":");
      openSounding(station, time || null, false);
      return;
    }
    const coordinates = params.get("chart")?.split(",");
    const [lat, lon] = coordinates?.map(Number) || [];
    if (
      coordinates?.length !== 2 ||
      coordinates.some((value) => !value.trim()) ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    ) {
      if (chartUi.dialog.open) chartUi.dialog.close();
      return;
    }
    const requestedModel = params.get("chartModel");
    const model = meta.models.some((entry) => entry.id === requestedModel)
      ? requestedModel
      : state.model;
    const run = (runs[model] || []).find(
      (entry) => !entry.incoming && entry.run === params.get("chartRun"),
    )?.run;
    const until = meta.steps.includes(+params.get("chartStep"))
      ? +params.get("chartStep")
      : state.step;
    const requestedFrom = +params.get("chartFrom");
    const from =
      (requestedFrom === 0 || meta.steps.includes(requestedFrom)) &&
      requestedFrom < until
        ? requestedFrom
        : 0;
    openChart(
      { lat, lon, name: params.get("place") || `${lat}, ${lon}` },
      {
        model,
        run,
        from,
        until,
        pushHistory: false,
        ensemble: params.get("chartEns") === "1" && !!meta.ensemble?.[model],
        ensField: params.get("chartEnsVar") === "hzero" ? "hzero" : "t850",
        multi: ["tp", "t850"].includes(params.get("chartMulti"))
          ? params.get("chartMulti")
          : null,
        family: Object.hasOwn(MULTI_GROUPS, params.get("chartFam"))
          ? params.get("chartFam")
          : null,
        models: params.has("chartMods")
          ? params
              .get("chartMods")
              .split(",")
              .filter((id) => meta.models.some((m) => m.id === id))
          : null,
      },
    );
  }

  window.addEventListener("popstate", restoreChartFromHash);

  async function openChart(
    p,
    {
      model = state.model,
      run,
      from = state.mode === "interval" ? intervalPrev() : 0,
      until = state.step,
      pushHistory = true,
      ensemble = false, // GFS ensemble spaghetti (synoptic chart) instead of the meteogram
      ensField = "t850", // with ensemble: the upper panel, "t850" or "hzero" (only where it is published, GFS)
      multi = null, // "tp" (accumulated) or "t850": all models and the median compared
      // with multi, or with the median's meteogram: only a group ("ecmwf", "gfs", "lam"), see MULTI_GROUPS, or the
      // models ticked one by one (ids), instead of all. Not given (opened from the map): the choice saved on the device
      family,
      models,
    } = {},
  ) {
    chartUi.title.textContent = p.name;
    if (!multi && !ensemble && family === undefined && models === undefined)
      ({ family, models } = savedPick(MEDIAN_KEY));
    // model comparison: no model choice, in its place Precipitazione / T 850 hPa
    chartUi.model.hidden = !!multi;
    chartUi.multi.hidden = !multi;
    chartUi.pick.hidden = !multi && !(model === "mean" && !ensemble);
    openMultiMenu(false);
    chartUi.sounding.hidden = true;
    chartUi.ensField.hidden = !ensemble || !!multi;
    chartUi.dialog.classList.remove("side-panel"); // the model charts full screen
    if (multi) {
      // the map's period (model, run and slider hours), turned into dates in loadMulti: the models start at different times
      const ref =
        run ||
        (model === state.model
          ? state.run
          : (runs[model] || []).find((x) => !x.incoming)?.run);
      chartContext = { place: p, model, run: ref, from, until, multi, family, models };
      writeChartHash(pushHistory && !chartUi.dialog.open);
      if (!chartUi.dialog.open) chartUi.dialog.showModal();
      chartUi.dialog.focus();
      await loadChart("mean");
      return;
    }
    if (ensemble)
      // spaghetti: only the models with the ensemble (GFS, ECMWF, AIFS)
      fillModelSelect(
        meta.models.filter((m) => meta.ensemble?.[m.id]),
        model,
        chartUi.model,
      );
    else {
      fillModelSelect(meta.models, model, chartUi.model);
      for (const option of chartUi.model.options)
        option.disabled = !(runs[option.value] || []).some(
          (run) => !run.incoming,
        );
    }
    chartContext = ensemble
      ? {
          place: p,
          model,
          run: meta.ensemble?.[model]?.run,
          from: 0,
          until: 384,
          ensemble: true,
          ensField,
        }
      : {
          place: p,
          model,
          run: run || (model === state.model ? state.run : null),
          from,
          until,
          family: family || null, // used only on the median (see medianPick)
          models: models || null,
        };
    writeChartHash(pushHistory && !chartUi.dialog.open);
    if (!chartUi.dialog.open) chartUi.dialog.showModal();
    chartUi.dialog.focus();
    await loadChart(model, chartContext.run);
  }
  /** Safety net: if the chart's total differs a lot from the map's for the same thing (same model and run, precipitation
   *  or snow since the start of the run), a notice says so, with the point the chart used. Precipitation and snow now
   *  come from the same model cell as the map (app/series.py), so it should not appear any more. */
  function chartPointWarning(series, request, model, run) {
    const v = dataVar();
    const sv = series.vars?.[v];
    if (
      !current ||
      current.var !== v || // the map is still on the previous entry (loading): nothing to compare
      !sv ||
      !["tp", "sf"].includes(v) ||
      state.model !== model ||
      state.run !== run
    )
      return;
    if (!rangeMode() || intervalPrev() !== 0) return; // only the total since the start of the run is comparable
    const i = sv.steps.indexOf(state.step);
    const onChart = i >= 0 ? sv.values[i] : null;
    const onMap = valueAt(current, request.place.lat, request.place.lon);
    if (onChart == null || onMap == null) return;
    const diff = Math.abs(onMap - onChart);
    if (diff < 2 || diff < 0.1 * Math.max(onMap, onChart)) return; // beyond 10% (and at least 2 mm or 2 cm)
    const R = 6371,
      rad = Math.PI / 180;
    const km =
      R *
      Math.hypot(
        (series.lon - request.place.lon) *
          rad *
          Math.cos(request.place.lat * rad),
        (series.lat - request.place.lat) * rad,
      );
    const u = current.units;
    const dec = v === "sf" ? 0 : 1;
    // short line always visible; the explanation opens when tapped (closed on desktop too)
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "Perché leggo valori diversi dalla mappa?";
    const text = document.createElement("p");
    text.textContent =
      `Qui ${baseLabel().toLowerCase()} totale è ${onChart.toFixed(dec)} ${u}, sulla mappa ${onMap.toFixed(dec)} ${u}. ` +
      `Il meteogramma usa il punto di griglia più vicino (${series.lat.toFixed(2)} N, ${series.lon.toFixed(2)} E, a ` +
      `${km < 1 ? "meno di 1" : km.toFixed(1).replace(".", ",")} km), la mappa la cella del modello sotto la ` +
      `località: in montagna i valori cambiano molto in pochi km.`;
    details.append(summary, text);
    chartUi.warn.replaceChildren(details);
    chartUi.warn.hidden = false;
  }
  /** `keep`: the chart on screen stays until the new one is ready (median's models changed: no flash at every tick). */
  async function loadChart(model, selectedRun, { keep = false } = {}) {
    if (!chartContext) return;
    if (chartContext.multi) return loadMulti();
    if (chartContext.sounding) return loadSounding();
    const run = chartContext.ensemble
      ? meta.ensemble?.[model]?.run // spaghetti: the latest complete run of the model's ensemble
      : selectedRun ||
        (runs[model] || []).find((entry) => !entry.incoming)?.run;
    const request = { ...chartContext, model, run };
    chartContext = request;
    writeChartHash();
    if (request.ensemble) {
      const info = meta.ensemble?.[model];
      syncEnsField(!!info?.fields?.includes("hzero"));
      chartUi.details.textContent = run
        ? `${info.label} · ${cycle(run)} ${fmtRunDay(run)}`
        : "Ensemble non disponibile";
      chartUi.warn.hidden = true;
      chartUi.body.innerHTML =
        '<div class="chart-empty">Carico il meteogramma…</div>';
      chartData = null;
      chartPin = null;
      try {
        if (!run) throw new Error("nessuna corsa disponibile");
        const ens = await getEnsemble(
          model,
          request.place.lat,
          request.place.lon,
        );
        const clim = await climT850(
          ens.lat,
          ens.lon,
          runDate(run).getTime(),
          ens.steps,
        );
        if (chartContext !== request || !chartUi.dialog.open) return;
        // operational run of the same cycle, downloaded with the ensemble over its whole range (app/ensemble.py)
        const op = ens.op && { t850: ens.op.t850, hzero: ens.op.hzero, tp: ens.op.tp };
        syncEnsField(!!ens.hzero); // the point is what counts: the run may have changed since meta.json was read
        chartData = {
          ensemble: ens,
          clim,
          op,
          model,
          run,
          from: 0,
          until: 384,
        };
        drawChart();
      } catch (e) {
        if (chartContext !== request || !chartUi.dialog.open) return;
        const message = document.createElement("div");
        message.className = "chart-empty";
        message.textContent = `Meteogramma non disponibile: ${e.message}`;
        chartUi.body.replaceChildren(message);
      }
      return;
    }
    // period as dates, as in the map bar (the steps refer to the run chosen here)
    const at = (step) => new Date(runDate(run).getTime() + step * 3600e3);
    const period = !run
      ? ""
      : request.from > 0
        ? fmtSpan(at(request.from), at(request.until), { month: false })
        : `fino a ${fmtLocal(at(request.until))}`;
    chartUi.details.textContent = run
      ? `${cycle(run)} · ${period}`
      : "Nessuna corsa disponibile";
    chartUi.warn.hidden = true;
    // the median: which models go in it (all = the published median, otherwise recomputed here from their meteograms)
    const median = medianPick();
    chartUi.pick.hidden = !median;
    if (!median) openMultiMenu(false);
    const all = median ? medianCandidates() : [];
    const chosen = !median
      ? null
      : request.models
        ? all.filter((m) => request.models.includes(m.id))
        : request.family
          ? all.filter(MULTI_GROUPS[request.family].has)
          : null;
    if (median) {
      chartUi.models.setAttribute("aria-label", "Modelli della mediana");
      fillMultiMenu(all, chosen || all, request.family, request.models);
    }
    if (keep && chartData) clearChartPin();
    else {
      chartUi.body.innerHTML =
        '<div class="chart-empty">Carico il meteogramma…</div>';
      chartData = null;
    }
    chartPin = null;
    try {
      if (!run) throw new Error("nessuna corsa disponibile");
      if (chosen && !chosen.length) throw new Error("spunta almeno un modello");
      const { lat, lon } = request.place;
      const series = chosen
        ? await medianSeries(chosen.map((m) => m.id), run, lat, lon)
        : await getSeries(model, run, lat, lon);
      if (chartContext !== request || !chartUi.dialog.open) return;
      // no value at the point (e.g. while the model is updating): notice instead of an empty chart
      const hasData = Object.values(series.vars || {}).some((v) =>
        v.values.some((x, i) => x != null && v.steps[i] <= request.until),
      );
      if (!hasData) throw new Error("nessun dato in questo punto");
      chartUi.warn.hidden = true;
      // a median of some models differs from the map's (all of them) by design: no warning
      if (!chosen) chartPointWarning(series, request, model, run);
      chartData = {
        series,
        model,
        run,
        from: request.from,
        until: request.until,
        // the median's models, for the shared image: "base ECMWF", "5 modelli"
        pick: !chosen
          ? null
          : request.models
            ? `${chosen.length} ${chosen.length === 1 ? "modello" : "modelli"}`
            : MULTI_GROUPS[request.family].text,
      };
      drawChart();
    } catch (e) {
      if (chartContext !== request || !chartUi.dialog.open) return;
      const message = document.createElement("div");
      message.className = "chart-empty";
      // with a new run incoming the reason is almost always the update: say so clearly
      chartData = null;
      message.textContent = chosen && !chosen.length
        ? "Spunta almeno un modello."
        : (runs[model] || []).some((r) => r.incoming)
        ? "Il modello si sta aggiornando: il meteogramma sarà disponibile fra poco, appena la nuova corsa è completa."
        : `Meteogramma non disponibile: ${e.message}`;
      chartUi.body.replaceChildren(message);
    }
  }
  /** Ensemble's field menu: the freezing level can be chosen only where the ensemble publishes it (GFS). Elsewhere the
   *  chart shows the temperature, and the choice comes back when returning to a model that has it. */
  function syncEnsField(hasHzero) {
    const option = chartUi.ensField.querySelector('[value="hzero"]');
    option.disabled = !hasHzero;
    option.textContent = `Zero termico e pioggia${hasHzero || chartContext.model === "gfs" ? "" : " (solo GFS)"}`;
    chartUi.ensField.value =
      hasHzero && chartContext.ensField === "hzero" ? "hzero" : "t850";
  }
  chartUi.ensField.addEventListener("change", () => {
    if (!chartContext?.ensemble) return;
    chartContext.ensField = chartUi.ensField.value;
    writeChartHash();
    if (chartData?.ensemble) drawChart(); // both fields are already in the point's data
  });
  /** Opens or closes the menu of the compared models: below its button, moved left when it would leave the screen. */
  function openMultiMenu(open) {
    const menu = chartUi.models;
    menu.hidden = !open;
    chartUi.family.setAttribute("aria-expanded", String(open));
    if (!open) return;
    const width = chartUi.dialog.clientWidth;
    const at = chartUi.pick.getBoundingClientRect();
    menu.style.left = `${Math.min(0, width - 12 - menu.offsetWidth - at.left)}px`;
    // from the dialog's top, not the screen's: the dialog may still be sliding up
    const bottom = at.bottom - chartUi.dialog.getBoundingClientRect().top;
    menu.style.maxHeight = `${Math.max(160, chartUi.dialog.clientHeight - bottom - 16)}px`;
  }
  chartUi.family.addEventListener("click", () =>
    openMultiMenu(chartUi.models.hidden),
  );
  // a press outside closes the menu; Esc closes only the menu, not the chart (capture: before the pinned time's Esc)
  chartUi.dialog.addEventListener("pointerdown", (e) => {
    if (!chartUi.models.hidden && !chartUi.pick.contains(e.target))
      openMultiMenu(false);
  });
  chartUi.dialog.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || chartUi.models.hidden) return;
      e.preventDefault();
      e.stopPropagation();
      openMultiMenu(false);
      chartUi.family.focus();
    },
    true,
  );
  window.addEventListener("resize", () => {
    if (!chartUi.models.hidden) openMultiMenu(true);
  });
  // the models chosen in the comparison, kept in the browser for the next time it is opened from the map; a link
  // goes by what it says and does not change the saved choice
  const MULTI_KEY = "weathermaps.multi.v1";
  // the median's meteogram has its own choice (Multimodel and median are different uses)
  const MEDIAN_KEY = "weathermaps.median.v1";
  function savePick() {
    const { family, models } = chartContext;
    if (models && !models.length) return; // no tick left: an empty chart is not worth finding again
    try {
      localStorage.setItem(
        chartContext.multi ? MULTI_KEY : MEDIAN_KEY,
        JSON.stringify({ family, models }),
      );
    } catch {
      /* storage unavailable */
    }
  }
  function savedMulti() {
    return savedPick(MULTI_KEY);
  }
  function savedPick(key) {
    try {
      const d = JSON.parse(localStorage.getItem(key) || "null");
      if (typeof d?.family === "string" && Object.hasOwn(MULTI_GROUPS, d.family))
        return { family: d.family };
      const ids = Array.isArray(d?.models)
        ? d.models.filter((id) => meta.models.some((m) => m.id === id))
        : [];
      if (ids.length) return { models: ids };
    } catch {
      /* storage unavailable or corrupted data: all models */
    }
    return {};
  }
  // a ready-made group: the choice is complete, the menu closes
  chartUi.groups.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-f]");
    if (!b || !(chartContext?.multi || medianPick())) return;
    chartContext.family = b.dataset.f || null;
    chartContext.models = null;
    openMultiMenu(false);
    chartUi.family.focus();
    savePick();
    reloadPick();
  });
  /** Chart again with the models chosen in the menu: the comparison, or the median's meteogram. */
  function reloadPick() {
    if (chartContext.multi) loadMulti({ keep: true });
    else loadChart("mean", chartContext.run, { keep: true });
  }
  // a tick: the ticked models; if they are exactly all or one group, back to that choice in the menu.
  // The menu stays open, to tick several in a row
  chartUi.checks.addEventListener("change", () => {
    if (!(chartContext?.multi || medianPick())) return;
    const ids = [...chartUi.checks.querySelectorAll("input:checked")].map(
      (i) => i.value,
    );
    const all = (
      chartContext.multi
        ? multiCandidates(chartContext.multi)
        : medianCandidates()
    ).map((m) => m.id);
    const same = (list) =>
      list.length === ids.length && list.every((id) => ids.includes(id));
    const fam = Object.keys(MULTI_GROUPS).find((f) =>
      same(
        meta.models
          .filter((m) => MULTI_GROUPS[f].has(m) && all.includes(m.id))
          .map((m) => m.id),
      ),
    );
    chartContext.family = fam || null;
    chartContext.models = fam || same(all) ? null : ids;
    savePick();
    reloadPick();
  });
  chartUi.multi.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]");
    if (!b || !chartContext?.multi || b.dataset.v === chartContext.multi)
      return;
    chartContext.multi = b.dataset.v;
    loadMulti();
  });
  // another model in the chart: the same dates, not the same forecast hours (runs can start at different times)
  chartUi.model.addEventListener("change", () => {
    const model = chartUi.model.value;
    const ctx = chartContext;
    const newRun = (runs[model] || []).find((entry) => !entry.incoming)?.run;
    if (
      ctx &&
      !ctx.ensemble &&
      !ctx.multi &&
      !ctx.sounding &&
      ctx.run &&
      newRun
    ) {
      // e.g. GFS 00Z +30h = ICON-D2 06Z +24h; "from 0" (start of the run) stays the start of the new run
      const shift = Math.round((runDate(ctx.run) - runDate(newRun)) / 3600e3);
      const until = ctx.until + shift;
      chartContext = {
        ...ctx,
        from: ctx.from > 0 ? Math.max(0, ctx.from + shift) : 0,
        until: until > 0 ? until : ctx.until, // end before the new run: as it was
      };
    }
    // to the median: the models chosen last time on this device
    if (chartContext && model === "mean" && ctx?.model !== "mean")
      Object.assign(chartContext, { family: null, models: null }, savedPick(MEDIAN_KEY));
    loadChart(model);
  });
  chartUi.dialog.addEventListener("close", () => {
    chartContext = null;
    chartData = null;
    const params = new URLSearchParams(location.hash.slice(1));
    if (!params.has("chart")) return;
    if (history.state?.weatherChart) history.back();
    else {
      for (const key of [
        "chart",
        "place",
        "chartModel",
        "chartRun",
        "chartStep",
        "chartFrom",
        "chartEns",
        "chartEnsVar",
        "chartMulti",
        "chartFam",
        "chartMods",
        "chartSnd",
      ])
        params.delete(key);
      replaceHash("#" + params.toString());
    }
  });
  new ResizeObserver(() => {
    if (chartUi.dialog.open && chartData) drawChart();
  }).observe(chartUi.body);

  // ---------- meteogram sharing: 1080 px wide image (from a phone too) with place, model and run
  // at the top, credits at the bottom; then like the map image (phone menu, otherwise download)
  /** Colours of the page's current theme (light or dark), for an image identical to the one in the browser. */
  function chartColors() {
    const cs = getComputedStyle(chartUi.dialog);
    const v = (n, d) => cs.getPropertyValue(n).trim() || d;
    return {
      bg: v("--bg", "#ffffff"),
      fg: v("--fg", "#1d2330"),
      muted: v("--muted", "#5d6677"),
      line: v("--line", "#d8dde6"),
      accent: v("--accent", "#1560e0"),
      acc:
        getComputedStyle(chartUi.body).getPropertyValue("--acc").trim() ||
        "#12357a",
    }; // precipitation accumulation
  }
  const WARN = "#c2410c"; // notice next to a panel title: same orange as .chart-warn (--warn in style.css)
  const chartCss = (c) =>
    [
      // the page classes do not apply inside an image: same styles and colours
      `.ch-title{font:600 12.5px system-ui,sans-serif;fill:${c.fg}}.ch-note{font-weight:400;font-size:11.5px;fill:${c.muted}}.ch-leg{font:400 11.5px system-ui,sans-serif;fill:${c.muted}}.ch-leg tspan{font-weight:600;fill:${c.fg}}`,
      `.ch-tick{font:11px system-ui,sans-serif;fill:${c.muted}}.ch-grid{stroke:${c.line};stroke-width:1}`,
      `.ch-info-bg{fill:${c.bg}}.ch-info{fill:${WARN};fill-opacity:.08;stroke:${WARN};stroke-opacity:.35;stroke-width:1}`,
      `.ch-info-text{font:11.5px system-ui,sans-serif;fill:${c.fg}}`,
      `.ch-day{stroke:${c.line};stroke-width:1;stroke-dasharray:3 3}`,
      `.ch-zero{stroke:${c.muted};stroke-width:1}text{font-variant-numeric:tabular-nums}`,
      `.ch-pin{stroke:${c.fg};stroke-width:1.5;stroke-dasharray:4 4;opacity:.75}.ch-pin-dot{stroke:${c.bg};stroke-width:2}`,
      `.ch-pin-bar{stroke:${c.fg};stroke-width:1.5}`,
      `.ch-acc{stroke:${c.acc}}.ch-acc-area{fill:${c.acc};fill-opacity:.1}.ch-acc-tick{fill:${c.acc}}`,
      `.ch-ens-mean{stroke:${c.fg}}.ch-ens-op{stroke:${OFFICIAL}}.ch-ens-ctl{stroke:${c.fg}}.ch-ens-halo{stroke:${c.bg}}`,
    ].join("");
  async function makeChartFile() {
    const { model, run } = chartData;
    const title = chartUi.title.textContent;
    const subtitle =
      chartData.ensemble || chartData.multi || chartData.sounding
        ? chartUi.details.textContent // already says "Ensemble GFS/ECMWF/AIFS" or "Modelli a confronto"
        : `${meta.models.find((entry) => entry.id === model)?.label || model}${chartData.pick ? ` · ${chartData.pick}` : ""} · ${chartUi.details.textContent}`;
    // 4:5 portrait image (2160 × 2700 px): full format on Instagram, whole in chats; the panels stretch.
    // Drawn on 800 × 1000 points scaled up 2.7 times: texts smaller than in the page on the phone and taller panels,
    // so the axes get the same steps as on screen (on 600 × 750 the texts looked big and the steps doubled; on 1080
    // points, shrunk on screen, everything looked tiny). Margin in proportion (28 on 600)
    const OW = 800,
      OH = 1000,
      M = 36,
      K = 2.7,
      FOOT = 30; // sizes, margin, scale, space for "Realizzato da" at the bottom
    const EW = OW - 2 * M + CHART_R; // SVG width (on the right its inner margin replaces M)
    const TOP = M + 78; // title, subtitle and space before the charts
    const PB = { pad: 10, line: 19, font: 13 }; // pinned time box
    // value rows of the box: one per chart
    const pbLines = (pb) => (pb.table ? pb.table.rows.length : pb.rows.length);
    // the chart takes the whole height: the pinned time box sits over the chart, at the top next to its
    // line (like the card in the page), and never touches "Realizzato da" at the bottom
    const g = drawChart(EW, OH - TOP - FOOT - M);
    if (!g) throw new Error("niente da condividere");
    const c = chartColors();
    // width and height already at the final resolution: the browser rasterizes the SVG at that size (sharp)
    const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="${g.W * K}" height="${g.H * K}" viewBox="0 0 ${g.W} ${g.H}"><style>${chartCss(c)}</style>${g.markup}</svg>`;
    const [img, flag] = await Promise.all([
      new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () =>
          reject(new Error("grafico non convertibile in immagine"));
        im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      }),
      loadFlag(model, c.fg),
    ]);
    const cw = OW,
      chh = Math.max(OH, TOP + g.H + FOOT + M); // taller only if the panels do not fit
    const cv = document.createElement("canvas");
    cv.width = cw * K;
    cv.height = chh * K;
    const ctx = cv.getContext("2d");
    ctx.scale(K, K);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, cw, chh);
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = c.fg;
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText(title, M, M + 22, cw - 2 * M); // aligned with the chart titles
    let sx = M;
    if (flag) {
      // model flag (layers icon for the median) before the subtitle
      const fh = 15,
        fw = Math.round(fh * (flag.naturalWidth / flag.naturalHeight || 4 / 3));
      ctx.drawImage(flag, M, M + 37, fw, fh);
      if (flag.dataset.border) {
        ctx.strokeStyle = c.line;
        ctx.lineWidth = 1;
        ctx.strokeRect(M + 0.5, M + 37.5, fw - 1, fh - 1);
      }
      sx += fw + 8;
    }
    ctx.fillStyle = c.muted;
    ctx.font = `500 15px ${FONT}`;
    ctx.fillText(subtitle, sx, M + 50, cw - M - sx);
    ctx.drawImage(img, M, TOP, g.W, g.H);
    if (g.pinBox) {
      // as in the page: the line goes down to the box with time and values, towards the side with more room
      const pb = g.pinBox,
        lx = M + pb.x;
      const widthOf = (parts) =>
        parts.reduce((w, [t, b]) => {
          ctx.font = `${b ? 650 : 400} ${PB.font}px ${FONT}`;
          return w + ctx.measureText(t).width;
        }, 0);
      ctx.font = `400 ${PB.font}px ${FONT}`;
      // table (spaghetti), smaller: a row per line ("Ufficiale  3.7 °C  0.4 mm"), each column as wide as its widest
      // value, so the values of the same field are under each other
      const tb = pb.table,
        TF = 11.5, // table font
        TL = 16, // table line height
        COLGAP = 12; // between columns
      let labW = 0,
        colW = [];
      if (tb) {
        ctx.font = `400 ${TF}px ${FONT}`;
        labW = Math.max(
          ...tb.rows.map((r) => Math.ceil(ctx.measureText(r.t).width)),
        );
        colW = tb.cols.map(() => 0);
        ctx.font = `650 ${TF}px ${FONT}`;
        for (const r of tb.rows)
          r.vals.forEach(
            (v, k) =>
              (colW[k] = Math.max(
                colW[k],
                Math.ceil(ctx.measureText(v).width),
              )),
          );
      }
      const tableW = tb ? labW + colW.reduce((a, w) => a + COLGAP + w, 0) : 0;
      const HF = tb ? TF : PB.font, // box font and line height (smaller for the spaghetti)
        HL = tb ? TL : PB.line,
        HP = tb ? 8 : PB.pad;
      ctx.font = `400 ${HF}px ${FONT}`;
      const bw =
        Math.ceil(
          Math.max(
            ctx.measureText(pb.head).width,
            tableW,
            ...pb.rows.map(widthOf),
          ),
        ) +
        HP * 2 +
        4;
      const bh = HP * 2 + HL * (1 + pbLines(pb)) - 4;
      // at the top, below the title of the first chart, on the side of the line with more room
      const by = TOP + 24,
        bx = Math.max(
          M,
          Math.min(
            pb.x < pb.right / 2 ? lx + 10 : lx - bw - 10,
            M + pb.right - bw,
          ),
        );
      ctx.beginPath();
      ctx.roundRect(bx + 0.5, by + 0.5, bw, bh, 7);
      ctx.fillStyle = c.bg;
      ctx.fill();
      ctx.strokeStyle = c.line;
      ctx.lineWidth = 1;
      ctx.stroke();
      let ty = by + HP + HF;
      ctx.font = `400 ${HF}px ${FONT}`;
      ctx.fillStyle = c.muted;
      ctx.fillText(pb.head, bx + HP, ty);
      ctx.fillStyle = c.fg;
      if (tb) {
        for (const r of tb.rows) {
          ty += HL;
          let tx = bx + HP;
          ctx.font = `400 ${TF}px ${FONT}`;
          ctx.fillStyle = r.col || c.muted;
          ctx.fillText(r.t, tx, ty);
          tx += labW;
          ctx.font = `650 ${TF}px ${FONT}`;
          ctx.fillStyle = c.fg;
          r.vals.forEach((v, k) => {
            tx += COLGAP;
            ctx.fillText(v, tx + colW[k] - ctx.measureText(v).width, ty); // right-aligned, like the tooltip
            tx += colW[k];
          });
        }
      }
      for (const parts of pb.rows) {
        ty += PB.line;
        let tx = bx + PB.pad;
        for (const [t, b, col] of parts) {
          ctx.font = `${b ? 650 : 400} ${PB.font}px ${FONT}`;
          ctx.fillStyle = col || c.fg; // "Ufficiale" in the green of its line
          ctx.fillText(t, tx, ty);
          tx += ctx.measureText(t).width;
        }
      }
    }
    // bottom right only "Realizzato da signalkuppe.com", small (no data credits row)
    ctx.textAlign = "right";
    ctx.font = `700 9.5px ${FONT}`;
    ctx.fillStyle = c.fg;
    const site = "signalkuppe.com";
    ctx.fillText(site, cw - M, chh - M);
    const sw = ctx.measureText(site).width;
    ctx.font = `400 9.5px ${FONT}`;
    ctx.fillStyle = c.muted;
    ctx.fillText("Realizzato da ", cw - M - sw, chh - M);
    const blob = await new Promise((resolve) =>
      cv.toBlob(resolve, "image/jpeg", 0.92),
    );
    const slug = title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    return new File(
      [blob],
      `weathermaps-grafico-${slug || "localita"}-${model}-${run}.jpg`,
      { type: "image/jpeg" },
    );
  }
  function downloadFile(file) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  /** Share (phone menu; where missing, download) or Download: the same image. */
  async function chartImage(btn, share) {
    if (!chartData) return;
    btn.disabled = true;
    try {
      const file = await makeChartFile();
      const data = { files: [file] };
      if (share && navigator.canShare?.(data)) {
        try {
          await navigator.share(data);
        } catch (e) {
          if (e.name !== "AbortError") throw e;
        }
      } else {
        downloadFile(file);
      }
    } catch (e) {
      chartUi.details.textContent += ` · ${share ? "condivisione non riuscita" : "download non riuscito"}: ${e.message}`;
    } finally {
      btn.disabled = false;
    }
  }
  $("chart-share").addEventListener("click", (e) =>
    chartImage(e.currentTarget, true),
  );
  $("chart-download").addEventListener("click", (e) =>
    chartImage(e.currentTarget, false),
  );

  /** 3–5 "round" values between lo and hi for the axis. */
  function niceTicks(lo, hi, n = 3) {
    const raw = (hi - lo) / n || 1;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step =
      [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) || 10 * mag;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step)
      out.push(+v.toFixed(6));
    return out;
  }
  const dirName = (u, v) => {
    if (u == null || v == null || Math.hypot(u, v) < 1) return "";
    return DIRS[
      Math.round((((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360) / 45) % 8
    ];
  };

  /** Draws the meteogram in the dialog; with `exportW` it returns instead the SVG exportW wide (for the image). */
  /** Ensemble spaghetti: one line per member (thin, coloured), the operational run of the same cycle ("ufficiale") in green,
   *  the control (GFS) dashed and the thick mean;
   *  temperature at 850 hPa or freezing level on top (chosen in the header), 6-hourly precipitation below. Tooltip with mean and spread of the members. */
  function drawEnsemble(exportW, exportH) {
    const { ensemble: E, run } = chartData;
    const t0 = runDate(run).getTime();
    const W = exportW || Math.max(280, chartUi.body.clientWidth);
    const R = exportW ? CHART_R : 14; // in the dialog the last day label is enough on the right (no precipitation scale); in the image it acts as a margin
    let L = CHART_AXIS, // tightened onto the axis numbers (see below)
      pw = W - L - R;
    const HEAD = 36,
      GAP = 32,
      AXIS = 34;
    const steps = E.steps,
      x0 = 0,
      x1 = steps[steps.length - 1];
    const X = (h) => L + ((h - x0) / (x1 - x0 || 1)) * pw;
    const fmt = (x, d) => (x == null ? "—" : x.toFixed(d).replace("-", "−"));
    const mean = (rows) =>
      steps.map((_, i) => {
        const v = rows.map((r) => r[i]).filter((x) => x != null);
        return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      });
    const ctl = E.control ? E.members.indexOf(E.control) : -1; // the ECMWF open-data ensemble has no control
    const op = chartData.op; // operational run of the same cycle, if downloaded
    const hzero = !!E.hzero && chartContext?.ensField === "hzero";
    const clim = hzero ? null : chartData.clim; // 1991-2020 normals: only for the temperature
    const panels = [
      hzero
        ? {
            title: "Zero termico",
            short: "Zero termico",
            unit: "m",
            rows: E.hzero,
            op: op?.hzero,
            dec: 0,
            ph: 170,
          }
        : {
            title: "Temperatura 850 hPa",
            short: "T 850 hPa",
            unit: "°C",
            rows: E.t850,
            op: op?.t850,
            dec: 1,
            zero: true,
            ph: 170,
            clim,
          },
      {
        title: "Pioggia",
        short: "Pioggia 6h",
        rain: true,
        unit: "mm in 6 ore",
        rows: E.tp,
        op: op?.tp,
        dec: 1,
        min: 2,
        floor0: true,
        ph: 110,
      },
    ];
    // legend below the axis: what the lines are, in several columns
    const legend = [
      ...(op
        ? [
            {
              label: "Ufficiale",
              attrs: `stroke="${OFFICIAL}" stroke-width="3"`,
            },
          ]
        : []),
      ...(ctl >= 0
        ? [
            {
              label: "Controllo",
              attrs:
                'class="ch-ens-ctl" stroke-width="1.6" stroke-dasharray="4 3"',
            },
          ]
        : []),
      { label: "Media", attrs: 'class="ch-ens-mean" stroke-width="3"' },
      ...(clim
        ? [
            {
              label: "1991–2020",
              attrs: `stroke="${CLIM_RED}" stroke-width="2.5"`,
            },
          ]
        : []),
    ];
    const legPer = Math.max(2, Math.floor(W / 170)),
      LEG = 8 + Math.ceil(legend.length / legPer) * 18;
    // height: the image's or, in the dialog, all the available one (the panels stretch)
    const fitH =
      exportH ||
      (chartUi.body.clientHeight > 320 ? chartUi.body.clientHeight - 12 : null);
    const avail = fitH
      ? fitH - AXIS - LEG - panels.length * (HEAD + GAP) + GAP
      : null;
    if (avail) {
      const tot = panels.reduce((a, p) => a + p.ph, 0);
      for (const p of panels) p.ph = Math.max(60, (p.ph / tot) * avail);
    }
    const svg = [];
    let top = HEAD;
    const tickText = (t) => fmt(t, Math.abs(t) < 10 && t % 1 ? 1 : 0);
    for (const p of panels) {
      p.mean = mean(p.rows);
      const vals = [
        ...p.rows.flat(),
        ...(p.clim || []),
        ...(p.op || []),
      ].filter((x) => x != null);
      let lo = p.floor0 ? 0 : Math.min(...vals),
        hi = Math.max(p.min ?? -Infinity, ...vals);
      if (p.zero) {
        lo = Math.min(lo, 0);
        hi = Math.max(hi, 0);
      }
      p.ticks = niceTicks(lo, hi, 4);
      p.lo = Math.min(lo, p.ticks[0]);
      p.hi = Math.max(hi, p.ticks[p.ticks.length - 1]);
    }
    {
      // the chart starts right after the widest axis number (11-11.5 px, ~6.6 px per digit)
      const chars = Math.max(
        ...panels.flatMap((p) => p.ticks.map((t) => tickText(t).length)),
      );
      L = Math.ceil(chars * 6.6) + 5;
      pw = W - L - R;
    }
    for (const p of panels) {
      const { ticks, lo, hi } = p;
      const bot = top + p.ph;
      const Y = (y) => bot - ((y - lo) / (hi - lo || 1)) * p.ph;
      Object.assign(p, { top, bot, Y });
      svg.push(
        `<text class="ch-title" x="0" y="${top - 20}">${p.title}<tspan class="ch-note" dx="4">(${p.unit})</tspan></text>`,
      );
      for (const t of ticks) {
        svg.push(
          `<line class="ch-grid" x1="${L}" x2="${L + pw}" y1="${Y(t)}" y2="${Y(t)}"/>`,
        );
        svg.push(
          `<text class="ch-tick" x="${L - 4}" y="${Y(t) + 3.5}" text-anchor="end">${tickText(t)}</text>`,
        );
      }
      if (p.zero && lo < 0 && hi > 0)
        svg.push(
          `<line class="ch-zero" x1="${L}" x2="${L + pw}" y1="${Y(0)}" y2="${Y(0)}"/>`,
        );
      const path = (row) => {
        let d = "",
          pen = false;
        row.forEach((v, i) => {
          if (v == null) {
            pen = false;
            return;
          }
          d += `${pen ? "L" : "M"}${X(steps[i]).toFixed(1)},${Y(v).toFixed(1)}`;
          pen = true;
        });
        return d;
      };
      // perturbed members: rainbow like the classic charts, thin and slightly transparent
      p.rows.forEach((row, k) => {
        if (k === ctl) return;
        const hue = Math.round((k * 300) / p.rows.length);
        svg.push(
          `<path d="${path(row)}" fill="none" stroke="hsl(${hue} 70% 50%)" stroke-width="0.8" stroke-opacity="0.6" stroke-linejoin="round"/>`,
        );
      });
      // 1991-2020 climatology of the day and hour: solid red, thicker than the members
      if (p.clim)
        svg.push(
          `<path d="${path(p.clim)}" fill="none" stroke="${CLIM_RED}" stroke-width="${exportW ? 1.6 : 2}" stroke-linejoin="round" stroke-linecap="round"/>`,
        );
      svg.push(
        `<path class="ch-ens-mean" d="${path(p.mean)}" fill="none" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`,
      );
      // control (the unperturbed member, lower resolution than the operational run): dashed, in the text colour
      if (ctl >= 0)
        svg.push(
          `<path class="ch-ens-ctl" d="${path(p.rows[ctl])}" fill="none" stroke-width="${exportW ? 1 : 1.2}" stroke-dasharray="4 3" stroke-linejoin="round"/>`,
        );
      // operational run above everything, in green, with an edge in the background colour that separates it from the
      // spaghetti
      if (p.op) {
        const d = path(p.op);
        svg.push(
          `<path class="ch-ens-halo" d="${d}" fill="none" stroke-width="${exportW ? 2.4 : 3}" stroke-linejoin="round" stroke-linecap="round"/>`,
          `<path class="ch-ens-op" d="${d}" fill="none" stroke-width="${exportW ? 1.4 : 1.8}" stroke-linejoin="round" stroke-linecap="round"/>`,
        );
      }
      top = bot + GAP + HEAD;
    }
    const yBot = panels[panels.length - 1].bot;
    const H = yBot + AXIS + LEG;
    legend.forEach((e, i) => {
      const x = (i % legPer) * (W / legPer),
        y = yBot + AXIS + 4 + Math.floor(i / legPer) * 18;
      svg.push(
        `<line ${e.attrs} x1="${x}" x2="${x + 18}" y1="${y}" y2="${y}" stroke-linecap="round"/>`,
        `<text class="ch-leg" x="${x + 23}" y="${y + 4}"><tspan>${e.label}</tspan></text>`,
      );
    });
    // days at midnight (Rome time), labels only if there is room
    const hourOf = (h) =>
      +new Date(t0 + h * 3600e3).toLocaleString("it-IT", {
        timeZone: "Europe/Rome",
        hour: "2-digit",
        hour12: false,
      });
    const perDay = pw / ((x1 - x0) / 24);
    const labelEvery = perDay >= 34 ? 1 : perDay >= 17 ? 2 : 4;
    let nDay = 0;
    for (let h = Math.floor(x0) + 1; h <= x1; h++) {
      if (hourOf(h) % 24 !== 0) continue;
      svg.push(
        `<line class="ch-day" x1="${X(h)}" x2="${X(h)}" y1="${HEAD + 2}" y2="${yBot}"/>`,
      );
      if (nDay++ % labelEvery) continue;
      const d = new Date(t0 + h * 3600e3).toLocaleDateString("it-IT", {
        timeZone: "Europe/Rome",
        ...(perDay >= 52
          ? { weekday: "short", day: "numeric" }
          : { day: "numeric" }),
      });
      svg.push(
        `<text class="ch-tick" x="${X(h)}" y="${yBot + 16}" text-anchor="middle" font-weight="600">${d}</text>`,
      );
    }
    // values at a step in a table: Ufficiale (the operational run, if any) and Media, one row per chart; for tooltip,
    // pinned time card and image
    // a column per chart (the same field under each other, easy to compare), a row per line
    const valueTable = (i) => {
      const series = [
        ...(op
          ? [{ t: "Ufficiale", col: OFFICIAL, at: (p) => p.op?.[i] }]
          : []),
        { t: "Media", at: (p) => p.mean[i] },
        // 1991-2020 climatology: temperature only, a dash under precipitation
        ...(clim
          ? [{ t: "Cli.No.", col: CLIM_RED, at: (p) => p.clim?.[i] }]
          : []),
      ]; // climate normal 1991-2020
      const rows = series.map(({ t, col, at }) => ({
        t,
        col,
        vals: panels.map((p) =>
          at(p) == null ? "—" : `${fmt(at(p), p.dec)} ${unitOf(p)}`,
        ),
      }));
      if (rows.every((r) => r.vals.every((x) => x === "—"))) return null;
      return { cols: panels.map((p) => p.short), rows };
    };
    const unitOf = (p) => (p.rain ? "mm" : p.unit);
    const pin = chartPin != null && steps.includes(chartPin) ? chartPin : null;
    if (exportW) {
      // pinned time: line on the chart and box with time and values next to it, at the top (like the other charts)
      if (pin != null)
        svg.push(
          `<line class="ch-pin" x1="${X(pin)}" x2="${X(pin)}" y1="${HEAD + 2}" y2="${yBot}"/>`,
        );
      const i = steps.indexOf(pin);
      const pinBox =
        pin == null
          ? null
          : {
              x: X(pin),
              right: X(x1),
              head: `${fmtLocal(new Date(t0 + pin * 3600e3))} · +${pin}h`,
              rows: [],
              table: valueTable(i),
            };
      return { markup: svg.join(""), W, H, pinBox };
    }
    const rowsHtml = (st) => {
      const tb = valueTable(steps.indexOf(st));
      if (!tb) return "";
      // a row per line, the fields in columns (the units tell them apart): "Ufficiale  3.7 °C  0.4 mm"
      return (
        `<div class="ens-vals" style="grid-template-columns:auto${" auto".repeat(tb.cols.length)}">` +
        tb.rows
          .map(
            (r) =>
              `<span class="h"${r.col ? ` style="color:${r.col}"` : ""}>${r.t}</span>` +
              r.vals.map((v) => `<b>${v}</b>`).join(""),
          )
          .join("") +
        "</div>"
      );
    };
    const headOf = (st) => `${fmtLocal(new Date(t0 + st * 3600e3))} · +${st}h`;
    mountTimeChart({
      svg,
      W,
      H,
      L,
      pw,
      x0,
      x1,
      steps,
      X,
      HEAD,
      yBot,
      rowsHtml,
      headOf,
      pin,
      label: "Spaghetti dell'ensemble",
    });
  }

  /** Point card of the charts: a click or a tap shows the values at that time (or level) in a light card with a ✕;
   *  another click moves it, dragging moves it too. While it is open the shared image carries that time (chartPin).
   *  With the mouse, without a card, hovering reads the values in the dark tooltip. */
  const TIP_CLOSE = `<button type="button" class="chart-tip-close" data-act="remove" aria-label="Chiudi">✕</button>`;
  const TIP_SLOP = 8; // px: beyond that a press is a drag
  /** Vertical position of a chart tooltip inside the visible part of the dialog: near the bottom it must not
   *  overflow, otherwise the dialog grows and the scrollbar appears. */
  function tipTop(tip, top) {
    const b = chartUi.body;
    return `${Math.max(b.scrollTop + 4, Math.min(top, b.scrollTop + b.clientHeight - tip.offsetHeight - 4))}px`;
  }
  /** By touch: a tap outside the chart (titles, legend) closes the reading tooltip (not the pinned time card,
   *  which has its own ✕). A property, not a listener: at every redraw the previous handler is replaced. */
  function closeTipOutside(
    tip,
    hide,
    canClose = () => !tip.classList.contains("pinned"),
  ) {
    chartUi.body.onpointerdown = (ev) => {
      if (ev.pointerType === "mouse" || tip.hidden || !canClose()) return;
      if (ev.target.closest?.("[id$='-hit'], .chart-tip")) return;
      hide();
    };
  }

  function mountTimeChart({
    svg,
    W,
    H,
    L,
    pw,
    x0,
    x1,
    steps,
    X,
    HEAD,
    yBot,
    rowsHtml,
    headOf,
    label,
    pin,
  }) {
    svg.push(
      `<line class="ch-cursor" id="ch-cursor" x1="0" x2="0" y1="${HEAD + 2}" y2="${yBot}" visibility="hidden"/>`,
      `<line class="ch-cursor pinned" id="ch-pinline" x1="0" x2="0" y1="${HEAD + 2}" y2="${yBot}" visibility="hidden"/>`,
    );
    svg.push(
      `<rect id="ch-hit" x="${L}" y="0" width="${pw}" height="${yBot}" fill="transparent"/>`,
    );
    chartUi.body.innerHTML =
      `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${label}">${svg.join("")}</svg>` +
      '<div class="chart-tip" hidden></div>';
    const svgEl = chartUi.body.querySelector("svg"),
      tip = chartUi.body.querySelector(".chart-tip"),
      cursor = svgEl.querySelector("#ch-cursor"),
      pinLine = svgEl.querySelector("#ch-pinline"),
      hit = svgEl.querySelector("#ch-hit");
    const stepAt = (clientX) => {
      const r = svgEl.getBoundingClientRect();
      const h =
        x0 + (((clientX - r.left) * (W / r.width) - L) / pw) * (x1 - x0);
      let i = 0;
      for (let k = 1; k < steps.length; k++)
        if (Math.abs(steps[k] - h) < Math.abs(steps[i] - h)) i = k;
      return steps[i];
    };
    // reading tooltip (dark, mouse hover) or point card (light, with ✕)
    const showAt = (st, clientX, clientY, pinned = false) => {
      cursor.setAttribute("x1", X(st));
      cursor.setAttribute("x2", X(st));
      cursor.setAttribute("visibility", pinned ? "hidden" : "visible");
      tip.classList.toggle("pinned", pinned);
      tip.innerHTML =
        `<div class="t"><span>${headOf(st)}</span>${pinned ? TIP_CLOSE : ""}</div>` +
        rowsHtml(st);
      tip.hidden = false;
      const br = chartUi.body.getBoundingClientRect();
      const cx = clientX - br.left,
        w = tip.offsetWidth;
      tip.style.left = `${Math.max(4, Math.min(cx + 14 + w > br.width ? cx - 14 - w : cx + 14, br.width - w - 4))}px`;
      tip.style.top = tipTop(
        tip,
        clientY - br.top + chartUi.body.scrollTop - 20,
      );
    };
    const hide = () => {
      tip.hidden = true;
      cursor.setAttribute("visibility", "hidden");
    };
    const renderPin = () => {
      const on = chartPin != null && steps.includes(chartPin);
      pinLine.setAttribute("visibility", on ? "visible" : "hidden");
      if (!on) return;
      pinLine.setAttribute("x1", X(chartPin));
      pinLine.setAttribute("x2", X(chartPin));
    };
    // point card at the top, next to its line
    const showPinTip = () => {
      const r = svgEl.getBoundingClientRect();
      showAt(
        chartPin,
        r.left + (X(chartPin) / W) * r.width,
        chartUi.body.getBoundingClientRect().top + 4,
        true,
      );
    };
    const pinAt = (st) => {
      chartPin = st;
      renderPin();
      showPinTip();
    };
    const unpin = () => {
      chartPin = null;
      renderPin();
      hide();
    };
    tip.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-act=remove]")) unpin();
    });
    mountPointCard(hit, {
      stepAt,
      pinAt,
      read: (st, ev) => showAt(st, ev.clientX, ev.clientY),
      hide,
    });
    closeTipOutside(tip, hide);
    clearChartPin = unpin;
    renderPin(); // redraw (dialog resized): the card stays
    if (pin != null) showPinTip();
  }
  /** Pointer handling of the point card (see TIP_CLOSE) on a chart's hit area: press (mouse) or tap (touch) opens
   *  it at that time, dragging moves it (by touch only horizontally: vertically the page scrolls); with the mouse and
   *  no card open, hovering reads the values. */
  function mountPointCard(hit, { stepAt, pinAt, read, hide }) {
    let press = null;
    hit.addEventListener("pointerdown", (ev) => {
      if (ev.button > 0) return; // right button: nothing
      press = { x0: ev.clientX, moved: false, mouse: ev.pointerType === "mouse" };
      if (press.mouse) {
        hit.setPointerCapture?.(ev.pointerId);
        pinAt(stepAt(ev.clientX));
      }
    });
    hit.addEventListener("pointermove", (ev) => {
      const st = stepAt(ev.clientX);
      if (press) {
        if (!press.moved && Math.abs(ev.clientX - press.x0) <= TIP_SLOP) return;
        press.moved = true;
        if (st !== chartPin) pinAt(st);
        return;
      }
      if (ev.pointerType === "mouse" && chartPin == null) read(st, ev);
    });
    const end = (ev) => {
      if (press && !press.mouse && !press.moved && ev.type === "pointerup")
        pinAt(stepAt(ev.clientX)); // tap: the card there (on another point it moves)
      press = null;
    };
    hit.addEventListener("pointerup", end);
    hit.addEventListener("pointercancel", end); // the browser took the vertical scroll
    hit.addEventListener("pointerleave", (ev) => {
      if (ev.pointerType === "mouse" && !press && chartPin == null) hide();
    });
    // no browser menu or selection on a long press or a right click
    hit.addEventListener("contextmenu", (ev) => ev.preventDefault());
  }

  // ---------- model comparison: accumulated precipitation or temperature at 850 hPa of all models and the
  // median at the place, from the meteogram series. Runs start at different hours: the chart starts at the start of the
  // most recent run and precipitation is summed from there, so the lines start together from 0 (like on Wetterzentrale).
  const MULTI_COLORS = {
    gfs: "#51cf66",
    ecmwf: "#20c997",
    "ecmwf-hres": "#0ca678",
    aifs: "#66d9e8",
    "icon-d2": "#fab005",
    "icon-2i": "#fd7e14",
    "icon-2i-ruc": "#ffc078",
    "icon-ch1": "#f06595",
    "icon-ch2": "#cc5de8",
    arome: "#4dabf7",
    "arome-hd": "#1c7ed6",
    wrf: "#ff6b6b",
    moloch: "#e8590c",
    bolam: "#b197fc", // lavender: GFS (its driver) is green
    "moloch-isac": "#c2255c",
    // the median: thick, in the text colour (like the spaghetti mean)
  };
  /** Family of a model for the comparison: ECMWF (its global models and those driven by the IFS) or GFS (GFS and
   *  those driven by it, e.g. BOLAM and MOLOCH-ISAC); null for the others (ICON-D2, AROME, WRF) and the median. */
  function modelFamily(m) {
    if (["ecmwf", "ecmwf-hres", "aifs"].includes(m.id) || m.base === "IFS") return "ecmwf";
    if (m.id === "gfs" || m.base === "GFS") return "gfs";
    return null;
  }
  /** Groups in the comparison menu besides "all": which models they have and how the header names them.
   *  "lam": every limited-area model, whatever drives it. */
  const MULTI_GROUPS = {
    ecmwf: { has: (m) => modelFamily(m) === "ecmwf", text: "base ECMWF" },
    gfs: { has: (m) => modelFamily(m) === "gfs", text: "base GFS" },
    lam: {
      has: (m) => m.id !== "mean" && m.base !== "globale",
      text: "solo LAM",
    },
  };
  /** Median of the lines (same hours as theirs), where at least two models have a value. */
  function familyMedian(lines) {
    const at = (l, h) => {
      const p = l.pts;
      if (h < p[0][0] - 1e-6 || h > p[p.length - 1][0] + 1e-6) return null;
      for (let i = 1; i < p.length; i++)
        if (p[i][0] >= h - 1e-6)
          return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (h - p[i - 1][0])) / (p[i][0] - p[i - 1][0] || 1);
      return p[0][1];
    };
    const hours = [...new Set(lines.flatMap((l) => l.pts.map(([h]) => h)))].sort((a, b) => a - b);
    const out = [];
    for (const h of hours) {
      const vals = lines.map((l) => at(l, h)).filter((x) => x != null).sort((a, b) => a - b);
      if (vals.length < 2) continue;
      const k = vals.length >> 1;
      out.push([h, vals.length % 2 ? vals[k] : (vals[k - 1] + vals[k]) / 2]);
    }
    return out;
  }
  /** Models that can go in the comparison of `v`: those with a complete run that has the field (not the median). */
  function multiCandidates(v) {
    return meta.models.filter(
      (m) =>
        m.id !== "mean" &&
        (runs[m.id] || []).some((x) => !x.incoming && x.variables?.[v]),
    );
  }
  /** The meteogram is the median's, where its models can be chosen (not the ensemble, comparison or sounding). */
  function medianPick() {
    const c = chartContext;
    return !!c && c.model === "mean" && !c.multi && !c.ensemble && !c.sounding;
  }
  /** Models that can go in the median's meteogram: those with a complete run, except ICON-2I RUC (a newer run of
   *  ICON-2I: it would count the same model twice, it is left out of the published median too, app/mean.py). */
  function medianCandidates() {
    return meta.models.filter(
      (m) =>
        m.id !== "mean" &&
        m.id !== "icon-2i-ruc" &&
        (runs[m.id] || []).some((x) => !x.incoming),
    );
  }
  const MEDIAN_ACCUM = new Set(["tp", "sf"]); // totals since the start of the run; the others are instantaneous
  const memberSeries = new Map(); // (model, run, point) -> meteogram promise: ticking again downloads nothing
  /** Meteogram of the median of some models at the place, in the format of getSeries, on the steps of the median's
   *  run `run`, as app/mean.py computes it on the maps: each model with its latest complete run; precipitation and
   *  snow as the median of what falls in each interval, summed; the other fields as the median of the values at that
   *  time; the terrain as the median of the models' terrain. A model joins where it has the step (those started
   *  after the median's run from their first steps); a missing total of a model every 6 hours (AIFS) is interpolated
   *  between the two steps around it. */
  async function medianSeries(ids, run, lat, lon) {
    const T0 = runDate(run).getTime();
    if (memberSeries.size > 60) memberSeries.clear();
    const got = (
      await Promise.all(
        ids.map(async (id) => {
          const r = (runs[id] || []).find((x) => !x.incoming);
          if (!r) return null;
          const key = `${id}|${r.run}|${lat}|${lon}`;
          if (!memberSeries.has(key))
            memberSeries.set(
              key,
              getSeries(id, r.run, lat, lon).catch((e) => {
                memberSeries.delete(key);
                throw e;
              }),
            );
          try {
            const s = await memberSeries.get(key);
            const vars = {};
            for (const [k, v] of Object.entries(s.vars || {}))
              vars[k] = new Map(
                v.steps
                  .map((st, i) => [st, v.values[i]])
                  .filter(([, x]) => x != null),
              );
            return { off: Math.round((T0 - runDate(r.run).getTime()) / 3600e3), vars };
          } catch {
            return null; // e.g. outside the model's domain
          }
        }),
      )
    ).filter(Boolean);
    const median = (vals) => {
      vals.sort((a, b) => a - b);
      const k = vals.length >> 1;
      return vals.length % 2 ? vals[k] : (vals[k - 1] + vals[k]) / 2;
    };
    // a model's total at a step: its value, or between the two around it when they are at most 6 hours apart
    const total = (at, st) => {
      if (st === 0) return 0;
      if (at.has(st)) return at.get(st);
      let a = 0,
        b = null;
      for (const x of at.keys()) {
        if (x < st && x > a) a = x;
        if (x > st && (b == null || x < b)) b = x;
      }
      if (st < 0 || b == null || b - a > 6 || (a > 0 && !at.has(a))) return null;
      const va = a ? at.get(a) : 0;
      return va + ((at.get(b) - va) * (st - a)) / (b - a);
    };
    const max = meta.models.find((m) => m.id === "mean")?.max_step ?? 192;
    const steps = meta.steps.filter((s) => s > 0 && s <= max);
    const out = { lat, lon, vars: {} };
    for (const k of new Set(got.flatMap((m) => Object.keys(m.vars)))) {
      const members = got.filter((m) => m.vars[k]?.size);
      if (!members.length) continue;
      if (k === "orog") {
        out.vars[k] = { steps: [3], values: [median(members.map((m) => m.vars[k].values().next().value))] };
        continue;
      }
      const v = { steps: [], values: [] };
      let cum = 0,
        last = 0;
      for (const s of steps) {
        const vals = [];
        for (const m of members) {
          const at = m.vars[k];
          if (MEDIAN_ACCUM.has(k)) {
            const a = m.off + last,
              b = m.off + s;
            if (a < 0) continue;
            const ta = total(at, a),
              tb = total(at, b);
            if (ta != null && tb != null) vals.push(Math.max(0, tb - ta));
          } else if (at.has(m.off + s)) vals.push(at.get(m.off + s));
        }
        if (!vals.length) continue; // no model for this step: it flows into the next one
        if (MEDIAN_ACCUM.has(k)) {
          cum += median(vals);
          last = s;
          v.values.push(cum);
        } else v.values.push(median(vals));
        v.steps.push(s);
      }
      if (v.steps.length) out.vars[k] = v;
    }
    return out;
  }
  /** The menu of the compared models: the group in use and one tick per model, in its line colour. */
  function fillMultiMenu(all, shown, family, picked) {
    const on = new Set(shown.map((m) => m.id));
    const n = all.filter((m) => on.has(m.id)).length;
    const group = picked ? null : family || "";
    for (const b of chartUi.groups.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b.dataset.f === group));
    // the button shows the choice: the group with its icon, or how many models
    if (picked)
      chartUi.family.replaceChildren(n === 1 ? "1 modello" : `${n} modelli`);
    else {
      const b = chartUi.groups.querySelector(`[data-f="${group}"]`);
      const flag = b.querySelector(".flag"); // only the flags: "Tutti i modelli" stays plain text
      chartUi.family.replaceChildren(
        ...(flag ? [flag.cloneNode(true)] : []),
        b.textContent.trim(),
      );
    }
    chartUi.count.textContent = `${n} di ${all.length}`;
    // same models as before: only the ticks change, so the keyboard focus stays where it is
    const inputs = [...chartUi.checks.querySelectorAll("input")];
    if (inputs.map((i) => i.value).join() === all.map((m) => m.id).join()) {
      for (const i of inputs) i.checked = on.has(i.value);
      return;
    }
    chartUi.checks.replaceChildren(
      ...all.map((m) => {
        const label = document.createElement("label");
        label.className = "cf-check";
        label.title = m.label || m.id;
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = m.id;
        input.checked = on.has(m.id);
        label.style.setProperty("--c", MULTI_COLORS[m.id] || "#adb5bd");
        const name = document.createElement("span");
        name.textContent = shortLabel(m.id);
        label.append(input, name);
        return label;
      }),
    );
  }
  /** Comparison header: "Modelli a confronto · what · period". On phones only the period: field and family are
   *  already written in the controls next to it (see .cd-long in style.css). */
  function multiDetails(what, period = "") {
    // texts made here (field, family, dates): no user input
    chartUi.details.innerHTML =
      `<span class="cd-long">Modelli a confronto · ${what}${period ? " · " : ""}</span>${period}`;
  }
  let multiLoad = 0; // latest load: with several ticks in a row only the last one draws
  /** `keep`: the chart on screen stays until the new one is ready (change of models, no flash at every tick). */
  async function loadMulti({ keep = false } = {}) {
    const request = chartContext;
    const load = ++multiLoad;
    const v = request.multi;
    const family = request.family || null;
    const picked = request.models || null; // ticked one by one
    for (const b of chartUi.multi.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b.dataset.v === v));
    // all models and the published median, a group, or the ticked ones: the median of the last two is computed here
    const models = picked
      ? meta.models.filter((m) => m.id !== "mean" && picked.includes(m.id))
      : family
        ? meta.models.filter(MULTI_GROUPS[family].has)
        : meta.models;
    chartUi.models.setAttribute("aria-label", "Modelli a confronto");
    fillMultiMenu(multiCandidates(v), models, family, picked);
    const what =
      (v === "t850" ? "temperatura a 850 hPa" : "precipitazione cumulata") +
      (picked
        ? ` · ${models.length} ${models.length === 1 ? "modello" : "modelli"}`
        : family
          ? ` · ${MULTI_GROUPS[family].text}`
          : "");
    multiDetails(what);
    chartUi.warn.hidden = true;
    if (keep && chartData) clearChartPin();
    else {
      chartUi.body.innerHTML =
        '<div class="chart-empty">Carico il grafico…</div>';
      chartData = null;
    }
    chartPin = null;
    writeChartHash();
    const { lat, lon } = request.place;
    if (!models.length) {
      chartData = null;
      chartUi.body.innerHTML =
        '<div class="chart-empty">Spunta almeno un modello.</div>';
      return;
    }
    const got = await Promise.all(
      models.map(async (m) => {
        const r = (runs[m.id] || []).find(
          (x) => !x.incoming && x.variables?.[v],
        );
        if (!r) return null;
        try {
          const sv = (await getSeries(m.id, r.run, lat, lon)).vars?.[v];
          return sv ? { id: m.id, run: r.run, sv } : null;
        } catch {
          return null;
        }
      }),
    );
    if (chartContext !== request || load !== multiLoad || !chartUi.dialog.open)
      return;
    const ok = got.filter(Boolean);
    if (!ok.length) {
      chartData = null;
      chartUi.body.innerHTML =
        '<div class="chart-empty">Nessun modello ha dati in questo punto.</div>';
      return;
    }
    const T0 = Math.max(...ok.map((m) => runDate(m.run).getTime()));
    // the map's period in hours from T0; it cannot start before T0 (some model would have no data there)
    const refT = request.run ? runDate(request.run).getTime() : T0;
    let s0 = Math.max(0, (refT + (request.from || 0) * 3600e3 - T0) / 3600e3);
    let s1 = (refT + (request.until ?? 384) * 3600e3 - T0) / 3600e3;
    if (!(s1 > s0)) ((s0 = 0), (s1 = Infinity)); // period entirely before the common time: the whole range
    if (request.run && s1 < Infinity) {
      const at = (h) => new Date(T0 + h * 3600e3);
      const period =
        s0 > 0
          ? fmtSpan(at(s0), at(s1), { month: false })
          : `fino a ${fmtLocal(at(s1))}`;
      multiDetails(what, period);
    }
    // each model: accumulated since its start (0 at the start of the run), brought back to 0 at the start of the period
    const lines = ok
      .map((m) => {
        const start = runDate(m.run).getTime();
        const pts = [[(start - T0) / 3600e3, 0]];
        m.sv.steps.forEach((st, i) => {
          if (m.sv.values[i] != null)
            pts.push([(start + st * 3600e3 - T0) / 3600e3, m.sv.values[i]]);
        });
        const at = (h) => {
          for (let i = 1; i < pts.length; i++)
            if (pts[i][0] >= h) {
              const [ha, va] = pts[i - 1],
                [hb, vb] = pts[i];
              return va + ((vb - va) * (h - ha)) / (hb - ha || 1);
            }
          return null;
        };
        // the outputs inside the period, plus the values interpolated at its two ends (the models' steps differ)
        const clip = (src) => {
          if (!src.length) return []; // no value from this model (e.g. 850 hPa missing in the whole run)
          const first = src[0][0],
            last = src[src.length - 1][0];
          const atSrc = (h) => {
            if (h < first || h > last) return null;
            for (let i = 1; i < src.length; i++)
              if (src[i][0] >= h)
                return (
                  src[i - 1][1] +
                  ((src[i][1] - src[i - 1][1]) * (h - src[i - 1][0])) /
                    (src[i][0] - src[i - 1][0] || 1)
                );
            return src[0][1];
          };
          const a = atSrc(s0),
            b = s1 < Infinity ? atSrc(s1) : null;
          return [
            ...(a != null ? [[s0, a]] : []),
            ...src.filter(([h]) => h > s0 && h < s1),
            ...(b != null && s1 > s0 ? [[s1, b]] : []),
          ];
        };
        let out;
        if (v === "tp") {
          // precipitation: sum from the start of the period
          const base = at(s0) ?? 0;
          out = clip(pts).map(([h, x]) => [h, Math.max(0, x - base)]);
        } else {
          // temperature: the real values (the 0 point at the start of the run only applies to precipitation)
          out = clip(pts.slice(1));
        }
        const mean = m.id === "mean";
        return {
          id: m.id,
          label: mean ? "Mediana" : shortLabel(m.id),
          mean,
          color: mean ? null : MULTI_COLORS[m.id] || "#adb5bd",
          pts: out,
          run: m.run,
        };
      })
      .filter((l) => l.pts.length > 1);
    if (family || picked) {
      const med = familyMedian(lines);
      if (med.length > 1)
        lines.push({ id: "mean", label: "Mediana", mean: true, color: null, pts: med, run: lines[0]?.run });
    }
    chartData = {
      multi: v,
      lines,
      t0: T0,
      model: "mean",
      run: ok[0].run,
      from: 0,
      until: 384,
    };
    drawChart();
  }

  function drawMulti(exportW, exportH) {
    const { lines, t0, multi } = chartData;
    const temp = multi === "t850";
    const unit = temp ? "°C" : "mm";
    const W = exportW || Math.max(280, chartUi.body.clientWidth);
    const R = exportW ? CHART_R : 14,
      HEAD = 36,
      AXIS = 34;
    const steps = [
      ...new Set(lines.flatMap((l) => l.pts.map(([h]) => h))),
    ].sort((a, b) => a - b);
    const x0 = steps[0],
      x1 = steps[steps.length - 1];
    const valueAt = (l, h) => {
      const p = l.pts;
      if (h > p[p.length - 1][0] + 1e-6) return null; // beyond the end of the model
      for (let i = 1; i < p.length; i++)
        if (p[i][0] >= h)
          return (
            p[i - 1][1] +
            ((p[i][1] - p[i - 1][1]) * (h - p[i - 1][0])) /
              (p[i][0] - p[i - 1][0] || 1)
          );
      return p[0][1];
    };
    const fmt = (x) => (x == null ? "—" : x.toFixed(1).replace("-", "−"));
    const vals = lines.flatMap((l) => l.pts.map(([, x]) => x));
    let lo = temp ? Math.min(0, ...vals) : 0;
    const hi = Math.max(temp ? 0 : 2, ...vals);
    const ticks = niceTicks(lo, hi, 4);
    lo = Math.min(lo, ticks[0]);
    const top = HEAD,
      tickText = (t) => (t % 1 ? t.toFixed(1) : String(t)).replace("-", "−");
    const L =
        Math.ceil(Math.max(...ticks.map((t) => tickText(t).length)) * 6.6) + 5,
      pw = W - L - R;
    // legend below the axis: colour and name, in several columns
    const legValue = (l) => (temp ? "" : ` ${fmt(l.pts.at(-1)[1])} ${unit}`);
    // columns as wide as the longest entry (swatch, name and total, e.g. "ECMWF (0.25) 102.5 mm"), so that none
    // runs into the next one; on phones two columns with a smaller gap, if they fit
    // (fonts as .ch-leg in style.css)
    const ruler = document.createElement("canvas").getContext("2d");
    const textW = (font, text) => ((ruler.font = font), ruler.measureText(text).width);
    const entryW =
      19 +
      Math.max(
        ...lines.map(
          (l) =>
            textW("600 11.5px system-ui, sans-serif", l.label) +
            textW("11.5px system-ui, sans-serif", legValue(l)),
        ),
      );
    const per = Math.max(
        pw + L >= 2 * (entryW + 6) ? 2 : 1,
        Math.floor((pw + L) / (entryW + 18)),
      ),
      legRows = Math.ceil(lines.length / per),
      LEG_GAP = 12, // space between the days on the axis and the legend
      LEG = LEG_GAP + 14 + legRows * 18;
    const fitH =
      exportH ||
      (chartUi.body.clientHeight > 320 ? chartUi.body.clientHeight - 12 : null);
    const PH = Math.max(140, (fitH || 380) - HEAD - AXIS - LEG);
    const bot = top + PH,
      hiT = Math.max(hi, ticks[ticks.length - 1]);
    const X = (h) => L + ((h - x0) / (x1 - x0 || 1)) * pw;
    const Y = (y) => bot - ((y - lo) / (hiT - lo || 1)) * PH;
    const svg = [
      `<text class="ch-title" x="0" y="${top - 20}">${temp ? "Temperatura 850 hPa" : "Precipitazione"}<tspan class="ch-note" dx="4">(${temp ? unit : `${unit}, cumulata`})</tspan></text>`,
    ];
    if (temp && lo < 0)
      svg.push(
        `<line class="ch-zero" x1="${L}" x2="${L + pw}" y1="${Y(0)}" y2="${Y(0)}"/>`,
      );
    for (const t of ticks) {
      svg.push(
        `<line class="ch-grid" x1="${L}" x2="${L + pw}" y1="${Y(t)}" y2="${Y(t)}"/>`,
      );
      svg.push(
        `<text class="ch-tick" x="${L - 4}" y="${Y(t) + 3.5}" text-anchor="end">${tickText(t)}</text>`,
      );
    }
    const yBot = bot;
    const hourOf = (h) =>
      +new Date(t0 + h * 3600e3).toLocaleString("it-IT", {
        timeZone: "Europe/Rome",
        hour: "2-digit",
        hour12: false,
      });
    const perDay = pw / ((x1 - x0) / 24);
    const labelEvery = perDay >= 34 ? 1 : perDay >= 17 ? 2 : 4;
    let nDay = 0;
    for (let h = Math.floor(x0) + 1; h <= x1; h++) {
      if (hourOf(h) % 24 !== 0) continue;
      svg.push(
        `<line class="ch-day" x1="${X(h)}" x2="${X(h)}" y1="${HEAD + 2}" y2="${yBot}"/>`,
      );
      if (nDay++ % labelEvery) continue;
      const d = new Date(t0 + h * 3600e3).toLocaleDateString("it-IT", {
        timeZone: "Europe/Rome",
        ...(perDay >= 52
          ? { weekday: "short", day: "numeric" }
          : { day: "numeric" }),
      });
      svg.push(
        `<text class="ch-tick" x="${X(h)}" y="${yBot + 16}" text-anchor="middle" font-weight="600">${d}</text>`,
      );
    }
    // the median last, above the others, thick in the text colour
    for (const l of [
      ...lines.filter((x) => !x.mean),
      ...lines.filter((x) => x.mean),
    ])
      svg.push(
        `<path ${l.mean ? 'class="ch-ens-mean" ' : ""}d="${l.pts.map(([h, x], i) => `${i ? "L" : "M"}${X(h).toFixed(1)},${Y(x).toFixed(1)}`).join("")}" fill="none"${l.mean ? "" : ` stroke="${l.color}"`} stroke-width="${l.mean ? (exportW ? 2.4 : 3) * (temp ? 0.8 : 1) : (exportW ? 1.6 : 2) * (temp ? 0.6 : 1)}" stroke-linejoin="round" stroke-linecap="round"/>`,
      );
    // legend: with precipitation from the highest total to the lowest (with the total at the end of the run), with temperature the names
    const sorted = temp
      ? lines
      : [...lines].sort((a, b) => b.pts.at(-1)[1] - a.pts.at(-1)[1]);
    const colW = (pw + L) / per;
    sorted.forEach((l, i) => {
      const x = (i % per) * colW,
        y = yBot + AXIS + LEG_GAP + 4 + Math.floor(i / per) * 18;
      svg.push(
        `<line ${l.mean ? 'class="ch-ens-mean" ' : `stroke="${l.color}" `}x1="${x}" x2="${x + 14}" y1="${y}" y2="${y}" stroke-width="3" stroke-linecap="round"/>`,
        // ch-leg: own font (in the image a text without the title class would keep the serif system font)
        `<text class="ch-leg" x="${x + 19}" y="${y + 4}"><tspan>${l.label}</tspan>${legValue(l)}</text>`,
      );
    });
    const H = yBot + AXIS + LEG;
    // values at one time: each model, from the highest, for tooltip, pinned time card and image
    const rowsAt = (h) =>
      lines
        .map((l) => ({ l, v: valueAt(l, h) }))
        .filter((r) => r.v != null)
        .sort((a, b) => b.v - a.v);
    const rowsHtml = (h) =>
      `<div class="ens-vals" style="grid-template-columns:auto 1fr">` +
      rowsAt(h)
        .map(
          ({ l, v }) =>
            `<span class="h"${l.mean ? "" : ` style="color:${l.color}"`}>${l.label}</span><b>${fmt(v)} ${unit}</b>`,
        )
        .join("") +
      "</div>";
    const headOf = (h) => fmtLocal(new Date(t0 + h * 3600e3));
    const pin = chartPin != null && steps.includes(chartPin) ? chartPin : null;
    if (exportW) {
      if (pin != null)
        svg.push(
          `<line class="ch-pin" x1="${X(pin)}" x2="${X(pin)}" y1="${HEAD + 2}" y2="${yBot}"/>`,
        );
      const pinBox =
        pin == null
          ? null
          : {
              x: X(pin),
              right: X(x1),
              head: headOf(pin),
              rows: rowsAt(pin).map(({ l, v }) => [
                [`${l.label} `, false, l.color || undefined],
                [`${fmt(v)} ${unit}`, true],
              ]),
            };
      return { markup: svg.join(""), W, H, pinBox };
    }
    mountTimeChart({
      svg,
      W,
      H,
      L,
      pw,
      x0,
      x1,
      steps,
      X,
      HEAD,
      yBot,
      rowsHtml,
      headOf,
      pin,
      label: "Modelli a confronto",
    });
  }

  // ---------- observed soundings (University of Wyoming, see app/soundings.py): the stations on the map
  // (Extra layers, as an alternative to radar and satellite) and, when tapped, the Skew-T diagram of the latest launch
  // list of stations with their launches: requested again after 15 minutes (page left open, new launches) or if it failed
  let soundingIndex = null,
    soundingIndexAt = 0;
  async function getSoundingIndex() {
    if (!soundingIndex || Date.now() - soundingIndexAt > 15 * 60e3) {
      soundingIndexAt = Date.now();
      soundingIndex = fetch(
        STATIC ? "data/soundings/index.json" : "api/soundings",
      )
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .catch(() => {
          soundingIndexAt = 0; // requested again at the next attempt
          return [];
        });
    }
    return soundingIndex;
  }
  async function getSounding(station, time) {
    const r = await fetch(
      STATIC
        ? `data/soundings/${station}/${time}.json`
        : `api/sounding?${new URLSearchParams({ station, time })}`,
    );
    if (!r.ok) throw new Error("radiosondaggio non disponibile");
    return r.json();
  }
  map.createPane("soundings");
  map.getPane("soundings").style.zIndex = 640; // above the places
  const soundingLayer = L.layerGroup();
  const BALLOON =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">' +
    '<path d="M12 2a6 6 0 0 0-6 6c0 3.6 3.1 6.6 5 7.6V17h2v-1.4c1.9-1 5-4 5-7.6a6 6 0 0 0-6-6z"/>' +
    '<path d="M11 18h2l-.5 4h-1z"/></svg>';
  async function renderSoundings() {
    const on = state.extra === "snd" && !synoptic();
    const index = on ? await getSoundingIndex() : [];
    soundingLayer.clearLayers(); // after the wait: two close calls do not double the stations
    if (!on || state.extra !== "snd" || synoptic()) {
      soundingLayer.remove();
      return;
    }
    soundingLayer.addTo(map);
    for (const st of index) {
      if (state.extra !== "snd") continue;
      const short = st.name.replace(/ \(.*\)$/, "");
      const ok = st.times.length > 0; // launch not downloaded yet: error icon and notice on tap
      const m = L.marker([st.lat, st.lon], {
        pane: "soundings",
        keyboard: false,
        icon: L.divIcon({
          className: ok ? "snd-marker" : "snd-marker snd-missing",
          html: `<span class="snd-dot">${ok ? BALLOON : "!"}</span><span class="snd-name">${short}</span>`,
          iconSize: null,
        }),
        title: ok
          ? `Radiosondaggio ${st.name}`
          : `${st.name}: radiosondaggio non ancora disponibile`,
      }).addTo(soundingLayer);
      // without data: a notice that disappears by itself (a popup would move the map near the edges)
      m.on("click", () =>
        ok
          ? openSounding(st.id)
          : toast(
              `${short}: radiosondaggio non ancora disponibile, riprova più tardi`,
              true,
            ),
      );
    }
  }

  async function openSounding(station, time = null, pushHistory = true) {
    const st = (await getSoundingIndex()).find((x) => x.id === station);
    if (!st || !st.times.length) return;
    const t = st.times[0]; // always the latest available launch
    chartUi.dialog.classList.add("side-panel"); // on desktop a narrow panel sliding in from the right
    chartUi.title.textContent = st.name;
    chartUi.model.hidden = true;
    chartUi.multi.hidden = true;
    chartUi.ensField.hidden = true;
    chartUi.pick.hidden = true;
    openMultiMenu(false);
    chartUi.sounding.hidden = true;
    chartContext = {
      place: { name: st.name, lat: st.lat, lon: st.lon },
      model: "sounding",
      run: null,
      from: 0,
      until: 0,
      sounding: { station, time: t },
    };
    writeChartHash(pushHistory && !chartUi.dialog.open);
    if (!chartUi.dialog.open) chartUi.dialog.showModal();
    chartUi.dialog.focus();
    await loadSounding();
  }
  // side panel: a click outside (on the veiled map) closes it
  chartUi.dialog.addEventListener("click", (e) => {
    if (
      e.target !== chartUi.dialog ||
      !chartUi.dialog.classList.contains("side-panel")
    )
      return;
    const r = chartUi.dialog.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      chartUi.dialog.close();
  });
  chartUi.sounding.addEventListener("change", () => {
    if (!chartContext?.sounding) return;
    chartContext.sounding.time = chartUi.sounding.value;
    loadSounding();
  });

  async function loadSounding() {
    const request = chartContext;
    const { station, time } = request.sounding;
    chartUi.details.textContent = "Radiosondaggio"; // then launch time, freezing level and cloud base (drawSkewT)
    chartUi.warn.hidden = true;
    chartUi.body.innerHTML =
      '<div class="chart-empty">Carico il grafico…</div>';
    chartData = null;
    chartPin = null;
    writeChartHash();
    try {
      const snd = await getSounding(station, time);
      if (chartContext !== request || !chartUi.dialog.open) return;
      chartData = { sounding: snd, model: "sounding", run: time };
      drawChart();
    } catch (e) {
      if (chartContext !== request || !chartUi.dialog.open) return;
      chartUi.body.innerHTML = `<div class="chart-empty">Grafico non disponibile: ${e.message}</div>`;
    }
  }

  // ---------- Skew-T diagram: pressure on a logarithmic vertical scale, isotherms slanted at 45°; temperature
  // (red) and dew point (green), dry adiabats, zero degrees highlighted, wind on the right with barbs
  const DEW_GREEN = "#40c057";
  const TEMP_RED = "#ff6b6b";
  /** Indices from the profile: freezing level (the highest point where the temperature drops below 0 going up: with an
   *  inversion it can cross 0 several times) and cloud base by lifting (LCL) of the surface parcel (Espy's formula,
   *  ~125 m per degree of T - Td spread). */
  function soundingIndices(levels) {
    const lv = levels.filter((l) => l[1] != null && l[2] != null);
    let zero = null;
    for (let i = 1; i < lv.length; i++) {
      const [, za, ta] = lv[i - 1],
        [, zb, tb] = lv[i];
      if (ta >= 0 && tb < 0) zero = za + ((zb - za) * ta) / (ta - tb); // no break: the last crossing is the highest
    }
    if (zero == null && lv[0]?.[2] < 0) zero = lv[0][1]; // already below zero at the surface
    const g = levels[0];
    const lcl =
      g && g[2] != null && g[3] != null ? g[1] + 125 * (g[2] - g[3]) : null;
    return { zero, lcl, ground: g?.[1] };
  }
  function drawSkewT(exportW, exportH) {
    const snd = chartData.sounding;
    const levels = snd.levels.filter((l) => l[0] >= 100);
    const avail = exportW || Math.max(280, chartUi.body.clientWidth);
    const HEAD = 12, // time and indices are in the subtitle below the place
      L = 34,
      R = 46; // wind barbs on the right
    const fitH =
      exportH ||
      (chartUi.body.clientHeight > 320 ? chartUi.body.clientHeight - 12 : null);
    const PH = Math.max(
      260,
      Math.min((fitH || 560) - HEAD - 40, (avail - L - R) * 2.2),
    ); // below: degrees and legend (40)
    // a roughly square diagram: on wide screens it does not grow further (200 °C of scale would remain)
    const pw = Math.min(avail - L - R, Math.round(PH * 0.85)),
      W = exportW || L + pw + R;
    const top = HEAD,
      bot = top + PH;
    const P0 = Math.max(1000, Math.ceil(levels[0][0] / 10) * 10 + 10),
      P1 = 100;
    const Y = (p) =>
      bot - ((Math.log(P0) - Math.log(p)) / (Math.log(P0) - Math.log(P1))) * PH; // 1000 hPa at the bottom
    // temperatures: 80 °C across the width; from the surface to 100 hPa the isotherms shift 70 °C to the right, so
    // the profile stays inside on narrow, tall screens as on wide ones. At the surface the temperature falls at ~60%
    const degPx = pw / 80,
      SKEW = 70;
    const tGround = levels.find((l) => l[2] != null)?.[2] ?? 10;
    const T0 = Math.floor((tGround - 48) / 10) * 10,
      T1 = T0 + 80;
    const X = (t, p) => L + (t - T0 + (SKEW * (bot - Y(p))) / PH) * degPx;
    const svg = [
      `<defs><clipPath id="skc"><rect x="${L}" y="${top}" width="${pw}" height="${PH}"/></clipPath></defs>`,
    ];
    const ix = soundingIndices(levels);
    const km = (m) => (m == null ? "—" : `${Math.round(m / 10) * 10} m`);
    const when = (() => {
      const k = snd.time;
      const d = new Date(
        Date.UTC(
          +k.slice(0, 4),
          +k.slice(4, 6) - 1,
          +k.slice(6, 8),
          +k.slice(8, 10),
        ),
      );
      return `${k.slice(8, 10)} UTC ${d.toLocaleDateString("it-IT", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })}`;
    })();
    // subtitle below the place (in the shared image too): launch time, freezing level and cloud base
    chartUi.details.innerHTML = `${when} · <b class="snd-ix">Zero termico ${km(ix.zero)}</b> · <b class="snd-ix">base nubi ${km(ix.lcl)}</b>`;
    // grid: pressure levels
    for (const p of [
      1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100,
    ]) {
      if (p > P0) continue;
      svg.push(
        `<line class="ch-grid" x1="${L}" x2="${L + pw}" y1="${Y(p)}" y2="${Y(p)}"/>`,
      );
      svg.push(
        `<text class="ch-tick" x="${L - 4}" y="${Y(p) + 3.5}" text-anchor="end">${p}</text>`,
      );
    }
    const g = [`<g clip-path="url(#skc)">`];
    // isotherms every 10 °C (zero highlighted) and dry adiabats every 10 K
    for (let t = Math.floor((T0 - 100) / 10) * 10; t <= T1; t += 10)
      g.push(
        `<line x1="${X(t, P0)}" y1="${bot}" x2="${X(t, P1)}" y2="${top}" stroke="${t === 0 ? "#4dabf7" : "currentColor"}" stroke-opacity="${t === 0 ? 0.9 : 0.12}" stroke-width="${t === 0 ? 1.4 : 1}"/>`,
      );
    for (let th = -30; th <= 120; th += 10) {
      let d = "";
      for (let p = P0; p >= P1; p -= 25) {
        const t = (th + 273.15) * (p / 1000) ** 0.2857 - 273.15;
        d += `${d ? "L" : "M"}${X(t, p).toFixed(1)},${Y(p).toFixed(1)}`;
      }
      g.push(
        `<path d="${d}" fill="none" stroke="#fab005" stroke-opacity="0.18" stroke-dasharray="4 4"/>`,
      );
    }
    const line = (k, color, w) => {
      let d = "";
      for (const l of levels)
        if (l[k] != null)
          d += `${d ? "L" : "M"}${X(l[k], l[0]).toFixed(1)},${Y(l[0]).toFixed(1)}`;
      return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
    };
    g.push(
      line(3, DEW_GREEN, exportW ? 1.8 : 2.2),
      line(2, TEMP_RED, exportW ? 1.8 : 2.2),
    );
    g.push("</g>");
    svg.push(...g);
    // no degrees on the isotherms (too busy): temperatures are read in the tooltip, zero is in the legend
    // wind: barbs on the right at the main levels (where it comes from; half barb 5 knots, full 10, triangle 50)
    const bx = L + pw + 24;

    const near = (p) =>
      levels.reduce((a, b) =>
        Math.abs(b[0] - p) < Math.abs(a[0] - p) ? b : a,
      );
    for (const p of [
      1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100,
    ]) {
      if (p > P0) continue;
      const l = near(p);
      if (Math.abs(l[0] - p) > p * 0.05 || l[4] == null || l[5] == null)
        continue;
      const y = Y(l[0]),
        kt = l[5] / 1.852,
        a = (l[4] * Math.PI) / 180;
      const ux = Math.sin(a),
        uy = -Math.cos(a); // direction it comes from
      const len = 20;
      const ex = bx + ux * len,
        ey = y + uy * len;
      let path = `M${bx},${y}L${ex.toFixed(1)},${ey.toFixed(1)}`;
      let rest = Math.round(kt / 5) * 5,
        pos = 0;
      const px = -uy,
        py = ux; // perpendicular
      const at = (f) => [bx + ux * len * f, y + uy * len * f];
      while (rest >= 50) {
        const [x1, y1] = at(1 - pos),
          [x2, y2] = at(1 - pos - 0.2);
        path += `M${x1.toFixed(1)},${y1.toFixed(1)}L${(x1 + px * 8).toFixed(1)},${(y1 + py * 8).toFixed(1)}L${x2.toFixed(1)},${y2.toFixed(1)}`;
        rest -= 50;
        pos += 0.25;
      }
      while (rest >= 10) {
        const [x1, y1] = at(1 - pos);
        path += `M${x1.toFixed(1)},${y1.toFixed(1)}l${(px * 8 + ux * 3).toFixed(1)},${(py * 8 + uy * 3).toFixed(1)}`;
        rest -= 10;
        pos += 0.15;
      }
      if (rest >= 5) {
        const [x1, y1] = at(1 - pos - (pos ? 0 : 0.12));
        path += `M${x1.toFixed(1)},${y1.toFixed(1)}l${(px * 4 + ux * 1.5).toFixed(1)},${(py * 4 + uy * 1.5).toFixed(1)}`;
      }
      if (kt < 2.5)
        svg.push(
          `<circle cx="${bx}" cy="${y}" r="3" fill="none" stroke="currentColor" stroke-opacity="0.7"/>`,
        );
      else
        svg.push(
          `<path d="${path}" fill="none" stroke="currentColor" stroke-opacity="0.8" stroke-width="1.2" stroke-linejoin="round"/>`,
        );
    }
    // legend at the bottom
    const H = bot + 40;
    svg.push(
      `<line x1="${L}" x2="${L + 14}" y1="${H - 8}" y2="${H - 8}" stroke="${TEMP_RED}" stroke-width="3" stroke-linecap="round"/>`,
      `<text class="ch-leg" x="${L + 19}" y="${H - 4}"><tspan>Temperatura</tspan></text>`,
      `<line x1="${L + 120}" x2="${L + 134}" y1="${H - 8}" y2="${H - 8}" stroke="${DEW_GREEN}" stroke-width="3" stroke-linecap="round"/>`,
      `<text class="ch-leg" x="${L + 139}" y="${H - 4}"><tspan>Punto di rugiada</tspan></text>`,
      // the zero-degree isotherm (blue, slanted like all isotherms): where the red line crosses it is the freezing level
      `<line x1="${L + 252}" x2="${L + 266}" y1="${H - 8}" y2="${H - 8}" stroke="#4dabf7" stroke-width="2" stroke-linecap="round"/>`,
      `<text class="ch-leg" x="${L + 271}" y="${H - 4}"><tspan>0 °C</tspan></text>`,
    );
    if (exportW)
      return {
        markup: svg.join("").replace(/currentColor/g, "#c9ced6"),
        W,
        H,
        pinBox: null,
      };
    // tooltip: the level nearest to the pointer height
    chartUi.body.innerHTML =
      `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Radiosondaggio" style="color:var(--fg);max-width:${W}px;display:block">${svg.join("")}` +
      `<line id="snd-cursor" x1="${L}" x2="${L + pw}" y1="0" y2="0" stroke="var(--fg)" stroke-opacity="0.5" visibility="hidden"/>` +
      `<rect id="snd-hit" x="${L}" y="${top}" width="${pw + R}" height="${PH}" fill="transparent"/></svg>` +
      '<div class="chart-tip" hidden></div>';
    const svgEl = chartUi.body.querySelector("svg"),
      tip = chartUi.body.querySelector(".chart-tip"),
      cur = svgEl.querySelector("#snd-cursor"),
      hit = svgEl.querySelector("#snd-hit");
    // reading tooltip (mouse hover) or level card (click or tap, with ✕), like the point card of the other charts
    let pinned = false;
    const show = (ev, pin = false) => {
      pinned = pin;
      const r = svgEl.getBoundingClientRect();
      const y = (ev.clientY - r.top) * (H / r.height);
      const l = levels.reduce((a, b) =>
        Math.abs(Y(b[0]) - y) < Math.abs(Y(a[0]) - y) ? b : a,
      );
      cur.setAttribute("y1", Y(l[0]));
      cur.setAttribute("y2", Y(l[0]));
      cur.setAttribute("visibility", "visible");
      tip.classList.toggle("pinned", pin);
      const f = (x, u, d = 1) =>
        x == null ? "—" : `${x.toFixed(d).replace("-", "−")} ${u}`;
      const dir =
        l[4] == null
          ? ""
          : dirName(
              -10 * Math.sin((l[4] * Math.PI) / 180),
              -10 * Math.cos((l[4] * Math.PI) / 180),
            ) || "";
      tip.innerHTML =
        `<div class="t"><span>${l[0]} hPa · ${f(l[1], "m", 0)}</span>${pin ? TIP_CLOSE : ""}</div>` +
        `<div class="ens-vals" style="grid-template-columns:auto 1fr">` +
        `<span class="h" style="color:${TEMP_RED}">Temperatura</span><b>${f(l[2], "°C")}</b>` +
        `<span class="h" style="color:${DEW_GREEN}">Rugiada</span><b>${f(l[3], "°C")}</b>` +
        `<span class="h">Vento</span><b>${l[5] == null ? "—" : `${Math.round(l[5])} km/h${dir ? ` da ${dir}` : ""}`}</b></div>`;
      tip.hidden = false;
      const br = chartUi.body.getBoundingClientRect();
      const cx = ev.clientX - br.left,
        w = tip.offsetWidth;
      tip.style.left = `${Math.max(4, Math.min(cx + 14 + w > br.width ? cx - 14 - w : cx + 14, br.width - w - 4))}px`;
      tip.style.top = tipTop(
        tip,
        ev.clientY - br.top + chartUi.body.scrollTop - 20,
      );
    };
    const close = () => {
      pinned = false;
      tip.hidden = true;
      cur.setAttribute("visibility", "hidden");
    };
    tip.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-act=remove]")) close();
    });
    // press (mouse) or tap (touch): the card at that level, another one moves it, dragging moves it (by touch
    // vertically the page scrolls); with the mouse and no card, hovering reads the levels
    let press = null;
    hit.addEventListener("pointerdown", (ev) => {
      if (ev.button > 0) return;
      press = { x: ev.clientX, y: ev.clientY, moved: false, mouse: ev.pointerType === "mouse" };
      if (press.mouse) {
        hit.setPointerCapture?.(ev.pointerId);
        show(ev, true);
      }
    });
    hit.addEventListener("pointermove", (ev) => {
      if (press) {
        if (!press.moved && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) <= TIP_SLOP) return;
        press.moved = true;
        show(ev, true);
        return;
      }
      if (ev.pointerType === "mouse" && !pinned) show(ev);
    });
    const end = (ev) => {
      if (press && !press.mouse && !press.moved && ev.type === "pointerup") show(ev, true);
      press = null;
    };
    hit.addEventListener("pointerup", end);
    hit.addEventListener("pointercancel", end);
    hit.addEventListener("pointerleave", (ev) => {
      if (ev.pointerType === "mouse" && !press && !pinned) {
        tip.hidden = true;
        cur.setAttribute("visibility", "hidden");
      }
    });
    hit.addEventListener("contextmenu", (ev) => ev.preventDefault());
    closeTipOutside(tip, close);
    clearChartPin = close;
  }

  function drawChart(exportW, exportH) {
    if (chartData.ensemble) return drawEnsemble(exportW, exportH);
    if (chartData.multi) return drawMulti(exportW, exportH);
    if (chartData.sounding) return drawSkewT(exportW, exportH);
    const { series, run, from, until } = chartData;
    // The chart uses the same interval as the map. Outside interval mode `from` is 0, as before.
    const V = Object.fromEntries(
      Object.entries(series.vars).map(([k, v]) => {
        const keep = v.steps
          .map((x, i) =>
            (from == null || x >= from) && (until == null || x <= until)
              ? i
              : -1,
          )
          .filter((i) => i >= 0);
        return [
          k,
          {
            ...v,
            steps: keep.map((i) => v.steps[i]),
            values: keep.map((i) => v.values[i]),
          },
        ];
      }),
    );
    const t0 = runDate(run).getTime();
    const W = exportW || Math.max(280, chartUi.body.clientWidth);
    const R = CHART_R;
    let L = CHART_AXIS, // tightened onto the axis numbers, see below
      pw = W - L - R;
    let PH = 78;
    const HEAD = 36,
      GAP = 32,
      AXIS = 34; // chart height, title, space between panels, time axis
    const steps = [...new Set(Object.values(V).flatMap((v) => v.steps))].sort(
      (a, b) => a - b,
    );
    if (!steps.length) {
      if (exportW) return null;
      chartUi.body.innerHTML =
        '<div class="chart-empty">Nessun dato in questo punto.</div>';
      return;
    }
    // the axis starts at the first value (+3h: the models' time 0 is not downloaded), so the lines start at the edge;
    // the precipitation of the first hours (0-3h column) stays in the total and the accumulation
    const x0 = from > 0 ? from : steps[0],
      x1 = steps[steps.length - 1];
    const X = (h) => L + ((h - x0) / (x1 - x0 || 1)) * pw;
    const fmt = (x, d) => (x == null ? "—" : x.toFixed(d).replace("-", "−"));
    // bars per interval from the accumulations (precipitation, snow)
    const rawRain = series.vars.tp;
    const rainBaseIndex = rawRain?.steps.indexOf(from) ?? -1;
    const rainBase = from > 0 ? rawRain?.values[rainBaseIndex] : 0;
    const intervals = (v) =>
      v.steps.map((b, i) => {
        const a = i ? v.steps[i - 1] : from > 0 ? from : 0;
        const cur = v.values[i],
          prev = i ? v.values[i - 1] : 0;
        return {
          a,
          b,
          y:
            (!i && from > 0) || cur == null || prev == null
              ? null
              : Math.max(0, cur - prev),
          cum:
            cur == null || rainBase == null
              ? null
              : Math.max(0, cur - rainBase),
        };
      });
    const points = (v) => v.steps.map((x, i) => ({ x, y: v.values[i] }));
    /** Precipitation: bars always at the model step (3 hours, 6 after +144h), to see when it rains; on top, the curve
     *  of the accumulation since the start of the period shown (scale on the right). The tooltip also says, at each hour,
     *  the value of a window of the same duration chosen on the map. */
    const rainHours =
      variable()?.modes?.includes("interval") && state.mode === "interval"
        ? intervalHours()
        : null;
    const panels = [];
    if (V.tp) {
      const at = new Map(rawRain.steps.map((x, i) => [x, rawRain.values[i]]));
      // snow (cm, 10:1 = mm of water) of the models that provide it: for each bar the part that fell as snow
      const rawSnow = series.vars.sf;
      const snowAt = new Map(
        (rawSnow?.steps || []).map((x, i) => [x, rawSnow.values[i]]),
      );
      const snowBase =
        from > 0
          ? (series.vars.sf?.values[series.vars.sf.steps.indexOf(from)] ?? null)
          : 0;
      const withSnow = (d) => {
        if (!V.sf) return d;
        const cur = snowAt.get(d.b),
          prev = d.a > 0 ? snowAt.get(d.a) : 0;
        const snow =
          cur == null || prev == null || d.y == null
            ? null
            : Math.min(d.y, Math.max(0, cur - prev));
        return {
          ...d,
          snow,
          snowCum:
            cur == null || snowBase == null
              ? null
              : Math.max(0, cur - snowBase),
        };
      };
      const data = intervals(V.tp)
        .map(withSnow)
        .map((d) => {
          if (!rainHours || d.b - d.a >= rainHours || d.cum == null) return d;
          const a = V.tp.steps.filter((x) => x <= d.b - rainHours).pop() ?? 0; // like intervalPrev on the map
          const prev = a ? at.get(a) : 0;
          return {
            ...d,
            // d.cum is from the start of the period shown, prev from the start of the run: same baseline
            win:
              prev == null || rainBase == null
                ? null
                : Math.max(0, d.cum + rainBase - prev),
            winH: d.b - a,
          };
        });
      // with snow forecast the panel becomes "Precipitazione" and the snow part of the bars is violet
      const snowTot = [...data]
        .reverse()
        .find((d) => d.snowCum != null)?.snowCum;
      const snowy = data.some((d) => d.snow >= 0.05);
      panels.push({
        title: snowy ? "Precipitazione" : "Pioggia",
        unit: "mm",
        kind: "bar",
        color: "#2f7fd8",
        data,
        dec: 1,
        min: 1,
        cum: data.map((d) => ({ x: d.b, y: d.cum })),
        snowCum: snowy ? data.map((d) => ({ x: d.b, y: d.snowCum })) : null, // violet area inside the accumulation
        cumLabel: from > 0 ? "periodo" : "tot",
        // "tot. 15.2 mm (12.3 cm)": the snow in brackets, if any
        note:
          `${from > 0 ? "periodo" : "tot."} ${fmt([...data].reverse().find((d) => d.cum != null)?.cum, 1)} mm` +
          (snowy ? ` (${fmt(snowTot, 1)} cm)` : ""),
        tip: (d) => `+${d.b - d.a}h`, // only the column duration: the field is clear from the mm
      });
    }
    if (V.t850)
      panels.push({
        title: "Temperatura 850 hPa",
        unit: "°C",
        kind: "line",
        color: "#d9480f",
        data: points(V.t850),
        dec: 1,
        zero: true,
        grid: 1, // a line every degree, or every 2, 4... with wide ranges
        tip: () => "T 850 hPa",
      });
    // freezing level and snowfall limit (ICON models), one panel with one height scale: the snowfall limit is a dashed
    // violet line (the colour of snow in the bars), solid where the model gives precipitation in the step that ends
    // there, faint where it is dry (the model gives a snowfall limit even with clear skies). The model gives no value
    // where the level is below the ground (the whole column below 0 °C, or snow down to the ground, e.g. on high
    // peaks); if it is below the ground for the whole series there is nothing to draw
    // ground: height of the model terrain at the point (orog, one value per run). With it the levels below the
    // ground rest on a brown band instead of breaking the line, and the panel is drawn even when they are always below
    const ground = series.vars.orog?.values.find((x) => x != null) ?? null;
    const hasZero =
        V.hzero?.values.some((x) => x != null) || (!!V.hzero && ground != null),
      hasSnowLimit =
        V.snowlmt?.values.some((x) => x != null) ||
        (!!V.snowlmt && ground != null);
    if (hasZero || hasSnowLimit) {
      const main = hasZero ? V.hzero : V.snowlmt;
      const limitAt = new Map(
        V.snowlmt ? V.snowlmt.steps.map((x, i) => [x, V.snowlmt.values[i]]) : [],
      );
      // precipitation and snow in the step ending at x (from the totals since the start)
      const rainAt = new Map(
        (rawRain?.steps || []).map((x, i) => [x, rawRain.values[i]]),
      );
      const snowTotAt = new Map(
        (series.vars.sf?.steps || []).map((x, i) => [x, series.vars.sf.values[i]]),
      );
      const inStep = (at, x, prev) => {
        const cur = at.get(x),
          before = prev > 0 ? at.get(prev) : 0;
        return cur == null || before == null ? null : Math.max(0, cur - before);
      };
      const wet = (x, prev) => (inStep(rainAt, x, prev) ?? 0) >= 0.1;
      // where the snowfall limit is missing the model almost always has snow down to the ground, but not always: say
      // so only when the step gives precipitation, mostly as snow (cm of snow = mm of water, 10:1)
      const groundSnow = (x, prev) => {
        const rain = inStep(rainAt, x, prev),
          snow = inStep(snowTotAt, x, prev);
        return rain != null && snow != null && rain >= 0.1 && snow >= rain / 2;
      };
      const data = points(main).map((d, j, all) => {
        const prev = j > 0 ? all[j - 1].x : (from ?? 0);
        const y2 = hasZero && hasSnowLimit ? (limitAt.get(d.x) ?? null) : undefined;
        const limit = hasZero ? y2 : d.y;
        return {
          ...d,
          ...(y2 !== undefined ? { y2 } : {}),
          ground: limit == null && groundSnow(d.x, prev),
        };
      });
      const limit = hasZero ? data.map((d) => ({ x: d.x, y: d.y2 })) : data;
      // ground band only where it matters: some level missing (below the ground) or within 500 m of it; in the plains
      // (Milano: ground 130 m, levels above 1300 m) it would only squash the lines
      const levels = data.flatMap((d) => [d.y, d.y2]).filter((y) => y != null);
      const shownGround =
        ground != null &&
        (data.some((d) => d.y == null || d.y2 === null) ||
          Math.min(...levels) - ground < 500)
          ? ground
          : null;
      if (shownGround != null)
        // values below the model ground (GFS goes on extrapolating them) are below the ground like the missing ones:
        // on the ground line, "sotto il suolo" in the tooltip, out of the scale
        data.forEach((d, j) => {
          const prev = j > 0 ? data[j - 1].x : (from ?? 0);
          if (d.y != null && d.y < shownGround) d.y = null;
          if (d.y2 != null && d.y2 < shownGround) d.y2 = null;
          const limitValue = hasZero ? d.y2 : d.y;
          d.ground = limitValue == null && groundSnow(d.x, prev);
          if (hasZero && hasSnowLimit) limit[j].y = d.y2;
        });
      // mostly missing: say why, otherwise a few dots look like broken data
      const missing = data.filter((d) => d.y == null).length;
      const lastValue = data.findLastIndex((d) => d.y != null);
      const limitGaps =
        hasZero && V.snowlmt && data.some((d) => d.y != null && d.y2 == null);
      // [long, short, shortest]: the first that fits next to the title (phones)
      const info = shownGround != null
        ? undefined // the band shows it: the line rests on the ground
        : !hasZero
        ? missing * 2 < data.length
          ? undefined
          : ["a tratti non disponibile", "a tratti assente", "a tratti"]
        : missing * 2 >= data.length
          ? data.slice(0, lastValue).every((d) => d.y != null)
            ? ["sotto il suolo per il resto del periodo", "poi sotto il suolo", "poi sotto suolo"]
            : ["dove manca è sotto il suolo", "a tratti sotto il suolo", "manca a tratti"]
          : limitGaps
            ? hasSnowLimit
              ? ["quota neve a tratti non disponibile", "quota neve a tratti", "q. neve a tratti"]
              : ["quota neve non disponibile qui", "quota neve assente", "q. neve assente"]
            : undefined;
      panels.push({
        title: !hasZero
          ? "Quota neve"
          : hasSnowLimit
            ? "Zero termico e quota neve"
            : "Zero termico",
        unit: "m",
        kind: "line",
        color: hasZero ? "#0b7285" : SNOW_BAR,
        ground: shownGround,
        // model ground height in the title line even when the band is hidden (valleys with high levels: Sondrio)
        // (not with a notice: both sit at the right of the title)
        groundLabel: shownGround ?? (info ? null : ground),
        dashed: !hasZero, // ICON-2I RUC: only the snowfall limit, drawn like in the other models
        data,
        info,
        // second line on the same scale; `wet` tells the steps with precipitation
        snowLimit: hasZero && hasSnowLimit ? { data: limit, color: SNOW_BAR } : null,
        wetAt: (d, j, arr) => wet(d.x, j > 0 ? arr[j - 1].x : (from ?? 0)),
        dec: 0,
        grid: 250, // a line every 250 m, or every 500, 1000... with wide ranges
        span: 1000, // at least 1000 m on the axis: a few values (freezing level mostly below the ground) do not look broken
        tip: () => (hasZero ? "Zero termico" : "Quota neve"),
        // tooltip: "Zero termico 1850 m · quota neve 1550 m"; where the limit is missing "neve fino al suolo" (snow in
        // the step) or "quota neve non disponibile"
        extra: hasZero && V.snowlmt
          ? (d, b) =>
              d.y2 != null
                ? ` · quota neve ${b(fmt(d.y2, 0))} m`
                : d.ground
                  ? " · neve fino al suolo"
                  : " · quota neve non disponibile"
          : null,
        // missing value replaced by the text (no "— m"): freezing level below the ground (still followed by the
        // snowfall limit, e.g. "sotto il suolo · neve fino al suolo"), or the reason for the missing snowfall limit (RUC)
        valueText: (d, b) =>
          d.y != null
            ? null
            : hasZero
              ? `sotto il suolo${V.snowlmt ? (d.ground ? " · neve fino al suolo" : d.y2 != null ? ` · quota neve ${b(fmt(d.y2, 0))} m` : " · quota neve non disponibile") : ""}`
              : d.ground
                ? "neve fino al suolo"
                : "non disponibile",
      });
    }
    // temperature at 2 m in the map cell. The scale does not have to reach 0 °C (summer), the line at 0 is drawn when
    // it is in range
    if (V.t2m?.values.some((y) => y != null))
      panels.push({
        title: "Temperatura 2 m",
        unit: "°C",
        kind: "line",
        color: T2M_COLOR,
        data: points(V.t2m),
        dec: 1,
        zeroLine: true,
        grid: 1,
        tip: () => "T 2 m",
      });
    // total cloud cover in the map cell: filled down to 0, on a fixed 0-100% scale (the same in every place and model)
    if (V.tcc?.values.some((y) => y != null))
      panels.push({
        title: "Nuvolosità",
        unit: "%",
        kind: "line",
        color: CLOUD_COLOR,
        data: points(V.tcc),
        dec: 0,
        fixed: [0, 25, 50, 75, 100],
        area: true,
        tip: () => "Nuvolosità",
      });
    if (V.u10 && V.v10) {
      const data = V.u10.steps.map((x, i) => {
        const u = V.u10.values[i],
          v = V.v10.values[i];
        return { x, y: u == null || v == null ? null : Math.hypot(u, v), u, v };
      });
      panels.push({
        title: "Vento 10 m",
        unit: "km/h",
        kind: "line",
        color: "#868e96", // readable on the dark theme too
        data,
        dec: 0,
        arrows: true,
        min: 10,
        tip: () => "Vento 10 m",
      });
    }
    // values of a panel at a step: for the tooltip (with <b>) and for the image titles (plain text)
    // bars: the one containing the step (with long accumulations one bar covers several steps)
    const valueAt = (p, st) =>
      p.data.find((e) =>
        p.kind === "bar" ? st > e.a && st <= e.b : e.x === st,
      );
    const valueText = (p, d, b = (x) => x, span = true) => {
      // span: "in 3h" for the bars (the tooltip already says it)
      const extra =
        p.arrows && d.y != null
          ? dirName(d.u, d.v)
            ? ` da ${dirName(d.u, d.v)}`
            : ""
          : p.kind === "bar" && d.cum != null
            ? (d.win != null
                ? ` · in ${d.winH}h ${b(fmt(d.win, p.dec))} ${p.unit}`
                : "") +
              ` · ${p.cumLabel || "tot"} ${b(fmt(d.cum, p.dec))} ${p.unit}` +
              (d.snowCum >= 0.05 ? ` (${b(fmt(d.snowCum, 1))} cm)` : "")
            : ""; // map accumulation (if chosen) and total since the start
      const snow =
        p.kind === "bar" && d.snow >= 0.05 ? ` (${b(fmt(d.snow, 1))} cm)` : ""; // snow, as in the title
      const own = p.valueText?.(d, b);
      if (own) return own; // missing snowfall limit (ICON-2I RUC): the reason instead of "— m"
      const more = p.extra ? p.extra(d, b) : ""; // second line of the panel (snowfall limit)
      return `${b(fmt(d.y, p.dec))} ${p.unit}${span && p.kind === "bar" ? ` in ${d.b - d.a}h` : ""}${snow}${extra}${more}`;
    };
    const pin =
      exportW && chartPin != null && steps.includes(chartPin) ? chartPin : null;
    // portrait image: the panels stretch to fill the available height
    if (exportH && panels.length)
      PH = Math.max(
        48,
        Math.floor((exportH - AXIS) / panels.length - HEAD - GAP),
      );
    for (const p of panels) p.h = PH;
    // on screen: the panels fill the dialog, precipitation (dense bars) a bit taller than the curves;
    // never below PH (on short screens the dialog scrolls as before) nor above CHART_MAX_PH
    if (!exportW && panels.length) {
      const body = chartUi.body;
      const free =
        body.clientHeight -
        parseFloat(getComputedStyle(body).paddingTop) -
        AXIS -
        panels.length * (HEAD + GAP);
      const weight = (p) => (p.kind === "bar" ? 1.4 : 1);
      const total = panels.reduce((s, p) => s + weight(p), 0);
      // on phones the panels were squashed to the minimum (78 px): taller, and the dialog scrolls
      const minH = (p) => (W < 600 ? Math.round(115 * Math.sqrt(weight(p))) : PH);
      for (const p of panels)
        p.h = Math.max(
          minH(p),
          Math.min(CHART_MAX_PH, Math.floor((free * weight(p)) / total)),
        );
    }
    const H = panels.reduce((s, p) => s + HEAD + p.h + GAP, 0) + AXIS;
    const svg = [];
    // days (local midnight) and hours every 6 hours, Rome time as in the rest of the page
    const hourOf = (h) =>
      +new Date(t0 + h * 3600e3).toLocaleString("it-IT", {
        timeZone: "Europe/Rome",
        hour: "2-digit",
        hour12: false,
      });
    const days = [],
      hours = [];
    const every =
      pw / ((x1 - x0) / 6) >= 30 ? 6 : pw / ((x1 - x0) / 12) >= 30 ? 12 : 24;
    for (let h = Math.ceil(x0); h <= x1; h++) {
      const hh = hourOf(h) % 24;
      if (hh === 0) days.push(h);
      else if (hh % every === 0) hours.push([h, hh]);
    }
    // scale of each panel (ends and axis numbers), before drawing: the width of the numbers is needed
    const tickText = (t) => fmt(t, Math.abs(t) < 10 && t % 1 ? 1 : 0);
    for (const p of panels) {
      if (p.fixed) {
        // same scale whatever the values (percentages); numbers on every other line
        p.scale = { ticks: p.fixed, lo: p.fixed[0], hi: p.fixed.at(-1), every: 2 * (p.fixed[1] - p.fixed[0]) };
        continue;
      }
      const vals = p.data
        .flatMap((d) => [d.y, d.y2])
        .concat(p.ground != null ? [p.ground] : []) // the axis starts at the model ground
        .filter((y) => y != null);
      let lo = p.kind === "bar" ? 0 : Math.min(...vals),
        hi = Math.max(p.min ?? -Infinity, ...vals);
      if (p.zero) {
        lo = Math.min(lo, 0);
        hi = Math.max(hi, 0);
      }
      // grid panels: no margin, the scale closes on the first line below and above the values (see p.grid)
      if (p.kind === "line" && !p.grid) {
        const pad = (hi - lo) * 0.1 || 1;
        lo -= p.min != null && lo >= 0 ? 0 : pad;
        hi += pad;
        if (p.span && hi - lo < p.span) {
          const mid = (hi + lo) / 2; // minimum width of the scale, around the values
          lo = mid - p.span / 2;
          hi = mid + p.span / 2;
        }
      }
      if (p.min != null && p.kind === "line") lo = Math.max(0, lo);
      if (p.grid) {
        // a line every `grid` units (1 °C, 250 m), or every 2, 4, 8... times that when the range is wide: the
        // smallest step that keeps the lines at least 8 px apart. Numbers only on some lines, at least 16 px apart
        // (on the phone: a line every degree, a number every 2). The scale closes on a line below and one above the
        // values, so the curve never goes past the grid and every panel looks the same
        if (p.span && hi - lo < p.span) {
          const mid = (hi + lo) / 2; // minimum width of the scale, around the values
          lo = mid - p.span / 2;
          hi = mid + p.span / 2;
        }
        if (vals.every((y) => y >= 0)) lo = Math.max(0, lo); // no negative heights below the curve
        let step = p.grid,
          a,
          b;
        for (;;) {
          a = Math.floor(lo / step) * step;
          b = Math.max(Math.ceil(hi / step) * step, a + step);
          if ((step * p.h) / (b - a) >= 8) break;
          step *= 2;
        }
        let every = step;
        while ((every * p.h) / (b - a) < 16) every *= 2;
        const ticks = [];
        for (let t = a; t <= b + 1e-9; t += step) ticks.push(t);
        p.scale = { ticks, lo: a, hi: b, every };
        if (p.ground != null && p.ground > a) {
          // the axis starts at the model ground: what is below it is underground for the model
          p.scale.lo = p.ground;
          p.scale.ticks = ticks.filter((t) => t > p.ground);
        }
        continue;
      }
      const ticks = niceTicks(lo, hi);
      p.scale = {
        ticks,
        lo: Math.min(lo, ticks[0]),
        hi: Math.max(hi, ticks[ticks.length - 1]),
      };
    }
    // the chart starts right after the widest axis number on the left (11-11.5 px, ~6.6 px per digit): wider
    // especially on phones
    if (panels.length) {
      const chars = Math.max(
        ...panels.flatMap((p) => p.scale.ticks.map((t) => tickText(t).length)),
      );
      // phones: smaller axis numbers (.ch-ytick, 9.5 px, ~5.7 px per digit), more room for the chart
      L = Math.ceil(chars * (!exportW && W < 600 ? 5.7 : 6.6)) + 5;
      pw = W - L - R;
    }
    let panelTop = 0;
    panels.forEach((p) => {
      const PH = p.h,
        top = panelTop + HEAD,
        bot = top + PH;
      panelTop = bot + GAP;
      const { ticks, lo, hi, every } = p.scale;
      const Y = (y) => bot - ((y - lo) / (hi - lo || 1)) * PH;
      p.Y = Y;
      // pixel height of a pinned value: below the ground on its own lifted dotted line (see drawLine), so the two
      // dots of the freezing-level panel do not cover each other
      p.pinY = (v, isLimit) =>
        v == null
          ? p.ground == null
            ? null
            : Y(p.ground) - (isLimit || p.dashed ? 2.5 : 5)
          : Y(p.ground == null ? v : Math.max(v, p.ground));
      // both levels below the ground: the two pinned dots side by side, left and right of the time line
      p.pinDx = (d) =>
        p.snowLimit && p.ground != null && d && d.y == null && d.y2 == null ? 4 : 0;
      p.top = top;
      p.bot = bot;
      const pd = pin != null ? valueAt(p, pin) : null;
      // snowfall limit: solid where the step ending there has precipitation (p.wetAt), dashed and faint where it is dry
      // levels below the ground (no value from the model) rest on the ground band, if the terrain is known; values
      // already a little below it (the model stops giving them about at the ground) are drawn on it too
      const atGround = (data) =>
        p.ground == null
          ? data
          : data.map((d) => ({
              ...d,
              y: d.y == null ? p.ground : Math.max(d.y, p.ground),
              under: d.y == null,
            }));
      // pixel height of a point: on the ground the lines are lifted a little (lift px) so they do not overlap
      const yPx = (d, lift) => (d.under ? Y(p.ground) - lift : Y(d.y));
      // line of the freezing-level panel by segments: along the ground (missing value) thin and dotted; the snowfall
      // limit (limit = true) solid where the step ending there has precipitation (p.wetAt), dashed and faint where dry
      const drawLine = (raw, color, limit) => {
        const data = atGround(raw);
        const lift = limit || p.dashed ? 2.5 : 5;
        const runs = []; // [style, path, last index]
        data.forEach((d, j) => {
          const prev = data[j - 1],
            next = data[j + 1];
          if (d.y == null) return;
          // single value from the model between missing ones (or between points on the ground): a dot, otherwise
          // it is invisible or looks like part of the dotted line
          if (!d.under && (prev?.y == null || prev.under) && (next?.y == null || next.under))
            svg.push(
              `<circle cx="${X(d.x).toFixed(1)}" cy="${Y(d.y).toFixed(1)}" r="2.5" fill="${color}"/>`,
            );
          if (prev?.y == null) return;
          const style =
            d.under || prev.under
              ? "ground"
              : !limit || p.wetAt(d, j, data)
                ? "solid"
                : "dry";
          const seg = `L${X(d.x).toFixed(1)},${yPx(d, lift).toFixed(1)}`;
          const last = runs[runs.length - 1];
          if (last && last[0] === style && last[2] === j - 1) {
            last[1] += seg;
            last[2] = j;
          } else
            runs.push([style, `M${X(prev.x).toFixed(1)},${yPx(prev, lift).toFixed(1)}${seg}`, j]);
        });
        const attrs = {
          solid: 'stroke-width="2" stroke-linecap="round"',
          dry: 'stroke-opacity="0.6" stroke-width="1.5" stroke-dasharray="4 3"',
          ground: 'stroke-opacity="0.8" stroke-width="1.5" stroke-dasharray="0.5 3.5" stroke-linecap="round"',
        };
        for (const [style, path] of runs)
          svg.push(
            `<path d="${path}" fill="none" stroke="${color}" ${attrs[style]} stroke-linejoin="round"/>`,
          );
      };
      const drawLimit = (raw, color) => drawLine(raw, color, true);
      if (p.groundLabel != null && p.kind === "line")
        // model terrain: the axis starts there, its height is the first number. The
        // model smooths the relief (Grigna 2410 m, model cell about 1800 m): the levels are relative to its ground
        // (the bottom edge of the panel is already a line): only its height, at the right of the title line
        {
          // long text if it fits after the title (widths estimated as for the notices), "suolo 1788 m" on phones
          const titleW = Math.ceil(p.title.length * 7.3 + (p.unit.length + 3) * 6.3) + 12,
            long = `suolo del modello ${fmt(p.groundLabel, 0)} m`,
            text = titleW + long.length * 6.4 <= L + pw ? long : `suolo ${fmt(p.groundLabel, 0)} m`;
          svg.push(
            `<text class="ch-tick" x="${L + pw}" y="${top - 20}" text-anchor="end">${text}</text>`,
          );
        }
      // the unit after a fixed 4 px, not after a space: Safari can draw "(°C)" with another font and a wider space
      svg.push(
        `<text class="ch-title" x="0" y="${top - 20}">${p.title}<tspan class="ch-note" dx="4">(${p.unit})${p.note ? " · " + p.note : ""}</tspan></text>`,
      );
      // axis from the model ground: the panel is closed by an ordinary grid line there; a grid line within 8 px of
      // it would look like a double edge
      if (p.ground != null && p.kind === "line")
        svg.push(
          `<line class="ch-grid" x1="${L}" x2="${L + pw}" y1="${Y(p.ground)}" y2="${Y(p.ground)}"/>`,
        );
      for (const t of ticks) {
        if (p.ground != null && Math.abs(Y(t) - Y(p.ground)) < 8) continue;
        svg.push(
          `<line class="ch-grid" x1="${L}" x2="${L + pw}" y1="${Y(t)}" y2="${Y(t)}"/>`,
        );
        // grid panels: numbers only on the lines that are multiples of `every` (the others are left blank)
        if (
          (!every || Math.abs(t / every - Math.round(t / every)) < 1e-9) &&
          // the model ground has its own number (below): no other number too close to it
          (p.ground == null || Math.abs(Y(t) - Y(p.ground)) >= 12)
        )
          svg.push(
            `<text class="ch-tick ch-ytick" x="${L - 4}" y="${Y(t) + 3.5}" text-anchor="end">${tickText(t)}</text>`,
          );
      }
      if (p.ground != null && p.kind === "line")
        // the axis starts at the model ground: its height is the first number
        svg.push(
          `<text class="ch-tick ch-ytick" x="${L - 4}" y="${Y(p.ground) + 3.5}" text-anchor="end">${fmt(p.ground, 0)}</text>`,
        );
      if ((p.zero || p.zeroLine) && lo < 0 && hi > 0)
        svg.push(
          `<line class="ch-zero" x1="${L}" x2="${L + pw}" y1="${Y(0)}" y2="${Y(0)}"/>`,
        );
      if (p.kind === "bar") {
        let accLine = "";
        if (p.cum) {
          // accumulation since the start of the run: light blue area behind the bars, blue line on top, scale on the right
          const cvals = p.cum.map((d) => d.y).filter((y) => y != null);
          const cmax = Math.max(1, ...cvals),
            cticks = niceTicks(0, cmax);
          const cstep = cticks[1] - cticks[0] || 1;
          while (cticks[cticks.length - 1] < cmax)
            cticks.push(cticks[cticks.length - 1] + cstep); // the line stays in the panel
          const chi = cticks[cticks.length - 1] || 1;
          const Yc = (y) => bot - (y / chi) * PH;
          let path = `M${X(x0).toFixed(1)},${bot}`,
            lastX = X(x0);
          for (const d of p.cum)
            if (d.y != null) {
              lastX = X(d.x);
              path += `L${lastX.toFixed(1)},${Yc(d.y).toFixed(1)}`;
            }
          svg.push(
            `<path class="ch-acc-area" d="${path}L${lastX.toFixed(1)},${bot}Z" stroke="none"/>`,
          );
          if (p.snowCum) {
            // accumulated snow (cm, 10:1 = mm of water: same scale) as a violet area below the precipitation one
            let sp = `M${X(x0).toFixed(1)},${bot}`,
              sx = X(x0);
            for (const d of p.snowCum)
              if (d.y != null) {
                sx = X(d.x);
                sp += `L${sx.toFixed(1)},${Yc(d.y).toFixed(1)}`;
              }
            svg.push(
              `<path d="${sp}L${sx.toFixed(1)},${bot}Z" fill="${SNOW_BAR}" fill-opacity="0.22" stroke="none"/>`,
              `<path d="${sp.replace(/^M[^L]*L/, "M")}" fill="none" stroke="${SNOW_BAR}" stroke-opacity="0.8" stroke-width="1" stroke-linejoin="round"/>`,
            );
          }
          accLine = `<path class="ch-acc" d="${path}" fill="none" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"/>`;
          for (const t of cticks)
            svg.push(
              // decimals of the step: with 0.5 or 2.5 the labels were rounded and repeated ("0 1 1 2")
              `<text class="ch-tick ch-ytick ch-acc-tick" x="${L + pw + 5}" y="${Yc(t) + 3.5}">${fmt(t, Number.isInteger(cstep) ? 0 : 1)}</text>`,
            );
        }
        const flakes = []; // columns with snow: snowflake on top
        for (const d of p.data) {
          if (d.y == null || d.y < 0.05 || d.b <= x0) continue; // column before the start of the axis
          const xa = X(Math.max(d.a, x0)) + 1,
            xb = X(d.b) - 1,
            y = Y(d.y);
          svg.push(
            `<rect x="${xa}" y="${y}" width="${Math.max(1, xb - xa)}" height="${Math.max(0, bot - y)}" rx="1.5" fill="${p.color}"${pin != null && pin > d.a && pin <= d.b ? ' class="ch-pin-bar"' : ""}/>`,
          );
          // snow: the upper part of the bar, in violet (how much of the precipitation falls as snow)
          if (d.snow >= 0.05) {
            const ys = y + (bot - y) * (d.snow / d.y);
            svg.push(
              `<rect x="${xa}" y="${y}" width="${Math.max(1, xb - xa)}" height="${Math.max(0, ys - y)}" rx="1.5" fill="${SNOW_BAR}"/>`,
            );
            flakes.push({ x: (xa + xb) / 2, y: y - 3, cm: d.snow });
          }
        }
        // snowflake above each column with snow (︎: text symbol, not the coloured emoji)
        for (const f of flakes)
          svg.push(
            `<text x="${f.x.toFixed(1)}" y="${f.y.toFixed(1)}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="${SNOW_BAR}">\u2744\uFE0E</text>`,
          );
        if (accLine) svg.push(accLine);
      } else if (p.dashed) {
        // only the snowfall limit (ICON-2I RUC): drawn like the second line of the other models
        drawLimit(p.data, p.color, p);
        const py1 = pd ? p.pinY(pd.y, false) : null;
        if (py1 != null)
          p.pinDot = `<circle class="ch-pin-dot" cx="${X(pin).toFixed(1)}" cy="${py1.toFixed(1)}" r="4" fill="${p.color}"/>`;
      } else {
        if (p.ground != null) drawLine(p.data, p.color, false);
        else {
          let path = "",
            pen = false;
          if (p.area) {
            // filled down to the bottom, one shape per stretch without missing values
            let shape = "";
            p.data.forEach((d, j) => {
              if (d.y == null) return;
              const x = X(d.x).toFixed(1);
              if (p.data[j - 1]?.y == null) shape += `M${x},${bot}`;
              shape += `L${x},${Y(d.y).toFixed(1)}`;
              if (p.data[j + 1]?.y == null) shape += `L${x},${bot}Z`;
            });
            svg.push(`<path d="${shape}" fill="${p.color}" fill-opacity="0.3" stroke="none"/>`);
          }
          p.data.forEach((d, j) => {
            if (d.y == null) {
              pen = false;
              return;
            }
            path += `${pen ? "L" : "M"}${X(d.x).toFixed(1)},${Y(d.y).toFixed(1)}`;
            pen = true;
            // isolated value (missing before and after, e.g. the freezing level above the ground for one step only):
            // a line of a single point is invisible, so a dot
            if (p.data[j - 1]?.y == null && p.data[j + 1]?.y == null)
              svg.push(
                `<circle cx="${X(d.x).toFixed(1)}" cy="${Y(d.y).toFixed(1)}" r="3" fill="${p.color}"/>`,
              );
          });
          svg.push(
            `<path d="${path}" fill="none" stroke="${p.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`,
          );
        }
        if (p.snowLimit) drawLimit(p.snowLimit.data, p.snowLimit.color, p);
        const py = pd ? p.pinY(pd.y, false) : null,
          py2 = pd && p.snowLimit ? p.pinY(pd.y2, true) : null;
        if (py != null)
          p.pinDot = `<circle class="ch-pin-dot" cx="${(X(pin) - p.pinDx(pd)).toFixed(1)}" cy="${py.toFixed(1)}" r="4" fill="${p.color}"/>`;
        if (py2 != null)
          p.pinDot =
            (p.pinDot || "") +
            `<circle class="ch-pin-dot" cx="${(X(pin) + p.pinDx(pd)).toFixed(1)}" cy="${py2.toFixed(1)}" r="4" fill="${p.snowLimit.color}"/>`;
      }
      if (p.arrows) {
        // arrows pointing where the wind goes, one every ~22 px
        const k = Math.max(1, Math.ceil(22 / (pw / p.data.length)));
        p.data.forEach((d, j) => {
          if (j % k || d.u == null || d.y < 2) return;
          const ang = (Math.atan2(-d.v, d.u) * 180) / Math.PI; // screen: y pointing down
          svg.push(
            `<g transform="translate(${X(d.x).toFixed(1)},${top + 7}) rotate(${ang.toFixed(0)})" stroke="${p.color}" stroke-width="1.4" fill="none" stroke-linecap="round"><path d="M-6,0H6M2.5,-3.5L6,0L2.5,3.5"/></g>`,
          );
        });
      }
      if (p.info) {
        // notice next to the title, like the chart notices (amber). Widths estimated from the characters: title
        // 12.5 px bold ~7.3 px, unit 11.5 px ~6.3 px, box text 11.5 px ~6.2 px
        const bx =
            Math.ceil(p.title.length * 7.3 + (p.unit.length + 3) * 6.3) + 8,
          room = W - R - bx,
          text =
            p.info.find((t) => t.length * 6.6 + 16 <= room) ?? // 6.6: margin, 6.2 overflowed on phones
            p.info[p.info.length - 1],
          bw = Math.ceil(text.length * 6.2) + 16,
          bh = 19,
          by = top - 20 - 13.5;
        svg.push(
          `<rect class="ch-info-bg" x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="5"/>`,
          `<rect class="ch-info" x="${bx + 0.5}" y="${by + 0.5}" width="${bw - 1}" height="${bh - 1}" rx="5"/>`,
          `<text class="ch-info-text" x="${bx + 8}" y="${top - 20}">${text}</text>`,
        );
      }
    });
    const yTop = 0,
      yBot = H - AXIS;
    // day names ("mer 11") if there is room, otherwise just the number
    const dayFmt =
      pw / ((x1 - x0) / 24) >= 52
        ? { weekday: "short", day: "numeric" }
        : { day: "numeric" };
    for (const h of days) {
      svg.push(
        `<line class="ch-day" x1="${X(h)}" x2="${X(h)}" y1="${HEAD + 2}" y2="${yBot}"/>`,
      );
      const d = new Date(t0 + h * 3600e3).toLocaleDateString("it-IT", {
        timeZone: "Europe/Rome",
        ...dayFmt,
      });
      svg.push(
        `<text class="ch-tick" x="${X(h)}" y="${yBot + 26}" text-anchor="middle" font-weight="600">${d}</text>`,
      );
      svg.push(
        `<text class="ch-tick" x="${X(h)}" y="${yBot + 12}" text-anchor="middle">00</text>`,
      );
    }
    for (const [h, hh] of hours)
      svg.push(
        `<text class="ch-tick" x="${X(h)}" y="${yBot + 12}" text-anchor="middle">${String(hh).padStart(2, "0")}</text>`,
      );
    if (pin != null) {
      // pinned time line above everything, then the dots
      svg.push(
        `<line class="ch-pin" x1="${X(pin)}" x2="${X(pin)}" y1="${HEAD + 2}" y2="${yBot}"/>`,
      ); // the box with the values sits next to it, at the top
      for (const p of panels) if (p.pinDot) svg.push(p.pinDot);
    }
    if (exportW) {
      // pinned time box, as in the page but without the links: rows of pieces [text, bold?]
      const B = "\u0001",
        E = "\u0002"; // bold placeholder, then split into pieces
      const pinBox =
        pin == null
          ? null
          : {
              x: X(pin),
              right: X(x1),
              head: `${fmtLocal(new Date(t0 + pin * 3600e3))} · +${pin}h`,
              rows: panels
                .map((p) => {
                  const d = valueAt(p, pin);
                  if (!d) return null;
                  return `${p.tip(d)} ${valueText(p, d, (x) => B + x + E, false)}`
                    .split(/(?=\u0001)|\u0002/)
                    .filter(Boolean)
                    .map((t) => (t[0] === B ? [t.slice(1), true] : [t, false]));
                })
                .filter(Boolean),
            };
      return { markup: svg.join(""), W, H, pinBox };
    }
    svg.push(
      `<line class="ch-cursor" id="ch-cursor" x1="0" x2="0" y1="${HEAD + 2}" y2="${yBot}" visibility="hidden"/>`,
    );
    // time of the point card: line and dots on the curves (the values are in the card)
    svg.push(
      `<line class="ch-cursor pinned" id="ch-pinline" x1="0" x2="0" y1="${HEAD + 2}" y2="${yBot}" visibility="hidden"/><g id="ch-pindots"></g>`,
    );
    svg.push(
      `<rect id="ch-hit" x="${L}" y="${yTop}" width="${pw}" height="${yBot}" fill="transparent"/>`,
    );
    chartUi.body.innerHTML =
      `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="Andamento nel tempo">${svg.join("")}</svg>` +
      '<div class="chart-tip" hidden></div>';

    // reading the values: the step nearest to the pointer, on all panels
    const svgEl = chartUi.body.querySelector("svg"),
      tip = chartUi.body.querySelector(".chart-tip");
    const cursor = svgEl.querySelector("#ch-cursor"),
      pinLine = svgEl.querySelector("#ch-pinline");
    const pinDots = svgEl.querySelector("#ch-pindots");
    const stepAt = (clientX) => {
      const r = svgEl.getBoundingClientRect();
      const h =
        x0 + ((((clientX - r.left) / r.width) * W - L) / pw) * (x1 - x0);
      return steps.reduce((a, b) =>
        Math.abs(b - h) < Math.abs(a - h) ? b : a,
      );
    };
    // time and values of all panels at a step: tooltip and pinned time bar
    const timeHtml = (st, close = "") =>
      `<div class="t"><span>${fmtLocal(new Date(t0 + st * 3600e3))} · +${st}h</span>${close}</div>`;
    const rowsHtml = (st) =>
      panels
        .map((p) => {
          const d = valueAt(p, st);
          if (!d) return "";
          // same rows as the pinned time box in the image (precipitation too: column and total)
          return `<div>${p.tip(d)} ${valueText(p, d, (x) => `<b>${x}</b>`, false)}</div>`;
        })
        .join("");
    // reading tooltip (dark, mouse hover) or point card (light, with ✕)
    const showAt = (st, clientX, clientY, pinned = false) => {
      cursor.setAttribute("x1", X(st));
      cursor.setAttribute("x2", X(st));
      cursor.setAttribute("visibility", pinned ? "hidden" : "visible");
      tip.classList.toggle("pinned", pinned);
      tip.innerHTML =
        timeHtml(st, pinned ? TIP_CLOSE : "") + rowsHtml(st);
      tip.hidden = false;
      const br = chartUi.body.getBoundingClientRect();
      const cx = clientX - br.left,
        w = tip.offsetWidth;
      tip.style.left = `${Math.max(4, Math.min(cx + 14 + w > br.width ? cx - 14 - w : cx + 14, br.width - w - 4))}px`;
      tip.style.top = tipTop(
        tip,
        clientY - br.top + chartUi.body.scrollTop - 20,
      );
    };
    const hide = () => {
      tip.hidden = true;
      cursor.setAttribute("visibility", "hidden");
    };
    // point card at the top of the visible part, next to its line
    const showPinTip = () => {
      const r = svgEl.getBoundingClientRect();
      showAt(
        chartPin,
        r.left + (X(chartPin) / W) * r.width,
        chartUi.body.getBoundingClientRect().top + 4,
        true,
      );
    };
    const renderPin = () => {
      const on = chartPin != null && steps.includes(chartPin);
      pinLine.setAttribute("visibility", on ? "visible" : "hidden");
      pinDots.innerHTML = "";
      if (!on) return;
      pinLine.setAttribute("x1", X(chartPin));
      pinLine.setAttribute("x2", X(chartPin));
      pinDots.innerHTML = panels
        .map((p) => {
          const d = p.kind === "line" ? valueAt(p, chartPin) : null;
          const y = d && p.pinY ? p.pinY(d.y, false) : null,
            y2 = d && p.snowLimit ? p.pinY(d.y2, true) : null;
          return (
            (y != null
              ? `<circle class="ch-pin-dot" cx="${(X(chartPin) - p.pinDx(d)).toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${p.color}"/>`
              : "") +
            (y2 != null
              ? `<circle class="ch-pin-dot" cx="${(X(chartPin) + p.pinDx(d)).toFixed(1)}" cy="${y2.toFixed(1)}" r="4" fill="${p.snowLimit.color}"/>`
              : "")
          );
        })
        .join("");
    };
    const pinAt = (st) => {
      chartPin = st;
      renderPin();
      showPinTip();
    };
    const unpin = () => {
      chartPin = null;
      renderPin();
      hide();
    };
    tip.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-act=remove]")) unpin();
    });
    mountPointCard(svgEl.querySelector("#ch-hit"), {
      stepAt,
      pinAt,
      read: (st, ev) => showAt(st, ev.clientX, ev.clientY),
      hide,
    });
    closeTipOutside(tip, hide);
    clearChartPin = unpin;
    renderPin(); // redraw (dialog resized): the card stays
    if (chartPin != null && steps.includes(chartPin)) showPinTip();
  }

  // ---------- point tooltip (native grid, nearest neighbour): with the mouse it follows the pointer. On touch devices
  // there is none: a tap opens the point menu, which shows the same values
  map.on("mousemove", (e) => {
    if (hoverMq.matches) showProbe(e);
  });
  // Point menu: right click with the mouse (the values are already in the tooltip that follows the pointer, the left
  // click stays free for the double click zoom); single tap on touch devices, right away (they have no double tap
  // zoom, see applyLandscape: waiting to tell it apart slowed every tap down). Ensemble mode: click or tap opens the
  // spaghetti of the point; with the mouse it waits a moment, so a double click zooms without opening it.
  const DOUBLE_CLICK_MS = 280;
  let pendingClick = null;
  function cancelPendingClick() {
    clearTimeout(pendingClick);
    pendingClick = null;
  }
  map.on("contextmenu", (e) => {
    e.originalEvent?.preventDefault?.();
    if (hoverMq.matches && state.extra !== "ens") openMapMenu(e.latlng);
  });
  function pointAction(ll) {
    if (state.extra === "ens") {
      if (live.on || menuLL) return;
      openEnsemble({
        name: coordText(ll),
        lat: +ll.lat.toFixed(4),
        lon: +ll.lng.toFixed(4),
      });
      return;
    }
    openMapMenu(ll); // values, share, add to places, chart, with the pulsing dot
  }
  map.on("click", (e) => {
    if (!hoverMq.matches) {
      pointAction(e.latlng); // touch
      return;
    }
    if (state.extra !== "ens") return; // mouse: the menu is on the right click
    if (pendingClick) {
      cancelPendingClick(); // second click: double click, the map zooms
      return;
    }
    const ll = e.latlng;
    pendingClick = setTimeout(() => {
      pendingClick = null;
      pointAction(ll);
    }, DOUBLE_CLICK_MS);
  });
  function showProbe(e) {
    if (live.on) return; // sharing over the map: no tooltip in the image's way
    // over a place (or with its popup open there) the black popup is enough: one tooltip at a time
    if (
      !current ||
      menuLL ||
      state.extra !== "none" ||
      popIdx != null ||
      e.originalEvent?.target?.closest?.(".pt, .pt-pop")
    ) {
      ui.probe.hidden = true;
      return;
    }
    const { lat0, lon0, dlat, dlon, nx, ny } = current.grid;
    const ix = Math.round((e.latlng.lng - lon0) / dlon);
    const iy = Math.round((e.latlng.lat - lat0) / dlat);
    let text;
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) {
      ui.probe.hidden = true;
      return;
    } // outside the data: no tooltip
    else {
      const v = current.values[iy * nx + ix];
      if (v == null) {
        ui.probe.hidden = true;
        return;
      }
      text = `<b>${v.toFixed(variable().decimals)}</b> ${current.units}`;
      const d = current.u
        ? windDirAt(current, e.latlng.lat, e.latlng.lng)
        : null;
      if (d) text += ` da ${d.name}`;
    }
    const snow = snowText(e.latlng);
    if (snow) text += ` · neve <b>${snow}</b> cm`;
    // the lines' field of the entry shown: after a change of entry the old one stays until the new map is loaded,
    // and the new entry may have no lines (no name for them)
    if (currentContour && variable().contour_field) {
      const z = valueAt(currentContour, e.latlng.lat, e.latlng.lng);
      if (z != null)
        text += ` · ${contourName().toLowerCase()} <b>${Math.round(z)}</b> ${currentContour.units}`;
    }
    // as for the lines: the old entry's arrows stay until the new map is loaded, the new entry may have none
    if (currentArrows && variable().arrows) {
      // combined with arrows: wind speed and direction at the point
      const { lat0, lon0, dlat, dlon, nx, ny } = currentArrows.grid;
      const ix = Math.round((e.latlng.lng - lon0) / dlon),
        iy = Math.round((e.latlng.lat - lat0) / dlat);
      const u =
        ix >= 0 && iy >= 0 && ix < nx && iy < ny
          ? currentArrows.u[iy * nx + ix]
          : null;
      const v = u == null ? null : currentArrows.v[iy * nx + ix];
      if (u != null && v != null) {
        const d = windDirAt(currentArrows, e.latlng.lat, e.latlng.lng);
        text += ` · ${lcFirst(variable().arrows.label)} <b>${Math.round(Math.hypot(u, v))}</b> km/h${d ? ` da ${d.name}` : ""}`;
      }
    }
    // second line: the extra fields (on the T850 map the height of the 850 hPa surface)
    const more = extras()
      .map((d) => [d, extraValue(d, e.latlng.lat, e.latlng.lng)])
      .filter(([, x]) => x)
      .map(
        ([d, x]) =>
          `${SHORT[d.var] || d.label} <b>${x.replace(/ (\S+)$/, "</b> $1")}`,
      );
    if (more.length)
      text += `<div class="probe-more">${more.join(" · ")}</div>`;
    ui.probe.innerHTML = text;
    // right of the mouse, left if it does not fit; always inside the window (8px from the edges)
    ui.probe.hidden = false;
    const W = map.getContainer().clientWidth,
      H = map.getContainer().clientHeight;
    const w = ui.probe.offsetWidth,
      h = ui.probe.offsetHeight,
      { x, y } = e.containerPoint;
    let left = x + 14;
    if (left + w > W - 8) left = x - 14 - w;
    left = Math.min(Math.max(left, 8), Math.max(8, W - 8 - w));
    const top = Math.min(Math.max(y - h / 2, 8), Math.max(8, H - 8 - h));
    // anchored point off screen: the tooltip does not stay stuck to the edge
    if (!e.originalEvent && (x < 0 || y < 0 || x > W || y > H)) {
      ui.probe.hidden = true;
      return;
    }
    ui.probe.style.left = `${left}px`;
    ui.probe.style.top = `${top}px`;
  }
  map.on("mouseout", () => {
    ui.probe.hidden = true;
  });

  // ---------- menu of a map point: right click (mouse) or tap (touch) on the map.
  // Header with the value at the point and the coordinates; Condividi (image with marker and value),
  // Aggiungi alle località (name prefilled with the coordinates, editable right away), Meteogramma, Multimodel.
  const mapMenu = document.createElement("div");
  mapMenu.className = "map-menu";
  mapMenu.hidden = true;
  mapMenu.setAttribute("role", "menu");
  const mapMenuPin = document.createElement("div");
  mapMenuPin.className = "map-menu-pin";
  mapMenuPin.hidden = true;
  document.body.append(mapMenuPin, mapMenu);
  let menuOpenedAt = 0;
  const coordText = (ll) => `${ll.lat.toFixed(3)}, ${ll.lng.toFixed(3)}`;
  /** All map values at the point, like the tooltip, as plain text: colours, lines, wind arrows and
   *  extra fields ("12.4 mm · vento 10 m 25 km/h da SO"); "" without data. */
  function pointValueText(ll) {
    if (!current || state.extra !== "none") return "";
    const v = valueAt(current, ll.lat, ll.lng);
    if (v == null) return "";
    let t = `${v.toFixed(variable().decimals)} ${current.units}`;
    const d = current.u ? windDirAt(current, ll.lat, ll.lng) : null;
    if (d) t += ` da ${d.name}`;
    const snow = snowText(ll);
    if (snow) t += ` · neve ${snow} cm`;
    if (currentContour && variable().contour_field) {
      const z = valueAt(currentContour, ll.lat, ll.lng);
      if (z != null)
        t += ` · ${contourName().toLowerCase()} ${Math.round(z)} ${currentContour.units}`;
    }
    if (currentArrows && variable().arrows) {
      const { lat0, lon0, dlat, dlon, nx, ny } = currentArrows.grid;
      const ix = Math.round((ll.lng - lon0) / dlon),
        iy = Math.round((ll.lat - lat0) / dlat);
      if (ix >= 0 && iy >= 0 && ix < nx && iy < ny) {
        const u = currentArrows.u[iy * nx + ix],
          w = currentArrows.v[iy * nx + ix];
        if (u != null && w != null) {
          const d = windDirAt(currentArrows, ll.lat, ll.lng);
          t += ` · ${lcFirst(variable().arrows.label)} ${Math.round(Math.hypot(u, w))} km/h${d ? ` da ${d.name}` : ""}`;
        }
      }
    }
    for (const x of extras()) {
      const val = extraValue(x, ll.lat, ll.lng);
      if (val) t += ` · ${SHORT[x.var] || x.label} ${val}`;
    }
    return t;
  }
  const escHtml = (t) =>
    String(t).replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
    );
  /** Menu dot fixed on a point (with the menu closed too, while adding). */
  function showPinAt(ll) {
    const cr = map.getContainer().getBoundingClientRect();
    const p = map.latLngToContainerPoint(ll);
    mapMenuPin.style.left = `${cr.left + p.x}px`;
    mapMenuPin.style.top = `${cr.top + p.y}px`;
    mapMenuPin.hidden = false;
  }
  /** Height of the status bar area (iPhone home screen app), 0 elsewhere. */
  const safeProbe = document.createElement("div");
  safeProbe.style.cssText =
    "position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;height:env(safe-area-inset-top,0px)";
  document.body.append(safeProbe);
  const safeAreaTop = () => safeProbe.offsetHeight;
  /** keep: the visible part changed (keyboard, iOS moving the page): the menu stays where it is while it is
   *  still entirely visible, and moves only if it would end up hidden (no jumps when opening the folder list). */
  function placeMapMenu(keep = false) {
    if (!menuLL) return;
    const cr = map.getContainer().getBoundingClientRect();
    const p = map.latLngToContainerPoint(menuLL);
    const x = cr.left + p.x,
      y = cr.top + p.y;
    mapMenuPin.style.left = `${x}px`;
    mapMenuPin.style.top = `${y}px`;
    const w = mapMenu.offsetWidth,
      h = mapMenu.offsetHeight;
    // visible part of the page: on mobile, with the keyboard open (name field), it is shorter than the window.
    // Only while a field of the menu has the focus: iOS (home screen app) can keep a stale, shorter visual
    // viewport after the keyboard closes, and every menu ended up clamped at the top, under the status bar
    const vv = mapMenu.contains(document.activeElement) &&
      document.activeElement.matches("input, textarea")
      ? window.visualViewport
      : null;
    const safeTop = vv ? 0 : safeAreaTop();
    const vx = vv?.offsetLeft ?? 0,
      vy = vv?.offsetTop ?? safeTop,
      vw = vv?.width ?? document.documentElement.clientWidth,
      vh = vv?.height ?? document.documentElement.clientHeight - safeTop;
    if (keep && !mapMenu.hidden) {
      const r = mapMenu.getBoundingClientRect();
      if (
        r.top >= vy + 4 &&
        r.bottom <= vy + vh - 4 &&
        r.left >= vx + 4 &&
        r.right <= vx + vw - 4
      )
        return;
    }
    // below right of the point; if it does not fit, left or above, always inside the visible part
    let left = x + 12,
      top = y + 12;
    if (left + w > vx + vw - 8) left = x - 12 - w;
    if (top + h > vy + vh - 8) top = y - 12 - h;
    mapMenu.style.left = `${Math.min(Math.max(left, vx + 8), Math.max(vx + 8, vx + vw - 8 - w))}px`;
    mapMenu.style.top = `${Math.min(Math.max(top, vy + 8), Math.max(vy + 8, vy + vh - 8 - h))}px`;
  }
  // the keyboard opens or closes (or iOS moves the page): the menu stays above the keyboard
  window.visualViewport?.addEventListener("resize", () => placeMapMenu(true));
  window.visualViewport?.addEventListener("scroll", () => placeMapMenu(true));
  function openMapMenu(ll) {
    if (live.on) return;
    if (synoptic()) return; // synoptic chart: no point menu
    closePlacePop();
    ui.probe.hidden = true;
    menuLL = ll;
    menuOpenedAt = Date.now();
    const value = pointValueText(ll);
    // title: the coordinates (with the X to close); below, small, the map values at the point
    mapMenu.innerHTML =
      `<div class="map-menu-head">` +
      `<span class="map-menu-title">${coordText(ll)}</span>` +
      `<button type="button" class="map-menu-close" data-act="close" aria-label="Chiudi">✕</button>` +
      (value ? `<span class="map-menu-value">${escHtml(value)}</span>` : "") +
      `</div>` +
      `<button type="button" role="menuitem" data-act="share">Condividi questo punto</button>` +
      `<button type="button" role="menuitem" data-act="place">Aggiungi alle località</button>` +
      `<button type="button" role="menuitem" data-act="chart">Meteogramma</button>` +
      (meta.series
        ? `<button type="button" role="menuitem" data-act="multi" title="Precipitazione e temperatura a 850 hPa di tutti i modelli">Multimodel</button>`
        : "");
    mapMenu.hidden = false;
    mapMenuPin.classList.remove("loading");
    mapMenuPin.hidden = false;
    document.body.classList.add("map-menu-open"); // normal cursor on the map while the menu is open
    placeMapMenu();
    mapMenu
      .querySelector("[role=menuitem]:not(:disabled)")
      ?.focus({ preventScroll: true });
  }
  /** Place just added from the menu: its marker appears with a bounce and a wave (see .pt-num.pt-new). */
  function popNewPlace() {
    const num = pointMarkers.at(-1)?.getElement()?.querySelector(".pt-num");
    if (!num) return;
    num.classList.remove("pt-new");
    void num.offsetWidth; // restarts the animation
    num.classList.add("pt-new");
    num.addEventListener("animationend", function done(e) {
      if (e.pseudoElement !== "::after") return; // the wave ends, it lasts longer than the bounce
      num.classList.remove("pt-new");
      num.removeEventListener("animationend", done);
    });
  }
  function closeMapMenu() {
    if (!menuLL) return;
    menuLL = null;
    mapMenu.hidden = true;
    mapMenuPin.hidden = true;
    document.body.classList.remove("map-menu-open");
  }
  /** Add to places: the menu becomes a field with the name (the coordinates, already selected), the folder (if
   *  there is at least one; the open one is preselected) and Aggiungi. */
  function askPlaceName(ll) {
    const esc = (t) =>
      t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    // folder: compact select of our own (looks like the model one). Not a <select>: on phones tapping it closes the
    // keyboard and opens the system picker, and the menu jumps; here the name field keeps the focus
    const opts = [{ id: "", name: "Nessuna" }, ...folders];
    const folderField = folders.length
      ? `<span class="map-menu-label" id="map-menu-folder-l">Cartella</span>` +
        `<div class="fsel">` +
        `<button type="button" class="fsel-btn" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="map-menu-folder-l"></button>` +
        `<div class="fsel-list" role="listbox" aria-labelledby="map-menu-folder-l" hidden>` +
        opts
          .map(
            (f) =>
              `<div role="option" data-folder="${f.id}" aria-selected="false">${f.id ? FOLDER_ICON : '<span class="fsel-none"></span>'}<span>${esc(f.name)}</span></div>`,
          )
          .join("") +
        `</div></div>`
      : "";
    mapMenu.innerHTML =
      `<form class="map-menu-form"><label for="map-menu-name">Nome della località</label>` +
      `<input id="map-menu-name" type="text" maxlength="60" autocomplete="off" required>` +
      folderField +
      `<div class="map-menu-row"><button type="button" data-act="cancel">Annulla</button>` +
      `<button type="submit" class="primary">Aggiungi</button></div></form>`;
    const input = mapMenu.querySelector("input");
    input.value = coordText(ll);
    // preselected: the folder you are in, "Nessuna" outside folders
    let folder = openFolder;
    const fsel = mapMenu.querySelector(".fsel");
    if (fsel) {
      const btn = fsel.querySelector(".fsel-btn"),
        list = fsel.querySelector(".fsel-list");
      const show = () => {
        const f = opts.find((o) => o.id === (folder || ""));
        btn.innerHTML = `${f.id ? FOLDER_ICON : ""}<span class="fsel-text"></span>`;
        btn.querySelector(".fsel-text").textContent = f.name;
        list
          .querySelectorAll("[data-folder]")
          .forEach((o) =>
            o.setAttribute("aria-selected", String(o.dataset.folder === f.id)),
          );
      };
      const toggle = (open) => {
        list.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
        if (!open) return;
        // below the button; above if it does not fit in the visible part (keyboard open)
        const vv = window.visualViewport;
        const bottom = (vv ? vv.offsetTop + vv.height : innerHeight) - 8;
        list.classList.toggle(
          "up",
          btn.getBoundingClientRect().bottom + 4 + list.offsetHeight > bottom,
        );
      };
      // pointerdown without default: the focus stays in the name field (keyboard open, menu still)
      for (const el of [btn, list])
        el.addEventListener("pointerdown", (e) => e.preventDefault());
      btn.addEventListener("click", () => toggle(list.hidden));
      // closes with a tap elsewhere in the menu (name field, buttons) and with Esc
      // on the form, rebuilt at each opening: no listeners piling up on the menu
      const form = mapMenu.querySelector("form");
      form.addEventListener("pointerdown", (e) => {
        if (!list.hidden && !fsel.contains(e.target)) toggle(false);
      });
      form.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !list.hidden) {
          e.stopPropagation(); // only the list, not the whole menu
          toggle(false);
        }
      });
      list.addEventListener("click", (e) => {
        const o = e.target.closest("[data-folder]");
        if (!o) return;
        folder = o.dataset.folder || null;
        show();
        toggle(false);
      });
      show();
    }
    placeMapMenu();
    input.focus();
    input.select();
    // the dialog closes right away; the dot stays on the point while loading, then gives way to the new
    // marker (bounce and wave, see popNewPlace). Point chosen on the map: added even near a place.
    mapMenu.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = input.value.trim() || coordText(ll);
      input.blur(); // on mobile it closes the keyboard
      closeMapMenu();
      showPinAt(ll);
      mapMenuPin.classList.add("loading");
      setTimeout(() => {
        mapMenuPin.classList.remove("loading");
        if (!menuLL) mapMenuPin.hidden = true; // another menu may have opened in the meantime
        if (addPlace(name, ll.lat, ll.lng, true, folder)) popNewPlace();
      }, 450);
    });
  }
  mapMenu.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!act || !menuLL) return;
    const ll = menuLL;
    if (act === "close") {
      closeMapMenu();
      return;
    }
    if (act === "place") {
      askPlaceName(ll);
      return;
    }
    const text = pointValueText(ll);
    closeMapMenu();
    if (act === "share") {
      shareUi.btn.pin = { latlng: ll, text };
      shareUi.btn.click();
    } else if (act === "chart" || act === "multi")
      openChart(
        {
          name: coordText(ll),
          lat: +ll.lat.toFixed(4),
          lon: +ll.lng.toFixed(4),
        },
        act === "multi" ? { multi: "tp", ...savedMulti() } : {},
      );
  });
  const onMapSurface = (t) =>
    !!t.closest?.("#map, .wm-native-map") &&
    !t.closest(
      ".leaflet-control, .mapboxgl-ctrl, .leaflet-marker-icon, .pt-pop",
    );
  // menu open: a click outside just closes it (it does not open another menu there); the click that has just
  // opened it does not close it. Touch: a tap on another point of the map moves the menu there (the tap goes on to the
  // map, which opens the menu on the new point)
  document.addEventListener(
    "click",
    (e) => {
      if (!menuLL || mapMenu.contains(e.target)) return;
      if (!hoverMq.matches && onMapSurface(e.target)) {
        closeMapMenu();
        return;
      }
      // on the place markers too: with the menu open no other popup
      if (
        e.target.closest?.("#map, .wm-native-map") &&
        !e.target.closest(".leaflet-control, .mapboxgl-ctrl")
      ) {
        e.stopPropagation();
        e.preventDefault();
      }
      if (Date.now() - menuOpenedAt > 600) closeMapMenu();
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menuLL) closeMapMenu();
  });
  // the map moves: the menu closes, but not when the page resize moves it. On iPhone
  // (Chrome) the name field opens the keyboard and changes the window height: closing there made the field disappear
  let resizedAt = 0;
  const markResize = () => (resizedAt = Date.now());
  window.addEventListener("resize", markResize, true); // in capture: before Leaflet and Mapbox
  window.visualViewport?.addEventListener("resize", markResize);
  function closeMapMenuOnMove() {
    cancelPendingClick(); // a click just before the gesture (double click to zoom) opens nothing
    if (Date.now() - resizedAt < 1000)
      placeMapMenu(true); // still if it stays visible
    else closeMapMenu();
  }
  map.on("movestart zoomstart", closeMapMenuOnMove); // with Mapbox also from connectMapbox, at the start of the gesture
  map.on("resize moveend", placeMapMenu);
  // no browser menu on the map (right click, long press on Android): ours opens with the right click or a tap
  document.addEventListener("contextmenu", (e) => {
    if (onMapSurface(e.target)) e.preventDefault();
  });

  // ---------- events
  function setStepKeepingInterval(step) {
    state.step = step;
    syncMode(); // with accumulations the range stays fixed, only the time shown changes
  }

  function goStep(delta) {
    const s = slideSteps();
    if (dualMode()) {
      // inside the range, like play: one step with Total, the chosen hours with the buttons
      const frames = rangeFrames();
      if (!frames.length) return;
      const k = frames.indexOf(state.step);
      const next =
        k < 0
          ? delta > 0
            ? 0
            : frames.length - 1
          : (k + delta + frames.length) % frames.length;
      setStepKeepingInterval(frames[next]);
      ui.step.value = s.indexOf(state.step);
      update();
      return;
    }
    let i = s.indexOf(state.step) + delta;
    if (i < 0) i = s.length - 1;
    if (i >= s.length) i = 0;
    setStepKeepingInterval(s[i]);
    ui.step.value = i;
    update();
  }

  // Lucide "play" and "pause" icons of the button in the mobile bar
  const M_PLAY = ui.mPlay.innerHTML;
  const M_PAUSE =
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" stroke="currentColor" stroke-width="2.25" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="14" y="4" width="4" height="16" rx="1"/>' +
    '<rect x="6" y="4" width="4" height="16" rx="1"/></svg>';
  // panel play / pause (smaller, white on the blue circle)
  const P_PLAY = ui.play.innerHTML;
  const P_PAUSE =
    '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">' +
    '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  function togglePlay(force) {
    const on = force ?? !playTimer;
    if (on && !playTimer) {
      stopProgressAnimation();
      // accumulations: inside the fixed range; with Total the accumulation grows, with the chosen hours one image every so many hours
      const rangeStart = state.rangeFrom ?? 0;
      const rangeEnd = state.rangeTo ?? state.step;
      const playbackRange = dualMode()
        ? rangeFrames(rangeStart, rangeEnd)
        : null;
      if (playbackRange && playbackRange.length < 2) return;
      if (playbackRange) {
        playbackSelection = {
          from: rangeStart,
          to: rangeEnd,
          step: playbackRange[0],
          progress: 0,
          model: state.model,
          variable: state.var,
          run: state.run,
        };
        state.step = playbackRange[0];
        syncMode();
        ui.step.value = steps().indexOf(state.step);
        update();
        for (const slider of intervalSliders) {
          if (!slider.element.clientWidth) continue;
          slider.progressAnimation = slider.progress.animate(
            slider.progressBounds.map((left) => ({ left })),
            {
              duration: (playbackRange.length - 1) * 650,
              easing: "linear",
              fill: "forwards",
            },
          );
        }
      }
      ui.play.innerHTML = P_PAUSE;
      ui.play.setAttribute("aria-label", "Ferma animazione");
      ui.mPlay.innerHTML = M_PAUSE;
      ui.mPlay.setAttribute("aria-label", "Ferma animazione");
      playTimer = setInterval(() => {
        const s = slideSteps(); // with fixed hours one jump every `hours` hours
        let i = s.indexOf(state.step);
        if (playbackRange) {
          const rangeIndex = playbackRange.indexOf(state.step);
          if (
            !playbackSelection ||
            rangeIndex < 0 ||
            rangeIndex === playbackRange.length - 1
          ) {
            togglePlay(false);
            return;
          }
          state.step = playbackRange[rangeIndex + 1];
          playbackSelection.step = state.step;
          playbackSelection.progress =
            (rangeIndex + 1) / (playbackRange.length - 1);
          syncMode();
          i = s.indexOf(state.step);
        } else {
          const avail = availableSteps();
          // skips unavailable steps, restarts from the first
          for (let k = 0; k < s.length; k++) {
            i = (i + 1) % s.length;
            if (avail.has(s[i])) break;
          }
          setStepKeepingInterval(s[i]);
        }
        ui.step.value = i;
        update();
        if (playbackRange && state.step === playbackRange.at(-1))
          togglePlay(false);
      }, 650);
    } else if (!on && playTimer) {
      clearInterval(playTimer);
      playTimer = null;
      stopProgressAnimation();
      ui.play.innerHTML = P_PLAY;
      ui.play.setAttribute("aria-label", "Avvia animazione");
      ui.mPlay.innerHTML = M_PLAY;
      ui.mPlay.setAttribute("aria-label", "Avvia animazione");
    }
  }

  ui.step.addEventListener("input", () => {
    state.step = slideSteps()[+ui.step.value];
    syncMode();
    update();
  });
  ui.prev?.addEventListener("click", () => goStep(-1));
  ui.next?.addEventListener("click", () => goStep(1));
  // arrows of the bottom box on mobile: like the panel's, but they stop play
  $("m-prev").addEventListener("click", () => {
    togglePlay(false);
    goStep(-1);
  });
  $("m-next").addEventListener("click", () => {
    togglePlay(false);
    goStep(1);
  });
  ui.mPlay.addEventListener("click", () => togglePlay());
  // slider of the bar on mobile: like the panel's, but it stops play
  $("m-step").addEventListener("input", (e) => {
    togglePlay(false);
    ui.step.value = e.target.value;
    state.step = slideSteps()[+e.target.value];
    syncMode();
    update();
  });
  // «: back to the first available step of the run
  $("m-first").addEventListener("click", () => {
    togglePlay(false);
    const s = slideSteps();
    if (dualMode()) {
      const frames = rangeFrames();
      if (frames.length) setStepKeepingInterval(frames[0]);
      ui.step.value = s.indexOf(state.step);
      update();
      return;
    }
    const avail = availableSteps();
    const i = Math.max(
      0,
      s.findIndex((x) => avail.has(x)),
    );
    setStepKeepingInterval(s[i]);
    ui.step.value = i;
    update();
  });
  ui.play.addEventListener("click", () => togglePlay());
  ui.opacity.addEventListener("input", () => {
    state.opacity = +ui.opacity.value;
    applyColorsOpacity();
    writeHash();
    saveSettings();
  });
  function applyColorsOpacity() {
    overlay?.setOpacity(colorsOpacity());
    if (glImgs.has("wm-model")) glPut("wm-model", { opacity: colorsOpacity() });
    hatchCanvas.style.opacity = Math.max(0.35, colorsOpacity());
  }
  // border opacity (Settings), separate from the colours': applies to the whole lines layer
  function applyBordersOpacity() {
    map.getPane("borders").style.opacity = bordersOpacity();
    map.getPane("synBorders").style.opacity = bordersOpacity();
    glBorders();
  }
  ui.bordersOpacity.addEventListener("input", () => {
    state.bordersOpacity = +ui.bordersOpacity.value;
    applyBordersOpacity();
    saveSettings();
  });
  ui.crisp.addEventListener("change", () => {
    state.crisp = ui.crisp.checked;
    if (current) draw(current);
    writeHash();
    saveSettings();
  });
  ui.snow.addEventListener("change", () => {
    state.snow = ui.snow.checked;
    const my = seq;
    // switched on: the snow of the time shown (already in memory if seen before), then the stripes
    snowFieldAt(state.step)
      .catch(() => null)
      .then((sn) => {
        if (my !== seq) return; // meanwhile another map: its load brings its own snow
        currentSnow = sn;
        drawHatch();
      });
    renderLegend();
    writeHash();
    saveSettings();
  });
  ui.ranking.addEventListener("change", () => {
    state.ranking = ui.ranking.checked;
    renderPoints();
    saveSettings();
  });
  ui.iso.addEventListener("change", () => {
    state.iso = ui.iso.checked;
    drawContours(variable().contour_field ? currentContour : current);
    renderLegend();
    writeHash();
    saveSettings();
  });
  ui.model.addEventListener("change", () => {
    togglePlay(false);
    if (state.extra !== "none") setExtra("none");
    state.model = ui.model.value;
    renderModelInfo();
    setupRuns();
    setupSteps();
    saveSettings();
    update();
  });
  // last local field shown: choosing an extra layer from the 500 hPa chart goes back to it
  let lastLocalVar = null;
  function leaveSynoptic() {
    const local = (id) => meta.variables.find((v) => v.id === id && !v.area);
    const v =
      local(lastLocalVar) || local("tp") || meta.variables.find((x) => !x.area);
    if (!v) return;
    ui.varSel.value = v.id;
    ui.varSel.dispatchEvent(new Event("change"));
  }
  ui.varSel.addEventListener("change", () => {
    const wasSynoptic = synoptic();
    if (!wasSynoptic) lastLocalVar = state.var;
    togglePlay(false);
    if (state.extra !== "none") setExtra("none");
    state.var = ui.varSel.value;
    applyArea();
    setupModels();
    setupModes();
    setupRuns();
    setupSteps();
    // from a 500 hPa chart (up to 384h) to any other field: the timeline restarts from the first step, like «.
    // The other way round the time shown is kept.
    if (wasSynoptic && !synoptic()) {
      const first = edgeStep(false);
      if (first != null) {
        setStepKeepingInterval(first);
        ui.step.value = slideSteps().indexOf(state.step);
      }
    }
    saveSettings();
    update();
  });
  // ---------- panel sections (places, settings, credits): one open at a time, opening and closing
  // animated. In JS and not with <details name>: that way the browser would close the other abruptly, without animation.
  const SECTIONS = [
    ...document.querySelectorAll(".panel-body > details.points-box"),
  ];
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const wantsOpen = (d) => d._want ?? d.open; // state it is heading to (during the closing animation it is still open)
  /** Opens/closes sections together: [[details, open], ...]. The final heights are measured with all of them
   *  already in their final state (on phones the open section gets the space the other one leaves), then the
   *  state goes back and the heights are animated: no jump when the animation ends. */
  function animateSections(changes) {
    const items = changes.map(([d, open]) => {
      d._want = open;
      d.classList.toggle("is-open", open); // the arrow rotates right away, even while the section closes
      d._anim?.cancel();
      d.style.overflow = "";
      return { d, open, was: d.open, from: d.getBoundingClientRect().height };
    });
    for (const it of items) it.d.open = it.open;
    for (const it of items) {
      it.to = it.d.getBoundingClientRect().height;
      // fade at the bottom already during the opening, if the section will have more below: it does not pop in at the end
      it.d._fadeBelow = it.open && it.d.scrollHeight - it.d.clientHeight > 2;
    }
    for (const it of items) it.d.open = it.open || it.was; // while closing it stays open until the end
    for (const { d, open, from, to } of items) {
      if (reduceMotion.matches || Math.abs(to - from) < 1) {
        if (!open) d.open = false;
        continue;
      }
      d.style.overflow = "hidden";
      const a = d.animate(
        { height: [`${from}px`, `${to}px`] },
        { duration: 260, easing: "cubic-bezier(0.25, 0.1, 0.25, 1)" }, // "ease": no long slow tail
      );
      d._anim = a;
      updateSectionFade(d);
      a.onfinish = () => {
        if (!open) d.open = false;
        d.style.overflow = "";
        d._anim = null;
        updateSectionFade(d);
      };
      a.oncancel = () => {
        d.style.overflow = "";
      };
    }
  }
  // on phones the open section scrolls: fade at the bottom if there is more below, shadow under the title if it has scrolled
  function updateSectionFade(d) {
    // during the open/close animation the section is cut on purpose: the fade is the one of the final state
    // (measured in animateSections), so it neither pops in nor vanishes when the animation ends
    if (d._anim) {
      d.classList.toggle("more-below", !!d._fadeBelow);
      d.classList.remove("more-above");
      return;
    }
    const below = d.open && d.scrollHeight - d.scrollTop - d.clientHeight > 2;
    const above = d.open && d.scrollTop > 2;
    // classes only when they change: each change restyles the section (shadow, fade)
    if (d.classList.contains("more-below") !== below)
      d.classList.toggle("more-below", below);
    if (d.classList.contains("more-above") !== above)
      d.classList.toggle("more-above", above);
  }
  const fadeRo = new ResizeObserver((entries) => {
    for (const e of entries) {
      const d = e.target.closest("details");
      if (d) updateSectionFade(d);
    }
  });
  for (const d of SECTIONS) {
    d.classList.toggle("is-open", d.open); // initial state (index.html)
    // at most once per frame: reading the sizes on every scroll event (several per frame on iOS) makes scrolling jerky
    let fadeFrame = 0;
    d.addEventListener(
      "scroll",
      () => {
        if (!fadeFrame)
          fadeFrame = requestAnimationFrame(() => {
            fadeFrame = 0;
            updateSectionFade(d);
          });
      },
      { passive: true },
    );
    d.addEventListener("toggle", () => updateSectionFade(d));
    fadeRo.observe(d);
    for (const child of d.children) fadeRo.observe(child); // growing content (new places) without changing the section
  }
  /** Opens a section (closing the open one), as a click on its title; nothing if it is already open. */
  function openSection(d) {
    if (wantsOpen(d)) return;
    animateSections([
      ...SECTIONS.filter((o) => o !== d && wantsOpen(o)).map((o) => [o, false]),
      [d, true],
    ]);
  }
  for (const d of SECTIONS) {
    d.querySelector("summary").addEventListener("click", (e) => {
      e.preventDefault();
      const open = !wantsOpen(d);
      const others = open
        ? SECTIONS.filter((o) => o !== d && wantsOpen(o))
        : [];
      animateSections([...others.map((o) => [o, false]), [d, open]]);
    });
  }

  /** The state the main panel is in, or heading to while it animates. */
  function panelCollapsed() {
    return ui.panel._want ?? ui.panel.classList.contains("collapsed");
  }
  /** Opens or closes the main panel; with `animate` its body grows or shrinks (height and opacity, as the sections),
   *  without it (start-up) it just changes. */
  function setPanelCollapsed(collapsed, animate = true) {
    const body = ui.panel.querySelector(".panel-body");
    const was = panelCollapsed();
    ui.panel._want = collapsed;
    const from = body._anim ? body.getBoundingClientRect().height : was ? 0 : null;
    body._anim?.cancel();
    ui.panel._anim?.cancel();
    ui.panel.classList.remove("collapsed"); // measured open; closed again at the end of the closing animation
    const open = body.getBoundingClientRect().height;
    ui.fab.setAttribute("aria-expanded", String(!collapsed));
    ui.collapse.classList.toggle("is-open", !collapsed); // its bars cross into an X right away (style.css)
    ui.fab.setAttribute("aria-label", collapsed ? "Apri il menu" : "Chiudi il menu");
    if (mobileMq.matches && animate && !reduceMotion.matches && collapsed !== was) {
      // phones: the menu grows out of the round button and goes back into it (transform-origin in style.css)
      const a = body.animate(
        {
          transform: collapsed ? ["scale(1)", "scale(0.15)"] : ["scale(0.15)", "scale(1)"],
          opacity: collapsed ? [1, 0] : [0, 1],
        },
        { duration: collapsed ? 200 : 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
      body._anim = a;
      a.onfinish = () => {
        body._anim = null;
        ui.panel._want = undefined;
        ui.panel.classList.toggle("collapsed", collapsed);
      };
    } else if (!mobileMq.matches && animate && !reduceMotion.matches && collapsed !== was) {
      // computers: the pill grows into the panel (and the panel shrinks back into the pill): its box changes size,
      // round corners and shadow included (a clip would cut the shadow off until the end); the menu / close button
      // stays where it is, under the pointer
      const P = ui.panel;
      P.classList.add("collapsed");
      const small = P.getBoundingClientRect();
      P.classList.remove("collapsed");
      const big = P.getBoundingClientRect();
      const box = (r) => ({ width: `${r.width}px`, height: `${r.height}px` });
      P.style.overflow = "hidden";
      const a = P.animate(collapsed ? [box(big), box(small)] : [box(small), box(big)], {
        duration: collapsed ? 220 : 320,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      });
      // the content appears once there is room for it, and goes first when closing
      body.animate(
        { opacity: collapsed ? [1, 0] : [0, 0, 1] },
        { duration: collapsed ? 120 : 320, easing: "ease-out" },
      );
      P._anim = a;
      a.onfinish = () => {
        P._anim = null;
        P._want = undefined;
        P.style.overflow = "";
        P.classList.toggle("collapsed", collapsed);
      };
      a.oncancel = () => {
        P.style.overflow = "";
      };
    } else if (!animate || reduceMotion.matches || collapsed === was) {
      ui.panel._want = undefined;
      ui.panel.classList.toggle("collapsed", collapsed);
    } else {
      const start = from ?? open;
      const k = start / (open || 1); // how open it is now (0-1): the reversed animation starts from there
      // the padding shrinks with the height, and the line under the head fades: nothing left to snap at the end
      const cs = getComputedStyle(body);
      const pad = (v) => `${parseFloat(v) * k}px`;
      const timing = { duration: 260, easing: "cubic-bezier(0.25, 0.1, 0.25, 1)" };
      body.style.overflow = "hidden";
      const a = body.animate(
        {
          height: [`${start}px`, `${collapsed ? 0 : open}px`],
          paddingTop: [pad(cs.paddingTop), collapsed ? "0px" : cs.paddingTop],
          paddingBottom: [
            pad(cs.paddingBottom),
            collapsed ? "0px" : cs.paddingBottom,
          ],
          opacity: [k, collapsed ? 0 : 1],
        },
        timing,
      );
      const head = ui.panel.querySelector(".panel-head");
      const line = getComputedStyle(head).borderBottomColor;
      head.animate(
        {
          borderBottomColor: collapsed
            ? [line, "transparent"]
            : ["transparent", line],
          marginBottom: collapsed ? ["0px", "-1px"] : ["-1px", "0px"],
        },
        timing,
      );
      body._anim = a;
      a.onfinish = () => {
        body._anim = null;
        ui.panel._want = undefined;
        body.style.overflow = "";
        ui.panel.classList.toggle("collapsed", collapsed);
      };
      a.oncancel = () => {
        body.style.overflow = "";
      };
    }
    ui.collapse.setAttribute(
      "aria-label",
      collapsed ? "Apri pannello" : "Riduci pannello",
    );
    ui.collapse.title = collapsed ? "Apri pannello" : "Riduci pannello";
    if (!collapsed) togglePlay(false); // reopening the menu stops the animation
  }
  ui.collapse.addEventListener("click", () =>
    setPanelCollapsed(!panelCollapsed()),
  );
  ui.fab.addEventListener("click", () => setPanelCollapsed(!panelCollapsed()));
  // Esc closes the panel, but one thing at a time: an open model / field menu, window, popup, search results or
  // map menu closes first (by its own handler) and the next Esc closes the panel. Capture phase: the state is read
  // before those handlers close what was open
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || panelCollapsed()) return;
      const busy =
        document.querySelector(
          ".mm-pop:not([hidden]), dialog[open], .pt-pop:not([hidden]), #model-info:not([hidden])",
        ) ||
        !ui.placeResults.hidden ||
        document.body.classList.contains("map-menu-open") ||
        document.body.classList.contains("share-live");
      if (busy) return;
      if (e.target.closest?.("input, textarea") && e.target.value) return; // the search field is cleared first
      setPanelCollapsed(true);
      (mobileMq.matches ? ui.fab : ui.collapse).focus({ preventScroll: true });
    },
    true,
  );
  // the share button leaves the bottom bar and goes into the vertical pill of map commands: above the menu button
  // on phones, under the zoom buttons on computers
  ui.fab.before($("share"));
  // zoom + / − of the pill (computers): the Mapbox map when it drives the view, otherwise the Leaflet one
  $("zoom-in").addEventListener("click", () => (glBase ? glBase.zoomIn() : map.zoomIn()));
  $("zoom-out").addEventListener("click", () => (glBase ? glBase.zoomOut() : map.zoomOut()));
  // the whole head (logo and name too) opens and closes the panel, like the − / + button; the other buttons
  // (reload) keep their own action
  ui.panel.querySelector(".panel-head").addEventListener("click", (e) => {
    if (!e.target.closest("button")) ui.collapse.click();
  });
  // on mobile, with the panel open, a tap on the map only closes the panel: no point value,
  // no place popup. In capture on the document, before the click reaches Leaflet (markers) or
  // the Mapbox map: with the vector basemap taps go to .wm-native-map, not to the Leaflet container
  document.addEventListener(
    "click",
    (e) => {
      if (!mobileMq.matches || panelCollapsed()) return;
      if (!e.target.closest("#map, .wm-native-map")) return;
      if (e.target.closest(".leaflet-control, .mapboxgl-ctrl")) return;
      e.stopPropagation();
      e.preventDefault();
      setPanelCollapsed(true);
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("button, select, input, textarea, [role=slider]"))
      return;
    // a window is open (chart, sharing, privacy, import): the keys are its own, not the map's behind it
    if (document.querySelector("dialog[open]")) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goStep(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      goStep(1);
    } else if (e.key === " ") {
      e.preventDefault();
      togglePlay();
    }
  });

  async function refreshRuns() {
    if (STATIC) {
      const data = await fetch(`data/runs.json?t=${Date.now()}`, {
        cache: "no-store",
      }).then((r) => r.json());
      publishedAt = data.generated_at;
      runs = data.models;
    } else {
      const r = await fetch("api/runs", { cache: "no-cache" });
      runs = await r.json();
      publishedAt = r.headers.get("X-Updated-At");
    }
    renderUpdated();
  }
  /** Last row of the panel: when the data were updated ("Aggiornamento 13/11 17:12"). */
  function renderUpdated() {
    const el = $("updated-at");
    const d = publishedAt ? new Date(publishedAt) : null;
    if (!d || Number.isNaN(d.getTime())) {
      $("updated-row").hidden = true;
      return;
    }
    // short format: "Aggiornamento 13/11 17:12"
    const when = d
      .toLocaleString("it-IT", {
        timeZone: "Europe/Rome",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      })
      .replace(",", "");
    // the model whose run got new data last (not the median, recomputed at every update)
    let last = null;
    for (const [id, items] of Object.entries(runs || {})) {
      if (id === "mean") continue;
      for (const it of items)
        if (!it.incoming && it.updated_at && (!last || it.updated_at > last.at))
          last = { id, run: it.run, at: it.updated_at };
    }
    const full = (x) =>
      x.toLocaleString("it-IT", {
        timeZone: "Europe/Rome",
        dateStyle: "full",
        timeStyle: "short",
      });
    if (last && meta) {
      const at = new Date(last.at);
      const time = at.toLocaleTimeString("it-IT", {
        timeZone: "Europe/Rome",
        hour: "2-digit",
        minute: "2-digit",
      });
      // "23/11 14:22 · AROME 09Z": the clock already says it is the update (the full text in the tooltip)
      el.textContent = `${when} · ${shortLabel(last.id)} ${cycle(last.run)}`;
      el.title = `Aggiornamento: ${full(d)}\nUltimo modello arrivato: ${meta.models.find((m) => m.id === last.id)?.label || last.id} corsa ${cycle(last.run)}, alle ${time}`;
    } else {
      el.textContent = `Aggiornamento ${when}`;
      el.title = full(d);
    }
    el.dateTime = publishedAt;
    $("updated-row").hidden = false;
  }

  // ---------- map area: the data's (BBOX) or the synoptic chart's, which changes with the field
  const toBounds = (b) =>
    L.latLngBounds([b.lat_min, b.lon_min], [b.lat_max, b.lon_max]);
  let areaBox = null, // area the map can move in right now
    areaKey = null,
    startView = null, // initial view (Lombardy)
    leftSynoptic = false; // set by applyArea: coming back from the 500 hPa chart
  // The minimum zoom is the one at which the view lies entirely inside the area covered by the data:
  // you can never see map without data. Recomputed if the window changes size.
  // While sharing the rule applies to the frame, not to the whole screen: the frame is smaller than the map, so it
  // can zoom out until the frame (not the screen) is filled by the area. Without this the 500 hPa chart, which opens
  // already at its minimum zoom, could not be zoomed out at all in the share dialog.
  function updateMinZoom() {
    map.setMinZoom(0);
    const z = map.getBoundsZoom(areaBox, true, frameMargins());
    // closer first and without animation: setMinZoom would zoom in animated, and a setView right after (back from
    // sharing) would be undone when the animation ends
    if (map.getZoom() < z) map.setZoom(z, { animate: false });
    map.setMinZoom(z);
  }
  /** Map space around the share frame (horizontal and vertical, px); none outside sharing. */
  function frameMargins() {
    if (!live.on || !live.w) return L.point(0, 0);
    const s = map.getSize();
    return L.point(Math.max(0, s.x - live.w), Math.max(0, s.y - live.h));
  }
  /** While sharing: the area widened, at the current zoom, by the map's margins around the frame, so that the map
   *  can move until the frame (not the screen) touches the edge of the data. Outside sharing: the area. */
  function frameBounds() {
    if (!live.on || !live.w) return areaBox;
    const mr = map.getContainer().getBoundingClientRect(),
      s = map.getSize(),
      z = map.getZoom();
    const left = live.x - mr.left,
      top = live.y - mr.top,
      right = s.x - left - live.w,
      bottom = s.y - top - live.h;
    const nw = map.project(areaBox.getNorthWest(), z),
      se = map.project(areaBox.getSouthEast(), z);
    return L.latLngBounds(
      map.unproject(L.point(nw.x - left, nw.y - top), z),
      map.unproject(L.point(se.x + right, se.y + bottom), z),
    );
  }
  /** Minimum zoom and bounds for the frame (sharing) or for the screen (back to the map). */
  function applyLimits() {
    // first remove the Mapbox bounds: they follow the screen and would hold Leaflet inside the area; while sharing
    // they stay off (Leaflet keeps the frame inside the area, Mapbox follows it)
    glBase?.setMaxBounds(null);
    map.setMaxBounds(null);
    updateMinZoom();
    map.setMaxBounds(frameBounds());
    if (!live.on) glBase?.setMaxBounds(glBounds(areaNow()));
  }
  // the frame's bounds depend on the zoom (fixed margins in pixels): recomputed at every zoom while sharing
  map.on("zoomend", () => {
    if (live.on && areaBox) map.setMaxBounds(frameBounds());
  });
  /** Synoptic chart: always at minimum zoom (the whole area that fits on screen), centred a bit south of Northern
   *  Italy; applies to the view, the phone in landscape and the shared image. */
  function synopticView() {
    // phone in portrait: at minimum zoom the screen holds the whole height of the area and Italy ended up low, near the
    // bottom bar; half a level closer, the view can go further south and Italy rises
    const phone = mobileMq.matches;
    const c = L.latLng(
      startView.getCenter().lat - (phone ? 7 : 3),
      startView.getCenter().lng,
    );
    map.setView(c, map.getMinZoom() + (phone ? 0.5 : 0), { animate: false });
    map.panInsideBounds(areaBox, { animate: false });
  }
  function applyArea() {
    const a = areaNow(),
      key = JSON.stringify(a);
    if (key === areaKey) return;
    leftSynoptic =
      !!areaKey && document.body.classList.contains("synoptic-mode");
    // area change (500 hPa chart and back): the other area's colours and lines go away right now, otherwise in the new
    // view they would appear for a moment before the right map (on first opening there is nothing yet)
    if (areaKey) clearOverlay();
    if (areaKey && typeof renderSoundings === "function")
      queueMicrotask(renderSoundings); // no stations at 500 hPa
    areaKey = key;
    const syn = synoptic();
    document.body.classList.toggle("synoptic-mode", syn);
    closeMapMenu(); // the menu entries change between the two areas
    closePlacePop(); // the area changes: the map moves and the popup would be left hanging in mid-air
    ui.probe.hidden = true;
    areaBox = toBounds(a);
    // first remove the Mapbox bounds: with the minimum zoom change it would bring Leaflet back to the old area
    glBase?.setMaxBounds(null);
    map.setMaxBounds(null);
    updateMinZoom();
    map.setMaxBounds(areaBox);
    if (syn) synopticView();
    // back from the 500 hPa chart: the whole map area (minimum zoom), not a zoom into the view left before;
    // first opening: the initial view (Lombardy)
    else if (leftSynoptic)
      map.setView(areaBox.getCenter(), map.getMinZoom(), { animate: false });
    else map.fitBounds(startView, { animate: false });
    glBase?.setMaxBounds(glBounds(a));
    glSynopticBase();
    styleBorders();
    // full colours and lines on the 500 hPa chart, the chosen opacities back on the other maps
    applyColorsOpacity();
    applyBordersOpacity();
  }

  // the page must not scroll (see html, body in style.css): if the browser moves it anyway (keyboard, map wider
  // during sharing), it is put back at the top
  // during sharing), it is put back at the top. Not while typing: iOS moves the page to show the
  // field above the keyboard
  window.addEventListener("scroll", () => {
    if (document.activeElement?.matches?.("input, textarea")) return;
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  });

  // ---------- phone in landscape: only the full-screen map (no places or taps) and at the bottom « ‹ on the
  // left, › » on the right and the date in the middle to move in time (like the arrows: one step, one interval with
  // 3/6/12/24h, one step in the period with Total).
  const landscapeMq = window.matchMedia(
    "(orientation: landscape) and (pointer: coarse) and (max-height: 520px)",
  );
  const lvNav = document.createElement("div");
  lvNav.className = "lv-nav";
  const icon = (paths) =>
    `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.25" ` +
    `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths.map((d) => `<path d="${d}"/>`).join("")}</svg>`;
  lvNav.innerHTML =
    `<div class="lv-side">` +
    `<button type="button" data-go="first" aria-label="All'inizio">${icon(["m11 17-5-5 5-5", "m18 17-5-5 5-5"])}</button>` +
    `<button type="button" data-go="-1" aria-label="Indietro">${icon(["m15 18-6-6 6-6"])}</button></div>` +
    `<span class="lv-time" aria-live="polite"></span>` +
    `<div class="lv-side">` +
    `<button type="button" data-go="1" aria-label="Avanti">${icon(["m9 18 6-6-6-6"])}</button>` +
    `<button type="button" data-go="last" aria-label="Alla fine">${icon(["m6 17 5-5-5-5", "m13 17 5-5-5-5"])}</button></div>`;
  document.body.append(lvNav);
  /** First or last stop (in the period with Total, over the run otherwise), like the arrows. */
  function edgeStep(last) {
    const avail = availableSteps();
    const frames = dualMode()
      ? rangeFrames()
      : slideSteps().filter((x) => avail.has(x));
    return last ? frames.at(-1) : frames[0];
  }
  function goEdge(last) {
    const target = edgeStep(last);
    if (target == null) return;
    setStepKeepingInterval(target);
    ui.step.value = slideSteps().indexOf(state.step);
    update();
  }
  // ‹ ›: the step moves as soon as the finger touches (quick taps are never lost waiting for the click), and
  // holding the button keeps going on its own, stopping at the first or last step instead of wrapping around
  const lvHold = { timer: null, pointer: null };
  function lvHoldStop() {
    clearTimeout(lvHold.timer);
    lvHold.timer = lvHold.pointer = null;
  }
  lvNav.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("button[data-go='1'], button[data-go='-1']");
    if (!b || !meta || e.button > 0) return;
    e.preventDefault(); // no text selection or callout on long press
    lvHoldStop();
    togglePlay(false);
    const delta = +b.dataset.go;
    lvHold.pointer = e.pointerId;
    goStep(delta);
    const repeat = (delay) => {
      lvHold.timer = setTimeout(() => {
        if (state.step === edgeStep(delta > 0)) return lvHoldStop();
        goStep(delta);
        repeat(220);
      }, delay);
    };
    repeat(450); // a tap is a single step; held longer, it starts running
  });
  for (const type of ["pointerup", "pointercancel"])
    window.addEventListener(type, (e) => {
      if (e.pointerId === lvHold.pointer) lvHoldStop();
    });
  lvNav.addEventListener("contextmenu", (e) => e.preventDefault());
  // on phones a finger held still moves a little: the browser took it as the start of a scroll and cancelled the
  // pointer (pointercancel), stopping the run at once. Taking the touch here (and touch-action: none in style.css)
  // leaves it to the button until the finger lifts
  lvNav.addEventListener(
    "touchstart",
    (e) => {
      if (e.target.closest("button[data-go='1'], button[data-go='-1']"))
        e.preventDefault();
    },
    { passive: false },
  );
  lvNav.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !meta) return;
    const go = b.dataset.go;
    // ‹ › already moved on pointerdown; a click without a pointer (keyboard) still moves one step
    if ((go === "1" || go === "-1") && e.detail !== 0) return;
    togglePlay(false);
    if (go === "first" || go === "last") goEdge(go === "last");
    else goStep(+go);
  });
  function renderLandscapeNav() {
    if (extraCfg()) {
      const frame = radarFrames[radarIdx];
      lvNav.querySelector(".lv-time").textContent = frame
        ? fmtLocal(new Date(frame.time))
        : "";
      return;
    }
    // the forecast hour too, as in the bar and the panel ("+51h"); with an interval the dates are enough
    const on = meta && state.run && variable();
    for (const button of lvNav.querySelectorAll("button"))
      button.hidden = !!on && slideSteps().length === 1;
    lvNav.querySelector(".lv-time").textContent = !on
      ? ""
      : intervalStartDate(state.step)
        ? fmtShown(state.step, { month: false })
        : `${fmtShown(state.step, { month: false })} · +${state.step}h`;
  }
  function applyLandscape() {
    const on = landscapeMq.matches;
    document.body.classList.toggle("landscape-view", on);
    // no double-tap zoom: tapping the buttons quickly zoomed the map and the area was lost. Touch devices never have
    // it (pinch to zoom): a tap opens the point menu right away, without waiting for a possible second tap
    const dbl = glBase ? glBase.doubleClickZoom : map.doubleClickZoom;
    if (dbl) on || !hoverMq.matches ? dbl.disable() : dbl.enable();
    if (on) {
      closeMapMenu();
      closePlacePop();
      if (extraCfg() && !radarPlay) {
        radarAutoplay = true;
        updateRadarLoading();
      }
      ui.probe.hidden = true;
      renderLandscapeNav();
      // always start from the whole view (minimum zoom), after the map has taken the new size
      setTimeout(() => {
        if (!landscapeMq.matches) return;
        map.invalidateSize({ pan: false });
        updateMinZoom();
        if (synoptic()) synopticView();
        else
          map.setView(areaBox.getCenter(), map.getMinZoom(), {
            animate: false,
          });
      }, 300);
    }
  }
  landscapeMq.addEventListener("change", applyLandscape);

  // ---------- Home Screen app: there is no browser bar, so no reload and no "pull down to refresh": new runs and
  // steps are loaded when the app comes back (below) and by the periodic check.
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    navigator.standalone === true;
  if (standalone) {
    // when reopening the app iOS shows the page kept in memory, with the runs of that time. Instead of reloading it
    // all (splash screen again), the map stays blurred under "Controllo gli aggiornamenti": new runs and steps are
    // loaded in place; only a new version of the app reloads the page. Not if a dialog is open (sharing, place
    // name...): coming back from the app the image was shared to, what you were doing would be lost. The chart is
    // the exception for the version only: it is in the address (place, model, run, time) and the reloaded page
    // opens it again as it was; its runs are not refreshed underneath.
    let hiddenAt = 0;
    let resuming = false;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      if (away <= 0) return;
      const open = [...document.querySelectorAll("dialog[open]")];
      if (!open.length) resumeApp(away);
      else if (open.length === 1 && open[0] === chartUi.dialog)
        resumeApp(away, true);
    });
    async function resumeApp(away, versionOnly = false) {
      if (resuming || !meta) return;
      resuming = true;
      const overlay = $("resume-overlay");
      // a few seconds away (a notification, the app switcher): silent check, no overlay. Otherwise the overlay only if
      // the check takes more than a moment: with a new version found right away you go straight to its screen
      let shownAt = 0;
      const timer =
        away > 15e3 && !versionOnly
          ? setTimeout(() => {
              overlay.hidden = false;
              shownAt = Date.now();
            }, 250)
          : null;
      try {
        const fresh = await fetch(STATIC ? "data/meta.json" : "api/meta", {
          cache: "no-store",
        }).then((r) => r.json());
        if (fresh.version && meta.version && fresh.version !== meta.version) {
          // new app: its code is needed (the address keeps the view). First the same start screen the reload
          // shows, so you go straight from the map to it, without the map showing up again in between
          clearTimeout(timer);
          document.body.insertAdjacentHTML("beforeend", STARTUP_HTML);
          document.querySelector(
            ".startup-loader .startup-payoff",
          ).textContent = "Aggiorno l'app";
          overlay.hidden = true;
          // the reloaded page says the same on its start screen (index.html): one screen across the reload
          try {
            sessionStorage.setItem("weathermaps.updating", "1");
          } catch {
            /* not available: the reloaded page says "Carico i modelli" */
          }
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
          location.reload();
          return;
        }
        if (!versionOnly) {
          await refreshRuns();
          const changed = setupRuns(); // switches by itself to the new run when it is complete
          if (changed) setupSteps();
          if (changed || !current) await update();
        }
      } catch {
        /* offline: the map stays as it was, the 2-minute check retries */
      }
      clearTimeout(timer);
      // at least a moment on screen, then it fades: no flash
      if (shownAt) {
        await new Promise((r) =>
          setTimeout(r, Math.max(0, 600 - (Date.now() - shownAt))),
        );
        overlay.classList.add("leaving");
        await new Promise((r) => setTimeout(r, 250));
        overlay.hidden = true;
        overlay.classList.remove("leaving");
      }
      resuming = false;
    }
  }

  // ---------- error reporting (Sentry): only if there is a DSN (meta.sentry_dsn, SENTRY_DSN variable). No
  // personal data: neither the IP address (sendDefaultPii: false) nor the part of the address after #, which contains
  // coordinates and place names; no performance tracing or session recording.
  const SENTRY_SRC = "https://browser.sentry-cdn.com/11.12.0/bundle.min.js"; // errors only (no tracing or replay)
  const SENTRY_SRI =
    "sha384-fpjRzLWxkdRneAxDGo5pt5gKsjCWYV5ksPD+S1lx80QHBhs6Oe58hf8sKUKubCES";
  function setupSentry(dsn) {
    if (!dsn) return;
    const noHash = (u) => (typeof u === "string" ? u.split("#")[0] : u);
    const el = document.createElement("script");
    el.src = SENTRY_SRC;
    el.integrity = SENTRY_SRI;
    el.crossOrigin = "anonymous";
    el.onload = () => {
      window.Sentry?.init({
        dsn,
        release: meta.version || undefined,
        environment: STATIC ? "production" : "local",
        sendDefaultPii: false,
        // no IP: Sentry does not derive it from the connection and so not the location either (country, city)
        initialScope: { user: { ip_address: null } },
        tracesSampleRate: 0,
        // browser noise, not app errors
        ignoreErrors: [
          "ResizeObserver loop",
          "AbortError",
          "The operation was aborted",
        ],
        beforeSend(event) {
          // Facebook and Instagram in-app browsers (iOS): their injected scripts and the stricter webview throw
          // a generic "Internal error" with no frames of ours; dropped only then, our own errors still arrive
          if (
            /FBAN|FBAV|Instagram/.test(navigator.userAgent) &&
            event.exception?.values?.some((x) =>
              /Internal error/.test(x.value || ""),
            ) &&
            !event.exception.values.some((x) =>
              x.stacktrace?.frames?.some((f) =>
                /\/(app|render|static_entry)\.js|mapbox-gl/.test(f.filename || ""),
              ),
            )
          )
            return null;
          if (event.request?.url) event.request.url = noHash(event.request.url);
          if (event.request?.headers?.Referer)
            delete event.request.headers.Referer;
          return event;
        },
        beforeBreadcrumb(b) {
          if (b.category === "navigation") {
            b.data = { from: noHash(b.data?.from), to: noHash(b.data?.to) };
          }
          if (b.data?.url) b.data.url = noHash(b.data.url);
          return b;
        },
      });
    };
    document.head.append(el);
  }

  // ---------- startup
  /** Mapbox GL: loaded without blocking page startup, while meta and runs
   *  are downloaded. If it does not arrive within 8 s the page starts with the fallback basemaps. */
  const loadScript = (src) =>
    new Promise((resolve) => {
      const el = document.createElement("script");
      el.src = src;
      el.onload = () => resolve(true);
      el.onerror = () => resolve(false);
      document.head.appendChild(el);
    });
  // Runs in Mapbox's worker, before its own code. On iOS the pixels of a relief tile sometimes reach the worker as
  // null (seen in Sentry; probably short of memory) and Mapbox throws "null is not an object (evaluating 'e.height')"
  // without answering: the tile stays "loading" for good, and so does the map (loaded() false, no "idle", which the
  // start screen and the shared image wait for). Here a missing tile becomes a flat one: no relief in that square.
  function demWorkerGuard() {
    const flat = (w, h) => new ImageData(w, h);
    self.addEventListener("message", ({ data }) => {
      if (data?.type === "loadDEMTile" && data.data && !data.data.rawImageData)
        data.data.rawImageData = flat(514, 514); // 512 px plus the 1 px border Mapbox expects
    });
    const ctx = self.OffscreenCanvasRenderingContext2D?.prototype;
    const read = ctx?.getImageData;
    if (read)
      ctx.getImageData = function (x, y, w, h, ...rest) {
        return read.call(this, x, y, w, h, ...rest) || flat(w, h);
      };
  }
  async function guardMapboxWorker() {
    try {
      const worker = await (await fetch(mapboxgl.workerUrl)).blob();
      mapboxgl.workerUrl = URL.createObjectURL(
        new Blob([`(${demWorkerGuard})();\n`, worker], {
          type: "text/javascript",
        }),
      );
    } catch {
      /* Mapbox's own worker stays in use */
    }
  }
  const mapboxLib = Promise.race([
    loadScript(
      "https://cdnjs.cloudflare.com/ajax/libs/mapbox-gl/3.9.4/mapbox-gl.js",
    ).then((ok) => ok && guardMapboxWorker()),
    new Promise((resolve) => setTimeout(resolve, 8000)),
  ]);

  async function init() {
    loadSettings();
    readHash();
    setPanelCollapsed(mobileMq.matches, false);
    try {
      const [m] = await Promise.all([
        fetch(STATIC ? "data/meta.json" : "api/meta").then((r) => r.json()),
        refreshRuns(),
      ]);
      meta = m;
      renderUpdated(); // with the model names now: the last model updated (runs arrived together with meta)
      // version from the git tags (empty if there are no tags)
      if (meta.version) {
        $("updated-version").textContent = meta.version; // at the end of the last row of the panel
      }
      bases.topo.options.apikey = meta.thunderforest_key || "";
      if (map.hasLayer(bases.topo)) bases.topo.redraw();
    } catch (e) {
      setStatus(`Impossibile contattare il server: ${e.message}`, true);
      return;
    }
    startView = toBounds(meta.initial_view || meta.bbox);
    applyArea(); // map area or, if the chosen field is the synoptic chart, its own
    await mapboxLib; // downloaded and executed while meta and runs were arriving
    setupSentry(meta.sentry_dsn);
    setupMapbox(meta.mapbox_token); // after the first view: Leaflet adds layers only once the map is positioned
    applyLandscape(); // phone already in landscape on opening
    renderSoundings(); // sounding stations, if on
    map.on("resize", () => {
      updateMinZoom();
      if (map.getZoom() < map.getMinZoom())
        map.setZoom(map.getMinZoom(), { animate: false });
      map.panInsideBounds(frameBounds(), { animate: false });
    });
    setBorders(state.borders, false);
    setExtra(state.extra, false);
    setBase(state.base, false); // the last one chosen in "Impostazioni" (saved in the browser), otherwise Rilievo

    ui.opacity.value = state.opacity;
    ui.bordersOpacity.value = state.bordersOpacity;
    applyBordersOpacity();
    ui.crisp.checked = state.crisp;
    ui.iso.checked = state.iso;
    ui.snow.checked = state.snow;
    ui.ranking.checked = state.ranking;
    setupVars();
    // initial state (index.html): "Modelli e parametri" open, the other sections closed, on every screen
    setupPoints();
    refreshExportLink();
    if (pendingImport) importPlaces(pendingImport); // link opened in the browser (the address loses it at the next write)
    // link pasted in the address bar with the app already open: only the part after "#" changes, the browser does not
    // reload; the import starts here and the address goes back to the map's
    window.addEventListener("hashchange", () => {
      const code = location.hash.match(IMPORT_RE)?.[1];
      if (!code) return;
      writeHashNow();
      importPlaces(code);
    });
    setupModels();
    setupModes();
    setupRuns();
    setupSteps();
    await update();

    // new runs/steps arrive while the page is open
    setInterval(async () => {
      try {
        await refreshRuns();
        const changed = setupRuns(); // switches by itself to the new run when it is complete
        if (changed) setupSteps();
        if (changed || !current) update();
      } catch {
        /* offline: retried at the next round */
      }
    }, 2 * 60e3);
  }

  async function start() {
    try {
      await init();
      if (glBase && !glBase.loaded()) {
        await new Promise((resolve) => {
          const ready = () => {
            clearTimeout(timer);
            glBase.off("idle", ready);
            glBase.off("error", ready);
            resolve();
          };
          const timer = setTimeout(ready, 12000);
          glBase.on("idle", ready);
          glBase.on("error", ready);
        });
      }
      await new Promise(requestAnimationFrame);
    } catch (e) {
      setStatus(`Errore di avvio: ${e.message}`, true);
    } finally {
      document.body.classList.remove("is-starting");
      document.body.removeAttribute("aria-busy");
      const loader = $("startup-loader");
      if (loader && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        loader
          .animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 350,
            easing: "ease-out",
          })
          .finished.then(
            () => loader.remove(),
            () => loader.remove(),
          );
      } else loader?.remove();
    }
    restoreChartFromHash();
  }

  start();
})();
