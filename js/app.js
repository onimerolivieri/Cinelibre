(function(){
  "use strict";
  const META   = "https://v3-cinemeta.strem.io";
  const ANILIST= "https://graphql.anilist.co";
  const TMDB   = "https://api.themoviedb.org/3";

  const SERVERS = [
    { id:"ulp",  name:"Servidor 1 · UnLimPlay", movie:id=>`https://unlimplay.com/f/embed/movie/${id}`,
      tv:(id,s,e)=>`https://unlimplay.com/f/embed/tv/${id}/${s}/${e}`, param:"ulp_t" },
    { id:"pls",  name:"Servidor 2 · PlayLatinSRC", movie:id=>`https://playlatinsrc.co/movie/${id}`,
      tv:(id,s,e)=>`https://playlatinsrc.co/custom/serial/${id}/${s}/${e}`, param:null },
    { id:"vapi", name:"Servidor 3 · VidAPI", movie:id=>`https://vaplayer.ru/embed/movie/${id}`,
      tv:(id,s,e)=>`https://vaplayer.ru/embed/tv/${id}/${s}/${e}`, param:"resumeAt" },
    { id:"vlink", name:"Servidor 4 · VidLink", movie:id=>`https://vidlink.pro/movie/${id}`,
      tv:(id,s,e)=>`https://vidlink.pro/tv/${id}/${s}/${e}`, param:null }
  ];

  const GENRES = {
    movie: ["Acción","Aventura","Animación","Biografía","Comedia","Crimen","Documental","Drama",
            "Familia","Fantasía","Historia","Terror","Música","Misterio","Romance","Ciencia ficción",
            "Deporte","Suspense","Guerra","Western"],
    series:["Acción","Aventura","Animación","Biografía","Comedia","Crimen","Documental","Drama",
            "Familia","Fantasía","Historia","Terror","Música","Misterio","Romance","Ciencia ficción",
            "Deporte","Suspense","Guerra","Western"],
    anime: ["Acción","Aventura","Comedia","Drama","Ecchi","Fantasía","Terror","Mahou Shoujo","Mecha",
            "Música","Misterio","Psicológico","Romance","Ciencia ficción","Recuentos de la vida",
            "Deportes","Sobrenatural","Suspense"]
  };
  const ANILIST_GENRE = {
    "Acción":"Action","Aventura":"Adventure","Comedia":"Comedy","Drama":"Drama","Ecchi":"Ecchi",
    "Fantasía":"Fantasy","Terror":"Horror","Mahou Shoujo":"Mahou Shoujo","Mecha":"Mecha","Música":"Music",
    "Misterio":"Mystery","Psicológico":"Psychological","Romance":"Romance","Ciencia ficción":"Sci-Fi",
    "Recuentos de la vida":"Slice of Life","Deportes":"Sports","Sobrenatural":"Supernatural","Suspense":"Thriller"
  };
  const CINEMETA_GENRE = {
    "Acción":"Action","Aventura":"Adventure","Animación":"Animation","Biografía":"Biography",
    "Comedia":"Comedy","Crimen":"Crime","Documental":"Documentary","Drama":"Drama",
    "Familia":"Family","Fantasía":"Fantasy","Historia":"History","Terror":"Horror",
    "Música":"Music","Misterio":"Mystery","Romance":"Romance","Ciencia ficción":"Sci-Fi",
    "Deporte":"Sport","Suspense":"Thriller","Guerra":"War","Western":"Western"
  };

  const grid = document.getElementById("grid");
  const msg  = document.getElementById("msg");
  const pagination = document.getElementById("pagination");
  const q    = document.getElementById("q");
  const wrap = document.getElementById("searchWrap");
  const modal= document.getElementById("modal");
  const sheet= document.getElementById("sheet");
  const gbox = document.getElementById("genres");
  const toastEl = document.getElementById("toast");
  const tmdbKeyInput = document.getElementById("tmdbApiKey");

  const S = { type:"movie", view:"catalog", genre:"", skip:0, page:1, currentPage:1, pageSize:0,
              q:"", busy:false, end:false,
              items:[], cur:null, curType:"movie", srv:getStorage("srv","ulp"), s:1, e:1, abort:null };
  const cardItems = new WeakMap();
  const translatingCards = new WeakSet();
  let translationWarningShown = false;

  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const seenKey = id => "seen_" + id;
  const progKey = (id,s,e) => "prog_" + id + (s ? `_${s}_${e}` : "");
  function getStorage(key, fallback){
    try{ return localStorage.getItem(key) || fallback; }catch(_){ return fallback; }
  }
  function setStorage(key, value){
    try{ localStorage.setItem(key, value); return true; }
    catch(err){
      console.error("No se pudieron guardar los datos en este navegador.", err);
      if (!storageWarned){
        storageWarned = true;
        toast("No se pudieron guardar los cambios en este navegador.");
      }
      return false;
    }
  }
  function getJson(key, fallback){
    try{ return JSON.parse(localStorage.getItem(key)) ?? fallback; }catch(_){ return fallback; }
  }
  const detailType = type => type === "movie" ? "movie" : "series";

  function readLibrary(){
    const data = getJson("cinelibre_library_v1", {});
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  }
  function saveLibraryItem(item, type, changes){
    const id = String(item.imdb_id || item.anilistId || item.id || "");
    if (!id) return null;
    const library = readLibrary();
    const key = `id:${id}`;
    const previous = library[key] || {};
    const record = {
      id,
      imdb_id: item.imdb_id || (/^tt\d+$/.test(id) ? id : previous.imdb_id || ""),
      name: item.name || previous.name || "Sin título",
      poster: item.poster || previous.poster || "",
      rating: item.imdbRating || item.rating || previous.rating || "",
      year: item.releaseInfo || item.year || previous.year || "",
      moviedb_id: item.moviedb_id || previous.moviedb_id || "",
      type: type || item.type || previous.type || S.type,
      anime: (type || item.type) === "anime" || !!item.anime || !!previous.anime,
      favorite: !!previous.favorite,
      watching: !!previous.watching,
      completed: !!previous.completed,
      updatedAt: Date.now(),
      ...changes
    };
    library[key] = record;
    setStorage("cinelibre_library_v1", JSON.stringify(library));
    updateLibraryCounts();
    return record;
  }
  function tmdbType(type){
    return type === "movie" ? "movie" : "tv";
  }
  function translationCacheKey(type, id){
    return `tmdb_es_${tmdbType(type)}_${id}`;
  }
  function cachedTranslation(type, id){
    return id ? getJson(translationCacheKey(type, id), null) : null;
  }
  function applyCardTranslation(item, element, translation){
    const title = translation.title || item.name;
    const original = translation.originalTitle || item.name;
    element.querySelector("[data-card-title]").textContent = title;
    const originalEl = element.querySelector("[data-card-original]");
    if (original && title.toLocaleLowerCase() !== original.toLocaleLowerCase()){
      originalEl.textContent = `Original: ${original}`;
      originalEl.hidden = false;
    }else{
      originalEl.textContent = "";
      originalEl.hidden = true;
    }
  }
  async function fetchTranslation(type, id){
    const apiKey = getStorage("tmdb_api_key", "").trim();
    if (!apiKey || !id) return null;
    const cached = cachedTranslation(type, id);
    if (cached) return cached;
    const url = new URL(`${TMDB}/${tmdbType(type)}/${encodeURIComponent(id)}`);
    url.searchParams.set("api_key", apiKey);
    url.searchParams.set("language", "es-ES");
    const response = await fetch(url);
    if (!response.ok) throw new Error(`TMDb respondió ${response.status}`);
    const data = await response.json();
    const translation = {
      title: data.title || data.name || "",
      originalTitle: data.original_title || data.original_name || "",
      overview: data.overview || ""
    };
    if (translation.title || translation.overview)
      setStorage(translationCacheKey(type, id), JSON.stringify(translation));
    return translation;
  }
  function reportTranslationError(error){
    console.warn("No se pudo obtener la localización de TMDb.", error);
    if (!translationWarningShown){
      translationWarningShown = true;
      toast("No se pudo cargar la traducción de TMDb; se muestra el original.");
    }
  }
  function translateCard(item, element){
    if (translatingCards.has(element)) return;
    translatingCards.add(element);
    fetchTranslation(item.type || S.type, item.moviedb_id)
      .then(translation=>{
        if (translation && element.isConnected) applyCardTranslation(item, element, translation);
      })
      .catch(error=>{
        translatingCards.delete(element);
        reportTranslationError(error);
      });
  }
  function scheduleCardTranslation(item, element){
    cardItems.set(element, item);
    const cached = cachedTranslation(item.type || S.type, item.moviedb_id);
    if (cached){
      applyCardTranslation(item, element, cached);
      return;
    }
    if (!item.moviedb_id || !getStorage("tmdb_api_key", "")) return;
    if (translationObserver) translationObserver.observe(element);
    else translateCard(item, element);
  }
  function refreshCardTranslations(){
    grid.querySelectorAll(".card").forEach(element=>{
      const item = cardItems.get(element);
      if (item) scheduleCardTranslation(item, element);
    });
  }
  function applyDetailTranslation(item, translation){
    if (S.cur !== item) return;
    const titleEl = document.getElementById("detailTitle");
    const originalEl = document.getElementById("originalTitle");
    const overviewEl = document.getElementById("overview");
    const originalOverview = document.getElementById("originalOverview");
    const originalOverviewText = document.getElementById("originalOverviewText");
    if (!titleEl || !overviewEl || !originalEl) return;

    const title = translation.title || item.name;
    const original = translation.originalTitle || item.name;
    titleEl.textContent = title;
    originalEl.textContent = title.toLocaleLowerCase() === original.toLocaleLowerCase()
      ? "" : `Título original: ${original}`;
    originalEl.hidden = !originalEl.textContent;

    if (translation.overview && translation.overview !== item.description &&
        originalOverview && originalOverviewText){
      overviewEl.textContent = translation.overview;
      originalOverviewText.textContent = item.description || "";
      originalOverview.hidden = !item.description;
    }
  }
  function localizeDetail(item, type){
    const cached = cachedTranslation(type, item.moviedb_id);
    if (cached){
      applyDetailTranslation(item, cached);
      return;
    }
    if (!item.moviedb_id || !getStorage("tmdb_api_key", "")) return;
    fetchTranslation(type, item.moviedb_id)
      .then(translation=>{
        if (translation) applyDetailTranslation(item, translation);
      })
      .catch(reportTranslationError);
  }
  const translationObserver = typeof IntersectionObserver === "undefined" ? null :
    new IntersectionObserver(entries=>{
      entries.forEach(entry=>{
        if (!entry.isIntersecting) return;
        translationObserver.unobserve(entry.target);
        const item = cardItems.get(entry.target);
        if (item) translateCard(item, entry.target);
      });
    }, { rootMargin:"100px" });
  function renderLibraryActions(item){
    const record = readLibrary()[`id:${item.imdb_id || item.id}`] || {};
    return `
      <button class="ghost library-action ${record.watching?"active":""}" data-library="watching">
        ${record.watching ? "Quitar de Mi lista" : "Añadir a Mi lista"}
      </button>
      <button class="ghost library-action ${record.favorite?"active":""}" data-library="favorite">
        ${record.favorite ? "★ En favoritos" : "☆ Añadir a favoritos"}
      </button>
      <button class="ghost library-action ${record.completed?"active":""}" data-library="completed">
        ${record.completed ? "Quitar de Terminadas" : "Marcar como terminada"}
      </button>`;
  }
  function renderLibrary(){
    grid.innerHTML = "";
    pagination.hidden = true;
    msg.textContent = "";
    const query = S.q.trim().toLocaleLowerCase();
    const field = S.view === "favorites" ? "favorite" : S.view;
    const items = Object.values(readLibrary())
      .filter(item => item && item[field])
      .filter(item => !query || (item.name || "").toLocaleLowerCase().includes(query))
      .sort((a,b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    items.forEach(item=>{
      const element = card(item);
      grid.appendChild(element);
      scheduleCardTranslation(item, element);
    });
    if (!items.length){
      msg.textContent = query ? "No hay resultados en esta sección." :
        S.view === "watching" ? "Tu lista está vacía. Reproduce algo o añádelo desde su ficha." :
        S.view === "favorites" ? "Aún no tienes favoritos. Puedes marcarlos desde la ficha." :
        "Aún no has marcado contenido como terminado.";
    }
  }
  function updateViewControls(){
    const catalog = S.view === "catalog";
    document.querySelector(".type-panel").hidden = !catalog;
    document.querySelector(".browse-controls").classList.toggle("library-only", !catalog);
    document.querySelector(".genre-panel").hidden = !catalog;
    document.querySelectorAll(".view-tab").forEach(button=>{
      const active = button.dataset.view === S.view;
      button.classList.toggle("on", active);
      button.setAttribute("aria-pressed", String(active));
    });
    updateLibraryCounts();
  }
  function updateTypeControls(){
    document.querySelectorAll(".type-tab").forEach(button=>{
      const active = button.dataset.type === S.type;
      button.classList.toggle("on", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }
  function updateLibraryCounts(){
    const records = Object.values(readLibrary());
    document.querySelectorAll("[data-count]").forEach(counter=>{
      const count = records.filter(record=>record && record[counter.dataset.count]).length;
      counter.textContent = String(count);
    });
  }

  let tT, playerTimer, storageWarned = false;
  function toast(t){ toastEl.textContent = t; toastEl.classList.add("show");
    clearTimeout(tT); tT = setTimeout(()=>toastEl.classList.remove("show"), 3200); }

  function warmServer(serverId){
    const server = SERVERS.find(s=>s.id===serverId);
    if (!server) return;
    const origin = new URL(server.movie("")).origin;
    const exists = Array.from(document.head.querySelectorAll('link[rel="preconnect"]'))
      .some(link=>link.href===origin);
    if (exists) return;
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = origin;
    document.head.appendChild(link);
  }

  /* ---------- chips de género ---------- */
  function drawGenres(){
    gbox.innerHTML = `<button class="gn ${S.genre?"":"on"}" data-g="">Todos</button>` +
      GENRES[S.type].map(g=>`<button class="gn ${S.genre===g?"on":""}" data-g="${esc(g)}">${esc(g)}</button>`).join("");
  }
  gbox.addEventListener("click", e => {
    const b = e.target.closest("[data-g]");
    if (!b) return;
    if (S.abort){ S.abort.abort(); S.abort = null; }
    S.busy = false;
    S.genre = b.dataset.g;
    drawGenres();
    S.skip = 0; S.page = 1; S.end = false; S.items = []; grid.innerHTML = "";
    load();
  });

  /* ---------- tarjetas ---------- */
  function skel(n){ for(let i=0;i<n;i++){ const d=document.createElement("div"); d.className="skel"; grid.appendChild(d); } }
  const dropSkel = () => grid.querySelectorAll(".skel").forEach(e=>e.remove());

  function card(it){
    const el = document.createElement("article");
    const translation = cachedTranslation(it.type || S.type, it.moviedb_id);
    const title = translation?.title || it.name;
    const original = translation?.originalTitle || it.name;
    const showOriginal = !!translation && title.toLocaleLowerCase() !== original.toLocaleLowerCase();
    el.className = "card";
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.innerHTML = `
      <img loading="lazy" src="${esc(it.poster)}" alt="${esc(title)}" onerror="this.style.opacity=.12">
      <div class="shade"></div><div class="pl"><i>▶</i></div>
      <div class="meta">
        <div class="t" data-card-title>${esc(title)}</div>
        <div class="t-original" data-card-original ${showOriginal?"":"hidden"}>${showOriginal?`Original: ${esc(original)}`:""}</div>
        <div class="s">
          ${it.rating ? `<span class="pill r">★ ${esc(it.rating)}</span>` : ""}
          <span>${esc(it.year || "—")}</span>
          ${S.view !== "catalog"
            ? `<span class="pill">${it.type==="movie"?"PELÍCULA":it.type==="anime"?"ANIME":"SERIE"}</span>`
            : it.anime ? '<span class="pill a">ANIME</span>' : ""}
        </div>
      </div>`;
    cardItems.set(el, it);
    el.addEventListener("click", () => openItem(it));
    el.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " "){ e.preventDefault(); openItem(it); }
    });
    return el;
  }

  /* ---------- AniList ---------- */
  const anilistCache = new Map();

  async function anilist(page, signal){
    const vars = { page, perPage: 30, genre: S.genre ? ANILIST_GENRE[S.genre] : null, search: S.q || null };
    const query = `query($page:Int,$perPage:Int,$genre:String,$search:String){
      Page(page:$page, perPage:$perPage){
        media(type:ANIME, sort:[TRENDING_DESC], genre:$genre, search:$search, isAdult:false){
          id title{romaji english} coverImage{extraLarge large} averageScore seasonYear
          externalLinks{site url}
        }
      }
    }`;
    const r = await fetch(ANILIST, {
      method:"POST",
      headers:{ "Content-Type":"application/json", "Accept":"application/json" },
      body: JSON.stringify({ query, variables: vars }),
      signal
    });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    return (d.data?.Page?.media || []).map(m => {
      const imdbLink = (m.externalLinks||[]).find(l => l.site === "IMDB" || /imdb\.com/i.test(l.url||""));
      const imdb = imdbLink ? (imdbLink.url.match(/tt\d+/) || [])[0] : null;
      if (imdb) anilistCache.set(m.id, imdb);
      return {
        name: m.title.english || m.title.romaji,
        poster: m.coverImage?.extraLarge || m.coverImage?.large || "",
        rating: m.averageScore ? (m.averageScore/10).toFixed(1) : null,
        year: m.seasonYear || "",
        anime: true,
        type: "anime",
        anilistId: m.id,
        imdb_id: imdb
      };
    });
  }

  /* ---------- carga ---------- */
  function renderPagination(){
    pagination.innerHTML = "";
    if (S.view !== "catalog" || S.q || !S.items.length){
      pagination.hidden = true;
      return;
    }

    const current = S.currentPage;
    let first = Math.max(1, current - 2);
    let last = S.end ? current : first + 4;

    if (S.end && current === 1){
      pagination.hidden = true;
      return;
    }
    if (S.end) last = current;

    for (let page = first; page <= last; page++){
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = String(page);
      button.dataset.page = String(page);
      button.className = "page-button";
      button.setAttribute("aria-label", `Ir a la página ${page}`);
      if (page === current){
        button.className += " active";
        button.setAttribute("aria-current", "page");
      }
      pagination.appendChild(button);
    }
    pagination.hidden = false;
  }

  async function load(){
    if (S.busy || S.end) return;
    S.busy = true; pagination.hidden = true;
    if (!S.items.length) msg.textContent = "";
    skel(12);
    const controller = new AbortController();
    S.abort = controller;
    try{
      let items = [], hasMore = false;

      if (S.type === "anime"){
        items = await anilist(S.page, controller.signal);
        hasMore = items.length >= 30;
        S.page++;
      } else {
        const cat = S.q || S.genre ? "top" : "year";
        let url = `${META}/catalog/${S.type}/${cat}`;
        if (S.q){
          url += `/search=${encodeURIComponent(S.q)}.json`;
        }else if (S.genre){
          const genre = CINEMETA_GENRE[S.genre] || S.genre;
          url += `/genre=${encodeURIComponent(genre)}&skip=${S.skip}.json`;
        }else{
          url += `/skip=${S.skip}.json`;
        }

        const r = await fetch(url, { signal: controller.signal });
        if (!r.ok) throw new Error(r.status);
        const d = await r.json();
        items = (d.metas || []).map(m => ({
          name: m.name, poster: m.poster, rating: m.imdbRating, year: m.releaseInfo || m.year,
          imdb_id: m.imdb_id || m.id, moviedb_id: m.moviedb_id, anime: false, type: S.type
        }));
        hasMore = !!d.hasMore;
        if (!S.pageSize && items.length) S.pageSize = items.length;
        S.skip += items.length;
      }

      dropSkel();
      const usable = items.filter(i => i.imdb_id || i.anilistId);
      usable.forEach(i=>{
        const element = card(i);
        grid.appendChild(element);
        scheduleCardTranslation(i, element);
      });
      S.items.push(...usable);
      if (!hasMore || !items.length) S.end = true;
      if (!S.items.length) msg.textContent = "Sin resultados con ese filtro.";
      renderPagination();
    }catch(err){
      if (err.name === "AbortError") return;
      dropSkel();
      msg.textContent = "No se pudo cargar el catálogo. Revisa tu conexión.";
      pagination.hidden = true;
    }finally{
      if (S.abort === controller){
        S.abort = null;
        S.busy = false;
      }
    }
  }

  function reset(type){
    if (S.abort){ S.abort.abort(); S.abort = null; }
    S.busy = false;
    S.type = type; S.view = "catalog"; S.genre = ""; S.skip = 0; S.page = 1; S.currentPage = 1;
    S.pageSize = 0; S.end = false; S.busy = false; S.items = [];
    grid.innerHTML = ""; msg.textContent = ""; q.value = ""; wrap.classList.remove("fill");
    S.q = "";
    updateViewControls();
    updateTypeControls();
    drawGenres();
    load();
  }

  document.querySelectorAll(".type-tab").forEach(t => t.addEventListener("click", () => {
    reset(t.dataset.type);
  }));
  document.querySelectorAll(".view-tab").forEach(t=>t.addEventListener("click", ()=>{
    if (t.dataset.view === "catalog"){
      reset(S.type);
      return;
    }
    if (S.abort){ S.abort.abort(); S.abort = null; }
    S.busy = false;
    S.view = t.dataset.view;
    S.items = [];
    updateViewControls();
    renderLibrary();
  }));

  pagination.addEventListener("click", event => {
    const button = event.target.closest("[data-page]");
    if (!button || S.busy) return;
    const page = Number(button.dataset.page);
    if (!Number.isInteger(page) || page < 1 || page === S.currentPage) return;

    if (S.abort){ S.abort.abort(); S.abort = null; }
    S.busy = false;
    S.end = false;
    S.items = [];
    S.currentPage = page;
    grid.innerHTML = "";
    msg.textContent = "";
    pagination.hidden = true;

    if (S.type === "anime"){
      S.page = page;
    }else{
      S.skip = (page - 1) * S.pageSize;
    }
    load();
    grid.scrollIntoView({ behavior:"smooth", block:"start" });
  });

  let deb;
  function restartSearch(){
    S.q = q.value.trim(); S.skip = 0; S.page = 1; S.currentPage = 1; S.pageSize = 0;
    S.end = false; S.items = []; grid.innerHTML = "";
    if (S.view === "catalog"){
      if (S.abort){ S.abort.abort(); S.abort = null; }
      S.busy = false;
      load();
    }else{
      renderLibrary();
    }
  }
  q.addEventListener("input", () => {
    wrap.classList.toggle("fill", !!q.value);
    clearTimeout(deb);
    deb = setTimeout(restartSearch, 400);
  });
  document.getElementById("clear").addEventListener("click", () => {
    q.value = ""; wrap.classList.remove("fill"); restartSearch(); q.focus();
  });
  tmdbKeyInput.value = getStorage("tmdb_api_key", "");
  document.getElementById("tmdbSettings").addEventListener("submit", e=>{
    e.preventDefault();
    const apiKey = tmdbKeyInput.value.trim();
    if (!setStorage("tmdb_api_key", apiKey)) return;
    translationWarningShown = false;
    refreshCardTranslations();
    toast(apiKey ? "Clave guardada. Cargando traducciones disponibles…" : "Traducciones de TMDb desactivadas.");
  });

  /* ---------- abrir ficha (resuelve anime → IMDb) ---------- */
  async function openItem(it){
    const type = it.type || S.type;
    let id = it.imdb_id;
    if (!id && it.anilistId){
      id = anilistCache.get(it.anilistId);
      if (!id){
        toast("Buscando equivalente en IMDb…");
        try{
          const r = await fetch(`${META}/catalog/series/top/search=${encodeURIComponent(it.name)}.json`);
          const d = await r.json();
          const hit = (d.metas||[]).find(m => m.imdb_id || m.id);
          id = hit ? (hit.imdb_id || hit.id) : null;
          if (id) anilistCache.set(it.anilistId, id);
        }catch(_){}
      }
    }
    if (!id){ toast("Este anime no tiene equivalente en IMDb. Prueba otro servidor o título."); return; }
    if (it.anilistId) it.imdb_id = id;
    detail(id, type);
  }

  /* ---------- detalle ---------- */
  async function detail(id, type){
    warmServer(S.srv);
    sheet.innerHTML = `<div class="closebar"><button class="xbig" data-close>✕</button></div>
      <div class="detail"><p class="msg">Cargando ficha…</p></div>`;
    modal.classList.add("open"); document.body.style.overflow = "hidden";
    sheet.focus();

    let m;
    try{
      const r = await fetch(`${META}/meta/${detailType(type)}/${id}.json`);
      if (!r.ok) throw new Error(r.status);
      m = (await r.json()).meta;
      if (!m) throw new Error("Ficha no disponible");
    }catch(_){
      sheet.querySelector(".detail").innerHTML = `<p class="msg">No se pudo cargar la ficha.</p>`;
      return;
    }

    S.cur = m; S.curType = type; S.s = 1; S.e = 1;
    const seasons = [...new Set((m.videos||[]).map(v=>v.season).filter(s=>s>0))].sort((a,b)=>a-b);

    sheet.innerHTML = `
      <div class="closebar"><button class="xbig" data-close>✕</button></div>
      <div class="detail">
        <div class="dhead">
          <img class="dposter" src="${esc(m.poster)}" alt="${esc(m.name)}">
          <div class="dinfo">
            <h2 id="detailTitle">${esc(m.name)}</h2>
            <p class="original-title" id="originalTitle" hidden></p>
            <div class="dsub">
              ${m.imdbRating && Number(m.imdbRating)>0 ? `<span class="pill r">★ ${esc(m.imdbRating)}</span>`:""}
              <span>${esc(m.releaseInfo || "")}</span>
              ${m.runtime ? `<span>${esc(m.runtime)}</span>` : ""}
              <span>${esc((m.genres||[]).join(" · "))}</span>
            </div>
            <p class="overview" id="overview">${esc(m.description || "Sin sinopsis disponible.")}</p>
            <details class="original-overview" id="originalOverview" hidden>
              <summary>Ver sinopsis original</summary>
              <p id="originalOverviewText"></p>
            </details>
            ${m.cast ? `<p class="cast">Reparto: ${esc(m.cast.join(", "))}</p>` : ""}
            <div class="library-actions" id="libraryActions">${renderLibraryActions(m)}</div>
            <div class="servers">
              ${SERVERS.map(s=>`<button class="srv ${s.id===S.srv?"on":""}" data-srv="${s.id}">${s.name}</button>`).join("")}
            </div>
            <button class="playbtn" id="go">▶ ${seasons.length ? "Ver T1 E1" : "Reproducir"}</button>
          </div>
        </div>
        ${seasons.length ? `
        <div class="epbox">
          <div class="ephead">
            <label for="selS">Temporada</label>
            <select id="selS">${seasons.map(s=>`<option value="${s}">Temporada ${s}</option>`).join("")}</select>
          </div>
          <div class="eps" id="eps"></div>
        </div>` : ""}
      </div>`;

    localizeDetail(m, type);
    if (seasons.length) drawEpisodes(seasons[0]);
  }

  function drawEpisodes(season){
    const listEl = document.getElementById("eps");
    if (!listEl || !S.cur) return;
    const id = S.cur.imdb_id || S.cur.id;
    const seen = getJson(seenKey(id), []);
    const list = (S.cur.videos||[])
      .filter(v=>v.season===season)
      .sort((a,b)=>Number(a.number)-Number(b.number));
    listEl.innerHTML = list.map(v=>{
      const isSeen = seen.includes(`${v.season}:${v.number}`);
      return `<button class="ep ${isSeen?"seen":""}" data-s="${v.season}" data-e="${v.number}"
        title="${esc(v.name||"")}">E${v.number}</button>`;
    }).join("");
  }

  function getNextEpisode(m, season, episode){
    const episodes = (m.videos || [])
      .filter(v=>v.season > 0 && v.number > 0)
      .sort((a,b)=>Number(a.season)-Number(b.season) || Number(a.number)-Number(b.number));
    const current = episodes.findIndex(v=>Number(v.season)===season && Number(v.number)===episode);
    return current >= 0 ? episodes[current + 1] || null : null;
  }

  /* ---------- reproductor ---------- */
  function player(m, s, e){
    clearTimeout(playerTimer);
    const id = m.imdb_id || m.id;
    const srv = SERVERS.find(x=>x.id===S.srv) || SERVERS[0];
    warmServer(srv.id);
    saveLibraryItem(m, S.curType, { watching:true, completed:false });
    const isTv = !!(s && e);
    const at = getStorage(progKey(id, isTv?s:0, isTv?e:0), "");

    let url = isTv ? srv.tv(id, s, e) : srv.movie(id);
    if (srv.param && at) url += `?${srv.param}=${Math.floor(Number(at))}`;
    S.s = s; S.e = e;
    const next = isTv ? getNextEpisode(m, s, e) : null;

    sheet.innerHTML = `
      <div class="frame"><iframe id="fr" src="${url}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe></div>
      <div class="pbar">
        <span class="name">${esc(m.name)}${isTv ? ` · T${s} E${e}` : ""}</span>
        <span class="player-status" id="playerStatus" role="status" aria-live="polite">Conectando con el servidor…</span>
        ${next ? `<button class="ghost" id="nextEp">⏭ Siguiente capítulo</button>` : ""}
        <button class="ghost" id="nextSrv">Otro servidor</button>
        <button class="ghost" data-close>✕ Cerrar</button>
      </div>`;

    const frame = sheet.querySelector("#fr");
    const status = sheet.querySelector("#playerStatus");
    let frameLoaded = false;
    frame.addEventListener("load", ()=>{
      frameLoaded = true;
      status.textContent = "Reproductor conectado; esperando que inicie el video…";
      clearTimeout(playerTimer);
      playerTimer = setTimeout(()=>{
        status.textContent = "Si el video aún no inicia, prueba «Otro servidor».";
      }, 12000);
    });
    playerTimer = setTimeout(()=>{
      if (!frameLoaded) status.textContent = "El servidor está tardando. Puedes probar «Otro servidor».";
    }, 12000);
  }

  function close(){
    clearTimeout(playerTimer);
    modal.classList.remove("open");
    sheet.innerHTML = "";
    document.body.style.overflow = "";
    S.cur = null;
    S.curType = null;
    if (S.view !== "catalog") renderLibrary();
  }
  modal.addEventListener("click", e => { if (e.target === modal) close(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
  sheet.addEventListener("change", e=>{
    if (e.target.id === "selS") drawEpisodes(Number(e.target.value));
  });
  sheet.addEventListener("click", e=>{
    const closeBtn = e.target.closest("[data-close]");
    if (closeBtn){ close(); return; }
    const libraryBtn = e.target.closest("[data-library]");
    if (libraryBtn && S.cur){
      const current = readLibrary()[`id:${S.cur.imdb_id || S.cur.id}`] || {};
      const action = libraryBtn.dataset.library;
      const changes = action === "favorite" ? { favorite:!current.favorite } :
        action === "watching" ? { watching:!current.watching, completed:false } :
        { completed:!current.completed, watching:false };
      saveLibraryItem(S.cur, S.curType, changes);
      document.getElementById("libraryActions").innerHTML = renderLibraryActions(S.cur);
      if (S.view !== "catalog") renderLibrary();
      return;
    }
    const srvBtn = e.target.closest("[data-srv]");
    if (srvBtn){
      S.srv = srvBtn.dataset.srv;
      setStorage("srv", S.srv);
      warmServer(S.srv);
      sheet.querySelectorAll("[data-srv]").forEach(b=>b.classList.toggle("on",b.dataset.srv===S.srv));
      return;
    }
    const ep = e.target.closest("[data-s]");
    if (ep && S.cur){ player(S.cur, Number(ep.dataset.s), Number(ep.dataset.e)); return; }
    if (e.target.closest("#go") && S.cur){
      const seasons = [...new Set((S.cur.videos||[]).map(v=>v.season).filter(s=>s>0))].sort((a,b)=>a-b);
      player(S.cur, seasons.length?seasons[0]:0, seasons.length?1:0);
      return;
    }
    if (e.target.closest("#nextSrv") && S.cur){
      const i = SERVERS.findIndex(x=>x.id===S.srv);
      S.srv = SERVERS[(i+1)%SERVERS.length].id;
      setStorage("srv", S.srv);
      toast("Servidor: " + SERVERS.find(x=>x.id===S.srv).name);
      player(S.cur, S.s, S.e);
      return;
    }
    if (e.target.closest("#nextEp") && S.cur){
      const next = getNextEpisode(S.cur, S.s, S.e);
      if (next) player(S.cur, Number(next.season), Number(next.number));
    }
  });

  /* ---------- progreso ---------- */
  window.addEventListener("message", ev => {
    const d = ev.data;
    if (!d || d.type !== "PLAYER_EVENT" || !S.cur) return;
    const id = S.cur.imdb_id || S.cur.id;
    const info = d.data?.player_info || {};
    const p = d.data?.player_progress;
    if (d.data?.player_status === "playing" && typeof p === "number")
      setStorage(progKey(id, info.season||S.s, info.episode||S.e), String(Math.floor(p)));
    if (d.data?.player_status === "completed" && S.s && S.e){
      const seen = getJson(seenKey(id), []);
      const k = `${S.s}:${S.e}`;
      if (!seen.includes(k)){ seen.push(k); setStorage(seenKey(id), JSON.stringify(seen)); }
      const episodes = (S.cur.videos || []).filter(v=>v.season > 0 && v.number > 0);
      if (episodes.length && episodes.every(v=>seen.includes(`${v.season}:${v.number}`)))
        saveLibraryItem(S.cur, S.curType, { completed:true, watching:false });
    }else if (d.data?.player_status === "completed"){
      saveLibraryItem(S.cur, S.curType, { completed:true, watching:false });
    }
  });

  reset("movie");
})();
