(function () {
  "use strict";

  var config = window.GENIELIST_EPK_CONFIG || {};
  var signupBase =
    config.signupUrl || "https://genielist-app.o87enterprises.workers.dev/";
  var promoCode = config.promoCode || "GENIE50";
  var utmSource = config.utmSource || "epk";

  var reduceMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.documentElement.classList.add("js");

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[character];
    });
  }

  /* Signup links */
  function signupUrl(role) {
    try {
      var url = new URL(signupBase, location.href);
      url.searchParams.set("role", role || "selling");
      url.searchParams.set("promo", promoCode);
      url.searchParams.set("utm_source", utmSource);
      return url.toString();
    } catch (error) {
      return signupBase;
    }
  }

  document.querySelectorAll("[data-signup]").forEach(function (link) {
    link.href = signupUrl(link.getAttribute("data-role") || "selling");
  });

  /* Promo copy */
  var promoEl = document.getElementById("promo-code");
  var copyEl = document.getElementById("copy-promo");

  if (promoEl && copyEl) {
    copyEl.addEventListener("click", function () {
      var text = promoEl.textContent.trim();

      function done() {
        copyEl.textContent = "Copied";
        window.setTimeout(function () {
          copyEl.textContent = "Copy code";
        }, 1800);
      }

      function fallback() {
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        try {
          document.execCommand("copy");
          done();
        } finally {
          document.body.removeChild(area);
        }
      }

      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done).catch(fallback);
      } else {
        fallback();
      }
    });
  }

  /* Live tour launcher */
  var launchTour = document.getElementById("launch-tour");
  var tourShell = document.getElementById("tour-shell");

  if (launchTour && tourShell) {
    launchTour.addEventListener("click", function () {
      var frame = document.createElement("iframe");
      frame.src = "template/?data=listing.json";
      frame.title = "GenieList interactive sample tour";
      frame.className = "tour-frame";
      frame.setAttribute("allowfullscreen", "");
      frame.setAttribute("loading", "eager");
      tourShell.replaceChildren(frame);
    });
  }

  /* Mini tours */
  var grid = document.getElementById("mini-tour-grid");

  var FALLBACK_TOURS = [
    {
      id: "living",
      name: "Living Room",
      size: "18'9\" x 12'4\"",
      photos: [
        {
          src: "assets/photos/listing-03.jpg",
          caption: "Living room toward the patio slider",
        },
        {
          src: "assets/photos/listing-04.jpg",
          caption: "Living room, park-greenbelt view",
        },
      ],
      hotspots: [
        {
          x: 58,
          y: 55,
          label: "Patio slider",
          photo: 0,
          caption: "A new vinyl slider opens to a private patio.",
        },
        {
          x: 32,
          y: 45,
          label: "Park view",
          photo: 1,
          caption: "Living room, park-greenbelt view.",
        },
      ],
    },
    {
      id: "kitchen",
      name: "Kitchen",
      size: "10'7\" x 7'9\"",
      photos: [
        {
          src: "assets/photos/listing-12.jpg",
          caption: "Kitchen",
        },
        {
          src: "assets/photos/listing-13.jpg",
          caption: "Kitchen counters and dishwasher",
        },
      ],
      hotspots: [
        {
          x: 36,
          y: 45,
          label: "Range",
          photo: 1,
          caption: "Kitchen counters and dishwasher.",
        },
        {
          x: 62,
          y: 55,
          label: "Sink",
          photo: 0,
          caption: "Kitchen sink and breakfast nook.",
        },
      ],
    },
    {
      id: "bedroom",
      name: "Bedroom",
      size: "14'3\" x 9'11\"",
      photos: [
        {
          src: "assets/photos/listing-18.jpg",
          caption: "Bedroom",
        },
        {
          src: "assets/photos/listing-19.jpg",
          caption: "Bedroom closets",
        },
      ],
      hotspots: [
        {
          x: 58,
          y: 40,
          label: "Closets",
          photo: 1,
          caption: "Bedroom closets.",
        },
        {
          x: 34,
          y: 55,
          label: "Window",
          photo: 0,
          caption: "Bedroom window and closets.",
        },
      ],
    },
  ];

  function loadTours() {
    return fetch("assets/generated/tours.json", { cache: "no-cache" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (data) {
        return Array.isArray(data.tours) ? data.tours : FALLBACK_TOURS;
      })
      .catch(function () {
        return FALLBACK_TOURS;
      });
  }

  function setPhoto(card, tour, index) {
    var photo = tour.photos[index];
    if (!photo) return;

    var image = card.querySelector(".tour-photo");
    var caption = card.querySelector("[data-caption]");

    if (image) {
      image.src = photo.src;
      image.alt = tour.name + " — " + photo.caption;
    }

    if (caption) caption.textContent = photo.caption;

    card.querySelectorAll(".tour-tab").forEach(function (tab) {
      var active = Number(tab.getAttribute("data-photo")) === index;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    card.querySelectorAll(".hotspot").forEach(function (hotspot) {
      hotspot.classList.remove("is-active");
    });
  }

  function renderTours(tours) {
    if (!grid) return;

    grid.innerHTML = tours
      .map(function (tour, tourIndex) {
        var first = tour.photos[0];

        var hotspots = tour.hotspots
          .map(function (hotspot, hotspotIndex) {
            return (
              '<button class="hotspot" type="button" ' +
              'data-hotspot="' + hotspotIndex + '" ' +
              'style="left:' + Number(hotspot.x) + "%;top:" +
              Number(hotspot.y) + '%" ' +
              'aria-label="' + escapeHtml(hotspot.label) + '">' +
              "<span>" + escapeHtml(hotspot.label) + "</span>" +
              "</button>"
            );
          })
          .join("");

        var tabs = tour.photos
          .map(function (photo, photoIndex) {
            return (
              '<button class="tour-tab' +
              (photoIndex === 0 ? " is-active" : "") +
              '" type="button" role="tab" aria-selected="' +
              (photoIndex === 0) +
              '" data-photo="' + photoIndex + '">Photo ' +
              (photoIndex + 1) + "</button>"
            );
          })
          .join("");

        return (
          '<article class="tour-card" data-tour="' + tourIndex + '">' +
            '<div class="tour-stage">' +
              '<img class="tour-photo" src="' + escapeHtml(first.src) + '" ' +
                'alt="' + escapeHtml(tour.name) + ' in the sample listing" ' +
                'width="1400" height="933" loading="lazy">' +
              hotspots +
              '<p class="tour-caption" data-caption aria-live="polite">' +
                escapeHtml(first.caption) +
              "</p>" +
            "</div>" +
            '<div class="tour-meta">' +
              "<div>" +
                '<span class="tour-kicker">' + escapeHtml(tour.name) + "</span>" +
                '<span class="tour-size">' + escapeHtml(tour.size || "") + "</span>" +
              "</div>" +
              '<div class="tour-tabs" role="tablist" aria-label="' +
                escapeHtml(tour.name) + ' photos">' +
                tabs +
              "</div>" +
            "</div>" +
          "</article>"
        );
      })
      .join("");

    grid.addEventListener("click", function (event) {
      var button = event.target.closest("button");
      if (!button || !grid.contains(button)) return;

      var card = button.closest(".tour-card");
      if (!card) return;

      var tour = tours[Number(card.getAttribute("data-tour"))];
      if (!tour) return;

      if (button.classList.contains("tour-tab")) {
        setPhoto(card, tour, Number(button.getAttribute("data-photo")));
        return;
      }

      if (button.classList.contains("hotspot")) {
        var hotspot =
          tour.hotspots[Number(button.getAttribute("data-hotspot"))];
        if (!hotspot) return;

        if (typeof hotspot.photo === "number") {
          setPhoto(card, tour, hotspot.photo);
        }

        card.querySelectorAll(".hotspot").forEach(function (item) {
          item.classList.remove("is-active");
        });
        button.classList.add("is-active");

        var caption = card.querySelector("[data-caption]");
        if (caption && hotspot.caption) {
          caption.textContent = hotspot.caption;
        }
      }
    });
  }

  if (grid) {
    loadTours().then(renderTours);
  }

  /* Hero tiles: hover, focus or tap shows that tile's output */
  var shot = document.getElementById("tile-shot");
  var tiles = document.querySelectorAll("[data-shot]");

  function showShot(tile) {
    var label = tile.getAttribute("data-label");
    shot.src = "assets/tiles/" + tile.getAttribute("data-shot") + ".jpg";
    shot.alt = label;
    document.getElementById("tile-label").textContent = label;
    tiles.forEach(function (other) {
      other.setAttribute("aria-pressed", String(other === tile));
    });
  }

  tiles.forEach(function (tile) {
    ["pointerenter", "focus", "click"].forEach(function (type) {
      tile.addEventListener(type, function () {
        showShot(tile);
      });
    });
  });

  /* New-feature tour: one panel at a time (#new-tour) */
  var newTabs = document.querySelectorAll(".nt-tab");
  newTabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      newTabs.forEach(function (other) {
        var on = other === tab;
        other.setAttribute("aria-selected", String(on));
        document.getElementById(other.getAttribute("aria-controls")).hidden = !on;
      });
    });
  });

  /* Reveal on scroll */
  var revealItems = document.querySelectorAll(".reveal");

  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealItems.forEach(function (item) {
      item.classList.add("is-in");
    });
  } else {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
    );

    revealItems.forEach(function (item) {
      observer.observe(item);
    });
  }

  /* Footer year */
  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());
})();
/* Share dialog: hands off to the visitor's own apps, so nothing is stored or sent by us. */
(() => {
  const dialog = document.getElementById("share-dialog");
  if (!dialog) return;
  const url = document.querySelector('link[rel="canonical"]').href;
  const title = "GenieList";
  const text = "Check out GenieList: your listing photos and floor plan become an interactive tour.";
  const message = `${text} ${url}`;
  const note = dialog.querySelector(".share-note");

  document.querySelectorAll("[data-share]").forEach((button) =>
    button.addEventListener("click", () => dialog.showModal())
  );
  dialog.querySelector(".share-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });

  dialog.querySelectorAll("form[data-send]").forEach((form) =>
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const to = form.querySelector("input").value.trim();
      location.href = form.dataset.send === "email"
        ? `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent("You should see GenieList")}&body=${encodeURIComponent(message)}`
        : `sms:${to.replace(/[^0-9+]/g, "")}?&body=${encodeURIComponent(message)}`;
    })
  );

  document.getElementById("share-facebook").href =
    `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;

  const native = document.getElementById("share-native");
  if (navigator.share) {
    native.hidden = false;
    native.addEventListener("click", () => navigator.share({ title, text, url }).catch(() => {}));
  }

  document.getElementById("share-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url);
      note.textContent = "Link copied.";
    } catch {
      note.textContent = url;
    }
  });
})();
