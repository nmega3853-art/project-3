const API = "https://graphql.anilist.co";

let currentPage = 1;
let currentGenre = "";
let currentSearch = "";
let discoverRequest = 0;
let lastFocused = null;
let watchlist = [];

try {
    watchlist = JSON.parse(
        localStorage.getItem("aniverse-watchlist") || "[]"
    );

    if (!Array.isArray(watchlist)) watchlist = [];
} catch {
    watchlist = [];
}

window.animeCache = {};

const trendingGrid = document.getElementById("trendingGrid");
const discoverGrid = document.getElementById("discoverGrid");
const watchlistGrid = document.getElementById("watchlistGrid");
const loadMoreBtn = document.getElementById("loadMore");
const watchPanel = document.getElementById("watchPanel");
const modal = document.getElementById("animeModal");

// ESCAPE HTML
function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

// CLEAN DESCRIPTION (DOMParser never loads images or runs scripts)
function cleanDescription(value = "") {
    const text = String(value || "").replace(/<br\s*\/?>/gi, " ");
    const doc = new DOMParser().parseFromString(text, "text/html");
    return (doc.body.textContent || "").trim();
}

// SAFE URL
function safeURL(value = "") {
    try {
        const url = new URL(value);
        return url.protocol === "https:" ? url.href : "";
    } catch {
        return "";
    }
}

// CACHE ANIME
function cacheAnime(data) {
    data.forEach(anime => {
        window.animeCache[anime.id] = anime;
    });
}

// SMALLER OBJECT FOR LOCALSTORAGE (no long description)
function slimAnime(anime) {
    const { description, ...rest } = anime;
    return rest;
}

function saveWatchlist() {
    try {
        localStorage.setItem(
            "aniverse-watchlist",
            JSON.stringify(watchlist)
        );
    } catch (error) {
        console.error("ANIVERSE storage:", error);
    }
}

// GRAPHQL
const MEDIA_FIELDS = `
    id
    title { english romaji }
    coverImage { extraLarge large }
    averageScore
    episodes
    seasonYear
    format
    genres
    description(asHtml: false)
    status
    trailer { id site }
    externalLinks { site url type }
`;

const PAGE_QUERY = `
    query (
        $page: Int,
        $search: String,
        $genre: [String],
        $sort: [MediaSort]
    ) {
        Page(page: $page, perPage: 10) {
            media(
                type: ANIME,
                search: $search,
                genre_in: $genre,
                sort: $sort
            ) {
                ${MEDIA_FIELDS}
            }
        }
    }
`;

const ID_QUERY = `
    query ($id: Int) {
        Media(id: $id, type: ANIME) {
            ${MEDIA_FIELDS}
        }
    }
`;

async function anilist(query, variables) {
    const response = await fetch(API, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Accept": "application/json"
        },
        body: JSON.stringify({ query, variables })
    });

    if (!response.ok) {
        throw new Error(`API Error: ${response.status}`);
    }

    const result = await response.json();

    if (result.errors) {
        throw new Error(result.errors[0].message);
    }

    return result.data;
}

// API REQUEST (LIST)
async function getAnime(
    page = 1,
    search = "",
    genre = "",
    sort = "POPULARITY_DESC"
) {
    try {
        const data = await anilist(PAGE_QUERY, {
            page,
            search: search || null,
            genre: genre ? [genre] : null,
            sort: [sort]
        });

        const anime = data.Page.media || [];

        cacheAnime(anime);

        return anime;
    } catch (error) {
        console.error("ANIVERSE API:", error);
        return null;
    }
}

// API REQUEST (SINGLE ANIME)
async function getAnimeById(id) {
    try {
        const data = await anilist(ID_QUERY, { id });

        if (!data.Media) return null;

        cacheAnime([data.Media]);

        return data.Media;
    } catch (error) {
        console.error("ANIVERSE API:", error);
        return null;
    }
}

