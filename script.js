
const API = "https://graphql.anilist.co";

let currentPage = 1;
let currentGenre = "";
let currentSearch = "";
let discoverAnime = [];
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

// CLEAN DESCRIPTION
function cleanDescription(value = "") {
    const temp = document.createElement("div");
    temp.innerHTML = value;
    return temp.textContent || "";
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

// API REQUEST
async function getAnime(
    page = 1,
    search = "",
    genre = "",
    sort = "POPULARITY_DESC"
) {
    const query = `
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
                    id

                    title {
                        english
                        romaji
                    }

                    coverImage {
                        extraLarge
                        large
                    }

                    averageScore
                    episodes
                    seasonYear
                    format
                    genres
                    description(asHtml: false)
                    status

                    trailer {
                        id
                        site
                    }

                    externalLinks {
                        site
                        url
                        type
                    }
                }
            }
        }
    `;

    try {
        const response = await fetch(API, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify({
                query,
                variables: {
                    page,
                    search: search || null,
                    genre: genre ? [genre] : null,
                    sort: [sort]
                }
            })
        });

        if (!response.ok) {
            throw new Error(`API Error: ${response.status}`);
        }

        const result = await response.json();

        if (result.errors) {
            throw new Error(result.errors[0].message);
        }

        const anime = result.data.Page.media || [];

        cacheAnime(anime);

        return anime;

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
            onclick="showDetails(${anime.id})">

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

// TRENDING
async function loadTrending() {
    trendingGrid.innerHTML =
        '<p class="loading">Loading trending anime...</p>';

    const data = await getAnime(
        1, "", "", "TRENDING_DESC"
    );

    if (!data) {
        trendingGrid.innerHTML =
            '<p class="empty">Unable to load anime. Refresh and try again.</p>';
        return;
    }

    trendingGrid.innerHTML = data.map(createCard).join("");
}

// DISCOVER
async function loadDiscover(append = false) {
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
        "POPULARITY_DESC"
    );

    loadMoreBtn.disabled = false;
    loadMoreBtn.textContent = "Load More Anime +";

    if (!data) {
        if (!append) {
            discoverGrid.innerHTML =
                '<p class="empty">Unable to load anime. Try again.</p>';
        }
        return;
    }

    currentPage = requestedPage;

    if (!append) {
        discoverAnime = data;
        discoverGrid.innerHTML = data.map(createCard).join("");
    } else {
        discoverAnime = [...discoverAnime, ...data];

        discoverGrid.insertAdjacentHTML(
            "beforeend",
            data.map(createCard).join("")
        );
    }

    loadMoreBtn.style.display =
        data.length === 10 ? "block" : "none";

    if (!data.length && !append) {
        discoverGrid.innerHTML =
            '<p class="empty">No anime found!</p>';
    }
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
        watchlist.push(anime);
    }

    localStorage.setItem(
        "aniverse-watchlist",
        JSON.stringify(watchlist)
    );

    renderAllCards();
    renderWatchlist();

    const modal = document.getElementById("animeModal");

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
    });
}

// DETAILS MODAL
function showDetails(id) {
    const anime = window.animeCache[id];

    if (!anime) return;

    const title = anime.title?.english ||
        anime.title?.romaji || "Unknown Anime";

    const image = anime.coverImage?.extraLarge ||
        anime.coverImage?.large || "";

    const saved = watchlist.some(item => item.id === id);

    const body = document.getElementById("modalBody");

    body.innerHTML = `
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

                <p>
                    ${escapeHTML(
                        cleanDescription(anime.description)
                    ).slice(0, 650) || "No description available."}
                </p>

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

    const modal = document.getElementById("animeModal");
    modal.classList.add("active");
    document.body.style.overflow = "hidden";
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

    closeModal();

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

    watchlist.forEach(anime => {
        window.animeCache[anime.id] = anime;
    });

    watchlistGrid.innerHTML = watchlist.map(createCard).join("");
}

// MODAL CLOSE
function closeModal() {
    document.getElementById("animeModal")
        .classList.remove("active");

    document.body.style.overflow = "";
}

document.getElementById("closeModal")
    .addEventListener("click", closeModal);

document.getElementById("animeModal")
    .addEventListener("click", e => {
        if (e.target.id === "animeModal") closeModal();
    });

document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeModal();
});

// MOBILE MENU
document.getElementById("menuBtn").addEventListener("click", () => {
    document.querySelector("nav").classList.toggle("open");
});

document.querySelectorAll("nav a").forEach(link => {
    link.addEventListener("click", () => {
        document.querySelector("nav").classList.remove("open");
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
    trendingGrid.innerHTML =
        '<p class="loading">Loading trending anime...</p>';

    discoverGrid.innerHTML =
        '<p class="loading">Preparing anime collection...</p>';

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
        discoverAnime = discover;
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
