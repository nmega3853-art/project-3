
const API = "https://graphql.anilist.co";

let currentPage = 1;
let currentGenre = "";
let currentSearch = "";
let discoverAnime = [];
let watchlist = JSON.parse(
    localStorage.getItem("aniverse-watchlist") || "[]"
);

const trendingGrid = document.getElementById("trendingGrid");
const discoverGrid = document.getElementById("discoverGrid");
const watchlistGrid = document.getElementById("watchlistGrid");

// SAFE TEXT
function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function cleanDescription(value = "") {
    const temp = document.createElement("div");
    temp.innerHTML = value;
    return temp.textContent || temp.innerText || "";
}

// API REQUEST
async function getAnime(page = 1, search = "", genre = "", sort = "POPULARITY_DESC") {

    const query = `
    query ($page: Int, $search: String, $genre: String, $sort: [MediaSort]) {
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
            }
        }
    }`;

    const variables = {
        page,
        search: search || null,
        genre: genre ? [genre] : null,
        sort: [sort]
    };

    try {
        const response = await fetch(API, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Accept": "application/json"
            },
            body: JSON.stringify({
                query,
                variables
            })
        });

        if (!response.ok) {
            throw new Error("API request failed");
        }

        const result = await response.json();

        if (result.errors) {
            throw new Error(result.errors[0].message);
        }

        return result.data.Page.media || [];

    } catch (error) {
        console.error("Anime API:", error);
        return null;
    }
}

// ANIME CARD
function createCard(anime) {

    const title = anime.title.english ||
                  anime.title.romaji ||
                  "Unknown Anime";

    const saved = watchlist.some(item => item.id === anime.id);

    return `
    <article class="anime-card"
        data-id="${anime.id}"
        onclick="showDetails(${anime.id})">

        <div class="poster-wrap">

            <img class="poster"
                src="${escapeHTML(anime.coverImage.large)}"
                alt="${escapeHTML(title)}"
                loading="lazy">

            <span class="score">
                ★ ${anime.averageScore || "N/A"}
            </span>

            <button class="fav-btn ${saved ? "saved" : ""}"
                onclick="event.stopPropagation(); toggleFavorite(${anime.id})"
                aria-label="Add to watchlist">
                ${saved ? "♥" : "♡"}
            </button>

        </div>

        <div class="anime-info">
            <h3>${escapeHTML(title)}</h3>
            <p>${escapeHTML(anime.format || "ANIME")} ·
            ${anime.seasonYear || "N/A"}</p>
        </div>

    </article>`;
}

// LOAD TRENDING
async function loadTrending() {

    trendingGrid.innerHTML =
        '<p class="loading">Loading trending anime...</p>';

    const data = await getAnime(1, "", "", "TRENDING_DESC");

    if (!data) {
        trendingGrid.innerHTML =
            '<p class="empty">Unable to load anime. Please refresh.</p>';
        return;
    }

    trendingGrid.innerHTML = data.map(createCard).join("");
}

// LOAD DISCOVER
async function loadDiscover(append = false) {

    if (!append) {
        currentPage = 1;
        discoverGrid.innerHTML =
            '<p class="loading">Finding anime...</p>';
    } else {
        currentPage++;
    }

    const data = await getAnime(
        currentPage,
        currentSearch,
        currentGenre,
        "POPULARITY_DESC"
    );

    if (!data) {
        discoverGrid.innerHTML =
            '<p class="empty">Unable to load anime. Try again.</p>';
        return;
    }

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

    document.getElementById("loadMore").style.display =
        data.length ? "block" : "none";

    if (!data.length && !append) {
        discoverGrid.innerHTML =
            '<p class="empty">No anime found. Try another search!</p>';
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

        currentGenre = button.dataset.genre;
        loadDiscover();
    });

});

// LOAD MORE
document.getElementById("loadMore").addEventListener("click", () => {
    loadDiscover(true);
});