// ANIME CARD
function createCard(anime) {
    const title = anime.title?.english ||
        anime.title?.romaji || "Unknown Anime";

    const image = anime.coverImage?.large ||
        anime.coverImage?.extraLarge || "";

    const saved = watchlist.some(
        item => item.id === anime.id
    );

    return `
        <article class="anime-card"
            data-id="${anime.id}"
            tabindex="0"
            role="button"
            aria-label="${escapeHTML(title)} - view details"
            onclick="showDetails(${anime.id})"
            onkeydown="if (event.target === this && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); showDetails(${anime.id}); }">

            <div class="poster-wrap">
                <img class="poster"
                    src="${escapeHTML(image)}"
                    alt="${escapeHTML(title)}"
                    loading="lazy"
                    onerror="this.onerror=null;this.src='https://placehold.co/300x400/11182a/a855f7?text=ANIVERSE'">

                <span class="score">
                    ★ ${anime.averageScore || "N/A"}
                </span>

                <button class="fav-btn ${saved ? "saved" : ""}"
                    aria-label="${saved ? "Remove from watchlist" : "Add to watchlist"}"
                    onclick="event.stopPropagation();toggleFavorite(${anime.id})">
                    ${saved ? "♥" : "♡"}
                </button>
            </div>

            <div class="anime-info">
                <h3>${escapeHTML(title)}</h3>
                <p>
                    ${escapeHTML(anime.format || "ANIME")}
                    · ${anime.seasonYear || "N/A"}
                </p>
            </div>
        </article>
    `;
}

// DISCOVER
async function loadDiscover(append = false) {
    const requestId = ++discoverRequest;

    if (!append) {
        currentPage = 1;

        discoverGrid.innerHTML =
            '<p class="loading">Finding anime...</p>';
    } else {
        loadMoreBtn.disabled = true;
        loadMoreBtn.textContent = "Loading...";
    }

    const requestedPage = append ? currentPage + 1 : 1;

    const data = await getAnime(
        requestedPage,
        currentSearch,
        currentGenre,
        currentSearch ? "SEARCH_MATCH" : "POPULARITY_DESC"
    );

    // A newer search/filter started meanwhile: ignore this old response
    if (requestId !== discoverRequest) return;

    loadMoreBtn.disabled = false;

    if (!data) {
        if (append) {
            loadMoreBtn.textContent = "Couldn't load. Try again ↻";
        } else {
            loadMoreBtn.textContent = "Load More Anime +";
            loadMoreBtn.style.display = "none";
            discoverGrid.innerHTML =
                '<p class="empty">Unable to load anime. Try again.</p>';
        }
        return;
    }

    loadMoreBtn.textContent = "Load More Anime +";
    currentPage = requestedPage;

    if (!append) {
        discoverGrid.innerHTML = data.length
            ? data.map(createCard).join("")
            : '<p class="empty">No anime found!</p>';
    } else {
        discoverGrid.insertAdjacentHTML(
            "beforeend",
            data.map(createCard).join("")
        );
    }

    loadMoreBtn.style.display =
        data.length === 10 ? "block" : "none";
}

// SEARCH
document.getElementById("searchBtn").addEventListener("click", () => {
    currentSearch = document.getElementById("searchInput").value.trim();
    loadDiscover();
});

document.getElementById("searchInput").addEventListener("keydown", e => {
    if (e.key === "Enter") {
        currentSearch = e.target.value.trim();
        loadDiscover();
    }
});

// GENRE FILTER
document.querySelectorAll(".genre-btn").forEach(button => {
    button.addEventListener("click", () => {
        document.querySelectorAll(".genre-btn")
            .forEach(btn => btn.classList.remove("active"));

        button.classList.add("active");
        currentGenre = button.dataset.genre || "";

        loadDiscover();
    });
});

// LOAD MORE
loadMoreBtn.addEventListener("click", () => {
    loadDiscover(true);
});

// WATCHLIST
function toggleFavorite(id) {
    const anime = window.animeCache[id];

    if (!anime) return;

    const exists = watchlist.some(item => item.id === id);

    if (exists) {
        watchlist = watchlist.filter(item => item.id !== id);
    } else {
        watchlist.push(slimAnime(anime));
    }

    saveWatchlist();

    renderAllCards();
    renderWatchlist();

    if (modal.classList.contains("active")) {
        showDetails(id);
    }
}

