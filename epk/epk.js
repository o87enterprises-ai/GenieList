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

  /* Final listing examples (live scaled iframes) */
  var examplesGrid = document.getElementById("listing-examples-grid");

  function fitPreviews() {
    document.querySelectorAll(".example-viewport").forEach(function (viewport) {
      var frame = viewport.querySelector("iframe");
      if (!frame) return;

      var w = Number(frame.getAttribute("data-width")) || 1440;
      var h = Number(frame.getAttribute("data-height")) || 900;
      var cw = viewport.clientWidth;
      var ch = viewport.clientHeight;

      if (!cw || !ch) return;

      var scale = Math.min(cw / w, ch / h);
      var sw = w * scale;
      var sh = h * scale;

      frame.style.width = w + "px";
      frame.style.height = h + "px";
      frame.style.transform = "scale(" + scale + ")";
      frame.style.left = (cw - sw) / 2 + "px";
      frame.style.top = (ch - sh) / 2 + "px";
    });
  }

  function renderExamples(data) {
    if (!examplesGrid) return;

    var examples = (data && data.examples) || [];

    if (!examples.length) {
      examplesGrid.innerHTML =
        '<p class="fine-print">Final listing examples could not be loaded.</p>';
      return;
    }

    examplesGrid.innerHTML = examples
      .map(function (ex) {
        var cls =
          "example-viewport example-viewport-" + escapeHtml(ex.id);

        return (
          '<figure class="example-card reveal is-in">' +
            '<div class="' + cls + '">' +
              '<iframe src="' + escapeHtml(ex.src) + '" ' +
                'title="' + escapeHtml(ex.title) + '" ' +
                'loading="lazy" ' +
                'data-width="' + Number(ex.width) + '" ' +
                'data-height="' + Number(ex.height) + '" ' +
                (ex.scrollSelector
                  ? 'data-scroll="' + escapeHtml(ex.scrollSelector) + '" '
                  : "") +
              "></iframe>" +
            "</div>" +
            '<figcaption class="example-meta">' +
              '<span class="example-kicker">' +
                escapeHtml(ex.kicker) +
              "</span>" +
              '<strong class="example-title">' +
                escapeHtml(ex.title) +
              "</strong>" +
              '<span class="example-caption">' +
                escapeHtml(ex.caption) +
              "</span>" +
            "</figcaption>" +
          "</figure>"
        );
      })
      .join("");

    examplesGrid.querySelectorAll("iframe").forEach(function (frame) {
      frame.addEventListener("load", function () {
        fitPreviews();

        var sel = frame.getAttribute("data-scroll");
        if (sel) {
          try {
            var doc = frame.contentDocument;
            var el = doc && doc.querySelector(sel);
            if (el) el.scrollIntoView({ block: "start" });
          } catch (error) {
            /* ignore cross-origin or DOM access errors */
          }
        }
      });
    });

    fitPreviews();
    window.setTimeout(fitPreviews, 120);
    window.setTimeout(fitPreviews, 600);
  }

  if (examplesGrid) {
    fetch("assets/generated/examples.json", { cache: "no-cache" })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(renderExamples)
      .catch(function () {
        renderExamples({ examples: [] });
      });
  }

  window.addEventListener("resize", fitPreviews);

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