// WATCHLIST
function toggleFavorite(id) {

    const anime = [...discoverAnime];

    const card = document.querySelector(
        `.anime-card[data-id="${id}"]`
    );

    let selected = watchlist.find(item => item.id === id);

    if (selected) {
        watchlist = watchlist.filter(item => item.id !== id);
    } else {
        const existingAnime = anime.find(item => item.id === id);

        if (existingAnime) {
            watchlist.push(existingAnime);
        } else {
            // Search currently rendered cards is not required;
            // details can add the selected anime separately.
            const cached = window.animeCache?.[id];

            if (cached) watchlist.push(cached);
        }
    }

    localStorage.setItem(
        "aniverse-watchlist",
        JSON.stringify(watchlist)
    );

    if (card) {
        const btn = card.querySelector(".fav-btn");

        if (btn) {
            btn.classList.toggle("saved", !selected);
            btn.textContent = selected ? "♡" : "♥";
        }
    }

    renderWatchlist();
}

// CACHE API DATA FOR WATCHLIST
window.animeCache = {};

function cacheAnime(data) {
    data.forEach(anime => {
        window.animeCache[anime.id] = anime;
    });
}

// DETAILS MODAL
async function showDetails(id) {

    const modal = document.getElementById("animeModal");
    const body = document.getElementById("modalBody");

    const anime = window.animeCache?.[id];

    if (!anime) return;

    const title = anime.title.english ||
                  anime.title.romaji ||
                  "Unknown Anime";

    const saved = watchlist.some(item => item.id === id);

    body.innerHTML = `
        <div class="modal-detail">
            <img src="${escapeHTML(anime.coverImage.extraLarge)}"
                 alt="${escapeHTML(title)}">

            <div class="modal-text">
                <span class="eyebrow">ANIME DISCOVERY</span>

                <h2>${escapeHTML(title)}</h2>

                <p>★ ${anime.averageScore || "N/A"} / 100</p>

                <p>${anime.episodes || "?"} Episodes ·
                ${escapeHTML(anime.format || "ANIME")} ·
                ${anime.seasonYear || "N/A"}</p>

                <p class="genre-text">
                    ${anime.genres.map(escapeHTML).join(" • ")}
                </p>

                <p>${escapeHTML(
                    cleanDescription(anime.description)
                ).slice(0, 650) || "No description available."}</p>

                <button class="modal-fav"
                    onclick="toggleFavorite(${id}); showDetails(${id})">
                    ${saved ? "♥ Remove from Watchlist" : "♡ Add to Watchlist"}
                </button>
            </div>
        </div>
    `;

    modal.classList.add("active");
    document.body.style.overflow = "hidden";
}

// WATCHLIST DISPLAY
function renderWatchlist() {

    if (!watchlist.length) {
        watchlistGrid.innerHTML =
            '<p class="empty">Your watchlist is waiting for anime! ♡</p>';
        return;
    }

    watchlistGrid.innerHTML = watchlist.map(createCard).join("");
}

// MODAL CLOSE
document.getElementById("closeModal").addEventListener("click", closeModal);

document.getElementById("animeModal").addEventListener("click", e => {
    if (e.target.id === "animeModal") closeModal();
});

document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeModal();
});

function closeModal() {
    document.getElementById("animeModal").classList.remove("active");
    document.body.style.overflow = "";
}

// MOBILE MENU
document.getElementById("menuBtn").addEventListener("click", () => {
    document.querySelector("nav").classList.toggle("open");
});

document.querySelectorAll("nav a").forEach(link => {
    link.addEventListener("click", () => {
        document.querySelector("nav").classList.remove("open");
    });
});

// MOUSE ANIMATION
const cursor = document.querySelector(".cursor-glow");
const mouseLight = document.querySelector(".mouse-light");

let lastParticle = 0;

if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {

    document.addEventListener("pointermove", e => {

        cursor.style.left = e.clientX + "px";
        cursor.style.top = e.clientY + "px";

        mouseLight.style.left = e.clientX + "px";
        mouseLight.style.top = e.clientY + "px";

        if (Date.now() - lastParticle > 30) {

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
        cacheAnime(trending);
        trendingGrid.innerHTML = trending.map(createCard).join("");
    } else {
        trendingGrid.innerHTML =
            '<p class="empty">Could not connect. Refresh to retry.</p>';
    }

    if (discover) {
        cacheAnime(discover);
        discoverAnime = discover;
        discoverGrid.innerHTML = discover.map(createCard).join("");
    } else {
        discoverGrid.innerHTML =
            '<p class="empty">Could not load anime. Check your connection.</p>';
    }

    renderWatchlist();
}

initialize();
