(function (root) {
  "use strict";

  const TOKEN_PREFIX = "v1.";
  const GROWTH_FORMS = {
    W: "冬型",
    S: "夏型",
    A: "春秋型",
    Y: "通年",
  };

  const SEARCH_TOPICS = [
    { label: "育て方全般", keywords: "育て方 管理" },
    { label: "水やり", keywords: "水やり 頻度 断水" },
    { label: "日照・冬越し", keywords: "日照 温度 冬越し" },
    { label: "用土・植え替え", keywords: "用土 土 植え替え" },
    { label: "病害虫・不調", keywords: "病害虫 病気 対策" },
  ];

  function base64UrlToBytes(input) {
    const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
    const padLength = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(padLength);
    if (typeof atob === "function") {
      const binary = atob(padded);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      return bytes;
    }
    return Uint8Array.from(Buffer.from(padded, "base64"));
  }

  async function inflateRawBytes(bytes) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("UNSUPPORTED_BROWSER");
    }
    const stream = new DecompressionStream("deflate-raw");
    const readPromise = new Response(stream.readable).arrayBuffer();
    const writer = stream.writable.getWriter();
    await writer.write(bytes);
    await writer.close();
    const buffer = await readPromise;
    return new Uint8Array(buffer);
  }

  function sanitizeHttpUrl(raw) {
    if (typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "https:") {
        return parsed.toString();
      }
    } catch (_) {
      return "";
    }
    return "";
  }

  function extractTokenFromHash(hash) {
    if (typeof hash !== "string") return "";
    const trimmed = hash.replace(/^#/, "").trim();
    if (!trimmed) return "";
    try {
      return decodeURIComponent(trimmed);
    } catch (_) {
      return trimmed;
    }
  }

  async function decodeShareToken(token, inflateFn) {
    if (typeof token !== "string" || !token.startsWith(TOKEN_PREFIX)) {
      throw new Error("INVALID_TOKEN");
    }
    const encoded = token.slice(TOKEN_PREFIX.length);
    if (!encoded) {
      throw new Error("INVALID_TOKEN");
    }
    const compressed = base64UrlToBytes(encoded);
    const inflated = await (inflateFn || inflateRawBytes)(compressed);
    const text = new TextDecoder("utf-8").decode(inflated);
    const data = JSON.parse(text);
    if (!data || typeof data !== "object" || typeof data.n !== "string" || !data.n.trim()) {
      throw new Error("INVALID_PAYLOAD");
    }
    const mm = Number.isFinite(Number(data.mm)) ? Math.round(Number(data.mm)) : 0;
    const kind = data.k === "P" ? "P" : "S";
    return {
      id: typeof data.id === "string" ? data.id.trim() : "",
      name: data.n.trim(),
      species: typeof data.s === "string" ? data.s.trim() : "",
      formCode: typeof data.f === "string" ? data.f.trim().toUpperCase() : "",
      formLabel: GROWTH_FORMS[typeof data.f === "string" ? data.f.trim().toUpperCase() : ""] || "",
      source: typeof data.src === "string" ? data.src.trim() : "",
      memo: typeof data.m === "string" ? data.m.trim() : "",
      url: sanitizeHttpUrl(data.u),
      qrMm: mm,
      kind: kind,
    };
  }

  function buildSearchBaseTerm(card) {
    if (card.species) return card.species;
    return card.name.replace(/[\s\u3000]*(?:#?\d+号?|No\.\s*\d+|株\d+)$/i, "").trim() || card.name;
  }

  function buildGoogleSearchUrl(term, keywords) {
    const query = (term ? term + " " : "塊根植物 ") + keywords;
    return "https://www.google.com/search?q=" + encodeURIComponent(query.trim());
  }

  function renderCard(card, token) {
    const cardEl = document.getElementById("plant-card");
    const emptyEl = document.getElementById("empty-card");
    if (!cardEl || !emptyEl) return;

    document.title = card.name + " | 株暦（Kabureki）";
    document.getElementById("plant-name").textContent = card.name;

    const speciesEl = document.getElementById("plant-species");
    if (card.species) {
      speciesEl.textContent = card.species;
      speciesEl.classList.remove("hidden");
    }

    const formEl = document.getElementById("plant-form");
    if (card.formLabel) {
      formEl.textContent = card.formLabel;
      formEl.classList.remove("hidden");
    }

    const sourceEl = document.getElementById("plant-source");
    if (card.source) {
      sourceEl.textContent = "提供元: " + card.source;
      sourceEl.classList.remove("hidden");
    }

    const memoSection = document.getElementById("memo-section");
    if (card.memo) {
      document.getElementById("plant-memo").textContent = card.memo;
      memoSection.classList.remove("hidden");
    }

    const externalSection = document.getElementById("external-section");
    if (card.url) {
      const linkEl = document.getElementById("external-link");
      linkEl.href = card.url;
      try {
        const host = new URL(card.url).hostname;
        linkEl.textContent = "案内ページを開く（" + host + "）";
      } catch (_) {
        linkEl.textContent = "案内ページを開く";
      }
      externalSection.classList.remove("hidden");
    }

    const topicsEl = document.getElementById("search-topics");
    topicsEl.textContent = "";
    const term = buildSearchBaseTerm(card);
    SEARCH_TOPICS.forEach(function (topic) {
      const a = document.createElement("a");
      a.className = "topic-chip";
      a.href = buildGoogleSearchUrl(term, topic.keywords);
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = topic.label;
      topicsEl.appendChild(a);
    });

    const importLink = document.getElementById("import-link");
    importLink.href = "kabureki://import#" + encodeURIComponent(token);

    const platformNote = document.getElementById("platform-note");
    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    if (/iPhone|iPad|iPod/i.test(ua)) {
      importLink.classList.add("hidden");
      platformNote.textContent =
        "「株暦」アプリは現在Android版のみ提供しています。iPhoneやiPadでは、このページをブックマークして育成メモや検索リンクをご利用ください。";
    }

    const specLine = document.getElementById("tag-spec-line");
    if (card.qrMm > 0) {
      const measureLabel = card.qrMm >= 10 ? "サイズ計測対応（平らな面で使用）" : "株の判別専用";
      specLine.textContent = "タグ仕様: QR " + card.qrMm + " mm / " + measureLabel;
      specLine.classList.remove("hidden");
    }

    emptyEl.classList.add("hidden");
    cardEl.classList.remove("hidden");
  }

  function showEmpty(message) {
    const cardEl = document.getElementById("plant-card");
    const emptyEl = document.getElementById("empty-card");
    const msgEl = document.getElementById("empty-message");
    if (!cardEl || !emptyEl) return;
    if (message && msgEl) {
      msgEl.textContent = message;
    }
    cardEl.classList.add("hidden");
    emptyEl.classList.remove("hidden");
  }

  async function initPage() {
    if (typeof document === "undefined") return;
    const token = extractTokenFromHash(window.location.hash);
    if (!token) {
      showEmpty();
      return;
    }
    try {
      const card = await decodeShareToken(token);
      renderCard(card, token);
    } catch (error) {
      if (error && error.message === "UNSUPPORTED_BROWSER") {
        showEmpty("お使いのブラウザはこのQRコードの読み込みに対応していません。最新のブラウザ、または株暦アプリで読み取ってください。");
      } else {
        showEmpty("QRコードのデータを読み取れませんでした。URLが途中で切れていないか確認してください。");
      }
    }
  }

  if (typeof window !== "undefined" && typeof document !== "undefined") {
    window.addEventListener("DOMContentLoaded", initPage);
    window.addEventListener("hashchange", initPage);
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      TOKEN_PREFIX: TOKEN_PREFIX,
      decodeShareToken: decodeShareToken,
      extractTokenFromHash: extractTokenFromHash,
      sanitizeHttpUrl: sanitizeHttpUrl,
      buildSearchBaseTerm: buildSearchBaseTerm,
      buildGoogleSearchUrl: buildGoogleSearchUrl,
    };
  } else {
    root.KaburekiCard = {
      decodeShareToken: decodeShareToken,
    };
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