// REFRESH CARD HEARTS
function renderAllCards() {
    document.querySelectorAll(".anime-card").forEach(card => {
        const id = Number(card.dataset.id);
        const button = card.querySelector(".fav-btn");

        if (!button) return;

        const saved = watchlist.some(item => item.id === id);

        button.classList.toggle("saved", saved);
        button.textContent = saved ? "♥" : "♡";
        button.setAttribute(
            "aria-label",
            saved ? "Remove from watchlist" : "Add to watchlist"
        );
    });
}

// DETAILS MODAL
async function showDetails(id) {
    let anime = window.animeCache[id];

    if (!anime) return;

    // Watchlist items are stored without description: load the full data
    if (anime.description === undefined) {
        const full = await getAnimeById(id);
        if (full) anime = full;
    }

    const title = anime.title?.english ||
        anime.title?.romaji || "Unknown Anime";

    const image = anime.coverImage?.extraLarge ||
        anime.coverImage?.large || "";

    const saved = watchlist.some(item => item.id === id);

    // Cut the plain text first, escape after (never cut inside an entity)
    const description = escapeHTML(
        cleanDescription(anime.description).slice(0, 650)
    ) || "No description available.";

    document.getElementById("modalBody").innerHTML = `
        <div class="modal-detail">

            <img src="${escapeHTML(image)}"
                alt="${escapeHTML(title)}"
                onerror="this.onerror=null;this.src='https://placehold.co/300x400/11182a/a855f7?text=ANIVERSE'">

            <div class="modal-text">

                <span class="eyebrow">ANIME DISCOVERY</span>

                <h2>${escapeHTML(title)}</h2>

                <p>★ ${anime.averageScore || "N/A"} / 100</p>

                <p>
                    ${anime.episodes || "?"} Episodes ·
                    ${escapeHTML(anime.format || "ANIME")} ·
                    ${anime.seasonYear || "N/A"}
                </p>

                <p class="genre-text">
                    ${(anime.genres || []).map(escapeHTML).join(" • ")}
                </p>

                <p>${description}</p>

                <button class="modal-fav"
                    onclick="toggleFavorite(${id})">
                    ${saved ? "♥ Remove from Watchlist" : "♡ Add to Watchlist"}
                </button>

                <button class="modal-fav"
                    onclick="showWatch(${id})">
                    ▶ Watch & Explore
                </button>

            </div>
        </div>
    `;

    const wasOpen = modal.classList.contains("active");

    if (!wasOpen) {
        lastFocused = document.activeElement;
        modal.classList.add("active");
        document.body.style.overflow = "hidden";
        document.getElementById("closeModal").focus();
    }
}

// ANIME WATCH THEATRE
function showWatch(id) {
    const anime = window.animeCache[id];

    if (!anime || !watchPanel) return;

    const title = anime.title?.english ||
        anime.title?.romaji || "Unknown Anime";

    const trailer = anime.trailer;

    const isYouTube = trailer?.site?.toLowerCase() === "youtube";
    const trailerId = trailer?.id;

    const streamingLinks = (anime.externalLinks || [])
        .filter(link => link.type === "STREAMING")
        .map(link => ({
            site: link.site,
            url: safeURL(link.url)
        }))
        .filter(link => link.url);

    let trailerContent = "";

    if (isYouTube && trailerId) {
        trailerContent = `
            <div class="watch-player">
                <iframe
                    src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailerId)}"
                    title="${escapeHTML(title)} official trailer"
                    loading="lazy"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowfullscreen>
                </iframe>
            </div>
        `;
    } else {
        trailerContent = `
            <div class="watch-placeholder">
                <div class="watch-icon">▶</div>
                <h3>Trailer Not Available</h3>
                <p>
                    An official trailer is not listed for this anime.
                    Check the official streaming links below.
                </p>
            </div>
        `;
    }

    let linksContent = "";

    if (streamingLinks.length) {
        linksContent = `
            <div class="watch-links">
                ${streamingLinks.map(link => `
                    <a href="${escapeHTML(link.url)}"
                        target="_blank"
                        rel="noopener noreferrer">
                        ${escapeHTML(link.site)} ↗
                    </a>
                `).join("")}
            </div>
        `;
    } else {
        linksContent = `
            <p class="empty">
                No official streaming links are listed for this anime.
            </p>
        `;
    }

    watchPanel.innerHTML = `
        <div class="watch-heading">
            <span class="eyebrow">NOW EXPLORING</span>
            <h3>${escapeHTML(title)}</h3>
        </div>

        ${trailerContent}

        <h3 class="watch-subtitle">Official Streaming Platforms</h3>

        ${linksContent}

        <p class="watch-note">
            Trailers and streaming destinations are provided by
            AniList. Availability depends on your region and platform.
        </p>
    `;

    closeModal(false);

    document.getElementById("watch")
        ?.scrollIntoView({ behavior: "smooth" });
}

// WATCHLIST DISPLAY
function renderWatchlist() {
    if (!watchlist.length) {
        watchlistGrid.innerHTML =
            '<p class="empty">Your watchlist is waiting for anime! ♡</p>';
        return;
    }

    // Never overwrite full API data with the smaller saved copy
    watchlist.forEach(anime => {
        if (!window.animeCache[anime.id]) {
            window.animeCache[anime.id] = anime;
        }
    });

    watchlistGrid.innerHTML = watchlist.map(createCard).join("");
}

// MODAL CLOSE
function closeModal(restoreFocus = true) {
    modal.classList.remove("active");

    document.body.style.overflow = "";

    if (restoreFocus && lastFocused?.focus) {
        lastFocused.focus({ preventScroll: true });
    }

    lastFocused = null;
}

document.getElementById("closeModal")
    .addEventListener("click", () => closeModal());

modal.addEventListener("click", e => {
    if (e.target.id === "animeModal") closeModal();
});

document.addEventListener("keydown", e => {
    if (e.key === "Escape" && modal.classList.contains("active")) {
        closeModal();
    }
});

// MOBILE MENU
const menuBtn = document.getElementById("menuBtn");
const mainNav = document.getElementById("mainNav");

menuBtn.addEventListener("click", () => {
    const open = mainNav.classList.toggle("open");
    menuBtn.setAttribute("aria-expanded", String(open));
});

document.querySelectorAll("nav a").forEach(link => {
    link.addEventListener("click", () => {
        mainNav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
    });
});

// MOUSE EFFECTS
const cursor = document.querySelector(".cursor-glow");
const mouseLight = document.querySelector(".mouse-light");

let lastParticle = 0;

if (
    cursor &&
    mouseLight &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches
) {
    document.addEventListener("pointermove", e => {
        cursor.style.left = e.clientX + "px";
        cursor.style.top = e.clientY + "px";

        mouseLight.style.left = e.clientX + "px";
        mouseLight.style.top = e.clientY + "px";

        if (Date.now() - lastParticle > 50) {
            const particle = document.createElement("div");
            particle.className = "mouse-particle";

            particle.style.left = e.clientX + "px";
            particle.style.top = e.clientY + "px";

            document.body.appendChild(particle);

            setTimeout(() => particle.remove(), 700);

            lastParticle = Date.now();
        }
    });
}

// INITIALIZE
async function initialize() {
    const [trending, discover] = await Promise.all([
        getAnime(1, "", "", "TRENDING_DESC"),
        getAnime(1)
    ]);

    if (trending) {
        trendingGrid.innerHTML = trending.map(createCard).join("");
    } else {
        trendingGrid.innerHTML =
            '<p class="empty">Could not connect. Refresh to retry.</p>';
    }

    if (discover) {
        discoverGrid.innerHTML = discover.map(createCard).join("");

        loadMoreBtn.style.display =
            discover.length === 10 ? "block" : "none";
    } else {
        discoverGrid.innerHTML =
            '<p class="empty">Could not load anime. Check your connection.</p>';
    }

    renderWatchlist();
}

initialize();

// =============================================
// ANIVERSE - OFFICIAL CHANNEL HUB
// =============================================

const channelData = {
    tamil: [
        {
            name: "Muse India",
            handle: "@MuseIndiaChannel",
            description: "Official anime channel. Selected Tamil-dubbed anime titles.",
            url: "https://www.youtube.com/@MuseIndiaChannel"
        }
    ],

    hindi: [
        {
            name: "Muse Hindi Dub",
            handle: "@Muse_HindiDub",
            description: "Official anime channel featuring Hindi-dubbed content.",
            url: "https://www.youtube.com/@Muse_HindiDub"
        },
        {
            name: "Ani-One India",
            handle: "@AniOneIN",
            description: "Official anime channel with selected Hindi-dubbed titles.",
            url: "https://www.youtube.com/@AniOneIN"
        },
        {
            name: "Muse India",
            handle: "@MuseIndiaChannel",
            description: "Official anime channel with selected Hindi releases.",
            url: "https://www.youtube.com/@MuseIndiaChannel"
        }
    ],

    english: [
        {
            name: "Muse Asia",
            handle: "@MuseAsia",
            description: "Licensed anime releases, including English-subtitled titles.",
            url: "https://www.youtube.com/@MuseAsia"
        },
        {
            name: "Ani-One Asia",
            handle: "@AniOneAsia",
            description: "Official anime distribution channel by Medialink.",
            url: "https://www.youtube.com/@AniOneAsia"
        },
        {
            name: "Crunchyroll",
            handle: "@crunchyroll",
            description: "Official anime trailers, clips, openings and more.",
            url: "https://www.youtube.com/@crunchyroll"
        }
    ],

    japanese: [
        {
            name: "MAPPA CHANNEL",
            handle: "@MAPPACHANNEL",
            description: "Official Japanese animation studio channel, featuring anime news and studio videos.",
            url: "https://www.youtube.com/@MAPPACHANNEL"
        }
    ],

    telugu: [
        {
            name: "Muse India",
            handle: "@MuseIndiaChannel",
            description: "Official anime channel with selected Telugu-dubbed titles.",
            url: "https://www.youtube.com/@MuseIndiaChannel"
        }
    ],

    korean: []
};


// CHANNEL ELEMENTS
const languageButtons = document.querySelectorAll(".lang-btn");
const channelGrid = document.getElementById("channelGrid");
const selectedLanguage = document.getElementById("selectedLanguage");


// LANGUAGE NAMES
const languageNames = {
    tamil: "Tamil",
    hindi: "Hindi",
    english: "English",
    japanese: "Japanese",
    telugu: "Telugu",
    korean: "Korean"
};


// DISPLAY CHANNELS
function displayChannels(language) {

    if (!channelGrid || !selectedLanguage) return;

    selectedLanguage.textContent =
        languageNames[language] + " Channels";

    const channels = channelData[language] || [];

    if (channels.length === 0) {
        channelGrid.innerHTML = `
            <div class="channel-empty">
                <h3>No verified channels listed yet.</h3>
                <p>
                    We haven't added a verified official
                    YouTube channel for this language.
                </p>
            </div>
        `;
        return;
    }

    channelGrid.innerHTML = channels.map(channel => {

        const safeLink = safeURL(channel.url);

        if (!safeLink) return "";

        const avatarURL =
            "https://ui-avatars.com/api/?name=" +
            encodeURIComponent(channel.name) +
            "&background=11182a&color=a855f7&size=128";

        return `
            <article class="channel-card">

                <img
                    src="${avatarURL}"
                    alt="${escapeHTML(channel.name)} logo"
                    loading="lazy"
                >

                <div class="channel-info">

                    <h4>${escapeHTML(channel.name)}</h4>

                    <p>${escapeHTML(channel.description)}</p>

                    <a
                        class="channel-link"
                        href="${escapeHTML(safeLink)}"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        Visit Channel ↗
                    </a>

                </div>

            </article>
        `;

    }).join("");
}


// LANGUAGE BUTTON CLICK
languageButtons.forEach(button => {

    button.addEventListener("click", () => {

        languageButtons.forEach(btn => {
            btn.classList.remove("active");
        });

        button.classList.add("active");

        const language = button.dataset.language;

        displayChannels(language);

    });

});


// INITIAL CHANNEL LOAD
function initializeChannelHub() {

    if (!channelGrid) return;

    displayChannels("tamil");

}

initializeChannelHub();
